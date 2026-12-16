import fs from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';

export function createSampleDownloader({ root, voices, fetcher = fetch }) {
  const samples = [...new Map(voices.flatMap(v => v.samples).map(s => [s.path, s])).values()];
  const fileFor = s => path.join(root, 'docs/audio-details', s.path.startsWith('/samples/base/') ? 'play-sample' : 'system-samples', s.path.replace(/^\/samples\/(base|system)\//, ''));
  let state = { status: 'idle', total: samples.length, completed: 0, downloaded: 0, failed: 0, phase: '', bytes: 0, totalBytes: 0, errors: [] };
  let running;
  const exists = async s => { try { return (await fs.stat(fileFor(s))).size > 0; } catch { return false; } };
  const snapshot = () => structuredClone(state);
  async function inspect() {
    if (running) return snapshot();
    const completed = (await Promise.all(samples.map(exists))).filter(Boolean).length;
    if (!running) state = { ...state, completed };
    return snapshot();
  }
  async function save(s, bytes) {
    const b = Buffer.from(bytes);
    if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw Error('样本不是有效的 WAV 文件');
    const file = fileFor(s);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = file + '.part';
    try { await fs.writeFile(temp, b); await fs.rename(temp, file); }
    finally { await fs.rm(temp, { force: true }); }
    state.completed++;
    state.downloaded++;
  }
  async function run() {
    state = { status: 'running', total: samples.length, completed: 0, downloaded: 0, failed: 0, phase: '检查缺失样本', bytes: 0, totalBytes: 0, errors: [] };
    const missing = [];
    for (const s of samples) { if (await exists(s)) state.completed++; else missing.push(s); }
    const base = missing.filter(s => s.path.startsWith('/samples/base/'));
    if (base.length) {
      state.phase = '下载基础音色包（首次下载可能较久）';
      try {
        const r = await fetcher('https://g-adoc.alcasset.com/media/maas_docs/sfm-cn/zh/files/6a4b3c2d1e0f9016.zip', { signal: AbortSignal.timeout(600000) });
        if (!r.ok) throw Error(`基础音色包 HTTP ${r.status}`);
        state.totalBytes = Number(r.headers.get('content-length')) || 0;
        const chunks = [];
        for await (const chunk of r.body) { chunks.push(Buffer.from(chunk)); state.bytes += chunk.length; }
        state.phase = '解压基础音色包';
        const wanted = new Map(base.map(s => [path.basename(s.path), s]));
        const zip = unzipSync(Buffer.concat(chunks), { filter: entry => wanted.has(entry.name.split('/').pop()) });
        for (const [name, bytes] of Object.entries(zip)) {
          const key = name.split('/').pop(), s = wanted.get(key);
          if (!s) continue;
          await save(s, bytes);
          wanted.delete(key);
        }
        if (wanted.size) throw Error(`音色包缺少 ${wanted.size} 个样本`);
      } catch (e) { state.errors.push(e.message); }
    }
    state.phase = '下载系统音色样本';
    const system = missing.filter(s => s.path.startsWith('/samples/system/'));
    let cursor = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (cursor < system.length) {
        const s = system[cursor++];
        try {
          if (!s.url) throw Error('缺少下载地址');
          const r = await fetcher(s.url, { signal: AbortSignal.timeout(60000) });
          if (!r.ok) throw Error(`HTTP ${r.status}`);
          await save(s, await r.arrayBuffer());
        } catch (e) { state.errors.push(`${s.path}: ${e.message}`); }
      }
    }));
    state.failed = state.total - state.completed;
    state.status = state.failed ? 'error' : 'success';
    state.phase = state.failed ? '部分样本下载失败，可重试' : '所有试听样本已就绪';
  }
  return {
    inspect,
    start() {
      if (!running) running = run().catch(e => {
        state.status = 'error'; state.phase = '下载失败，可重试'; state.errors.push(e.message);
        state.failed = state.total - state.completed;
      }).finally(() => { running = null; });
      return snapshot();
    },
    async wait() { await running; return snapshot(); },
  };
}
