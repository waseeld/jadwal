// (For sharper videos use tools/render-guide.mjs, which needs ffmpeg.)
// Records the bookmark guides (public/guide-bookmark.js) as video files, one per device and language,
// at the slow speed the page uses (GUIDE_SPEED), so the site shows them in a normal video player.
// Usage: start the plain site (npm run dev), then: node tools/record-guide.mjs [http://localhost:3000] [pc|iphone|android]
// (all three when the second part is left out).
// Needs Microsoft Edge, Google Chrome or Brave installed. Writes public/guide-bm-pc-ar.mp4, -en.mp4,
// and the same for iphone and android (or .webm if the browser cannot record MP4). Each video is one loop.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const kinds = process.argv[3] ? [process.argv[3]] : ['pc', 'iphone', 'android'];
const browsers = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const exe = browsers.find((p) => existsSync(p));
if (!exe) { console.error('No Edge or Chrome found.'); process.exit(1); }
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'jadwal-rec-'));
const child = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--window-size=1280,800', `${origin}/#/terms`], { stdio: 'ignore' });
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
const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await sleep(1500);

// Runs inside the page: draw the guide on a canvas in real time (slowed down) and record it.
const recorder = (lang, kind) => `(async () => {
  const m = await import('/guide-bookmark.js');
  const g = m.BM_GUIDES['${kind}'];
  const LEN = g.steps[g.steps.length - 1], SPEED = m.GUIDE_SPEED;
  const { STR } = await import('/i18n.js');
  await document.fonts.load('600 20px "Readex Pro"', 'جدول abc'); await document.fonts.load('700 20px "Readex Pro"', 'جدول abc');
  const scale = 1.3333;
  const cv = document.createElement('canvas'); cv.width = Math.round(g.W * scale); cv.height = Math.round(g.H * scale);
  document.body.append(cv);
  const ctx = cv.getContext('2d'); ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const types = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const type = types.find((t) => MediaRecorder.isTypeSupported(t));
  const stream = cv.captureStream(0); const track = stream.getVideoTracks()[0];
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 900000 });
  const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => (rec.onstop = r));
  const L = STR['${lang}'].bmGuide;
  g.draw(ctx, 0, L); rec.start(); // one piece: players then see the full length
  const t0 = performance.now();
  let frames = 0, slow = 0;
  await new Promise((resolve) => { const tick = () => { const t = (performance.now() - t0) * SPEED; const a = performance.now(); g.draw(ctx, Math.min(t, LEN - 1), L); slow = Math.max(slow, performance.now() - a); frames++; track.requestFrame(); if (t >= LEN) return resolve(); setTimeout(tick, 1000 / 30); }; tick(); });
  rec.stop(); await done;
  const blob = new Blob(chunks, { type });
  const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return JSON.stringify({ type, data: btoa(s), frames, slow });
})()`;

const out = fileURLToPath(new URL('../public/', import.meta.url));
for (const kind of kinds) for (const lang of ['ar', 'en']) {
  const r = await send('Runtime.evaluate', { expression: recorder(lang, kind), awaitPromise: true, returnByValue: true, timeout: 150000 });
  if (r.result?.exceptionDetails || !r.result?.result?.value) { console.error('Recording failed:', JSON.stringify(r.result?.exceptionDetails || r).slice(0, 400)); continue; }
  const { type, data, frames, slow } = JSON.parse(r.result.result.value);
  console.log(kind, lang, 'frames', frames, 'slowest draw ms', Math.round(slow));
  const ext = type.includes('mp4') ? 'mp4' : 'webm';
  const file = join(out, `guide-bm-${kind}-${lang}.${ext}`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`${lang}: ${file} (${type}, ${Math.round(data.length * 0.75 / 1024)} KB)`);
}
ws.close();
// Close the browser and delete its temporary profile (each one takes a few hundred MB).
await new Promise((r) => { child.once('exit', r); child.kill(); });
await sleep(500);
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
