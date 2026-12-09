# 0003. Explicit unattended work

Status: accepted
Date: 2026-12-09
Deciders: Leo

## Context

The [SleepyToken review](../sleepytoken-research.md) identified useful handover, isolation and execution bounds. Galicia already has human-owned decisions, local Markdown specs and tickets, and a dependency-free CLI. Automatic idea discovery and autonomous product decisions would expand those contracts.

Leo accepted the recommendation to start with an explicit project-local queue and bounded runner. A scoped small-model review of termination, isolation and handover was recommended. No delegation was authorised or performed.

## Decision

Add an opt-in `galicia work` command using committed, explicitly selected specs/tickets. Pin each task to HEAD. Run one Codex process at a time in a separate local worktree, with a session deadline, per-process timeout, output cap and three lifetime attempts. Continue incomplete work only on explicit resume.

Persist agent notes, raw attempt output, runner outcomes and incremental reports. Treat a valid agent completion as ready for review, never verified acceptance. Human-owned unresolved decisions block the task. Setup failures never fall back to a different project or discard partial work.

Retain partial files without automatic commits. Request sandboxed execution with approvals disabled, without bypass flags. Document the distinction between sandbox requests, prompt instructions and verified enforcement.

## Alternatives

### Full discovery and provider scheduling

Deferred. Private session mining, quota interpretation and cross-provider handovers introduce separate data, authentication and scheduling contracts. They are unnecessary to prove explicit task execution.

### Instructions alone

A skill can describe a handover, but cannot independently bound a process lifetime or preserve queue state after a process failure. A small dependency-free runner supplies those mechanisms.

### Automatic checkpoint commits

Deferred. Unattended staging risks including unrelated output and changing repository check conventions. Retained worktrees preserve partial edits without bypassing hooks.

## Consequences

- Existing init/check stay independent of model execution. Optional work requires Git, macOS/Linux and a compatible authenticated Codex CLI.
- Tasks exclude uncommitted changes. Dependencies and trusted project configuration need preparation before unattended execution.
- Fake-agent tests prove deterministic process/file/Git behaviour. Actual provider restrictions, billing, quota handling and overnight reliability remain unverified.

## Evidence

- [Source review](../sleepytoken-research.md)
- [Runner contracts and validation](../work.md)
- [Behavioural tests](../../tests/work.test.ts)

## Linked specs

None. The accepted first-slice scope and execution contract are recorded here and in the runner guide.
