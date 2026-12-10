# Migrate another workflow

Run from the target checkout, or pass `--project PATH`. Use Node 22.18 or newer. From a Galicia source checkout, replace `galicia` with `node src/cli.ts`.

```sh
galicia migrate --project /path/to/project
galicia migrate --project /path/to/project --apply PREVIEW_TOKEN
galicia status --project /path/to/project
```

Preview shows proposed file contents and paths needing review. `--json` returns the same plan as structured data. Apply requires the preview token. Changes to inspected evidence or destinations invalidate it. Existing differing destinations block apply. Source files stay in place. If interrupted, rerun preview and apply the remaining files. Review output before committing, especially links into ignored local trackers.

| Source | Galicia destination |
| --- | --- |
| [Superpowers design](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md) and [implementation plan](https://github.com/obra/superpowers/blob/main/skills/writing-plans/SKILL.md) | Draft spec and blocked tickets under `docs/specs/`. Match an explicit repository-relative `Spec:` pointer, or the exact filename stem after removing `-design` and `-plan`. |
| [Matt Pocock skills](https://github.com/mattpocock/skills) glossary, legacy context and domain map | Provenance links in `docs/Language.md` where no glossary exists. Existing glossaries and ADRs retain ownership. |
| Matt Pocock local tracker with `.scratch/<feature>/spec.md` or `prd.md` and `issues/*.md` | Draft spec and linked blocked tickets. Multiple possible parents and orphans require review. |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) active change proposal, design, spec deltas and tasks | Draft spec with source links and one blocked ticket per task checkbox. Archived changes stay in OpenSpec. |
| GitHub or GitLab trackers, Spec Kit and unknown layouts | Review pointers where detected. Export requirements and task evidence before bringing external records into Galicia. |

## Finish context review

Follow [context ownership](context-layout.md). For each generated record, read its sources and distribute the actual content.

- Put purpose, interfaces and commands in the owning context map. Keep root navigation short.
- Move definitions into the appropriate glossary only after checking existing terminology and domain boundaries.
- Record settled rationale in an ADR only when source evidence identifies the decision and its acceptance. Preserve existing ADRs and history.
- Copy agreed requirements and exact acceptance checks to the spec. Verify task dependencies and source evidence before making tickets ready. Ignore old checkboxes as proof of delivery.
- Keep relative links valid in a fresh checkout. For ignored sources, capture approved evidence in tracked records before sharing.

Imports are deterministic. Semantic ownership, remote tracker records and historical acceptance require review.
