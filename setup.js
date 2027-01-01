import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import pkg from './package.json' with { type: 'json' };

export async function setup(agent, home = homedir()) {
  const roots = new Map([
    ['codex', '.agents'],
    ['claude', '.claude'],
  ]);
  if (agent !== 'all' && !roots.has(agent))
    throw Error('Use setup codex|claude|all');
  const skills = pkg.files.filter((file) => file.startsWith('skills/'));
  if (!skills.includes('skills/dropshot-cli/SKILL.md'))
    throw Error('Missing Dropshot CLI skill');
  const paths = [];
  for (const [name, root] of roots) {
    if (agent !== 'all' && agent !== name) continue;
    for (const source of skills) {
      if (!/^skills\/[a-z0-9]+(?:-[a-z0-9]+)*\/SKILL\.md$/.test(source))
        throw Error('Invalid skill path');
      const skill = await readFile(new URL(source, import.meta.url), 'utf8');
      const dir = join(home, root, 'skills', source.split('/')[1]);
      const file = join(dir, 'SKILL.md');
      await mkdir(dir, { recursive: true });
      try {
        await writeFile(file, skill, { flag: 'wx' });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if ((await readFile(file, 'utf8')) !== skill)
          throw Error('Existing skill differs. Kept ' + file);
      }
      paths.push(file);
    }
  }
  return { paths, next: 'Restart the agent to load the skill.' };
}
