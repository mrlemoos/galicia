import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { addWork, codexWorkCommand, listWork, runWork, workDuration, workReport } from '../src/work.ts';
import type { WorkAgentCommand } from '../src/work.ts';
import { runWorkProcess } from '../src/work-process.ts';

const cli = resolve('src/cli.ts');
const options = { durationMs: 15_000, taskTimeoutMs: 5000 };
const spec = '# Change\n\nStatus: ready\n\n## Acceptance checks\n\n- [ ] Deliver requested file.\n';

function git(root: string, ...args: string[]): string {
  const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const temporary = await mkdtemp(join(tmpdir(), 'galicia work '));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = join(temporary, 'repo with spaces');
  await mkdir(join(root, 'docs/specs'), { recursive: true });
  git(root, 'init', '-q');
  git(root, 'config', 'user.name', 'Galicia test');
  git(root, 'config', 'user.email', 'galicia@example.invalid');
  await writeFile(join(root, '.gitignore'), '.scratch/\n');
  await writeFile(join(root, 'docs/specs/task.md'), spec);
  await writeFile(join(root, 'source.txt'), 'original\n');
  git(root, 'add', '.');
  git(root, '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Fixture');
  return { temporary, root };
}

function fakeAgent(script: string): WorkAgentCommand {
  return (_tree, _schema, output) => [process.execPath, '--input-type=module', '-e', script, output];
}
const success = fakeAgent(`
  import { writeFileSync } from 'node:fs';
  process.stdin.resume();
  process.stdin.on('end', () => {
    writeFileSync('delivered.txt', 'done');
    writeFileSync('GALICIA_NOTES.md', 'Done: delivered.txt. Next: review.');
    writeFileSync(process.argv[1], JSON.stringify({status:'ready_for_review', summary:'Delivered file.', checks:[{command:'example check', outcome:'passed'}], next:'Human review.'}));
    console.log(JSON.stringify({type:'turn.completed'}));
  });
`);

test('work CLI queues committed specs, previews without mutation and reports explicit boundaries', async t => {
  const { root } = await fixture(t);
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, 'work', ...args, '--project', root], {
    encoding: 'utf8', env: { ...process.env, GALICIA_NO_UPDATE_CHECK: '1' },
  });
  const added = run('add', '--spec', 'docs/specs/task.md');
  assert.equal(added.status, 0, added.stderr);
  assert.match(added.stdout, /Queued [a-f0-9]{12}/);
  const before = await readFile(join(root, '.scratch/galicia-work/REPORT.md'), 'utf8');
  const preview = run('run', '--for', '6h', '--dry-run');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /1\/3 attempts/);
  assert.equal(await readFile(join(root, '.scratch/galicia-work/REPORT.md'), 'utf8'), before);
  assert.deepEqual(git(root, 'worktree', 'list', '--porcelain').match(/^worktree /gm), ['worktree ']);
  assert.match(run('list').stdout, /queued 0\/3 docs\/specs\/task.md/);
  assert.match(run('report').stdout, /self-reported/);
  assert.equal(run('run').status, 1);
  assert.equal(run('run', '--for', '0h').status, 1);
  assert.equal(run('run', '--for', '1h', '--max-tasks', '1.5').status, 1);
  assert.equal(run('list', '--spec', 'docs/specs/task.md').status, 1);
  assert.equal(run('resume', '--for', '1h').status, 1);
  assert.equal(git(root, 'status', '--porcelain'), '');
});

test('real files and Git isolate successful fake-agent work from dirty original checkout', async t => {
  const { root } = await fixture(t);
  const base = git(root, 'rev-parse', 'HEAD');
  const originalBranch = git(root, 'branch', '--show-current');
  const task = await addWork(root, 'docs/specs/task.md');
  await writeFile(join(root, 'source.txt'), 'user edits\n');
  await writeFile(join(root, 'private-untracked.txt'), 'keep');
  const before = git(root, 'status', '--porcelain');
  const result = await runWork(root, options, success);
  assert.equal(result.failed, false);
  assert.match(result.report, /review/);
  assert.match(result.report, /acceptance or human review is implied/);
  const tree = join(root, '.scratch/galicia-work/trees', task.id);
  assert.equal(await readFile(join(tree, 'source.txt'), 'utf8'), 'original\n');
  assert.equal(await readFile(join(tree, 'delivered.txt'), 'utf8'), 'done');
  assert.equal(git(root, 'status', '--porcelain'), before);
  assert.equal(git(root, 'branch', '--show-current'), originalBranch);
  assert.equal(git(root, 'rev-parse', 'HEAD'), base);
  assert.equal(git(tree, 'rev-parse', 'HEAD'), base);
  assert.equal(git(root, 'rev-list', '--all', '--count'), '1');
  const evidence = join(root, '.scratch/galicia-work/tasks', task.id, 'attempt-1');
  assert.match(await readFile(join(evidence, 'RESULT.md'), 'utf8'), /example check: passed/);
  assert.match(await readFile(join(evidence, 'events.jsonl'), 'utf8'), /turn.completed/);
  assert.match(await readFile(join(evidence, '..', 'HANDOVER.md'), 'utf8'), /not committed/);
  assert.equal((await listWork(root))[0].attempts, 1);
  await assert.rejects(runWork(root, { ...options, resume: task.id }, success), /incomplete task/);
});

test('partial work resumes in same worktree with handover and bounded attempts', async t => {
  const { root } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  const partial = fakeAgent(`
    import { writeFileSync } from 'node:fs';
    process.stdin.resume();
    process.stdin.on('end', () => {
      writeFileSync('partial.txt', 'preserve');
      writeFileSync('GALICIA_NOTES.md', 'Continue from partial.txt');
      writeFileSync(process.argv[1], JSON.stringify({status:'partial', summary:'Partial work.', checks:[], next:'Continue.'}));
    });
  `);
  await runWork(root, options, partial);
  assert.equal((await listWork(root))[0].status, 'partial');
  assert.equal((await runWork(root, options, success)).report.includes('partial'), true);
  assert.equal((await listWork(root))[0].attempts, 1);
  const resume = fakeAgent(`
    import { readFileSync, writeFileSync } from 'node:fs';
    let prompt = ''; process.stdin.on('data', x => prompt += x);
    process.stdin.on('end', () => {
      if (readFileSync('partial.txt','utf8') !== 'preserve' || !prompt.includes('Continue from partial.txt')) process.exit(2);
      writeFileSync(process.argv[1], JSON.stringify({status:'blocked', summary:'Needs a product decision.', checks:[], next:'Ask user.'}));
    });
  `);
  await runWork(root, { ...options, resume: task.id }, resume);
  assert.equal((await listWork(root))[0].status, 'blocked');
  await runWork(root, { ...options, resume: task.id }, resume);
  assert.equal((await listWork(root))[0].attempts, 3);
  await assert.rejects(runWork(root, { ...options, resume: task.id }, success), /three attempts/);
});

test('failure stops queue, preserves output and supports explicit recovery', async t => {
  const { root } = await fixture(t);
  const first = await addWork(root, 'docs/specs/task.md');
  await writeFile(join(root, 'docs/specs/next.md'), spec);
  git(root, 'add', 'docs/specs/next.md');
  git(root, '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Another task');
  const next = await addWork(root, 'docs/specs/next.md');
  const fail = fakeAgent(`import {writeFileSync} from 'node:fs'; writeFileSync('partial.txt','keep'); console.error('quota exhausted'); process.exitCode = 7;`);
  const result = await runWork(root, options, fail);
  assert.equal(result.failed, true);
  const items = await listWork(root);
  assert.equal(items.find(t => t.id === first.id)?.status, 'failed');
  assert.equal(items.find(t => t.id === next.id)?.status, 'queued');
  assert.match(await readFile(join(root, '.scratch/galicia-work/tasks', first.id, 'attempt-1/stderr.log'), 'utf8'), /quota exhausted/);
  await runWork(root, { ...options, resume: first.id }, success);
  assert.equal((await listWork(root)).find(t => t.id === first.id)?.status, 'review');
});

test('missing executable and invalid success results remain failures, never completion', async t => {
  const { root } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  assert.equal((await runWork(root, options, () => ['/does-not-exist/galicia-agent'])).failed, true);
  assert.match((await listWork(root))[0].detail, /Cannot start agent/);
  const invalid = fakeAgent(`import {writeFileSync} from 'node:fs'; writeFileSync(process.argv[1], '{}');`);
  assert.equal((await runWork(root, { ...options, resume: task.id }, invalid)).failed, true);
  assert.equal((await listWork(root))[0].status, 'failed');
  const noResult = fakeAgent(`process.exit(0)`);
  assert.equal((await runWork(root, { ...options, resume: task.id }, noResult)).failed, true);
  assert.equal((await listWork(root))[0].status, 'failed');
});

test('timeout preserves partial edits and interrupted status without retry', async t => {
  const { root } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  const hang = fakeAgent(`import {writeFileSync} from 'node:fs'; writeFileSync('partial.txt', 'keep'); setInterval(()=>{},1000);`);
  const start = performance.now();
  const result = await runWork(root, { durationMs: 1000, taskTimeoutMs: 1000 }, hang);
  assert.equal(result.failed, true);
  assert.ok(performance.now() - start < 6000);
  assert.equal((await listWork(root))[0].status, 'interrupted');
  assert.equal(await readFile(join(root, '.scratch/galicia-work/trees', task.id, 'partial.txt'), 'utf8'), 'keep');
  assert.match(await readFile(join(root, '.scratch/galicia-work/tasks', task.id, 'HANDOVER.md'), 'utf8'), /time limit/);
});

test('queue lock prevents concurrent mutations and releases after cancellation', async t => {
  const { root } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  const controller = new AbortController();
  const hang = fakeAgent(`import {writeFileSync} from 'node:fs'; writeFileSync('started', 'yes'); setInterval(()=>{},1000);`);
  const running = runWork(root, { ...options, signal: controller.signal }, hang);
  for (let i = 0; i < 100; i++) {
    if ((await listWork(root))[0].status === 'running') break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal((await listWork(root))[0].status, 'running');
  await assert.rejects(runWork(root, options, success), /locked/);
  controller.abort();
  assert.equal((await running).failed, true);
  assert.equal((await listWork(root))[0].status, 'interrupted');
  await runWork(root, { ...options, resume: task.id }, success);
  assert.equal((await listWork(root))[0].status, 'review');
});

test('path traversal, external symlinks, ineligible/dirty specs and altered snapshots fail closed', async t => {
  const { root, temporary } = await fixture(t);
  for (const path of ['../task.md', '/tmp/task.md', 'docs/specs/../../task.md', '.git/config', 'docs/specs/.hidden.md']) {
    await assert.rejects(addWork(root, path), /relative Markdown path/);
  }
  await writeFile(join(temporary, 'external.md'), spec);
  await symlink(join(temporary, 'external.md'), join(root, 'docs/specs/link.md'));
  await assert.rejects(addWork(root, 'docs/specs/link.md'), /symlink/);
  await writeFile(join(root, 'docs/specs/task.md'), `${spec}dirty`);
  await assert.rejects(addWork(root, 'docs/specs/task.md'), /unchanged in HEAD/);
  await writeFile(join(root, 'docs/specs/task.md'), spec);
  const task = await addWork(root, 'docs/specs/task.md');
  await assert.rejects(addWork(root, 'docs/specs/task.md'), /unfinished queued work/);
  await writeFile(join(root, '.scratch/galicia-work/tasks', task.id, 'SPEC.md'), 'altered');
  assert.equal((await runWork(root, options, success)).failed, true);
  assert.match((await listWork(root))[0].detail, /snapshot changed/);
  await assert.rejects(runWork(root, { ...options, resume: '../escape' }, success), /Invalid task ID/);
});

test('storage symlinks, unignored output and worktree collisions never fall back to another build', async t => {
  const { root, temporary } = await fixture(t);
  await mkdir(join(root, '.scratch'));
  const outside = join(temporary, 'outside');
  await mkdir(outside);
  await symlink(outside, join(root, '.scratch/galicia-work'));
  await assert.rejects(addWork(root, 'docs/specs/task.md'), /symlink/);
  assert.deepEqual(await readdir(outside), []);
  await rm(join(root, '.scratch/galicia-work'));
  await writeFile(join(root, '.gitignore'), '');
  await assert.rejects(addWork(root, 'docs/specs/task.md'), /Ignore .scratch/);
  await writeFile(join(root, '.gitignore'), '.scratch/\n');
  const task = await addWork(root, 'docs/specs/task.md');
  git(root, 'branch', `galicia/work-${task.id}`);
  assert.equal((await runWork(root, options, success)).failed, true);
  assert.match((await listWork(root))[0].detail, /Git worktree failed/);
  assert.equal((await listWork(root))[0].attempts, 0);
});

test('Codex invocation pins sandbox, structured result and approval policy without bypass flags', () => {
  const command = codexWorkCommand('/tree with spaces', '/schema', '/result');
  assert.deepEqual(command.slice(0, 5), ['codex', '--ignore-user-config', '--ignore-rules', '-a', 'never']);
  assert.ok(command.includes('workspace-write'));
  assert.ok(command.includes('sandbox_workspace_write.network_access=false'));
  assert.ok(command.includes('--output-schema'));
  assert.ok(command.includes('--output-last-message'));
  assert.ok(!command.some(part => part.includes('bypass') || part === '--trust'));
  assert.equal(workDuration('6h'), 21_600_000);
  for (const bad of ['0s', '25h', '1.5h', '1h;echo', '-1m']) assert.throws(() => workDuration(bad), /Duration/);
});

test('process group timeout kills descendants even when parent exits first', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'galicia-process-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const marker = join(temporary, 'escaped');
  const descendant = `process.on('SIGTERM',()=>{}); setTimeout(()=>require('node:fs').writeFileSync(${JSON.stringify(marker)},'bad'),1800);`;
  const parent = `const {spawn}=require('node:child_process'); spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:'inherit'}); process.on('SIGTERM',()=>process.exit(0)); setInterval(()=>{},1000);`;
  const result = await runWorkProcess({ command: [process.execPath, '-e', parent], cwd: temporary, prompt: '', stdout: join(temporary, 'stdout'), stderr: join(temporary, 'stderr'), timeoutMs: 200, graceMs: 100 });
  assert.equal(result.kind, 'timeout');
  await new Promise(resolve => setTimeout(resolve, 1900));
  await assert.rejects(readFile(marker), { code: 'ENOENT' });
});

test('output overflow and pre-abort terminate safely with bounded logs', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'galicia-process-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const result = await runWorkProcess({ command: [process.execPath, '-e', `process.stdout.write('x'.repeat(10000));setInterval(()=>{},1000)`], cwd: temporary, prompt: '', stdout: join(temporary, 'stdout'), stderr: join(temporary, 'stderr'), timeoutMs: 3000, outputBytes: 512, graceMs: 10 });
  assert.equal(result.kind, 'output-limit');
  assert.equal((await readFile(join(temporary, 'stdout'))).length, 512);
  const controller = new AbortController(); controller.abort();
  const stopped = await runWorkProcess({ command: ['/missing'], cwd: temporary, prompt: '', stdout: '/unused', stderr: '/unused', timeoutMs: 1000, signal: controller.signal });
  assert.equal(stopped.kind, 'interrupted');
});

test('public CLI invokes PATH agent and persists a handover on SIGTERM, then returns failure for invalid resume result', async t => {
  const { root, temporary } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  const bin = join(temporary, 'bin');
  await mkdir(bin);
  const executable = join(bin, 'codex');
  await writeFile(executable, `#!/usr/bin/env node
const fs = require('node:fs');
fs.writeFileSync('agent-started', 'yes');
setInterval(() => {}, 1000);
`);
  await chmod(executable, 0o700);
  const child = spawn(process.execPath, [cli, 'work', 'run', '--for', '15s', '--project', root], {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GALICIA_NO_UPDATE_CHECK: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', x => output += x);
  child.stderr.on('data', x => output += x);
  const stopped = new Promise<number | null>((resolve, reject) => { child.on('exit', resolve); child.on('error', reject); });
  t.after(() => { child.kill('SIGKILL'); });
  const marker = join(root, '.scratch/galicia-work/trees', task.id, 'agent-started');
  let started = false;
  for (let i = 0; i < 200; i++) {
    try { await readFile(marker); started = true; break; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(started, true, output);
  child.kill('SIGTERM');
  assert.equal(await stopped, 130, output);
  assert.equal((await listWork(root))[0].status, 'interrupted');
  assert.match(await readFile(join(root, '.scratch/galicia-work/tasks', task.id, 'HANDOVER.md'), 'utf8'), /Stopped by signal/);
  await writeFile(executable, '#!/usr/bin/env node\nprocess.exit(0);\n');
  const resumed = spawnSync(process.execPath, [cli, 'work', 'resume', '--id', task.id, '--for', '5s', '--project', root], {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, encoding: 'utf8', timeout: 10_000,
  });
  assert.equal(resumed.status, 1, resumed.stderr);
  assert.equal((await listWork(root))[0].status, 'failed');
});

test('missing or repointed previous worktree refuses resume without rebuilding', async t => {
  const { root } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  const failed = fakeAgent(`process.exit(2);`);
  await runWork(root, options, failed);
  const tree = join(root, '.scratch/galicia-work/trees', task.id);
  git(tree, 'checkout', '-b', 'unexpected-branch');
  assert.equal((await runWork(root, { ...options, resume: task.id }, success)).failed, true);
  assert.match((await listWork(root))[0].detail, /identity changed/);
  assert.equal((await listWork(root))[0].attempts, 1);
  git(root, 'worktree', 'remove', '--force', tree);
  assert.equal((await runWork(root, { ...options, resume: task.id }, success)).failed, true);
  assert.match((await listWork(root))[0].detail, /Previous worktree missing/);
  assert.equal((await listWork(root))[0].attempts, 1);
});

test('crashed running task keeps reserved attempt and resumes only after manual lock removal', async t => {
  const { root } = await fixture(t);
  const task = await addWork(root, 'docs/specs/task.md');
  await runWork(root, options, fakeAgent(`process.exit(2);`));
  const directory = join(root, '.scratch/galicia-work/tasks', task.id);
  const metadata = JSON.parse(await readFile(join(directory, 'task.json'), 'utf8'));
  metadata.status = 'running';
  await writeFile(join(directory, 'task.json'), JSON.stringify(metadata));
  const lock = join(root, '.scratch/galicia-work/lock');
  await mkdir(lock);
  await writeFile(join(lock, 'owner.json'), JSON.stringify({ pid: -1 }));
  await assert.rejects(runWork(root, { ...options, resume: task.id }, success), /locked/);
  await rm(lock, { recursive: true });
  await runWork(root, { ...options, resume: task.id }, success);
  assert.equal((await listWork(root))[0].attempts, 2);
  assert.equal((await listWork(root))[0].status, 'review');
  assert.equal(JSON.parse(await readFile(join(directory, 'attempt-1/outcome.json'), 'utf8')).code, 2);
});
