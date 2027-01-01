import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';

import { welcome } from '../welcome.js';

const terminal = { isTTY: true, columns: 80, getColorDepth: () => 8 };
test('welcome fits a standard terminal and honors color preferences', () => {
  const plain = welcome(terminal, 'start', { NO_COLOR: '1' });
  assert.match(plain, /████/);
  assert.match(plain, /dropshot login/);
  assert.ok(plain.split('\n').length < 24);
  assert.equal(stripVTControlCharacters(welcome(terminal, 'start', {})), plain);
  assert.match(welcome(terminal, 'login', { DROPSHOT_ENV: 'dev' }), /\[dev\]/);
  assert.match(welcome(terminal, 'help', {}), /--request-id/);
});
test('pipes and CI get plain help and no login decoration', () => {
  for (const [stream, env] of [
    [{}, {}],
    [terminal, { CI: 'true' }],
    [terminal, { TERM: 'dumb' }],
  ]) {
    const help = welcome(stream, 'help', env);
    assert.doesNotMatch(help, /█/);
    assert.equal(stripVTControlCharacters(help), help);
    assert.equal(welcome(stream, 'login', env), '');
  }
  assert.doesNotMatch(welcome({ ...terminal, columns: 40 }, 'start', {}), /█/);
});
