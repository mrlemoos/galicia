import { execFileSync } from 'node:child_process';
import type { WorkTask } from './work.ts';
import { realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { scanSpecs } from './check-specs.ts';
import { ink } from './terminal.ts';
import { listWork } from './work.ts';
import { markdown, markdownPaths, oneLine } from './workflow-files.ts';

type Row = { state: string; path: string; detail?: string; evidence?: string[] };
type Section = { title: string; rows: Row[]; empty: string };

function command(project: string, executable: string, args: string[]) {
  try {
    return execFileSync(executable, args, {
      cwd: project, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GH_PROMPT_DISABLED: '1' },
    }).trim();
  } catch {
    return undefined;
  }
}

async function records(root: string, paths: string[]) {
  const rows: Row[] = [];
  for (const path of paths) {
    try {
      const body = await markdown(root, path);
      if (!body) continue;
      const header = body.split(/^## /m, 1)[0]!;
      const state = /^Status:[ \t]*(\S+)[ \t]*$/im.exec(header)?.[1]?.toLowerCase() ?? 'unlabelled';
      const evidence = path.startsWith('docs/ops/releases/') ? [
        'Local checks and commit', 'CI run and result', 'Published release and artifact', 'Live or installed smoke check and result',
      ].map(label => {
        const value = new RegExp(`^- ${label}:[ \t]*(.*)$`, 'im').exec(body)?.[1]?.trim();
        return `${label}: ${value || 'unrecorded'}`;
      }) : undefined;
      rows.push({ state, path, detail: /^# (.+)$/m.exec(header)?.[1], evidence });
    } catch (error) {
      rows.push({ state: 'unreadable', path, detail: (error as Error).message });
    }
  }
  return rows;
}

type Checkout = { head?: string; branch?: string; dirty?: boolean };

function render(project: string, checkout: Checkout, sections: Section[], json?: boolean) {
  const evidence = 'Record states are declarations. Status does not run local checks or verify live health.';
  if (json) {
    console.log(JSON.stringify({ project, checkout, sections, evidence }, null, 2));
    return;
  }
  const { head, branch, dirty } = checkout;
  console.log(`\n${ink.blue('galicia / delivery & operations')}\n${ink.muted(oneLine(project))}\n`);
  console.log(`  ${oneLine(branch || (head ? 'detached HEAD' : 'Git unavailable'))}  ${head ?? ''}  ${dirty === undefined ? 'checkout unknown' : dirty ? 'uncommitted changes' : 'clean'}`);
  for (const section of sections) {
    console.log(`\n${ink.blue(section.title)}`);
    if (!section.rows.length) console.log(`  ${ink.muted(section.empty)}`);
    for (const row of section.rows) {
      console.log(`  ${ink.muted(oneLine(row.state).padEnd(15))} ${oneLine(row.path)}`);
      if (row.detail) console.log(`                  ${oneLine(row.detail)}`);
      for (const evidence of row.evidence ?? []) console.log(`                  ${ink.muted(oneLine(evidence))}`);
    }
  }
  console.log(`\n${ink.muted(evidence)}`);
}

const sample: Section[] = [
  { title: 'Needs attention', empty: '', rows: [
    { state: 'blocked', path: 'docs/specs/receipt-export/tickets/02-download.md', detail: 'Confirm export permissions' },
    { state: 'failure', path: 'CI for HEAD', detail: 'Receipt export acceptance test failed' },
    { state: 'awaiting smoke', path: 'docs/ops/releases/v1.4.0.md', detail: 'Published release awaits installed smoke check' },
  ] },
  { title: 'Delivery', empty: '', rows: [
    { state: 'active', path: 'docs/specs/receipt-export.md', detail: 'Export receipts as CSV' },
  ] },
  { title: 'Work queue', empty: '', rows: [
    { state: 'review', path: 'docs/specs/receipt-export/tickets/01-format.md', detail: 'Review the worktree and rerun acceptance checks' },
  ] },
];

function workRow(task: WorkTask): Row {
  return { state: task.status, path: task.spec, detail: `${task.id}  ${task.detail.slice(0, 140)}` };
}

export async function statusCli(args: string[]) {
  const { values } = parseArgs({ args, options: {
    project: { type: 'string' }, demo: { type: 'boolean' }, json: { type: 'boolean' }, github: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: galicia status [--project PATH] [--json] [--github | --demo]\n\nRead local delivery and operations records. --github reads CI, PR and release evidence using gh.');
    return;
  }
  if (values.demo) {
    if (values.project || values.github) throw new Error('--demo uses its own offline fixture.');
    render('Fictional demo project', { head: 'a1b2c3d', branch: 'receipt-export', dirty: false }, sample, values.json);
    return;
  }
  const root = await realpath(values.project ?? process.cwd());
  const head = command(root, 'git', ['rev-parse', '--short', 'HEAD']);
  const branch = command(root, 'git', ['branch', '--show-current']);
  const dirty = command(root, 'git', ['status', '--porcelain']);
  const [delivery, operations, scan] = await Promise.all([
    markdownPaths(root, 'docs/specs', 2).then(paths => records(root, paths)),
    markdownPaths(root, 'docs/ops', 1).then(paths => records(root, paths)),
    scanSpecs(root),
  ]);
  let work: Row[];
  try {
    work = (await listWork(root)).map(workRow);
  } catch (error) {
    work = [{ state: 'unavailable', path: 'galicia work', detail: (error as Error).message }];
  }
  const sections: Section[] = [
    { title: 'Needs attention', empty: 'No blockers or metadata flags observed.', rows: [
      ...[...delivery, ...work, ...operations].filter(row => ['blocked', 'failed', 'partial', 'interrupted', 'review', 'unreadable', 'unavailable', 'investigating', 'awaiting-smoke'].includes(row.state)),
      ...scan.findings.map(item => ({ state: 'review', path: item.path, detail: item.reason })),
      ...scan.warnings.map(detail => ({ state: 'warning', path: 'spec scan', detail })),
    ] },
    { title: 'Delivery', empty: 'No delivery records found.', rows: delivery },
    { title: 'Work queue', empty: 'No local runs recorded.', rows: work },
    { title: 'Operations', empty: 'No release or incident records found.', rows: operations },
  ];
  if (values.github) {
    const fullHead = command(root, 'git', ['rev-parse', 'HEAD']);
    const queries = [
      { path: 'CI for HEAD', args: ['run', 'list', '--commit', fullHead ?? '', '--limit', '5', '--json', 'status,conclusion,url'] },
      { path: 'PR for branch', args: ['pr', 'view', '--json', 'state,reviewDecision,url'] },
      { path: 'Latest GitHub release', args: ['release', 'view', '--json', 'tagName,publishedAt,url'] },
    ];
    sections.push({ title: 'GitHub evidence', empty: '', rows: queries.map(query => {
      const detail = fullHead ? command(root, 'gh', query.args) : undefined;
      if (!detail) return { path: query.path, state: 'unavailable' };
      try {
        const response = JSON.parse(detail);
        const items = Array.isArray(response) ? response : [response];
        return items.length ? items.map(item => ({
          path: query.path,
          state: item.conclusion || item.reviewDecision || item.status || item.state || 'published',
          detail: [item.tagName, item.publishedAt, item.url].filter(Boolean).join('  '),
        })) : { path: query.path, state: 'no runs' };
      } catch {
        return { path: query.path, state: 'unavailable', detail: 'Unexpected GitHub response' };
      }
    }).flat() });
  }
  render(root, { head, branch, dirty: dirty === undefined ? undefined : Boolean(dirty) }, sections, values.json);
}
