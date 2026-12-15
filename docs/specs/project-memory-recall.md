# Project memory recall

Status: active
Domain: Project context and engineering workflows
Owner: Unassigned
Related ADRs: [Local-first resource management](../adr/0001-local-first-mvp.md)
Tickets: None

## Problem

Galicia records decisions, rationale and replacements in Markdown. Fresh agents must navigate links, inspect lifecycle fields and select supporting passages themselves. Those reads can consume input tokens, and a missed replacement can produce a stale answer. The [retrieval evaluation](context-retrieval-and-binary-cache.md) defines the baseline. Its paired agent runs remain open.

## Intended behaviour

- Recall decisions from one project through a TypeScript CLI callable by any agent with shell access.
- Install a short instruction beside the existing Retrieve guidance. When a task depends on a prior project decision, its rationale or its replacement, the agent calls recall with the domain and question before answering or changing code. The user asks in natural language. The agent skips recall when the task needs no decision history.
- If shell access or the CLI is unavailable, the agent follows the existing Markdown Retrieve workflow. If recall returns incomplete evidence, it opens the cited sections needed to resolve the gap.
- Search headings and text within the selected project. Use context maps to choose the CLI domain. Follow explicit ADR links to resolve replacements before returning evidence.
- Return repository-relative paths, section headings and supporting excerpts within an output budget. Include the documented rationale when requested and available.
- For current questions, return the applicable accepted decision. For historical questions, return the decision supported for the requested period. If dates or links cannot establish that period, report the gap.
- Report competing accepted decisions, invalid replacement chains, absent rationale and no match. When the evidence exceeds the budget, report that limit and identify the sections needed to resolve it.

## Acceptance checks

- [ ] In a fresh session, a natural-language decision question triggers a visible CLI call without naming the tool. A task unrelated to decision history triggers no recall call. With the CLI unavailable, the agent retrieves and cites the decision through Markdown.

- [ ] A fresh session recalls the correct decision when another domain uses similar terminology and a relevant spec still links to a superseded ADR.
- [ ] Current and historical recall cite the corresponding ADR and distinguish the original rationale from the reason for reversal.
- [ ] Proposed ADRs, missing successors, invalid backlinks, cycles and conflicting accepted records cannot produce an unsupported current decision. Missing rationale leaves any independently supported decision intact.
- [ ] Direct edits, renames and deletions take effect on the next lookup. Linked paths outside the project are excluded.
- [ ] Responses stay within the configured budget, including citations and status. If the budget cannot carry decisive evidence, the response exposes the gap.
- [ ] Matched trials report citation accuracy, stale answers, input tokens and retrieval latency. Count initial indexing and refresh separately when applicable. Require correctness and citation parity before interpreting savings.

## Decisions and contracts

Markdown remains authoritative. Keep the existing capture and reversal workflow. Recall is read-only and project-local. The first candidate searches files directly and makes no model calls. Compare its bounded excerpts with the current agent-led section reads to isolate the effect of automating retrieval.

A rebuildable SQLite full-text index is a separate candidate if measured lookup cost warrants it. Its freshness, fallbacks and citation contracts are defined in the [retrieval and cache spec](context-retrieval-and-binary-cache.md#binary-storage-recommendation).

## Test seam

Extend the agreed [fresh-session retrieval comparison](../../eval/context-retrieval.md). Use its existing current, historical and uncertainty fixtures. Add edits between lookups and an insufficient-budget case through the normal CLI entry point. Run the existing baseline comparison before attributing gains to the CLI. Count the installed trigger instruction and any fallback reads in total input tokens.

For the comparison with GBrain, pin its version and retrieval mode. Use the same Markdown corpus, prompts and answering model. Document any translation needed for lifecycle links. Compare scoped search and whole-file reads, Galicia's existing section-read guidance, the CLI candidate and GBrain. Record tool-result tokens, total model input, cold and warm lookup latency, and setup and refresh costs.

## Validation

```sh
node .galicia/check.ts
git diff --check
pnpm run check
pnpm test
```

Local type and test checks passed. In one synthetic read-only Codex session, a natural-language question triggered recall. The installed binary predated recall, so the agent read the Markdown and successfully invoked the checkout CLI. The unrelated-task trial and matched efficiency comparison remain open.

## Exclusions

- Cross-project and personal memory, transcript ingestion, remote storage and automatic writes.
- MCP, embeddings, background indexing and standalone answer synthesis in the first candidate.

## CLI contract

Run `galicia recall --domain billing "Why did we change the retry policy?"` from the project root. Node >=22.18 required. Omit `--domain` to search all project ADR directories. Use `--project PATH` from elsewhere and `--as-of YYYY-MM-DD` for dated decisions. Output is JSON. The default limit is 4,096 UTF-8 bytes including the trailing newline. Override with `--max-bytes N`, minimum 128. Use the existing Markdown workflow when excerpts run over budget or scope is unclear.

## Unresolved decisions

- Choose representative repositories, model versions and the minimum efficiency gain worth shipping.
- Decide whether any measured search bottleneck warrants an index after the direct-file comparison.
