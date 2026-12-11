# Git skills

How we branch, commit, push and release in this repository. `main` is always working code.

## 1. Rules that are never broken

- Never commit secrets (`.env*`, API keys, tokens, passwords). If one is pushed, **revoke it first**, then clean up.
- Never force-push `main`, and never rewrite history that others have pulled.
- Never commit `node_modules/`, `.next/`, `*.tsbuildinfo` or logs (see `.gitignore`).
- Never push code that fails the checks in section 5.

## 2. Branches

One branch per change, cut from an up-to-date `main`, short-lived (days, not weeks).

```bash
git switch main
git pull --ff-only
git switch -c feat/inside-candle
```

Name: `<type>/<short-kebab-description>`

| Type | Use for | Example |
|---|---|---|
| `feat/` | new feature | `feat/news-feed` |
| `fix/` | bug fix | `fix/feed-links` |
| `refactor/` | same behaviour, cleaner code | `refactor/chart-input` |
| `docs/` | documentation only | `docs/git-skills` |
| `chore/` | dependencies, config, tooling | `chore/upgrade-next` |

## 3. Commits (Conventional Commits)

```
<type>(<scope>): <summary>

<body: why the change was needed, and anything surprising>

<footer: BREAKING CHANGE: ... / Closes #12>
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- **Scopes:** `chart`, `drawings`, `indicators`, `model`, `news`, `watch`, `trade`, `ui`, `data`.
- **Summary:** imperative ("add", not "added"), lower case, no full stop, 72 characters at most.
- **Breaking change:** add `!` after the scope and a `BREAKING CHANGE:` footer. This includes changing the shape of saved `localStorage` data without migrating it.

```
feat(chart): drag take profit and stop loss from the entry line
fix(news): link straight to publishers instead of aggregator redirects
refactor(indicators)!: rename the saved settings keys
```

**One commit, one idea.** If the summary needs "and", split it.

## 4. Staging

```bash
git status                # what changed
git diff                  # read it before staging
git add -p                # stage in small, deliberate pieces
git diff --staged         # last look
git commit
```

Use `git add -A` only after `git status` shows nothing unexpected.

## 5. Checks before every push

```bash
npx tsc --noEmit -p .     # types
npm run build             # production build
```

Then try the changed screen in the browser (`npm run dev`). There is no automated test suite or linter yet; add them here when there is.

## 6. Push and pull request

```bash
git fetch origin
git rebase origin/main            # replay your branch on the latest main
git push -u origin HEAD           # first push
git push --force-with-lease       # only after rebasing your own branch
```

Open a pull request into `main`:

- **Title:** the same format as a commit summary.
- **Description:** what changed, why, how it was checked, screenshots for UI changes, known limits.
- **Size:** small enough to review in one sitting (about 400 changed lines or fewer).
- **Merge:** *Squash and merge*, then delete the branch.

## 7. Releases

Semantic Versioning (`MAJOR.MINOR.PATCH`): breaking, feature, fix. Keep `version` in `package.json` in step with the tag.

```bash
git switch main && git pull --ff-only
git tag -a v1.1.0 -m "v1.1.0: inside candle view"
git push origin v1.1.0
```

Urgent fix: branch `fix/...` from `main`, merge by pull request, tag a new patch version.

## 8. Undoing safely

| Situation | Command |
|---|---|
| Unstage a file | `git restore --staged <file>` |
| Discard local edits (cannot be undone) | `git restore <file>` |
| Fix the last commit, not yet pushed | `git commit --amend` |
| Undo the last commit, keep the changes | `git reset --soft HEAD~1` |
| Undo a commit already pushed | `git revert <sha>` |
| Park unfinished work | `git stash push -u -m "wip"`, later `git stash pop` |
| Find a lost commit | `git reflog` |
