#!/usr/bin/env node
import { connect, login, logout } from './auth.js';
import { execute } from './commands.js';
import pkg from './package.json' with { type: 'json' };
import { safeError } from './security.js';
import { welcome } from './welcome.js';

const args = process.argv.slice(2);
let client;
try {
  const [command] = args;
  if (!command || command === '--help' || command === 'help') {
    console.log(welcome(process.stdout, command ? 'help' : 'start'));
  } else if (command === '--version') console.log(pkg.version);
  else if (command === 'login' || command === 'logout') {
    if (args.length !== 1) throw Error('Unexpected arguments');
    if (command === 'login') {
      const banner = welcome(process.stderr, 'login');
      if (banner) process.stderr.write(banner);
      await login();
    } else logout();
    console.log(JSON.stringify({ action: command, ok: true }));
  } else {
    const result = await execute(args, async (name, params) => {
      client ??= await connect();
      const response = await client.callTool({ name, arguments: params });
      if (response.isError)
        throw Error(
          JSON.stringify(
            response.content.find((item) => item.type === 'text')?.text ??
              'Tool failed',
          ),
        );
      if (!response.structuredContent)
        throw Error('Missing MCP result for ' + name);
      return response.structuredContent;
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.incomplete || ['failed', 'canceled'].includes(result.status))
      process.exitCode = 1;
  }
} catch (error) {
  console.error(
    JSON.stringify({
      error:
        args[0] === 'login'
          ? 'Login failed. Check browser consent and network.'
          : safeError(error),
    }),
  );
  process.exitCode = 1;
} finally {
  await client?.close();
}
