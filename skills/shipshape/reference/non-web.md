# Projects that aren't web apps

Read the section for this repo's kind. Everything else in `SKILL.md` still applies: the plan check, the privacy rules, the README, the score and the delivery.

## CLI / terminal tools

skip `capture.mjs`. If `vhs` is installed, write a `.tape` file and record a terminal GIF. If the tool can export its own output (Rich and Textual apps have `--export-svg`), export with `COLUMNS` set (off a terminal it defaults to 80 and clips), render the SVG to PNG with Playwright, crop off its own window chrome and frame it with `keepRaw`. Otherwise, use a short "Usage" section with real command output that you ran.

## Scripts and ML pipelines that write images (OpenCV, PyTorch)

write a render script in `.shipshape/` that calls the repo's own functions on its sample input and saves each stage, plus a small static page in `.shipshape/site/` that lays them out with ids on every part. Serve it with `python3 -m http.server <port> --bind localhost --directory .shipshape/site` as `start`: that gives pages, labeled close-ups and a film like a web app. Read the ground truth by hand where you can, and say so in the README.

## Libraries

no screenshots. Lead with a 5–10 line usage example that actually runs, then the API. `check.mjs` reports `kind: "library"` and scores code examples instead of images, with no demo or diagram expected. Run the README's examples (against a small local server in `.shipshape/` if they make requests). A long, accurate README gets targeted edits, not a rewrite.

## Mobile / native apps

an Expo app with `react-native-web` can be captured like a web app with `expo start --web`: `desktop: false` on every page, and a phone-sized `demoViewport` (the hero becomes a row of phones and the GIF 400 px on their own). Lists scroll inside a view, so `scroll` steps do nothing (click or `scrollTo` instead), and screens left in the navigation stack stay in the page, so wait on text with `>> visible=true`. Say in the README that the images are the web build. Otherwise ask the user for screenshots, or use the iOS Simulator if available. Frame them by pointing `pages` at nothing and dropping the images into `.shipshape/raw/<name>-mobile.png`, then run capture with `"keepRaw": true`, `"pages": [{"name": "<name>", "desktop": false}]` and no `start`.

## Browser extensions

Playwright's Chromium no longer runs Manifest V2, and a loaded extension's popup can't be screenshotted on its own. Serve the extension folder with a small local server that injects, before each page's own scripts, a fake `chrome.*` (i18n from `_locales/en/messages.json`, tabs/storage calling back with sample data) plus the real background modules, so `getBackgroundPage()` can return the page itself. Show the popup in an `<iframe>` over a made-up page and click into it with `iframe#popup >> internal:control=enter-frame >> <selector>`. Keep the harness in the repo (e.g. `tools/preview/`, its own commit) and say in the README that the screenshots come from it.

## Desktop apps and games (Pygame, Swing, Tkinter, etc.)

don't screenshot the user's screen. Write a small render script in `.shipshape/` that loads the app's own code, fills it with made-up data, and draws each window or frame to a PNG off screen: Pygame with `SDL_VIDEODRIVER=dummy`, then `pygame.image.save`; Swing by calling the window builders, then `getRootPane().printAll()` into a `BufferedImage` scaled 2x so text stays sharp. Windows can be resized before drawing so they fit a README. If the app has a server, start the real one in a scratch folder and create the sample data through it, which also proves it runs. Save the images as `.shipshape/raw/<name>-desktop.png` and frame them with `"keepRaw": true`, `"pages": [{"name": "<name>", "desktop": false, "mobile": false}]`, no `start`, and `theme.displayUrl` set to the app's name (it becomes the window title). A recording in the repo (like a gameplay video) can be cut into the demo GIF with ffmpeg. With none, a script can play a game: search over key presses with the game's own classes, feed the winning keys to the real main loop and save the frames, with the clock slowed to match the video so on-screen times are right. Labeled close-ups work on a still too: serve a page with the picture as the focus's background, and put the marked parts inside the focus. Capture reads these stills with OCR, which is a net and not a guarantee, so only use data you made up. Images that never go through capture (a gameplay clip's frames, screenshots the user sent): `node "$SKILL/scripts/ocr.mjs" <files or folders> --config .shipshape/capture.json`.
