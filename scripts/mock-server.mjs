// Isolated local provider for manual UI acceptance. Never calls paid APIs.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/index.js";
import { defaults } from "../shared/contract.js";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mock = express();
mock.use(express.json({ limit: "3mb" }));
mock.get("/v1/models", (req, res) =>
  res.json({ data: [{ id: "local-qa-model" }] }),
);
mock.post("/v1/chat/completions", (req, res) => {
  const raw = JSON.parse(req.body.messages[1].content);
  res.json({
    choices: [
      {
        message: {
          content: req.body.messages[0].content.includes("只返回整理后的正文")
            ? "这是整理后的配音文稿。"
            : JSON.stringify({
                version: 1,
                title: "雨夜来信",
                segments: [
                  {
                    ...defaults,
                    speaker: "旁白",
                    text: "[serious]雨停了，窗外亮起一盏灯。",
                    voice: "longanlingxin_v3.1",
                  },
                  {
                    ...defaults,
                    speaker: "小女孩",
                    text: "[curious]那是给我的信吗？",
                    voice: "longanhuan_v3.1",
                  },
                ],
              }),
        },
      },
    ],
  });
});
mock.post("/tts", async (req, res) => {
  await new Promise((r) => setTimeout(r, 500));
  res.json({
    output: {
      audio: { url: "http://127.0.0.1:3003/sample.wav" },
      finish_reason: "stop",
    },
    request_id: "local-ui-qa",
    usage: { characters: req.body.input.text.length },
  });
});
mock.get("/sample.wav", (req, res) =>
  res.sendFile(
    path.join(
      root,
      "docs/audio-details/system-samples/qwen-audio-3.1-tts-flash/longanlingxin_v3.1-1.wav",
    ),
  ),
);
mock.listen(3003, "127.0.0.1");
const { app, store } = createApp({
  dataDir: path.join(root, "artifacts/qa-data"),
});
store.saveSettings({
  speech: {
    endpoint: "http://127.0.0.1:3003/tts",
    workspaceId: "local-test",
    region: "cn-beijing",
    apiKey: "local-mock-only",
  },
  text: {
    baseUrl: "http://127.0.0.1:3003/v1",
    apiKey: "local-mock-only",
    model: "local-qa-model",
  },
});
app.listen(3002, "127.0.0.1", () =>
  console.log("Isolated mock UI: http://127.0.0.1:3002 (no paid API calls)"),
);
