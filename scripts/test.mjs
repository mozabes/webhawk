// Bundles the bot and runs its parts side by side.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

const outfile = join(mkdtempSync(join(tmpdir(), 'webhawk-')), 'bot.mjs');
await build({ entryPoints: ['scripts/bot.ts'], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error' });
const parts = [['seeker'], ...[0, 1, 2].map((f) => ['keen', `${f}`]), ...[1, 3, 6].flatMap((w) => ['gentle', 'weave'].map((p) => ['survive', `${w}`, p]))];
let failed = false;
const run = (args) => new Promise((done) => {
  let text = '';
  const p = spawn(process.execPath, [outfile, ...args]);
  p.stdout.on('data', (d) => (text += d)); p.stderr.on('data', (d) => (text += d));
  p.on('close', (code) => { process.stdout.write(text); failed ||= code !== 0; done(); });
});
await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() >> 1)) }, async () => { while (parts.length) await run(parts.shift()); }));
process.exit(failed ? 1 : 0);
