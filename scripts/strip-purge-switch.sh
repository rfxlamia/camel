#!/usr/bin/env bash
# Removes the Trash purge switch (#559) from a copied env file, in every form
# dotenv accepts, so that a new worktree never inherits it.
set -euo pipefail
file="$1"
kept="$(mktemp)"
trap 'rm -f "$kept"' EXIT
status=0
grep -vE '^[[:space:]]*(export[[:space:]]+)?TRASH_PURGE(_ACCEPT_MISSING_FILES)?[[:space:]]*[=:]' \
	"$file" >"$kept" || status=$?
# grep answers 1 when no line is left, which is fine.
[ "$status" -le 1 ] || exit "$status"
cat "$kept" >"$file"
