import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSampleDownloader } from '../server/samples.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const voices = JSON.parse(await fs.readFile(path.join(root, 'shared/voices.json'), 'utf8'));
const downloader = createSampleDownloader({ root, voices });
downloader.start();
const timer = setInterval(async () => console.log(JSON.stringify(await downloader.inspect())), 2000);
try {
  const result = await downloader.wait();
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'success') process.exitCode = 1;
} finally { clearInterval(timer); }
