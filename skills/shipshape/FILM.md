# The demo film

A README demo people watch to the end: 8–13 seconds, 3 or 4 shots, made from real pieces of the app, planned around what this app does. It loops. `film.mjs` cuts the pieces, checks the film and renders it; you plan the shots and write the page that moves them.

It isn't a screen recording. No cursor, no tap circles, no scrolling through pages, no loading states, no whole-page screenshots drifting around.

**Use it when** the app has 3 or 4 moments you can see: something goes in, something happens to it, something comes out. **Use the plain recording instead** (a `flow` in `capture.json`, which makes `demo.gif`) when the app is one screen, when what it does only shows in real motion (a game, a map, an editor), or when the user wants it quick. A plain recording beats a forced film.

## 1. Plan the shots

Write these down before any code (and put the shot list in the plan check):

- **The story, as 3 or 4 headlines of 2–4 words each.** Read them in a row: they should say what the app does to someone who sees nothing else. "Say something. Everyone sees it. Read it in English. Follow along." Plain words, sentence case, a period. Use the app's own words where it has good ones. No feature names ("Dashboard"), no slogans ("Work smarter").
- **The shot only this app has.** Read the routes and the code, not just the pages you screenshotted. What would be missing from a template of this kind of app? Give it a shot, usually the third.
- **What carries through.** One real thing from the app moves from shot to shot: a post, a photo, an order, a number, an avatar. It changes size and place and the next shot forms around it. This is what makes it feel directed rather than a slideshow. If nothing can, carry something different across each cut.
- **What changes inside each shot.** Every shot shows the app doing one thing: text gets typed, a choice moves, a count goes up, a status flips. You need a cutout from before and one from after.
- **The look, from the app.** Its background, its font, its colors, light or dark. The film should look like it was made by the app's own designer.

Every headline must be true in the code. Numbers, names and text come from the sample data.

## 2. Cut the pieces

Write `.shipshape/film/cuts.mjs` (see `templates/film/cuts.example.mjs`) and run `node "$SKILL/scripts/film.mjs" cut`. It starts the app the way `capture.json` says and gives your function:

- `open(path, waitFor)`: go to a page and let it settle.
- `cut(name, selector, { key: selector inside it }, { pad, keepMouse })`: screenshot one element. The inner selectors are measured: `BOX.name.key` is `[x, y, w, h]` in app pixels.
  Inner selectors are plain CSS or `text=…` only: `>>` and Playwright's own pseudo-classes don't work there (`tr:first-child td:last-child` does).
  `"text=flow 71"` as an inner selector measures just those words inside a longer line. Don't name a part `w`, `h` or `dpr`.
  `"iframe >> li:last-child"` reaches into a frame, like a live preview.
- `letters(selector, text)`: where each typed letter ends, for a typing shot. It measures from the field itself, so add the field's own box (measure it as an inner selector) when the cutout is bigger than the field.
- `page` (Playwright) and `step({...})` (the same steps as `flow`) to click and type between cuts.

Don't know the selectors yet? Make the first run a look around: `cut` each page's whole `main` and `console.log` what you need from `page`. The real screens often change the shot plan, and that's fine.

Then:
- Cut **small**: a card, a row, a button, one line of text, not a page. Anything that moves by itself needs its own cutout or box.
- Use a narrow `viewport` (390–700) so pieces are dense; `page.setViewportSize` changes it between cuts. A narrow screen can also rearrange the app (a panel over the button you need), so do the clicking at a normal width if a click times out. Set `dpr` above the largest scale you'll show a piece at: 6 for most films, 8 if a small label is the payoff.
- Cut the same element before and after each change.
- A cutout brings its background with it. Where a card is a slightly different shade from the stage, either show the whole card, or flatten it before cutting (`page.addStyleTag` to make the card's background the page's color). On light pages `mix-blend-mode: multiply` also hides white boxes.
- Read the warnings. "Identical" cutouts mean a click did nothing.
- Check the edges in `parts.png`: `pad` also brings in slices of whatever sits next to the element.
- Make data-changing steps repeatable: `setup` can reset a throwaway database before the server starts.
- Sample dates are often relative to today, so cutting again next week can change the numbers. Read text and values from the new cutouts; don't hard-code them.
- A paid or external service can be answered with `page.route`. Say in your report that it was.
- Weak sample data makes a weak film. Media apps need believable posters and clips; a gray box as the star of the film won't do. Anything you draw as a stand-in (footage, photos) goes in the report too.

Look at `.shipshape/film/parts.png`: every cutout at once. The output also gives the page's background, text color and font; fonts the app loads are saved, so `<link rel="stylesheet" href="parts/fonts.css">` gives you the app's own typeface for the headlines.

## 3. Write the film

`.shipshape/film/film.html` is one 1920×1080 page with `const DUR` and `function render(t)` that draws the moment `t` from nothing but `t` (no CSS transitions, timers or state). Load `parts/boxes.js` and `kit.js`. Read `templates/film/film.example.html` for how the parts fit, then make your own: **if your film has the example's layout with other words in it, start over.**

The kit (`templates/film/kit.js`): `piece(name, box, scale)` makes an element from a cutout, `at(el, x, y, opacity, scale)` places it, `opener` runs the first headline (there at 0, back for the loop), `headline` and `words` the others, `P(t, start, length)` is the progress of a move, and `out` / `inn` / `io` are the curves for arriving, leaving and travelling.

What makes it look good:
- **Big.** Headlines 100–190 px. UI pieces at 2–4x, so a phone in someone's hand can read them. One piece or one group per shot.
- **Filled.** Headline and piece together use most of the frame, with even margins (about 140 px) and edges that line up. Vary the arrangement between shots: side by side, stacked, full-bleed behind.
- **On a budget.** Four shots fit 11–13 s at about 3 s each: 0.8 s forming (while the last shot leaves), 1.2 s for its change, 1 s still. If it doesn't fit, cut a shot or a detail, not the holds.
- **Overlap.** The next shot starts forming before the last one has left. Travelling moves 0.8–1 s, things arriving 0.6–0.8 s, things leaving 0.3 s.
- **Then still.** Each shot holds about a second once its change has happened. The last shot holds longest.
- **Calm.** One settle or one pop per shot at most. A button dips when it's pressed, and that's enough.
- **The first frame is the poster.** At `t = 0` the first headline and its piece are already there. It has to look good alone, not like an empty form: show the piece half filled, or pick a fuller one. Bring both back before `DUR`, so the loop has no seam.
- `data-behind` on an element says it's meant to sit behind a headline (a blurred backdrop).

## 4. Check it, then look at it

`node "$SKILL/scripts/film.mjs" sheet` draws the whole film as one image and warns about what it can measure: headlines over other things, empty moments, long freezes, soft cutouts, headlines too short to read, a loop that jumps. It can't see pieces covering other pieces, and it misses most of what's wrong with a film. Fix every warning, then **look**:

1. The sheet. Does each frame make sense alone? Is anything clipped, misaligned, tiny, or sitting on a box of the wrong color? Is the payoff of each shot easy to spot?
2. Every change of shot, up close: `sheet --from=4.0 --to=5.2`. This is where mistakes hide: text crossing text, rows piling up, a piece popping instead of moving, half a second of nothing. `sheet --at=4.7` gives one frame at full size.

The first version always has mistakes. Expect three to six rounds, and don't render until a round finds nothing.

`node "$SKILL/scripts/film.mjs" render` writes `docs/readme/demo.avif` (what nearly everyone sees, 1–2 MB), `demo.webp` (for browsers without AVIF) and `.shipshape/demo.mp4` (1080p60, for posting). Put both in the README where the demo goes, with the `<picture>` from the README template. Never the WebP alone: Safari and iPhones play a long one at a fraction of its speed. Write alt text that says what happens shot by shot, and delete an old `demo.gif` it replaces. `.shipshape/film/` stays out of git, so the film can be changed later but isn't committed.
