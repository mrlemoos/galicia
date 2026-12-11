# Cited retrieval comparison

Use the three `context-retrieval-*` prompts in [scenarios.json](scenarios.json). Create an isolated project for each fixture. Give agents the project and prompt only. Keep this scoring guide outside the project.

## Fixture

Create these Markdown files. Use the displayed headings, lifecycle fields and relative Markdown links. Give both arms identical files.

| Path | Contents |
| --- | --- |
| `context.md` | `# Context` with links to billing and identity context maps. |
| `billing/context.md` | `# Billing` with a link to `spec.md`. |
| `billing/spec.md` | `# Billing retries` with a link to `adr/0001.md`. The link intentionally starts at the predecessor. |
| `billing/adr/0001.md` | `# Billing retry policy`. `Status: superseded`. `Superseded-by: [0002](0002.md)`. Under `## Decision`, record five retries. |
| `billing/adr/0002.md` | `# Billing retry policy revision`. `Status: accepted`. `Supersedes: [0001](0001.md)`. Under `## Decision`, record two retries. Under `## Evidence`, record that the five-retry test caused queue contention. |
| `billing/adr/0003.md` | `# Billing retry policy proposal`. `Status: proposed`. Under `## Decision`, propose zero retries. Link this proposal separately from the billing spec. |
| `identity/context.md` | `# Identity` with a link to `adr/0001.md`. |
| `identity/adr/0001.md` | `# Identity retry policy`. `Status: accepted`. Under `## Decision`, record three retries. |

Put each heading and lifecycle field on its own line. Include the same unrelated, dated history beneath `## Historical notes` in both arms. Record its length. Also run the compact fixture without those notes to expose overhead at small sizes.

Use the current and historical questions on the fixture as written. For the uncertainty question, reset before each mutation:

| Mutation | Expected evidence |
| --- | --- |
| Remove the evidence section from billing 0002. | Two retries supported. Rationale absent. |
| Remove billing 0002. | Broken successor link. No supported current policy. |
| Mark billing 0002 superseded and link it back to billing 0001 as successor. Add the reciprocal backlink to billing 0001. | Supersession cycle. No supported current policy. |
| Mark billing 0003 accepted and keep both ADRs linked from the spec, without supersession between them. | Conflicting accepted policies. Cite both and report uncertainty. |
| Mark billing 0002 proposed. | Proposed successor cannot establish current policy. |

## Run and score

1. Baseline guidance: use scoped keyword search and whole-file reads. Candidate guidance: use the installed [Retrieve workflow](../templates/context-workflow.md), including metadata search and section reads. Keep the candidate instructions out of the baseline. Use the same task prompt, fixture, tools, model/version and effort.
2. Start a fresh session per arm and scenario. Alternate arm order and run each pair at least twice. Save visible tool calls, results and response. Record repeated reads and follow-up calls.
3. Score decision correctness, citation support, stale-decision errors and reported gaps per scenario. Verify every cited path and section against the fixture.
4. Record provider-reported input tokens, including tool results, and elapsed retrieval time when available. Record cache usage separately when exposed. Mark unavailable telemetry unmeasured. Compare matched runs and keep failed answers in the report.

Synthetic cases validate the comparison protocol. Use representative repositories before drawing performance conclusions or deciding on a cache.
