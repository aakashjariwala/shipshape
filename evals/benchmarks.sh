#!/usr/bin/env bash
# Rebuilds skills/shipshape/benchmarks.json: clones each benchmark repo at its pinned commit (last 200
# commits, so the history item has something to read), scores it with check.mjs and the stored review in
# evals/benchmarks/<name>.review.json, and writes the per-area scores back. Needs a signed-in gh for the
# GitHub items. To add a repo, add it to benchmarks.json, write its review, and run this.
#
#   evals/benchmarks.sh            # all of them
#   BENCH_DIR=/tmp/b evals/benchmarks.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
JSON="$ROOT/skills/shipshape/benchmarks.json"
CHECK="$ROOT/skills/shipshape/scripts/check.mjs"
BENCH_DIR="${BENCH_DIR:-$HOME/.cache/shipshape-benchmarks}"
mkdir -p "$BENCH_DIR"

node -e 'for (const r of require(process.argv[1]).repos) console.log(r.name, r.repo, r.sha)' "$JSON" | while read -r name slug sha; do
  dir="$BENCH_DIR/$name"
  echo "== $name"
  if [ ! -d "$dir/.git" ]; then
    git clone --quiet --depth 200 "https://github.com/$slug.git" "$dir"
    git -C "$dir" remote set-url --push origin DISABLED-no-push
  fi
  git -C "$dir" fetch --quiet --depth 200 origin "$sha" 2>/dev/null || true
  git -C "$dir" checkout --quiet "$sha"
  node "$CHECK" "$dir" --review "$HERE/benchmarks/$name.review.json" > "$dir/.shipshape-result.json"
  node -e '
    const fs = require("fs");
    const [json, name, result] = process.argv.slice(1);
    const b = JSON.parse(fs.readFileSync(json, "utf8"));
    const r = JSON.parse(fs.readFileSync(result, "utf8"));
    const e = b.repos.find((x) => x.name === name);
    e.score = r.score;
    e.areas = Object.fromEntries(r.areas.map((a) => [a.id, Math.round(a.score)]));
    fs.writeFileSync(json, JSON.stringify(b, null, 2) + "\n");
    console.log(`   ${r.score}  ` + r.areas.map((a) => `${a.id} ${Math.round(a.score)}`).join("  "));
  ' "$JSON" "$name" "$dir/.shipshape-result.json"
done
