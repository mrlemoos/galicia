# Galicia context

Resource-conscious engineering tools. Ten concise instruction skills, local Markdown context and lifecycle conventions, project-local setup, read-only spec review. CLI needs Node, no runtime packages. Homebrew manages CLI and Node; skills/context stay project-local. No external tracker or proxy. Optional unattended work invokes the installed Codex CLI explicitly; init/check make no model calls.

| Scope | Context |
|---|---|
| Marketing website | `website/`, [website guide](website/README.md) |
| Skill workflows | Root `<skill>/SKILL.md`, [behaviour scenarios](eval/README.md) |
| Installation | `src/cli.ts`, `src/install.ts`, `src/terminal.ts`, `scripts/download.ts`, `scripts/setup.ts` |
| Claude Code plugin | `.claude-plugin/`, `hooks/hooks.json`, `src/startup.ts` (`claude-plugin` mode) |
| Homebrew and releases | [Distribution guide](docs/homebrew.md), `scripts/release.ts`, `src/version.ts`, `src/update.ts` |
| Spec review | `src/check-specs.ts`, `src/startup.ts` |
| Context ownership | [Layout](docs/context-layout.md), [domain language](docs/Language.md) |
| Resource policy | [Philosophy](docs/philosophy.md), [research](docs/research.md), [measurements](docs/measurements.md) |
| Unattended work research | [SleepyToken source review and proposed scope](docs/sleepytoken-research.md) |
| Unattended execution | [Queue, runner and recovery](docs/work.md), [decision](docs/adr/0003-explicit-unattended-work.md) |
| Delivery and operations | [Runbooks](docs/ops/README.md), `galicia status` |
| Workflow migration | [Import guide](docs/migration.md), `galicia migrate` |
| Decisions | [Local-first MVP](docs/adr/0001-local-first-mvp.md) |

Validate with `pnpm run check` and `pnpm test`. Measurement command: `node scripts/measure.ts --help`. Fixed model comparisons remain unrun; do not claim behavioural equivalence or runtime savings from instruction token counts.
