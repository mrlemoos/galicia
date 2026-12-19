# Homebrew distribution

Homebrew manages the shared `galicia` command and Node. Project setup still previews changes, preserves edits and writes only to the selected project. Node runtime packages not required. Native compilation not involved.

## Install and upgrade

After the first release publishes the formula:

```sh
brew tap mrlemoos/galicia https://github.com/mrlemoos/galicia
brew install mrlemoos/galicia/galicia
cd /path/to/project
galicia init
galicia --version
```

Explicit URL required because this repository is named `galicia`, not `homebrew-galicia`. Formula lives in `Formula/galicia.rb`, generated during release. Homebrew may request formula trust. Recent Homebrew supports explicit trust with `brew trust --formula mrlemoos/galicia/galicia`.

```sh
brew update && brew upgrade mrlemoos/galicia/galicia
```

Upgrade changes CLI only. Rerun `galicia init` per project to preview installed-file updates. Existing customisations retain conflict protection.

## Version reminder

`init` and `check` start a public request to `https://api.github.com/repos/mrlemoos/galicia/releases/latest`. CLI waits at most 1.5 seconds total for headers/body, alongside normal setup. Network, HTTP and malformed-response failures stay silent; command result preserved. Help, no-command usage and `--version` make no request.

Stable `X.Y.Z` release required. Optional `v` prefix normalised. Drafts/prereleases ignored. Any different version prints installed version, available version and Homebrew upgrade command on stderr. This includes local builds ahead of the public release, as requested. For source/bootstrap users, the displayed upgrade command applies to Homebrew installations.

No cache or background process. Request sends Galicia version in User-Agent, no credentials, project paths or project contents. Disable with `GALICIA_NO_UPDATE_CHECK=1 galicia init`.

## Prepare locally

Requires Node >=22.18 and tar. No dependency install required for packaging. From repository root:

```sh
node scripts/release.ts --help
node scripts/release.ts --tag v0.1.0 --output .scratch/release
```

Tag must equal `v` plus `package.json` version. Output directory must be empty. For another preview, choose another directory under `.scratch/`.

Outputs:

- `galicia-VERSION.tar.gz`, explicit runtime source/assets, package version and licence notices. Excludes workspace context, installed agent files, dependencies, website and experiments.
- `galicia.rb`, formula with release URL, archive SHA-256, Node dependency, quoted launcher and installation tests.
- `SHA256SUMS`, archive checksum.

Generated outputs stay ignored under `.scratch/`. Release workflow copies the published formula into `Formula/`. No hand-maintained checksum or separate tap repository.

## Publish

Requires Git checkout of `mrlemoos/galicia`, GitHub Actions enabled and workflow token allowed to push `Formula/galicia.rb` to `main`. Protected branches need an appropriate bot permission or a reviewed manual formula commit. Package version must still match the tag on `main` when publishing.

1. Update root `package.json` to a new stable semver version, e.g. `0.1.1`. Set the same `version` in `plugins/galicia/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`; `tests/plugin.test.ts` fails on mismatch.
2. Run `pnpm install --frozen-lockfile`, `pnpm run check`, `pnpm test`.
3. Commit and push to `main`. Workflow derives tag `v0.1.1` from `package.json`. No manual tag or dispatch required.
4. Published versions skip. New versions must exceed previous stable releases. Invalid versions and unfinished drafts fail before packaging. GitHub API failures fail the job.
5. Workflow packages the pushed commit and tests the archive with Homebrew on macOS/Linux. After both pass, it creates the tag and draft release, commits the formula to `main`, then publishes the release as latest.

Manual retry: `gh workflow run release.yml --ref main`. Requires authenticated GitHub CLI with Actions write access. The version still comes from `package.json`. Existing tags must resolve to the packaged commit. Concurrent releases queue without cancelling running validation.

Release planning: `node scripts/release-plan.ts RELEASES_JSON`, requires Node >=22.18, repository-root working directory and paginated GitHub release JSON from `gh api --paginate --slurp repos/mrlemoos/galicia/releases`. Prints tag and publication decision for workflow outputs. Tests: `node --test tests/release-plan.test.ts`.

Treat tags/assets as immutable. If publication stops after draft creation, inspect draft assets and formula commit before recovery. Preserve the original archive/checksum pair; do not replace an existing release archive with a rebuilt file. A formula push may fail under branch protection; draft remains unpublished.

## Validation boundaries

`pnpm test` checks relocated archive setup, all agent assets/hooks, repeat installation, customised-file conflict rejection, source version, checksum agreement, invalid tags, occupied output, upgrade reminders and offline/timeout behaviour. Tests mock release responses; no live release required.

Workflow adds actual `brew install` and `brew test` on macOS/Linux before publication. Local TypeScript tests alone do not prove Homebrew installation, GitHub workflow execution, public release availability or agent startup delivery. [Homebrew tap conventions](https://docs.brew.sh/How-to-Create-and-Maintain-a-Tap), [formula cookbook](https://docs.brew.sh/Formula-Cookbook), [GitHub release API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release).

## Resolving install conflicts

`galicia init` previews paths before writing. Existing files without a manifest hash update to Galicia's copy. Existing context files stay unchanged; guidance outside Galicia markers and unrelated hook fields stay intact.

Edited files recorded by Galicia prompt per file. Choose `keep` to preserve your bytes or `take` to replace them with Galicia's copy. Default is `keep`. A kept file prompts again only if you edit it or Galicia's copy changes. Cancel before applying to write nothing.

For unattended setup, choose explicitly:

```sh
galicia init --agents codex --on-conflict=keep --yes
galicia init --agents codex --on-conflict=take --yes
```

`--yes` accepts the final write confirmation; it does not choose `take`. Non-interactive conflicts require `--on-conflict`. `--dry-run` shows before and after, writes nothing and exits successfully even with conflicts.
