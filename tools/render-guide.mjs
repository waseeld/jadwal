// Renders the bookmark guides (public/guide-bookmark.js) as sharp videos: every frame is drawn at
// a fixed clock at 2× size (1080×1560 for the phones, 1920×1200 for the computer) and encoded by
// ffmpeg (H.264, plays on iPhone and Android). Sharper than tools/record-guide.mjs, which records
// the canvas live with the browser's own encoder.
// Usage: start the plain site (npm run dev), then: node tools/render-guide.mjs [http://localhost:3000] [pc|iphone|android]
// Needs ffmpeg and Edge, Chrome or Brave. Writes public/guide-bm-<kind>-ar.mp4 and -en.mp4.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const kinds = process.argv[3] ? [process.argv[3]] : ['pc', 'iphone', 'android'];
const SCALE = 2, FPS = 30, BATCH = 20;
const exe = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => existsSync(p));
if (!exe) { console.error('No Edge or Chrome found.'); process.exit(1); }
const port = 9300 + Math.floor(Math.random() * 500);
const args = ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'jadwal-render-'))}`, `${origin}/#/terms`];
if (process.platform === 'linux' && process.getuid?.() === 0) args.unshift('--no-sandbox');
const child = spawn(exe, args, { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets = [];
for (let i = 0; i < 40 && !targets.length; i++) {
  await sleep(250);
  try { targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page'); } catch { /* not up yet */ }
}
if (!targets.length) { console.error('Browser did not start.'); child.kill(); process.exit(1); }
const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const waiting = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const run = (expression) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); })
  .then((m) => { if (m.result.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 400)); return m.result.result.value; });
await sleep(1500);

const out = fileURLToPath(new URL('../public/', import.meta.url));
for (const kind of kinds) for (const lang of ['ar', 'en']) {
  const info = await run(`(async () => {
    const m = await import('/guide-bookmark.js'); const { STR } = await import('/i18n.js');
    for (const w of [400, 500, 600, 700]) await document.fonts.load(w + ' 20px "Readex Pro"', 'جدول abc');
    const g = m.BM_GUIDES['${kind}'], c = document.createElement('canvas');
    c.width = Math.round(g.W * ${SCALE} / 2) * 2; c.height = Math.round(g.H * ${SCALE} / 2) * 2;
    Object.assign(window, { _g: g, _L: STR['${lang}'].bmGuide, _c: c, _x: c.getContext('2d') });
    return { W: c.width, H: c.height, LEN: g.steps[g.steps.length - 1], SPEED: m.GUIDE_SPEED };
  })()`);
  const frames = Math.ceil(info.LEN / info.SPEED / 1000 * FPS), file = join(out, `guide-bm-${kind}-${lang}.mp4`);
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < frames; f += BATCH) {
    const list = await run(`(() => { const o = [];
      for (let f = ${f}; f < Math.min(${frames}, ${f + BATCH}); f++) {
        const t = Math.min(f / ${FPS} * 1000 * ${info.SPEED}, ${info.LEN} - 1);
        _x.setTransform(1, 0, 0, 1, 0, 0); _x.clearRect(0, 0, _c.width, _c.height); _x.setTransform(${SCALE}, 0, 0, ${SCALE}, 0, 0);
        _g.draw(_x, t, _L); o.push(_c.toDataURL('image/jpeg', .97).split(',')[1]);
      } return o; })()`);
    for (const b of list) if (!ff.stdin.write(Buffer.from(b, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  const code = await new Promise((r) => ff.on('close', r));
  console.log(code === 0 ? `${kind} ${lang}: ${file} (${info.W}×${info.H}, ${frames} frames)` : `${kind} ${lang}: ffmpeg failed (${code})`);
}
ws.close(); child.kill();
