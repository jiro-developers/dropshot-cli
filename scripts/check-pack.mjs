import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pkg from '../package.json' with { type: 'json' };

const dir = mkdtempSync(join(tmpdir(), 'dropshot-package-'));
const npm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { encoding: 'utf8' });
try {
  const [pack] = JSON.parse(npm('pack', '--ignore-scripts', '--json', '--pack-destination', dir));
  const expected = [
    'README.md', 'SKILL.md', 'package.json', 'cli.js', 'commands.js',
    'media.js', 'auth.js', 'security.js', 'grid.js', 'welcome.js', 'setup.js',
    ...(pkg.license ? ['LICENSE'] : []),
  ];
  assert.deepEqual(pack.files.map(f => f.path).sort(), expected.sort());
  npm('install', '--prefix', dir, '--ignore-scripts', '--no-fund', '--no-audit', join(dir, pack.filename));
  const bin = join(dir, 'node_modules', pkg.name, 'cli.js');
  assert.equal(execFileSync(process.execPath, [bin, '--version'], { encoding: 'utf8' }).trim(), pkg.version);
  assert.throws(() => execFileSync(process.execPath, [bin, '--version'], {
    env: { ...process.env, DROPSHOT_ENV: 'dev' }, stdio: 'pipe',
  }), /supports DROPSHOT_ENV=prod only/);
  console.log(pack.filename, pack.integrity);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
