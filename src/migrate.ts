import { createHash } from 'node:crypto';
import { mkdir, readdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { ink } from './terminal.ts';
import { localEntry, markdown, markdownPaths, oneLine } from './workflow-files.ts';

type Change = { path: string; body: string; state: 'create' | 'present' | 'conflict' };
const link = (target: string, source: string, label: string) =>
  `[${label}](${relative(dirname(target), source).split('/').map(encodeURIComponent).join('/')})`;
const slug = (path: string) => path.split('/').at(-1)!.replace(/\.md$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function excerpt(body: string) {
  const text = body.trim();
  if (!text) return '';
  const longest = Math.max(2, ...[...text.matchAll(/~+/g)].map(match => match[0].length));
  const fence = '~'.repeat(longest + 1);
  return `\n${fence}text\n${text}\n${fence}\n`;
}

export async function migrationPlan(root: string) {
  const changes: Change[] = [];
  const review: string[] = [];
  const inputs: Record<string, string> = Object.create(null);
  const read = async (path: string) => {
    if (Object.hasOwn(inputs, path)) return inputs[path];
    const body = await markdown(root, path);
    if (body !== undefined) inputs[path] = body;
    return body;
  };
  async function add(path: string, body: string) {
    if (Buffer.byteLength(body) > 65_536) {
      review.push(`Generated record exceeds 64 KiB: ${path}. Condense source evidence manually.`);
      changes.push({ path, body: '', state: 'conflict' });
      return;
    }
    const existing = await read(path);
    const duplicate = changes.find(change => change.path === path);
    if (duplicate) {
      duplicate.state = 'conflict';
      review.push(`Multiple inputs map to ${path}. Choose distinct names manually.`);
      return;
    }
    const state = existing === undefined ? 'create' : existing === body ? 'present' : 'conflict';
    changes.push({ path, body, state });
  }

  const rootNames = await readdir(root);
  const glossary = ['GLOSSARY.md', 'CONTEXT.md', 'GLOSSARY-MAP.md', 'CONTEXT-MAP.md']
    .filter(path => rootNames.includes(path));
  glossary.push('docs/agents/domain.md');
  const domainSources: string[] = [];
  for (const path of glossary) if (await read(path) !== undefined) domainSources.push(path);
  if (domainSources.length) {
    const target = 'docs/Language.md';
    const sources = domainSources.map(path => `- ${link(target, path, path)}`).join('\n');
    const definitions = domainSources.includes('GLOSSARY.md')
      ? `\n## Source definitions for review\n${excerpt(inputs['GLOSSARY.md'])}` : '';
    const existing = await read(target);
    if (existing === undefined || existing.startsWith('# Domain language\n\n## Imported context\n')) {
      await add(target, `# Domain language\n\n## Imported context\n\nSource definitions and domain boundaries remain in these documents pending terminology review.\n\n${sources}\n${definitions}`);
    } else review.push(`Reconcile ${domainSources.join(', ')} with ${target}. Preserve existing definitions and domain ownership.`);
  }

  const designs = (await markdownPaths(root, 'docs/superpowers/specs')).map(source => ({
    source, name: slug(source).replace(/-design$/, ''), plans: [] as string[], related: [] as string[],
  }));
  const plans = await markdownPaths(root, 'docs/superpowers/plans');
  const used = new Set<string>();
  for (const [directory, specNames, tasksDirectory] of [
    ['.scratch', ['spec.md', 'prd.md', 'PRD.md'], 'issues'],
    ['openspec/changes', ['proposal.md'], 'specs'],
  ] as const) {
    if (!await localEntry(root, directory)) continue;
    for (const item of await readdir(join(root, directory), { withFileTypes: true })) {
      if (!item.isDirectory() || !/^[a-z0-9][a-z0-9-]*$/.test(item.name) || item.name === 'archive') continue;
      const base = `${directory}/${item.name}`;
      const filenames = await readdir(join(root, base));
      const candidates = [];
      for (const filename of specNames) {
        const path = `${base}/${filename}`;
        if (filenames.includes(filename) && await localEntry(root, path)) candidates.push(path);
      }
      if (candidates.length > 1) {
        review.push(`Multiple parent specs in ${base}. Resolve ownership before importing.`);
        continue;
      }
      const source = candidates[0];
      if (!source) {
        if (directory === '.scratch' && await localEntry(root, `${base}/issues`)) review.push(`No parent spec found for ${base}/issues.`);
        continue;
      }
      const nested = await markdownPaths(root, `${base}/${tasksDirectory}`, directory === '.scratch' ? 0 : 1);
      const tasks = `${base}/tasks.md`;
      const design = `${base}/design.md`;
      const local = directory === '.scratch';
      designs.push({
        source, name: item.name,
        plans: local ? nested : await localEntry(root, tasks) ? [tasks] : [],
        related: local ? [] : [...nested, ...(await localEntry(root, design) ? [design] : [])],
      });
    }
  }
  designs.sort((a, b) => a.source.localeCompare(b.source));
  for (const { source, name, plans: localPlans, related } of designs) {
    const design = (await read(source))!;
    for (const path of related) await read(path);
    if (!name) {
      review.push(`Choose a destination slug for ${source}.`);
      continue;
    }
    const target = `docs/specs/${name}.md`;
    const tickets: string[] = [];
    for (const plan of [...localPlans, ...(source.startsWith('docs/superpowers/') ? plans : [])]) {
      const body = (await read(plan))!;
      const pointer = /^\s*(?:\*\*)?Spec:(?:\*\*)?\s*(.+)$/im.exec(body)?.[1];
      const exact = pointer?.match(/(?:^|[\s(`])(?:\.\/)?(docs\/superpowers\/specs\/[^\s)`]+\.md)(?=$|[\s)`])/);
      if (!localPlans.includes(plan) && (pointer ? exact?.[1] !== source : slug(plan).replace(/-plan$/, '') !== name)) continue;
      used.add(plan);
      // Mask fenced examples without changing source line offsets.
      const structure = body.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, block => block.replace(/[^\n]/g, ' '));
      const tasks = [...structure.matchAll(/^### (?:Task\s+\d+[:.]\s*)?(.+)$/gm)];
      const explicit = plan.startsWith('openspec/')
        ? [...structure.matchAll(/^- \[.\] (.+)$/gm)]
        : tasks.filter(task => /^### Task\s+\d+[:.]/i.test(task[0]));
      const title = /^# (.+)$/m.exec(body)?.[1] ?? slug(plan);
      const segments = explicit.length ? explicit : [{ 1: title, index: 0 }];
      for (const [index, task] of segments.entries()) {
        const number = String(tickets.length + 1).padStart(2, '0');
        const ticket = `docs/specs/${name}/tickets/${number}-${slug(plan)}.md`;
        const line = body.slice(0, task.index).split('\n').length;
        const end = plan.startsWith('openspec/') ? body.indexOf('\n', task.index) : segments[index + 1]?.index ?? body.length;
        const sourceText = excerpt(body.slice(task.index, end === -1 ? body.length : end));
        tickets.push(link(target, ticket, `Ticket ${number}`));
        await add(ticket, `# ${number}. ${oneLine(task[1]!)}\n\nStatus: blocked\nParent: ${link(ticket, target, 'Design spec')}\nBlocked by: migration review\n\n## What to build\n\nReview ${link(ticket, plan, 'source plan')}, starting at line ${line}. Extract the task contract, dependencies and exact validation before queueing.\n${sourceText}\n## Acceptance checks\n\n- [ ] Verify the imported scope and acceptance evidence against the parent spec.\n`);
      }
    }
    const title = oneLine(/^# (.+)$/m.exec(design)?.[1] ?? name);
    await add(target, `# ${title}\n\nStatus: draft\nDomain: unassigned\nOwner: unassigned\nRelated ADRs: none recorded\nTickets: ${tickets.join(', ') || 'none'}\n\n## Intended behaviour\n\nSee ${link(target, source, 'source design')} for the original contract and links.\n${excerpt(design)}${related.map(path => `\n- ${link(target, path, path)}`).join('')}\n\n## Acceptance checks\n\n- [ ] Review the source contract, ownership and evidence before activating this spec.\n\n## Unresolved decisions\n\n- Confirm which decisions and acceptance claims still apply.\n`);
  }
  for (const plan of plans) {
    await read(plan);
    if (!used.has(plan)) review.push(`Unmatched plan: ${plan}. Identify its parent spec before importing tasks.`);
  }
  for (const path of ['docs/agents/issue-tracker.md', 'docs/agents/triage-labels.md', '.specify', 'specs']) {
    if (await localEntry(root, path)) review.push(`${path}: review existing workflow and tracker mappings manually.`);
  }
  if (changes.length) {
    const context = await read('context.md');
    if ((context === undefined || context.startsWith('# Project context\n\n## Imported context\n')) && !rootNames.includes('CONTEXT.md')) {
      const destinations = changes.filter(change => !change.path.includes('/tickets/'));
      await add('context.md', `# Project context\n\n## Imported context\n\n${destinations.map(({ path }) => `- ${link('context.md', path, path)}`).join('\n')}\n`);
    } else review.push('Update the root context navigation during review. Preserve existing project rules and ownership.');
  }
  const token = createHash('sha256').update(JSON.stringify({ inputs, changes, review })).digest('hex').slice(0, 20);
  return { changes, review, token };
}

export async function migrateCli(args: string[]) {
  const { values } = parseArgs({ args, options: {
    project: { type: 'string' }, apply: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: galicia migrate [--project PATH] [--json] [--apply PREVIEW_TOKEN]\n\nPreview local workflow imports. Apply creates missing files only.');
    return;
  }
  const root = await realpath(values.project ?? process.cwd());
  const plan = await migrationPlan(root);
  if (values.apply !== undefined) {
    if (values.apply !== plan.token) throw new Error('Migration preview changed. Run migrate again before applying.');
    if (plan.changes.some(change => change.state === 'conflict')) throw new Error('Resolve destination conflicts before applying. No files written.');
    for (const change of plan.changes.filter(change => change.state === 'create')) {
      await localEntry(root, change.path);
      await mkdir(join(root, dirname(change.path)), { recursive: true });
      await writeFile(join(root, change.path), change.body, { flag: 'wx' });
    }
  }
  if (values.json) console.log(JSON.stringify({ ...plan, applied: values.apply !== undefined }, null, 2));
  else {
    console.log(`\n${ink.blue('galicia / workflow migration')}\n${ink.muted(oneLine(root))}\n`);
    for (const { state, path, body } of plan.changes) {
      console.log(`  ${ink.blue(state.padEnd(9))} ${oneLine(path)}`);
      if (state === 'create' && values.apply === undefined) console.log(body.split('\n').map(line => `    ${oneLine(line)}`).join('\n'));
    }
    for (const note of plan.review) console.log(`  Review    ${oneLine(note)}`);
    if (values.apply !== undefined) console.log('\nMigration applied. Review imported records before activating work.');
    else if (plan.changes.some(change => change.state === 'conflict')) console.log('\nResolve conflicts before applying.');
    else if (plan.changes.some(change => change.state === 'create')) console.log(`\nApply this preview with --apply ${plan.token}.`);
    else console.log('\nNo files to create.');
  }
}
