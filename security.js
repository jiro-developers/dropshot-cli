import { lstatSync, mkdirSync } from 'node:fs';

export function privatePath(path, directory = false) {
  if (directory) mkdirSync(path, { recursive: true, mode: 0o700 });
  const info = lstatSync(path);
  const expected = directory
    ? info.isDirectory()
    : info.isFile() && info.nlink === 1;
  const exposed =
    process.platform !== 'win32' &&
    (info.uid !== process.getuid() || (info.mode & 0o077) !== 0);
  if (!expected || exposed)
    throw Error(
      'Unsafe CLI storage. Check ownership and permissions in ~/.dropshot-cli.',
    );
  return path;
}

export function safeError(error) {
  const message = String(error?.message ?? 'Request failed');
  if (
    /https?:|bearer\s|token|secret|signature|authorization|password|api[-_]?key/i.test(
      message,
    )
  )
    return 'Request failed. Sensitive details omitted.';
  return message.slice(0, 300);
}

export function mediaUrl(value, upload = false) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error('Invalid media URL');
  }
  const expected = upload
    ? /^(?:[a-z0-9.-]+\.)?s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/.test(
        url.hostname,
      )
    : url.hostname.endsWith('.dropshot.io');
  if (
    !expected ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port
  )
    throw Error(
      upload ? 'Unexpected upload destination' : 'Unsupported download host',
    );
  return url;
}
