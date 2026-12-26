#!/usr/bin/env bash
# Parallel-safe worktree helper. Each worktree under .worktree/<slug> gets its
# own port slot (server 3001+10N, client 5173+10N), its own server/.env, and
# its own node_modules. The main checkout keeps slot 0 (3001 / 5173).
#
#   scripts/worktree.sh new  <slug> [branch] [--own-db]
#   scripts/worktree.sh dev  <slug>     # start server + client in background
#   scripts/worktree.sh stop <slug>
#   scripts/worktree.sh list
#   scripts/worktree.sh rm   <slug> [--drop-db]
set -euo pipefail

common_dir="$(cd "$(git rev-parse --git-common-dir)" && pwd)"
main_root="$(cd "$common_dir/.." && pwd)"
wt_base="$main_root/.worktree"
db_container="camel-kanban-db"

die() { echo "error: $*" >&2; exit 1; }

valid_slug() {
	[[ "$1" =~ ^[a-z0-9][a-z0-9-]*$ ]] || die "slug must match [a-z0-9-]+ (got '$1')"
	# camel_kanban_<slug> must stay under Postgres' 63-char identifier limit.
	[ "${#1}" -le 40 ] || die "slug must be at most 40 characters"
}

port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

# Set KEY=VALUE in an env file, replacing an existing line or appending.
set_env() {
	local key="$1" value="$2" file="$3" tmp
	tmp="$(mktemp)"
	K="$key" V="$value" awk '
		BEGIN { k = ENVIRON["K"]; v = ENVIRON["V"]; done = 0 }
		index($0, k "=") == 1 { print k "=" v; done = 1; next }
		{ print }
		END { if (!done) print k "=" v }
	' "$file" >"$tmp"
	mv "$tmp" "$file"
}

get_env() { grep -E "^$1=" "$2" 2>/dev/null | tail -n1 | cut -d= -f2- || true; }

claimed_slots() {
	local f
	for f in "$wt_base"/*/.wt.env; do
		[ -f "$f" ] && get_env WT_SLOT "$f"
	done
}

pick_slot() {
	local n taken
	taken=" $(claimed_slots | tr '\n' ' ') "
	for n in $(seq 1 50); do
		[[ "$taken" == *" $n "* ]] && continue
		port_busy $((3001 + 10 * n)) && continue
		port_busy $((5173 + 10 * n)) && continue
		echo "$n"
		return
	done
	die "no free port slot found (1..50)"
}

# Serialises slot allocation between concurrent `new` runs. The slot counts
# as claimed once .wt.env exists, so the lock is held until that file is
# written (before the slow npm install).
slot_lock="$common_dir/camel-wt-slot.lock"
acquire_slot_lock() {
	local tries=0 holder
	until mkdir "$slot_lock" 2>/dev/null; do
		holder="$(cat "$slot_lock/pid" 2>/dev/null || true)"
		if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then
			# Atomic takeover: only one waiter wins the rename.
			mv "$slot_lock" "$slot_lock.stale.$$" 2>/dev/null && rm -rf "$slot_lock.stale.$$"
			continue
		fi
		tries=$((tries + 1))
		[ "$tries" -gt 240 ] && die "timed out waiting for slot lock $slot_lock"
		sleep 0.5
	done
	echo "$$" >"$slot_lock/pid"
}
release_slot_lock() { rm -rf "$slot_lock"; }

db_exists() {
	docker exec "$db_container" psql -U camel -lqt | cut -d'|' -f1 | tr -d ' ' | grep -qxF "$1"
}

load_wt() {
	valid_slug "$1"
	dir="$wt_base/$1"
	[ -f "$dir/.wt.env" ] || die "$dir is not managed by this script (missing .wt.env). Create it with: make wt-new SLUG=$1"
	api_port="$(get_env API_PORT "$dir/.wt.env")"
	client_port="$(get_env CLIENT_PORT "$dir/.wt.env")"
	own_db="$(get_env WT_OWN_DB "$dir/.wt.env")"
	db_name="$(get_env WT_DB_NAME "$dir/.wt.env")"
}

cmd_new() {
	local slug="${1:-}" branch="" own_db=0 arg
	[ -n "$slug" ] || die "usage: new <slug> [branch] [--own-db]"
	valid_slug "$slug"
	shift
	for arg in "$@"; do
		case "$arg" in
			--own-db) own_db=1 ;;
			*) branch="$arg" ;;
		esac
	done
	branch="${branch:-wt/$slug}"
	local dir="$wt_base/$slug"
	[ -e "$dir" ] && die "$dir already exists"
	[ -f "$main_root/server/.env" ] || die "main checkout has no server/.env to copy"

	local db_name=""
	if [ "$own_db" = 1 ]; then
		db_name="camel_kanban_$(echo "$slug" | tr '-' '_')"
		db_exists "$db_name" && die "database $db_name already exists (left by an earlier worktree?). Drop it first: docker exec $db_container dropdb -U camel $db_name"
	fi

	git -C "$main_root" fetch -q origin main

	local slot api_port client_port
	acquire_slot_lock
	trap release_slot_lock EXIT
	slot="$(pick_slot)"
	api_port=$((3001 + 10 * slot))
	client_port=$((5173 + 10 * slot))
	if git -C "$main_root" show-ref --verify --quiet "refs/heads/$branch"; then
		git -C "$main_root" worktree add "$dir" "$branch"
	else
		git -C "$main_root" worktree add -b "$branch" "$dir" origin/main
	fi
	cat >"$dir/.wt.env" <<EOF
WT_SLOT=$slot
API_PORT=$api_port
CLIENT_PORT=$client_port
WT_OWN_DB=$own_db
WT_DB_NAME=$db_name
EOF
	release_slot_lock
	# From here on a failure leaves a managed, removable worktree.
	trap '[ $? -eq 0 ] || echo "wt-new failed; clean up with: make wt-rm SLUG='"$slug"'" >&2' EXIT

	local env_file="$dir/server/.env" client_url="http://localhost:$client_port"
	cp "$main_root/server/.env" "$env_file"
	bash "$(dirname "${BASH_SOURCE[0]}")/strip-purge-switch.sh" "$env_file"
	set_env PORT "$api_port" "$env_file"
	set_env CLIENT_URL "$client_url" "$env_file"
	# Mirrors the dev defaults (APP_BASE_URL = API origin, CLIENT_URL = Vite).
	set_env APP_BASE_URL "http://localhost:$api_port" "$env_file"
	set_env CORS_ORIGIN "$client_url" "$env_file"

	if [ "$own_db" = 1 ]; then
		local url base query=""
		url="$(get_env DATABASE_URL "$env_file")"
		[ -n "$url" ] || die "DATABASE_URL missing in server/.env"
		[[ "$url" =~ ^postgres(ql)?://[^/]+/[^/?\"\']+(\?[^\"\']*)?$ ]] ||
			die "DATABASE_URL is not of the form postgres://host/db[?query]; set it by hand in $env_file"
		base="${url%%\?*}"
		base="${base%/*}"
		[[ "$url" == *\?* ]] && query="?${url#*\?}"
		set_env DATABASE_URL "$base/$db_name$query" "$env_file"
	fi

	# Ignore helper files via the shared info/exclude too, so worktrees on
	# branches without the .gitignore entries can still be removed cleanly.
	local exclude pat
	exclude="$(cd "$(git rev-parse --git-common-dir)" && pwd)/info/exclude"
	mkdir -p "$(dirname "$exclude")"
	for pat in /.wt.env /.wt/; do
		grep -qxF "$pat" "$exclude" 2>/dev/null || echo "$pat" >>"$exclude"
	done

	(cd "$dir" && npm install --prefer-offline --no-audit --no-fund)

	if [ "$own_db" = 1 ]; then
		docker exec "$db_container" createdb -U camel "$db_name"
		(cd "$dir" && npm run db:migrate && npm run db:seed)
	fi

	echo ""
	echo "Worktree ready: $dir  (branch $branch)"
	echo "  API    http://localhost:$api_port"
	echo "  Client $client_url"
	[ "$own_db" = 1 ] && echo "  DB     $db_name (own; use a separate browser profile — cookies are shared across localhost ports)"
	echo "Start it with: make wt-dev SLUG=$slug"
}

wait_port() {
	local port="$1" tries=0
	until port_busy "$port"; do
		tries=$((tries + 1))
		[ "$tries" -gt 120 ] && return 1
		sleep 0.5
	done
}

cmd_dev() {
	load_wt "${1:-}"
	port_busy "$api_port" && die "port $api_port already in use (already running? try: make wt-stop SLUG=$1)"
	port_busy "$client_port" && die "port $client_port already in use"
	mkdir -p "$dir/.wt"
	set -m
	# dotenv never overrides inherited vars, so drop any that the worktree's
	# server/.env must control (e.g. an exported DATABASE_URL).
	(cd "$dir" && env -u PORT -u DATABASE_URL -u CLIENT_URL -u APP_BASE_URL -u CORS_ORIGIN nohup npm run dev --workspace=server) </dev/null >"$dir/.wt/server.log" 2>&1 &
	echo $! >"$dir/.wt/server.pid"
	wait_port "$api_port" || { kill_group "$dir/.wt/server.pid"; die "server did not start; see $dir/.wt/server.log"; }
	(cd "$dir" && CLIENT_PORT="$client_port" API_PORT="$api_port" nohup npm run dev --workspace=client) </dev/null >"$dir/.wt/client.log" 2>&1 &
	echo $! >"$dir/.wt/client.pid"
	wait_port "$client_port" || {
		kill_group "$dir/.wt/client.pid"
		kill_group "$dir/.wt/server.pid"
		die "client did not start; see $dir/.wt/client.log"
	}
	set +m
	echo "Running: http://localhost:$client_port  (API $api_port, logs in $dir/.wt/)"
	# Google sign-in only works on slot 0: its redirect URI is bound to :3001.
	if [ "$own_db" = 1 ]; then
		echo "Login:   demo / password (seeded, verified; use a private window)"
	else
		echo "Login:   your username + password (set once in Settings > Password); Google sign-in works only on :3001"
	fi
}

# True when the process' working directory is inside this worktree, so a
# stale pid file or a foreign listener on our port is never killed.
owned_by_wt() {
	local cwd
	cwd="$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n1)"
	[[ "$cwd" == "$dir" || "$cwd" == "$dir"/* ]]
}

kill_group() {
	local pid_file="$1" pid
	[ -f "$pid_file" ] || return 0
	pid="$(cat "$pid_file")"
	if [[ "$pid" =~ ^[0-9]+$ ]] && owned_by_wt "$pid" &&
		[ "$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')" = "$pid" ]; then
		kill -TERM -- "-$pid" 2>/dev/null || true
	fi
	rm -f "$pid_file"
}

cmd_stop() {
	load_wt "${1:-}"
	kill_group "$dir/.wt/client.pid"
	kill_group "$dir/.wt/server.pid"
	# Fallback: listeners on this worktree's ports that run from this worktree.
	local p lp
	for p in "$client_port" "$api_port"; do
		for lp in $(lsof -nP -tiTCP:"$p" -sTCP:LISTEN 2>/dev/null || true); do
			owned_by_wt "$lp" && kill -TERM "$lp" 2>/dev/null || true
		done
	done
	echo "Stopped $1"
}

cmd_list() {
	printf "%-32s %-5s %-7s %-7s %-8s %s\n" SLUG SLOT API CLIENT STATUS DB
	local f d slug api client status db
	for f in "$wt_base"/*/.wt.env; do
		[ -f "$f" ] || continue
		d="$(dirname "$f")"
		slug="$(basename "$d")"
		api="$(get_env API_PORT "$f")"
		client="$(get_env CLIENT_PORT "$f")"
		status=stopped
		port_busy "$client" && status=running
		db="$(get_env WT_DB_NAME "$f")"
		printf "%-32s %-5s %-7s %-7s %-8s %s\n" "$slug" "$(get_env WT_SLOT "$f")" "$api" "$client" "$status" "${db:-shared}"
	done
}

cmd_rm() {
	local slug="${1:-}" drop_db=0
	[ "${2:-}" = "--drop-db" ] && drop_db=1
	load_wt "$slug"
	[ -z "$(git -C "$dir" status --porcelain)" ] ||
		die "$dir has uncommitted changes; commit or discard them first (not removing)"
	cmd_stop "$slug"
	# No --force: git refuses to remove a worktree with uncommitted changes.
	git -C "$main_root" worktree remove "$dir"
	git -C "$main_root" worktree prune
	if [ "$own_db" = 1 ]; then
		if [ "$drop_db" = 1 ]; then
			docker exec "$db_container" dropdb -U camel "$db_name"
			echo "Dropped database $db_name"
		else
			echo "Kept database $db_name (pass --drop-db / DROP_DB=1 to remove it)"
		fi
	fi
	echo "Removed worktree $slug (branch kept)"
}

sub="${1:-}"
shift || true
case "$sub" in
	new) cmd_new "$@" ;;
	dev) cmd_dev "$@" ;;
	stop) cmd_stop "$@" ;;
	list) cmd_list ;;
	rm) cmd_rm "$@" ;;
	*) die "usage: $0 {new|dev|stop|list|rm} ..." ;;
esac
