import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import readline from "node:readline";

export const LWC_ACP_PROVIDER_IDS = [
  "opencode",
  "agy",
  "codebuddy",
  "codex",
  "claude",
  "gemini",
] as const;

export type LwcAcpProviderId = (typeof LWC_ACP_PROVIDER_IDS)[number];

export function isLwcAcpProviderId(value: unknown): value is LwcAcpProviderId {
  return typeof value === "string" && (LWC_ACP_PROVIDER_IDS as readonly string[]).includes(value);
}

export interface LwcAcpProviderSpec {
  id: LwcAcpProviderId;
  label: string;
  description: string;
  binary: string;
  args: string[];
  command: string;
  installHint: string;
}

export const LWC_ACP_PROVIDERS: readonly LwcAcpProviderSpec[] = [
  {
    id: "opencode",
    label: "OpenCode ACP",
    description: "Default testing & daily agent via opencode acp",
    binary: "opencode",
    args: ["acp"],
    command: "opencode acp",
    installHint: "brew install opencode",
  },
  {
    id: "agy",
    label: "Antigravity (agy)",
    description: "Google Antigravity CLI in sandbox ACP mode",
    binary: "agy",
    args: ["acp", "--sandbox", "--include-default-customizations=false"],
    command: "agy acp --sandbox --include-default-customizations=false",
    installHint: "Install Antigravity CLI and run agy login",
  },
  {
    id: "codebuddy",
    label: "CodeBuddy Code",
    description: "Tencent CodeBuddy Code over ACP",
    binary: "codebuddy",
    args: ["--acp"],
    command: "codebuddy --acp",
    installHint: "npm i -g @tencent-ai/codebuddy-code",
  },
  {
    id: "codex",
    label: "Codex ACP",
    description: "OpenAI Codex official ACP adapter",
    binary: "codex-acp",
    args: [],
    command: "codex-acp",
    installHint: "npm i -g @agentclientprotocol/codex-acp",
  },
  {
    id: "claude",
    label: "Claude Code ACP",
    description: "Claude Code official ACP adapter",
    binary: "claude-agent-acp",
    args: [],
    command: "claude-agent-acp",
    installHint: "npm i -g @agentclientprotocol/claude-agent-acp",
  },
  {
    id: "gemini",
    label: "Gemini CLI ACP",
    description: "Google Gemini CLI in ACP mode",
    binary: "gemini",
    args: ["--acp"],
    command: "gemini --acp",
    installHint: "npm i -g @google/gemini-cli",
  },
];

export interface LwcAcpProviderStatus {
  id: LwcAcpProviderId;
  label: string;
  description: string;
  command: string;
  available: boolean;
}

export interface LwcAcpTraceEvent {
  seq: number;
  ts: number;
  type:
    | "connected"
    | "status"
    | "reasoning"
    | "tool"
    | "approval"
    | "chunk"
    | "complete"
    | "error"
    | "stopped";
  provider: LwcAcpProviderId | null;
  sessionId?: string;
  text?: string;
  status?: string;
  toolCallId?: string;
  toolName?: string;
  toolInput?: unknown;
  toolOutput?: unknown;
  durationMs?: number;
}

export interface LwcAcpBridgeStatus {
  connected: boolean;
  busy: boolean;
  provider: LwcAcpProviderId | null;
  sessionId: string | null;
  agentName: string | null;
  providers: LwcAcpProviderStatus[];
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function resolveBinary(binary: string): string | null {
  const cmd = process.platform === "win32" ? "where" : "which";
  const probe = spawnSync(cmd, [binary], { encoding: "utf8" });
  if (probe.status !== 0) return null;
  const found = (probe.stdout || "").trim().split(/\r?\n/)[0];
  return found || null;
}

export class LwcAcpBridge {
  private proc: ChildProcess | null = null;
  private rl: readline.Interface | null = null;
  private nextRpcId = 1;
  private pending = new Map<number, PendingRpc>();
  private listeners = new Set<(ev: LwcAcpTraceEvent) => void>();
  private history: LwcAcpTraceEvent[] = [];
  private seq = 0;
  private toolStartTimes = new Map<string, number>();

  private provider: LwcAcpProviderId | null = null;
  private sessionId: string | null = null;
  private agentName: string | null = null;
  private busy = false;

  private readonly vaultRoot: string;
  private readonly resolveProviderCommand?: (
    provider: LwcAcpProviderId
  ) => { bin: string; args: string[]; label: string } | null;

  constructor(
    vaultRoot: string,
    resolveProviderCommand?: (
      provider: LwcAcpProviderId
    ) => { bin: string; args: string[]; label: string } | null
  ) {
    this.vaultRoot = vaultRoot;
    this.resolveProviderCommand = resolveProviderCommand;
  }

  getProviders(): LwcAcpProviderStatus[] {
    return LWC_ACP_PROVIDERS.map((spec) => ({
      id: spec.id,
      label: spec.label,
      description: spec.description,
      command: spec.command,
      available: this.resolveProviderCommand
        ? Boolean(this.resolveProviderCommand(spec.id))
        : Boolean(resolveBinary(spec.binary)),
    }));
  }

  getStatus(): LwcAcpBridgeStatus {
    const connected = Boolean(
      this.proc && !this.proc.killed && this.proc.exitCode === null && this.sessionId
    );
    return {
      connected,
      busy: connected && this.busy,
      provider: connected ? this.provider : null,
      sessionId: connected ? this.sessionId : null,
      agentName: connected ? this.agentName : null,
      providers: this.getProviders(),
    };
  }

  getHistory(): LwcAcpTraceEvent[] {
    return [...this.history];
  }

  subscribe(listener: (ev: LwcAcpTraceEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(partial: Omit<LwcAcpTraceEvent, "seq" | "ts" | "provider">): void {
    const ev: LwcAcpTraceEvent = {
      seq: ++this.seq,
      ts: Date.now(),
      provider: this.provider,
      ...partial,
    };
    this.history.push(ev);
    if (this.history.length > 160) this.history.shift();
    for (const listener of this.listeners) {
      try {
        listener(ev);
      } catch {
        // ignore
      }
    }
  }

  async connect(provider: LwcAcpProviderId = "opencode"): Promise<LwcAcpBridgeStatus> {
    if (
      this.proc &&
      !this.proc.killed &&
      this.proc.exitCode === null &&
      this.provider === provider &&
      this.sessionId
    ) {
      return this.getStatus();
    }

    await this.stop();

    const spec = LWC_ACP_PROVIDERS.find((p) => p.id === provider);
    if (!spec) throw new Error(`Unknown ACP provider: ${provider}`);

    let bin: string;
    let args: string[];
    let label = spec.label;

    if (this.resolveProviderCommand) {
      const custom = this.resolveProviderCommand(provider);
      if (!custom) throw new Error(`${spec.label} is not available`);
      bin = custom.bin;
      args = custom.args;
      label = custom.label;
    } else {
      const found = resolveBinary(spec.binary);
      if (!found) {
        throw new Error(`${spec.label} (${spec.binary}) not found. Install: ${spec.installHint}`);
      }
      bin = found;
      args = [...spec.args];
    }

    const cwd = path.resolve(this.vaultRoot);
    const child = spawn(bin, args, {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env },
    });

    this.proc = child;
    this.provider = provider;
    this.history = [];
    this.toolStartTimes.clear();

    const rl = readline.createInterface({ input: child.stdout! });
    this.rl = rl;
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (trimmed) this.handleLine(trimmed);
    });

    child.once("error", (err) => {
      if (this.proc === child) {
        this.rejectAll(new Error(`ACP spawn failed: ${err.message}`));
        this.proc = null;
        this.rl = null;
        this.busy = false;
        this.sessionId = null;
        this.emit({ type: "error", text: `ACP spawn failed: ${err.message}` });
      }
    });

    child.once("exit", (code) => {
      if (this.proc === child) {
        this.rejectAll(new Error(`ACP process exited (code=${code})`));
        this.proc = null;
        this.rl = null;
        this.busy = false;
        this.sessionId = null;
        this.emit({ type: "stopped", text: `Disconnected (${code ?? "closed"})` });
      }
    });

    try {
      const init = (await this.sendRpc(
        "initialize",
        {
          protocolVersion: 1,
          clientInfo: { name: "llm-wiki-canvas", version: "0.2.0" },
          clientCapabilities: {},
        },
        15_000
      )) as Record<string, unknown>;

      const info = (init?.agentInfo ?? {}) as Record<string, unknown>;
      this.agentName = String(info.name ?? label);

      const sess = (await this.sendRpc(
        "session/new",
        { cwd, mcpServers: [] },
        15_000
      )) as Record<string, unknown>;

      this.sessionId = String(sess?.sessionId ?? "");
      if (!this.sessionId) throw new Error("ACP session/new did not return sessionId");

      this.emit({
        type: "connected",
        sessionId: this.sessionId,
        text: `Connected to ${this.agentName}`,
      });

      return this.getStatus();
    } catch (err) {
      await this.stop();
      throw err;
    }
  }

  async prompt(text: string, focusPath?: string): Promise<{ ok: boolean; status: string }> {
    const trimmed = text.trim();
    if (!trimmed) throw new Error("Prompt cannot be empty");
    if (!this.proc || !this.sessionId) throw new Error("ACP session not connected");
    if (this.busy) throw new Error("ACP session is currently busy");

    this.busy = true;
    this.toolStartTimes.clear();
    this.emit({ type: "status", sessionId: this.sessionId, status: "running", text: "Running prompt…" });

    const contextualPrompt = focusPath
      ? `[LLM Wiki Canvas Read-Only Context] Focused page: ${focusPath}\nNote: Never overwrite vault files directly; propose changes through .lwc/drafts or .lwc/proposals.\n\n${trimmed}`
      : trimmed;

    try {
      const result = (await this.sendRpc(
        "session/prompt",
        {
          sessionId: this.sessionId,
          prompt: [{ type: "text", text: contextualPrompt }],
        },
        120_000
      )) as Record<string, unknown>;

      const status = String(result?.stopReason ?? "end_turn");
      this.emit({ type: "complete", sessionId: this.sessionId, status });
      return { ok: true, status };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({ type: "error", sessionId: this.sessionId || undefined, text: msg });
      throw err;
    } finally {
      this.busy = false;
    }
  }

  async cancel(): Promise<boolean> {
    if (!this.proc || !this.sessionId) return false;
    try {
      await this.sendRpc("session/cancel", { sessionId: this.sessionId }, 5_000);
      this.emit({ type: "status", sessionId: this.sessionId, status: "cancelled", text: "Cancelled" });
      return true;
    } catch {
      return false;
    }
  }

  async stop(): Promise<void> {
    const child = this.proc;
    this.proc = null;
    this.rl?.close();
    this.rl = null;
    this.busy = false;
    this.sessionId = null;
    this.agentName = null;
    this.toolStartTimes.clear();
    this.rejectAll(new Error("ACP session closed"));
    if (!child || child.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
        finish();
      }, 1000);
      child.once("exit", () => {
        clearTimeout(timer);
        finish();
      });
      try {
        child.kill("SIGTERM");
      } catch {
        clearTimeout(timer);
        finish();
      }
    });
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.proc?.stdin || this.proc.stdin.destroyed) throw new Error("ACP stdin unavailable");
    this.proc.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private sendRpc(
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number
  ): Promise<unknown> {
    const id = this.nextRpcId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ACP RPC ${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.sendRaw({ jsonrpc: "2.0", id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private rejectAll(err: Error): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(err);
      this.pending.delete(id);
    }
  }

  private handleLine(line: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.id !== undefined && msg.method === undefined) {
      const entry = this.pending.get(Number(msg.id));
      if (!entry) return;
      this.pending.delete(Number(msg.id));
      clearTimeout(entry.timer);
      if (msg.error && typeof msg.error === "object") {
        const err = msg.error as { message?: string };
        entry.reject(new Error(err.message || "ACP error"));
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    if (msg.id !== undefined && typeof msg.method === "string") {
      if (msg.method === "session/request_permission") {
        const params = (msg.params ?? {}) as Record<string, unknown>;
        const toolCall = params.toolCall as { toolCallId?: string; title?: string } | undefined;
        // Strict Proposal-First Governance: deny direct write/shell mutations by default.
        this.emit({
          type: "approval",
          sessionId: this.sessionId || undefined,
          toolCallId: toolCall?.toolCallId ? String(toolCall.toolCallId) : undefined,
          toolName: String(toolCall?.title ?? params.action ?? "permission"),
          status: "denied",
          text: `Blocked direct mutation (${String(toolCall?.title ?? "permission")}) — use Proposal review flow`,
        });
        try {
          this.sendRaw({
            jsonrpc: "2.0",
            id: msg.id,
            result: { outcome: { outcome: "cancelled" } },
          });
        } catch {
          // ignore
        }
        return;
      }
      try {
        this.sendRaw({
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32601, message: `Unsupported method: ${msg.method}` },
        });
      } catch {
        // ignore
      }
      return;
    }

    if (msg.method === "session/update") {
      const params = (msg.params ?? {}) as Record<string, unknown>;
      const sessionId =
        typeof params.sessionId === "string" ? params.sessionId : this.sessionId || undefined;
      const update = params.update as Record<string, unknown> | undefined;
      if (!update || typeof update !== "object") return;
      const kind = String(update.sessionUpdate ?? "");
      if (kind === "agent_thought_chunk") {
        const content = update.content as { text?: string } | undefined;
        if (content?.text) this.emit({ type: "reasoning", sessionId, text: content.text });
      } else if (kind === "agent_message_chunk") {
        const content = update.content as { text?: string } | undefined;
        if (content?.text) this.emit({ type: "chunk", sessionId, text: content.text });
      } else if (kind === "tool_call" || kind === "tool_call_update") {
        const toolCallId = String(update.toolCallId ?? update.id ?? `tool-${this.seq + 1}`);
        const status =
          typeof update.status === "string"
            ? update.status
            : kind === "tool_call"
              ? "in_progress"
              : "completed";
        let durationMs: number | undefined;
        if (status === "in_progress" || status === "pending" || status === "running") {
          if (!this.toolStartTimes.has(toolCallId)) this.toolStartTimes.set(toolCallId, Date.now());
        } else {
          const startedAt = this.toolStartTimes.get(toolCallId);
          if (startedAt) durationMs = Math.max(0, Date.now() - startedAt);
        }
        this.emit({
          type: "tool",
          sessionId,
          toolCallId,
          toolName: String(update.title ?? update.name ?? toolCallId),
          status,
          toolInput: update.rawInput ?? update.input,
          toolOutput: update.rawOutput ?? update.output,
          durationMs,
        });
      }
    }
  }
}
