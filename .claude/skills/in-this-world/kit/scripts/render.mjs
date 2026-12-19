// Render a film's picture to out/<id>/<name>.mp4 (scripts/mix.py adds the sound).
//   node scripts/render.mjs --id <id> [--name draft] [--size 720x1280] [--from 0 --to 300] [--gl swangle] [--concurrency 2] [--nocaps]
import path from 'node:path';
import { renderMedia } from '@remotion/renderer';
import { load, opt } from './_load.mjs';

try {
  const { inputProps, chromiumOptions, browserExecutable, serveUrl, composition, dir } = await load();
  const output = path.join(dir, `${opt('--name', 'draft')}.mp4`);
  const from = opt('--from', null);
  const to = opt('--to', null);
  const t0 = Date.now();
  let last = -1;
  await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    crf: 18,
    outputLocation: output,
    inputProps,
    chromiumOptions,
    browserExecutable,
    concurrency: Number(opt('--concurrency', 2)),
    timeoutInMilliseconds: 240000,
    muted: true,
    frameRange: from !== null ? [Number(from), Number(to ?? composition.durationInFrames - 1)] : null,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 20);
      if (p !== last) {
        last = p;
        process.stdout.write(`${p * 5}% `);
      }
    },
  });
  console.log(`\n${output} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} catch (err) {
  console.error(`\nRENDER FAILED: ${err?.stack || err}`);
  process.exit(1);
}
