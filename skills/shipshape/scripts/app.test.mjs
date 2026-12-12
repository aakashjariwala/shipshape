// Steps and error messages against a small real page. Needs Playwright's Chromium; skipped without it.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "./app.mjs";

const PAGE = `<title>Home</title><body style="margin:0">
  <nav style="display:none"><a href="#hidden">Locations</a></nav>
  <a href="#shown" onclick="document.title='clicked'">Locations</a>
  <div id="box" style="height:300px;overflow:auto"><p style="height:1500px">top</p><p id="deep">deep</p><p style="height:900px"></p></div>
  <p style="height:2000px"></p><p id="low">low</p><p style="height:2000px"></p>`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "app-test-"));
let browser, server, page, app;
const result = { warnings: [], privacy: [] };

before(async () => {
  browser = await import("playwright").then((p) => p.chromium.launch()).catch(() => null);
  if (!browser) return;
  server = http.createServer((req, res) => {
    res.writeHead(req.url === "/broken" ? 500 : 200, { "content-type": "text/html" });
    res.end(req.url === "/broken" ? "<title>KeyError at /</title>SECRET_SETTING=1" : PAGE);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  app = createApp({ cfg: {}, repoRoot: workDir, workDir, baseUrl, result, fail: (m) => { throw new Error(m); } });
  page = await browser.newPage({ viewport: { width: 800, height: 600 } });
});
after(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(workDir, { recursive: true, force: true });
});
const onPage = (name, fn) => test(name, async (t) => {
  if (!browser) return t.skip("no Chromium");
  page.setDefaultTimeout(1500);
  await page.goto(app.urlFor("/"));
  await fn();
});
const top = (id) => page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top, id);

onPage("if and click use the copy that's showing, not a hidden one before it", async () => {
  await app.runStep(page, { if: "text=Locations", then: [{ click: "text=Locations" }] });
  assert.equal(await page.title(), "clicked");
});
onPage("scrollTo scrolls the window", async () => {
  await app.runStep(page, { scrollTo: "#low", offset: 50 });
  assert.equal(Math.round(await top("low")), 50);
});
onPage("scrollTo scrolls a box inside the page", async () => {
  await app.runStep(page, { scrollTo: "#deep", offset: 50 });
  const y = await top("deep");
  assert.ok(y > 0 && y < 300, `deep is at ${y}`);
  assert.deepEqual(result.warnings, []);
});
onPage("a failed step names itself and the page, but not what it typed", async () => {
  await assert.rejects(app.runStep(page, { type: ["#nope", "hunter2"] }), (e) => /step type "#nope" failed on http/.test(e.message) && !e.message.includes("hunter2"));
});
onPage("an error page is described by status and title only", async () => {
  const res = await page.goto(app.urlFor("/broken"));
  assert.equal(await app.errorPage(page, res), 'HTTP 500 ("KeyError at /")');
  assert.equal(await app.errorPage(page, await page.goto(app.urlFor("/"))), null);
});
test("the server log leaves out requests that worked", (t) => {
  if (!browser) return t.skip("no Chromium");
  fs.writeFileSync(path.join(workDir, "server.log"), '[12/Dec] "\x1b[32mGET /static/a.css HTTP/1.1" 200 12\n GET / 200 in 30ms\nKeyError: webp\n"GET / HTTP/1.1" 500 99\n');
  assert.equal(app.serverLog(), 'KeyError: webp\n"GET / HTTP/1.1" 500 99');
});
