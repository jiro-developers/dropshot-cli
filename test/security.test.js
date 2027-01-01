import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { localMedia } from '../media.js';
import { privatePath, safeError, mediaUrl } from '../security.js';

test(
  'session files must be private, regular and owned',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'dropshot-private-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, 'session.json');
    await writeFile(file, '{}', { mode: 0o600 });
    assert.equal(privatePath(file), file);
    await chmod(file, 0o644);
    assert.throws(() => privatePath(file), /Unsafe/);
    const link = join(dir, 'image.png');
    await symlink(file, link);
    assert.throws(() => privatePath(link), /Unsafe/);
    await assert.rejects(localMedia(link), /media file/);
  },
);

test('media endpoints reject credentials, unexpected ports and unrelated hosts', () => {
  for (const url of [
    'https://user@cdn.dropshot.io/a',
    'https://cdn.dropshot.io:8080/a',
    'https://dropshot.io.example.org/a',
  ])
    assert.throws(() => mediaUrl(url));
  assert.throws(() => mediaUrl('https://api.amazonaws.com/a', true));
  assert.equal(
    mediaUrl('https://bucket.s3.ap-northeast-2.amazonaws.com/a', true).protocol,
    'https:',
  );
});

test('errors do not echo private URLs or authorization data', () => {
  for (const text of [
    'https://example.org/?code=fixture',
    'Bearer fixture',
    'access_token=fixture',
  ])
    assert.doesNotMatch(safeError(Error(text)), /fixture/);
});
