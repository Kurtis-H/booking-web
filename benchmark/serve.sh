#!/usr/bin/env bash
# Build the app once per planted bug, plus a clean build, and serve each on
# its own port. The API must already be running (API_URL, default :8000).
#
#   4300 fixed (nothing planted)    4301 total        4302 promo-paste
#   4303 loose-ids                  4304 stale-cancel 4305 unknown-key
#   4310 every bug at once (what the exploring agent tests)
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

bugs=(total promo-paste loose-ids stale-cancel unknown-key)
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
echo "Serving: fixed on 4300, single bugs on 4301-4305, all bugs on 4310"
