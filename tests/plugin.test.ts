import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sourceRoot } from '../src/install.ts';
import { drift } from '../scripts/plugin.ts';

const json = async (path: string) => JSON.parse(await readFile(join(sourceRoot, path), 'utf8'));

test('plugin folder matches root skills, licence and icon; run node scripts/plugin.ts on failure', async () => {
  assert.deepEqual(await drift(), []);
});

test('plugin and marketplace versions match package.json; plugin ships no hooks', async () => {
  const plugin = await json('plugins/galicia/.claude-plugin/plugin.json');
  const market = await json('.claude-plugin/marketplace.json');
  const pkg = await json('package.json');
  assert.equal(plugin.version, pkg.version);
  assert.equal(market.plugins[0].version, pkg.version);
  assert.equal(market.plugins[0].name, plugin.name);
  assert.equal(market.plugins[0].source, './plugins/galicia');
  for (const field of ['hooks', 'mcpServers', 'commands', 'agents']) assert.equal(plugin[field], undefined, field);
});
