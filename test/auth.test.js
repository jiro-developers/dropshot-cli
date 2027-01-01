import assert from 'node:assert/strict';
import { mkdir, writeFile, mkdtemp, stat, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('OAuth discovery, PKCE, state validation, local session and logout', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dropshot-home-'));
  for (const key of ['HOME', 'USERPROFILE']) {
    const previous = process.env[key];
    process.env[key] = dir;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  assert.equal(homedir(), dir);
  t.after(async () => {
    await rm(dir, { force: true, recursive: true });
  });
  const previousStage = process.env.DROPSHOT_ENV;
  t.after(() => {
    if (previousStage === undefined) delete process.env.DROPSHOT_ENV;
    else process.env.DROPSHOT_ENV = previousStage;
  });
  process.env.DROPSHOT_ENV = 'prod';
  const { login, logout } = await import('../auth.js');
  const issuer = 'https://auth.example.org';
  const network = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input.url ?? input);
    if (url.hostname === '127.0.0.1') return network(input, init);
    if (url.pathname.startsWith('/.well-known/oauth-protected-resource'))
      return Response.json({
        resource: 'https://mcp.aistudio.dropshot.io/mcp',
        authorization_servers: [issuer],
      });
    if (url.pathname.startsWith('/.well-known/'))
      return Response.json({
        issuer,
        registration_endpoint: issuer + '/register',
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      });
    if (url.pathname === '/register')
      return Response.json({ ...JSON.parse(init.body), client_id: 'fixture' });
    if (url.pathname === '/token') {
      assert.ok(new URLSearchParams(init.body).get('code_verifier'));
      return Response.json({ access_token: 'fixture', token_type: 'Bearer' });
    }
    throw Error('Unexpected HTTP request');
  });
  const retries = join(dir, '.dropshot-cli', 'file-retries');
  await mkdir(retries, { recursive: true, mode: 0o700 });
  const record = join(retries, '12345678-1234-1234-1234-123456789012.json');
  await writeFile(record, '{}');
  await login(async (href) => {
    const params = new URL(href).searchParams;
    assert.equal(params.get('code_challenge_method'), 'S256');
    assert.ok(!params.get('scope').includes('canvas'));
    const redirect = new URL(params.get('redirect_uri'));
    redirect.searchParams.set('code', 'test');
    assert.equal((await fetch(redirect)).status, 400);
    redirect.searchParams.set('state', params.get('state'));
    assert.equal((await fetch(redirect)).status, 200);
  });
  await assert.rejects(stat(record), { code: 'ENOENT' });
  await writeFile(record, '{}');
  const path = join(dir, '.dropshot-cli/session.json');
  if (process.platform !== 'win32')
    assert.equal((await stat(path)).mode & 0o777, 0o600);
  process.env.DROPSHOT_ENV = 'dev';
  await assert.rejects(import('../auth.js?dev'), /DROPSHOT_ENV/);
  process.env.DROPSHOT_ENV = 'invalid';
  await assert.rejects(import('../auth.js?invalid'), /DROPSHOT_ENV/);
  logout();
  await assert.rejects(stat(record), { code: 'ENOENT' });
  await assert.rejects(stat(path), { code: 'ENOENT' });
});
