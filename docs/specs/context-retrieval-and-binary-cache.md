# Cited context retrieval and binary cache evaluation

Status: active
Domain: Project context and engineering workflows
Owner: Unassigned
Related ADRs: [Local-first resource management](../adr/0001-local-first-mvp.md)
Tickets: None

## Problem

The [context workflow](context-bootstrap-and-decision-capture.md) records decisions and links replacements. Its fresh-session acceptance check remains open. We need to know whether a fresh agent finds the current decision, cites its rationale and recognises gaps without reading unrelated history.

GBrain indexes Markdown and combines search with typed links. Its published evaluations report gains on some recall tasks and mixed results against file search, including losses on changed facts and conflicting sources. Those results motivate a comparison on Galicia projects. [GBrain results](https://github.com/garrytan/gbrain#where-gbrain-wins), [reported losses](https://github.com/garrytan/gbrain#where-gbrain-still-loses)

## Intended behaviour

- Start from the root context map. Use the relevant domain context, spec and ADR links to locate evidence. Use scoped keyword search when navigation does not reach the record.
- Keep context maps short. Search headings and metadata first. Return paths and section names, then read the smallest passage that can support the answer.
- Resolve supersession before returning excerpts. Stop when the citation supports the answer. Expand the read when evidence is missing, ambiguous or conflicting.
- For a current decision, cite the controlling ADR by repository-relative path and section. Include the relevant passage or explain why the recorded evidence is insufficient. Follow explicit supersession links. For historical questions, cite the predecessor and the successor where relevant.
- Report missing rationale, broken links, cycles and conflicting records. Use status and explicit supersession evidence to establish authority. A newer date, file order or source code alone cannot establish that a choice superseded another or explain why it was made.
- Retrieve project-local records on request. Existing Markdown remains directly editable and authoritative.

## Acceptance checks

- [ ] Fresh session identifies and cites the accepted ADR for the relevant domain, even when another domain uses similar terminology.
- [ ] With a supersession chain, a current question cites the effective accepted decision. A historical question identifies the earlier decision and cites the documented reason for the change.
- [ ] Proposed ADRs, broken links, cycles, contradictory active records and missing rationale produce explicit uncertainty wherever they prevent a supported answer.
- [ ] Baseline and candidate runs report correct decision, supporting citation, stale-decision errors and explicit gaps. Record input tokens where exposed, retrieval latency and files or passages opened. Record cold and warm runs separately for any cache candidate.
- [ ] Compare section reads with whole-file reads on matched tasks. Count total model input, including tool results and follow-up reads. Report savings only when measured and citation accuracy holds.
- [ ] If a cache is trialled, direct Markdown edits, renames, deletions and changes to supersession links are reflected on the next lookup. A missing, corrupt, stale or incompatible cache falls back to Markdown with equivalent citations and outcomes.

## Decisions and contracts

First compare scoped `rg` and file reads against link-guided retrieval over the same files. Hold prompts, fixtures, model, tools and effort constant. Annotate expected ADRs, passages and gap conditions in advance. Measure correctness before interpreting resource usage.

Use terse prose by default in file writes, including context maps, specs, ADRs and tickets. Keep code readable. Preserve contracts, conditions, commands, evidence and uncertainty.

### Binary storage recommendation

Keep canonical context in Markdown. Binary encoding can reduce bytes on disk or lookup time. Decoded text sent to the model costs the same tokens as identical text read from Markdown. Selective passage delivery can reduce model input independently of storage format.

Consider an optional, rebuildable SQLite index only if measured lookup cost warrants it. Store relative paths, section headings, searchable text, content fingerprints, lifecycle status and spec/ADR/supersession edges. Resolve cited passages against current Markdown. Keep the database in ignored project-local storage. Validate schema version and source freshness, including uncommitted edits and deletions. Publish complete index updates atomically. Fall back to Markdown when freshness or integrity cannot be established.

A compressed Markdown bundle suits archival or distribution when transfer size dominates. Per-file gzip does not provide ranked search or link traversal. A custom binary format adds schema and compatibility work, so it needs a measured advantage over simpler candidates.

Compare any prototype against both direct Markdown and a rebuildable text index. Include total disk footprint, index build and refresh time, peak memory, cold/warm lookup latency, and model input for identical emitted passages. Adopt a binary index only if it meets agreed thresholds on representative repositories, including rebuild costs, with no regression in correctness or provenance.

## Test seam

Extend the existing [fresh-session behaviour scenarios](../../eval/scenarios.json) to compare the two retrieval workflows. The related spec already uses this seam for bootstrap and reversal. Leo approved the paired retrieval comparison with this spec. See the [fixture and scoring protocol](../../eval/context-retrieval.md). Use the [evaluation protocol](../../eval/README.md) to record prompts, visible tool evidence and telemetry. If an executable cache is approved, exercise freshness, corruption recovery and citation parity through its normal lookup entry point.

## Validation

```sh
node .galicia/check.ts
git diff --check
```

Local checks cover metadata, paths, whitespace and installed guidance. Behavioural acceptance requires observed runs. Run `pnpm run check` and `pnpm test` if implementation changes executable code.

Installer tests verify retrieval guidance reaches installed targets and edited workflows stay protected. Local suite passed 50 tests with optional native parity skipped. Type and instruction measurement checks passed. Paired agent runs remain unrun.

## Exclusions

- Canonical binary records, mandatory index, embeddings, hosted storage and transcript ingestion.
- Background indexing during setup or startup.
- Storage implementation and dependency changes.

## Unresolved decisions

- Select representative repositories, model targets and measurement thresholds before using results to decide cache adoption.
- Cache adoption and the SQLite runtime or packaging choice depend on results. If adoption is justified, record the trade-off in an ADR after scoped research or review with authorisation.
- If the cache proceeds, break it out as a separate slice after the retrieval evaluation.
