import { createRequire } from 'node:module';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(path.join(root, '.tmp/gltf-tools/package.json'));

const { NodeIO } = require('@gltf-transform/core');
const { simplify, weld, textureCompress, dedup, prune } = require('@gltf-transform/functions');
const { MeshoptSimplifier } = require('meshoptimizer');
const sharp = require('sharp');

await MeshoptSimplifier.ready;
const io = new NodeIO();

async function optimizeGlb(srcPath, dstPath, { ratio = 0.08, maxTex = 1024 } = {}) {
  const before = (await stat(srcPath)).size;
  const doc = await io.read(srcPath);
  const meshNamesBefore = doc.getRoot().listMeshes().map((m) => m.getName());

  await doc.transform(
    dedup(),
    weld({ tolerance: 0.0005 }),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.0025 }),
    textureCompress({
      encoder: sharp,
      targetFormat: 'jpeg',
      resize: [maxTex, maxTex],
      quality: 86,
    }),
    prune()
  );

  await io.write(dstPath, doc);
  const after = (await stat(dstPath)).size;
  const meshNamesAfter = doc.getRoot().listMeshes().map((m) => m.getName());
  console.log(
    JSON.stringify({
      src: path.basename(srcPath),
      dst: path.basename(dstPath),
      beforeMB: +(before / 1e6).toFixed(2),
      afterMB: +(after / 1e6).toFixed(2),
      reductionPct: +((1 - after / before) * 100).toFixed(1),
      meshesBefore: meshNamesBefore,
      meshesAfter: meshNamesAfter,
    })
  );
}

const args = process.argv.slice(2);
if (args.length >= 2) {
  const ratio = args[2] ? Number(args[2]) : 0.08;
  const maxTex = args[3] ? Number(args[3]) : 1024;
  await optimizeGlb(args[0], args[1], { ratio, maxTex });
} else {
  const hi3dDir = path.join(root, 'app/public/assets/hi3d');
  const jobs = [
    [path.join(hi3dDir, 'parts/part_01.glb'), path.join(hi3dDir, 'automaton-segmented.glb'), 0.08, 1024],
    [path.join(hi3dDir, 'shrine.glb'), path.join(hi3dDir, 'shrine-web.glb'), 0.08, 1024],
    [path.join(hi3dDir, 'medallion.glb'), path.join(hi3dDir, 'medallion-web.glb'), 0.12, 1024],
  ];
  for (const [src, dst, ratio, maxTex] of jobs) {
    try {
      await stat(src);
      await optimizeGlb(src, dst, { ratio, maxTex });
    } catch {
      console.log(`[SKIP] ${path.basename(src)} not present yet`);
    }
  }
}
