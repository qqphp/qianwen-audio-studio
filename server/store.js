import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { networkDefaults } from "./network.js";
export function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const keyPath = path.join(dir, "secret.key");
  if (!fs.existsSync(keyPath))
    fs.writeFileSync(keyPath, crypto.randomBytes(32), { mode: 0o600 });
  const key = fs.readFileSync(keyPath),
    db = new DatabaseSync(path.join(dir, "studio.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv (id TEXT PRIMARY KEY, value TEXT); CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, created TEXT, value TEXT); CREATE TABLE IF NOT EXISTS logs (id TEXT PRIMARY KEY, created TEXT, value TEXT);",
  );
  const seal = (value) => {
    const iv = crypto.randomBytes(12),
      c = crypto.createCipheriv("aes-256-gcm", key, iv),
      b = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64");
  };
  const open = (value) => {
    const b = Buffer.from(value, "base64"),
      c = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    c.setAuthTag(b.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([c.update(b.subarray(28)), c.final()]).toString("utf8"),
    );
  };
  return {
    settings() {
      const r = db.prepare("SELECT value FROM kv WHERE id=?").get("settings");
      const settings = r
        ? open(r.value)
        : {
            speech: {
              endpoint:
                "https://{WorkspaceId}.{Region}.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer",
              workspaceId: "",
              region: "cn-beijing",
              apiKey: "",
            },
            text: {
              baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
              apiKey: "",
              model: "",
            },
          };
      for (const kind of ["speech", "text"])
        settings[kind].network = {
          ...networkDefaults,
          ...settings[kind].network,
        };
      return settings;
    },
    saveSettings(s) {
      db.prepare("INSERT OR REPLACE INTO kv VALUES (?,?)").run(
        "settings",
        seal(s),
      );
    },
    put(table, value) {
      if (!["jobs", "logs"].includes(table)) throw Error("Invalid table");
      db.prepare(`INSERT OR REPLACE INTO ${table} VALUES (?,?,?)`).run(
        value.id,
        value.created,
        JSON.stringify(value),
      );
    },
    list(table) {
      if (!["jobs", "logs"].includes(table)) throw Error("Invalid table");
      return db
        .prepare(`SELECT value FROM ${table} ORDER BY created DESC`)
        .all()
        .map((r) => JSON.parse(r.value));
    },
    getJob(id) {
      const r = db.prepare("SELECT value FROM jobs WHERE id=?").get(id);
      return r ? JSON.parse(r.value) : null;
    },
    delete(table, id) {
      if (!["jobs", "logs"].includes(table)) throw Error("Invalid table");
      db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
    },
    close() {
      db.close();
    },
  };
}
