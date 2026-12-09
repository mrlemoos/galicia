import { parseArgs } from 'node:util';
import { addWork, listWork, runWork, workDuration, workReport } from './work.ts';

const help = `galicia work / explicit unattended tasks

  galicia work add --spec docs/specs/task.md [--project PATH]
  galicia work list [--project PATH]
  galicia work run --for 6h [--task-timeout 30m] [--max-tasks 3] [--dry-run]
  galicia work resume --id ID --for 1h [--task-timeout 30m] [--dry-run]
  galicia work report [--project PATH]

Node >=22.18, Git and macOS/Linux required. Execution requires an authenticated
Codex CLI supporting --ignore-user-config, --ignore-rules and --output-schema.
add explicitly authorises implementation of an agreed, unfinished committed spec.
Work starts from its pinned HEAD, excluding uncommitted changes. Review first:
galicia work run --for 6h --dry-run

Generated queue, worktrees, handovers and logs: .scratch/galicia-work/
Three attempts per task; resume explicitly. No auto-retry, commit, push or quota polling.
review means agent claims ready; checks and acceptance need human review.
--for and --task-timeout accept integer s, m or h, from 1s to 24h.
`;

export async function workCli(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    project: { type: 'string' }, spec: { type: 'string' }, id: { type: 'string' },
    for: { type: 'string' }, 'task-timeout': { type: 'string' }, 'max-tasks': { type: 'string' },
    'dry-run': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help || !positionals.length) { console.log(help); return; }
  const [command, ...extra] = positionals;
  if (extra.length) throw new Error(`Unexpected work argument: ${extra[0]}`);
  const allowed: Record<string, string[]> = {
    add: ['project', 'spec'], list: ['project'], report: ['project'],
    run: ['project', 'for', 'task-timeout', 'max-tasks', 'dry-run'],
    resume: ['project', 'id', 'for', 'task-timeout', 'dry-run'],
  };
  if (!allowed[command]) throw new Error(`Unknown work command: ${command}. Use work --help.`);
  for (const key of Object.keys(values)) if (!allowed[command].includes(key)) throw new Error(`--${key} is not valid for work ${command}.`);
  const project = values.project ?? process.cwd();
  if (command === 'add') {
    if (!values.spec) throw new Error('work add requires --spec docs/specs/task.md.');
    const task = await addWork(project, values.spec);
    console.log(`Queued ${task.id}: ${task.spec} at ${task.base}.`);
  } else if (command === 'list') {
    const tasks = await listWork(project);
    console.log(tasks.map(t => `${t.id} ${t.status} ${t.attempts}/3 ${t.spec}`).join('\n') || 'No queued work.');
  } else if (command === 'report') console.log(await workReport(project));
  else {
    if (!values.for) throw new Error(`work ${command} requires --for, e.g. --for 6h.`);
    if (command === 'resume' && !values.id) throw new Error('work resume requires --id.');
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    try {
      const result = await runWork(project, {
        durationMs: workDuration(values.for), taskTimeoutMs: values['task-timeout'] ? workDuration(values['task-timeout']) : undefined,
        maxTasks: values['max-tasks'] === undefined ? undefined : /^\d+$/.test(values['max-tasks']) ? Number(values['max-tasks']) : NaN,
        resume: command === 'resume' ? values.id : undefined, dryRun: values['dry-run'], signal: controller.signal,
      });
      console.log(result.report);
      if (result.failed) process.exitCode = 1;
      if (controller.signal.aborted) process.exitCode = 130;
    } finally { process.off('SIGINT', stop); process.off('SIGTERM', stop); }
  }
}
