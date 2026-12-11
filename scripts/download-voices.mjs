import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const voices = JSON.parse(
  await fs.readFile(path.join(root, "shared/voices.json"), "utf8"),
);
const tasks = voices.flatMap((v) => v.samples.filter((s) => s.url));
const baseNames = new Set(
  voices.flatMap((v) =>
    v.samples
      .filter((s) => s.path.startsWith("/samples/base/"))
      .map((s) => s.path.split("/").pop()),
  ),
);
const missing = [];
for (const name of baseNames) {
  try {
    await fs.access(path.join(root, "docs/audio-details/play-sample", name));
  } catch {
    missing.push(name);
  }
}
if (missing.length) {
  console.log(
    `Downloading official base voice package for ${missing.length} missing samples...`,
  );
  const response = await fetch(
    "https://g-adoc.alcasset.com/media/maas_docs/sfm-cn/zh/files/6a4b3c2d1e0f9016.zip",
    { signal: AbortSignal.timeout(600000) },
  );
  if (!response.ok) throw Error(`Base package HTTP ${response.status}`);
  const wanted = new Set(missing),
    zip = unzipSync(new Uint8Array(await response.arrayBuffer()), {
      filter: (entry) => wanted.has(entry.name.split("/").pop()),
    });
  const dir = path.join(root, "docs/audio-details/play-sample");
  await fs.mkdir(dir, { recursive: true });
  for (const [name, bytes] of Object.entries(zip)) {
    const filename = name.split("/").pop();
    if (!wanted.has(filename)) continue;
    if (Buffer.from(bytes).toString("ascii", 0, 4) !== "RIFF")
      throw Error(`Invalid base WAV: ${filename}`);
    await fs.writeFile(path.join(dir, filename), bytes);
    wanted.delete(filename);
  }
  if (wanted.size)
    throw Error(`Official ZIP is missing ${wanted.size} expected samples`);
}
let cursor = 0,
  done = 0;
const errors = [];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (cursor < tasks.length) {
      const s = tasks[cursor++],
        file = path.join(
          root,
          "docs/audio-details/system-samples",
          s.path.replace("/samples/system/", ""),
        );
      try {
        await fs.access(file);
        done++;
        continue;
      } catch {}
      try {
        const r = await fetch(s.url, { signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        const b = Buffer.from(await r.arrayBuffer());
        if (b.length < 44 || b.toString("ascii", 0, 4) !== "RIFF")
          throw Error("Not a WAV file");
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, b);
        done++;
      } catch (e) {
        errors.push({ url: s.url, error: e.message });
      }
    }
  }),
);
const report = {
  date: new Date().toISOString(),
  total: tasks.length,
  downloaded: done,
  errors,
};
await fs.writeFile(
  path.join(root, "docs/audio-details/download-report.json"),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report));
if (errors.length) process.exitCode = 1;
