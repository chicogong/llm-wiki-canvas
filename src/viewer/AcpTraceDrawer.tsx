import { useEffect, useRef, useState } from "react";
import type { LwcAcpBridgeStatus, LwcAcpProviderId, LwcAcpTraceEvent } from "../core/acp-bridge";

interface TraceToolStep {
  id: string;
  name: string;
  status: string;
  durationMs?: number;
  input?: unknown;
  output?: unknown;
}

interface TraceApproval {
  id: string;
  toolName: string;
  status: string;
  text: string;
}

interface TraceTurn {
  id: string;
  prompt: string;
  provider: string;
  status: "running" | "done" | "error";
  reasoning: string;
  reasoningStartedAt?: number;
  reasoningSeconds?: number;
  reasoningExpanded: boolean;
  tools: TraceToolStep[];
  approvals: TraceApproval[];
  answer: string;
  error?: string;
}

const DEFAULT_PROVIDERS: Array<{ id: LwcAcpProviderId; label: string; available: boolean }> = [
  { id: "opencode", label: "OpenCode ACP", available: true },
  { id: "agy", label: "Antigravity (agy)", available: true },
  { id: "codebuddy", label: "CodeBuddy Code", available: true },
  { id: "codex", label: "Codex ACP", available: true },
  { id: "claude", label: "Claude Code ACP", available: true },
  { id: "gemini", label: "Gemini CLI ACP", available: true },
];

function formatJson(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function AcpTraceDrawer({
  open,
  onClose,
  live,
  locale,
  focusedPagePath,
}: {
  open: boolean;
  onClose: () => void;
  live: boolean;
  locale: "en" | "zh-CN";
  focusedPagePath?: string;
}) {
  const zh = locale === "zh-CN";
  const [provider, setProvider] = useState<LwcAcpProviderId>("opencode");
  const [status, setStatus] = useState<LwcAcpBridgeStatus | null>(null);
  const [turns, setTurns] = useState<TraceTurn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const activeTurnIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !live) return;
    let active = true;
    const loadStatus = async () => {
      try {
        const res = await fetch("/__lwc/acp/status", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as LwcAcpBridgeStatus;
        if (active) {
          setStatus(data);
          setBusy(data.busy);
          if (data.provider) setProvider(data.provider);
        }
      } catch {
        // ignore when live ACP server is absent
      }
    };
    void loadStatus();

    const es = new EventSource("/__lwc/acp/stream");
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as LwcAcpTraceEvent | { type: "bridge-status"; status: LwcAcpBridgeStatus };
        if (msg.type === "bridge-status" && "status" in msg) {
          setStatus(msg.status);
          setBusy(msg.status.busy);
          return;
        }
        applyTraceEvent(msg as LwcAcpTraceEvent);
      } catch {
        // ignore malformed event
      }
    };
    return () => {
      active = false;
      es.close();
    };
  }, [open, live]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [turns]);

  function applyTraceEvent(ev: LwcAcpTraceEvent) {
    const turnId = activeTurnIdRef.current;
    if (!turnId) return;

    setTurns((prev) =>
      prev.map((turn) => {
        if (turn.id !== turnId) return turn;
        if (ev.type === "reasoning" && ev.text) {
          return {
            ...turn,
            reasoning: turn.reasoning + ev.text,
            reasoningStartedAt: turn.reasoningStartedAt ?? Date.now(),
            reasoningExpanded: true,
          };
        }
        if (ev.type === "tool") {
          const stepId = ev.toolCallId || `tool-${ev.seq}`;
          const nextStep: TraceToolStep = {
            id: stepId,
            name: ev.toolName || "workspace_tool",
            status: ev.status || "in_progress",
            durationMs: ev.durationMs,
            input: ev.toolInput,
            output: ev.toolOutput,
          };
          const exists = turn.tools.some((t) => t.id === stepId);
          return {
            ...turn,
            tools: exists
              ? turn.tools.map((t) => (t.id === stepId ? { ...t, ...nextStep, input: nextStep.input ?? t.input } : t))
              : [...turn.tools, nextStep],
          };
        }
        if (ev.type === "approval") {
          return {
            ...turn,
            approvals: [
              ...turn.approvals,
              {
                id: `${ev.seq}`,
                toolName: ev.toolName || "permission",
                status: ev.status || "denied",
                text: ev.text || "",
              },
            ],
          };
        }
        if (ev.type === "chunk" && ev.text) {
          const elapsed =
            turn.reasoningStartedAt && turn.reasoningSeconds === undefined
              ? Math.max(0.1, (Date.now() - turn.reasoningStartedAt) / 1000)
              : turn.reasoningSeconds;
          return {
            ...turn,
            reasoningExpanded: false,
            reasoningSeconds: elapsed,
            answer: turn.answer + ev.text,
          };
        }
        if (ev.type === "complete") {
          const elapsed =
            turn.reasoningStartedAt && turn.reasoningSeconds === undefined
              ? Math.max(0.1, (Date.now() - turn.reasoningStartedAt) / 1000)
              : turn.reasoningSeconds;
          return {
            ...turn,
            status: "done",
            reasoningExpanded: false,
            reasoningSeconds: elapsed,
          };
        }
        if (ev.type === "error") {
          return {
            ...turn,
            status: "error",
            reasoningExpanded: false,
            error: ev.text || "ACP error",
          };
        }
        return turn;
      })
    );
  }

  async function runDemoTrace(promptText: string) {
    const id = `demo-${Date.now()}`;
    activeTurnIdRef.current = id;
    setBusy(true);
    setTurns((prev) => [
      ...prev,
      {
        id,
        prompt: promptText,
        provider,
        status: "running",
        reasoning: "",
        reasoningExpanded: true,
        tools: [],
        approvals: [],
        answer: "",
      },
    ]);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    applyTraceEvent({
      seq: 1,
      ts: Date.now(),
      type: "reasoning",
      provider,
      text: zh
        ? `1. 正在检查当前知识库焦点页 ${focusedPagePath ?? "index.md"} 的引用关系与 OKF 信任信号。\n2. 遵循 Proposal-First 边界，不直接覆盖原文件。`
        : `1. Inspecting focused page ${focusedPagePath ?? "index.md"} links and OKF trust signals.\n2. Enforcing Proposal-First boundary (no direct vault overwrite).`,
    });
    await wait(320);
    applyTraceEvent({
      seq: 2,
      ts: Date.now(),
      type: "tool",
      provider,
      toolCallId: "tc-context",
      toolName: "lwc_context_export",
      status: "in_progress",
      toolInput: { focus: focusedPagePath ?? "index.md", depth: 1, maxPages: 4 },
    });
    await wait(360);
    applyTraceEvent({
      seq: 3,
      ts: Date.now(),
      type: "tool",
      provider,
      toolCallId: "tc-context",
      toolName: "lwc_context_export",
      status: "completed",
      durationMs: 142,
      toolOutput: { matchedPages: 4, brokenLinks: 0 },
    });
    await wait(240);
    applyTraceEvent({
      seq: 4,
      ts: Date.now(),
      type: "approval",
      provider,
      toolCallId: "tc-write",
      toolName: "write_vault_file",
      status: "denied",
      text: zh
        ? "已拦截直接写盘操作（write_vault_file）— 请通过 .lwc/proposals 提案流审阅"
        : "Blocked direct vault write (write_vault_file) — route changes via .lwc/proposals",
    });
    await wait(260);
    applyTraceEvent({
      seq: 5,
      ts: Date.now(),
      type: "chunk",
      provider,
      text: zh
        ? `已完成 ${focusedPagePath ?? "index.md"} 的上下文核查。建议将补充条目写入独立草稿目录，再通过 \`lwc proposal create\` 提交人工审阅。`
        : `Completed bounded context review for ${focusedPagePath ?? "index.md"}. Stage edits in an isolated draft and submit via \`lwc proposal create\` for human review.`,
    });
    applyTraceEvent({ seq: 6, ts: Date.now(), type: "complete", provider });
    activeTurnIdRef.current = null;
    setBusy(false);
  }

  async function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput("");
    if (!live) {
      await runDemoTrace(trimmed);
      return;
    }

    const id = `turn-${Date.now()}`;
    activeTurnIdRef.current = id;
    setBusy(true);
    setTurns((prev) => [
      ...prev,
      {
        id,
        prompt: trimmed,
        provider,
        status: "running",
        reasoning: "",
        reasoningExpanded: true,
        tools: [],
        approvals: [],
        answer: "",
      },
    ]);

    try {
      const res = await fetch("/__lwc/acp/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, prompt: trimmed, focusPath: focusedPagePath }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      // Guard against SSE/HTTP race where POST resolves before the SSE `complete` frame arrives.
      applyTraceEvent({ seq: Date.now(), ts: Date.now(), type: "complete", provider });
    } catch (err) {
      applyTraceEvent({
        seq: Date.now(),
        ts: Date.now(),
        type: "error",
        provider,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      activeTurnIdRef.current = null;
      setBusy(false);
    }
  }

  if (!open) return null;

  const providerList = status?.providers ?? DEFAULT_PROVIDERS;

  return (
    <aside className="acp-drawer" aria-label={zh ? "多 Agent ACP 工作台" : "Multi-Agent ACP Workbench"} data-testid="acp-drawer">
      <header className="acp-drawer-header">
        <div>
          <p className="section-kicker">ACP · JSON-RPC 2.0</p>
          <h2>{zh ? "Agent 协作面板" : "Agent Trace"}</h2>
        </div>
        <button type="button" className="acp-close-btn" onClick={onClose} aria-label={zh ? "关闭面板" : "Close panel"}>
          ×
        </button>
      </header>

      <div className="acp-toolbar">
        <select
          className="acp-provider-select"
          value={provider}
          onChange={(e) => setProvider(e.target.value as LwcAcpProviderId)}
          aria-label={zh ? "选择 ACP Agent" : "Select ACP Agent"}
        >
          {providerList.map((item) => (
            <option key={item.id} value={item.id} disabled={live && !item.available}>
              {item.label}
              {live && !item.available ? (zh ? "（未安装）" : " (missing)") : ""}
            </option>
          ))}
        </select>
        <span className={`acp-conn-pill ${status?.connected ? "is-live" : ""}`}>
          <i aria-hidden="true" />
          {live
            ? status?.connected
              ? zh ? "已连接" : "Connected"
              : zh ? "按需握手" : "On-demand"
            : zh ? "演示模式" : "Preview"}
        </span>
      </div>

      <div className="acp-trace-log" ref={logRef} aria-live="polite">
        {turns.length === 0 && (
          <div className="acp-welcome">
            <strong>{zh ? "多 Agent Trace 审查流" : "Multi-Agent Trace Stream"}</strong>
            <p>
              {zh
                ? "支持 OpenCode、Antigravity (agy)、CodeBuddy、Codex、Claude 与 Gemini CLI。思考链自动折叠、工具调用单行胶囊展示，并默认拦截直接写盘。"
                : "Connects OpenCode, Antigravity (agy), CodeBuddy, Codex, Claude, and Gemini CLI over ACP. Auto-folding reasoning, compact tool capsules, and Proposal-First write protection."}
            </p>
            <button
              type="button"
              className="acp-demo-btn"
              onClick={() =>
                void runDemoTrace(
                  zh ? "核查当前页面的引用完整性并生成提案建议" : "Audit current page citations and suggest a proposal"
                )
              }
            >
              {zh ? "运行 Trace 演示" : "Run Trace Demo"}
            </button>
          </div>
        )}

        {turns.map((turn) => (
          <div key={turn.id} className="acp-turn-group">
            <div className="acp-user-bubble">{turn.prompt}</div>
            <article className={`acp-trace-card ${turn.status === "error" ? "is-error" : ""}`}>
              <header className="acp-trace-card-head">
                <span className="acp-agent-chip">{turn.provider}</span>
                <span className={`acp-turn-state ${turn.status}`}>
                  {turn.status === "running"
                    ? zh ? "运行中…" : "Running…"
                    : turn.status === "error"
                      ? zh ? "失败" : "Error"
                      : zh ? "已完成" : "Done"}
                </span>
              </header>

              {turn.reasoning && (
                <details
                  className="acp-reasoning-box"
                  open={turn.reasoningExpanded}
                  onToggle={(e) => {
                    const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                    setTurns((prev) =>
                      prev.map((t) => (t.id === turn.id ? { ...t, reasoningExpanded: isOpen } : t))
                    );
                  }}
                >
                  <summary>
                    <span className={turn.status === "running" && !turn.answer ? "acp-shimmer" : ""}>
                      {turn.reasoningSeconds !== undefined
                        ? zh ? `已思考 ${turn.reasoningSeconds.toFixed(1)}s` : `Thought for ${turn.reasoningSeconds.toFixed(1)}s`
                        : zh ? "正在思考…" : "Thinking…"}
                    </span>
                    <span className="acp-chevron">▾</span>
                  </summary>
                  <pre className="acp-reasoning-body">{turn.reasoning}</pre>
                </details>
              )}

              {turn.tools.length > 0 && (
                <div className="acp-tool-list">
                  {turn.tools.map((step) => {
                    const isDone = /complete|done|success/i.test(step.status);
                    const isErr = /err|fail|cancel/i.test(step.status);
                    return (
                      <details key={step.id} className="acp-tool-pill">
                        <summary>
                          <span className={`acp-tool-dot ${isErr ? "err" : isDone ? "done" : "run"}`}>
                            {isDone ? "✓" : isErr ? "!" : ""}
                          </span>
                          <code className="acp-tool-name">{step.name}</code>
                          <span className="acp-tool-meta">
                            {step.durationMs !== undefined ? `${step.durationMs}ms` : step.status}
                          </span>
                        </summary>
                        {(step.input !== undefined || step.output !== undefined) && (
                          <div className="acp-tool-json">
                            {step.input !== undefined && (
                              <div>
                                <span>Input</span>
                                <pre>{formatJson(step.input)}</pre>
                              </div>
                            )}
                            {step.output !== undefined && (
                              <div>
                                <span>Output</span>
                                <pre>{formatJson(step.output)}</pre>
                              </div>
                            )}
                          </div>
                        )}
                      </details>
                    );
                  })}
                </div>
              )}

              {turn.approvals.map((item) => (
                <div key={item.id} className="acp-approval-card">
                  <span className="acp-approval-tag">{zh ? "提案门禁" : "Guard"}</span>
                  <span>{item.text}</span>
                </div>
              ))}

              {turn.answer && <div className="acp-answer-body">{turn.answer}</div>}
              {turn.error && <div className="acp-error-body">{turn.error}</div>}
            </article>
          </div>
        ))}
      </div>

      <div className="acp-composer">
        {focusedPagePath && (
          <div className="acp-focus-chip">
            <span>{zh ? "焦点页" : "Focus"}:</span>
            <code>{focusedPagePath}</code>
          </div>
        )}
        <div className="acp-quick-prompts" role="group" aria-label={zh ? "快捷任务" : "Quick actions"}>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setInput(
                zh
                  ? `审查 ${focusedPagePath ?? "当前页面"} 的引用来源、OKF 信任信号和断链风险，给出修订建议。`
                  : `Audit ${focusedPagePath ?? "the focused page"} for citations, OKF trust signals, and broken links.`
              )
            }
          >
            {zh ? "审查引用与健康度" : "Audit citations"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setInput(
                zh
                  ? `为 ${focusedPagePath ?? "当前页面"} 提炼核心概念摘要，并建议应该补充的 [[WikiLink]] 关联。`
                  : `Summarize key concepts in ${focusedPagePath ?? "this page"} and suggest missing [[WikiLinks]].`
              )
            }
          >
            {zh ? "补全双链建议" : "Suggest [[WikiLinks]]"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setInput(
                zh
                  ? `基于 ${focusedPagePath ?? "当前页面"} 起草一份面向 .lwc/proposals 的结构化更新草稿。`
                  : `Draft a structured update for ${focusedPagePath ?? "this page"} ready for .lwc/proposals.`
              )
            }
          >
            {zh ? "起草变更提案" : "Draft proposal"}
          </button>
        </div>
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            zh ? "输入问题或提案核查任务（Enter 发送）…" : "Ask the agent or inspect a proposal (Enter to send)…"
          }
        />
        <div className="acp-composer-actions">
          <small>{zh ? "只读审查 · 不直接覆写 Vault" : "Read-only guard · Vault protected"}</small>
          <button type="button" className="acp-send-btn" disabled={busy || !input.trim()} onClick={() => void handleSend()}>
            {busy ? (zh ? "运行中…" : "Running…") : zh ? "发送" : "Send"}
          </button>
        </div>
      </div>
    </aside>
  );
}
