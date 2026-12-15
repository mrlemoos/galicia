import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

test('recall resolves edited ADR chains, respects domain and bounds output', async t => {
  const root = await mkdtemp(join(tmpdir(), 'galicia-recall-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, 'billing/adr'), { recursive: true });
  await mkdir(join(root, 'identity/adr'), { recursive: true });
  const put = (path: string, value: string) => writeFile(join(root, path), value);
  const old = 'billing/adr/001.md';
  const next = 'billing/adr/002.md';
  const predecessor = '# Retry policy\nStatus: superseded\nDate: 2025-01-01\nSuperseded-by: [002](002.md)\n\n## Decision\nFive retries.\n\n## Rationale\nProvider throttling.\n';
  const successor = '# Billing retry policy\nStatus: accepted\nDate: 2025-02-01\nSupersedes: [001](001.md)\n\n## Decision\nTwo retries.\n\n## Evidence\nFive caused queue contention.\n';
  await put(old, predecessor);
  await put(next, successor);
  await put('billing/adr/003.md', '# Billing retry policy\nStatus: proposed\n\n## Decision\nZero retries.\n');
  await put('identity/adr/001.md', '# Billing retry policy\nStatus: accepted\n\n## Decision\nThree retries.\n');
  const run = (...args: string[]) => execFileSync(process.execPath, [
    cli, 'recall', '--project', root, '--domain', 'billing', ...args, 'retry policy',
  ], { encoding: 'utf8' });

  assert.match(run(), /Two retries/);
  assert.doesNotMatch(run(), /Five retries|Zero retries|Three retries/);
  assert.match(run('--as-of', '2025-01-15'), /Five retries.*queue contention/);
  const bounded = run('--max-bytes', '128');
  assert.ok(Buffer.byteLength(bounded) <= 128);
  assert.match(bounded, /budget exceeded/);

  await put(next, successor.replace('Two retries', 'One retry'));
  assert.match(run(), /One retry/);
  await put(next, successor.replace('Status: accepted', 'Status: proposed'));
  assert.match(run(), /cannot establish an accepted decision/);
  await put(next, successor.replace('Supersedes: [001](001.md)', 'Supersedes: [003](003.md)'));
  assert.match(run(), /Invalid backlink/);
  await put(next, successor.replace('Status: accepted', 'Status: superseded\nSuperseded-by: [001](001.md)'));
  await put(old, predecessor.replace('Status: superseded', 'Status: superseded\nSupersedes: [002](002.md)'));
  assert.match(run(), /Supersession cycle/);
  await rm(join(root, next));
  await symlink(join(root, 'identity/adr/001.md'), join(root, next));
  assert.match(run(), /Missing or invalid successor/);
  assert.throws(() => run('--as-of', '2025-02-31'), /valid YYYY-MM-DD/);
});
