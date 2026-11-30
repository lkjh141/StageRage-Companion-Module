# CI, security checks and releases

| Workflow                 | When                                             | What it does                                                                                                                                                                                                       |
| ------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ci.yml`                 | Every pull request, every push to `main`, weekly | Lockfile rules, manifest checks (`scripts/check-manifest.sh`), Prettier, ESLint, unit tests, `companion-module-check`, the package build (uploaded as an artifact), and `yarn npm audit` (moderate and above fail) |
| `security.yml`           | Every pull request, every push to `main`, weekly | gitleaks over the full history (redacted), zizmor workflow lint, CodeQL for the JavaScript and the workflows, and on pull requests the dependency review (vulnerabilities and copyleft licences)                   |
| `scorecard.yml`          | Push to `main`, weekly                           | OpenSSF Scorecard; results in the Security tab                                                                                                                                                                     |
| `release.yml`            | A tag `vX.Y.Z`                                   | Checks that the tag matches `package.json`, runs every check again, builds the `.tgz`, attests its build provenance, and publishes a GitHub release with the `.tgz` and `SHA256SUMS.txt`                           |
| `.github/dependabot.yml` | Weekly                                           | Update pull requests for the npm packages and the pinned actions, after a 7-day cooldown (security updates are not held back)                                                                                      |

Every action is pinned to a full commit SHA, every job has a timeout, and no workflow keeps the checkout credentials.

## Releasing

1. Set `"version"` in `package.json` (leave `companion/manifest.json` at `0.0.0`; the build fills it in).
2. Merge to `main`, then tag: `git tag v0.1.0 && git push origin v0.1.0`.
3. The release appears under Releases. Users install it in Companion with **Modules > Import module package**.

## Listing in the Companion module store

Bitfocus builds store modules from a repository named `companion-module-<id>`. Before submitting, rename this repository to
`companion-module-stagerage` (GitHub redirects the old address), then switch `ci.yml` to also call Bitfocus's shared
`module-checks` workflow, pinned to a commit SHA.

## Repository settings (owner, in GitHub Settings)

- Branch protection on `main`: require a pull request and these checks: `Lint, test and package`, `Dependency audit`,
  `Secret scan (gitleaks)`, `Workflow lint (zizmor)`, `CodeQL (javascript-typescript)`, `CodeQL (actions)`, `Dependency review`.
- Code security: turn on Dependabot alerts, Dependabot security updates, secret scanning and push protection, and private vulnerability reporting.
- Actions > General: workflow permissions "Read repository contents".
