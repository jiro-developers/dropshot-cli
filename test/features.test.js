import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { execute } from '../commands.js';
import { setup } from '../setup.js';

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dropshot-tests-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('setup installs both skill files once and preserves edits', async (t) => {
  const dir = await temp(t);
  const { paths } = await setup('all', dir);
  const source = new URL('../skills/dropshot-cli/SKILL.md', import.meta.url);
  const expected = await readFile(source, 'utf8');
  for (const root of ['.agents', '.claude']) {
    const file = join(dir, root, 'skills', 'dropshot-cli', 'SKILL.md');
    assert.ok(paths.includes(file));
    assert.equal(await readFile(file, 'utf8'), expected);
  }
  assert.deepEqual((await setup('all', dir)).paths, paths);
  await writeFile(paths[0], 'local');
  await assert.rejects(setup('codex', dir), /Kept/);
  assert.equal(await readFile(paths[0], 'utf8'), 'local');
  await assert.rejects(setup('../other', dir));
});

const modelList = ['a', 'b'].map((name) => ({
  name,
  type: 'video-generation',
  optionList: [
    { name: 'ref', mediaType: 'image', isArray: true, maxItems: 2 },
    { name: 'frame', mediaType: 'image', isArray: false },
  ],
}));
const upload = {
  uploadUrl: 'https://bucket.s3.amazonaws.com/file',
  cdnUrl: 'https://cdn.aistudio.dropshot.io/file',
  requiredHeaderMap: { 'if-none-match': '*' },
};
test('a comparison uploads one shared file once and maps scalar and array references', async (t) => {
  const file = join(await temp(t), 'test = 1.png');
  await writeFile(file, 'fixture');
  const put = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, upload.uploadUrl);
    assert.equal(init.method, 'PUT');
    assert.deepEqual(init.headers, upload.requiredHeaderMap);
    assert.equal(await init.body.text(), 'fixture');
    return new Response();
  });
  const calls = [];
  const result = await execute(
    [
      'compare',
      'scene',
      '--models',
      'a,b',
      '--file',
      'ref=' + file,
      '--file',
      'frame=' + file,
    ],
    async (name, args) => {
      calls.push(name);
      if (name === 'list_models') return { modelList };
      if (name === 'create_upload_url') {
        assert.deepEqual(args, {
          filename: 'test = 1.png',
          content_type: 'image/png',
          size_bytes: 7,
        });
        return upload;
      }
      assert.deepEqual(args.options.ref, [upload.cdnUrl]);
      assert.equal(args.options.frame, upload.cdnUrl);
      return { creditCost: 2 };
    },
  );
  assert.equal(put.mock.callCount(), 1);
  assert.equal(result.totalCredits, 4);
  assert.deepEqual(calls, [
    'list_models',
    'create_upload_url',
    'estimate_generation_cost',
    'estimate_generation_cost',
  ]);
});
test('invalid references and failed uploads never submit paid jobs', async (t) => {
  const file = join(await temp(t), 'test.png');
  await writeFile(file, 'fixture');
  const call = async (name) => {
    if (name === 'list_models') return { modelList };
    assert.equal(name, 'create_upload_url');
    return upload;
  };
  const input = [
    'video',
    'scene',
    '--model',
    'a',
    '--run',
    '--file',
    'frame=' + file,
  ];
  const put = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('', { status: 403 }),
  );
  await assert.rejects(
    execute([...input, '--file', 'frame=' + file], call),
    /Too many/,
  );
  await assert.rejects(
    execute([...input, '--file', 'wrong=' + file], call),
    /Invalid/,
  );
  assert.equal(put.mock.callCount(), 0);
  await assert.rejects(execute(input, call), /403/);
});

test('local image grid needs no credentials and preserves originals', async (t) => {
  const dir = await temp(t);
  const file = join(dir, 'sample.png');
  const { Resvg } = await import('@resvg/resvg-js');
  const data = new Resvg(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><rect width="100" height="80" fill="red"/></svg>',
  )
    .render()
    .asPng();
  await writeFile(file, data);
  try {
    execFileSync('ffmpeg', ['-version']);
  } catch (error) {
    if (error.code === 'ENOENT') return t.skip('FFmpeg not installed');
    throw error;
  }
  const result = await execute(
    ['grid', 'A=' + file, 'B=' + file, '--out', dir],
    () => assert.fail(),
  );
  assert.equal((await readFile(result.gridFile)).readUInt32BE(16), 1806);
  t.mock.method(globalThis, 'fetch', async () => new Response(data));
  const compare = await execute(
    ['compare', 'scene', '--models', 'a,b', '--run', '--out', dir],
    async (name, args) => {
      if (name === 'list_models')
        return {
          modelList: modelList.map((m) => ({ ...m, type: 'image-generation' })),
        };
      if (name === 'estimate_generation_cost') return { creditCost: 3 };
      if (name === 'generate_image') return { job_id: args.model };
      assert.equal(name, 'get_generation');
      return {
        status: 'succeeded',
        outputList: [
          { imageUrl: 'https://cdn.aistudio.dropshot.io/example.png' },
        ],
      };
    },
    () => {},
  );
  assert.equal(compare.incomplete, false);
  assert.equal((await readFile(compare.gridFile)).readUInt32BE(16), 1806);
  assert.deepEqual(await readFile(file), data);
});

test('common ratio follows current model choices and explicit overrides', async () => {
  const models = modelList.map((model, i) => ({
    ...model,
    optionList: [
      {
        name: 'aspect_ratio',
        type: 'string',
        allowedValueList: i ? ['1:1', '3:4'] : ['3:4', '1:1'],
      },
    ],
  }));
  const ratios = [];
  const call = async (name, args) => {
    if (name === 'list_models') return { modelList: models };
    ratios.push(args.options.aspect_ratio);
    return name === 'estimate_generation_cost'
      ? { creditCost: 1 }
      : { job_id: args.model };
  };
  const input = ['compare', 'demo', '--models', 'a,b'];
  assert.equal(
    (await execute([...input, '--run'], call, () => {})).aspectRatio,
    '3:4',
  );
  assert.deepEqual(ratios, ['3:4', '3:4', '3:4', '3:4']);
  assert.equal(
    (await execute([...input, '--set', 'aspect_ratio=1:1'], call)).aspectRatio,
    '1:1',
  );
  models[1].optionList[0].allowedValueList = ['16:9'];
  assert.equal((await execute(input, call)).aspectRatio, undefined);
});

test('paid file retries reuse the CDN address and reject changed content', async (t) => {
  const { attachFiles } = await import('../media.js');
  const dir = await temp(t);
  const file = join(dir, 'ref.png');
  await writeFile(file, 'fixture');
  const put = t.mock.method(globalThis, 'fetch', async () => new Response());
  const apply = async (retry) => {
    const plans = [{ model: 'a', options: { prompt: 'test' } }];
    await attachFiles(
      ['frame=' + file],
      plans,
      () => modelList[0],
      async () => upload,
      { id: 'fixture', home: dir, retry },
    );
    return plans[0].options;
  };
  await assert.rejects(apply(true), {
    message:
      'Missing upload recovery data. Check existing jobs before submitting again.',
  });
  assert.equal(put.mock.callCount(), 0);
  assert.deepEqual(await apply(false), await apply(true));
  await writeFile(file, 'changed');
  await assert.rejects(apply(true), /Changed/);
  assert.equal(put.mock.callCount(), 1);
});
