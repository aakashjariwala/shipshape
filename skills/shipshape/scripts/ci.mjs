#!/usr/bin/env node
// Offer CI: work out a repo's install, lint, type check, test and build commands, try each one in a
// fresh clone, and write a GitHub Actions workflow with the ones that pass.
//
//   node ci.mjs [repoDir] [--run] [--write] [--json]
//
// no flags   detect the steps and print the plan. Changes nothing.
// --run      run each step in a fresh clone of HEAD, the way CI sees the repo: committed files only,
//            no .env files, a minimal environment with CI=true. Saves the results to .shipshape/ci.json.
// --write    write .github/workflows/ci.yml and print a README badge line. After --run (same HEAD),
//            steps that failed are left out. Never overwrites an existing workflow.
//
// Finds Node (npm, pnpm, yarn, bun), Python (pip, uv, Django) and Java (Maven, Gradle) projects at the
// root or up to two folders down (e.g. frontend/ and backend/), one CI job each.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const repo = path.resolve(args.find((a) => !a.startsWith("--")) ?? ".");
const asJson = flag("--json");
const WORKFLOW = ".github/workflows/ci.yml";

function fail(msg) {
  if (asJson) console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
  else console.error(msg);
  process.exit(1);
}
const sh = (cmd, argv, cwd = repo) => {
  try {
    return execFileSync(cmd, argv, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};
const hasTool = (cmd) => sh("sh", ["-c", `command -v ${cmd}`]) !== null;

if (sh("git", ["rev-parse", "--is-inside-work-tree"]) !== "true") fail(`${repo} is not a git repo.`);
const tracked = (sh("git", ["ls-files"]) ?? "").split("\n").filter(Boolean);
const trackedSet = new Set(tracked);
const head = sh("git", ["rev-parse", "HEAD"]);
const workflows = tracked.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f));

// Paths are relative to the repo root; `dir` is "" for the root.
const join = (dir, f) => (dir ? `${dir}/${f}` : f);
const read = (f) => {
  try {
    return fs.readFileSync(path.join(repo, f), "utf8");
  } catch {
    return "";
  }
};
const depth = (f) => f.split("/").length - 1;
const SKIP_DIR = /(^|\/)(node_modules|vendor|third_party|examples?|docs?|fixtures?|tests?|static_src|\.[^/]+)\//;
// Folders (root or up to two down) that hold a manifest matching `re`, shallowest first.
const dirsWith = (re) =>
  [...new Set(tracked.filter((f) => re.test(path.posix.basename(f)) && depth(f) <= 2 && !SKIP_DIR.test(f)).map((f) => path.posix.dirname(f).replace(/^\.$/, "")))]
    .sort((a, b) => depth(a || "x") - depth(b || "x") || a.localeCompare(b));

// ------------------------------------------------------------------ detect
// A project is { dir, stack, packageManager, lockfile, setup (YAML lines), steps [{ id, name, run }],
// tool (needed locally for --run), venv }.
function detect() {
  const projects = [];
  const node = dirsWith(/^package\.json$/);
  for (const dir of node.includes("") ? [""] : node.slice(0, 4)) projects.push(detectNode(dir));
  const py = dirsWith(/^(pyproject\.toml|setup\.py|requirements[\w.-]*\.txt|manage\.py)$/);
  if (py.length) projects.push(detectPython(py[0]));
  const java = dirsWith(/^(pom\.xml|build\.gradle(\.kts)?)$/);
  if (java.length) projects.push(detectJava(java[0]));
  return projects.filter(Boolean);
}

function detectNode(dir) {
  const has = (f) => trackedSet.has(join(dir, f));
  let pkg;
  try {
    pkg = JSON.parse(read(join(dir, "package.json")));
  } catch {
    return null;
  }
  const declared = (pkg.packageManager ?? "").split("@")[0];
  const pm =
    ["npm", "pnpm", "yarn", "bun"].includes(declared) ? declared
    : has("pnpm-lock.yaml") ? "pnpm"
    : has("yarn.lock") ? "yarn"
    : has("bun.lock") || has("bun.lockb") ? "bun"
    : "npm";
  const lock = { npm: "package-lock.json", pnpm: "pnpm-lock.yaml", yarn: "yarn.lock", bun: has("bun.lock") ? "bun.lock" : "bun.lockb" }[pm];
  const locked = has(lock);
  const yarnBerry = pm === "yarn" && (has(".yarnrc.yml") || /^yarn@[2-9]/.test(pkg.packageManager ?? ""));
  const install = {
    npm: locked ? "npm ci" : "npm install",
    pnpm: locked ? "pnpm install --frozen-lockfile" : "pnpm install",
    yarn: !locked ? "yarn install" : yarnBerry ? "yarn install --immutable" : "yarn install --frozen-lockfile",
    bun: locked ? "bun install --frozen-lockfile" : "bun install",
  }[pm];
  const runScript = (s) => (pm === "npm" ? (s === "test" ? "npm test" : `npm run ${s}`) : pm === "yarn" ? `yarn ${s}` : `${pm} run ${s}`);
  const exec = { npm: "npx", pnpm: "pnpm exec", yarn: "yarn", bun: "bunx" }[pm];

  const scripts = pkg.scripts ?? {};
  const pick = (...names) => names.find((n) => typeof scripts[n] === "string" && !/--watch\b|\bwatch\b/.test(scripts[n]));
  const steps = [{ id: "install", name: "Install", run: install }];
  const lint = pick("lint");
  if (lint) steps.push({ id: "lint", name: "Lint", run: runScript(lint) });
  const types = pick("typecheck", "type-check", "check-types", "types", "tsc", "check");
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (types) steps.push({ id: "typecheck", name: "Type check", run: runScript(types) });
  else if (has("tsconfig.json") && deps.typescript) steps.push({ id: "typecheck", name: "Type check", run: `${exec} tsc --noEmit` });
  const test = pick("test");
  if (test && !/no test specified/.test(scripts.test)) steps.push({ id: "test", name: "Test", run: runScript(test) });
  const build = pick("build");
  if (build) steps.push({ id: "build", name: "Build", run: runScript(build) });

  const versionFile = [".nvmrc", ".node-version"].find(has);
  const engines = pkg.engines?.node ?? "";
  const nodeVersion = !engines || /^\s*>/.test(engines) ? "lts/*" : (engines.match(/\d+/)?.[0] ?? "lts/*");
  const setup = [];
  if (pm === "pnpm") setup.push("- uses: pnpm/action-setup@v6", ...(declared === "pnpm" ? [] : ["  with:", "    version: 10"]));
  if (pm === "bun") setup.push("- uses: oven-sh/setup-bun@v2");
  setup.push("- uses: actions/setup-node@v7", "  with:", versionFile ? `    node-version-file: ${join(dir, versionFile)}` : `    node-version: ${JSON.stringify(nodeVersion)}`);
  if (locked && pm !== "bun") setup.push(`    cache: ${pm}`, ...(dir ? [`    cache-dependency-path: ${join(dir, lock)}`] : []));
  const pmVersion = declared === pm ? (pkg.packageManager.split("@")[1] ?? "").split("+")[0] : pm === "pnpm" ? "10" : pm === "yarn" ? (yarnBerry ? "stable" : "1") : "";
  return { dir, stack: "node", packageManager: pm, pmVersion, lockfile: locked ? join(dir, lock) : null, setup, steps, tool: pm };
}

function detectPython(dir) {
  const has = (f) => trackedSet.has(join(dir, f));
  const pyproject = read(join(dir, "pyproject.toml"));
  const uv = has("uv.lock");
  const reqs = ["requirements.txt", "requirements-dev.txt", "dev-requirements.txt", "requirements_dev.txt", "requirements/dev.txt"].filter(has);
  const allDeps = (pyproject + reqs.map((r) => read(join(dir, r))).join("\n") + read(join(dir, "uv.lock"))).toLowerCase();
  const pre = uv ? "uv run " : "";
  let install = null;
  if (uv) install = "uv sync --all-extras --dev";
  else if (reqs.length) install = `pip install ${reqs.map((r) => `-r ${r}`).join(" ")}`;
  else if (pyproject || has("setup.py"))
    install = /^\s*dev\s*=/m.test(pyproject.split(/\[project\.optional-dependencies\]/)[1] ?? "") ? 'pip install -e ".[dev]"' : "pip install -e .";
  const steps = install ? [{ id: "install", name: "Install", run: install }] : [];

  if (has("ruff.toml") || has(".ruff.toml") || /\[tool\.ruff/.test(pyproject)) steps.push({ id: "lint", name: "Lint", run: uv ? "uvx ruff check ." : "pip install ruff && ruff check ." });
  else if (has(".flake8") || /\[flake8\]/.test(read(join(dir, "setup.cfg")) + read(join(dir, "tox.ini")))) steps.push({ id: "lint", name: "Lint", run: uv ? "uvx flake8" : "pip install flake8 && flake8" });
  if (/\[tool\.mypy\]/.test(pyproject) || has("mypy.ini")) steps.push({ id: "typecheck", name: "Type check", run: uv ? "uvx mypy ." : "pip install mypy && mypy ." });

  // Django: manage.py may sit a folder or two below the requirements file.
  const manage = tracked.filter((f) => f.startsWith(dir ? `${dir}/` : "") && path.posix.basename(f) === "manage.py" && !SKIP_DIR.test(f)).sort((a, b) => depth(a) - depth(b))[0];
  const inApp = (cmd) => (manage && path.posix.dirname(manage) !== (dir || ".") ? `cd ${path.posix.relative(dir || ".", path.posix.dirname(manage))} && ${cmd}` : cmd);
  const inDir = (f) => !dir || f.startsWith(`${dir}/`);
  // Only files with an actual test count: Django's starter tests.py files are empty, and a step that
  // runs 0 tests would put a green badge on nothing.
  const testFiles = tracked.filter(
    (f) => inDir(f) && /(^|\/)test_[^/]+\.py$|_test\.py$|(^|\/)tests?\/.+\.py$|(^|\/)tests\.py$/.test(f) && !/(^|\/)(node_modules|\.venv|venv)\//.test(f) && /^\s*(async\s+)?def test|^\s*class \w*Test\w*\(/m.test(read(f)),
  );
  const rootTests = testFiles.includes(join(dir, "tests.py"));
  if (testFiles.length && /\bpytest\b/.test(allDeps)) steps.push({ id: "test", name: "Test", run: `${pre}pytest` });
  else if (testFiles.length && manage) steps.push({ id: "test", name: "Test", run: inApp(`${pre}python manage.py test`) });
  else if (rootTests) steps.push({ id: "test", name: "Test", run: `${pre}python -m unittest tests` });
  else if (testFiles.length) steps.push({ id: "test", name: "Test", run: uv ? "uvx pytest" : "pip install pytest && pytest" });
  if (manage) steps.push({ id: "build", name: "Django system check", run: inApp(`${pre}python manage.py check`) });

  const versionFile = has(".python-version") ? join(dir, ".python-version") : null;
  const requires = pyproject.match(/requires-python\s*=\s*["']([^"']+)["']/)?.[1] ?? "";
  const pinned = /==|~=|</.test(requires) ? requires.match(/3\.\d+/)?.[0] : null;
  const setup = ["- uses: actions/setup-python@v7", "  with:", versionFile ? `    python-version-file: ${versionFile}` : `    python-version: "${pinned ?? "3.12"}"`];
  if (!uv && reqs.length) setup.push("    cache: pip", ...(dir ? [`    cache-dependency-path: ${join(dir, reqs[0])}`] : []));
  if (uv) setup.push("- uses: astral-sh/setup-uv@v10");
  const version = versionFile ? read(versionFile).trim().match(/^\d+\.\d+/)?.[0] ?? "3.12" : (pinned ?? "3.12");
  // A Poetry project installs fine with pip (poetry-core builds it), but its lockfile still pins the versions.
  const lockfile = uv ? join(dir, "uv.lock") : has("poetry.lock") ? join(dir, "poetry.lock") : null;
  return { dir, stack: "python", packageManager: uv ? "uv" : "pip", lockfile, setup, steps, version, tool: uv ? "uv" : "python3", venv: !uv };
}

function detectJava(dir) {
  const has = (f) => trackedSet.has(join(dir, f));
  const maven = has("pom.xml");
  const wrapper = maven ? has("mvnw") : has("gradlew");
  const tool = maven ? (wrapper ? "sh ./mvnw -B" : "mvn -B") : wrapper ? "sh ./gradlew" : "gradle";
  // Build and test as separate steps, so a project whose tests are broken still gets a build check.
  const steps = maven
    ? [{ id: "build", name: "Build", run: `${tool} -Dmaven.test.skip=true package` }, { id: "test", name: "Test", run: `${tool} test` }]
    : [{ id: "build", name: "Build", run: `${tool} assemble` }, { id: "test", name: "Test", run: `${tool} test` }];
  const pom = read(join(dir, "pom.xml"));
  const gradle = read(join(dir, "build.gradle")) + read(join(dir, "build.gradle.kts"));
  const version =
    pom.match(/<(?:java\.version|maven\.compiler\.(?:release|source))>\s*(?:1\.)?(\d+)/)?.[1] ??
    gradle.match(/(?:languageVersion\.set\(JavaLanguageVersion\.of\(|sourceCompatibility\s*=\s*(?:JavaVersion\.VERSION_)?['"]?(?:1[._])?)(\d+)/)?.[1] ??
    "17";
  const setup = ["- uses: actions/setup-java@v6", "  with:", "    distribution: temurin", `    java-version: "${version}"`, `    cache: ${maven ? "maven" : "gradle"}`];
  return { dir, stack: "java", packageManager: maven ? "maven" : "gradle", lockfile: null, setup, steps, version, tool: "java" };
}

// ------------------------------------------------------------------ run
// Each step runs in a fresh clone with a small allowlisted environment, so the user's exported keys
// and .env files can't make a step pass locally that would fail in CI.
const KEEP_ENV = /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TMPDIR|TERM|NVM_\w+|COREPACK_\w+|SSL_CERT_\w+|NODE_EXTRA_CA_CERTS|JAVA_HOME)$/;
// True when the local version is older than CI's: newer runtimes are mostly backward compatible, older ones aren't.
const older = (have, want) => {
  const [a, b] = [have, want].map((v) => v.split(".").map(Number));
  return a[0] < b[0] || (a[0] === b[0] && (a[1] ?? 0) < (b[1] ?? 0));
};
const minor = (v) => v?.match(/(\d+)\.(\d+)/)?.slice(1).join(".") ?? null;

// The interpreter or JDK to run with: the version CI will use when this machine has it, otherwise the
// default one, with a note so failures that might only happen here aren't read as real ones.
function findPython(want) {
  for (const bin of [`python${want}`, "python3"]) {
    const v = minor(sh(bin, ["--version"]));
    if (v) return { bin, differs: v === want ? null : `Python ${v} here, ${want} in CI`, older: older(v, want) };
  }
  return null;
}
function findJava(want) {
  const candidates = [process.env.JAVA_HOME, sh("/usr/libexec/java_home", ["-v", want]), sh("/usr/libexec/java_home"),
    ...["/opt/homebrew/opt", "/usr/local/opt"].flatMap((d) => { try { return fs.readdirSync(d).filter((n) => /^openjdk/.test(n)).map((n) => path.join(d, n)); } catch { return []; } })];
  for (const home of candidates.filter(Boolean)) {
    const bin = path.join(home, "bin", "java");
    const r = spawnSync(bin, ["-version"], { encoding: "utf8", timeout: 10_000 });
    const v = (r.stderr ?? "").match(/version "(?:1\.)?(\d+)/)?.[1];
    if (r.status === 0 && v) return { home, differs: v === want ? null : `Java ${v} here, ${want} in CI`, older: older(v, want) };
  }
  return null;
}

function runProject(project, clone) {
  const cwd = path.join(clone, project.dir);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => KEEP_ENV.test(k)));
  Object.assign(env, { CI: "true", NEXT_TELEMETRY_DISABLED: "1", ASTRO_TELEMETRY_DISABLED: "1" });
  let blocked = null;
  let runtime = null; // { differs, older } when the local version isn't CI's
  if (project.stack === "java") {
    const jdk = findJava(project.version);
    if (!jdk) blocked = "no JDK here";
    else (env.JAVA_HOME = jdk.home), (env.PATH = `${path.join(jdk.home, "bin")}:${env.PATH}`), (runtime = jdk);
    if (jdk && /^(mvn|gradle) /.test(project.steps[0].run) && !hasTool(project.steps[0].run.split(" ")[0])) blocked = `no ${project.steps[0].run.split(" ")[0]} here`;
  } else if (project.venv) {
    const py = findPython(project.version);
    const venv = path.join(clone, `.venv-${project.dir.replace(/\W+/g, "-") || "root"}`);
    if (!py || spawnSync(py.bin, ["-m", "venv", venv], { stdio: "ignore" }).status !== 0) blocked = "couldn't make a Python venv here";
    else {
      // The pip a venv starts with can be years old (Python 3.9's can't install a pyproject-only package in
      // editable mode). CI's setup-python has a current one, so match it.
      spawnSync(path.join(venv, "bin", "python"), ["-m", "pip", "install", "--quiet", "--upgrade", "pip"], { stdio: "ignore", timeout: 120_000 });
      (env.PATH = `${path.join(venv, "bin")}:${env.PATH}`), (env.VIRTUAL_ENV = venv), (runtime = py);
    }
  } else if (!hasTool(project.tool)) {
    // pnpm and yarn don't need a global install: a shim that runs them through npx works the same.
    if (["pnpm", "yarn"].includes(project.tool) && hasTool("npx")) {
      const bin = path.join(clone, `.shims-${project.tool}`);
      fs.mkdirSync(bin, { recursive: true });
      const spec = project.tool === "yarn" && project.pmVersion !== "1" ? "@yarnpkg/cli-dist" : `${project.tool}@${project.pmVersion || "latest"}`;
      fs.writeFileSync(path.join(bin, project.tool), `#!/bin/sh\nexec npx -y ${spec} "$@"\n`, { mode: 0o755 });
      env.PATH = `${bin}:${env.PATH}`;
    } else blocked = `${project.tool} isn't installed here`;
  }

  return project.steps.map((step) => {
    if (blocked) return { id: step.id, status: "not run", detail: blocked };
    const t0 = Date.now();
    const r = spawnSync("sh", ["-c", step.run], { cwd, env, encoding: "utf8", timeout: 15 * 60_000, maxBuffer: 64 * 1024 * 1024 });
    const ok = r.status === 0;
    const tail = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-25).join("\n") || r.error?.message || `exit ${r.status}`;
    if (!ok && step.id === "install") blocked = "install failed";
    // A failure under an older runtime than CI's might be this machine's, not the repo's.
    const status = ok ? "passed" : runtime?.older ? "unsure" : "failed";
    return { id: step.id, status, seconds: Math.round((Date.now() - t0) / 1000), ...(ok ? {} : { tail }), ...(runtime?.differs ? { detail: runtime.differs } : {}) };
  });
}

function runAll(projects) {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), "shipshape-ci-"));
  try {
    execFileSync("git", ["clone", "--quiet", "--no-hardlinks", repo, clone], { stdio: "ignore" });
    return projects.map((p) => runProject(p, clone));
  } finally {
    fs.rmSync(clone, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ write
const defaultBranch = () =>
  (sh("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]) ?? "").replace(/^origin\//, "") || sh("git", ["branch", "--show-current"]) || "main";
const slug = (sh("git", ["remote", "get-url", "origin"]) ?? "").match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1] ?? null;

const LABEL = { lint: "lint", typecheck: "type check", test: "test", build: "build" };
const listing = (words) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const capital = (s) => s[0].toUpperCase() + s.slice(1);
// Quote a YAML value when it could be read as something else (": ", " #", a leading special character).
const yamlStr = (v) => (/: |\s#|^[\s\-?:,[\]{}#&*!|>'"%@`]|\s$/.test(v) ? JSON.stringify(v) : v);

function workflowYaml(jobs, branch) {
  const body = jobs
    .map(({ project, steps }, i) => {
      const id = project.dir ? project.dir.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : jobs.length > 1 ? project.stack : "check";
      const what = capital(listing(steps.filter((s) => s.id !== "install").map((s) => (s.name === "Django system check" ? "Django check" : LABEL[s.id]))));
      const lines = [
        `  ${id || `job-${i + 1}`}:`,
        `    name: ${yamlStr(`${project.dir ? `${project.dir}: ` : ""}${what}`)}`,
        "    runs-on: ubuntu-latest",
        "    timeout-minutes: 15",
        ...(project.dir ? ["    defaults:", "      run:", `        working-directory: ${project.dir}`] : []),
        "    steps:",
        "      - uses: actions/checkout@v7",
        ...project.setup.map((l) => `      ${l}`),
        ...steps.flatMap((s) => [`      - name: ${yamlStr(s.name)}`, `        run: ${yamlStr(s.run)}`]),
      ];
      return lines.join("\n");
    })
    .join("\n\n");
  return `name: CI

on:
  push:
    branches: [${branch}]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
${body}
`;
}

// ------------------------------------------------------------------ main
const projects = detect();
const out = { ok: true, repo, head, existingWorkflows: workflows, projects };
const saved = path.join(repo, ".shipshape", "ci.json");

if (projects.length && flag("--run")) {
  out.results = runAll(projects);
  fs.mkdirSync(path.dirname(saved), { recursive: true });
  fs.writeFileSync(saved, JSON.stringify({ head, results: out.results }, null, 2));
}

if (projects.length && flag("--write")) {
  if (workflows.length || fs.existsSync(path.join(repo, WORKFLOW))) fail(`Not writing: the repo already has CI (${workflows.join(", ") || WORKFLOW}).`);
  let results = out.results;
  if (!results && fs.existsSync(saved)) {
    const prev = JSON.parse(fs.readFileSync(saved, "utf8"));
    if (prev.head === head && prev.results?.length === projects.length) results = prev.results;
    else out.warning = "The saved --run results are for another commit; writing every detected step. Run --run again to check them.";
  }
  out.dropped = [];
  out.unverified = [];
  const jobs = [];
  projects.forEach((project, i) => {
    const res = (id) => results?.[i]?.find((r) => r.id === id);
    const where = project.dir ? `${project.dir}: ` : "";
    // Keep steps that passed or couldn't be tried here; leave out the ones that failed.
    const steps = project.steps.filter((s) => res(s.id)?.status !== "failed");
    out.dropped.push(...project.steps.filter((s) => res(s.id)?.status === "failed").map((s) => where + s.name));
    out.unverified.push(...steps.filter((s) => !results || ["not run", "unsure"].includes(res(s.id)?.status)).map((s) => where + s.name));
    if (steps.some((s) => s.id !== "install") && (!project.steps.some((s) => s.id === "install") || steps.some((s) => s.id === "install"))) jobs.push({ project, steps });
  });
  if (!jobs.length) fail("Not writing: no check besides installing would run. CI that only installs isn't worth adding.");
  fs.mkdirSync(path.join(repo, ".github", "workflows"), { recursive: true });
  fs.writeFileSync(path.join(repo, WORKFLOW), workflowYaml(jobs, defaultBranch()));
  out.written = WORKFLOW;
  out.badge = slug ? `[![CI](https://github.com/${slug}/actions/workflows/ci.yml/badge.svg)](https://github.com/${slug}/actions/workflows/ci.yml)` : null;
}

if (asJson) {
  console.log(JSON.stringify(out, null, 2));
} else if (!projects.length) {
  console.log("No CI plan: found no Node, Python or Java project at the root or two folders down. Write .github/workflows/ci.yml by hand with the same rules: real commands only, no secrets.");
} else {
  if (workflows.length) console.log(`Already has CI: ${workflows.join(", ")}\n`);
  projects.forEach((p, i) => {
    console.log(`${p.dir || "(root)"}: ${p.stack}, ${p.packageManager}${p.lockfile ? `, ${p.lockfile}` : ", no lockfile"}`);
    for (const s of p.steps) {
      const r = out.results?.[i]?.find((x) => x.id === s.id);
      const mark = !r ? "·" : { passed: "✓", failed: "✗", unsure: "?" }[r.status] ?? "–";
      console.log(`  ${mark}  ${s.name.padEnd(20)} ${s.run}${r?.seconds !== undefined ? `  (${r.seconds}s)` : ""}${r?.status === "not run" ? `  (not run: ${r.detail})` : r?.status === "unsure" ? `  (failed, but ${r.detail})` : r?.detail ? `  (${r.detail})` : ""}`);
      if (r?.status === "failed" || r?.status === "unsure") console.log(r.tail.split("\n").map((l) => `       | ${l}`).join("\n"));
    }
  });
  if (out.warning) console.log(`\n${out.warning}`);
  if (out.written) {
    console.log(`\nWrote ${out.written}.${out.dropped.length ? ` Left out (failed here): ${out.dropped.join(", ")}.` : ""}${out.unverified.length ? ` Not checked here: ${out.unverified.join(", ")}.` : ""}`);
    if (out.badge) console.log(`Badge for the README:\n${out.badge}`);
  }
}
