// Example: the cutouts for a film of Miguel Grinberg's Flask microblog. Copy the structure, not the choices.
// film.mjs runs this with a page on the app, started the way capture.json says.
import { execFileSync } from "node:child_process";

export const viewport = { width: 560, height: 900 }; // narrow, so every piece is dense and fills a frame
export const dpr = 6; // pieces are shown 2.5–3.8x larger than in the app, so capture them sharper than that
export const env = { DATABASE_URL: "sqlite:////tmp/shipshape-film.db", MS_TRANSLATOR_KEY: "" }; // on top of capture.json's start.env

// Runs before the server starts. A fresh throwaway database each time, so cutting twice gives the same film.
export const setup = ({ repoRoot, env }) =>
  execFileSync(".shipshape/venv/bin/python", [".shipshape/seed.py"], { cwd: repoRoot, env: { ...process.env, ...env } });

const POST = "Shipped my first Flask app today!";

export default async function ({ page, open, cut, boxes }) {
  // The translation service needs a paid key, so its answer is canned. Say so when you deliver the film.
  await page.route("**/translate", (r) => r.fulfill({ json: { text: "Today I learned about JOINs. My brain is full." } }));
  // Avatars asked for larger, then pinned to their real size, so they stay sharp.
  await page.route(/gravatar\.com/, (r) => r.continue({ url: r.request().url().replace(/s=\d+/, "s=1024") }));
  const pin = (px) => page.evaluate((px) => document.querySelectorAll("td:first-child img").forEach((i) => (i.style.width = i.style.height = `${px}px`)), px);

  await open("/auth/login", "#username");
  await page.fill("#username", "demo");
  await page.fill("#password", "demo-password");
  await page.click("#submit");
  await page.waitForURL("**/index");

  // 1. The composer, empty and filled. The film types by pulling the empty one back off the filled one.
  await open("/index", "#post");
  await page.focus("#post");
  await cut("say-empty", "form:has(#post)", { box: "#post" }, { pad: 8 });
  await page.fill("#post", POST);
  await cut("say", "form:has(#post)", { box: "#post", btn: "#submit" }, { pad: 8 });
  boxes.say.text = await page.evaluate((s) => { // where each letter ends, for the typing
    const c = getComputedStyle(document.querySelector("#post")), g = document.createElement("canvas").getContext("2d");
    g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    return { x: parseFloat(c.paddingLeft) + 1, y: parseFloat(c.paddingTop) + 1, ends: [...s].map((_, i) => g.measureText(s.slice(0, i + 1)).width) };
  }, POST);
  await page.click("#submit");
  await page.waitForTimeout(800);

  // 2. The feed, one cutout per post, so they can arrive one by one.
  await open("/explore", "table");
  await pin(70);
  await page.evaluate(() => document.querySelectorAll("table").forEach((t, i) => (t.id = `row${i}`)));
  for (const [i, who] of ["demo", "maya", "leo", "ines", "tomas"].entries()) await cut(`post-${who}`, `#row${i}`, { body: "[id^=post]", ...(who === "tomas" && { link: "[id^=translation] a" }) });

  // 3. The same post, before and after Translate.
  await page.click("#row4 [id^=translation] a");
  await page.waitForTimeout(600);
  await cut("post-tomas-en", "#row4", { text: "[id^=translation]" });

  // 4. A profile, before and after Follow.
  await open("/user/tomas", "table");
  await pin(256);
  await cut("user", "table", { img: "img", btn: "#submit" });
  await page.click("#submit");
  await page.waitForTimeout(800);
  await open("/user/tomas", "table");
  await pin(256);
  await cut("user-followed", "table", { btn: "#submit" });
}
