import express from "express";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Zip, ZipPassThrough } from "fflate";
import { once } from "node:events";
import { createSampleDownloader } from "./samples.js";
import { createStore } from "./store.js";
import { createProviders, redact, textUrl } from "./providers.js";
import { MODELS, validateSegment, defaults } from "../shared/contract.js";
import { validateNetwork } from "./network.js";
const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const voices = JSON.parse(
  fs.readFileSync(path.join(root, "shared/voices.json"), "utf8"),
);
export function createApp({ dataDir = path.join(root, "data") } = {}) {
  const app = express(),
    store = createStore(dataDir),
    providers = createProviders(store),
    active = new Map();
  const samples = createSampleDownloader({ root, voices });
  const audioDir = path.join(dataDir, "audio");
  fs.mkdirSync(audioDir, { recursive: true });
  const safeError = (e) => {
    const s = store.settings();
    return redact(e.message, [s.speech.apiKey, s.text.apiKey]);
  };
  app.use((req, res, next) => {
    const host = req.hostname;
    if (!["127.0.0.1", "localhost", "::1"].includes(host))
      return res.status(403).json({ error: "仅允许本机访问" });
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (
          !["127.0.0.1", "localhost", "[::1]"].includes(
            new URL(origin).hostname,
          )
        )
          return res.status(403).json({ error: "不允许的来源" });
      } catch {
        return res.sendStatus(403);
      }
    }
    next();
  });
  app.use(express.json({ limit: "3mb" }));
  app.get("/api/health", (req, res) =>
    res.json({ app: "qianwen-audio-studio", root, pid: process.pid }),
  );
  app.use("/audio", express.static(audioDir));
  app.use(
    "/samples/base",
    express.static(path.join(root, "docs/audio-details/play-sample")),
  );
  app.use(
    "/samples/system",
    express.static(path.join(root, "docs/audio-details/system-samples")),
  );
  for (const j of store.list("jobs"))
    if (["queued", "running"].includes(j.status)) {
      j.status = "interrupted";
      j.error = "服务曾重启，可重试未完成片段";
      for (const s of j.segments)
        if (s.status === "running") s.status = "error";
      store.put("jobs", j);
    }
  const publicSettings = () => {
    const s = store.settings();
    return {
      speech: { ...s.speech, apiKey: undefined, hasKey: !!s.speech.apiKey },
      text: { ...s.text, apiKey: undefined, hasKey: !!s.text.apiKey },
    };
  };
  app.get("/api/settings", (req, res) => res.json(publicSettings()));
  app.put("/api/settings", (req, res) => {
    const old = store.settings(),
      body = req.body;
    for (const section of ["speech", "text"])
      if (body[section]) {
        for (const key of section === "speech"
          ? ["endpoint", "workspaceId", "region", "apiKey"]
          : ["baseUrl", "apiKey", "model"])
          if (body[section][key] !== undefined) {
            if (typeof body[section][key] !== "string")
              throw Error("配置项必须是文本");
            if (key !== "apiKey" || body[section][key])
              old[section][key] = body[section][key].trim();
          }
        if (body[section].clearKey === true) old[section].apiKey = "";
        if (body[section].network !== undefined)
          old[section].network = validateNetwork(body[section].network);
      }
    if (
      !["cn-beijing", "ap-southeast-1", "eu-central-1"].includes(
        old.speech.region,
      )
    )
      throw Error("无效地域");
    textUrl(old.text.baseUrl, "models");
    store.saveSettings(old);
    res.json(publicSettings());
  });
  app.get("/api/samples/download", async (req, res) => res.json(await samples.inspect()));
  app.post("/api/samples/download", (req, res) => res.status(202).json(samples.start()));
  app.get("/api/voices", (req, res) => res.json(voices));
  app.get("/api/guide", (req, res) =>
    res
      .type("text/plain")
      .send(
        fs.readFileSync(path.join(root, "docs/qwen-audio-guide.md"), "utf8"),
      ),
  );
  app.post("/api/models", async (req, res) => {
    const saved = store.settings().text,
      c = {
        ...saved,
        baseUrl: req.body.baseUrl || saved.baseUrl,
        apiKey: req.body.apiKey || saved.apiKey,
        network: validateNetwork(req.body.network || saved.network),
      };
    const data = await providers.models(c);
    res.json({
      models: (data.data || []).map((m) => m.id).filter(Boolean),
      network: data.network,
    });
  });
  app.post("/api/network/test", async (req, res) => {
    const { kind, config = {} } = req.body;
    if (!["speech", "text"].includes(kind)) throw Error("无效的服务类型");
    const saved = store.settings()[kind];
    const c = { ...saved };
    for (const key of kind === "speech"
      ? ["endpoint", "workspaceId", "region"]
      : ["baseUrl"])
      if (config[key] !== undefined) {
        if (typeof config[key] !== "string") throw Error("配置项必须是文本");
        c[key] = config[key].trim();
      }
    if (config.apiKey) {
      if (typeof config.apiKey !== "string") throw Error("密钥必须是文本");
      c.apiKey = config.apiKey;
    }
    if (config.clearKey) c.apiKey = "";
    c.network = validateNetwork(config.network || saved.network);
    res.json(await providers.test(kind, c));
  });
  app.post("/api/text", async (req, res) => {
    const {
      text,
      instruction = "",
      mode = "rewrite",
      model = MODELS[0],
      params = {},
    } = req.body;
    if (typeof text !== "string" || !text.trim() || text.length > 100000)
      throw Error("请输入 1～100000 字文本");
    if (
      typeof instruction !== "string" ||
      !["rewrite", "split", "plan"].includes(mode) ||
      !MODELS.includes(model)
    )
      throw Error("无效的文本处理参数");
    const config = store.settings().text;
    if (!config.model) throw Error("请先选择文本模型");
    const guide = fs.readFileSync(
      path.join(root, "docs/qwen-audio-guide.md"),
      "utf8",
    );
    const available = voices.filter(
      (v) =>
        v.model === model && v.regions.includes(store.settings().speech.region),
    );
    const schema = {
      version: 1,
      title: "作品名称",
      segments: [
        {
          speaker: "旁白",
          text: "实际朗读文本",
          ...defaults,
          model,
          voice: available[0]?.id || defaults.voice,
        },
      ],
    };
    const system =
      mode === "rewrite"
        ? `你是配音文稿编辑。根据用户要求整理适合朗读的文本，只返回整理后的正文，不解释。不要添加用户未提供的事实。参考资料：\n${guide}`
        : `你是语音导演。将输入文本按角色、段落和表达效果拆分为固定 JSON 脚本。${mode === "split" ? "保留原文内容，仅拆分。" : "按用户要求编排人物及情绪。"}只返回 JSON，不加代码围栏。不在 text 中加入角色名或舞台说明。不得删减原文，除非用户明确要求。所有片段 model 必须为 ${model}，voice 从下方清单选择。可用参数与限制严格遵守资料。对象格式：${JSON.stringify(schema)}。片段最多 200 个。参考资料：\n${guide}\n本次可用音色：${JSON.stringify(available.map(({ id, name, traits, scene, language, ssml, instruction, timestamp }) => ({ id, name, traits, scene, language, ssml, instruction, timestamp })))}`;
    const result = await providers.chat(config, [
      { role: "system", content: system },
      {
        role: "user",
        content: JSON.stringify({
          text,
          requirements: instruction,
          defaults: params,
        }),
      },
    ]);
    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim())
      throw Error("模型未返回文本");
    if (mode === "rewrite") return res.json({ text: content });
    let plan;
    try {
      plan = JSON.parse(
        content.replace(/^\s*```(?:json)?\s*/, "").replace(/\s*```\s*$/, ""),
      );
    } catch {
      throw Error("文本模型返回的脚本不是有效 JSON，请调整要求后重试");
    }
    if (
      plan.version !== 1 ||
      !Array.isArray(plan.segments) ||
      !plan.segments.length ||
      plan.segments.length > 200
    )
      throw Error("脚本必须包含 version:1 和 1～200 个 segments");
    plan.segments = plan.segments.map((s) => {
      if (!available.some((v) => v.id === s.voice))
        throw Error("模型返回了不在当前可用清单内的音色，请重新编排");
      return validateSegment(
        { ...params, ...s, model },
        voices,
        store.settings().speech.region,
      );
    });
    res.json({ plan, usage: result.usage });
  });
  const save = (j) => {
    j.updated = new Date().toISOString();
    store.put("jobs", j);
  };
  async function runJob(j, indices) {
    const controller = new AbortController();
    active.set(j.id, controller);
    j.status = "running";
    delete j.error;
    delete j.combined;
    save(j);
    const config = { ...store.settings().speech };
    try {
      for (let i = 0; i < j.segments.length; i++) {
        if (controller.signal.aborted) break;
        if (indices && !indices.includes(i)) continue;
        const s = j.segments[i];
        if (s.status === "success" && !indices) continue;
        s.status = "running";
        delete s.error;
        save(j);
        try {
          const segment = validateSegment(s, voices, config.region),
            r = await providers.speech(config, segment, controller.signal);
          let bytes;
          const url = r.output?.audio?.url || r.url;
          if (url) {
            const parsed = new URL(url);
            if (!["http:", "https:"].includes(parsed.protocol))
              throw Error("音频 URL 协议无效");
            bytes = await providers.download(
              config,
              url,
              AbortSignal.any([controller.signal, AbortSignal.timeout(90000)]),
            );
          } else if (r.chunks?.length) bytes = Buffer.concat(r.chunks);
          else throw Error("服务未返回音频");
          if (!bytes.length) throw Error("服务返回空音频");
          const dir = path.join(audioDir, j.id);
          await fsp.mkdir(dir, { recursive: true });
          const name = `${String(i + 1).padStart(3, "0")}.${s.format}`;
          await fsp.writeFile(path.join(dir, name), bytes);
          s.audio = `/audio/${j.id}/${name}`;
          s.preview = s.audio;
          if (s.format === "pcm") {
            const wav = Buffer.alloc(44);
            wav.write("RIFF");
            wav.writeUInt32LE(bytes.length + 36, 4);
            wav.write("WAVEfmt ", 8);
            wav.writeUInt32LE(16, 16);
            wav.writeUInt16LE(1, 20);
            wav.writeUInt16LE(1, 22);
            wav.writeUInt32LE(s.sample_rate, 24);
            wav.writeUInt32LE(s.sample_rate * 2, 28);
            wav.writeUInt16LE(2, 32);
            wav.writeUInt16LE(16, 34);
            wav.write("data", 36);
            wav.writeUInt32LE(bytes.length, 40);
            await fsp.writeFile(
              path.join(dir, `${i + 1}-preview.wav`),
              Buffer.concat([wav, bytes]),
            );
            s.preview = `/audio/${j.id}/${i + 1}-preview.wav`;
          }
          s.usage = r.usage;
          s.requestId = r.request_id;
          if (r.events) {
            s.timestamps = r.events
              .filter((e) => e.output?.sentence?.words?.length)
              .map((e) => e.output);
            await fsp.writeFile(
              path.join(dir, `${i + 1}-timestamps.json`),
              JSON.stringify(s.timestamps, null, 2),
            );
          }
          s.status = "success";
        } catch (e) {
          s.status = controller.signal.aborted ? "cancelled" : "error";
          s.error = safeError(e);
        }
        save(j);
      }
      if (controller.signal.aborted)
        for (const s of j.segments)
          if (s.status === "queued") s.status = "cancelled";
      j.status = controller.signal.aborted
        ? "cancelled"
        : j.segments.every((s) => s.status === "success")
          ? "success"
          : j.segments.some((s) => s.status === "success")
            ? "partial"
            : "error";
      if (j.status === "success" && j.segments.length > 1) {
        try {
          const dir = path.join(audioDir, j.id),
            inputs = j.segments.flatMap((s) => [
              "-i",
              path.join(audioDir, s.preview.replace("/audio/", "")),
            ]);
          await exec(
            "ffmpeg",
            [
              "-y",
              ...inputs,
              "-filter_complex",
              j.segments
                .map(
                  (_, i) =>
                    `[${i}:a]aresample=24000,aformat=sample_fmts=s16:channel_layouts=mono[a${i}]`,
                )
                .join(";") +
                ";" +
                j.segments.map((_, i) => `[a${i}]`).join("") +
                `concat=n=${j.segments.length}:v=0:a=1[out]`,
              "-map",
              "[out]",
              path.join(dir, "combined.wav"),
            ],
            {
              timeout: 180000,
              windowsHide: true,
              maxBuffer: 1024 * 1024,
              signal: controller.signal,
            },
          );
          j.combined = `/audio/${j.id}/combined.wav`;
          delete j.mergeError;
        } catch {
          if (controller.signal.aborted) j.status = "cancelled";
          j.mergeError =
            "合并失败，请确认已安装 FFmpeg；各片段可单独播放和下载。";
        }
      }
    } catch (e) {
      j.status = controller.signal.aborted ? "cancelled" : "error";
      j.error = safeError(e);
    } finally {
      save(j);
      active.delete(j.id);
    }
  }
  app.get("/api/jobs", (req, res) => res.json(store.list("jobs")));
  app.get("/api/jobs/:id", (req, res) => {
    const j = store.getJob(req.params.id);
    if (!j) return res.status(404).json({ error: "作品不存在" });
    res.json(j);
  });
  app.post("/api/jobs", (req, res) => {
    const { type, title, segments, confirmed } = req.body;
    if (!["full", "single", "fine", "model"].includes(type))
      throw Error("无效任务类型");
    if (type === "model" && confirmed !== true) throw Error("请先确认配音脚本");
    if (!Array.isArray(segments) || !segments.length || segments.length > 200)
      throw Error("需要 1～200 个配音片段");
    if (type === "single" && segments.length !== 1)
      throw Error("单句配音只接受一段文本");
    const config = store.settings().speech;
    if (!config.apiKey) throw Error("请先在设置中保存语音密钥");
    const j = {
      id: crypto.randomUUID(),
      created: new Date().toISOString(),
      type,
      title: String(title || segments[0].text || "未命名作品").slice(0, 80),
      status: "queued",
      segments: segments.map((s) => ({
        ...validateSegment(s, voices, config.region),
        status: "queued",
      })),
    };
    save(j);
    res.status(202).json(j);
    void runJob(j);
  });
  app.post("/api/jobs/:id/cancel", (req, res) => {
    const c = active.get(req.params.id);
    if (!c) return res.status(409).json({ error: "任务已结束" });
    c.abort();
    res.json({ ok: true });
  });
  app.post("/api/jobs/:id/retry", (req, res) => {
    const j = store.getJob(req.params.id);
    if (!j) return res.sendStatus(404);
    if (active.has(j.id))
      return res.status(409).json({ error: "任务正在运行" });
    const indices =
      req.body.index === undefined
        ? j.segments
            .map((s, i) => (s.status !== "success" ? i : -1))
            .filter((i) => i >= 0)
        : [req.body.index];
    if (
      !indices.length ||
      indices.some((i) => !Number.isInteger(i) || !j.segments[i])
    )
      throw Error("没有可重试的片段");
    j.status = "queued";
    save(j);
    res.status(202).json(j);
    void runJob(j, indices);
  });
  app.delete("/api/jobs/:id", async (req, res) => {
    if (active.has(req.params.id))
      return res.status(409).json({ error: "请先取消正在运行的任务" });
    const j = store.getJob(req.params.id);
    if (j) {
      await fsp.rm(path.join(audioDir, j.id), { recursive: true, force: true });
      store.delete("jobs", j.id);
    }
    res.json({ ok: true });
  });
  app.get("/api/jobs/:id/download", async (req, res) => {
    const j = store.getJob(req.params.id);
    if (!j) return res.sendStatus(404);
    res.attachment(`qianwen-${j.id.slice(0, 8)}.zip`);
    const zip = new Zip((err, chunk, final) => {
      if (err) return res.destroy(err);
      if (final) {
        // fflate 0.8.4 omits the data-descriptor flag from the central directory.
        const directory = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        for (let offset = 0; directory.getUint32(offset, true) === 0x02014b50;) {
          directory.setUint16(offset + 8, directory.getUint16(offset + 8, true) | 0x08, true);
          offset += 46 + directory.getUint16(offset + 28, true) + directory.getUint16(offset + 30, true) + directory.getUint16(offset + 32, true);
        }
      }
      res.write(chunk);
      if (final) res.end();
    });
    const manifest = new ZipPassThrough("script.json");
    zip.add(manifest);
    manifest.push(Buffer.from(JSON.stringify(j, null, 2)), true);
    const dir = path.join(audioDir, j.id);
    const files = new Set(
      j.segments
        .flatMap((s) => [s.audio, s.preview])
        .concat(j.combined || [])
        .filter(Boolean)
        .map((p) => path.basename(p)),
    );
    for (let i = 0; i < j.segments.length; i++)
      if (j.segments[i].timestamps) files.add(`${i + 1}-timestamps.json`);
    for (const name of files) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      const entry = new ZipPassThrough("audio/" + name);
      zip.add(entry);
      for await (const chunk of fs.createReadStream(file)) {
        if (res.destroyed) {
          zip.terminate();
          return;
        }
        entry.push(chunk);
        if (res.writableNeedDrain) await once(res, "drain");
      }
      entry.push(new Uint8Array(), true);
    }
    zip.end();
  });
  app.get("/api/logs", (req, res) => res.json(store.list("logs")));
  app.delete("/api/logs", (req, res) => {
    for (const l of store.list("logs"))
      if (l.status !== "pending") store.delete("logs", l.id);
    res.json({ ok: true });
  });
  app.use("/api", (req, res) => res.status(404).json({ error: "接口不存在" }));
  app.use(express.static(path.join(root, "dist")));
  app.get("/{*path}", (req, res) => {
    if (fs.existsSync(path.join(root, "dist/index.html")))
      res.sendFile(path.join(root, "dist/index.html"));
    else res.status(404).send("开发模式请打开 http://127.0.0.1:5173");
  });
  app.use((err, req, res, next) => {
    res.status(400).json({ error: safeError(err) });
  });
  return { app, store, active };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { app } = createApp();
  app.listen(Number(process.env.PORT || 3001), "127.0.0.1", () =>
    console.log(
      `Qianwen Audio Studio: http://127.0.0.1:${process.env.PORT || 3001}`,
    ),
  );
}
