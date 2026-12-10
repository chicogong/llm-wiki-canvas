import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { access, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fg from "fast-glob";
import { buildGraph, decideLocalProposal, promoteLocalDraft, readDraftInbox, readProposalInbox, readVaultMarkdownPage, type DraftInbox, type LocalProposalAction, type ProposalInbox, type WikiGraph } from "../core/index.js";
import { isLwcAcpProviderId, LwcAcpBridge, type LwcAcpProviderId } from "../core/acp-bridge.js";

const IGNORED_MARKDOWN = [
  ".git/**", ".lwc/**", ".agents/**", ".claude/**", ".qoder/**", "node_modules/**",
  "**/AGENTS.md", "**/CLAUDE.md",
];

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export interface WikiServerOptions {
  root: string;
  host?: string;
  port?: number;
  watch?: boolean;
  pollInterval?: number;
  viewerDirectory?: string;
  log?: (message: string) => void;
}

export interface WikiServer {
  url: string;
  port: number;
  rebuild: () => Promise<WikiGraph>;
  refreshInbox: () => Promise<ProposalInbox>;
  refreshDrafts: () => Promise<DraftInbox>;
  close: () => Promise<void>;
}

async function resolveViewerDirectory(override?: string): Promise<string> {
  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
  const candidates = override ? [path.resolve(override)] : [
    path.resolve(moduleDirectory, "../../viewer-dist"),
    path.resolve(moduleDirectory, "../viewer-dist"),
  ];
  for (const candidate of candidates) {
    try {
      await access(path.join(candidate, "index.html"));
      return candidate;
    } catch {
      // Try the next layout: source execution and packed CLI resolve differently.
    }
  }
  throw new Error("Workbench assets were not found. Run pnpm build or reinstall the package.");
}

async function markdownFingerprint(root: string): Promise<string> {
  const files = await fg(["**/*.md"], { cwd: root, onlyFiles: true, dot: false, ignore: IGNORED_MARKDOWN });
  const entries = await Promise.all(files.sort().map(async (relative) => {
    const info = await stat(path.join(root, relative));
    return `${relative}:${info.size}:${info.mtimeMs}`;
  }));
  return entries.join("|");
}

async function proposalFingerprint(root: string): Promise<string> {
  const files = await fg([".lwc/proposals/**/*.json"], { cwd: root, onlyFiles: true, dot: false, followSymbolicLinks: false });
  const entries = await Promise.all(files.sort().map(async (relative) => {
    const info = await stat(path.join(root, relative));
    return `${relative}:${info.size}:${info.mtimeMs}`;
  }));
  return entries.join("|");
}

async function draftFingerprint(root: string): Promise<string> {
  const files = await fg([".lwc/drafts/**/*"], { cwd: root, onlyFiles: true, dot: true, followSymbolicLinks: false });
  const entries = await Promise.all(files.sort().map(async (relative) => {
    const info = await stat(path.join(root, relative));
    return `${relative}:${info.size}:${info.mtimeMs}`;
  }));
  return entries.join("|");
}

function securityHeaders(): Record<string, string> {
  return {
    "Content-Security-Policy": "default-src 'self'; connect-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
}

function isAllowedLocalOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1" || parsed.hostname === "[::1]";
  } catch {
    return false;
  }
}

async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 262_144) throw new Error("Request body too large");
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Request body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

export async function startWikiServer(options: WikiServerOptions): Promise<WikiServer> {
  const root = path.resolve(options.root);
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 4173;
  const watch = options.watch ?? true;
  const pollInterval = options.pollInterval ?? 500;
  const log = options.log ?? console.log;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid port: ${port}`);
  if (!Number.isFinite(pollInterval) || pollInterval < 25) throw new Error(`Invalid poll interval: ${pollInterval}`);

  const viewerDirectory = await resolveViewerDirectory(options.viewerDirectory);
  let currentGraph = await buildGraph(root);
  let currentInbox = await readProposalInbox(root);
  let currentDrafts = await readDraftInbox(root);
  let fingerprint = await markdownFingerprint(root);
  let inboxFingerprint = await proposalFingerprint(root);
  let draftsFingerprint = await draftFingerprint(root);
  let rebuilding = false;
  let closed = false;
  let mutationChain: Promise<unknown> = Promise.resolve();
  const withMutationLock = <T>(task: () => Promise<T>): Promise<T> => {
    const next = mutationChain.then(task, task);
    mutationChain = next.then(() => undefined, () => undefined);
    return next;
  };
  const eventClients = new Set<ServerResponse>();
  const acpClients = new Set<ServerResponse>();
  const acpBridge = new LwcAcpBridge(root);

  const broadcastAcp = (payload: unknown): void => {
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of acpClients) {
      try {
        client.write(frame);
      } catch {
        acpClients.delete(client);
      }
    }
  };

  const unsubscribeAcp = acpBridge.subscribe((ev) => {
    broadcastAcp(ev);
    if (ev.type === "connected" || ev.type === "complete" || ev.type === "stopped" || ev.type === "error") {
      broadcastAcp({ type: "bridge-status", status: acpBridge.getStatus() });
    }
  });

  const rebuild = async (): Promise<WikiGraph> => {
    const next = await buildGraph(root);
    currentGraph = next;
    for (const client of eventClients) client.write(`event: graph\ndata: ${next.generatedAt}\n\n`);
    return next;
  };

  const refreshInbox = async (): Promise<ProposalInbox> => {
    const next = await readProposalInbox(root);
    currentInbox = next;
    for (const client of eventClients) client.write(`event: proposals\ndata: ${new Date().toISOString()}\n\n`);
    return next;
  };

  const refreshDrafts = async (): Promise<DraftInbox> => {
    const next = await readDraftInbox(root);
    currentDrafts = next;
    for (const client of eventClients) client.write(`event: drafts\ndata: ${new Date().toISOString()}\n\n`);
    return next;
  };

  const sendJson = (response: ServerResponse, statusCode: number, data: unknown, method = "GET"): void => {
    const body = `${JSON.stringify(data)}\n`;
    response.writeHead(statusCode, {
      "Content-Type": CONTENT_TYPES[".json"],
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(body),
      ...securityHeaders(),
    });
    response.end(method === "HEAD" ? undefined : body);
  };

  const server = createServer(async (request, response) => {
    try {
      const method = request.method ?? "GET";
      const requestUrl = new URL(request.url ?? "/", `http://${host}`);

      if (requestUrl.pathname.startsWith("/__lwc/acp/")) {
        if (requestUrl.pathname === "/__lwc/acp/status" && (method === "GET" || method === "HEAD")) {
          sendJson(response, 200, acpBridge.getStatus(), method);
          return;
        }
        if (requestUrl.pathname === "/__lwc/acp/stream" && (method === "GET" || method === "HEAD")) {
          response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", ...securityHeaders() });
          if (method === "HEAD") {
            response.end();
            return;
          }
          response.write(`data: ${JSON.stringify({ type: "bridge-status", status: acpBridge.getStatus() })}\n\n`);
          for (const item of acpBridge.getHistory()) {
            response.write(`data: ${JSON.stringify(item)}\n\n`);
          }
          acpClients.add(response);
          request.on("close", () => acpClients.delete(response));
          return;
        }
        if (method !== "POST") {
          response.writeHead(405, { Allow: "GET, HEAD, POST", ...securityHeaders() }).end();
          return;
        }
        if (!isAllowedLocalOrigin(request)) {
          sendJson(response, 403, { error: "Cross-origin ACP requests are blocked" });
          return;
        }
        try {
          const body = await readJsonBody(request);
          if (requestUrl.pathname === "/__lwc/acp/connect") {
            const provider: LwcAcpProviderId = isLwcAcpProviderId(body.provider) ? body.provider : "opencode";
            const status = await acpBridge.connect(provider);
            broadcastAcp({ type: "bridge-status", status });
            sendJson(response, 200, status);
            return;
          }
          if (requestUrl.pathname === "/__lwc/acp/prompt") {
            const prompt = typeof body.prompt === "string" ? body.prompt : "";
            const focusPath = typeof body.focusPath === "string" ? body.focusPath : undefined;
            const provider: LwcAcpProviderId = isLwcAcpProviderId(body.provider) ? body.provider : "opencode";
            const current = acpBridge.getStatus();
            if (!current.connected || current.provider !== provider) {
              const status = await acpBridge.connect(provider);
              broadcastAcp({ type: "bridge-status", status });
            }
            const result = await acpBridge.prompt(prompt, focusPath);
            sendJson(response, 200, result);
            return;
          }
          if (requestUrl.pathname === "/__lwc/acp/cancel") {
            const ok = await acpBridge.cancel();
            sendJson(response, 200, { ok });
            return;
          }
          if (requestUrl.pathname === "/__lwc/acp/stop") {
            await acpBridge.stop();
            broadcastAcp({ type: "bridge-status", status: acpBridge.getStatus() });
            sendJson(response, 200, { ok: true });
            return;
          }
          sendJson(response, 404, { error: "Unknown ACP endpoint" });
        } catch (err) {
          sendJson(response, 400, { error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }

      if (requestUrl.pathname === "/__lwc/proposals/decide") {
        if (method !== "POST") {
          response.writeHead(405, { Allow: "POST", ...securityHeaders() }).end();
          return;
        }
        if (!isAllowedLocalOrigin(request)) {
          sendJson(response, 403, { error: "Cross-origin proposal mutations are blocked" });
          return;
        }
        try {
          const body = await readJsonBody(request);
          const file = typeof body.file === "string" ? body.file : "";
          const action = body.action as LocalProposalAction;
          const confirmation = typeof body.confirmation === "string" ? body.confirmation : "";
          const reviewer = typeof body.reviewer === "string" ? body.reviewer : undefined;
          const note = typeof body.note === "string" ? body.note : undefined;
          const reason = typeof body.reason === "string" ? body.reason : undefined;
          const result = await withMutationLock(async () => {
            const decided = await decideLocalProposal(root, file, { action, confirmation, reviewer, note, reason });
            if (decided.appliedPaths.length > 0) {
              fingerprint = await markdownFingerprint(root);
              await rebuild();
            }
            inboxFingerprint = await proposalFingerprint(root);
            await refreshInbox();
            return decided;
          });
          sendJson(response, 200, result);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const status = /changed|hash|conflict/i.test(msg) ? 409 : 400;
          sendJson(response, status, { error: msg });
        }
        return;
      }

      if (requestUrl.pathname === "/__lwc/drafts/promote") {
        if (method !== "POST") {
          response.writeHead(405, { Allow: "POST", ...securityHeaders() }).end();
          return;
        }
        if (!isAllowedLocalOrigin(request)) {
          sendJson(response, 403, { error: "Cross-origin draft mutations are blocked" });
          return;
        }
        try {
          const body = await readJsonBody(request);
          const file = typeof body.file === "string" ? body.file : "";
          const summary = typeof body.summary === "string" ? body.summary : "";
          const result = await withMutationLock(async () => {
            const promoted = await promoteLocalDraft(root, file, summary);
            draftsFingerprint = await draftFingerprint(root);
            inboxFingerprint = await proposalFingerprint(root);
            await Promise.all([refreshDrafts(), refreshInbox()]);
            return promoted;
          });
          sendJson(response, 200, result);
        } catch (err) {
          sendJson(response, 400, { error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }

      if (method !== "GET" && method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD", ...securityHeaders() }).end();
        return;
      }
      if (requestUrl.pathname === "/__lwc/page") {
        const pagePath = requestUrl.searchParams.get("path") ?? "";
        try {
          const page = await readVaultMarkdownPage(root, pagePath);
          sendJson(response, 200, page, method);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          sendJson(response, msg.startsWith("Page not found") ? 404 : 400, { error: msg }, method);
        }
        return;
      }
      if (requestUrl.pathname === "/" && !requestUrl.searchParams.has("live")) {
        response.writeHead(302, { Location: "/?live=1", "Cache-Control": "no-store", ...securityHeaders() }).end();
        return;
      }
      if (requestUrl.pathname === "/graph.json") {
        const body = `${JSON.stringify(currentGraph)}\n`;
        response.writeHead(200, { "Content-Type": CONTENT_TYPES[".json"], "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body), ...securityHeaders() });
        response.end(method === "HEAD" ? undefined : body);
        return;
      }
      if (requestUrl.pathname === "/__lwc/proposals") {
        const body = `${JSON.stringify(currentInbox)}\n`;
        response.writeHead(200, { "Content-Type": CONTENT_TYPES[".json"], "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body), ...securityHeaders() });
        response.end(method === "HEAD" ? undefined : body);
        return;
      }
      if (requestUrl.pathname === "/__lwc/drafts") {
        const body = `${JSON.stringify(currentDrafts)}\n`;
        response.writeHead(200, { "Content-Type": CONTENT_TYPES[".json"], "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body), ...securityHeaders() });
        response.end(method === "HEAD" ? undefined : body);
        return;
      }
      if (requestUrl.pathname === "/__lwc/status") {
        const body = `${JSON.stringify({ live: true, watching: watch, generatedAt: currentGraph.generatedAt, stats: currentGraph.stats, proposals: currentInbox.proposals.length, proposalIssues: currentInbox.issues.length, drafts: currentDrafts.drafts.length, draftIssues: currentDrafts.issues.length })}\n`;
        response.writeHead(200, { "Content-Type": CONTENT_TYPES[".json"], "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body), ...securityHeaders() });
        response.end(method === "HEAD" ? undefined : body);
        return;
      }
      if (requestUrl.pathname === "/__lwc/events") {
        response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", ...securityHeaders() });
        if (method === "HEAD") {
          response.end();
          return;
        }
        response.write(": connected\n\n");
        eventClients.add(response);
        request.on("close", () => eventClients.delete(response));
        return;
      }

      let relative: string;
      try {
        relative = decodeURIComponent(requestUrl.pathname === "/" ? "index.html" : requestUrl.pathname.slice(1));
      } catch {
        response.writeHead(400, securityHeaders()).end("Bad request");
        return;
      }
      const target = path.resolve(viewerDirectory, relative);
      if (target !== viewerDirectory && !target.startsWith(`${viewerDirectory}${path.sep}`)) {
        response.writeHead(404, securityHeaders()).end("Not found");
        return;
      }
      const body = await readFile(target).catch(() => undefined);
      if (!body) {
        response.writeHead(404, securityHeaders()).end("Not found");
        return;
      }
      const extension = path.extname(target).toLowerCase();
      const cache = extension === ".html" ? "no-cache" : "public, max-age=31536000, immutable";
      response.writeHead(200, { "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream", "Content-Length": body.byteLength, "Cache-Control": cache, ...securityHeaders() });
      response.end(method === "HEAD" ? undefined : body);
    } catch (error) {
      response.writeHead(500, securityHeaders()).end("Internal server error");
      log(`Request failed: ${error instanceof Error ? error.message : error}`);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => { server.off("error", reject); resolve(); });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to determine the local server address");

  const timer = watch ? setInterval(async () => {
    if (rebuilding || closed) return;
    rebuilding = true;
    try {
      const nextFingerprint = await markdownFingerprint(root);
      const nextInboxFingerprint = await proposalFingerprint(root);
      const nextDraftsFingerprint = await draftFingerprint(root);
      if (nextFingerprint !== fingerprint) {
        fingerprint = nextFingerprint;
        try {
          const graph = await rebuild();
          log(`Rebuilt ${graph.stats.files} files · ${graph.stats.links} links · ${graph.stats.brokenLinks} broken`);
        } catch (error) {
          log(`Rebuild failed; keeping the last valid graph: ${error instanceof Error ? error.message : error}`);
        }
      }
      if (nextInboxFingerprint !== inboxFingerprint) {
        inboxFingerprint = nextInboxFingerprint;
        const inbox = await refreshInbox();
        log(`Proposal inbox refreshed: ${inbox.proposals.length} proposal(s) · ${inbox.issues.length} issue(s)`);
      }
      if (nextDraftsFingerprint !== draftsFingerprint) {
        draftsFingerprint = nextDraftsFingerprint;
        const drafts = await refreshDrafts();
        log(`Draft inbox refreshed: ${drafts.drafts.length} intake(s) · ${drafts.issues.length} issue(s)`);
      }
    } catch (error) {
      log(`Watch scan failed; keeping the last valid graph: ${error instanceof Error ? error.message : error}`);
    } finally {
      rebuilding = false;
    }
  }, pollInterval) : undefined;

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    unsubscribeAcp();
    await acpBridge.stop();
    for (const client of acpClients) client.end();
    acpClients.clear();
    for (const client of eventClients) client.end();
    eventClients.clear();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  };

  return { url: `http://${host}:${address.port}`, port: address.port, rebuild, refreshInbox, refreshDrafts, close };
}
