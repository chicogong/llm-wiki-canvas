import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const root = process.cwd();
const fixture = path.join(root, ".lwc", "screenshots-fixture");
const vault = path.join(fixture, "atlas-wiki");
const draft = path.join(fixture, "draft");
const proposal = path.join(vault, ".lwc", "proposals", "proposal-abcdef123456.json");
const assetsDir = path.join(root, "docs", "assets");
const port = Number(process.env.LWC_SCREENSHOT_PORT ?? "4177");
const baseUrl = `http://127.0.0.1:${port}`;

async function waitForServer(url, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  mkdirSync(assetsDir, { recursive: true });
  rmSync(fixture, { recursive: true, force: true });
  mkdirSync(fixture, { recursive: true });
  cpSync(path.join(root, "examples", "atlas-wiki"), vault, { recursive: true });
  cpSync(path.join(root, "examples", "proposal-draft"), draft, { recursive: true });

  writeFileSync(
    path.join(vault, "concepts", "Workbench Guide.md"),
    [
      "---",
      "title: Workbench Guide",
      "kind: concept",
      "tags: [workbench, markdown, review]",
      "summary: Interactive local Markdown reading, two-step proposal approval, and ACP agent collaboration.",
      "---",
      "",
      "# Workbench Guide",
      "",
      "Inspect [[Human Review]] and [[Source Provenance]] directly in the local Markdown reader, or press `⌘K` to jump across pages.",
      "",
      "- [x] Local Markdown preview with clickable `[[wikilink]]` navigation",
      "- [x] Two-step `proposed → reviewed → applied` governance with SHA-256 verification",
      "- [x] Dark mode, resizable inspector, and zero-dependency syntax highlighting",
      "",
      "```ts",
      "// Export bounded context before asking an agent to draft changes",
      "const budget = { maxPages: 8, maxWords: 2000, verified: true };",
      "export function reviewGate(hash: string): boolean {",
      '  return hash.length === 64 && budget.verified;',
      "}",
      "```",
      "",
      "> Markdown remains the single source of truth; every graph and Canvas view is a deterministic projection.",
      "",
    ].join("\n"),
    "utf8",
  );

  const created = spawnSync(
    process.execPath,
    ["dist/index.js", "proposal", "create", vault, "--from", draft, "--summary", "Add reviewed architecture note with source provenance", "--created-at", "2026-12-10T00:00:00.000Z", "--output", proposal],
    { cwd: root, encoding: "utf8" },
  );
  if (created.status !== 0) throw new Error(created.stderr || created.stdout);

  const server = spawn(process.execPath, ["dist/index.js", "serve", vault, "--port", String(port), "--no-watch"], { cwd: root, stdio: "pipe" });
  const cleanup = () => { server.kill("SIGTERM"); rmSync(fixture, { recursive: true, force: true }); };
  process.on("SIGINT", () => { cleanup(); process.exit(130); });
  process.on("SIGTERM", () => { cleanup(); process.exit(143); });

  let browser;
  try {
    await waitForServer(`${baseUrl}/graph.json`);
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "light" });
    const page = await context.newPage();

    // 1. Light: Map + Markdown Reader
    await page.goto(`${baseUrl}/?live=1`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    await page.locator(".page-jump select").selectOption({ label: "Workbench Guide" });
    await page.waitForTimeout(350);
    await page.getByRole("tab", { name: /Read Page|阅读正文/i }).click();
    await page.waitForSelector('[data-testid="markdown-reader"]');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(assetsDir, "workbench-map-markdown.png") });
    await page.screenshot({ path: path.join(assetsDir, "atlas-viewer.png") });

    // 2. Social preview (1280x640)
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(root, "public", "social-preview.png") });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(350);

    // 3. Dark mode + Cmd+K Command Palette
    await page.getByTestId("theme-toggle-btn").click();
    await page.waitForTimeout(350);
    await page.getByTestId("cmd-toggle-btn").click();
    await page.waitForSelector('[data-testid="command-palette"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(assetsDir, "workbench-dark-cmdk.png") });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // 4. Changes two-step review bar
    await page.getByTestId("theme-toggle-btn").click();
    await page.waitForTimeout(250);
    await page.goto(`${baseUrl}/?live=1&view=changes`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="local-decision-bar"]');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(assetsDir, "workbench-changes-review.png") });

    // 5. ACP Trace Drawer (dark mode)
    await page.goto(`${baseUrl}/?live=1`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.getByTestId("theme-toggle-btn").click();
    await page.getByTestId("acp-toggle-btn").click();
    await page.waitForSelector('[data-testid="acp-drawer"]');
    const demoBtn = page.locator(".acp-demo-btn");
    if (await demoBtn.count()) {
      await demoBtn.click();
      await page.waitForTimeout(350);
    }
    await page.screenshot({ path: path.join(assetsDir, "workbench-acp-drawer.png") });

    // 6. Chinese UI screenshot
    await page.getByTestId("theme-toggle-btn").click();
    await page.goto(`${baseUrl}/?live=1&lang=zh-CN`, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(assetsDir, "agent-trends-zh.png") });

    await context.close();
    console.log("Done: captured 6 screenshots.");
  } finally {
    await browser?.close();
    cleanup();
  }
}
main().catch((err) => { console.error(err); process.exit(1); });
