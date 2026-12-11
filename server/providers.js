import { ttsBody } from "../shared/contract.js";
export function redact(value, secrets = []) {
  if (typeof value === "string") {
    let s = value;
    for (const secret of secrets.filter(Boolean))
      s = s.split(secret).join("[REDACTED]");
    return s
      .replace(/Bearer\s+[^\s"\\]+/gi, "Bearer [REDACTED]")
      .replace(/\bsk-[a-zA-Z0-9_-]{8,}/g, "[REDACTED]");
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, secrets));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        /api.?key|authorization|secret|token$|password/i.test(k)
          ? "[REDACTED]"
          : redact(v, secrets),
      ]),
    );
  return value;
}
export function speechUrl(config) {
  if (!config.endpoint) throw Error("请在设置中填写语音请求地址");
  let url = config.endpoint
    .replaceAll("{WorkspaceId}", config.workspaceId)
    .replaceAll("{Region}", config.region);
  if (
    config.endpoint.includes("{WorkspaceId}") &&
    !/^[a-zA-Z0-9_-]+$/.test(config.workspaceId)
  )
    throw Error("请填写有效的语音业务空间 ID");
  const u = new URL(url);
  if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
    throw Error("请求地址必须是 HTTP(S) URL");
  return url;
}
export function textUrl(base, suffix) {
  const u = new URL(base.replace(/\/$/, "") + "/" + suffix);
  if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
    throw Error("模型地址必须是 HTTP(S) URL");
  return u.href;
}
export function createProviders(store) {
  async function call(kind, url, config, body, signal, stream = false) {
    if (!config.apiKey)
      throw Error(
        `请先在设置中保存${kind === "speech" ? "语音" : "文本模型"}密钥`,
      );
    const all = store.settings(),
      secrets = [all.speech.apiKey, all.text.apiKey, config.apiKey];
    const log = {
      id: crypto.randomUUID(),
      created: new Date().toISOString(),
      kind,
      url: redact(url, secrets),
      method: body ? "POST" : "GET",
      request: body || null,
      status: "pending",
      duration: 0,
    };
    store.put("logs", redact(log, secrets));
    const start = Date.now();
    try {
      const r = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(stream ? { "X-DashScope-SSE": "enable" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.any([
          signal || new AbortController().signal,
          AbortSignal.timeout(180000),
        ]),
      });
      log.httpStatus = r.status;
      if (!r.ok) {
        const message = (await r.text()).slice(0, 10000);
        throw Error(`HTTP ${r.status}: ${message}`);
      }
      let result;
      if (stream) {
        result = { events: [], chunks: [] };
        let pending = "";
        const decoder = new TextDecoder();
        const parse = (block) => {
          const data = block
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).trim())
            .join("\n");
          if (!data || data === "[DONE]") return;
          const e = JSON.parse(data);
          if (e.code) throw Error(`${e.code}: ${e.message || ""}`);
          if (e.output?.audio?.data)
            result.chunks.push(Buffer.from(e.output.audio.data, "base64"));
          const { audio, ...rest } = e.output || {};
          result.events.push({
            ...e,
            output: {
              ...rest,
              audio: audio
                ? { ...audio, data: audio.data ? "[audio chunk]" : "" }
                : undefined,
            },
          });
          if (e.output?.audio?.url) result.url = e.output.audio.url;
          if (e.usage) result.usage = e.usage;
          if (e.request_id) result.request_id = e.request_id;
          if (e.output?.finish_reason === "stop") result.finished = true;
        };
        for await (const bytes of r.body) {
          pending += decoder.decode(bytes, { stream: true }).replace(/\r/g, "");
          let i;
          while ((i = pending.indexOf("\n\n")) >= 0) {
            parse(pending.slice(0, i));
            pending = pending.slice(i + 2);
          }
        }
        pending += decoder.decode();
        if (pending.trim()) parse(pending);
        if (!result.finished) throw Error("SSE 流中断：未收到 stop 事件");
        log.response = {
          events: result.events,
          usage: result.usage,
          request_id: result.request_id,
        };
      } else {
        result = await r.json();
        if (result.code) throw Error(`${result.code}: ${result.message || ""}`);
        log.response = result;
      }
      log.status = "success";
      return result;
    } catch (e) {
      log.status = signal?.aborted ? "cancelled" : "error";
      log.error = redact(e.message, secrets);
      throw Error(log.error);
    } finally {
      log.duration = Date.now() - start;
      store.put("logs", redact(log, secrets));
    }
  }
  return {
    models(config) {
      return call("text", textUrl(config.baseUrl, "models"), config);
    },
    chat(config, messages, signal) {
      return call(
        "text",
        textUrl(config.baseUrl, "chat/completions"),
        config,
        { model: config.model, messages, stream: false },
        signal,
      );
    },
    speech(config, segment, signal) {
      return call(
        "speech",
        speechUrl(config),
        config,
        ttsBody(segment),
        signal,
        segment.word_timestamp_enabled,
      );
    },
  };
}
