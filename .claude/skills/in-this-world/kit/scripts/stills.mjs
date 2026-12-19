// Render chosen frames as JPEGs to out/<id>/stills/ for a quick look.
//   node scripts/stills.mjs --id <id> 0 75 150 ... [--scenes] [--scale 0.5] [--gl swangle] [--nocaps]
// --scenes picks one frame from the middle of every shot.
import fs from 'node:fs';
import path from 'node:path';
import { renderStill } from '@remotion/renderer';
import { args, load, opt } from './_load.mjs';

try {
  const { timeline, inputProps, chromiumOptions, browserExecutable, serveUrl, composition, dir } = await load();
  const fps = timeline.fps ?? 30;
  const skip = new Set();
  args.forEach((a, i) => a.startsWith('--') && (skip.add(i), ['--id', '--scale', '--gl', '--browser', '--size'].includes(a) && skip.add(i + 1)));
  let frames = args.filter((a, i) => !skip.has(i)).map(Number).filter((n) => !Number.isNaN(n));
  if (args.includes('--scenes')) frames = timeline.scenes.map((s) => Math.floor(((s.t0 + s.t1) / 2) * fps));
  const out = path.join(dir, 'stills');
  fs.mkdirSync(out, { recursive: true });
  for (const f of frames) {
    const file = path.join(out, `f${String(f).padStart(5, '0')}.jpg`);
    const t0 = Date.now();
    await renderStill({ serveUrl, composition, frame: f, output: file, inputProps, chromiumOptions, browserExecutable, imageFormat: 'jpeg', jpegQuality: 88, scale: Number(opt('--scale', 0.5)), timeoutInMilliseconds: 240000 });
    console.log(`${file} (${Date.now() - t0} ms)`);
  }
} catch (err) {
  console.error(`STILLS FAILED: ${err?.stack || err}`);
  process.exit(1);
}
