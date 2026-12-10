import { useEffect, useMemo, useState } from "react";
import { latestVerification } from "../../core/trust.js";
import type { WikiGraph, WikiNode } from "../../core/types";
import type { ViewerCopy } from "../i18n";
import { copyText, kindLabel, readableDate, shellQuote } from "./Icons";
import { MarkdownPreview } from "./MarkdownPreview";

interface CachedPage {
  content: string;
  updatedAt?: string;
}

const pageCache = new Map<string, CachedPage>();

const TRUST_LABEL = {
  unverified: "Unverified",
  "machine-confirmed": "Machine confirmed",
  "human-reviewed": "Human reviewed",
} as const;

function TrustInspector({ node }: { node: WikiNode }) {
  const trust = node.trust!;
  const latestVerifier = latestVerification(trust.verified);
  const freshness = trust.stale
    ? `Stale since ${readableDate(trust.staleAfter)}`
    : trust.staleAfter
      ? `Fresh through ${readableDate(trust.staleAfter)}`
      : "No expiry declared";
  const sourceSummary = trust.sources.length
    ? trust.sources.slice(0, 2).map((source) => source.title ?? source.id ?? source.resource).join(" · ")
    : "No material source declared";

  return (
    <section className={`trust-inspector tier-${trust.tier}${trust.stale ? " is-stale" : ""}`} aria-label="Knowledge trust signals">
      <header>
        <div>
          <p className="section-kicker">OKF trust signals</p>
          <h3>Evidence, not a score</h3>
        </div>
        <span className="trust-tier"><i aria-hidden="true" />{TRUST_LABEL[trust.tier]}</span>
      </header>
      <div className="trust-signal-grid">
        <article>
          <span>01 · Origin</span>
          <strong>{trust.generated?.by ?? "Not declared"}</strong>
          <small>{readableDate(trust.generated?.at)} · {trust.sources.length} source{trust.sources.length === 1 ? "" : "s"}</small>
        </article>
        <article>
          <span>02 · Review</span>
          <strong>{latestVerifier?.by ?? "No verifier"}</strong>
          <small>{latestVerifier ? readableDate(latestVerifier.at) : TRUST_LABEL[trust.tier]}</small>
        </article>
        <article className={trust.stale ? "attention" : ""}>
          <span>03 · Freshness</span>
          <strong>{freshness}</strong>
          <small>{trust.status} lifecycle</small>
        </article>
      </div>
      <div className="trust-source"><span>Material source</span><p>{sourceSummary}</p></div>
      {node.attestedComputation && (
        <div className="attested-contract">
          <div>
            <span>Attested computation</span>
            <strong>
              {node.attestedComputation.runtime ?? "Runtime not declared"} · {node.attestedComputation.parameters.length} parameter{node.attestedComputation.parameters.length === 1 ? "" : "s"}
            </strong>
          </div>
          <b>Contract only — not executed</b>
        </div>
      )}
    </section>
  );
}

export function Inspector({
  graph,
  selected,
  live,
  locale,
  onSelect,
  onAskAgent,
  copy,
}: {
  graph: WikiGraph;
  selected?: WikiNode;
  live: boolean;
  locale: "en" | "zh-CN";
  onSelect: (id: string) => void;
  onAskAgent?: () => void;
  copy: ViewerCopy;
}) {
  const zh = locale === "zh-CN";
  const [tab, setTab] = useState<"evidence" | "read">("evidence");
  const [contextCopied, setContextCopied] = useState(false);
  const [pageData, setPageData] = useState<CachedPage | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const relations = useMemo(() => {
    if (!selected) return [];
    const nodeById = new Map(graph.nodes.map((item) => [item.id, item]));
    return graph.edges.reduce<Array<{ node: WikiNode; direction: "in" | "out"; kind: "wikilink" | "markdown" | "embed" }>>((items, edge) => {
      if (edge.source === selected.id) {
        const node = nodeById.get(edge.target);
        if (node) items.push({ node, direction: "out", kind: edge.kind });
      }
      if (edge.target === selected.id) {
        const node = nodeById.get(edge.source);
        if (node) items.push({ node, direction: "in", kind: edge.kind });
      }
      return items;
    }, []);
  }, [graph, selected]);

  const contextCommand = selected
    ? `lwc context <vault> --focus ${shellQuote(selected.path)} --depth 1 --max-pages 8 --max-words 2000`
    : "";
  const knownMetadata = new Set([
    "type", "kind", "title", "description", "summary", "resource", "tags", "source", "sources",
    "usage_window", "generated", "verified", "status", "stale_after", "runtime", "parameters",
    "computation", "executor", "attester",
  ]);
  const extensions = selected?.metadata
    ? Object.fromEntries(Object.entries(selected.metadata).filter(([key]) => !knownMetadata.has(key)))
    : {};

  useEffect(() => {
    setContextCopied(false);
  }, [selected?.id]);

  useEffect(() => {
    if (!live || tab !== "read" || !selected) return;
    const cacheKey = `${graph.generatedAt}:${selected.path}`;
    const cached = pageCache.get(cacheKey);
    if (cached) {
      setPageData(cached);
      setPageError(null);
      setPageLoading(false);
      return;
    }

    const controller = new AbortController();
    setPageLoading(true);
    setPageError(null);
    fetch(`/__lwc/page?path=${encodeURIComponent(selected.path)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        return (await res.json()) as { content: string; updatedAt?: string };
      })
      .then((data) => {
        if (pageCache.size > 60) pageCache.clear();
        const entry: CachedPage = { content: data.content, updatedAt: data.updatedAt };
        pageCache.set(cacheKey, entry);
        setPageData(entry);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPageError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setPageLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [graph.generatedAt, live, tab, selected]);

  return (
    <aside className="inspector" aria-live="polite">
      <ol className="evidence-spine" aria-label={copy.evidenceRoute}>
        <li className={selected ? "complete" : "current"}><span>{copy.source}</span><small>{selected ? selected.path : copy.selectPage}</small></li>
        <li className={selected ? "current" : "pending"}><span>{copy.structure}</span><small>{selected ? copy.directRelations(relations.length) : copy.waitingSelection}</small></li>
        <li className="pending"><span>{copy.decision}</span><small>{copy.humanControlled}</small></li>
      </ol>
      <div className="panel-heading">
        <span>{copy.evidenceSheet}</span>
        {selected && <span className={`kind-badge ${selected.kind}`}>{kindLabel(copy, selected.kind)}</span>}
      </div>

      {selected ? (
        <>
          <div className="page-title">
            <span className={`page-mark ${selected.kind}`} />
            <h2>{selected.title}</h2>
          </div>

          <div className="inspector-tabs" role="tablist" aria-label={zh ? "检查器视图" : "Inspector view"}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "evidence"}
              className={tab === "evidence" ? "active" : ""}
              onClick={() => setTab("evidence")}
            >
              {zh ? "结构与证据" : "Evidence"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "read"}
              className={tab === "read" ? "active" : ""}
              onClick={() => setTab("read")}
            >
              {zh ? "阅读正文" : "Read Page"}
            </button>
            {onAskAgent && (
              <button type="button" className="inspector-agent-btn" onClick={onAskAgent}>
                {zh ? "问 Agent →" : "Ask Agent →"}
              </button>
            )}
          </div>

          {tab === "read" ? (
            <section className="page-reader-panel" role="tabpanel">
              <div className="reader-meta-bar">
                <code>{selected.path}</code>
                <span>
                  {selected.wordCount} {copy.words}
                  {pageData?.updatedAt ? ` · ${readableDate(pageData.updatedAt)}` : ""}
                </span>
              </div>
              {!live ? (
                <div className="reader-notice">
                  <strong>{zh ? "在线演示模式仅展示摘要" : "Summary preview in demo mode"}</strong>
                  <p>{selected.summary || copy.noSummary}</p>
                  <small>{zh ? "本地运行 lwc serve <vault> 后，可在此直接阅读完整 Markdown 正文并点击 [[WikiLink]] 跳转。" : "Run lwc serve <vault> locally to read full Markdown content and jump across [[WikiLinks]]."}</small>
                </div>
              ) : pageLoading ? (
                <p className="empty-copy">{zh ? "正在读取 Markdown 原文…" : "Loading Markdown page…"}</p>
              ) : pageError ? (
                <div className="reader-notice error" role="alert">{pageError}</div>
              ) : pageData !== null ? (
                <MarkdownPreview content={pageData.content} graph={graph} onSelectNode={onSelect} />
              ) : null}
            </section>
          ) : (
            <div role="tabpanel">
              <p className="summary">{selected.summary || copy.noSummary}</p>
              <dl className="metadata">
                <div><dt>{copy.path}</dt><dd>{selected.path}</dd></div>
                {selected.type && <div><dt>{copy.type}</dt><dd>{selected.type}</dd></div>}
                {selected.resource && <div><dt>{copy.resource}</dt><dd>{selected.resource}</dd></div>}
                <div><dt>{copy.words}</dt><dd>{selected.wordCount}</dd></div>
                <div><dt>{copy.tags}</dt><dd>{selected.tags.length ? selected.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>) : "—"}</dd></div>
              </dl>
              {Object.keys(extensions).length > 0 && (
                <details className="metadata-extensions">
                  <summary>{copy.additionalMetadata} <span>{Object.keys(extensions).length}</span></summary>
                  <pre>{JSON.stringify(extensions, null, 2)}</pre>
                </details>
              )}
              {selected.trust && <TrustInspector node={selected} />}
              <section className="relations">
                <h3>{copy.connections} <span>{relations.length}</span></h3>
                {relations.length ? (
                  relations.map(({ node, direction, kind }, index) => (
                    <button key={`${node.id}-${index}`} onClick={() => onSelect(node.id)}>
                      <span className={`relation-mark ${node.kind}`} />
                      <span>
                        <strong>{node.title}</strong>
                        <small>{direction === "out" ? copy.linksTo : copy.linkedFrom} · {kind}</small>
                      </span>
                      <span className="relation-arrow">→</span>
                    </button>
                  ))
                ) : (
                  <p className="empty-copy">{copy.noConnections}</p>
                )}
              </section>
              <section className="context-handoff" aria-label="Agent context command">
                <div>
                  <div>
                    <p className="section-kicker">{copy.boundedExport}</p>
                    <h3>{copy.handToAgent}</h3>
                  </div>
                  <button type="button" onClick={() => void copyText(contextCommand).then(setContextCopied)}>
                    {contextCopied ? copy.copied : copy.copyCommand}
                  </button>
                </div>
                <p>{copy.exportDescription}</p>
                <code>{contextCommand}</code>
              </section>
            </div>
          )}
        </>
      ) : (
        <p className="empty-copy">{copy.selectNode}</p>
      )}
    </aside>
  );
}
