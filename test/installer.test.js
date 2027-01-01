import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('shell installer respects existing commands and rejects corrupt archives', {
  skip: process.platform === 'win32',
}, (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dropshot install-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const stub = (name, body) =>
    writeFileSync(join(home, name), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  const install = () => spawnSync('/bin/sh', ['install.sh'], {
    env: { HOME: home, PATH: home, TMPDIR: home }, encoding: 'utf8',
  });
  stub('dropshot', 'exit 1');
  assert.match(install().stdout, /Already on PATH/);
  rmSync(join(home, 'dropshot'));
  mkdirSync(join(home, 'bin'));
  symlinkSync('/usr/bin/true', join(home, 'bin', 'dropshot'));
  stub('brew', 'if [ "$1" = install ]; then echo "Installing $2"; else echo "$HOME"; fi');
  const brew = install();
  assert.equal(brew.status, 0, brew.stderr);
  assert.match(brew.stdout, /Installing jiro-developers\/tap\/dropshot/);
  rmSync(join(home, 'brew'));
  symlinkSync(process.execPath, join(home, 'node'));
  symlinkSync('/usr/bin/mktemp', join(home, 'mktemp'));
  symlinkSync('/bin/rm', join(home, 'rm'));
  stub('npm', 'echo unexpected >&2; exit 42');
  stub('curl', 'echo corrupt > cli.tgz');
  const failed = install();
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Release checksum mismatch/);
  assert.doesNotMatch(failed.stderr, /unexpected/);
});
