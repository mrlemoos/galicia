import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { skills } from '../src/install.ts';

// Directory submission folder: Markdown skills, manifest, icon, README, licence. No scripts or hooks.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const pluginRoot = join(root, 'plugins/galicia');

// Directory scanner reads printable bytes in images. Embedded metadata (e.g. C2PA provenance) can
// match shell patterns, so the plugin icon keeps only image and colour chunks.
const keptChunks = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs']);
export function stripPngMetadata(png: Buffer): Buffer {
  const signature = png.subarray(0, 8);
  if (!signature.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('Icon is not a PNG.');
  const parts = [signature];
  for (let offset = 8; offset < png.length;) {
    if (offset + 12 > png.length) throw new Error('Truncated PNG chunk.');
    const length = png.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > png.length) throw new Error('Truncated PNG chunk.');
    if (keptChunks.has(png.toString('latin1', offset + 4, offset + 8))) parts.push(png.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat(parts);
}

export async function expectedFiles(): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const skill of skills) files.set(`skills/${skill}/SKILL.md`, await readFile(join(root, skill, 'SKILL.md')));
  files.set('LICENSE', await readFile(join(root, 'LICENSE')));
  files.set('.claude-plugin/icon.png', stripPngMetadata(await readFile(join(root, 'assets/galicia-512.png'))));
  return files;
}

async function walk(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await walk(join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

// Hand-written files inside the plugin folder; everything else is generated.
export const authored = new Set(['.claude-plugin/plugin.json', 'README.md']);

export async function drift(): Promise<string[]> {
  const expected = await expectedFiles();
  const problems: string[] = [];
  for (const [path, body] of expected) {
    const actual = await readFile(join(pluginRoot, path)).catch(() => null);
    if (!actual) problems.push(`missing ${path}`);
    else if (!actual.equals(body)) problems.push(`stale ${path}`);
  }
  for (const path of await walk(pluginRoot)) if (!expected.has(path) && !authored.has(path)) problems.push(`unexpected ${path}`);
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { check: { type: 'boolean' }, help: { type: 'boolean' } } });
  if (values.help) {
    console.log('node scripts/plugin.ts [--check]\nCopies root skills, LICENSE and icon into plugins/galicia/. --check reports drift and exits 1 without writing. Requires Node >=22.18.');
  } else if (values.check) {
    const problems = await drift();
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
    console.log('plugins/galicia in sync.');
  } else {
    await rm(join(pluginRoot, 'skills'), { recursive: true, force: true });
    for (const [path, body] of await expectedFiles()) {
      await mkdir(dirname(join(pluginRoot, path)), { recursive: true });
      await writeFile(join(pluginRoot, path), body);
    }
    const problems = await drift();
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
    console.log('plugins/galicia updated.');
  }
}
