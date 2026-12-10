# Release and incident operations

Use `galicia status` before picking up work or reviewing a release. Add `--github` to read CI runs for HEAD, the branch PR and the latest published release through an authenticated `gh`. Use `--json` for scripts. GitHub evidence can be unavailable independently of local state.

## Release Galicia

1. Copy the [release record](release-template.md) to `docs/ops/releases/vVERSION.md`. Record the candidate commit and related spec or PR.
2. Run `pnpm install --frozen-lockfile`, `pnpm run check` and `pnpm test`. Record the commit and results.
3. Build the candidate with `node scripts/release.ts --tag vVERSION --output .scratch/release-vVERSION`. Use the version in `package.json` and a fresh output directory. Review the [Homebrew release process](../homebrew.md).
4. Follow the release workflow and record the CI run and published asset separately. Mark the record `awaiting-smoke` after publication. Verify the installed version and run `galicia status` and `galicia migrate --help` against the published installation.
5. Record the actual smoke result and mark the release verified. On failure, mark it blocked or failed and link an incident record.

Use the same record structure for other deployments. Supply project-specific commands and observed results.

## Handle an incident

Copy the [incident record](incident-template.md) to `docs/ops/incidents/YYYY-MM-DD-topic.md`. Record impact and initial evidence. Mark it investigating, link mitigation and recovery evidence, and file follow-up tickets against the owning spec. Mark it resolved once recovery is observed.

Runbooks and templates describe the process. Dated records capture what happened.

Preview the layout with `galicia status --demo`. It reads no project records or network services. Run `node --test tests/workflow.test.ts` from the Galicia checkout to check migration and status behaviour.
