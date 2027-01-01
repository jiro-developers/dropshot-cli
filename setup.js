import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export async function setup(agent, home = homedir()) {
  const roots = new Map([
    ['codex', '.agents'],
    ['claude', '.claude'],
  ]);
  if (agent !== 'all' && !roots.has(agent))
    throw Error('Use setup codex|claude|all');
  const skill = await readFile(new URL('./SKILL.md', import.meta.url), 'utf8');
  const paths = [];
  for (const [name, root] of roots) {
    if (agent !== 'all' && agent !== name) continue;
    const dir = join(home, root, 'skills', 'dropshot-cli');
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
  return { paths, next: 'Restart the agent to load the skill.' };
}
