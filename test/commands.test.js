import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { execute } from '../commands.js';
import pkg from '../package.json' with { type: 'json' };

const model = (name, type = 'image') => ({
  name,
  type: type + '-generation',
  optionList: [],
});
const quiet = () => {};
const compare = ['compare', 'test', '--models', 'a,b'];
test('same installation picks up new options, pricing and removals', async () => {
  let current = model('a');
  const call = async (name, args) => {
    if (name === 'list_models') return { modelList: [current] };
    assert.equal(name, 'estimate_generation_cost');
    assert.deepEqual(
      { ...args.options },
      { prompt: 'test', seed: 45, images: ['url'], label: '001' },
    );
    return { creditCost: 8 };
  };
  assert.equal((await execute(['models'], call)).modelList[0].name, 'a');
  current = {
    ...model('b'),
    pricing: { baseCreditCost: 8 },
    optionList: [
      { name: 'seed', type: 'number' },
      { name: 'images', type: 'string', isArray: true },
      { name: 'label', type: 'string' },
    ],
  };
  await assert.rejects(execute(['models', 'show', 'a'], call), /Unknown/);
  assert.deepEqual(
    await execute(['image', '--model', 'b', '--help'], call),
    current,
  );
  assert.equal(
    (
      await execute(
        [
          'image',
          'test',
          '--model',
          'b',
          '--set',
          'seed=45',
          '--set',
          'images=["url"]',
          '--set',
          'label=001',
        ],
        call,
      )
    ).totalCredits,
    8,
  );
});
test('compare fails before spending when a quote fails', async () => {
  const calls = [];
  await assert.rejects(
    execute([...compare, '--run'], async (name, args) => {
      calls.push(name);
      if (name === 'list_models')
        return { modelList: [model('a'), model('b')] };
      if (args.model === 'b') throw Error('unavailable');
      return { creditCost: 3 };
    }),
    /unavailable/,
  );
  assert.deepEqual(calls, [
    'list_models',
    'estimate_generation_cost',
    'estimate_generation_cost',
  ]);
});
test('compare retries use a stable distinct key per model', async () => {
  const tokens = [];
  const call = async (name, args) => {
    if (name === 'list_models') return { modelList: [model('a'), model('b')] };
    if (name === 'estimate_generation_cost') return { creditCost: 2 };
    assert.equal(name, 'generate_image');
    assert.equal(args.source, 'dropshot-cli');
    assert.equal(args.skill_version, pkg.version);
    tokens.push(args.client_token);
    return { job_id: args.model };
  };
  const first = await execute([...compare, '--run'], call, quiet);
  await execute(
    [...compare, '--run', '--request-id', first.requestId],
    call,
    quiet,
  );
  assert.notEqual(tokens[0], tokens[1]);
  assert.deepEqual(tokens.slice(0, 2), tokens.slice(2));
});
for (const [cmd, type] of [
  ['voice', 'audio'],
  ['video', 'video'],
])
  test(cmd + ' uses matching estimate and generation options', async () => {
    let quote;
    await execute(
      [cmd, 'demo', '--model', 'a', '--run'],
      async (name, args) => {
        if (name === 'list_models') return { modelList: [model('a', type)] };
        if (name === 'estimate_generation_cost') {
          quote = args;
          return { creditCost: 1 };
        }
        assert.equal(name, 'generate_' + type);
        assert.equal(args.source, 'dropshot-cli');
        assert.equal(args.skill_version, pkg.version);
        assert.deepEqual(Object.keys(quote).sort(), [
          'model',
          'options',
          'type',
        ]);
        assert.deepEqual(Object.keys(args.options), ['prompt']);
        assert.equal(quote.type, type + '-generation');
        assert.deepEqual(args.options, quote.options);
        return { job_id: 'job' };
      },
      quiet,
    );
  });
test('failed jobs stop, downloads are restricted to Dropshot HTTPS and save every output', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dropshot-test-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const args = ['get', 'job', '--out', dir];
  assert.equal(
    (await execute(args, async () => ({ status: 'failed' }))).status,
    'failed',
  );
  const result = (url) => async () => ({
    status: 'succeeded',
    outputList: [{ imageUrl: url }, { videoUrl: url }],
  });
  await assert.rejects(
    execute(args, result('http://localhost/test')),
    /Unsupported/,
  );
  t.mock.method(globalThis, 'fetch', async () => new Response('fixture'));
  const { files } = await execute(
    args,
    result('https://cdn.aistudio.dropshot.io/example.png'),
  );
  assert.equal(files.length, 2);
  assert.equal(await readFile(files[0], 'utf8'), 'fixture');
});
test('one failed comparison job does not hide later results', async () => {
  const result = await execute(
    [...compare, '--run', '--out', tmpdir()],
    async (name, args) => {
      if (name === 'list_models')
        return { modelList: [model('a'), model('b')] };
      if (name === 'estimate_generation_cost') return { creditCost: 1 };
      if (name === 'generate_image') return { job_id: args.model };
      return {
        status: args.job_id === 'a' ? 'failed' : 'succeeded',
        outputList: [],
      };
    },
    quiet,
  );
  assert.equal(result.incomplete, true);
  assert.equal(result.jobs[1].result.status, 'succeeded');
});
