import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../app/package.json'));
const { chromium } = require('playwright');

const root = path.resolve(here, '..');
const appDir = path.join(root, 'app');
const outDir = path.join(root, 'deliverables');
const wavPath = path.join(root, '.tmp/chrono-soundtrack.wav');
const outMp4 = path.join(outDir, 'chrono-reliquary-demo-1080p.mp4');
await mkdir(outDir, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const DURATION = 35;
const TOTAL_FRAMES = FPS * DURATION;

const port = 4174;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], {
  cwd: appDir,
  stdio: 'ignore',
});

let browser;
let ffmpeg;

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

  // Warm up 10 frames so fonts & initial shaders settle
  for (let w = 0; w < 10; w++) {
    await page.evaluate((t) => window.__CHRONO_STEP__?.(t), 0);
  }

  ffmpeg = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel', 'warning',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(FPS),
      '-i', 'pipe:0',
      '-i', wavPath,
      '-vf', 'scale=1920:1080:flags=lanczos',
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
    { stdio: ['pipe', 'inherit', 'inherit'] }
  );

  const ffmpegExit = new Promise((resolve, reject) => {
    ffmpeg.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    ffmpeg.on('error', reject);
  });

  const tStart = Date.now();
  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    const cinemaTime = frame / FPS;
    await page.evaluate((t) => window.__CHRONO_STEP__?.(t), cinemaTime);
    const jpegBuf = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ffmpeg.stdin.write(jpegBuf)) {
      await new Promise((r) => ffmpeg.stdin.once('drain', r));
    }
    if (frame % 90 === 0 || frame === TOTAL_FRAMES - 1) {
      const elapsedS = ((Date.now() - tStart) / 1000).toFixed(1);
      console.log(`[REC] frame ${frame + 1}/${TOTAL_FRAMES} (${cinemaTime.toFixed(1)}s) elapsed=${elapsedS}s`);
    }
  }

  ffmpeg.stdin.end();
  await ffmpegExit;
  const info = await stat(outMp4);
  console.log(JSON.stringify({ status: 'ok', path: outMp4, bytes: info.size, frames: TOTAL_FRAMES, fps: FPS }));
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
