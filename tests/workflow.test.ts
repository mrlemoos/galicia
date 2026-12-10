import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await mkdtemp(join(tmpdir(), 'galicia-workflow-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  return {
    root,
    async put(path: string, body: string) {
      const file = join(root, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    run(command: string, ...args: string[]) {
      return JSON.parse(execFileSync(process.execPath, ['src/cli.ts', command, '--project', root, '--json', ...args], { encoding: 'utf8' }));
    },
    fail(command: string, ...args: string[]) {
      return spawnSync(process.execPath, ['src/cli.ts', command, '--project', root, ...args], { encoding: 'utf8' });
    },
  };
}

test('migration maps local workflows, checks snapshot and preserves originals', async t => {
  const f = await fixture(t);
  const design = 'docs/superpowers/specs/2026-01-01-export-design.md';
  const original = '# Export receipts\n\nUse CSV.\n';
  await f.put(design, original);
  await f.put('docs/superpowers/plans/export.md', `# Export\n\n**Spec:** [Design](${design})\n\n### Task 1: Format\n\n### Task 2: Download\n`);
  await f.put('GLOSSARY.md', '# Language\n\nReceipt: proof of payment.\n');
  await f.put('.scratch/billing/prd.md', '# Billing\n');
  await f.put('.scratch/billing/issues/01-tax.md', '# Calculate tax\n');
  await f.put('openspec/changes/alerts/proposal.md', '# Alerts\n');
  await f.put('openspec/changes/alerts/tasks.md', '# Tasks\n\n- [x] Add delivery alert\n');
  const preview = f.run('migrate');
  assert.equal(preview.changes.length, 9);
  await assert.rejects(readFile(join(f.root, 'context.md')), { code: 'ENOENT' });
  await f.put(design, original + '\nUse UTF-8.\n');
  const stale = f.fail('migrate', '--apply', preview.token);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /preview changed/);
  const current = f.run('migrate');
  assert.equal(f.run('migrate', '--apply', current.token).applied, true);
  assert.equal(await readFile(join(f.root, design), 'utf8'), original + '\nUse UTF-8.\n');
  assert.ok(f.run('migrate').changes.every((change: { state: string }) => change.state === 'present'));
  const status = f.run('status');
  const attention = status.sections.find((section: { title: string }) => section.title === 'Needs attention');
  assert.equal(attention.rows.filter((row: { state: string }) => row.state === 'blocked').length, 4);
  await f.put('docs/specs/alerts.md', '# A human edit\n');
  const conflict = f.run('migrate');
  assert.equal(f.fail('migrate', '--apply', conflict.token).status, 1);
  assert.equal(await readFile(join(f.root, 'docs/specs/alerts.md'), 'utf8'), '# A human edit\n');
});

test('migration refuses a symlink destination', async t => {
  const f = await fixture(t);
  await f.put('GLOSSARY.md', '# Glossary\n');
  await mkdir(join(f.root, 'outside'));
  await symlink(join(f.root, 'outside'), join(f.root, 'docs'));
  const result = f.fail('migrate');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Symbolic link requires manual review/);
  await assert.rejects(readFile(join(f.root, 'outside/Language.md')), { code: 'ENOENT' });
});

test('status demo shows independent evidence without project or GitHub access', () => {
  const result = execFileSync(process.execPath, ['src/cli.ts', 'status', '--demo'], { encoding: 'utf8' });
  assert.match(result, /Fictional demo project/);
  assert.match(result, /CI for HEAD/);
  assert.match(result, /awaits installed smoke check/);
});

test('status shows release evidence separately and leaves missing evidence visible', async t => {
  const f = await fixture(t);
  await f.put('docs/ops/releases/v2.md', '# Release v2\n\nStatus: awaiting-smoke\n\n## Evidence\n\n- Local checks and commit: passed at abc123\n- Published release and artifact: v2\n');
  const status = f.run('status');
  const operations = status.sections.find((section: { title: string }) => section.title === 'Operations');
  assert.deepEqual(operations.rows[0].evidence, [
    'Local checks and commit: passed at abc123',
    'CI run and result: unrecorded',
    'Published release and artifact: v2',
    'Live or installed smoke check and result: unrecorded',
  ]);
});
