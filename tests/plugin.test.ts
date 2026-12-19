import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { skills, sourceRoot } from '../src/install.ts';

const json = async (path: string) => JSON.parse(await readFile(join(sourceRoot, path), 'utf8'));

test('plugin manifest ships every installer skill, matching versions, existing icon and hooks', async () => {
  const plugin = await json('.claude-plugin/plugin.json');
  const market = await json('.claude-plugin/marketplace.json');
  const pkg = await json('package.json');
  assert.deepEqual([...plugin.skills].sort(), skills.map(s => `./${s}`).sort());
  for (const skill of skills) await stat(join(sourceRoot, skill, 'SKILL.md'));
  assert.equal(plugin.version, pkg.version);
  assert.equal(market.plugins[0].version, pkg.version);
  assert.equal(market.plugins[0].name, plugin.name);
  await stat(join(sourceRoot, plugin.icon));
  const hooks = await json(plugin.hooks);
  assert.match(hooks.hooks.SessionStart[0].hooks[0].command, /\$\{CLAUDE_PLUGIN_ROOT\}\/src\/startup\.ts" claude-plugin$/);
});

async function run(project: string | undefined) {
  const env = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  if (project) env.CLAUDE_PROJECT_DIR = project;
  const result = spawnSync(process.execPath, [resolve(sourceRoot, 'src/startup.ts'), 'claude-plugin'], { cwd: tmpdir(), env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('plugin startup scans Claude project dir, defers to project-local hook, tolerates missing dir', async () => {
  const root = await mkdtemp(join(tmpdir(), 'galicia-plugin-'));
  try {
    await mkdir(join(root, 'docs/specs'), { recursive: true });
    await writeFile(join(root, 'docs/specs/old.md'), '# Old\nStatus: complete\n- [ ] Verify boundary\n');
    assert.match((await run(root)).hookSpecificOutput.additionalContext, /unchecked acceptance/);
    await mkdir(join(root, '.galicia'));
    await writeFile(join(root, '.galicia/startup.ts'), '');
    assert.deepEqual(await run(root), {});
    assert.deepEqual(await run(undefined), {});
  } finally { await rm(root, { recursive: true, force: true }); }
});
