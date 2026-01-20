#!/usr/bin/env bash
set -euo pipefail

DEV_BRANCH="${1:-jackyan/dev}"

if ! git remote | grep -q "^upstream$"; then
  echo "Missing 'upstream' remote. Add it first." >&2
  exit 1
fi

if ! git remote | grep -q "^origin$"; then
  echo "Missing 'origin' remote. Add it first." >&2
  exit 1
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Working tree not clean. Commit or stash before syncing." >&2
  exit 1
fi

git fetch upstream

git checkout main
git merge --ff-only upstream/main
git push origin main

git checkout "$DEV_BRANCH"
git merge main
git push origin "$DEV_BRANCH"

echo "Sync complete: upstream/main -> main -> ${DEV_BRANCH}"
