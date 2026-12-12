// Runs the app being shown and drives its pages. Shared by capture.mjs (screenshots, recording) and film.mjs.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { scanText } from "./privacy.mjs";

// Elements hidden in every screenshot and recording: dev overlays plus anything
// listed in cfg.hide (sample-data banners, cookie notices).
const DEV_OVERLAYS = [
  "nextjs-portal", "#__next-build-watcher", "vite-error-overlay", // Next.js, Vite
  "#__vue-devtools-container__", "#vue-inspector-container", "#nuxt-devtools-container", // Vue, Nuxt
  "astro-dev-toolbar", "#svelte-inspector-host", ".tsqd-parent-container", // Astro, Svelte, TanStack Query
];

/** `result` collects `warnings` and `privacy` findings; `fail` prints a message and exits. */
export function createApp({ cfg, repoRoot, workDir, baseUrl, result, fail }) {
  // A path is joined to baseUrl (or the page's own baseUrl, for apps on several hosts); a full URL is used as is.
  const urlFor = (p, base = baseUrl) => (/^https?:\/\//.test(p) ? p : base.replace(/\/$/, "") + p);

  const hideCss = [...DEV_OVERLAYS, ...(cfg.hide ?? [])]
    .map((sel) => `${sel}{display:none!important}`)
    .join("\n");
  async function prepareContext(ctx) {
    await ctx.addInitScript((css) => {
      const add = () => {
        const st = document.createElement("style");
        st.textContent = css;
        document.documentElement.appendChild(st);
      };
      if (document.documentElement) add();
      else document.addEventListener("DOMContentLoaded", add);
    }, hideCss);
    return ctx;
  }

  // -------------------------------------------------------------- server

  async function startServer(start) {
    if (!start) return null;
    const port = start.port;
    if (await portInUse(port)) {
      fail(
        `Port ${port} is already in use. Something else is running there (maybe the real app with real data). ` +
          `Pick a free port in capture.json.`,
      );
    }
    const env = { ...process.env, ...start.env, PORT: String(port), BROWSER: "none" };
    const child = spawn(start.command, {
      cwd: path.resolve(repoRoot, start.cwd ?? "."),
      env,
      shell: true,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    const logFile = path.join(workDir, "server.log");
    fs.writeFileSync(logFile, "");
    const onData = (d) => {
      log += d;
      fs.appendFileSync(logFile, d);
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code, sig) => fs.appendFileSync(logFile, `\n[shipshape] server exited: code ${code} signal ${sig}\n`));
    const deadline = Date.now() + (start.timeoutMs ?? 120_000);
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        // Some dev servers detach and exit 0 (Astro does when it detects an AI agent). The server then
        // keeps running on the port, outside Shipshape's control, so say so instead of "exited early".
        if (child.exitCode === 0 && (await portInUse(port))) {
          fail(
            `"${start.command}" started the server in the background and exited, so Shipshape can't manage or stop it. ` +
              `It is still running on port ${port}: stop it (for Astro, \`astro dev stop\` or \`astro preview stop\`), then use a command that stays in the foreground ` +
              `(for Astro 7+, add --ignore-lock).\n${log.slice(-1000)}`,
          );
        }
        fail(`Server exited early:\n${log.slice(-2000)}`);
      }
      try {
        await fetch(baseUrl, { redirect: "manual" });
        return child;
      } catch {
        await sleep(500);
      }
    }
    stopServer(child);
    fail(`Server did not answer at ${baseUrl} in time:\n${log.slice(-2000)}`);
  }

  function stopServer(child) {
    if (!child || child.exitCode !== null) return;
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }

  // Check IPv4 and IPv6: some servers (Astro preview, Vite on newer Node) listen on ::1 only.
  async function portInUse(port) {
    const tryHost = (host) =>
      new Promise((resolve) => {
        const s = net.connect({ port, host });
        s.once("connect", () => (s.destroy(), resolve(true)));
        s.once("error", () => resolve(false));
      });
    return (await tryHost("127.0.0.1")) || (await tryHost("::1"));
  }

  // -------------------------------------------------------------- steps

  async function runStep(page, s) {
    if (s.if) {
      // Conditional steps, e.g. log in only when the login form is showing.
      const shown = await page.locator(s.if).first().isVisible({ timeout: 2000 }).catch(() => false);
      if (shown) for (const t of s.then ?? []) await runStep(page, t);
      return;
    }
    if (s.goto) await page.goto(urlFor(s.goto), { waitUntil: "networkidle", timeout: 90_000 });
    else if (s.wait) await page.waitForTimeout(s.wait);
    else if (s.click) await page.locator(s.click).first().click();
    else if (s.hover) await page.locator(s.hover).first().hover();
    else if (s.type) await page.locator(s.type[0]).first().pressSequentially(s.type[1], { delay: 60 });
    else if (s.select) await page.locator(s.select[0]).first().selectOption(s.select[1]);
    else if (s.fill) await page.locator(s.fill[0]).first().fill(s.fill[1]);
    else if (s.upload) await page.locator(s.upload[0]).first().setInputFiles(path.resolve(repoRoot, s.upload[1]));
    else if (s.press) await page.keyboard.press(s.press);
    else if (s.scroll !== undefined) await smoothScroll(page, s.scroll, s.duration ?? 1200);
    else if (s.scrollTo) {
      // Put the element near the top of the view (offset = px of space above it).
      await page.locator(s.scrollTo).first().evaluate((el, offset) => {
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "instant" });
      }, s.offset ?? 80);
    }
    if (s.after) await page.waitForTimeout(s.after);
  }

  async function smoothScroll(page, dy, ms) {
    const steps = Math.max(1, Math.round(ms / 16));
    await page.mouse.move(640, 400);
    // Total scroll offset of the page and every scrollable box under the mouse.
    const offset = () =>
      page.evaluate(() => {
        let total = window.scrollY;
        for (let el = document.elementFromPoint(640, 400); el; el = el.parentElement) total += el.scrollTop;
        return total;
      });
    const before = await offset().catch(() => null);
    for (let i = 0; i < steps; i++) {
      await page.mouse.wheel(0, dy / steps);
      await page.waitForTimeout(16);
    }
    const after = await offset().catch(() => null);
    if (before !== null && after !== null && Math.abs(after - before) < 5) {
      result.warnings.push(`A scroll of ${dy}px on ${page.url()} didn't move the page (it may be too short). The demo shows a still frame there: drop that step.`);
    }
  }

  /** Personal data in what the page shows (see privacy.mjs). cfg.privacy.allow lists text that's fine to show. */
  async function scanPage(page, where) {
    const text = (await page.innerText("body").catch(() => "")) ?? "";
    for (const f of scanText(text, cfg.privacy?.allow ?? [])) {
      if (!result.privacy.some((x) => x.kind === f.kind && x.match === f.match)) result.privacy.push({ where, ...f });
    }
  }

  return { urlFor, prepareContext, startServer, stopServer, runStep, scanPage };
}

export function findFfmpeg() {
  for (const c of ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    try {
      execFileSync(c, ["-version"], { stdio: "ignore" });
      return c;
    } catch {}
  }
  return null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
