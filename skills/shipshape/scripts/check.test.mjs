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
    git("commit", "-q", "-m", `commit ${i + 1}`);
  });
  return dir;
}

function check(dir) {
  const r = spawnSync("node", [CHECK, dir], { encoding: "utf8" });
  return { code: r.status, json: r.status === 0 ? JSON.parse(r.stdout) : null, stderr: r.stderr };
}
const byId = (json, id) => json.checks.find((c) => c.id === id);

const goodReadme = [
  "# Demo app",
  "",
  "![Home screen](docs/readme/home.png)",
  "",
  "```bash",
  "npm install",
  "npm run dev",
  "```",
  ...Array.from({ length: 30 }, (_, i) => `Line ${i + 1} about what it does.`),
].join("\n");
const polished = { "README.md": goodReadme, LICENSE: "MIT License", ".gitignore": "node_modules\n.env*\n", "index.js": "console.log('hi')\n" };

test("refuses a folder that isn't a git repo", () => {
  const r = check(fs.mkdtempSync(path.join(tmpRoot, "plain-")));
  assert.equal(r.code, 1);
  assert.match(r.stderr, /not a git repo/);
});

test("a tidy repo scores 100 and says the GitHub checks were skipped", () => {
  const { json } = check(makeRepo(polished));
  assert.equal(json.score, 100);
  assert.equal(json.safeToPublish, true);
  assert.deepEqual(json.secrets, []);
  assert.match(json.github, /^skipped: no GitHub remote/);
  assert.equal(byId(json, "gh-description"), undefined);
});

test("framework boilerplate README fails readme-real", () => {
  const { json } = check(makeRepo({ "README.md": "This project was bootstrapped with `create-next-app`." }));
  assert.equal(byId(json, "readme-real").pass, false);
  assert.equal(byId(json, "readme-visuals").pass, false);
});

test("a key removed from the code is still found in history", () => {
  const dir = makeRepo({ ...polished, "config.js": `const k = "${fake.anthropic()}";\n` }, { "config.js": null });
  const { json } = check(dir);
  const s = json.secrets.find((x) => x.kind === "Anthropic key");
  assert.ok(s, "finds the key");
  assert.equal(s.severity, "high");
  assert.equal(s.inCurrentTree, false);
  assert.equal(s.file, "config.js");
  assert.ok(!s.preview.includes(fake.anthropic().slice(12)), "never prints the full key");
  assert.equal(json.safeToPublish, false);
  assert.equal(byId(json, "no-secrets").pass, false);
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

test("a public Mapbox token is reported but doesn't block publishing", () => {
  const { json } = check(makeRepo({ ...polished, "map.js": `const t = "${fake.mapboxPublic()}";\n` }));
  const s = json.secrets.find((x) => x.kind === "Mapbox public token");
  assert.equal(s.severity, "low");
  assert.equal(json.safeToPublish, true);
});

test("a committed .env fails; .env.example is fine", () => {
  const { json } = check(makeRepo({ ...polished, ".env": "X=1\n", ".env.example": "X=\n" }));
  assert.equal(byId(json, "no-secret-files").pass, false);
  assert.equal(byId(json, "no-secret-files").detail, ".env");
  assert.equal(json.safeToPublish, false);
});

test("env vars need a .env.example, but Vite/Astro built-ins don't count", () => {
  const app = { ...polished, "app.js": "const key = process.env.STRIPE_KEY;\n" };
  assert.equal(byId(check(makeRepo(app)).json, "env-example").pass, false);
  assert.equal(byId(check(makeRepo({ ...app, ".env.example": "STRIPE_KEY=\n" })).json, "env-example").pass, true);
  const builtIns = { ...polished, "main.ts": "if (import.meta.env.DEV && import.meta.env.MODE) console.log(import.meta.env.BASE_URL);\n" };
  assert.equal(byId(check(makeRepo(builtIns)).json, "env-example").pass, true);
  const svelteStatic = { ...polished, "src/lib/db.ts": 'import { PUBLIC_SUPABASE_URL, PRIVATE_SUPABASE_SERVICE_ROLE as key } from "$env/static/private";\n' };
  assert.equal(byId(check(makeRepo(svelteStatic)).json, "env-example").pass, false, "SvelteKit $env/static imports count");
  const svelteDynamic = { ...polished, "src/hooks.server.ts": 'import { env } from "$env/dynamic/private";\nconst url = env.DATABASE_URL;\n' };
  assert.equal(byId(check(makeRepo(svelteDynamic)).json, "env-example").pass, false, "SvelteKit $env/dynamic counts");
  const testsOnly = { ...polished, "src/api.test.ts": "process.env.API_URL = 'http://localhost';\n", "tests/test_app.py": "os.environ['DB_URL'] = 'sqlite://'\n" };
  assert.equal(byId(check(makeRepo(testsOnly)).json, "env-example").pass, true, "env vars set in tests don't count");
});

test("committed dependencies are flagged and not scanned for secrets", () => {
  const { json } = check(makeRepo({ ...polished, "node_modules/pkg/index.js": `module.exports = "${fake.aws()}";\n` }));
  assert.equal(byId(json, "no-vendored").pass, false);
  assert.match(byId(json, "no-vendored").detail, /node_modules/);
  assert.deepEqual(json.secrets, []);
});

test("a hard-coded secret is 'possible', not a blocker", () => {
  const { json } = check(makeRepo({ ...polished, "settings.py": `SESSION_SECRET = "${"q".repeat(24)}"\n` }));
  const s = json.secrets.find((x) => x.kind === "Hard-coded secret");
  assert.equal(s.severity, "possible");
  assert.equal(byId(json, "no-secrets").pass, true);
});

test("personal emails show up as hints", () => {
  const { json } = check(makeRepo({ ...polished, "contact.md": `Write to ${fake.gmail()}\n` }));
  assert.deepEqual(json.personalDataHints.emailsInFiles, [{ file: "contact.md", emails: [fake.gmail()] }]);
});
