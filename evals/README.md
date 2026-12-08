# Evals

Public repos Shipshape wasn't built for, pinned to a commit, with the capture config that works for each. Run them after changing `capture.mjs` or `check.mjs` to catch regressions.

```bash
evals/run.sh              # all three
evals/run.sh vitesse      # one
```

| Eval | Stack | What it covers |
| --- | --- | --- |
| `vitesse` | Vite + Vue, pnpm | Vue DevTools overlay hidden, typing in a flow, client-side routes |
| `astro-paper` | Astro 7, static | `build && preview` with `--ignore-lock` (Astro backgrounds itself for AI agents), light theme, GIF size on text-heavy scrolls |
| `microblog` | Flask + SQLite | seeded made-up users, logging in with an `if` step in each page's `before` |

Each run clones into `$EVAL_DIR` (default `~/.cache/shipshape-evals`) with pushing disabled. It needs Node 20+, git and ffmpeg; `microblog` also needs Python 3 (set `PYTHON` to pick one). Repos are installed once and reused.

A pass means: the run finishes, every page lists an image, `privacy` is empty, and there are no warnings you didn't expect. Then open the images: the script can't tell a good screenshot from a loading spinner.

To add an eval, pick a public repo with a stack the set doesn't cover yet, get Shipshape working on it, then add its config here and a line to `repo_url` and `setup` in `run.sh`.
