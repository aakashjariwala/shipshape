// Tests for check.mjs: each one builds a small throwaway git repo and reads the JSON it prints.
// Fake secrets are assembled at runtime so this file never contains one (the scan reads its own repo's history too).

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const CHECK = new URL("./check.mjs", import.meta.url).pathname;
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "shipshape-check-"));
process.on("exit", () => fs.rmSync(tmpRoot, { recursive: true, force: true }));

const fake = {
  anthropic: () => ["sk", "ant", "api03", "x".repeat(28)].join("-"),
  aws: () => "AKIA" + "QWERTYUIOPASDFGH",
  mapboxPublic: () => ["pk", "eyJ" + "a".repeat(30), "b".repeat(16)].join("."),
  jwt: (role) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    return [b64({ alg: "HS256", typ: "JWT" }), b64({ iss: "supabase", role }), "s".repeat(24)].join(".");
  },
  gmail: () => ["someone", "gmail.com"].join("@"),
};

// commits: [{ "path": "content" | null (delete) }, ...], applied in order.
function makeRepo(...commits) {
  const dir = fs.mkdtempSync(path.join(tmpRoot, "repo-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...a], { cwd: dir, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  commits.forEach((files, i) => {
    for (const [f, content] of Object.entries(files)) {
      const p = path.join(dir, f);
      if (content === null) fs.rmSync(p);
      else fs.mkdirSync(path.dirname(p), { recursive: true }), fs.writeFileSync(p, content);
    }
    git("add", "-A", "--force"); // --force: commit files .gitignore would skip, like a real accidental commit
    git("commit", "-q", "-m", i === 0 ? "commit 1" : `Add note number ${i} to the project`);
  });
  return dir;
}

function check(dir, ...flags) {
  const r = spawnSync("node", [CHECK, dir, ...flags], { encoding: "utf8" });
  return { code: r.status, json: r.status === 0 ? JSON.parse(r.stdout) : null, stderr: r.stderr };
}
const item = (json, id) => json.areas.flatMap((a) => a.items).find((i) => i.id === id);
const issue = (json, id) => json.safety.issues.find((i) => i.id === id);
const writeJson = (obj) => {
  const f = path.join(fs.mkdtempSync(path.join(tmpRoot, "json-")), "f.json");
  fs.writeFileSync(f, JSON.stringify(obj));
  return f;
};
const REVIEW_IDS = ["first.pitch", "first.look", "shows.quality", "shows.features", "run.works", "eng.code", "depth.decisions", "depth.honest", "depth.context"];
const fullReview = () => writeJson(Object.fromEntries(REVIEW_IDS.map((id) => [id, { points: 99, why: "test" }])));
const fullGithub = () => writeJson({ nameWithOwner: "me/demo", visibility: "PUBLIC", description: "A demo", repositoryTopics: [{ name: "a" }, { name: "b" }, { name: "c" }], homepageUrl: "https://demo.example.com", usesCustomOpenGraphImage: true, latestRelease: { tagName: "v1" }, ciConclusion: "success" });

const goodReadme = [
  "# Demo app",
  "",
  "A demo app for testing the score.",
  "",
  "![Home screen with the week's totals](docs/readme/home.png)",
  "",
  "## Why",
  "Because tests need a repo.",
  "",
  "![Settings page with the theme picker](docs/readme/settings.png)",
  "![History page with last month's entries](docs/readme/history.png)",
  "![Phone view of the home screen](docs/readme/home-mobile.png)",
  "![Demo of adding an entry](docs/readme/demo.gif)",
  "",
  "## How it works",
  "```mermaid",
  "flowchart LR",
  "  a --> b",
  "```",
  "",
  "## Run it locally",
  "Needs Node 20+. Without keys it runs on sample data.",
  "```bash",
  "npm install",
  "npm run dev",
  "```",
  "",
  "## Roadmap",
  "- More tests",
].join("\n");
const polished = {
  "README.md": goodReadme,
  LICENSE: "MIT License",
  ".gitignore": "node_modules\n.env*\n",
  "index.js": "console.log('hi')\n",
  "package.json": JSON.stringify({ name: "demo", scripts: { lint: "eslint ." } }),
  "package-lock.json": "{}",
  "tsconfig.json": '{ "compilerOptions": { "strict": true } }',
  "CHANGELOG.md": "# Changelog\n",
  ".github/workflows/test.yml": "on: push\n",
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`src/m${i}.test.js`, "test\n"])),
};
// 20+ commits with real messages, so the history item can reach full marks.
const history = Array.from({ length: 20 }, (_, i) => ({ [`notes/${i}.md`]: `note ${i}\n` }));

test("refuses a folder that isn't a git repo", () => {
  const r = check(fs.mkdtempSync(path.join(tmpRoot, "plain-")));
  assert.equal(r.code, 1);
  assert.match(r.stderr, /not a git repo/);
});

test("without a review there's no score yet, only the measured part and what to review", () => {
  const { json } = check(makeRepo(polished));
  assert.equal(json.score, null);
  assert.equal(json.reviewTodo.length, 9);
  assert.ok(json.reviewTodo.every((r) => r.guide && r.max > 0));
  assert.equal(json.measured.max, 47, "GitHub items and env items don't apply here");
  assert.equal(json.benchmarks, null);
  assert.match(json.github, /^skipped: no GitHub remote/);
  assert.equal(item(json, "first.description").points, null);
  assert.equal(json.safety.pass, true);
});

test("a repo with everything, and a full review, scores 100", () => {
  const { json } = check(makeRepo(polished, ...history), "--review", fullReview(), "--github-json", fullGithub());
  const missing = json.areas.flatMap((a) => a.items).filter((i) => i.points !== null && i.points < i.max);
  assert.deepEqual(missing.map((i) => `${i.id}: ${i.detail}`), []);
  assert.equal(json.score, 100);
  assert.ok(json.benchmarks.areas.length === 5 && json.benchmarks.overall.bestInClass > 0);
});

test("the same repo with a bare README and no review of quality scores low", () => {
  const zero = writeJson(Object.fromEntries(REVIEW_IDS.map((id) => [id, { points: 0, why: "test" }])));
  const { json } = check(makeRepo({ ...polished, "README.md": "# demo\n\nSome notes.\n" }), "--review", zero);
  assert.ok(json.score < 40, `score ${json.score}`);
  assert.equal(item(json, "first.visual").points, 0);
  assert.equal(item(json, "shows.images").points, 0);
  assert.equal(json.advice.length, 3);
  assert.ok(json.advice[0].gain >= json.advice[2].gain, "advice is sorted by points to gain");
});

test("framework boilerplate README earns no README points", () => {
  const { json } = check(makeRepo({ "README.md": "This project was bootstrapped with `create-next-app`.\n\n![x](a.png)\n" }));
  assert.equal(item(json, "first.visual").points, 0);
  assert.equal(item(json, "shows.images").points, 0);
});

test("badges and sponsor logos aren't screenshots", () => {
  const readme = "# A\n![build](https://img.shields.io/badge/x-y-green)\n[![Vercel](./assets/vercel.svg)](https://vercel.com)\n<img src=\"logo.png\" width=\"80\">\n";
  const { json } = check(makeRepo({ "README.md": readme }));
  assert.equal(item(json, "shows.images").points, 0);
});

test("review points are clamped to each item's max and keep the reasons", () => {
  const { json } = check(makeRepo(polished), "--review", fullReview());
  const pitch = item(json, "first.pitch");
  assert.equal(pitch.points, pitch.max);
  assert.equal(pitch.detail, "test");
  assert.equal(json.reviewTodo.length, 0);
  assert.equal(typeof json.score, "number");
});

test("a key removed from the code is still found in history, and caps the score", () => {
  const dir = makeRepo({ ...polished, "config.js": `const k = "${fake.anthropic()}";\n` }, { "config.js": null });
  const { json } = check(dir, "--review", fullReview());
  const s = json.secrets.find((x) => x.kind === "Anthropic key");
  assert.ok(s, "finds the key");
  assert.equal(s.severity, "high");
  assert.equal(s.inCurrentTree, false);
  assert.equal(s.file, "config.js");
  assert.ok(!s.preview.includes(fake.anthropic().slice(12)), "never prints the full key");
  assert.equal(json.safeToPublish, false);
  assert.ok(issue(json, "secrets"));
  assert.equal(json.score, 40);
  assert.equal(json.cappedBy, "secrets");
  assert.equal(json.advice[0].area, "safety", "unsafe things come first");
});

test("a key still in the code is marked as in the current tree", () => {
  const { json } = check(makeRepo({ ...polished, "aws.js": `export const id = "${fake.aws()}";\n` }));
  const s = json.secrets.find((x) => x.kind === "AWS access key");
  assert.equal(s.inCurrentTree, true);
});

test("Supabase anon keys are low; service-role keys are high", () => {
  const { json } = check(makeRepo({ ...polished, "a.js": `const anon = "${fake.jwt("anon")}";\n`, "b.js": `const admin = "${fake.jwt("service_role")}";\n` }));
  assert.equal(json.secrets.find((x) => x.kind === "Supabase anon key").severity, "low");
  assert.equal(json.secrets.find((x) => x.kind === "Supabase service-role key").severity, "high");
  assert.equal(json.safeToPublish, false);
});

test("browser keys (public Mapbox, Firebase in a VITE_ variable) are reported but don't block publishing", () => {
  const google = "AIza" + "S".repeat(35);
  const { json } = check(makeRepo({ ...polished, "map.js": `const t = "${fake.mapboxPublic()}";\n`, ".env.development": `VITE_FIREBASE_KEY=${google}\nMODE=development\n` }));
  assert.equal(json.secrets.find((x) => x.kind === "Mapbox public token").severity, "low");
  assert.equal(json.secrets.find((x) => x.kind === "Google API key (browser)").severity, "low");
  assert.equal(issue(json, "secret-files"), undefined, "an env file with only browser variables isn't a secret file");
  assert.equal(json.safeToPublish, true);
});

test("a committed .env fails; .env.example is fine", () => {
  const { json } = check(makeRepo({ ...polished, ".env": "X=1234567890abcdef\n", ".env.example": "X=\n" }));
  assert.equal(issue(json, "secret-files").detail, ".env");
  assert.equal(json.safeToPublish, false);
});

test("a committed .env of placeholders (a template's) is fine; a real-looking secret in one isn't", () => {
  const placeholders = "EXPO_PUBLIC_API_URL=https://dummyjson.com/\nSECRET_KEY=my-secret-key\nAPP_BUILD_ONLY_VAR=build-only-value\nDB_PASSWORD=changeme\nLOG_LEVEL=debug\n";
  assert.equal(check(makeRepo({ ...polished, ".env": placeholders })).json.safeToPublish, true);
  for (const bad of ["SECRET_KEY=h7Kq2mZp9xLw4vRt\n", "DB_PASSWORD=correct-horse-battery\n", "DATABASE_URL=postgres://app:pw123@db.example.com/app\n"])
    assert.equal(check(makeRepo({ ...polished, ".env": bad })).json.safeToPublish, false, bad);
});

test("a library is scored on code examples, not screenshots, and isn't asked for a demo or diagram", () => {
  const libReadme = ["# tiny-fetch", "", "A small fetch wrapper for Node and browsers.", "", "```js", "import f from 'tiny-fetch';", "const user = await f('/api/user').json();", "```", "",
    "## Retries", "```js", "await f('/x', { retry: 3 });", "```", "## Timeouts", "```js", "await f('/x', { timeout: 500 });", "```", "## Hooks", "```ts", "f.extend({ hooks: {} });", "```",
    "## Install", "Needs Node 20+.", "```bash", "npm install tiny-fetch", "```"].join("\n");
  const lib = { ...polished, "README.md": libReadme, "package.json": JSON.stringify({ name: "tiny-fetch", exports: "./index.js", devDependencies: { vite: "7" } }) };
  const { json } = check(makeRepo(lib), "--github-json", fullGithub());
  assert.equal(json.kind, "library");
  assert.equal(item(json, "first.visual").points, 3);
  assert.equal(item(json, "shows.images").points, 5);
  assert.equal(item(json, "shows.demo").points, null);
  assert.equal(item(json, "shows.diagram").points, null);
  assert.equal(item(json, "first.live").points, null);
  // The same README in an app still asks for screenshots.
  const app = check(makeRepo({ ...lib, "package.json": JSON.stringify({ name: "app", private: true, dependencies: { next: "16" } }) }));
  assert.equal(app.json.kind, "web app");
  assert.equal(item(app.json, "shows.images").points, 0);
  // A package with a bin is a CLI, which can show its output, so it keeps the visual items.
  assert.equal(check(makeRepo({ ...lib, "package.json": JSON.stringify({ name: "t", bin: "cli.js", exports: "./index.js" }) })).json.kind, "cli");
});

test("env vars need a .env.example and a mention in the README; built-ins and tests don't count", () => {
  const app = { ...polished, "app.js": "const key = process.env.STRIPE_KEY;\n" };
  assert.equal(item(check(makeRepo(app)).json, "run.env").points, 0);
  assert.equal(item(check(makeRepo({ ...app, ".env.example": "STRIPE_KEY=\n" })).json, "run.env").points, 2);
  assert.equal(item(check(makeRepo({ ...app, ".env.example": "STRIPE_KEY=\n", "README.md": goodReadme + "\n| `STRIPE_KEY` | payments |\n" })).json, "run.env").points, 4);
  const builtIns = { ...polished, "main.ts": "if (import.meta.env.DEV && import.meta.env.MODE) console.log(import.meta.env.BASE_URL);\n" };
  assert.equal(item(check(makeRepo(builtIns)).json, "run.env").points, null);
  const svelteStatic = { ...polished, "src/lib/db.ts": 'import { PUBLIC_SUPABASE_URL, PRIVATE_SUPABASE_SERVICE_ROLE as key } from "$env/static/private";\n' };
  assert.equal(item(check(makeRepo(svelteStatic)).json, "run.env").points, 0, "SvelteKit $env/static imports count");
  const svelteDynamic = { ...polished, "src/hooks.server.ts": 'import { env } from "$env/dynamic/private";\nconst url = env.DATABASE_URL;\n' };
  assert.equal(item(check(makeRepo(svelteDynamic)).json, "run.env").points, 0, "SvelteKit $env/dynamic counts");
  const testsOnly = { ...polished, "src/api.test.ts": "process.env.API_URL = 'http://localhost';\n", "tests/test_app.py": "os.environ['DB_URL'] = 'sqlite://'\n" };
  assert.equal(item(check(makeRepo(testsOnly)).json, "run.env").points, null, "env vars set in tests don't count");
});

test("Spring's ${NAME} in application.properties and System.getenv in Java count as env vars", () => {
  const props = "spring.datasource.url=${DB_URL:jdbc:h2:mem:demo}\nspring.datasource.password=${DB_PASSWORD}\napp.title=${spring.application.name}\n";
  const spring = check(makeRepo({ ...polished, "src/main/resources/application.properties": props })).json;
  assert.match(item(spring, "run.env").detail, /^2 used/, "DB_URL and DB_PASSWORD, not the property reference");
  assert.equal(item(spring, "run.env").points, 0);
  const yml = { ...polished, "src/main/resources/application-prod.yml": "mail:\n  password: ${MAIL_PASSWORD}\n" };
  assert.match(item(check(makeRepo(yml)).json, "run.env").detail, /^1 used/);
  const java = { ...polished, "src/main/java/App.java": 'class App { String k = System.getenv("API_KEY"); }\n' };
  assert.match(item(check(makeRepo(java)).json, "run.env").detail, /^1 used/);
  const testConfig = { ...polished, "src/test/resources/application.properties": "x=${TEST_DB}\n" };
  assert.equal(item(check(makeRepo(testConfig)).json, "run.env").points, null, "test config doesn't count");
});

test("the output says what the score measures and who graded the review items", () => {
  const before = check(makeRepo(polished)).json;
  assert.match(before.about, /doesn't rate the software/);
  assert.equal(before.gradedBy, undefined, "nothing graded yet");
  const graded = JSON.parse(fs.readFileSync(fullReview(), "utf8"));
  const file = path.join(tmpRoot, `graded-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...graded, _gradedBy: "a separate agent" }));
  const after = check(makeRepo(polished), "--review", file).json;
  assert.equal(after.gradedBy, "a separate agent");
  assert.equal(after.score, check(makeRepo(polished), "--review", fullReview()).json.score, "the note doesn't change the score");
  assert.equal(check(makeRepo(polished), "--review", fullReview()).json.gradedBy, "not stated");
});

test("committed dependencies are a safety issue and not scanned for secrets", () => {
  const { json } = check(makeRepo({ ...polished, "node_modules/pkg/index.js": `module.exports = "${fake.aws()}";\n` }));
  assert.match(issue(json, "vendored").detail, /node_modules/);
  assert.equal(json.safety.pass, false);
  assert.equal(json.safeToPublish, true);
  assert.deepEqual(json.secrets, []);
});

test("a mailbox password written into mail code blocks publishing; env vars and placeholders don't", () => {
  const pw = "q".repeat(16);
  const { json } = check(makeRepo({ ...polished, "Mail.java": `return new PasswordAuthentication("app@example.com", "${pw}");\n`, "mail.py": `server.login("app@gmail.com", "${pw}")\n` }));
  const found = json.secrets.filter((x) => x.kind === "Email account password");
  assert.deepEqual(found.map((x) => [x.file, x.severity]).sort(), [["Mail.java", "high"], ["mail.py", "high"]]);
  assert.ok(found.every((x) => !x.preview.includes("q".repeat(3))), "never prints the password");
  assert.ok(issue(json, "secrets"));
  const ok = check(makeRepo({ ...polished, "Mail.java": 'new PasswordAuthentication(user, pass); new PasswordAuthentication("app@example.com", "your-password");\n', "e2e.py": 'page.login("a@example.com", "demo-password-1")\n' })).json;
  assert.equal(ok.secrets.find((x) => x.kind === "Email account password"), undefined);
});

test("a hard-coded secret is 'possible', not a blocker", () => {
  const { json } = check(makeRepo({ ...polished, "settings.py": `SESSION_SECRET = "${"q".repeat(24)}"\n` }));
  assert.equal(json.secrets.find((x) => x.kind === "Hard-coded secret").severity, "possible");
  assert.equal(issue(json, "secrets"), undefined);
});

test("generic commit messages and a short history cost points", () => {
  const dir = makeRepo(polished);
  assert.equal(item(check(dir).json, "eng.history").points, 0, "one commit named 'commit 1'");
});

test("personal emails show up as hints", () => {
  const { json } = check(makeRepo({ ...polished, "contact.md": `Write to ${fake.gmail()}\n` }));
  assert.deepEqual(json.personalDataHints.emailsInFiles, [{ file: "contact.md", emails: [fake.gmail()] }]);
});

test("keys and certs in tests or docs are 'possible', not blockers; AWS's example key is skipped", () => {
  const header = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
  const { json } = check(makeRepo({ ...polished, "test/certs/server.key": "x\n", "docs/setup.md": `Paste yours:\n${header}\nAWS_KEY=${"AKIA" + "IOSFODNN7EXAMPLE"}\n` }));
  assert.equal(json.safeToPublish, true);
  assert.ok(json.secrets.find((x) => x.file === "test/certs/server.key" && x.severity === "possible"));
  assert.equal(json.secrets.find((x) => x.kind.startsWith("Private key")).severity, "possible");
  assert.equal(json.secrets.find((x) => x.kind.startsWith("AWS")), undefined);
});

test("a private-key header used as a placeholder isn't a key", () => {
  const header = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
  const { json } = check(makeRepo({ ...polished, "src/Form.vue": `<input placeholder="${header}">\n` }));
  assert.equal(json.safeToPublish, true);
  assert.equal(json.secrets[0].severity, "possible");
});

test("an animated WebP counts as a demo, a still one doesn't", () => {
  const webp = (flag, second) => `RIFF....WEBPVP8X....${flag}.........${second}....`;
  const run = (file) => item(check(makeRepo({ ...polished, "README.md": goodReadme.replace("demo.gif", "demo.webp"), "docs/readme/demo.webp": file })).json, "shows.demo").points;
  assert.equal(run(webp("x", "ANIM")), 3);
  assert.equal(run(webp("y", "VP8 ")), 0);
  const both = goodReadme.replace(/!\[[^\]]*\]\([^)]*demo\.gif\)|<img[^>]*demo\.gif[^>]*>/, '<picture>\n  <source type="image/avif" srcset="docs/readme/demo.avif">\n  <img src="docs/readme/demo.webp" alt="A task is added and checked off" width="100%">\n</picture>');
  assert.match(both, /demo\.avif/);
  assert.equal(item(check(makeRepo({ ...polished, "README.md": both, "docs/readme/demo.avif": "x", "docs/readme/demo.webp": webp("x", "ANIM") })).json, "shows.demo").points, 3);
});

test("a secret only on another branch is reported as such, with the score underneath the cap", () => {
  const dir = makeRepo(polished);
  const git = (...a) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...a], { cwd: dir, stdio: "ignore" });
  git("switch", "-q", "-c", "other");
  fs.writeFileSync(path.join(dir, "config.js"), `const k = "${fake.anthropic()}";\n`);
  git("add", "-A", "--force");
  git("commit", "-q", "-m", "Try a key");
  git("switch", "-q", "main");
  const { json } = check(dir, "--review", fullReview());
  assert.equal(json.secrets.find((x) => x.kind === "Anthropic key").otherBranch, true);
  assert.match(issue(json, "secrets").detail, /on another branch/);
  assert.equal(json.score, 40);
  assert.ok(json.scoreWithoutCap > 40);
});

test("a heading about limits counts, whatever it's called", () => {
  const points = (h) => item(check(makeRepo({ ...polished, "README.md": `# demo\n\n## ${h}\nOne region only.\n` })).json, "depth.next").points;
  assert.equal(points("Known limits"), 2);
  assert.equal(points("Limitations"), 2);
  assert.equal(points("Unlimited plans"), 0);
});

test("a Django tests.py counts as tests, an empty starter one doesn't", () => {
  const detail = (text) => item(check(makeRepo({ "README.md": goodReadme, "shop/tests.py": text })).json, "eng.tests").detail;
  assert.equal(detail("from django.test import TestCase\n\nclass T(TestCase):\n    def test_ok(self):\n        pass\n"), "1 test file");
  assert.equal(detail("from django.test import TestCase\n\n# Create your tests here.\n"), "0 test files");
});

test("a JUnit file counts as tests whatever it's called", () => {
  const detail = (text) => item(check(makeRepo({ "README.md": goodReadme, "src/Tester.java": text })).json, "eng.tests").detail;
  assert.equal(detail("public class Tester {\n    @Test\n    public void works() {}\n}\n"), "1 test file");
  assert.equal(detail("public class Tester {\n    public void works() {}\n}\n"), "0 test files");
});

test("an image at half the column's width still counts as a screenshot", () => {
  const images = (width) => item(check(makeRepo({ "README.md": `# A\n\n<img src="docs/a.png" alt="The list of people" width="${width}">\n` })).json, "shows.images").points;
  assert.equal(images("49%"), 2);
  assert.equal(images("49"), 0);
});
