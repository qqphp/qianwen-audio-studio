import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { unzipSync } from "fflate";
import { createApp, voices } from "../server/index.js";
import { defaults, validateSegment, ttsBody } from "../shared/contract.js";
import { redact, speechUrl } from "../server/providers.js";
import { createStore } from "../server/store.js";
const segment = (patch = {}) => ({
  ...defaults,
  text: "你好，这是接口测试。",
  speaker: "旁白",
  ...patch,
});
function wav() {
  const b = Buffer.alloc(4800 + 44);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24);
  b.writeUInt32LE(48000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(4800, 40);
  return b;
}
test("contract prevents incompatible voice, region, unsupported controls, malformed parameters", () => {
  assert.equal(
    validateSegment(segment(), voices, "cn-beijing").voice,
    defaults.voice,
  );
  for (const p of [
    { voice: "longanlingxin", model: defaults.model },
    { format: "opus", sample_rate: 44100 },
    { volume: 101 },
    { rate: 0 },
    { seed: 3.5 },
    { language_hints: ["zh", "en"] },
    { hot_fix: { replace: "bad" } },
    {
      voice: "loongmary",
      model: "qwen-audio-3.0-tts-flash",
      instruction: "温柔",
    },
  ])
    assert.throws(() => validateSegment(segment(p), voices, "cn-beijing"));
  assert.throws(() =>
    validateSegment(
      segment({ voice: "yuxiaoyun_v3.1" }),
      voices,
      "ap-southeast-1",
    ),
  );
  assert.throws(() =>
    validateSegment(
      segment({ voice: "longanlingxin", custom_voice: true }),
      voices,
      "cn-beijing",
    ),
  );
  assert.equal(
    ttsBody(segment({ speaker: "speaker", custom_voice: true })).input.speaker,
    undefined,
  );
  assert.equal(ttsBody(segment()).input.bit_rate, undefined);
  assert.equal(ttsBody(segment({ format: "opus" })).input.bit_rate, 32);
  assert.equal(
    speechUrl({
      endpoint: "https://{WorkspaceId}.{Region}.maas.aliyuncs.com/tts",
      workspaceId: "test",
      region: "cn-beijing",
    }),
    "https://test.cn-beijing.maas.aliyuncs.com/tts",
  );
  assert.equal(
    redact("Bearer secret and sk-1234567890", ["secret"]),
    "Bearer [REDACTED] and [REDACTED]",
  );
});
test("voice catalog has complete supplied lists, valid downloaded samples and per-model system counts", async () => {
  const counts = {};
  for (const v of voices) {
    counts[v.model] ??= { base: 0, system: 0 };
    counts[v.model][v.category === "基础音色" ? "base" : "system"]++;
    for (const s of v.samples) {
      const file = path.resolve(
        s.path.startsWith("/samples/base/")
          ? "docs/audio-details/play-sample/" + s.path.split("/").pop()
          : "docs/audio-details/system-samples/" +
              s.path.replace("/samples/system/", ""),
      );
      const b = await fs.readFile(file);
      assert.equal(b.toString("ascii", 0, 4), "RIFF");
    }
  }
  assert.deepEqual(counts, {
    "qwen-audio-3.0-tts-flash": { base: 597, system: 12 },
    "qwen-audio-3.0-tts-plus": { base: 597, system: 2 },
    "qwen-audio-3.1-tts-plus": { base: 0, system: 4 },
    "qwen-audio-3.1-tts-flash": { base: 0, system: 153 },
  });
  assert.equal(
    new Set(voices.map((v) => v.model + "/" + v.id)).size,
    voices.length,
  );
});
test("end-to-end: settings, models, AI scripts, all job types, SSE, retry, cancellation, persistence and exports", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "qianwen-test-")),
    requests = [];
  let fail = true,
    delayStarted = false,
    speechProbes = 0;
  const seeded = createStore(dir);
  const interruptedId = crypto.randomUUID();
  seeded.put("jobs", {
    id: interruptedId,
    created: new Date().toISOString(),
    type: "single",
    title: "interrupted",
    status: "running",
    segments: [{ ...segment(), status: "running" }],
  });
  seeded.close();
  const upstream = http.createServer(async (req, res) => {
    if (req.url === "/tts" && req.method === "GET") {
      speechProbes++;
      res.statusCode = 405;
      return res.end("Use POST for synthesis");
    }
    if (req.url === "/audio.wav") {
      res.setHeader("Content-Type", "audio/wav");
      return res.end(wav());
    }
    if (req.url === "/audio.pcm") {
      res.setHeader("Content-Type", "application/octet-stream");
      return res.end(wav().subarray(44));
    }
    let raw = "";
    for await (const b of req) raw += b;
    const body = raw ? JSON.parse(raw) : null;
    requests.push({ url: req.url, headers: req.headers, body });
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v1/models")
      return res.end(JSON.stringify({ data: [{ id: "test-text-model" }] }));
    if (req.url === "/v1/chat/completions") {
      const user = JSON.parse(body.messages[1].content),
        system = body.messages[0].content;
      const content =
        user.text === "bad-json"
          ? "not JSON"
          : system.includes("只返回整理后的正文")
            ? "整理后的口播文稿。"
            : JSON.stringify({
                version: 1,
                title: "AI 剧本",
                segments: [
                  segment({ text: "第一段。" }),
                  segment({ text: "第二段。", voice: "longanlingxin_v3.1" }),
                ],
              });
      return res.end(
        JSON.stringify({
          choices: [{ message: { content } }],
          usage: { total_tokens: 20 },
        }),
      );
    }
    if (req.url === "/tts") {
      if (body.input.text === "fail-once" && fail) {
        fail = false;
        res.statusCode = 429;
        return res.end(JSON.stringify({ message: "rate limit" }));
      }
      if (body.input.text === "delay") {
        delayStarted = true;
        const timer = setTimeout(
          () =>
            res.end(
              JSON.stringify({
                output: { audio: { url: upstreamUrl + "/audio.wav" } },
              }),
            ),
          30000,
        );
        req.on("close", () => clearTimeout(timer));
        timer.unref();
        return;
      }
      if (req.headers["x-dashscope-sse"]) {
        res.setHeader("Content-Type", "text/event-stream");
        const events = [
          {
            output: {
              type: "sentence-synthesis",
              audio: { data: wav().toString("base64") },
            },
            request_id: "sse-test",
          },
          {
            output: {
              type: "sentence-end",
              sentence: {
                index: 0,
                words: [
                  {
                    text: "你",
                    begin_index: 0,
                    end_index: 1,
                    begin_time: 0,
                    end_time: 80,
                  },
                ],
              },
            },
            usage: { total_tokens: 7 },
          },
          { output: { finish_reason: "stop" }, usage: { total_tokens: 10 } },
        ];
        const bytes = Buffer.from(
          events
            .map(
              (e) => "event: result\r\ndata: " + JSON.stringify(e) + "\r\n\r\n",
            )
            .join(""),
        );
        res.write(bytes.subarray(0, 37));
        res.write(bytes.subarray(37, 500));
        return res.end(bytes.subarray(500));
      }
      return res.end(
        JSON.stringify({
          output: {
            audio: {
              url:
                upstreamUrl +
                (body.input.format === "pcm" ? "/audio.pcm" : "/audio.wav"),
            },
            finish_reason: "stop",
          },
          request_id: "request-test",
          usage: { characters: 10 },
        }),
      );
    }
    res.statusCode = 404;
    res.end("{}");
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const upstreamUrl = `http://127.0.0.1:${upstream.address().port}`;
  const { app, store, active } = createApp({ dataDir: dir }),
    server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, method = "GET", body) => {
    const r = await fetch(base + "/api" + url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const value = await r.json();
    return { status: r.status, value };
  };
  const wait = async (
    id,
    predicate = (j) => !["queued", "running"].includes(j.status),
  ) => {
    for (let n = 0; n < 150; n++) {
      const { value: j } = await call("/jobs/" + id);
      if (predicate(j)) return j;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw Error("job timeout");
  };
  t.after(async () => {
    for (const c of active.values()) c.abort();
    server.closeAllConnections();
    upstream.closeAllConnections();
    await Promise.all([
      new Promise((r) => server.close(r)),
      new Promise((r) => upstream.close(r)),
    ]);
    store.close();
    if (
      path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep) &&
      path.basename(dir).startsWith("qianwen-test-")
    )
      await fs.rm(dir, { recursive: true, force: true });
  });
  const key = "secret-credential-for-test";
  await t.test(
    "encrypted settings preserve saved secrets, mask responses and reject foreign origins",
    async () => {
      assert.equal(
        (
          await call("/settings", "PUT", {
            speech: {
              endpoint: upstreamUrl + "/tts",
              workspaceId: "workspace",
              apiKey: key,
            },
            text: {
              baseUrl: upstreamUrl + "/v1",
              apiKey: key,
              model: "test-text-model",
            },
          })
        ).status,
        200,
      );
      const settings = (await call("/settings")).value;
      assert.equal(settings.speech.hasKey, true);
      assert.equal(settings.speech.apiKey, undefined);
      await call("/settings", "PUT", { speech: { apiKey: "" } });
      assert.equal(store.settings().speech.apiKey, key);
      const foreign = await fetch(base + "/api/settings", {
        headers: { Origin: "https://example.com" },
      });
      assert.equal(foreign.status, 403);
      const db = await fs.readFile(path.join(dir, "studio.sqlite-wal"));
      assert.equal(db.includes(Buffer.from(key)), false);
    },
  );
  await t.test(
    "model discovery and AI processing use guide, available voices and a validated fixed schema",
    async () => {
      assert.deepEqual((await call("/models", "POST", {})).value.models, [
        "test-text-model",
      ]);
      assert.equal(
        (await call("/text", "POST", { mode: "rewrite", text: "原文" })).value
          .text,
        "整理后的口播文稿。",
      );
      for (const mode of ["split", "plan"]) {
        const r = await call("/text", "POST", {
          mode,
          text: "故事",
          model: defaults.model,
        });
        assert.equal(r.status, 200);
        assert.equal(r.value.plan.version, 1);
        assert.equal(r.value.plan.segments.length, 2);
      }
      assert.equal(
        (await call("/text", "POST", { mode: "plan", text: "bad-json" }))
          .status,
        400,
      );
      assert.ok(
        requests
          .filter((r) => r.url.endsWith("completions"))
          .every((r) =>
            r.body.messages[0].content.includes("情感、风格与副语言标签"),
          ),
      );
      assert.equal(
        (await call("/jobs", "POST", { type: "model", segments: [segment()] }))
          .status,
        400,
      );
    },
  );
  await t.test(
    "network settings migrate without losing keys; connectivity tests never synthesize",
    async () => {
      assert.equal((await call("/settings")).value.text.network.mode, "system");
      assert.equal(
        (
          await call("/settings", "PUT", {
            text: {
              network: { mode: "proxy", proxyUrl: "socks5://localhost:7890" },
            },
          })
        ).status,
        400,
      );
      assert.equal(store.settings().text.apiKey, key);
      const textProbe = await call("/network/test", "POST", {
        kind: "text",
        config: { network: { mode: "direct", proxyUrl: "" } },
      });
      assert.equal(textProbe.status, 200);
      assert.equal(textProbe.value.network.route, "direct");
      assert.equal(
        store.settings().text.network.mode,
        "system",
        "testing must not persist form changes",
      );
      const before = requests.filter((r) => r.url === "/tts").length;
      const speechProbe = await call("/network/test", "POST", {
        kind: "speech",
      });
      assert.equal(speechProbe.status, 200);
      assert.equal(speechProbe.value.httpStatus, 405);
      assert.equal(speechProbes, 1);
      assert.equal(
        requests.filter((r) => r.url === "/tts").length,
        before,
        "test must not create any paid POST",
      );
      assert.equal(
        (
          await call("/settings", "PUT", {
            text: { network: { mode: "direct", proxyUrl: "" } },
          })
        ).status,
        200,
      );
      assert.equal(store.settings().text.network.mode, "direct");
      await call("/settings", "PUT", {
        text: { network: { mode: "system", proxyUrl: "" } },
      });
    },
  );
  await t.test(
    "all four workflows persist playable audio, multi-segment merge and ZIP export",
    async () => {
      for (const type of ["full", "single", "fine", "model"]) {
        const response = await call("/jobs", "POST", {
          type,
          title: "test-" + type,
          confirmed: true,
          segments:
            type === "fine"
              ? [segment(), segment({ text: "第二段。" })]
              : [segment()],
        });
        assert.equal(response.status, 202);
        const j = await wait(response.value.id);
        assert.equal(j.status, "success");
        assert.equal(j.segments[0].requestId, "request-test");
        const audio = Buffer.from(
          await (await fetch(base + j.segments[0].preview)).arrayBuffer(),
        );
        assert.deepEqual(audio, wav());
        if (type === "fine") {
          assert.ok(j.combined, j.mergeError);
          assert.equal((await fetch(base + j.combined)).status, 200);
        }
        const archive = Buffer.from(await (
          await fetch(base + "/api/jobs/" + j.id + "/download")
        ).arrayBuffer());
        const end = archive.length - 22;
        assert.equal(archive.readUInt32LE(end), 0x06054b50);
        let offset = archive.readUInt32LE(end + 16);
        const count = archive.readUInt16LE(end + 10);
        for (let i = 0; i < count; i++) {
          assert.equal(archive.readUInt32LE(offset), 0x02014b50);
          const local = archive.readUInt32LE(offset + 42);
          const nameLength = archive.readUInt16LE(offset + 28);
          const name = archive.toString("utf8", offset + 46, offset + 46 + nameLength);
          assert.equal(archive.readUInt32LE(local), 0x04034b50);
          assert.equal(archive.readUInt16LE(local + 6), archive.readUInt16LE(offset + 8), `${name}: ZIP header flags must match`);
          assert.equal(archive.readUInt16LE(local + 8), archive.readUInt16LE(offset + 10));
          const dataStart = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
          const descriptor = dataStart + archive.readUInt32LE(offset + 20);
          assert.equal(archive.readUInt32LE(descriptor), 0x08074b50);
          assert.deepEqual(archive.subarray(descriptor + 4, descriptor + 16), archive.subarray(offset + 16, offset + 28), `${name}: CRC and sizes must match`);
          offset += 46 + nameLength + archive.readUInt16LE(offset + 30) + archive.readUInt16LE(offset + 32);
        }
        assert.equal(offset, end);
        const zip = unzipSync(archive);
        assert.ok(zip["script.json"]);
        assert.ok(zip["audio/001.wav"]);
        assert.deepEqual(Buffer.from(zip["audio/001.wav"]), audio);
        assert.equal(JSON.parse(Buffer.from(zip["script.json"]).toString()).id, j.id);
      }
    },
  );
  await t.test(
    "restarted tasks are interrupted and PCM is preserved with a playable WAV preview",
    async () => {
      const restored = (await call("/jobs/" + interruptedId)).value;
      assert.equal(restored.status, "interrupted");
      assert.equal(restored.segments[0].status, "error");
      const { value } = await call("/jobs", "POST", {
        type: "single",
        segments: [segment({ format: "pcm" })],
      });
      const j = await wait(value.id);
      assert.equal(j.status, "success");
      const raw = Buffer.from(
        await (await fetch(base + j.segments[0].audio)).arrayBuffer(),
      );
      const preview = Buffer.from(
        await (await fetch(base + j.segments[0].preview)).arrayBuffer(),
      );
      assert.deepEqual(raw, wav().subarray(44));
      assert.deepEqual(preview, wav());
    },
  );
  await t.test(
    "SSE concatenates binary chunks, retains final cumulative usage and word timestamps",
    async () => {
      const { value } = await call("/jobs", "POST", {
        type: "single",
        segments: [segment({ word_timestamp_enabled: true })],
      });
      const j = await wait(value.id);
      assert.equal(j.status, "success");
      assert.equal(j.segments[0].usage.total_tokens, 10);
      assert.equal(j.segments[0].timestamps[0].sentence.words[0].text, "你");
    },
  );
  await t.test(
    "partial failures retry only unsuccessful segments; cancel stops subsequent segments",
    async () => {
      const { value } = await call("/jobs", "POST", {
        type: "fine",
        segments: [segment(), segment({ text: "fail-once" })],
      });
      let j = await wait(value.id);
      assert.equal(j.status, "partial");
      const firstCount = requests.filter(
        (r) => r.url === "/tts" && r.body.input.text === segment().text,
      ).length;
      await call("/jobs/" + j.id + "/retry", "POST", {});
      j = await wait(j.id);
      assert.equal(j.status, "success");
      assert.equal(
        requests.filter(
          (r) => r.url === "/tts" && r.body.input.text === segment().text,
        ).length,
        firstCount,
      );
      const delayed = (
        await call("/jobs", "POST", {
          type: "fine",
          segments: [
            segment({ text: "delay" }),
            segment({ text: "must-not-run" }),
          ],
        })
      ).value;
      for (let n = 0; n < 50 && !delayStarted; n++)
        await new Promise((r) => setTimeout(r, 10));
      assert.ok(delayStarted);
      assert.equal(
        (await call("/jobs/" + delayed.id + "/cancel", "POST", {})).status,
        200,
      );
      assert.equal((await wait(delayed.id)).status, "cancelled");
      assert.equal(
        requests.some((r) => r.body?.input?.text === "must-not-run"),
        false,
      );
    },
  );
  await t.test(
    "request logs redact keys, include upstream errors and survive storage reopen",
    async () => {
      const { value: logs } = await call("/logs");
      assert.ok(logs.some((l) => l.httpStatus === 429 && l.status === "error"));
      assert.ok(logs.some((l) => l.kind === "text"));
      assert.ok(logs.some((l) => l.kind === "speech"));
      assert.equal(JSON.stringify(logs).includes(key), false);
      const other = createStore(dir);
      assert.ok(other.list("jobs").length >= 7);
      assert.equal(other.settings().speech.apiKey, key);
      other.close();
      const jobs = (await call("/jobs")).value;
      assert.equal((await call("/jobs/" + jobs[0].id, "DELETE")).status, 200);
      assert.equal((await call("/jobs/" + jobs[0].id)).status, 404);
    },
  );
});
