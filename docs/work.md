# Unattended work

Queue an agreed spec or ticket, then let Codex implement it in a separate local Git worktree. Galicia preserves partial edits and records a handover after each invocation. Nothing automatically commits, merges or publishes the result.

This is the first slice derived from the [SleepyToken review](sleepytoken-research.md). It uses explicit tasks. Private-note discovery, provider switching and subscription scheduling remain out of scope.

## Requirements

- Node >=22.18, Git, macOS or Linux.
- An authenticated Codex CLI supporting `--ignore-user-config`, `--ignore-rules`, `--output-schema`, `--ephemeral` and `exec --sandbox workspace-write`. Check `codex --help` and `codex exec --help`. Older versions fail visibly without a less restricted fallback.
- Run at the repository root, or pass `--project /absolute/path/to/repo` to every command.
- Ignore `.scratch/galicia-work/` in the target repository's `.gitignore`. Galicia already ignores `.scratch/`. The queue refuses writes if generated output would enter source control.
- A committed, unchanged Markdown spec or ticket under `docs/specs/` or `specs/`, at most 64 KiB. Draft, blocked, complete, superseded and abandoned records are rejected.

`add` explicitly selects and authorises implementation of the task. Review its scope and settle human-owned decisions before queueing. Text status checks cannot prove agreement or discover every blocker.

Codex uses its configured login and service defaults. Galicia removes inherited API-key environment variables and does not provide API credentials, inspect remaining allowance or claim free execution. It sets no model or effort flags. Ignoring user configuration means user-configured model and effort settings are not carried into the run. Check the authentication, defaults and billing arrangement of the installed CLI before unattended use.

## Queue and run

```sh
galicia work add --spec docs/specs/my-task.md
galicia work list
galicia work run --for 6h --task-timeout 30m --max-tasks 3 --dry-run
galicia work run --for 6h --task-timeout 30m --max-tasks 3
galicia work report
```

From a source checkout, replace `galicia` with `node src/cli.ts`.

Each task pins the current HEAD and snapshots its spec. Uncommitted files and later commits do not enter its worktree. Commit required context, code and dependencies' manifests before queueing. Installed dependencies are not copied or installed automatically. An offline check requiring unavailable dependencies should be reported as not run or failed.

`--for` is mandatory for execution and preview. Both duration options accept integer seconds, minutes or hours, from `1s` to `24h`. Default per-task limit is `30m`; default task count is three, maximum twenty. Work runs sequentially. The session stops selecting tasks at its deadline; each agent is bounded by the shorter remaining session time and task timeout. Git setup has a separate maximum of thirty seconds and is also bounded by remaining session time during worktree creation. Process shutdown adds up to one second for termination before killing the process group. This is a foreground runner, not a calendar scheduler. Keep the computer awake yourself when required.

Only `queued` tasks are selected by `run`. Partial work and failures require explicit inspection and `resume`. Process failure, timeout, invalid result or missing result stops that queue invocation. A valid blocked or partial result leaves the task for review and allows the next queued task to run.

## Resume and review

```sh
galicia work resume --id TASK_ID --for 1h --dry-run
galicia work resume --id TASK_ID --for 1h
galicia work report
git -C .scratch/galicia-work/trees/TASK_ID diff
git -C .scratch/galicia-work/trees/TASK_ID status --short
```

Replace `TASK_ID` with the ID from `list`. Resume preserves the same worktree and reads `GALICIA_NOTES.md`. Galicia rejects a changed branch, changed HEAD, different repository or missing previous worktree. It never silently starts a replacement build. The lifetime limit is three attempted agent invocations per task. Isolation failures before an invocation do not consume an attempt. A process limit or suspected quota failure never triggers another provider or an automatic retry.

The original checkout remains on its original branch. Review and commit accepted work in the task worktree using normal repository checks. Galicia does not stage files or bypass commit hooks. Removing worktrees and archiving reviewed tasks are manual operations. Do not remove active task directories or delete partial work to reset an attempt counter.

| Status | Meaning |
|---|---|
| `queued` | Explicitly selected, awaiting execution. |
| `running` | Attempt reserved or agent active. After a crash, inspect the lock before resuming. |
| `review` | Agent reports ready for human review. Acceptance remains unverified. |
| `partial` | Agent reports unfinished work. |
| `blocked` | Agent reports a question or other blocker. |
| `failed` | Setup/process failed, or final structured result was missing or invalid. |
| `interrupted` | Agent exceeded its deadline or the runner received a stop signal. |

Successful exit and a completion marker do not prove correctness. Every reported check is labelled self-reported. Read the worktree diff, untracked files, agent notes, attempt logs and exact check outcomes, then run appropriate checks yourself. A runner may stop before the agent writes useful notes; retained files and logs are the recovery evidence.

Execution returns exit code 1 on an attempted failure or timeout, and 130 after SIGINT/SIGTERM. A valid partial/blocked result returns 0 with its status recorded. Previously failed tasks do not change a later invocation's exit code unless selected for resume.

## Local records and locking

```text
.scratch/galicia-work/
  REPORT.md
  lock/owner.json
  tasks/<id>/
    task.json
    SPEC.md
    HANDOVER.md
    attempt-1/
      result-schema.json
      events.jsonl
      stderr.log
      outcome.json
      result.json
      RESULT.md
  trees/<id>/
    ...repository files and partial edits
    GALICIA_NOTES.md
```

Agent branches are named `galicia/work-<id>`. Records use restrictive creation permissions and atomic replacement. Mutations share one project-local lock. Read-only listing, report and dry-run do not acquire a lock or write files. At most 1,000 task directories are read. Task records, spec snapshots, agent notes and final JSON each have a 64 KiB read limit. Combined stdout/stderr is capped at 16 MiB per invocation; exceeding it stops the process.

SIGINT/SIGTERM stops the active process group, retains files and writes a report. A forced kill or machine crash may leave `running` status and a lock. Inspect `lock/owner.json` and confirm the runner and its children are no longer alive before manually removing that lock directory. Galicia never removes a stale lock automatically. Then use `resume`; a reserved attempt remains consumed. If state or a worktree identity is inconsistent, inspect manually instead of editing counters to force execution.

## Restriction limits

Galicia requests Codex's workspace-write sandbox, disables shell network access and approval prompts, and does not request additional writable roots or trust bypasses. It ignores user configuration and exec rules to reduce inherited automation. CLI authentication still uses its existing login.

These flags are not a complete filesystem read boundary. Repository instructions, project configuration, provider behaviour, plugins and other tools can affect capabilities. Prompt prohibitions on secrets, external actions, commits and delegation are instructions, not independently enforced tool permissions. Git worktrees share repository metadata. This runner is for reviewed, trusted repositories and tasks, not hostile code or a promise that nothing outside the worktree can be read. Live provider sandbox and integration behaviour has not been verified by the fake-agent tests.

## Validation

```sh
pnpm run check
node --test tests/work.test.ts
pnpm test
```

Tests run real temporary Git repositories and processes, replacing only the external coding agent. They cover CLI queue/preview/report, dirty-checkout preservation, resume, attempt limits, failures, deadlines, cancellation, process-group cleanup, path boundaries and malformed results. They make no provider calls and establish no overnight reliability, quota accuracy or token savings.
