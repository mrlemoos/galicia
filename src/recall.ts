import { readdir, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

type Section = { heading: string; body: string };
type Record = { path: string; title: string; metadata: string; sections: Section[] };
type Passage = { path: string; heading: string; excerpt: string };

const usage = 'galicia recall [--project PATH] [--domain PATH] [--as-of YYYY-MM-DD] [--max-bytes N] "QUESTION"';
const defaultBudget = 4096;

async function* markdown(root: string, directory = root): AsyncGenerator<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) yield* markdown(root, path);
    if (entry.isFile() && entry.name.endsWith('.md') && /(^|\/)adr\//.test(relative(root, directory) + '/')) {
      yield relative(root, path);
    }
  }
}

function parseRecord(path: string, text: string): Record {
  const headings = [...text.matchAll(/^(#{1,6})[ \t]+(.+?)\r?$/gm)];
  const title = headings[0]?.[2] ?? path;
  const sectionStart = headings[0]?.[1] === '#' ? 1 : 0;
  return {
    path,
    title,
    metadata: text.slice(0, headings[sectionStart]?.index),
    sections: headings.slice(sectionStart).map((heading, index) => ({
      heading: heading[2],
      body: text.slice(heading.index + heading[0].length, headings[index + sectionStart + 1]?.index).trim(),
    })),
  };
}

function field(record: Record, name: string): string | undefined {
  return record.metadata.match(new RegExp(`^${name}:[ \\t]*(.+?)\\r?$`, 'im'))?.[1].trim();
}

function link(record: Record, name: string, root: string): string | undefined {
  const target = field(record, name)?.match(/(?:^|\]\()([^()]+)\)?$/)?.[1];
  if (!target || isAbsolute(target)) return undefined;
  const path = relative(root, resolve(root, dirname(record.path), target));
  return path === '..' || path.startsWith('../') ? undefined : path;
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(word => word.length > 2) ?? []);
}

function rank(record: Record, terms: Set<string>): number {
  const title = words(`${record.title} ${record.path}`);
  const body = words(record.sections.map(section => `${section.heading} ${section.body}`).join(' '));
  return [...terms].reduce((score, term) => score + (title.has(term) ? 4 : body.has(term) ? 1 : 0), 0);
}

function resolveDecision(start: Record, records: Map<string, Record>, root: string, asOf?: string) {
  const visited = new Map<string, Record>();
  let current = start;
  while (true) {
    if (visited.has(current.path)) return { gap: `Supersession cycle at ${current.path}.` };
    visited.set(current.path, current);
    if (field(current, 'Status') === 'accepted') {
      if (field(current, 'Superseded-by')) {
        return { gap: `Accepted decision ${current.path} also declares a successor.` };
      }
      break;
    }
    const successor = link(current, 'Superseded-by', root);
    const next = successor && records.get(successor);
    if (!next) return { gap: `Missing or invalid successor for ${current.path}.` };
    if (link(next, 'Supersedes', root) !== current.path) return { gap: `Invalid backlink in ${next.path}.` };
    if (!['accepted', 'superseded'].includes(field(next, 'Status') ?? '')) {
      return { gap: `Successor ${next.path} cannot establish an accepted decision.` };
    }
    current = next;
  }
  if (!asOf) return { decision: current };

  const successors = [...visited.values()];
  current = start;
  while (field(current, 'Supersedes')) {
    const predecessor = link(current, 'Supersedes', root);
    const previous = predecessor && records.get(predecessor);
    if (!previous || visited.has(previous.path) || field(previous, 'Status') !== 'superseded' ||
      link(previous, 'Superseded-by', root) !== current.path) {
      return { gap: `Invalid historical predecessor for ${current.path}.` };
    }
    visited.set(previous.path, previous);
    successors.unshift(previous);
    current = previous;
  }
  const dates = successors.map(record => field(record, 'Date') ?? '');
  if (dates.some((date, index) => !validDate(date) || (index > 0 && date <= dates[index - 1]))) {
    return { gap: `Missing or inconsistent decision dates for ${start.path}.` };
  }
  const index = dates.findLastIndex(date => date <= asOf);
  return index < 0
    ? { gap: `No dated decision before or on ${asOf} for ${start.path}.` }
    : { decision: successors[index], replacement: successors[index + 1] };
}

function validDate(date: string): boolean {
  const timestamp = Date.parse(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === date;
}

export async function recallCli(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      project: { type: 'string' }, domain: { type: 'string' }, 'as-of': { type: 'string' },
      'max-bytes': { type: 'string' }, help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const [question] = positionals;
  const budget = Number(values['max-bytes'] ?? defaultBudget);
  const asOf = values['as-of'];
  if (positionals.length !== 1 || !question.trim()) throw new Error(usage);
  if (!Number.isSafeInteger(budget) || budget < 128) throw new Error('--max-bytes must be an integer of at least 128.');
  if (asOf !== undefined && !validDate(asOf)) throw new Error('--as-of requires a valid YYYY-MM-DD date.');
  const root = await realpath(values.project ?? process.cwd());
  const domain = values.domain ? relative(root, await realpath(resolve(root, values.domain))) : '';
  if (domain === '..' || domain.startsWith('../')) throw new Error('--domain must be inside the project.');

  const records = new Map<string, Record>();
  for await (const path of markdown(root)) {
    const source = await realpath(resolve(root, path));
    if (relative(root, source) !== path) continue;
    records.set(path, parseRecord(path, await readFile(source, 'utf8')));
  }

  const terms = words(question);
  const ranked = [...records.values()]
    .filter(record => (!domain || record.path.startsWith(domain + '/')) &&
      ['accepted', 'superseded'].includes(field(record, 'Status') ?? ''))
    .map(record => ({ record, score: rank(record, terms) }))
    .filter(candidate => candidate.score > 0)
    .sort((a, b) => b.score - a.score || a.record.path.localeCompare(b.record.path));
  const passages: Passage[] = [];
  const gaps: string[] = [];
  const decisions = new Set<string>();
  for (const { record, score } of ranked) {
    if (score !== ranked[0].score) break;
    const result = resolveDecision(record, records, root, asOf);
    if (result.gap) gaps.push(result.gap);
    if (!result.decision || decisions.has(result.decision.path)) continue;
    decisions.add(result.decision.path);
    for (const candidate of [result.decision, result.replacement]) {
      if (!candidate) continue;
      const evidence = candidate.sections.filter(section =>
        section.body && /^(decision|context|evidence|rationale|reason|consequences)$/i.test(section.heading));
      if (!evidence.some(section => /^decision$/i.test(section.heading))) gaps.push(`Missing decision section in ${candidate.path}.`);
      if (!evidence.some(section => /^(context|evidence|rationale|reason)$/i.test(section.heading))) {
        gaps.push(`No rationale section in ${candidate.path}.`);
      }
      evidence.sort((a, b) => Number(/^decision$/i.test(b.heading)) - Number(/^decision$/i.test(a.heading)));
      passages.push(...evidence.map(section => ({ path: candidate.path, heading: section.heading, excerpt: section.body })));
    }
  }
  if (decisions.size > 1) gaps.push('Multiple matching decisions. Check scope or conflicting accepted records.');
  if (ranked.length === 0) gaps.push('No matching accepted decision. Follow the Markdown Retrieve workflow.');

  let result = JSON.stringify({ passages, gaps });
  if (Buffer.byteLength(result) + 1 > budget) {
    const needed = passages.map(({ path, heading }) => ({ path, heading }));
    result = JSON.stringify({ passages: [], gaps: ['Output budget exceeded. Open the cited sections or follow Markdown Retrieve.'], needed });
    if (Buffer.byteLength(result) + 1 > budget) {
      result = JSON.stringify({ passages: [], gaps: ['Output budget exceeded. Follow Markdown Retrieve.'] });
    }
  }
  console.log(result);
}
