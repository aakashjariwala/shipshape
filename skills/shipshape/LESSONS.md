# Lessons

What past runs taught Shipshape that isn't in `SKILL.md`, a `reference/` file or the scripts yet. Before planning a capture, read **Every run** and the sections for this repo's stack. Step 8 of `SKILL.md` says how to add to it.

Rules for this file:
- One line per lesson, under its stack's heading: what went wrong or took too long, then what to do instead.
- Generic only. No repo names, people, URLs, emails or anything from the user's data. This file ships with the skill.
- When a lesson comes up a second time, fix it in a script or move it into `SKILL.md` or a `reference/` file, delete its line here and note the fix in `CHANGELOG.md`. Keep this file under about 40 lessons.

## Every run

- Check that the default branch still holds a buildable project before planning: a cleanup commit can delete the real project folder and leave a solution or manifest pointing at nothing. Restore the files from history in their own commit, without committed build output, and say so first in the report.
- A repo that imports a module it doesn't contain: search the owner's other repos (`gh search code "<function name>"`) before calling it broken. Bring the module in as its own commit, only with the user's yes, and check its API against the calls (an older copy can return something different).
- A course or hackathon repo usually has teammates. Credit everyone in the README and say which part the user built; ask if `git log` doesn't make it clear.
- In a copy of a team project, gh's default remote can be `upstream`, the team's original. Pass `-R owner/repo` to every `gh` command.
- Dev servers can rewrite generated files that are tracked (type declarations, route trees). Check `git status` before committing and revert what the server wrote.
- GitHub's push protection blocks a push when a commit adds a file that contains a token, even a public one the commit didn't touch. Don't ask the user to bypass it: move the value to an env var in a new commit, reorder it before the commits that touch that file, then check that no pushed commit's files still contain it.
- A box or border that looks like a capture artifact is often the app's own card. Check the live page before "fixing" it.
- `run.commands` only counts commands in a code block, so a project run from an IDE (open the solution, press F5) loses it even with complete steps. Don't invent CLI commands nobody ran to earn it; say why it's missing in the report.
- In Mermaid labels, a Windows path's backslashes render doubled and the long word wraps mid-name. Describe the location in words ("in the AppData folder") and keep the path for the README text.

## Web apps: capture and demo

- Sample data that counts back from now goes wrong at the edges of a day: a run after midnight leaves today nearly empty, and a run on a Sunday puts weekday things on a Sunday. Set the app's time zone in `start.env` to one where it's still evening, or start the server from a script in `.shipshape/` that pins `today` to a weekday.
- Seeded demo data ages: "3 years ago" on every row looks abandoned. Shift the dates to now in the throwaway database, and say so.
- Each close-up gets its own browser session, so one behind a login needs the login steps and then a `goto`.
- A click on a nav link can hit a hidden duplicate first (the mobile menu's copy), then time out on "not visible". Add `:visible` to the selector (`a[href='/x/']:visible`).
- The browser frame appends `path` to `displayUrl`, so a page with a long hash or query shows it all. Give that page an absolute URL as `path` (absolute paths aren't appended) and the short address you want as its `displayUrl`.
- Open a few pages signed out as well: that's how missing access checks show up, and the README should say so.
- Ambient animation (drifting glows, shimmer, animated gradients) changes every pixel of every frame and bloats the GIF past 8 MB. Turn on `reducedMotion` before cutting the flow.
- On light UIs, gifski leaves faint outlines of earlier screens between cuts. That's why `makeGif` uses ffmpeg with one palette and bayer dithering. Don't switch encoders without comparing frames on a light and a dark app.
- To check a demo, pull frames from the MP4 by time (`ffmpeg -ss`), not every Nth frame: frames pile up during loading spinners, so a sample by count shows mostly those.

## Python

- A fresh venv for an older Python app can pull newer transitive deps than its era (e.g. an image library that dropped an encoder), and every page 500s. Pin the older versions in the throwaway venv, clear any half-built cache rows, and put the workaround in the README's run section. If pinning the encoder doesn't help, pin the library that calls it. Tell the user: a fresh install from their README is probably broken too.
- A Python package whose arm64 macOS wheel fails to import (missing symbols) often works as the Intel wheel under Rosetta: `arch -x86_64 /usr/bin/python3 -m venv`, with `torch==2.2.2` (the last Intel-Mac build) and `numpy<2`. Note it in the README's run section.

## Java

- Old Java projects: Maven or Gradle wrappers often fail on a current JDK, so try `javac` on the sources first. On macOS `/usr/bin/java` is a stub that can hang a build at full CPU, so set `JAVA_HOME` to a real JDK for every Java command, `./mvnw` included.
- JUnit 4 classes are skipped silently when the project only runs JUnit 5. Compare the number of test classes with the number that ran.

## Desktop apps, games and stills

- Close-ups and a film of a desktop app: have the render script also write every component's text and position (`SwingUtilities.convertRectangle`) to a JSON file. Build the label targets and `parts/boxes.js` from it, instead of measuring images by hand, and draw at 4x for close-ups and 6x for the film.
- Drawing a desktop app at its smallest window size shows layouts that get cut off, which the default size hides.
- A still that already has its own OS title bar gets a second window frame from capture. Crop the title bar off the raw image first (`ffmpeg -vf crop=iw:ih-<bar>:0:<bar>`).
- A Windows-only desktop app (WinForms, WPF on .NET Framework) can't run on macOS. The honest route to screenshots is a render harness on a `windows-latest` Actions runner in a fork (`DrawToBitmap` per tab, made-up rows in a throwaway database); that's outward-facing, so offer it in the plan. Without it, frame only the screenshots already in the repo.

## ML and course projects

- For a machine learning project, the strongest visual is the model's output drawn over its input next to the ground truth (e.g. a predicted position against the real one). Read predictions from the agent's own state in a recorder script under `.shipshape/`, and pick the clip by measured accuracy rather than by eye, then say in the README where it does worse.
- An image model that's near-perfect on its dataset and poor on real input: put one of the pipeline's own crops next to a training image before guessing. A flipped polarity (white on black against black on white), a different crop or a cut-off part often explains it, and a one-line test of the fix gives the README a measured "what's next".
- Old course projects ship without results. Run the repo's own grader or eval script and report the numbers (and that runs aren't deterministic, if so) instead of describing how well it works.

## CI

- `ci.mjs` makes a job for every app folder it finds, including untouched starters (a create-react-app scaffold with one commit that the app never uses). Check each folder's `git log` and leave boilerplate out of CI.
- A script project where `ci.mjs` finds nothing but install: a smoke step that runs the main script on a sample input from the repo and greps its output is still a real check. Run its steps locally first. For PyTorch, install from the CPU wheel index, or CI spends minutes pulling CUDA.
