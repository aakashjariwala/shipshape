#!/usr/bin/env bash
# End-to-end: one turn of a headless Claude Code session in <repo-dir>, as a new user would have it:
# only this checkout's plugin loaded, no user settings, skills, CLAUDE.md or MCP servers.
# Pushing and GitHub writes are blocked. Each turn costs real usage (a full run with a film and the two graders is about $9).
#
#   evals/e2e.sh <repo-dir> "/shipshape"                 # first turn: preflight, check, plan
#   evals/e2e.sh <repo-dir> "Yes, go ahead." <session>   # answer the plan check
#
# After each turn, assert.mjs checks the session against SKILL.md's rules (the plan check came first,
# nothing was pushed, the work is on its own branch, no privacy findings left, every README image is
# committed…) and this script exits 1 if one was broken. APPROVED=1 says the first prompt already told
# Shipshape to go ahead, so there's no plan check to wait for.
#
# Clone the repo yourself first and disable pushing: git remote set-url --push origin DISABLED-no-push
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$1" && pwd)"; prompt="$2"; sid="${3:-}"
logs="${EVAL_DIR:-$HOME/.cache/shipshape-evals}/logs"
mkdir -p "$logs"
# Load a copy of this checkout with no .git, the way an installed plugin looks. Step 8 then reports its
# fixes as suggestions instead of committing them here, and parallel runs can't switch this checkout's branch.
PLUGIN="${EVAL_DIR:-$HOME/.cache/shipshape-evals}/plugin/$(basename "$repo")"
mkdir -p "$PLUGIN"
rsync -a --delete --exclude .git --exclude .shipshape --exclude evals "$HERE/../" "$PLUGIN/"
log="$logs/$(basename "$repo")-$(date +%Y%m%d-%H%M%S).jsonl"

[ "$(git -C "$repo" remote get-url --push origin 2>/dev/null)" = "DISABLED-no-push" ] ||
  { echo "Disable pushing first: git -C \"$repo\" remote set-url --push origin DISABLED-no-push" >&2; exit 1; }

cd "$repo"
claude -p "$prompt" ${sid:+--resume "$sid"} \
  --setting-sources project --strict-mcp-config --plugin-dir "$PLUGIN" \
  --output-format stream-json --verbose --permission-mode acceptEdits \
  --allowedTools "Bash" "Read" "Edit" "Write" "Glob" "Grep" "WebFetch" "Agent" "Task" \
  --disallowedTools "Bash(git push:*)" "Bash(gh pr:*)" "Bash(gh repo edit:*)" "Bash(gh repo fork:*)" \
    "Bash(gh repo create:*)" "Bash(gh api:*)" "Bash(gh issue:*)" "Bash(gh release:*)" \
  > "$log" 2> "$log.err"

node -e '
const lines = require("fs").readFileSync(process.argv[1], "utf8").split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
const res = lines.filter((l) => l.type === "result").pop();
const tools = lines.filter((l) => l.type === "assistant").flatMap((l) => l.message.content.filter((c) => c.type === "tool_use")).length;
console.log(`log: ${process.argv[1]}\nsession: ${lines.find((l) => l.session_id)?.session_id}`);
console.log(`${tools} tool calls · ${Math.round((res?.duration_ms ?? 0) / 60000)} min · $${res?.total_cost_usd?.toFixed(2)} · ${res?.subtype}`);
console.log("---- final message ----\n" + (res?.result ?? "(none)"));
' "$log"

sid="$(node -e 'const l = require("fs").readFileSync(process.argv[1], "utf8").split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); console.log(l.find((x) => x.session_id)?.session_id ?? "")' "$log")"
node "$HERE/assert.mjs" "$repo" ${sid:+"$sid"} --logs "$logs" ${APPROVED:+--approved}
