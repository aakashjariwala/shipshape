#!/usr/bin/env node
// Repo health check: README quality, GitHub metadata, hygiene and a secrets scan
// (working tree and full git history). Prints JSON with a 0–100 score.
//
//   node check.mjs [repoDir]
//
// Read-only: it never changes the repo or GitHub.

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const repo = path.resolve(process.argv[2] ?? ".");
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64e6 });
  } catch {
    return null;
  }
};
const exists = (f) => fs.existsSync(path.join(repo, f));
const read = (f) => (exists(f) ? fs.readFileSync(path.join(repo, f), "utf8") : "");

if (sh("git", ["rev-parse", "--is-inside-work-tree"])?.trim() !== "true") {
  console.error("shipshape check: not a git repo");
  process.exit(1);
}

const tracked = (sh("git", ["ls-files"]) ?? "").split("\n").filter(Boolean);
// Installed dependencies (node_modules, Python virtualenvs, vendor/): never scanned, but committing them is flagged.
const VENDORED = /(^|\/)(node_modules|bower_components|site-packages|\.?venv|vendor)\//;
const checks = [];
const later = []; // not scored: things that only apply once the repo is public
const add = (id, label, weight, pass, detail = "") => checks.push({ id, label, weight, pass: Boolean(pass), detail });

// ------------------------------------------------------------ README
const readmeFile = tracked.find((f) => /^readme\.md$/i.test(f)) ?? (exists("README.md") ? "README.md" : null);
const readme = readmeFile ? read(readmeFile) : "";
const boilerplate =
  /bootstrapped with \[?`?create-(next|react|vite)-app/i.test(readme) ||
  /This template provides a minimal setup/i.test(readme);
const readmeLines = readme.split("\n").filter((l) => l.trim()).length;
add("readme", "Has a README", 5, readme.length > 0);
add("readme-real", "README isn't framework boilerplate", 5, readme.length > 0 && !boilerplate, boilerplate ? "Still the create-*-app template" : "");
add("readme-depth", "README explains the project (30+ lines)", 5, readmeLines >= 30, `${readmeLines} non-empty lines`);
add("readme-visuals", "README shows screenshots or a demo GIF", 10, /!\[[^\]]*\]\([^)]+\.(png|jpe?g|gif|webp|svg)\)|<img\s/i.test(readme));
add("readme-run", "README says how to run it", 5, /```(bash|sh|shell|console)?\s*\n[^`]*(npm|npx|pnpm|yarn|bun|node|deno|pip|uv|python3?|cargo|go|make|docker|\.?\/?mvnw?|\.?\/?gradlew?|java|javac|dotnet|ruby|bundle|rails|php|composer|swift|flutter)\b/i.test(readme) || /`(npm|pnpm|yarn|bun) (run )?(dev|start|install)`/.test(readme));

// ------------------------------------------------------------ GitHub metadata
// Read the repo `origin` points to. Plain `gh repo view` follows gh's default remote, which in a copy of a
// team project is often the team's original repo (an `upstream` marked gh-resolved=base).
const originSlug = (sh("git", ["remote", "get-url", "origin"]) ?? "").trim().match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1];
const ghRaw = sh("gh", ["repo", "view", ...(originSlug ? [originSlug] : []), "--json", "description,repositoryTopics,homepageUrl,visibility,usesCustomOpenGraphImage,nameWithOwner"]);
const gh = ghRaw ? JSON.parse(ghRaw) : null;
// Without gh the GitHub checks aren't scored at all, so say why instead of quietly scoring fewer things.
const github = gh
  ? "checked"
  : !sh("gh", ["--version"])
    ? "skipped: gh isn't installed"
    : !(sh("git", ["remote", "-v"]) ?? "").includes("github.com")
      ? "skipped: no GitHub remote"
      : "skipped: gh couldn't read the repo (run `gh auth login`)";
if (gh) {
  const topics = (gh.repositoryTopics ?? []).map((t) => t.name ?? t.topic?.name ?? t);
  add("gh-description", "GitHub description set", 5, gh.description?.trim());
  add("gh-topics", "3+ GitHub topics", 5, topics.length >= 3, topics.join(", "));
  // Only sites and apps have a live link; a CLI, library or skill doesn't need one.
  const deps = (() => { try { const p = JSON.parse(read("package.json") || "{}"); return Object.keys({ ...p.dependencies, ...p.devDependencies }); } catch { return []; } })();
  const isWebApp = deps.some((d) => /^(next|vite|react-scripts|astro|nuxt|@sveltejs\/kit|@remix-run\/\w+|gatsby|@angular\/core|vue)$/.test(d)) || exists("index.html");
  add("gh-homepage", "Live link in the repo's About box", 5, gh.homepageUrl?.trim() || !isWebApp, gh.homepageUrl || (isWebApp ? "" : "not a web app"));
  // GitHub only offers the social preview upload on public repos.
  if (gh.visibility === "PUBLIC") add("gh-social", "Custom social preview image", 5, gh.usesCustomOpenGraphImage);
  else if (!gh.usesCustomOpenGraphImage) later.push("Upload a social preview image (Settings → General) once the repo is public; GitHub hides that setting on private repos");
}

// ------------------------------------------------------------ hygiene
// Config the app reads from the environment. Standard ones (NODE_ENV, PATH…) and template folders don't count.
// Standard variables plus the built-ins Vite and Astro put on import.meta.env, which nobody sets by hand.
const STD_ENV = /^(NODE_ENV|PATH|HOME|CI|PORT|TZ|PWD|SHELL|USER|TMPDIR|LANG|DEBUG|NEXT_RUNTIME|VERCEL(_\w+)?|BASE_URL|MODE|DEV|PROD|SSR|SITE|ASSETS_PREFIX)$/;
const envNames = (src) => [
  ...[...src.matchAll(/process\.env\.([A-Za-z_]\w*)|process\.env\[["']([A-Za-z_]\w*)["']\]|import\.meta\.env\.([A-Za-z_]\w*)|os\.environ(?:\.get)?\(?\[?["']([A-Za-z_]\w*)|getenv\(["']([A-Za-z_]\w*)/g)].map((m) => m.slice(1).find(Boolean)),
  // SvelteKit: names imported from $env/static/(private|public), or env.NAME in a file that imports env from $env/dynamic.
  ...[...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']\$env\/static\/(?:private|public)["']/g)].flatMap((m) => m[1].split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)),
  ...(/["']\$env\/dynamic\/(?:private|public)["']/.test(src) ? [...src.matchAll(/\benv\.([A-Z_][A-Z0-9_]*)/g)].map((m) => m[1]) : []),
];
// Tests and fixtures don't count either: they often set env vars for the code under test.
const NOT_APP_CODE = /node_modules|(^|\/)(templates?|tests?|__tests__|fixtures?)\/|\.(test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$/;
const usesEnv = tracked.some((f) => /\.(m?[jt]sx?|py|rb|go)$/.test(f) && !NOT_APP_CODE.test(f) && !VENDORED.test(f) && envNames(read(f)).some((n) => !STD_ENV.test(n)));
const envExample = tracked.find((f) => /(^|\/)\.env\.(example|sample|template)$/.test(f));
add("license", "Has a LICENSE", 5, tracked.some((f) => /^(licen[sc]e|copying)(\.|$)/i.test(f)));
add("env-example", "Env vars documented in .env.example", 5, !usesEnv || envExample, usesEnv ? (envExample ?? "uses env vars, no example file") : "no env vars used");
const gitignore = read(".gitignore");
add("gitignore-env", ".gitignore keeps .env files out", 10, /^\.env/m.test(gitignore) || /^\*\.env|^\.env\*/m.test(gitignore) || !usesEnv);

const secretFileRe = /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]+)?|.*\.pem|.*\.p12|.*\.key|id_rsa|id_ed25519|credentials\.json|service-?account.*\.json|.*\.local\.sql)$/i;
const secretFiles = tracked.filter((f) => secretFileRe.test(f) && !VENDORED.test(f));
const vendoredDirs = [...new Set(tracked.filter((f) => VENDORED.test(f)).map((f) => f.slice(0, f.search(VENDORED) + f.match(VENDORED)[0].length).replace(/\/$/, "")))];
add("no-vendored", "No installed dependencies committed", 5, vendoredDirs.length === 0, vendoredDirs.slice(0, 5).join(", ") + (vendoredDirs.length > 5 ? ` (+${vendoredDirs.length - 5} more)` : ""));
add("no-secret-files", "No secret files committed", 15, secretFiles.length === 0, secretFiles.join(", "));

// ------------------------------------------------------------ secrets scan (history)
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
  ["Hard-coded secret", /\b[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PRIVATE_KEY|API_KEY)[A-Z0-9_]*\s*[:=]\s*["']?(?!process|import|os\.|\$\{|<|your|xxx|changeme|example)[A-Za-z0-9/+_.-]{16,}/],
];
const skipFile = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|\.min\.js|\.map|\.snap|\.svg)$/;
const findings = new Map();

function jwtRole(token) {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).role ?? null;
  } catch {
    return null;
  }
}

await new Promise((resolve) => {
  const git = spawn("git", ["log", "-p", "--all", "--no-color", "--no-ext-diff", "-U0", "--format=commit %h %ad", "--date=short"], { cwd: repo });
  const rl = readline.createInterface({ input: git.stdout, crlfDelay: Infinity });
  let commit = "";
  let file = "";
  rl.on("line", (line) => {
    if (line.startsWith("commit ")) return void (commit = line.slice(7));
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
      if (kind === "JWT") {
        const role = jwtRole(m[0]);
        if (role === "anon") (label = "Supabase anon key"), (severity = "low");
        else if (role === "service_role") label = "Supabase service-role key";
      }
      const key = `${label}:${m[0]}`;
      if (!findings.has(key)) {
        findings.set(key, { kind: label, severity, file, commit, preview: m[0].slice(0, 10) + "…", inCurrentTree: false, _match: m[0] });
      }
    }
  });
  rl.on("close", resolve);
});

// Is each finding still in the current files, or only in history?
for (const f of findings.values()) {
  f.inCurrentTree = tracked.includes(f.file) && read(f.file).includes(f._match);
  delete f._match;
}
const secrets = [...findings.values()];
const serious = secrets.filter((s) => s.severity === "high");
add("no-secrets", "No secrets in code or git history", 20, serious.length === 0, serious.map((s) => `${s.kind} in ${s.file} (${s.commit})`).join("; "));

// ------------------------------------------------------------ personal data hints (not scored)
const emailRe = /[A-Za-z0-9._%+-]+@(gmail|yahoo|outlook|hotmail|icloud|me)\.com/g;
const personal = [];
for (const f of tracked) {
  if (skipFile.test(f) || /node_modules|\.(png|jpe?g|gif|webp|ico|woff2?|pdf|mp4)$/i.test(f)) continue;
  const emails = new Set(read(f).match(emailRe) ?? []);
  if (emails.size) personal.push({ file: f, emails: [...emails].slice(0, 3) });
}
const bigData = tracked.filter((f) => /\.(json|csv|sqlite|db)$/i.test(f) && !/package(-lock)?\.json|tsconfig|components\.json|\.eslintrc|vercel\.json|manifest/i.test(f) && fs.existsSync(path.join(repo, f)) && fs.statSync(path.join(repo, f)).size > 20_000);

// ------------------------------------------------------------ score + output
const total = checks.reduce((a, c) => a + c.weight, 0);
const got = checks.filter((c) => c.pass).reduce((a, c) => a + c.weight, 0);
const score = Math.round((got / total) * 100);
const safeToPublish = serious.length === 0 && secretFiles.length === 0;

console.log(
  JSON.stringify(
    {
      repo: gh?.nameWithOwner ?? path.basename(repo),
      visibility: gh?.visibility ?? "unknown",
      score,
      github,
      safeToPublish,
      checks,
      later,
      secrets,
      personalDataHints: { emailsInFiles: personal, largeDataFiles: bigData },
    },
    null,
    2,
  ),
);
