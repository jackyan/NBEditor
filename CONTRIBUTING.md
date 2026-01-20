# Contributing

This repo tracks an upstream open-source project while maintaining custom changes.

## Branch Strategy

- `main` mirrors `upstream/main` (no direct feature work here).
- `jackyan/dev` is the active development branch.

## Sync Upstream Into This Repo

Run the sync script (recommended):

```bash
scripts/sync-upstream.sh
```

What it does:

1. Fetches `upstream`.
2. Fast-forwards `main` to `upstream/main`.
3. Merges `main` into `jackyan/dev`.
4. Pushes both branches to `origin`.

## Manual Sync (if needed)

```bash
git fetch upstream
git checkout main
git merge upstream/main
git push origin main

git checkout jackyan/dev
git merge main
git push origin jackyan/dev
```

## Minimizing Conflicts

- Prefer adding new modules/files instead of editing upstream hot spots.
- Sync upstream frequently to avoid long-lived divergence.
- Keep large refactors isolated behind feature flags or separate packages.
