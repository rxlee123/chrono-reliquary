import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../app/package.json'));
const { chromium } = require('playwright');

const root = path.resolve(here, '..');
const appDir = path.join(root, 'app');
const framesDir = path.join(root, '.tmp/rec-frames');
const outDir = path.join(root, 'deliverables');
const wavPath = path.join(root, '.tmp/chrono-soundtrack.wav');
const outMp4 = path.join(outDir, 'chrono-reliquary-demo-1080p.mp4');

await rm(framesDir, { recursive: true, force: true });
await mkdir(framesDir, { recursive: true });
await mkdir(outDir, { recursive: true });

const WIDTH = 960;
const HEIGHT = 540;
const FPS = 15;
const DURATION = 35;
const TOTAL_FRAMES = FPS * DURATION; // 525 frames across 2 workers (~263 each)
const WORKERS = 2;

const port = 4174;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], {
  cwd: appDir,
  stdio: 'ignore',
});

async function runWorker(workerIdx, startFrame, endFrame) {
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    await page.goto(`http://127.0.0.1:${port}/?cinema=1&clean=1&record=1`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__CHRONO_READY__ === true, null, { timeout: 60000 });

    // Pre-roll simulation cleanly up to startFrame so spring physics & sparks match seamlessly
    const preStart = Math.max(0, startFrame - 15);
    for (let f = preStart; f < startFrame; f++) {
      await page.evaluate((t) => window.__CHRONO_STEP__?.(t), f / FPS);
    }
    if (startFrame === 0) {
      for (let w = 0; w < 6; w++) {
        await page.evaluate((t) => window.__CHRONO_STEP__?.(t), 0);
      }
    }

    const t0 = Date.now();
    for (let f = startFrame; f < endFrame; f++) {
      const cinemaTime = f / FPS;
      await page.evaluate((t) => window.__CHRONO_STEP__?.(t), cinemaTime);
      const fname = path.join(framesDir, `frame_${String(f).padStart(4, '0')}.jpg`);
      await page.screenshot({ path: fname, type: 'jpeg', quality: 92, animations: 'disabled', timeout: 90000 });
      const done = f - startFrame + 1;
      if (done % 25 === 0 || f === endFrame - 1) {
        const dt = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[W${workerIdx}] ${done}/${endFrame - startFrame} (t=${cinemaTime.toFixed(1)}s) elapsed=${dt}s`);
      }
    }
  } finally {
    await browser?.close();
  }
}

try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      ready = (await fetch(`http://127.0.0.1:${port}`)).ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw new Error('Preview server failed to start');

  const tAll = Date.now();
  const chunkSize = Math.ceil(TOTAL_FRAMES / WORKERS);
  const promises = [];
  for (let w = 0; w < WORKERS; w++) {
    const start = w * chunkSize;
    const end = Math.min(TOTAL_FRAMES, start + chunkSize);
    if (start < end) promises.push(runWorker(w + 1, start, end));
  }
  await Promise.all(promises);
  console.log(`[REC] All ${TOTAL_FRAMES} frames rendered in ${((Date.now() - tAll) / 1000).toFixed(1)}s. Encoding MP4…`);

  await new Promise((resolve, reject) => {
    const ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel', 'warning',
        '-framerate', String(FPS),
        '-i', path.join(framesDir, 'frame_%04d.jpg'),
        '-i', wavPath,
        '-vf', 'scale=1920:1080:flags=lanczos',
        '-r', '30',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '17',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        '-shortest',
        outMp4,
      ],
      { stdio: 'inherit' }
    );
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    ff.on('error', reject);
  });

  const info = await stat(outMp4);
  console.log(JSON.stringify({ status: 'ok', path: outMp4, bytes: info.size, frames: TOTAL_FRAMES, fps: FPS }));
} finally {
  server.kill('SIGTERM');
}
