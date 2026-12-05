# Instructions for LLM agents

This repository is the Bitfocus Companion module for StageRage Bridges: it reads a Bridge's state and sends it the few control calls its key allows. It
runs inside Companion on the operator's computer, on the show network. Read `README.md` and `SECURITY.md` first. This file is short on purpose: it holds
the rules that apply to every change. The owner's longer rules live in the StageRage repository's `AGENTS.md`; where the two differ, this file wins here.

## Hard rules

1. **Work only on the branch you were given.** Never commit or push to `main`. A tag `vX.Y.Z` publishes a release; never push one.
2. **Never write a secret value anywhere**: not in code, tests, logs, commit messages, pull request text or comments. A Bridge key (`srk_...`) never
   appears in an error message, a log line or a test fixture; tests build a throwaway key at run time. Name a secret by its variable name only.
3. **Do not weaken a control.** Do not remove or relax: the `Verified` and `Security verified` checks and the jobs they need, the pinned action SHAs (every
   `uses:` is a full 40-character SHA with a version comment), gitleaks, CodeQL, zizmor, actionlint and shellcheck, dependency review, the release read-back
   (`verify-published`), the lockfile rules or `scripts/check-manifest.sh`. A required check name must not change.
4. **The module talks only to a Bridge on the local network.** `src/bridgeApi.js` refuses a public address and a name that is not a local one, resolves
   the name itself and checks the address it resolved, follows no redirect, and allows plain `http` only on loopback. Do not loosen any of that; a change
   needs a test in `test/bridgeApi.test.js` that proves the new behaviour and one that proves the old refusal still holds.
5. **The module can never start a network video sender or raise a flash limit.** Actions that run a show only work when the Bridge owner allowed them for
   the key; the Bridge enforces it. Do not add an action that bypasses that.
6. **Do not skip or disable a test to get green.** A failing test means the change is wrong or the test is out of date.
7. **Every workflow job has `timeout-minutes`, the narrowest `permissions`, and harden-runner (audit only) as its first step.** Checkout uses
   `persist-credentials: false` unless a later step needs the token, and a comment says why. `test/workflowGates.test.js` pins all of it.
8. **No scanner, fuzzer or load test runs against any host that is not this runner's loopback address.** The tests use a mock Bridge on loopback
   (`test/helpers/mockBridge.js`); they never touch a real Bridge or the internet.
9. **Name no AI model anywhere in repository content.**

## Merge process (owner decision, 2026-12-04)

Applies to every pull request. `main` allows no admin bypass.

1. **Local checks first**, on the branch, with the real output: `actionlint` and `shellcheck` (the versions `security.yml` pins), `zizmor`, a YAML parse of
   every workflow, and the repository's own checks (`yarn install --immutable && yarn format:check && yarn lint && yarn test && yarn check`). If one
   fails, no pull request is opened.
2. **Open the pull request** with every section filled in. Then cancel the runs that your own push started, and only those, and only while they are
   `queued` or `in_progress`. Report the link, the head SHA, the local results and the cancelled run IDs.
3. **Wait.** The owner says "run the required jobs"; only the required checks of that pull request are re-run.
4. **The owner approves and merges** with a merge commit and the tested head SHA. If the head changed, stop and report.
5. **After the merge** nothing is released: a release needs a tag, and only the owner pushes one. A release run is never cancelled by an agent.
6. **Never:** an admin bypass, a branch-protection change, a direct push to `main`, a force push, a disabled test, or a run on `main` cancelled by an agent.

## Commands

```sh
corepack enable
yarn install --immutable       # the locked dependencies
yarn format:check              # Prettier
yarn lint                      # ESLint
yarn test                      # every suite (about 30 tests, a few seconds)
yarn check                     # Bitfocus's module check
yarn package                   # builds the .tgz
```
