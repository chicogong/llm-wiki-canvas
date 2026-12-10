import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  isLwcAcpProviderId,
  LWC_ACP_PROVIDER_IDS,
  LwcAcpBridge,
  type LwcAcpTraceEvent,
} from "../src/core/acp-bridge.js";

const MOCK_ACP_SCRIPT = `
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
function send(obj) { process.stdout.write(JSON.stringify(obj) + "\\n"); }

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  const msg = JSON.parse(trimmed);
  if (msg.method === "initialize") {
    send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentInfo: { name: "MockACP", version: "1.0.0" } } });
  } else if (msg.method === "session/new") {
    send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: "sess-lwc-1" } });
  } else if (msg.method === "session/prompt") {
    const sid = msg.params.sessionId;
    send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Checking vault links." } } } });
    send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "tool_call", toolCallId: "tc-1", title: "read_graph", status: "in_progress", rawInput: { focus: "index.md" } } } });
    send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "tool_call_update", toolCallId: "tc-1", title: "read_graph", status: "completed", rawOutput: { nodes: 6 } } } });
    send({ jsonrpc: "2.0", id: 999, method: "session/request_permission", params: { sessionId: sid, toolCall: { toolCallId: "tc-write", title: "write_vault_file" } } });
    send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Proposal suggested." } } } });
    send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
  }
});
`;

describe("LwcAcpBridge", () => {
  it("exposes all 6 supported ACP providers", () => {
    expect(LWC_ACP_PROVIDER_IDS).toEqual(["opencode", "agy", "codebuddy", "codex", "claude", "gemini"]);
    expect(isLwcAcpProviderId("opencode")).toBe(true);
    expect(isLwcAcpProviderId("agy")).toBe(true);
    expect(isLwcAcpProviderId("codebuddy")).toBe(true);
    expect(isLwcAcpProviderId("unknown")).toBe(false);
  });

  it("streams structured reasoning, tool, approval guard, and chunk events over stdio ACP", async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "lwc-acp-test-"));
    const scriptPath = path.join(tmpDir, "mock-acp.cjs");
    writeFileSync(scriptPath, MOCK_ACP_SCRIPT, "utf8");

    const bridge = new LwcAcpBridge(tmpDir, (provider) => ({
      bin: process.execPath,
      args: [scriptPath],
      label: `Mock ${provider}`,
    }));

    const events: LwcAcpTraceEvent[] = [];
    const unsubscribe = bridge.subscribe((ev) => events.push(ev));

    try {
      const connected = await bridge.connect("opencode");
      expect(connected.connected).toBe(true);
      expect(connected.provider).toBe("opencode");
      expect(connected.sessionId).toBe("sess-lwc-1");
      expect(connected.agentName).toBe("MockACP");

      const result = await bridge.prompt("Audit index.md", "index.md");
      expect(result).toEqual({ ok: true, status: "end_turn" });

      expect(events.some((e) => e.type === "reasoning" && e.text === "Checking vault links.")).toBe(true);
      expect(events.some((e) => e.type === "tool" && e.toolName === "read_graph" && e.status === "in_progress")).toBe(true);
      expect(events.some((e) => e.type === "tool" && e.toolName === "read_graph" && e.status === "completed")).toBe(true);
      expect(events.some((e) => e.type === "approval" && e.toolName === "write_vault_file" && e.status === "denied")).toBe(true);
      expect(events.some((e) => e.type === "chunk" && e.text === "Proposal suggested.")).toBe(true);
      expect(events.some((e) => e.type === "complete")).toBe(true);

      await bridge.stop();
      expect(bridge.getStatus().connected).toBe(false);
    } finally {
      unsubscribe();
      await bridge.stop();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
