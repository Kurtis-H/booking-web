#!/usr/bin/env bash
# Build the app once per planted bug, plus a clean build, and serve each on
# its own port. The API must already be running (API_URL, default :8000).
#
#   4300 fixed (nothing planted)
#   4301-4305 one planted bug each, in the order benchmark/rounds.json lists them
#   4310 every bug of the round at once (what the exploring agent tests)
#
# BENCH_ROUND picks the bug set (default 1). Round 1: total, promo-paste,
# loose-ids, stale-cancel, unknown-key. Round 2 was planted later, for a run
# whose charters were written without those bugs in mind.
set -euo pipefail
# Vite allows one preview per project unless told otherwise; these are separate builds.
cd "$(dirname "$0")/.."
out=benchmark/.builds
rm -rf "$out" && mkdir -p "$out"

build() { # name, planted bugs
  VITE_PLANTED_BUG="$2" npx vite build --outDir "$out/$1" --emptyOutDir --logLevel error
}
serve() { # name, port
  nohup npx vite preview --outDir "$out/$1" --port "$2" --strictPort --bypass-lock < /dev/null > "$out/$1.log" 2>&1 &
}

round="${BENCH_ROUND:-1}"
mapfile -t bugs < <(node -p 'require("./benchmark/rounds.json")[process.argv[1]].join("\n")' "$round")
[ "${#bugs[@]}" -gt 0 ] || { echo "No round $round in benchmark/rounds.json" >&2; exit 1; }
build fixed ""
serve fixed 4300
port=4301
for bug in "${bugs[@]}"; do
  build "$bug" "$bug"
  serve "$bug" "$port"
  port=$((port + 1))
done
build all "$(IFS=,; echo "${bugs[*]}")"
serve all 4310

for p in 4300 4301 4302 4303 4304 4305 4310; do
  for _ in $(seq 1 30); do curl -sf "http://localhost:$p/" > /dev/null && break; sleep 1; done
done
echo "Round $round serving: fixed on 4300, single bugs on 4301-4305 (${bugs[*]}), all on 4310"
