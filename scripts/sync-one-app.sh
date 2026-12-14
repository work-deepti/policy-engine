#!/usr/bin/env bash
# Compare or copy the engine's files between this repo and a One App checkout.
# The paths are the same in both repos, so a sync is a copy.
#
#   scripts/sync-one-app.sh <one-app-dir>                      # what differs, this repo -> One App
#   scripts/sync-one-app.sh <one-app-dir> --from-one-app        # what differs, One App -> this repo
#   scripts/sync-one-app.sh <one-app-dir> --to-one-app --apply  # copy this repo's files into One App
#
# Without --apply nothing is written. Copies never delete: remove a deleted
# file on the other side by hand. Commit in both repos, and say which commit
# of this repo One App now carries.
set -euo pipefail
ONE="${1:?give the path to a One App checkout}"
DIR="${2:---to-one-app}"
APPLY="${3:-}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
PATHS=(packages/policy apps/policy config/policy packages/contract/src/policy.ts docs/policy)

for p in "${PATHS[@]}"; do
  if [ "$DIR" = "--to-one-app" ]; then src="$HERE/$p"; dst="$ONE/$p"; else src="$ONE/$p"; dst="$HERE/$p"; fi
  if [ -d "$src" ]; then
    if [ "$APPLY" = "--apply" ]; then mkdir -p "$dst"; rsync -a --exclude node_modules "$src/" "$dst/"; echo "copied $p/"
    else diff -rq -x node_modules "$src" "$dst" || true; fi
  else
    if [ "$APPLY" = "--apply" ]; then cp "$src" "$dst"; echo "copied $p"
    else diff -q "$src" "$dst" || true; fi
  fi
done
