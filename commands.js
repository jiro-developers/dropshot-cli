import { randomUUID, createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { grid } from './grid.js';
import { attachFiles } from './media.js';
import pkg from './package.json' with { type: 'json' };
import { mediaUrl, safeError } from './security.js';
import { setup } from './setup.js';

const kinds = new Map([
  ['image-generation', 'image'],
  ['video-generation', 'video'],
  ['audio-generation', 'audio'],
]);
const string = { type: 'string' };

function optionsFor(model, prompt, pairs) {
  const options = Object.create(null);
  options.prompt = prompt;
  for (const pair of pairs) {
    const i = pair.indexOf('=');
    const key = pair.slice(0, i);
    const field = model.optionList.find((o) => o.name === key);
    if (i < 1 || !field || key in options)
      throw Error('Unknown or duplicate option for ' + model.name + ': ' + key);
    const raw = pair.slice(i + 1);
    const value =
      field.type === 'string' && !field.isArray ? raw : JSON.parse(raw);
    const items = field.isArray ? value : [value];
    if (
      !Array.isArray(items) ||
      items.some(
        (item) =>
          item === null || Array.isArray(item) || typeof item !== field.type,
      )
    )
      throw Error('Invalid value for ' + key);
    options[key] = value;
  }
  return options;
}

async function download(result, dir) {
  await mkdir(dir, { recursive: true });
  const files = [];
  for (const output of result.outputList ?? []) {
    const link = output.videoUrl || output.audioUrl || output.imageUrl;
    if (!link) continue;
    const url = mediaUrl(link);
    const ext = extname(url.pathname).toLowerCase();
    const path = join(
      dir,
      randomUUID() +
        (/^\.(png|jpe?g|webp|gif|mp4|webm|mov|mp3|wav|aac|m4a|ogg)$/.test(ext)
          ? ext
          : '.bin'),
    );
    const res = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(300000),
    });
    if (!res.ok || !res.body)
      throw Error('Download failed for ' + result.jobId);
    await pipeline(
      res.body,
      createWriteStream(path, { flags: 'wx', mode: 0o600 }),
    );
    files.push(path);
  }
  return files;
}

async function get(call, id, dir) {
  for (let i = 0; i < 180; i++) {
    const result = await call('get_generation', { job_id: id });
    if (!dir || ['failed', 'canceled'].includes(result.status)) return result;
    if (result.status === 'succeeded')
      return { ...result, files: await download(result, dir) };
    await sleep(5000);
  }
  throw Error('Still processing. Resume with dropshot get ' + id);
}

export async function execute([cmd, ...args], call, log = console.error) {
  const { values: v, positionals: p } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      model: string,
      models: string,
      out: string,
      'request-id': string,
      file: { ...string, multiple: true },
      'no-grid': { type: 'boolean' },
      set: { ...string, multiple: true },
      run: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (cmd === 'setup') {
    if (p.length !== 1 || Object.keys(v).length)
      throw Error('Use setup codex|claude|all');
    return setup(p[0]);
  }
  if (cmd === 'grid') {
    if (!v.out || Object.keys(v).some((key) => key !== 'out'))
      throw Error('Use grid LABEL=FILE LABEL=FILE --out DIR');
    const items = p.map((pair) => {
      const i = pair.indexOf('=');
      if (i < 1 || !pair.slice(i + 1)) throw Error('Expected LABEL=FILE');
      return { label: pair.slice(0, i), file: pair.slice(i + 1) };
    });
    return { gridFile: await grid(items, v.out) };
  }
  if (cmd === 'get') {
    if (p.length !== 1 || Object.keys(v).some((k) => k !== 'out'))
      throw Error('Use get JOB_ID [--out DIRECTORY]');
    return get(call, p[0], v.out);
  }
  if (!['models', 'image', 'video', 'voice', 'compare'].includes(cmd))
    throw Error('See dropshot --help');
  const catalog = await call('list_models', {});
  const find = (name) => {
    const model = catalog.modelList.find((item) => item.name === name);
    if (!model) throw Error('Unknown model. Run dropshot models');
    return model;
  };
  if (cmd === 'models') {
    if (!p.length && !Object.keys(v).length) return catalog;
    if (p.length === 2 && p[0] === 'show') return find(p[1]);
    throw Error('Use models [show MODEL]');
  }
  if (v.help) return find(v.model);
  const compare = cmd === 'compare';
  if (
    p.length !== 1 ||
    !p[0].trim() ||
    (compare ? v.model : v.models) ||
    (!v.run && (v.out || v['request-id']))
  )
    throw Error('Check arguments with dropshot --help');
  const names = compare
    ? (v.models ?? '').split(',').map((s) => s.trim())
    : [v.model];
  if (compare && (names.length < 2 || new Set(names).size !== names.length))
    throw Error('Choose at least two distinct models');
  const plans = names.map((name) => {
    const model = find(name);
    const kind = kinds.get(model.type);
    if (!kind || (!compare && kind !== (cmd === 'voice' ? 'audio' : cmd)))
      throw Error('Incompatible model ' + name);
    return {
      model: name,
      type: model.type,
      options: optionsFor(model, p[0], v.set ?? []),
      kind,
    };
  });
  if (new Set(plans.map((plan) => plan.type)).size !== 1)
    throw Error('Compare models of the same type');
  let aspectRatio;
  if (compare && plans[0].kind !== 'audio') {
    aspectRatio = plans[0].options.aspect_ratio;
    if (aspectRatio === undefined) {
      const ratios = plans.map(
        ({ model }) =>
          find(model).optionList.find((o) => o.name === 'aspect_ratio')
            ?.allowedValueList,
      );
      const preferred = plans[0].kind === 'image' ? '1:1' : '16:9';
      const candidates = [preferred, ...(ratios[0] ?? [])];
      aspectRatio = candidates.find(
        (r) =>
          typeof r === 'string' &&
          /^\d+:\d+$/.test(r) &&
          ratios.every((list) => list?.includes(r)),
      );
      if (aspectRatio)
        for (const plan of plans) plan.options.aspect_ratio = aspectRatio;
    }
  }
  if (v['request-id'] && !/^[a-f0-9-]{36}$/i.test(v['request-id']))
    throw Error('Expected UUID for --request-id');
  const requestId = v['request-id'] ?? randomUUID();
  if (v.file)
    await attachFiles(
      v.file,
      plans,
      find,
      call,
      v.run ? { id: requestId, retry: Boolean(v['request-id']) } : undefined,
    );
  const estimates = [];
  for (const { model, type, options } of plans) {
    const { creditCost } = await call('estimate_generation_cost', {
      model,
      type,
      options,
    });
    if (!Number.isFinite(creditCost) || creditCost < 0)
      throw Error('Invalid estimate');
    estimates.push({ model, creditCost });
  }
  const quote = {
    ...(aspectRatio && { aspectRatio }),
    estimates,
    totalCredits: estimates.reduce((sum, item) => sum + item.creditCost, 0),
  };
  if (!v.run) return quote;
  log(JSON.stringify({ requestId, ...quote }));
  const jobs = [];
  let incomplete = false;
  for (const { model, options, kind } of plans) {
    const client_token = createHash('sha256')
      .update(JSON.stringify([requestId, model]))
      .digest('hex');
    try {
      const job = await call('generate_' + kind, {
        model,
        options,
        client_token,
        source: 'dropshot-cli',
        skill_version: pkg.version,
      });
      if (!job.job_id)
        throw Error('Missing job ID. Retry with the same --request-id');
      jobs.push({ model, ...job });
      log(JSON.stringify({ model, job_id: job.job_id }));
    } catch (error) {
      jobs.push({ model, submissionError: safeError(error) });
      incomplete = true;
      break;
    }
  }
  if (v.out) {
    for (const job of jobs) {
      if (!job.job_id) continue;
      try {
        job.result = await get(call, job.job_id, v.out);
        if (job.result.status !== 'succeeded') incomplete = true;
      } catch (error) {
        job.retrievalError = safeError(error);
        incomplete = true;
      }
    }
  }
  const result = { requestId, jobs, incomplete, ...quote };
  if (compare && v.out && !v['no-grid'] && plans[0].kind !== 'audio') {
    const items = jobs
      .map((job, i) => ({
        label: job.model,
        credits: estimates[i].creditCost,
        file: job.result?.files?.[0],
      }))
      .filter((item) => item.file);
    if (items.length >= 2) {
      try {
        result.gridFile = await grid(items, v.out);
      } catch (error) {
        result.gridWarning = safeError(error);
      }
    }
  }
  return result;
}
