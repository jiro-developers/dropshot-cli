import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { openAsBlob } from 'node:fs';
import { readFile, writeFile, lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, resolve, join } from 'node:path';

import { mediaUrl, privatePath } from './security.js';

const formats = new Map(
  Object.entries({
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
  }),
);

export async function localMedia(path) {
  const file = resolve(path);
  const mime = formats.get(extname(file).toLowerCase());
  if (!mime) throw Error('Unsupported file extension: ' + extname(file));
  const info = await lstat(file);
  if (!info.isFile() || !info.size)
    throw Error('Expected a nonempty media file');
  return { file, mime, size: info.size };
}

async function upload({ file, mime, size }, call) {
  const { uploadUrl, requiredHeaderMap, cdnUrl } = await call(
    'create_upload_url',
    {
      filename: basename(file),
      content_type: mime,
      size_bytes: size,
    },
  );
  const target = mediaUrl(uploadUrl, true);
  mediaUrl(cdnUrl);
  const response = await fetch(target, {
    method: 'PUT',
    headers: requiredHeaderMap,
    body: await openAsBlob(file, { type: mime }),
    redirect: 'error',
    signal: AbortSignal.timeout(300000),
  });
  if (!response.ok) throw Error('Upload failed (HTTP ' + response.status + ')');
  return cdnUrl;
}

export function recoveryDir(
  home = homedir(),
  stage = process.env.DROPSHOT_ENV,
) {
  return join(
    home,
    '.dropshot-cli',
    stage === 'dev' ? 'dev-file-retries' : 'file-retries',
  );
}

async function resolveUploads(uploads, call, request, inputs) {
  const urls = new Map();
  const files = [...uploads.keys()];
  let fingerprint, path;
  if (request) {
    const digest = createHash('sha256').update(JSON.stringify(inputs));
    for (const file of files) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      digest.update(hash.digest());
    }
    fingerprint = digest.digest('hex');
    const dir = recoveryDir(request.home);
    privatePath(join(request.home ?? homedir(), '.dropshot-cli'), true);
    privatePath(dir, true);
    path = join(dir, request.id + '.json');
    if (request.retry) {
      let record;
      try {
        record = JSON.parse(await readFile(privatePath(path), 'utf8'));
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError))
          throw error;
        throw Error(
          'Missing upload recovery data. Check existing jobs before submitting again.',
        );
      }
      if (
        record.fingerprint !== fingerprint ||
        Date.now() - record.created >= 86400000 ||
        record.links?.length !== files.length
      )
        throw Error(
          'Changed or expired file request. Check existing jobs before submitting again.',
        );
      for (const link of record.links) mediaUrl(link);
      return new Map(files.map((file, i) => [file, record.links[i]]));
    }
  }
  for (const [file, media] of uploads)
    urls.set(file, await upload(media, call));
  if (request)
    await writeFile(
      path,
      JSON.stringify({
        created: Date.now(),
        fingerprint,
        links: [...urls.values()],
      }),
      { flag: 'wx', mode: 0o600 },
    );
  return urls;
}

export async function attachFiles(pairs, plans, find, call, request) {
  const uploads = new Map();
  const bindings = [];
  for (const pair of pairs) {
    const i = pair.indexOf('=');
    if (i < 1 || !pair.slice(i + 1)) throw Error('Use --file OPTION=PATH');
    const key = pair.slice(0, i);
    const media = await localMedia(pair.slice(i + 1));
    for (const { model, options } of plans) {
      const field = find(model).optionList.find((o) => o.name === key);
      if (
        !field?.mediaType ||
        field.mediaType !== media.mime.split('/')[0] ||
        key in options
      )
        throw Error(
          'Invalid or conflicting media option for ' + model + ': ' + key,
        );
      const count =
        bindings.filter((b) => b.options === options && b.key === key).length +
        1;
      if (count > (field.isArray ? (field.maxItems ?? Infinity) : 1))
        throw Error('Too many files for ' + key);
      bindings.push({ options, key, file: media.file, array: field.isArray });
    }
    uploads.set(media.file, media);
  }
  const urls = await resolveUploads(uploads, call, request, { pairs, plans });
  for (const { options, key, file, array } of bindings) {
    if (array) (options[key] ??= []).push(urls.get(file));
    else options[key] = urls.get(file);
  }
}
