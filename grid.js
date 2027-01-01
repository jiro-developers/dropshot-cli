import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { localMedia } from './media.js';

const run = promisify(execFile);
const escape = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

function caption(item, index, width) {
  const label =
    item.label.length > 38 ? '…' + item.label.slice(-37) : item.label;
  const cost =
    item.credits === undefined ? '' : escape(String(item.credits)) + ' cr est.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="100">
 <rect width="100%" height="100%" fill="#0d101b"/>
 <rect x="20" y="19" width="6" height="23" fill="#44defb"/>
 <g font-family="sans-serif">
 <text x="38" y="38" font-size="17" font-weight="bold" letter-spacing="2" fill="#70e2ff">DROPSHOT / 0${index + 1}</text>
 <text x="${width - 22}" y="38" text-anchor="end" font-size="19" fill="#b9b5ff">${cost}</text>
 <text x="20" y="79" font-size="${Math.min(30, Math.floor((width - 48) / (label.length * 0.79)))}" font-weight="bold" fill="white">${escape(label)}</text></g></svg>`;
}

export async function grid(items, dir) {
  if (items.length < 2 || items.length > 6)
    throw Error('A grid needs 2 to 6 images or videos');
  const media = await Promise.all(items.map((item) => localMedia(item.file)));
  const video = media[0].mime.startsWith('video/');
  if (media.some((m) => !m.mime.startsWith(video ? 'video/' : 'image/')))
    throw Error('Use only images or only videos');
  const { Resvg } = await import('@resvg/resvg-js');
  const tmp = await mkdtemp(join(tmpdir(), 'dropshot-grid-'));
  const columns = items.length === 2 || items.length === 4 ? 2 : 3;
  const width = columns === 2 ? 900 : 600;
  const height = video ? Math.round((width * 9) / 32) * 2 : width;
  const output = join(
    dir,
    'comparison-' + randomUUID() + (video ? '.mp4' : '.png'),
  );
  const args = ['-nostdin', '-v', 'error', '-n'];
  const filters = [],
    layout = [];
  try {
    await mkdir(dir, { recursive: true });
    for (const [i, item] of items.entries()) {
      const title = join(tmp, i + '.png');
      await writeFile(
        title,
        new Resvg(caption(item, i, width)).render().asPng(),
      );
      args.push(
        '-protocol_whitelist',
        'file',
        '-format_whitelist',
        video
          ? 'mov,mp4,m4a,3gp,3g2,mj2'
          : 'image2,png_pipe,jpeg_pipe,webp_pipe,gif',
        '-i',
        media[i].file,
        '-i',
        title,
      );
      const label = '[' + i * 2 + ':v:0]';
      filters.push(
        label +
          'scale=' +
          width +
          ':' +
          height +
          ':force_original_aspect_ratio=decrease:force_divisible_by=2,pad=' +
          width +
          ':' +
          height +
          ':(ow-iw)/2:(oh-ih)/2:color=0x171b26,setsar=1,setpts=PTS-STARTPTS' +
          (video ? ',fps=30' : '') +
          ',format=yuv420p[v' +
          i +
          ']',
      );
      filters.push(
        '[' +
          (i * 2 + 1) +
          ':v]format=yuv420p[h' +
          i +
          '];[h' +
          i +
          '][v' +
          i +
          ']vstack=inputs=2[t' +
          i +
          ']',
      );
      layout.push(
        (i % columns) * (width + 6) +
          '_' +
          Math.floor(i / columns) * (height + 106),
      );
    }
    filters.push(
      items.map((_, i) => '[t' + i + ']').join('') +
        'xstack=inputs=' +
        items.length +
        ':layout=' +
        layout.join('|') +
        ':fill=0x0d101b[out]',
    );
    args.push(
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[out]',
      '-an',
      ...(video
        ? ['-c:v', 'libx264', '-crf', '18', '-movflags', '+faststart']
        : ['-frames:v', '1']),
      output,
    );
    await run('ffmpeg', args, { timeout: 300000 });
    return output;
  } catch (error) {
    await rm(output, { force: true });
    if (error.code === 'ENOENT')
      throw Error('Install FFmpeg to render comparisons');
    throw Error(
      'Grid render failed: ' + (error.stderr?.slice(-300) ?? error.message),
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
