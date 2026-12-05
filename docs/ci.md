# CI, security checks and releases

| Workflow                 | When                                             | What it does                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`                 | Every pull request, every push to `main`, weekly | Lockfile rules, manifest checks (`scripts/check-manifest.sh`), Prettier, ESLint, unit tests, `companion-module-check`, the package build (uploaded as an artifact), `yarn npm audit` (moderate and above fail), the unit tests again on Node 22 and 24, a report-only run against the oldest and the newest `@companion-module/base`, and the gate `Verified` |
| `security.yml`           | Every pull request, every push to `main`, weekly | gitleaks over the full history (redacted), zizmor and actionlint (with shellcheck) workflow lint, CodeQL for the JavaScript and the workflows, on pull requests the dependency review, and the gate `Security verified`                                                                                                                                       |
| `scorecard.yml`          | Push to `main`, weekly                           | OpenSSF Scorecard; results in the Security tab                                                                                                                                                                                                                                                                                                                |
| `release.yml`            | A tag `vX.Y.Z`                                   | Checks that the tag matches `package.json`, runs every check again, builds the `.tgz`, attests its build provenance, and publishes a GitHub release with the `.tgz` and `SHA256SUMS.txt`, then downloads the published release and checks it: same bytes as the build, the SHA-256, the build provenance                                                      |
| `.github/dependabot.yml` | Weekly                                           | Update pull requests for the npm packages and the pinned actions, after a 7-day cooldown (security updates are not held back)                                                                                                                                                                                                                                 |

Every action is pinned to a full commit SHA, every job has a timeout, and no workflow keeps the checkout credentials. Every job starts with harden-runner in
audit mode, which writes the hosts a job connects to into its summary and blocks nothing. `test/workflowGates.test.js` pins all of this, so a later edit
cannot loosen it quietly.

## The two gates

`Verified` (in `ci.yml`) and `Security verified` (in `security.yml`) each need every blocking job of their workflow and fail if one failed or was cancelled; a job
skipped on purpose (the dependency review runs on pull requests only) counts as passing. They never change their names when a job is added or a matrix
changes, so they are the checks to require. The report-only base-version job is not part of `Verified`.

## Releasing

1. Set `"version"` in `package.json` (leave `companion/manifest.json` at `0.0.0`; the build fills it in).
2. Merge to `main`, then tag: `git tag v0.1.0 && git push origin v0.1.0`.
3. The release appears under Releases. Users install it in Companion with **Modules > Import module package**.

## Listing in the Companion module store

Bitfocus builds store modules from a repository named `companion-module-<id>`. Before submitting, rename this repository to
`companion-module-stagerage` (GitHub redirects the old address), then switch `ci.yml` to also call Bitfocus's shared
`module-checks` workflow, pinned to a commit SHA.

## Repository settings (owner, in GitHub Settings)

- Branch protection on `main`: require a pull request and these checks: `Verified` and `Security verified`. Until they have run once and are listed,
  keep the earlier list in place: `Lint, test and package`, `Dependency audit`, `Secret scan (gitleaks)`, `Workflow lint (zizmor)`,
  `CodeQL (javascript-typescript)`, `CodeQL (actions)`, `Dependency review`. Swap the list only after the two gates appear in a pull request's checks.
- A tag ruleset for `v*` (owner step): restrict creating, updating and deleting tags matching `v*.*.*` to the owner, so a release cannot be forged or moved.
- Code security: turn on Dependabot alerts, Dependabot security updates, secret scanning and push protection, and private vulnerability reporting.
- Actions > General: workflow permissions "Read repository contents".
