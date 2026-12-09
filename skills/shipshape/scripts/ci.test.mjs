// Tests for ci.mjs: each one builds a small throwaway git repo and reads the JSON it prints.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const CI = new URL("./ci.mjs", import.meta.url).pathname;
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "shipshape-ci-test-"));
process.on("exit", () => fs.rmSync(tmpRoot, { recursive: true, force: true }));

function makeRepo(files) {
  const dir = fs.mkdtempSync(path.join(tmpRoot, "repo-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...a], { cwd: dir, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  for (const [f, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
  git("add", "-A");
  git("commit", "-q", "-m", "Add the project files");
  return dir;
}
const ci = (dir, ...flags) => {
  const r = spawnSync("node", [CI, dir, "--json", ...flags], { encoding: "utf8", timeout: 120_000 });
  return { code: r.status, ...JSON.parse(r.stdout) };
};
const steps = (project) => project.steps.map((s) => `${s.id}: ${s.run}`);
const npmLock = (name) => ({ name, lockfileVersion: 3, requires: true, packages: { "": { name } } });

test("npm: finds lint, type check, test and build; skips npm's placeholder test and watch scripts", () => {
  const dir = makeRepo({
    "package.json": { name: "app", scripts: { lint: "eslint .", typecheck: "tsc --noEmit", test: "vitest run", build: "next build", dev: "next dev" } },
    "package-lock.json": npmLock("app"),
  });
  const [p] = ci(dir).projects;
  assert.equal(p.packageManager, "npm");
  assert.deepEqual(steps(p), ["install: npm ci", "lint: npm run lint", "typecheck: npm run typecheck", "test: npm test", "build: npm run build"]);
  assert.ok(p.setup.includes("    cache: npm"));

  const placeholder = makeRepo({ "package.json": { name: "b", scripts: { test: 'echo "Error: no test specified" && exit 1', build: "vite build" } } });
  assert.deepEqual(steps(ci(placeholder).projects[0]), ["install: npm install", "build: npm run build"]);
  const watch = makeRepo({ "package.json": { name: "c", scripts: { test: "jest --watch" } } });
  assert.deepEqual(steps(ci(watch).projects[0]), ["install: npm install"]);
});

test("npm: falls back to tsc when TypeScript is set up but there's no type check script", () => {
  const dir = makeRepo({ "package.json": { name: "t", devDependencies: { typescript: "^5" } }, "tsconfig.json": "{}" });
  assert.ok(steps(ci(dir).projects[0]).includes("typecheck: npx tsc --noEmit"));
});

test("pnpm: uses the packageManager version, or pins one when there isn't any", () => {
  const declared = makeRepo({ "package.json": { name: "p", packageManager: "pnpm@9.15.0", scripts: { build: "x" } }, "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" });
  const [a] = ci(declared).projects;
  assert.equal(a.steps[0].run, "pnpm install --frozen-lockfile");
  assert.equal(a.steps[1].run, "pnpm run build");
  assert.ok(a.setup.includes("- uses: pnpm/action-setup@v6") && !a.setup.includes("    version: 10"));
  const bare = makeRepo({ "package.json": { name: "p", scripts: { build: "x" } }, "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" });
  assert.ok(ci(bare).projects[0].setup.includes("    version: 10"));
});

test("node: reads the version from .nvmrc or a pinned engines field", () => {
  const nvmrc = makeRepo({ "package.json": { name: "n" }, ".nvmrc": "20\n" });
  assert.ok(ci(nvmrc).projects[0].setup.includes("    node-version-file: .nvmrc"));
  const engines = makeRepo({ "package.json": { name: "n", engines: { node: "20.x" } } });
  assert.ok(ci(engines).projects[0].setup.includes('    node-version: "20"'));
  const atLeast = makeRepo({ "package.json": { name: "n", engines: { node: ">=18" } } });
  assert.ok(ci(atLeast).projects[0].setup.includes('    node-version: "lts/*"'));
});

test("finds apps in subfolders when there's nothing at the root", () => {
  const dir = makeRepo({
    "frontend/package.json": { name: "f", scripts: { build: "vite build" } },
    "frontend/package-lock.json": npmLock("f"),
    "backend/package.json": { name: "b", scripts: { test: "node --test" } },
    "docs/package.json": { name: "d", scripts: { build: "x" } },
  });
  const dirs = ci(dir).projects.map((p) => p.dir);
  assert.deepEqual(dirs, ["backend", "frontend"]);
});

test("python: Django in a subfolder, pytest when it's a dependency", () => {
  const django = makeRepo({
    "requirements.txt": "Django>=4.2\n",
    "site/app/manage.py": "",
    "site/app/polls/tests.py": "from django.test import TestCase\n\nclass PollTests(TestCase):\n    def test_create(self):\n        pass\n",
  });
  const [p] = ci(django).projects;
  assert.equal(p.stack, "python");
  assert.deepEqual(steps(p), [
    "install: pip install -r requirements.txt",
    "test: cd site/app && python manage.py test",
    "build: cd site/app && python manage.py check",
  ]);
  const pytest = makeRepo({ "requirements.txt": "flask\npytest\n", "tests/test_app.py": "def test_home():\n    assert True\n", "pyproject.toml": "[tool.ruff]\n" });
  assert.deepEqual(steps(ci(pytest).projects[0]).slice(1), ["lint: pip install ruff && ruff check .", "test: pytest"]);
  const pinned = makeRepo({ "pyproject.toml": '[project]\nname = "x"\nrequires-python = "==3.10.*"\n' });
  assert.ok(ci(pinned).projects[0].setup.includes('    python-version: "3.10"'));
});

test("python: uv projects run everything through uv", () => {
  const dir = makeRepo({ "pyproject.toml": '[project]\nname = "x"\n', "uv.lock": "pytest\n", "tests/test_x.py": "def test_x():\n    pass\n" });
  const [p] = ci(dir).projects;
  assert.deepEqual(steps(p), ["install: uv sync --all-extras --dev", "test: uv run pytest"]);
  assert.ok(p.setup.includes("- uses: astral-sh/setup-uv@v10"));
});

test("python: no test step when the test files are empty starters", () => {
  const dir = makeRepo({
    "requirements.txt": "Django>=4.2\n",
    "app/manage.py": "",
    "app/polls/tests.py": "from django.test import TestCase\n\n# Create your tests here.\n",
  });
  assert.deepEqual(steps(ci(dir).projects[0]), ["install: pip install -r requirements.txt", "build: cd app && python manage.py check"]);
});

test("java: Maven with the wrapper, build and test as separate steps, Java version from the pom", () => {
  const dir = makeRepo({ "pom.xml": "<project><properties><java.version>11</java.version></properties></project>", mvnw: "" });
  const [p] = ci(dir).projects;
  assert.deepEqual(steps(p), ["build: sh ./mvnw -B -Dmaven.test.skip=true package", "test: sh ./mvnw -B test"]);
  assert.ok(p.setup.includes('    java-version: "11"'));
});

test("unsupported repos get no plan, and --write never overwrites existing CI", () => {
  assert.deepEqual(ci(makeRepo({ "main.c": "int main(){}" })).projects, []);
  const existing = makeRepo({ "package.json": { name: "e", scripts: { build: "x" } }, ".github/workflows/test.yml": "name: Test\n" });
  const r = ci(existing, "--write");
  assert.equal(r.code, 1);
  assert.match(r.error, /already has CI/);
});

test("--run then --write keeps the steps that pass, leaves out the ones that fail", () => {
  const dir = makeRepo({
    "package.json": { name: "r", scripts: { lint: "node -e \"process.exit(0)\"", test: "node -e \"process.exit(1)\"", build: "node -e \"console.log('built')\"" } },
    "package-lock.json": npmLock("r"),
  });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/someone/r.git"], { cwd: dir });
  const run = ci(dir, "--run");
  assert.deepEqual(run.results[0].map((r) => `${r.id}: ${r.status}`), ["install: passed", "lint: passed", "test: failed", "build: passed"]);
  const write = ci(dir, "--write");
  assert.equal(write.written, ".github/workflows/ci.yml");
  assert.deepEqual(write.dropped, ["Test"]);
  const yaml = fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8");
  assert.match(yaml, /name: Lint and build\n/);
  assert.match(yaml, /run: npm run lint\n/);
  assert.doesNotMatch(yaml, /npm test/);
  assert.match(yaml, /branches: \[main\]/);
  assert.match(write.badge, /github\.com\/someone\/r\/actions\/workflows\/ci\.yml\/badge\.svg/);
});

test("--write refuses when only the install step would be left", () => {
  const dir = makeRepo({ "package.json": { name: "o", scripts: { test: "node -e \"process.exit(1)\"" } }, "package-lock.json": npmLock("o") });
  ci(dir, "--run");
  const r = ci(dir, "--write");
  assert.equal(r.code, 1);
  assert.match(r.error, /isn't worth adding/);
});

test("names with a colon are quoted so the YAML stays valid", () => {
  const dir = makeRepo({ "web/package.json": { name: "w", scripts: { build: "node -e \"1\"" } } });
  ci(dir, "--write");
  assert.match(fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8"), /name: "web: Build"\n/);
});
