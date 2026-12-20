#!/usr/bin/env node
// Repo check: a safety gate (secrets in the code and the full git history, secret files, .gitignore,
// committed dependencies) and a 0–100 quality score in five areas of 20 points. The script measures
// what it can (about 60 points). The rest are judgment calls that Claude grades against the guides in
// REVIEW below and passes back with --review; until then `score` is null and `reviewTodo` lists them.
//
//   node check.mjs [repoDir] [--review review.json] [--github-json github.json]
//
// review.json:  { "first.pitch": { "points": 3, "why": "evidence", "fix": "what would earn the rest" }, … }
//               "_gradedBy": "a separate agent" | "the same session" says who graded; it comes back as `gradedBy`.
// github.json:  `gh repo view` fields plus ciConclusion, to score without gh (tests, offline replays).
//
// Read-only: it never changes the repo or GitHub.

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const repo = path.resolve(argv.find((a, i) => !a.startsWith("--") && !["--review", "--github-json"].includes(argv[i - 1])) ?? ".");
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64e6 });
  } catch {
    return null;
  }
};
const exists = (f) => fs.existsSync(path.join(repo, f));
const read = (f) => (exists(f) ? fs.readFileSync(path.join(repo, f), "utf8") : "");
const readJson = (f) => JSON.parse(fs.readFileSync(path.resolve(f), "utf8"));

if (sh("git", ["rev-parse", "--is-inside-work-tree"])?.trim() !== "true") {
  console.error("shipshape check: not a git repo");
  process.exit(1);
}

const tracked = (sh("git", ["ls-files"]) ?? "").split("\n").filter(Boolean);
// Installed dependencies (node_modules, Python virtualenvs, vendor/): never scanned, but committing them is flagged.
const VENDORED = /(^|\/)(node_modules|bower_components|site-packages|\.?venv|vendor)\//;
const later = []; // not scored: things that only apply once the repo is public

// ------------------------------------------------------------ scoring model
const AREAS = [
  ["first", "First impression"],
  ["shows", "Shows the work"],
  ["run", "Easy to run"],
  ["eng", "Engineering"],
  ["depth", "Depth"],
];
const items = [];
// points: a number, or null when the item doesn't apply to this repo (it then leaves the area's total).
const measure = (area, id, label, max, points, detail, fix) =>
  items.push({ area, id: `${area}.${id}`, label, kind: "measured", max, points: points === null ? null : Math.max(0, Math.min(max, points)), detail: detail ?? "", fix });

// Judgment calls. Each guide gives the top, middle and bottom of the scale so grades stay consistent.
const REVIEW = [
  ["first", "pitch", "The first line or two say what it is and who it's for", 5,
    "5: a stranger knows what it does and why they'd care within 10 seconds. 3: says what it is but not why it matters, or leads with the stack. 0–1: missing, vague, or a template line."],
  ["first", "look", "The top of the README looks finished", 4,
    "4: title, one-line pitch, a visual and a few useful links, like a product page. 2: fine but plain, or cluttered with badges. 0: raw notes or a wall of text."],
  ["shows", "quality", "Screenshots show real features with believable data", 5,
    "5: every image shows a feature in use, with sample data that looks real, nothing broken. 3: some images are empty states, cropped badly or repeat each other. 0: no images, or they show errors, placeholders or personal data."],
  ["shows", "features", "Features are explained by what they do for the user", 3,
    "3: each feature is a short, specific sentence next to the image that shows it. 1–2: a bare list of features, or tech terms instead of outcomes. 0: none."],
  ["run", "works", "Following only the README gets it running", 7,
    "7: it started from the README alone. 4: it needed small guesses, like a missing step or an unlisted env var. 1: it needed reading the code. 0: it couldn't be started. If nobody tried, grade what the README covers and say so in `why`."],
  ["eng", "code", "The code is easy to find your way around", 3,
    "3: clear folders and names, no leftover template or dead files, no giant files. 1–2: works but messy in places. 0: hard to follow."],
  ["depth", "decisions", "Explains the main decisions and tradeoffs", 5,
    "5: says why this approach or stack, what was hard and how it was solved. 2–3: a stack list with a little reasoning. 0: none."],
  ["depth", "honest", "Honest about status, limits and what's next", 3,
    "3: says what works, what doesn't yet and what's planned. 1: a vague 'more coming'. 0: none."],
  ["depth", "context", "Gives the context a reader needs", 4,
    "4: who it's for, who built which parts (credits teammates), how to reach out or contribute. 2: some of that. 0: none."],
];
const reviewItems = REVIEW.map(([area, id, label, max, guide]) => ({ area, id: `${area}.${id}`, label, kind: "review", max, guide }));

// ------------------------------------------------------------ README
const readmeFile = tracked.find((f) => /^readme(\.md|\.markdown)?$/i.test(f)) ?? (exists("README.md") ? "README.md" : null);
const readme = (readmeFile ? read(readmeFile) : "").replace(/<!--[\s\S]*?-->/g, "");
const boilerplate =
  /bootstrapped with \[?`?create-(next|react|vite)-app/i.test(readme) ||
  /This template provides a minimal setup/i.test(readme);
const real = readme.trim().length > 0 && !boilerplate;
const lines = readme.split("\n");
const nonEmpty = lines.filter((l) => l.trim());
const headings = lines.filter((l) => /^#{1,4}\s/.test(l)).map((l) => l.replace(/^#+\s*/, ""));
const hasHeading = (re) => real && headings.some((h) => re.test(h));

// Images and videos, in order, with their alt text and line. Badges and tiny icons don't count.
const BADGE = /shields\.io|badgen|badge\.svg|\/badges?\/|travis-ci|codecov\.io\/.*\.svg|circleci\.com\/.*\.svg|github\.com\/.*\/workflows\/.*\.svg/i;
const media = [];
lines.forEach((l, i) => {
  for (const m of l.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)/g)) media.push({ alt: m[1], src: m[2], line: i });
  for (const m of l.matchAll(/<(img|video|source)\b[^>]*>/gi)) {
    const src = m[0].match(/\bsrc=["']([^"']+)/i)?.[1];
    const width = Number(m[0].match(/\bwidth=["']?(\d+)(?![\d%])/i)?.[1] ?? 999); // "49%" isn't 49 px
    if (src && width >= 60) media.push({ alt: m[0].match(/\balt=["']([^"']*)/i)?.[1] ?? "", src, line: i, video: m[1].toLowerCase() !== "img" });
  }
  // GitHub turns a bare user-attachments link on its own line into a video player.
  if (/^\s*https:\/\/github\.com\/(user-attachments\/assets|[^/\s]+\/[^/\s]+\/assets\/\d+)\/\S+\s*$/.test(l)) media.push({ alt: "video", src: l.trim(), line: i, video: true });
});
// Sponsor and tool logos (an .svg with a one-word alt) aren't screenshots either.
const shots = real ? media.filter((m) => !BADGE.test(m.src) && !/logo|icon|avatar|favicon|opencollective/i.test(m.src) && !(/\.svg(\?|$)/i.test(m.src) && m.alt.trim().split(/\s+/).length <= 1)) : [];
const nonEmptyLineOf = (i) => lines.slice(0, i + 1).filter((l) => l.trim()).length;
const firstShot = shots[0];
// An animated WebP says so in its header ("ANIM"); a still one is just a screenshot.
const animatedWebp = (src) => {
  if (!/\.webp$/i.test(src) || /^[a-z]+:/i.test(src)) return false;
  try {
    const fd = fs.openSync(path.join(repo, src.replace(/^\//, "")), "r"), head = Buffer.alloc(256);
    fs.readSync(fd, head, 0, 256, 0);
    fs.closeSync(fd);
    return head.includes("ANIM");
  } catch {
    return false;
  }
};
const demo = shots.some((m) => m.video || /\.(gif|mp4|webm|mov)(\?|$)/i.test(m.src) || animatedWebp(m.src)) || (real && /youtu\.?be|loom\.com|vimeo\.com/i.test(readme));
const diagram = real && (/```mermaid/.test(readme) || shots.some((m) => /architect|diagram|flow|overview/i.test(m.src + " " + m.alt)));

// ------------------------------------------------------------ GitHub
// Read the repo `origin` points to. Plain `gh repo view` follows gh's default remote, which in a copy of a
// team project is often the team's original repo (an `upstream` marked gh-resolved=base).
const originSlug = (sh("git", ["remote", "get-url", "origin"]) ?? "").trim().match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1];
let gh = null;
if (flag("--github-json")) gh = readJson(flag("--github-json"));
else {
  const raw = sh("gh", ["repo", "view", ...(originSlug ? [originSlug] : []), "--json", "description,repositoryTopics,homepageUrl,visibility,usesCustomOpenGraphImage,nameWithOwner,latestRelease,defaultBranchRef"]);
  if (raw) {
    gh = JSON.parse(raw);
    const runs = sh("gh", ["run", "list", "-R", gh.nameWithOwner, "--branch", gh.defaultBranchRef?.name ?? "main", "--status", "completed", "--limit", "1", "--json", "conclusion"]);
    gh.ciConclusion = runs ? (JSON.parse(runs)[0]?.conclusion ?? null) : null;
  }
}
// Without gh the GitHub items aren't scored at all, so say why instead of quietly scoring fewer things.
const github = gh
  ? "checked"
  : !sh("gh", ["--version"])
    ? "skipped: gh isn't installed"
    : !(sh("git", ["remote", "-v"]) ?? "").includes("github.com")
      ? "skipped: no GitHub remote"
      : "skipped: gh couldn't read the repo (run `gh auth login`)";
const pkg = (() => { try { return JSON.parse(read("package.json") || "{}"); } catch { return {}; } })();
const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
// Libraries (published packages with no app or command to run) are shown with code, not screenshots,
// so the visual items score usage examples instead and the demo and diagram items don't apply.
const py = read("pyproject.toml") + read("setup.py") + read("setup.cfg");
const isCli = Boolean(pkg.bin) || /\[project\.scripts\]|\[tool\.poetry\.scripts\]|console_scripts/.test(py);
const APP_RUNTIME = /^(next|astro|nuxt|@sveltejs\/kit|@remix-run\/\w+|gatsby|react-scripts|electron|expo|react-native)$/;
const isLibrary = !isCli && !exists("index.html") && (
  (!pkg.private && Boolean(pkg.exports || pkg.main || pkg.module) && !Object.keys(pkg.dependencies ?? {}).some((d) => APP_RUNTIME.test(d)) && !deps.some((d) => /^(electron|expo|react-native)$/.test(d))) ||
  (!read("package.json") && /\[build-system\]|setup\(/.test(py) && !/django|flask|fastapi|streamlit|gradio|dash\b/i.test(py + read("requirements.txt"))));
const kind = isLibrary ? "library" : isCli ? "cli" : null;
const isWebApp = deps.some((d) => /^(next|vite|react-scripts|astro|nuxt|@sveltejs\/kit|@remix-run\/\w+|gatsby|@angular\/core|vue)$/.test(d)) || exists("index.html") ||
  /flask|django|rails|laravel|spring-boot|express/i.test(read("requirements.txt") + read("Gemfile") + read("composer.json") + read("pom.xml") + deps.join(" "));
const repoKind = kind ?? (deps.some((d) => /^(expo|react-native)$/.test(d)) ? "mobile app" : isWebApp ? "web app" : "other");
if (isLibrary) {
  const q = reviewItems.find((r) => r.id === "shows.quality");
  q.label = "Code examples show real use and run as written";
  q.guide = "5: examples cover the main uses with realistic values, and they run as written. 3: examples exist but are toy snippets or skip the common cases. 0: no examples, or they don't run.";
}

// ------------------------------------------------------------ 1. First impression (20)
const topics = (gh?.repositoryTopics ?? []).map((t) => t.name ?? t.topic?.name ?? t);
measure("first", "description", "GitHub description set", 2, gh ? (gh.description?.trim() ? 2 : 0) : null, gh?.description ?? "",
  "Add a one-line description in the repo's About box: what it does, not the stack.");
measure("first", "topics", "3+ GitHub topics", 2, gh ? (topics.length >= 3 ? 2 : topics.length ? 1 : 0) : null, topics.join(", "),
  "Add 3–6 topics (the framework, the database, what kind of app it is) so it shows up in GitHub search.");
measure("first", "live", "Live link in the About box", 2, gh && isWebApp && !isLibrary ? (gh.homepageUrl?.trim() ? 2 : 0) : null, gh?.homepageUrl ?? (isWebApp ? "" : "not a web app"),
  "Deploy it (Vercel, Netlify or a free tier) and put the URL in the About box. A link people can click beats any screenshot.");
if (gh?.visibility === "PUBLIC") measure("first", "social", "Custom social preview image", 2, gh.usesCustomOpenGraphImage ? 2 : 0, "",
  "Upload a social preview (Settings → General → Social preview) so shared links show the app, not a grey card.");
else if (gh && !gh.usesCustomOpenGraphImage) later.push("Upload a social preview image (Settings → General) once the repo is public; GitHub hides that setting on private repos");
const topLine = firstShot ? nonEmptyLineOf(firstShot.line) : null;
// Code blocks in the README, with the non-empty line each starts on. Shell blocks are install and run steps, not usage.
const codeBlocks = [];
lines.forEach((l, i) => { const m = l.match(/^\s*```(\w*)/); if (m && lines.slice(0, i).filter((x) => /^\s*```/.test(x)).length % 2 === 0) codeBlocks.push({ lang: m[1].toLowerCase(), line: i }); });
const usage = real ? codeBlocks.filter((b) => !/^(bash|sh|shell|console|zsh|text|txt|mermaid|diff|)$/.test(b.lang)) : [];
if (isLibrary) {
  const top = usage[0] ? nonEmptyLineOf(usage[0].line) : null;
  measure("first", "visual", "A code example near the top", 3, top === null ? 0 : top <= 25 ? 3 : top <= 60 ? 1 : 0,
    top === null ? "no code examples" : `first example on non-empty line ${top}`,
    "Put a 5–10 line example that runs right under the pitch, so people see how it's used before they read the API.");
} else measure("first", "visual", "A screenshot or demo near the top", 3, !firstShot ? 0 : topLine <= 15 ? 3 : topLine <= 40 ? 1 : 0,
  firstShot ? `first image on non-empty line ${topLine}` : real ? "no images" : "no real README",
  "Put the best screenshot or the demo GIF right under the title, so people see the app before they read.");

// ------------------------------------------------------------ 2. Shows the work (20)
if (isLibrary) measure("shows", "images", "Usage examples", 5, [0, 2, 4, 4, 5][Math.min(usage.length, 4)], `${usage.length} code example${usage.length === 1 ? "" : "s"}`,
  "Show the 3–5 main uses as short code examples, each with what it returns or prints.");
else measure("shows", "images", "Screenshots of the app", 5, [0, 2, 4, 4, 5][Math.min(shots.length, 4)], `${shots.length} image${shots.length === 1 ? "" : "s"} (badges and logos not counted)`,
  "Add screenshots of the 3–5 things it does, one per feature, on desktop and phone if it's a web app.");
measure("shows", "demo", "A demo GIF or video", 3, isLibrary && !demo ? null : demo ? 3 : 0, isLibrary && !demo ? "not expected for a library" : "",
  "Record a 10–15 second GIF of the main flow. It shows what screenshots can't: that it works.");
const withAlt = shots.filter((m) => m.alt.trim().length >= 12 && !/^(image|screenshot|demo|video|img)\b\s*\d*$/i.test(m.alt.trim()));
measure("shows", "alt", "Images have descriptive alt text", 2, shots.length ? Math.round((2 * withAlt.length) / shots.length) : null, `${withAlt.length} of ${shots.length}`,
  "Give every image alt text that says what it shows (\"Spending by category for March\"), for screen readers and for when images don't load.");
measure("shows", "diagram", "An architecture diagram", 2, isLibrary && !diagram ? null : diagram ? 2 : 0, isLibrary && !diagram ? "not expected for a library" : "",
  "Add a small Mermaid diagram of the real parts (browser, API, database, outside services) and how data moves between them.");

// ------------------------------------------------------------ 3. Easy to run (20)
const runBlock = /```(bash|sh|shell|console|zsh)?\s*\n[^`]*(npm|npx|pnpm|yarn|bun|node|deno|pip|uv|poetry|python3?|cargo|go|make|docker|\.?\/?mvnw?|\.?\/?gradlew?|java|javac|dotnet|ruby|bundle|rails|php|composer|swift|flutter)\b/i.test(readme) ||
  /`(npm|pnpm|yarn|bun) (run )?(dev|start|install)`/.test(readme);
measure("run", "commands", "Copy-paste commands to run it", 3, real && runBlock ? 3 : 0, "",
  "Add a \"Run it locally\" section with the exact commands in a code block: clone, install, set env, start.");
measure("run", "prereqs", "Says what you need first", 2, real && /prerequisites|requirements|requires|you('ll)? need|needs? node|node(\.js)?\s*(v?\d{2}|\d{2}\+|>=)|python\s*3\.\d+|java\s*\d+|jdk|go\s*1\.\d+|ruby\s*\d|docker/i.test(readme) ? 2 : 0, "",
  "List what has to be installed first, with versions (\"Node 20+, pnpm 9, a Supabase project\").");

// Config the app reads from the environment. Standard ones (NODE_ENV, PATH…) and template folders don't count.
// Standard variables, the built-ins Vite and Astro put on import.meta.env, and tooling ones (Playwright, CI).
const STD_ENV = /^(NODE_ENV|PATH|HOME|CI|PORT|TZ|PWD|SHELL|USER|TMPDIR|LANG|DEBUG|NEXT_RUNTIME|VERCEL(_\w+)?|BASE_URL|MODE|DEV|PROD|SSR|SITE|ASSETS_PREFIX|PLAYWRIGHT\w*|PUPPETEER\w*|GITHUB_\w+|RUNNER_\w+|npm_\w+)$/;
const envNames = (src) => [
  ...[...src.matchAll(/process\.env\.([A-Za-z_]\w*)|process\.env\[["']([A-Za-z_]\w*)["']\]|import\.meta\.env\.([A-Za-z_]\w*)|os\.environ(?:\.get)?\(?\[?["']([A-Za-z_]\w*)|getenv\(["']([A-Za-z_]\w*)/g)].map((m) => m.slice(1).find(Boolean)),
  // SvelteKit: names imported from $env/static/(private|public), or env.NAME in a file that imports env from $env/dynamic.
  ...[...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']\$env\/static\/(?:private|public)["']/g)].flatMap((m) => m[1].split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)),
  ...(/["']\$env\/dynamic\/(?:private|public)["']/.test(src) ? [...src.matchAll(/\benv\.([A-Z_][A-Z0-9_]*)/g)].map((m) => m[1]) : []),
];
// Tests, fixtures and docs tooling don't count either: they often set env vars for the code under test.
const NOT_APP_CODE = /node_modules|(^|\/)(templates?|tests?|__tests__|fixtures?|docs)\/|\.(test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$/;
// Spring reads them in its config files: ${DB_PASSWORD} or ${DB_PASSWORD:default} in application.properties / .yml.
// Lowercase names with dots (${spring.datasource.url}) are other properties, not the environment.
const springEnv = tracked.filter((f) => /(^|\/)application(-[\w.]+)?\.(properties|ya?ml)$/.test(f) && !NOT_APP_CODE.test(f) && !VENDORED.test(f))
  .flatMap((f) => [...read(f).matchAll(/\$\{([A-Z][A-Z0-9_]*)(?::[^}]*)?\}/g)].map((m) => m[1]));
const appEnv = [...new Set([...tracked.filter((f) => /\.(m?[jt]sx?|svelte|vue|astro|py|rb|go|java|kt)$/.test(f) && !NOT_APP_CODE.test(f) && !VENDORED.test(f)).flatMap((f) => envNames(read(f))), ...springEnv].filter((n) => n && !STD_ENV.test(n)))];
const usesEnv = appEnv.length > 0;
// An env file that only sets what a bundler ships to the browser anyway (VITE_, NEXT_PUBLIC_…) or harmless
// flags isn't secret, and it documents the variables like an example file does.
const PUBLIC_ENV = /^(VITE|NEXT_PUBLIC|PUBLIC|REACT_APP|EXPO_PUBLIC|GATSBY|NUXT_PUBLIC|VUE_APP)_/;
const envEntries = (f) => [...read(f).matchAll(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*["']?([^"'\n]*)/gm)].map((m) => [m[1], m[2].trim()]);
// Templates often commit a .env of placeholders so the app starts right after cloning. A value is harmless when
// it's a flag or number, a URL with no credentials in it, or (for a name that sounds secret) an obvious placeholder.
const SECRET_NAME = /SECRET|PASSWORD|PASSWD|TOKEN|KEY|CREDENTIAL|PRIVATE|AUTH/i;
const PLACEHOLDER = /^(my|your|change|replace|insert|put|enter|add)[-_ ]|change[-_ ]?me|example|placeholder|dummy|^(x+|\*+|\.\.\.|<[^>]*>|\[[^\]]*\]|todo|tbd|none|null|secret)$/i;
const harmlessValue = (k, v) => !/:\/\/[^/\s]*:[^/\s]*@/.test(v) && (
  /^(true|false|yes|no|on|off|\d+(\.\d+)?|development|production|preview|staging|test|debug|info|warn|error|)$/i.test(v) ||
  PLACEHOLDER.test(v) ||
  (!SECRET_NAME.test(k) && (/^https?:\/\/[^\s@?]+$/i.test(v) || /^[a-z]+([-_. ][a-z]+){0,5}$/i.test(v))));
const publicEnvFile = (f) => /(^|\/)\.env/.test(f) && envEntries(f).length > 0 &&
  envEntries(f).every(([k, v]) => PUBLIC_ENV.test(k) || STD_ENV.test(k) || harmlessValue(k, v));
const envExample = tracked.find((f) => /(^|\/)\.env\.(example|sample|template)$|(^|\/)example\.env$/.test(f)) ?? tracked.find((f) => /(^|\/)\.env\.\w+$/.test(f) && publicEnvFile(f));
const envInReadme = appEnv.filter((n) => readme.includes(n));
measure("run", "env", "Env vars documented", 4, usesEnv ? (envExample ? 2 : 0) + (envInReadme.length >= appEnv.length / 2 ? 2 : envInReadme.length ? 1 : 0) : null,
  usesEnv ? `${appEnv.length} used; ${envExample ?? "no example file"}; ${envInReadme.length} named in the README` : "no env vars used",
  "Add a .env.example with every variable the code reads (names and comments, no values) and a table in the README saying what each is for.");
const lockfiles = /^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock)$/;
const hasManifest = tracked.some((f) => /^(package\.json|pyproject\.toml|Pipfile|Cargo\.toml|go\.mod|Gemfile|composer\.json)$/.test(f));
measure("run", "lockfile", "Dependencies pinned with a lockfile", 2, hasManifest ? (tracked.some((f) => lockfiles.test(f)) ? 2 : 0) : null, "",
  "Commit the lockfile so everyone installs the same versions.");
const sampleData = real && /sample data|demo data|seed|mock data|demo mode|sample mode|fake data|made-up data|example data|test account/i.test(readme);
measure("run", "sample", "Runs with sample or demo data", 2, sampleData || !usesEnv ? 2 : 0, usesEnv ? "" : "needs no keys",
  "Give it a way to run without your accounts: a seed script or a sample mode, and say so in the README.");

// ------------------------------------------------------------ 4. Engineering (20)
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(tests?|__tests__|spec)\/.+\.(py|[cm]?[jt]sx?|go|rb|java|kt|php|rs)$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$|Tests?\.(java|kt|cs|swift)$/;
// Django puts an app's tests in one tests.py. Its empty starter files don't count.
const djangoTests = (f) => /(^|\/)tests\.py$/.test(f) && /^\s*(async\s+)?def test/m.test(read(f));
// JUnit finds tests by annotation, so the file can have any name (a class project's Tester.java).
const junitTests = (f) => /\.(java|kt)$/.test(f) && /^\s*@Test\b/m.test(read(f));
const tests = tracked.filter((f) => (TEST_FILE.test(f) || djangoTests(f) || junitTests(f)) && !VENDORED.test(f) && !/fixtures?\//.test(f));
measure("eng", "tests", "Automated tests", 4, tests.length >= 10 ? 4 : tests.length >= 3 ? 3 : tests.length ? 2 : 0, `${tests.length} test file${tests.length === 1 ? "" : "s"}`,
  "Add tests for the logic that matters most (the calculations, the data layer), then a few more each time something breaks.");
const ci = tracked.some((f) => /^\.github\/workflows\/.+\.ya?ml$|^\.gitlab-ci\.yml$|^\.circleci\/|^azure-pipelines\.yml$/.test(f));
measure("eng", "ci", "CI runs on every change", 3, ci ? 3 : 0, "",
  "Add a GitHub Actions workflow that installs, type-checks, lints and runs the tests on every push and PR.");
measure("eng", "ci-green", "CI passes on the default branch", 2, gh ? (gh.ciConclusion === "success" ? 2 : 0) : null, gh ? (gh.ciConclusion ?? (ci ? "no finished runs" : "no CI")) : "",
  "Get the default branch's CI green and keep it green; a red badge reads worse than none.");
const strictTs = /"strict"\s*:\s*true/.test(read("tsconfig.json"));
const lint = tracked.some((f) => /(^|\/)(\.eslintrc(\.\w+)?|eslint\.config\.[cm]?[jt]s|biome\.jsonc?|\.prettierrc(\.\w+)?|prettier\.config\.[cm]?js|ruff\.toml|\.flake8|\.pylintrc|\.golangci\.ya?ml|\.rubocop\.yml|checkstyle\.xml|\.editorconfig)$/.test(f)) ||
  /\b(lint|ruff|flake8|eslint|biome)\b/.test(JSON.stringify(pkg.scripts ?? {}) + read("pyproject.toml"));
measure("eng", "lint", "Type checking and a linter", 2, (strictTs || /mypy|pyright/.test(read("pyproject.toml")) ? 1 : 0) + (lint ? 1 : 0),
  [strictTs && "strict TypeScript", lint && "linter"].filter(Boolean).join(", ") || "neither",
  "Turn on strict type checking and add a linter with a script to run it.");
const commitCount = Number(sh("git", ["rev-list", "--count", "HEAD"]) ?? 0);
const subjects = (sh("git", ["log", "-50", "--no-merges", "--format=%s"]) ?? "").split("\n").filter(Boolean);
const GENERIC = /^(initial commit|first commit|init|update[sd]?|fix(es|ed)?|wip|changes?|commit|test(ing)?|stuff|misc|cleanup|tweaks?|minor|edits?|\.+|-+|asdf|save|done|progress|update readme(\.md)?|merge\b.*)\.?$/i;
const meaningful = subjects.filter((s) => s.trim().split(/\s+/).length >= 3 && !GENERIC.test(s.trim()));
const share = subjects.length ? meaningful.length / subjects.length : 0;
measure("eng", "history", "A real commit history", 4, (commitCount >= 20 ? 2 : commitCount >= 5 ? 1 : 0) + (share >= 0.8 ? 2 : share >= 0.5 ? 1 : 0),
  `${commitCount} commit${commitCount === 1 ? "" : "s"}, ${Math.round(share * 100)}% with descriptive messages`,
  "Commit in small steps with messages that say what changed and why. A history of \"update\" or one giant commit reads as copied.");
measure("eng", "license", "Has a license", 2, tracked.some((f) => /^(licen[sc]e|copying)(\.|$)/i.test(f)) ? 2 : 0, "",
  "Add a LICENSE (MIT is the usual choice for portfolio work; ask teammates first on shared projects).");

// ------------------------------------------------------------ 5. Depth (20)
measure("depth", "why", "Says why it exists", 2, hasHeading(/\bwhy\b|motivation|background|about|the problem|story|purpose/i) ? 2 : 0, "",
  "Add a short \"Why\" section: the problem it solves and why you built it.");
// Bigger projects keep this on a docs site; a link to it counts.
const docsLink = real && /\]\((https?:\/\/[^)]*\bdocs?\b[^)]*|[^)]*\/docs\/[^)]*)\)|href=["'][^"']*\bdocs?\b/i.test(readme);
measure("depth", "how", "Explains how it works", 2, hasHeading(/how it works|architecture|design|under the hood|technical|tech stack|stack|internals|how .* built/i) || docsLink ? 2 : 0, docsLink ? "links to docs" : "",
  "Add a \"How it works\" section: the main parts, where data lives, anything clever.");
const changelog = tracked.some((f) => /^(changelog|changes|history|releases)(\.md)?$/i.test(f)) || Boolean(gh?.latestRelease);
measure("depth", "releases", "A changelog or releases", 2, changelog ? 2 : 0, gh?.latestRelease?.tagName ?? "",
  "Keep a CHANGELOG.md or tag releases on GitHub, so people can see it's maintained and what changed.");
measure("depth", "next", "Status, limits or roadmap", 2, hasHeading(/roadmap|limit(ation)?s?\b|known issues|caveats|todo|what's next|next steps|future|status|not yet|faq/i) ? 2 : 0, "",
  "Add a short section on what doesn't work yet and what's next. It reads as confidence, not weakness.");

// ------------------------------------------------------------ safety (a gate, not points)
const gitignore = read(".gitignore");
const gitignoreOk = /^\/?\.env/m.test(gitignore) || /^\*\.env|^\.env\*/m.test(gitignore) || !usesEnv;
const secretFileRe = /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]+)?|.*\.pem|.*\.p12|.*\.key|id_rsa|id_ed25519|credentials\.json|service-?account.*\.json|.*\.local\.sql)$/i;
// Test certificates, example keys in docs and placeholders in translations are usually on purpose: they're
// reported as "possible" for a look, but don't block publishing.
const LOW_RISK = /(^|\/)(tests?|__tests__|spec|fixtures?|examples?|docs?|i18n|locales?|lang)\/|\.mdx?$/i;
const secretFiles = tracked.filter((f) => secretFileRe.test(f) && !VENDORED.test(f) && !publicEnvFile(f) && !LOW_RISK.test(f));
const vendoredDirs = [...new Set(tracked.filter((f) => VENDORED.test(f)).map((f) => f.slice(0, f.search(VENDORED) + f.match(VENDORED)[0].length).replace(/\/$/, "")))];

// Secrets scan over the full history.
const patterns = [
  ["Anthropic key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI key", /\bsk-(?!ant-)(proj-)?[A-Za-z0-9_-]{32,}/],
  ["Stripe live key", /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Private key", /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["Mapbox token", /\b[ps]k\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  // A mailbox login written into the code: JavaMail's PasswordAuthentication, or smtplib's login with a Gmail app password.
  ["Email account password", /\bPasswordAuthentication\(\s*"[^"\s]+@[^"\s]+"\s*,\s*"(?!your|xxx|changeme|example|password")[^"\s]{8,}"|\.login\(\s*["'][^"'\s]+@gmail\.com["']\s*,\s*["'](?:[a-z]{16}|(?:[a-z]{4} ){3}[a-z]{4})["']/],
  ["Hard-coded secret", /\b[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PRIVATE_KEY|API_KEY)[A-Z0-9_]*\s*[:=]\s*["']?(?!process|import|os\.|\$\{|<|your|xxx|changeme|example)[A-Za-z0-9/+_.-]{16,}/],
];
const skipFile = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|\.min\.js|\.map|\.snap|\.svg)$/;
const findings = new Map();
const jwtRole = (token) => {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).role ?? null;
  } catch {
    return null;
  }
};
// Every branch is scanned, since all of them are public when the repo is. Findings say when they're not on this one.
const onHead = new Set((sh("git", ["rev-list", "HEAD"]) ?? "").split("\n"));
await new Promise((resolve) => {
  const git = spawn("git", ["log", "-p", "--all", "--no-color", "--no-ext-diff", "-U0", "--format=commit %H %h %ad", "--date=short"], { cwd: repo });
  const rl = readline.createInterface({ input: git.stdout, crlfDelay: Infinity });
  let commit = "";
  let here = true;
  let file = "";
  rl.on("line", (line) => {
    if (line.startsWith("commit ")) {
      const [full, ...rest] = line.slice(7).split(" ");
      (here = onHead.has(full)), (commit = rest.join(" "));
      return;
    }
    if (line.startsWith("+++ ")) return void (file = line.replace(/^\+\+\+ (b\/)?/, ""));
    if (!line.startsWith("+") || line.startsWith("+++") || skipFile.test(file) || VENDORED.test(file)) return;
    const text = line.slice(1, 2001);
    for (const [kind, re] of patterns) {
      const m = text.match(re);
      if (!m) continue;
      let label = kind;
      let severity = kind === "Hard-coded secret" ? "possible" : "high";
      // Public Mapbox tokens (pk.) are meant for browser code, but GitHub's push protection still blocks
      // a push that adds a file containing one, so they're worth knowing about before delivering.
      if (kind === "Mapbox token" && m[0].startsWith("pk.")) (label = "Mapbox public token"), (severity = "low");
      // Firebase and Maps keys live in browser code by design; they're locked down by referrer, not secrecy.
      if (kind === "Google API key" && (/\b(VITE|NEXT_PUBLIC|PUBLIC|REACT_APP|EXPO_PUBLIC|GATSBY|NUXT_PUBLIC|VUE_APP)_\w*|firebase/i.test(text) || /firebase/i.test(file)))
        (label = "Google API key (browser)"), (severity = "low");
      if (kind === "AWS access key" && m[0].endsWith("EXAMPLE")) continue; // AWS's documented placeholder
      // A key header with nothing after it in the same string is a placeholder or a format check, not a key.
      if (kind === "Private key" && (/placeholder|startsWith|includes\(|indexOf/i.test(text) || /^["'`<]/.test(text.slice(m.index + m[0].length)))) severity = "possible";
      if (kind === "JWT") {
        const role = jwtRole(m[0]);
        if (role === "anon") (label = "Supabase anon key"), (severity = "low");
        else if (role === "service_role") label = "Supabase service-role key";
      }
      if (severity === "high" && LOW_RISK.test(file)) (label += " (in tests or docs)"), (severity = "possible");
      const key = `${label}:${m[0]}`;
      if (!findings.has(key) || (here && findings.get(key).otherBranch)) findings.set(key, { kind: label, severity, file, commit, preview: m[0].slice(0, 10) + "…", inCurrentTree: false, otherBranch: !here, _match: m[0] });
    }
  });
  rl.on("close", resolve);
});
for (const f of findings.values()) {
  f.inCurrentTree = tracked.includes(f.file) && read(f.file).includes(f._match);
  delete f._match;
}
const secrets = [
  ...findings.values(),
  ...tracked.filter((f) => secretFileRe.test(f) && LOW_RISK.test(f) && !VENDORED.test(f) && !publicEnvFile(f) && !/\.env\.(example|sample|template)$/.test(f))
    .map((f) => ({ kind: "Key or env file (in tests or docs)", severity: "possible", file: f, commit: null, preview: "", inCurrentTree: true })),
];
const serious = secrets.filter((s) => s.severity === "high");
const safeToPublish = serious.length === 0 && secretFiles.length === 0;
const safety = {
  pass: safeToPublish && gitignoreOk && vendoredDirs.length === 0,
  issues: [
    serious.length && { id: "secrets", label: "Secrets in the code or git history", detail: serious.map((s) => `${s.kind} in ${s.file} (${s.commit}${s.otherBranch ? ", on another branch" : ""})`).join("; "), fix: "Rotate each key first, then remove it from history (git filter-repo) before the repo goes public." },
    secretFiles.length && { id: "secret-files", label: "Secret files committed", detail: secretFiles.join(", "), fix: "Remove them, add them to .gitignore, and rotate anything they held." },
    !gitignoreOk && { id: "gitignore-env", label: ".gitignore doesn't keep .env files out", detail: "", fix: "Add `.env*` and `!.env.example` to .gitignore." },
    vendoredDirs.length && { id: "vendored", label: "Installed dependencies committed", detail: vendoredDirs.slice(0, 5).join(", ") + (vendoredDirs.length > 5 ? ` (+${vendoredDirs.length - 5} more)` : ""), fix: "Remove them from git (git rm -r --cached) and add the folder to .gitignore." },
  ].filter(Boolean),
};

// ------------------------------------------------------------ personal data hints (not scored)
const emailRe = /[A-Za-z0-9._%+-]+@(gmail|yahoo|outlook|hotmail|icloud|me)\.com/g;
const personal = [];
for (const f of tracked) {
  if (skipFile.test(f) || /node_modules|\.(png|jpe?g|gif|webp|ico|woff2?|pdf|mp4)$/i.test(f)) continue;
  const emails = new Set(read(f).match(emailRe) ?? []);
  if (emails.size) personal.push({ file: f, emails: [...emails].slice(0, 3) });
}
const bigData = tracked.filter((f) => /\.(json|csv|sqlite|db)$/i.test(f) && !/package(-lock)?\.json|tsconfig|components\.json|\.eslintrc|vercel\.json|manifest/i.test(f) && fs.existsSync(path.join(repo, f)) && fs.statSync(path.join(repo, f)).size > 20_000);

// ------------------------------------------------------------ review, score, advice
const review = flag("--review") ? readJson(flag("--review")) : null;
const reviewTodo = [];
for (const r of reviewItems) {
  const got = review?.[r.id];
  if (got && Number.isFinite(got.points)) items.push({ ...r, points: Math.max(0, Math.min(r.max, got.points)), detail: got.why ?? "", fix: got.fix ?? r.guide });
  else {
    reviewTodo.push({ id: r.id, label: r.label, max: r.max, guide: r.guide });
    items.push({ ...r, points: undefined, detail: "not reviewed yet", fix: r.guide });
  }
}
const round1 = (n) => Math.round(n * 10) / 10;
const areas = AREAS.map(([id, label]) => {
  const mine = items.filter((i) => i.area === id && i.points !== null);
  const max = mine.reduce((a, i) => a + i.max, 0);
  const scale = max ? 20 / max : 0;
  const measured = mine.filter((i) => i.kind === "measured");
  const reviewed = mine.every((i) => i.points !== undefined);
  return {
    id, label,
    score: reviewed ? round1(mine.reduce((a, i) => a + i.points, 0) * scale) : null,
    measured: { points: measured.reduce((a, i) => a + i.points, 0), max: measured.reduce((a, i) => a + i.max, 0) },
    scale,
    items: items.filter((i) => i.area === id).map(({ area, guide, ...rest }) => rest),
  };
});
const complete = reviewTodo.length === 0;
let score = complete ? Math.round(areas.reduce((a, x) => a + x.score, 0)) : null;
const cappedBy = score !== null && !safeToPublish && score > 40 ? "secrets" : null;
const uncapped = cappedBy ? score : null; // what it scores once the secrets are dealt with
if (cappedBy) score = 40;

// The three changes worth the most points, after anything unsafe.
const advice = [
  ...safety.issues.map((i) => ({ area: "safety", label: i.label, gain: null, fix: i.fix })),
  ...areas
    .flatMap((a) => a.items.filter((i) => i.points !== null && i.points !== undefined && i.points < i.max).map((i) => ({ area: a.label, label: i.label, gain: round1((i.max - i.points) * a.scale), fix: i.fix })))
    .sort((x, y) => y.gain - x.gain)
    .slice(0, 3),
];

// How this repo compares with the pinned benchmark repos, area by area.
const bench = (() => {
  try { return JSON.parse(fs.readFileSync(new URL("../benchmarks.json", import.meta.url), "utf8")); } catch { return null; }
})();
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const benchmarks = bench && complete
  ? {
      note: "Strong personal projects are polished solo repos; best in class is the ceiling. See benchmarks.json.",
      overall: { you: score, strongPersonal: median(bench.repos.filter((r) => r.tier === "personal").map((r) => r.score)), bestInClass: Math.max(...bench.repos.filter((r) => r.tier === "best").map((r) => r.score)) },
      areas: areas.map((a) => {
        const best = bench.repos.filter((r) => r.tier === "best").sort((x, y) => y.areas[a.id] - x.areas[a.id])[0];
        return { area: a.label, you: a.score, strongPersonal: median(bench.repos.filter((r) => r.tier === "personal").map((r) => r.areas[a.id])), bestInClass: best?.areas[a.id], bestRepo: best?.repo };
      }),
    }
  : null;

const measuredTotal = areas.reduce((a, x) => a + x.measured.points, 0);
const measuredMax = areas.reduce((a, x) => a + x.measured.max, 0);
console.log(
  JSON.stringify(
    {
      repo: gh?.nameWithOwner ?? path.basename(repo),
      visibility: gh?.visibility ?? "unknown",
      kind: repoKind,
      score,
      about: "How well the repo presents itself to someone who lands on it: the README, the visuals, how easy it is to run, and the engineering a visitor can see. It doesn't rate the software itself.",
      ...(review && { gradedBy: typeof review._gradedBy === "string" ? review._gradedBy : "not stated" }),
      cappedBy,
      ...(cappedBy && { scoreWithoutCap: uncapped }),
      measured: { points: measuredTotal, max: measuredMax },
      github,
      safeToPublish,
      safety,
      areas: areas.map(({ scale, ...a }) => a),
      reviewTodo,
      advice,
      benchmarks,
      later,
      secrets,
      personalDataHints: { emailsInFiles: personal, largeDataFiles: bigData },
    },
    null,
    2,
  ),
);
