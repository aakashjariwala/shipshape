# Lessons

What past runs taught Shipshape that isn't in `SKILL.md` or the scripts yet. Read it before planning a capture. Step 8 of `SKILL.md` says how to add to it.

Rules for this file:
- One line per lesson: what went wrong or took too long, then what to do instead.
- Generic only. No repo names, people, URLs, emails or anything from the user's data. This file ships with the skill.
- When a lesson comes up a second time, move it into `SKILL.md` or fix it in a script, then move its line to Promoted. Keep this file under about 40 lines.

## Open lessons

- Ambient animation (drifting glows, shimmer, animated gradients) changes every pixel of every frame and bloats the GIF past 8 MB. Turn on `reducedMotion` before cutting the flow.
- On light UIs, gifski leaves faint outlines of earlier screens between cuts. That's why `makeGif` uses ffmpeg with one palette and bayer dithering. Don't switch encoders without comparing frames on a light and a dark app.
- A box or border that looks like a capture artifact is often the app's own card. Check the live page before "fixing" it.
- Old Java projects often build with Maven or Gradle wrappers that no longer run on a current JDK. Try `javac` on the sources directly before upgrading the build.
- A course or hackathon repo usually has teammates. Credit everyone in the README and say which part the user built; ask if `git log` doesn't make it clear.

## Promoted (kept short, for history)

- 2026-12-07: a demo flow broke when a button's text changed. `SKILL.md` step 3 now says to click by `href`, id or `data-*`.
- 2026-12-07: `--demo-only` deleted `.shipshape/raw/`. Fixed in `capture.mjs`.
- 2026-12-07: choppy, soft GIFs. Recording moved to Chrome's screencast at 2x with real frame timing; GIF defaults are now 960px and 20 fps.
- 2026-12-06: `127.0.0.1` as `baseUrl` stopped Next.js dev from hydrating. `SKILL.md` step 3 now says to use `localhost`.
