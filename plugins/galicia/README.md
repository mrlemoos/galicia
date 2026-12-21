# Galicia for Claude Code

Twelve concise engineering skills. Scope ideas, resolve decisions, write specs, split work, find root causes, write tests, explore the app as user personas and land them as small commits. Everything stays in your repository as local Markdown.

## Install

```text
/plugin install galicia --marketplace mrlemoos/galicia
```

Skills load with the `galicia:` prefix, for example `/galicia:spec`.

| Skill | Job |
|---|---|
| `terse` | Compress chat until told to stop. |
| `memo` | Write a pre-build memo through six focused questions. |
| `rubberduck` | Resolve design decisions through a focused interview. |
| `spec` | Write a local change specification. |
| `breakdown` | Split agreed work into independently verifiable tickets. |
| `find-rc` | Reproduce a symptom, minimise it, test hypotheses, fix the root cause. |
| `unit-test` | Test one file in isolation, Arrange-Act-Assert. |
| `behavioural-test` | Test one user-facing scope, mocking only the lowest layer. |
| `e2e-test` | Test a critical user journey through the running app. |
| `layout-shift` | Find and fix layout shifts across pages and flows. |
| `exploratory-test` | Explore the running app as personas; report issues with screenshots. No scripted tests. |
| `commit` | Split agreed work into small commits, each proven by a test. |

Some skills read `context.md`, `docs/adr/` and `docs/specs/` when present. The Galicia CLI can create these files and an optional spec-review startup hook; see the [project repository](https://github.com/mrlemoos/galicia) for its install guide.

## Licence

MIT. See [LICENSE](LICENSE).
