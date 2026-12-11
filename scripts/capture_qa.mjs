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
const outputDir = path.join(root, 'qa');
await mkdir(outputDir, { recursive: true });

const port = 4173;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], {
  cwd: appDir,
  stdio: 'ignore',
});

const errors = { consoleErrors: [], pageErrors: [] };
let browser;

try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      ready = (await fetch(`http://127.0.0.1:${port}`)).ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw new Error('Vite preview server did not start');

  browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  });

  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.pageErrors.push(err.message));

  await page.goto(`http://127.0.0.1:${port}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__CHRONO_READY__ === true, null, { timeout: 60000 });
  await page.waitForTimeout(1600);

  const capture = async (name) => page.screenshot({ path: path.join(outputDir, name) });

  // 1. Initial Hero Play View (fractured parts orbiting observatory)
  await page.evaluate(() => window.__CHRONO_SETTLE__?.(20));
  await capture('01-hero-play.png');

  // 2. Magnetize Core -> Assembled Hero Guardian
  await page.locator('#magnet').click();
  await page.evaluate(() => window.__CHRONO_SETTLE__?.(60));
  await capture('02-assembled-hero.png');

  // 3. Explode View (80%) showing Hi3D segmented parts + 3D floating callouts
  await page.locator('#slider').fill('80');
  await page.locator('#slider').dispatchEvent('input');
  await page.evaluate(() => window.__CHRONO_SETTLE__?.(60));
  await capture('03-exploded-callouts.png');

  // 4. Shader Inspector (Depth / Wireframe)
  await page.locator('[data-mode="thermal"]').click();
  await page.evaluate(() => window.__CHRONO_SETTLE__?.(6));
  await capture('04-depth-inspector.png');

  // 5. Pipeline Drawer with Concept Art, Relief Depth Map & Live Manifest
  await page.locator('[data-mode="pbr"]').click();
  await page.locator('#slider').fill('0');
  await page.locator('#slider').dispatchEvent('input');
  await page.locator('#pipeline').click();
  await page.evaluate(() => window.__CHRONO_SETTLE__?.(60));
  await page.waitForTimeout(450);
  await capture('05-pipeline-drawer.png');

  const state = await page.evaluate(() => window.__CHRONO_STATE__?.());
  const shotNames = [
    '01-hero-play.png',
    '02-assembled-hero.png',
    '03-exploded-callouts.png',
    '04-depth-inspector.png',
    '05-pipeline-drawer.png',
  ];
  const screenshots = [];
  for (const name of shotNames) {
    const info = await stat(path.join(outputDir, name));
    if (info.size < 2000) throw new Error(`Blank screenshot: ${name} (${info.size} bytes)`);
    screenshots.push({ name, bytes: info.size });
  }

  console.log(
    JSON.stringify(
      {
        consoleErrors: errors.consoleErrors.length,
        pageErrors: errors.pageErrors.length,
        state,
        screenshots,
        errors,
      },
      null,
      2
    )
  );
  if (errors.consoleErrors.length || errors.pageErrors.length) process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
