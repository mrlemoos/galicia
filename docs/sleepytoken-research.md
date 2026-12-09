# SleepyToken research

Inspected on 8 December 2026 at commit [`be2861225ecdcd8c35861e255611fe5a777516a1`](https://github.com/erkamyaman/sleepytoken/tree/be2861225ecdcd8c35861e255611fe5a777516a1). Source review only. No agents launched, subscriptions inspected or savings measured.

## What Galicia can use

SleepyToken turns candidate ideas into selected tasks, separates planning from implementation, and persists progress so another agent can continue. Its scheduler bounds each invocation and the whole session. These mechanisms could support Galicia's existing Markdown specs and tickets.

| Mechanism | Source evidence | Galicia application |
|---|---|---|
| Durable handover | `prompts.rs` requires milestone updates to `NOTES.md`; continuation reads those notes before implementation. | Persist completed work, exact checks, remaining work and unresolved decisions beside the existing ticket. |
| Separate planning and implementation | `night.rs` distinguishes grilling and building; `prompts.rs` makes planning produce a spec before code. | Require an agreed spec before unattended implementation. Research can produce a draft when decisions remain unresolved. |
| Isolated repository work | `tasks.rs` prepares a Git worktree for repository fixes. | Use a separate local branch and worktree. Fail explicitly if isolation fails. Preserve the user's checkout. |
| Bounded execution | `runner.rs` applies deadlines; `night.rs` retires an agent after three consecutive failures. | Require duration and attempt bounds. Record interruption and failures before another attempt. |
| Incremental reporting | `night.rs` refreshes reports after saves. | Write reviewable outcomes after each task, including failures and worktree paths. |

Source files: [prompts](https://github.com/erkamyaman/sleepytoken/blob/be2861225ecdcd8c35861e255611fe5a777516a1/src/prompts.rs), [scheduler](https://github.com/erkamyaman/sleepytoken/blob/be2861225ecdcd8c35861e255611fe5a777516a1/src/night.rs), [tasks](https://github.com/erkamyaman/sleepytoken/blob/be2861225ecdcd8c35861e255611fe5a777516a1/src/tasks.rs), [runner](https://github.com/erkamyaman/sleepytoken/blob/be2861225ecdcd8c35861e255611fe5a777516a1/src/runner.rs).

## Choices needing different treatment

- SleepyToken's unattended prompt answers product questions on the user's behalf. Galicia says to ask decisions humans own. Unresolved consequential decisions should block implementation and produce a question for later review.
- `tasks.rs` falls back from a failed repository worktree to a new build. Galicia should report isolation failure without changing the requested task.
- `tasks.rs` checkpoints with `git add -A` and commits with `--no-verify`. Galicia should make checkpoint scope explicit and avoid silently bypassing repository checks.
- `tasks.rs` recognises completion through `DONE.md`. A completion file alone does not establish passing acceptance checks. Reports should distinguish agent claims from observed command outcomes and human review.
- `limits.rs` matches quota phrases and a bare `429` in output tails. These are heuristics, including when source text discusses rate limits. Galicia should prefer structured provider events where available and preserve unknown quota state.
- `runner.rs` applies a working directory and process-group termination. A working directory does not restrict filesystem access. Prompt rules do not enforce sandbox boundaries. Adapter documentation and tests must distinguish requested restrictions from enforced capabilities.

## Recommended first slice

An explicit project-local task queue and bounded runner would test the execution mechanism before adding private-note discovery or cross-provider scheduling. Reuse existing specs and tickets. Require explicit task selection, preserve uncertainty, produce handover files and a local report. Do not select work merely to exhaust a subscription allowance.

Leo accepted this first slice on 9 December 2026. See [the decision](adr/0003-explicit-unattended-work.md) and [runner guide](work.md). A scoped small-model review of runner termination, isolation and handover contracts was recommended; no delegation was authorised or performed.

## Validation required for implementation

Use deterministic fake agent processes to verify successful work, non-zero exit, spawn failure, timeout, interruption, concurrent-run exclusion and resumable partial work. Verify task selection cannot escape configured paths. Test the public CLI with a temporary Git repository and prove the original checkout remains unchanged. Real provider invocation, quota handling and overnight reliability need separate live evidence.
