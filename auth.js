import { auth } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  lstatSync,
  readdirSync,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import open from 'open';

import { recoveryDir } from './media.js';
import pkg from './package.json' with { type: 'json' };
import { privatePath } from './security.js';

const stage = process.env.DROPSHOT_ENV ?? 'prod';
if (stage !== 'prod')
  throw Error('This distribution supports DROPSHOT_ENV=prod only');
const serverUrl = new URL('https://mcp.aistudio.dropshot.io/mcp');
const scope = 'ai:models:read ai:generate ai:credits:read offline_access';
const folder = join(homedir(), '.dropshot-cli');
const file = join(folder, 'session.json');
export function logout() {
  privatePath(folder, true);
  rmSync(file, { force: true });
  clearFileRetries();
}
function clearFileRetries() {
  const dir = recoveryDir(homedir(), stage);
  if (existsSync(dir) && lstatSync(dir).isDirectory())
    for (const record of readdirSync(dir, { withFileTypes: true })) {
      if (record.isFile() && /^[a-f0-9-]{36}\.json$/i.test(record.name))
        rmSync(join(dir, record.name), { force: true });
    }
}

function provider(session, redirect) {
  let verifier;
  const state = randomUUID();
  return {
    redirectUrl: session.redirect,
    clientMetadata: {
      client_name: 'Dropshot CLI',
      redirect_uris: [session.redirect],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope,
    },
    state: () => state,
    saveCodeVerifier: (value) => {
      verifier = value;
    },
    codeVerifier: () => verifier,
    redirectToAuthorization:
      redirect ??
      (() => {
        throw Error('Run dropshot login again');
      }),
    clientInformation: () => session.client,
    saveClientInformation: (value) => {
      session.client = value;
    },
    tokens: () => session.tokens,
    saveTokens: (value) => {
      privatePath(folder, true);
      // Only an interactive sign-in can switch accounts. Preserve retries during refresh.
      if (redirect) clearFileRetries();
      session.tokens = {
        ...value,
        refresh_token: value.refresh_token ?? session.tokens?.refresh_token,
      };

      const tmp = file + '.' + randomUUID();
      writeFileSync(tmp, JSON.stringify(session), { mode: 0o600, flag: 'wx' });
      renameSync(tmp, file);
    },
  };
}

export async function login(openBrowser = open) {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const redirect = 'http://127.0.0.1:' + server.address().port + '/callback';
  const client = provider({ redirect }, async (url) => {
    await openBrowser(url.href);
  });
  let timer;
  try {
    const callback = new Promise((resolve, reject) => {
      server.on('request', (req, res) => {
        if (!URL.canParse(req.url, redirect)) {
          res.writeHead(400).end();
          return;
        }
        const url = new URL(req.url, redirect);
        if (
          req.method !== 'GET' ||
          req.headers.host !== new URL(redirect).host ||
          url.origin !== new URL(redirect).origin ||
          url.pathname !== '/callback' ||
          url.searchParams.getAll('state').length !== 1 ||
          url.searchParams.get('state') !== client.state()
        ) {
          res.writeHead(400).end();
          return;
        }
        res
          .writeHead(200, {
            'Cache-Control': 'no-store',
            'Content-Type': 'text/plain',
          })
          .end('Return to the terminal to check login.');
        resolve(url.searchParams.get('code'));
      });
      timer = setTimeout(() => reject(Error('Login timed out')), 180000);
    });
    const params = { serverUrl, scope };
    const [, code] = await Promise.all([auth(client, params), callback]);
    if (
      !code ||
      (await auth(client, { ...params, authorizationCode: code })) !==
        'AUTHORIZED'
    )
      throw Error('Authorization declined');
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}

export async function connect() {
  let session;
  try {
    privatePath(folder, true);
    session = JSON.parse(readFileSync(privatePath(file), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT')
      throw Error('Check CLI session file permissions or sign in again');
    throw Error('Run dropshot login first');
  }
  const client = new Client({ name: 'dropshot-cli', version: pkg.version });
  await client.connect(
    new StreamableHTTPClientTransport(serverUrl, {
      authProvider: provider(session),
    }),
  );
  return client;
}
