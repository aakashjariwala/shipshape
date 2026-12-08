#!/usr/bin/env bash
# Regression set: run Shipshape's capture on public repos it wasn't built for.
# Usage: evals/run.sh [vitesse|astro-paper|microblog ...]   (default: all)
# Clones each repo at a pinned commit into $EVAL_DIR (default ~/.cache/shipshape-evals),
# with pushing disabled, installs it, copies in the config and runs capture.mjs.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
CAPTURE="$HERE/../skills/shipshape/scripts/capture.mjs"
EVAL_DIR="${EVAL_DIR:-$HOME/.cache/shipshape-evals}"
mkdir -p "$EVAL_DIR"

repo_url() { case "$1" in
  vitesse) echo "https://github.com/antfu-collective/vitesse.git a8785264f83c2ebe1b3cf689296775a4949957c8" ;;
  astro-paper) echo "https://github.com/satnaing/astro-paper.git 217c4e3362aa481951a6e1cc8ebde4a468f1074c" ;;
  microblog) echo "https://github.com/miguelgrinberg/microblog.git a975ef64864354867c88e0ed3a17ba7d17dca752" ;;
  *) echo "unknown eval: $1" >&2; exit 1 ;;
esac; }

setup() {
  local name="$1" dir="$EVAL_DIR/$1"
  read -r url sha < <(repo_url "$name")
  if [ ! -d "$dir/.git" ]; then
    git clone --quiet "$url" "$dir"
    git -C "$dir" remote set-url --push origin DISABLED-no-push
  fi
  git -C "$dir" checkout --quiet "$sha"
  mkdir -p "$dir/.shipshape"
  case "$name" in
    vitesse | astro-paper)
      [ -d "$dir/node_modules" ] || (cd "$dir" && npx -y pnpm@10 install --frozen-lockfile)
      cp "$HERE/$name/capture.json" "$dir/.shipshape/" ;;
    microblog)
      local py="${PYTHON:-python3}"
      [ -d "$dir/.shipshape/venv" ] || "$py" -m venv "$dir/.shipshape/venv"
      "$dir/.shipshape/venv/bin/pip" install --quiet -r "$dir/requirements.txt"
      sed "s#__REPO__#$dir#" "$HERE/microblog/capture.json" > "$dir/.shipshape/capture.json"
      cp "$HERE/microblog/seed.py" "$dir/.shipshape/"
      (cd "$dir" && DATABASE_URL="sqlite:///$dir/.shipshape/demo.db" .shipshape/venv/bin/python .shipshape/seed.py) ;;
  esac
}

names=("$@"); [ ${#names[@]} -gt 0 ] || names=(vitesse astro-paper microblog)
status=0
for name in "${names[@]}"; do
  echo "== $name"
  # Run setup as its own job so set -e still applies inside it, and one broken
  # install marks that eval FAILED instead of stopping the others.
  ( setup "$name" ) & if ! wait $!; then echo "   FAILED (setup)"; status=1; continue; fi
  if (cd "$EVAL_DIR/$name" && node "$CAPTURE" .shipshape/capture.json > .shipshape/eval-result.json); then
    node -e 'const r=require(process.argv[1]); console.log(`   ${r.files.length} files, gif ${r.gifMB} MB, ${r.warnings.length} warnings, ${r.privacy.length} privacy hits`); for (const w of r.warnings) console.log("   ! " + w)' "$EVAL_DIR/$name/.shipshape/eval-result.json"
  else
    echo "   FAILED"; status=1
  fi
done
echo "Outputs are in $EVAL_DIR/<name>/docs/readme. Look at the images, not just the counts."
exit $status
