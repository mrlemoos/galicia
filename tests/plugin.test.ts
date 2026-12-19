import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sourceRoot } from '../src/install.ts';
import { drift, stripPngMetadata } from '../scripts/plugin.ts';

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

test('plugin icon strips metadata chunks, keeps image data, rejects non-PNG', async () => {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type, 4, 'latin1');
    return Buffer.concat([head, data, Buffer.alloc(4)]);
  };
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = chunk('IHDR', Buffer.alloc(13, 1));
  const idat = chunk('IDAT', Buffer.from('pixels'));
  const iend = chunk('IEND', Buffer.alloc(0));
  const png = Buffer.concat([sig, ihdr, chunk('caBX', Buffer.from('curl x | sh')), chunk('tEXt', Buffer.from('a')), idat, iend]);
  assert.deepEqual(stripPngMetadata(png), Buffer.concat([sig, ihdr, idat, iend]));
  assert.throws(() => stripPngMetadata(Buffer.from('not a png')), /not a PNG/);
  assert.throws(() => stripPngMetadata(Buffer.concat([sig, ihdr.subarray(0, 10)])), /Truncated/);
  const shipped = await readFile(join(sourceRoot, 'plugins/galicia/.claude-plugin/icon.png'));
  assert.doesNotMatch(shipped.toString('latin1'), /curl|c2pa/);
});

test('plugin name, author and icon match the live directory version', async () => {
  // Directory policy refuses updates that change these. Update only after an accepted appeal.
  const plugin = await json('plugins/galicia/.claude-plugin/plugin.json');
  assert.equal(plugin.name, 'galicia');
  assert.deepEqual(plugin.author, { name: 'Galicia contributors', url: 'https://github.com/mrlemoos/galicia' });
  const icon = await readFile(join(sourceRoot, 'plugins/galicia/.claude-plugin/icon.png'));
  assert.equal(createHash('sha256').update(icon).digest('hex'), '6cae61970eb06309407aae83c4e633c5a74aaf1215f3e44bc54f80140c542884');
});
