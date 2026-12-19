// Shared by render.mjs and stills.mjs: reads the args, bundles once, selects the composition with the timeline.
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { selectComposition } from '@remotion/renderer';

export const args = process.argv.slice(2);
export const opt = (name, d) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : d;
};

export async function load() {
  const id = opt('--id', null);
  if (!id) {
    console.error('Say which film: --id <id> (its folder under films/ and public/films/).');
    process.exit(2);
  }
  const tlPath = path.resolve('public', 'films', id, 'timeline.json');
  if (!fs.existsSync(tlPath)) {
    console.error(`No ${tlPath}: run python scripts/voice.py ${id} first.`);
    process.exit(2);
  }
  const timeline = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
  // --size 720x1280: render at another size natively (faster drafts; everything scales with the width)
  const size = opt('--size', null);
  if (size) timeline.size = size.split('x').map(Number);
  const inputProps = { film: id, timeline, captions: !args.includes('--nocaps') };
  // --gl: angle (GPU, default), swangle (CPU, cloud machines without a GPU), egl, vulkan
  const chromiumOptions = { gl: opt('--gl', process.env.REMOTION_GL || 'angle') };
  // a Chrome already on the machine (--browser or REMOTION_BROWSER), else Remotion downloads its own once
  const browserExecutable = opt('--browser', process.env.REMOTION_BROWSER || null);
  const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts'), publicDir: path.resolve('public') });
  const composition = await selectComposition({ serveUrl, id: 'World', inputProps, chromiumOptions, browserExecutable, timeoutInMilliseconds: 120000 });
  const dir = path.resolve('out', id);
  fs.mkdirSync(dir, { recursive: true });
  return { id, timeline, inputProps, chromiumOptions, browserExecutable, serveUrl, composition, dir };
}
