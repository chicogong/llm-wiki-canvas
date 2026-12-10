import { useDeferredValue, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { NodeKind, WikiGraph } from "../../core/types";
import type { ViewerCopy } from "../i18n";
import { GraphStage, type GraphLayoutMode } from "../components/GraphStage";
import { Icon, KINDS, kindLabel } from "../components/Icons";
import { Inspector } from "../components/Inspector";

const DEFAULT_INSPECTOR_WIDTH = 384;
const MIN_INSPECTOR_WIDTH = 300;
const MAX_INSPECTOR_WIDTH = 680;

function readSavedInspectorWidth(): number {
  try {
    const raw = Number(localStorage.getItem("lwc-inspector-width"));
    if (Number.isFinite(raw) && raw >= MIN_INSPECTOR_WIDTH && raw <= MAX_INSPECTOR_WIDTH) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_INSPECTOR_WIDTH;
}

function OkfFindings({ graph }: { graph: WikiGraph }) {
  if (!graph.okf?.issues.length) return null;
  const errors = graph.okf.issues.filter((issue) => issue.level === "error").length;
  const warnings = graph.okf.issues.length - errors;
  return (
    <section className={`okf-findings${errors ? " has-errors" : ""}`} aria-label="OKF checker findings">
      <header><strong>OKF checker</strong><span>{errors} errors · {warnings} warnings</span></header>
      <ul>
        {graph.okf.issues.map((issue, index) => (
          <li key={`${issue.path}-${issue.code}-${index}`}>
            <b className={issue.level}>{issue.level}</b>
            <span>{issue.message}<small>{issue.path} · {issue.code}</small></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function collectHopNeighborhood(graph: WikiGraph, startId: string, maxHops: 1 | 2): Set<string> {
  const visited = new Set<string>([startId]);
  let frontier = new Set<string>([startId]);
  for (let hop = 0; hop < maxHops; hop += 1) {
    const next = new Set<string>();
    for (const edge of graph.edges) {
      if (frontier.has(edge.source) && !visited.has(edge.target)) {
        visited.add(edge.target);
        next.add(edge.target);
      }
      if (frontier.has(edge.target) && !visited.has(edge.source)) {
        visited.add(edge.source);
        next.add(edge.source);
      }
    }
    frontier = next;
    if (frontier.size === 0) break;
  }
  return visited;
}

export function MapView({
  graph,
  selectedId,
  live,
  locale,
  theme,
  layoutMode,
  onLayoutChange,
  onSelect,
  onAskAgent,
  onOpenCommandPalette,
  copy,
}: {
  graph: WikiGraph;
  selectedId?: string;
  live: boolean;
  locale: "en" | "zh-CN";
  theme: "light" | "dark";
  layoutMode: GraphLayoutMode;
  onLayoutChange: (mode: GraphLayoutMode) => void;
  onSelect: (id: string) => void;
  onAskAgent?: () => void;
  onOpenCommandPalette?: () => void;
  copy: ViewerCopy;
}) {
  const zh = locale === "zh-CN";
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [kind, setKind] = useState<"all" | NodeKind>("all");
  const [hopScope, setHopScope] = useState<"all" | 1 | 2>("all");
  const [inspectorWidth, setInspectorWidth] = useState<number>(readSavedInspectorWidth);
  const [dragging, setDragging] = useState(false);
  const mapViewRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const searchIndex = useMemo(() => {
    const index = new Map<string, string>();
    for (const node of graph.nodes) {
      const sourceText = node.trust?.sources.map((s) => `${s.id ?? ""} ${s.title ?? ""} ${s.resource}`).join(" ") ?? "";
      index.set(
        node.id,
        `${node.title} ${node.path} ${node.type ?? ""} ${node.tags.join(" ")} ${node.summary} ${node.trust?.tier ?? ""} ${sourceText}`.toLowerCase(),
      );
    }
    return index;
  }, [graph]);

  const visibleIds = useMemo(() => {
    const hopSet = hopScope !== "all" && selectedId ? collectHopNeighborhood(graph, selectedId, hopScope) : null;
    const needle = deferredQuery.trim().toLowerCase();
    return new Set(
      graph.nodes
        .filter((node) => {
          if (hopSet && !hopSet.has(node.id)) return false;
          if (kind !== "all" && node.kind !== kind) return false;
          if (!needle) return true;
          return (searchIndex.get(node.id) ?? "").includes(needle);
        })
        .map((node) => node.id),
    );
  }, [deferredQuery, graph, hopScope, kind, searchIndex, selectedId]);

  const selected = useMemo(() => graph.nodes.find((node) => node.id === selectedId), [graph, selectedId]);
  const visibleNodes = useMemo(() => graph.nodes.filter((node) => visibleIds.has(node.id)), [graph, visibleIds]);

  const clampWidth = (next: number) => {
    const containerWidth = mapViewRef.current?.clientWidth ?? 1200;
    const maxAllowed = Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, containerWidth - 360));
    return Math.round(Math.max(MIN_INSPECTOR_WIDTH, Math.min(maxAllowed, next)));
  };

  const persistWidth = (next: number) => {
    try {
      localStorage.setItem("lwc-inspector-width", String(next));
    } catch {
      // ignore storage restrictions
    }
  };

  const handleResizerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = { startX: event.clientX, startWidth: inspectorWidth };
    setDragging(true);
  };

  const handleResizerPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const delta = dragStartRef.current.startX - event.clientX;
    setInspectorWidth(clampWidth(dragStartRef.current.startWidth + delta));
  };

  const handleResizerPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const delta = dragStartRef.current.startX - event.clientX;
    const finalWidth = clampWidth(dragStartRef.current.startWidth + delta);
    setInspectorWidth(finalWidth);
    persistWidth(finalWidth);
    dragStartRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleResizerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.key === "ArrowLeft" ? 24 : -24;
      const next = clampWidth(inspectorWidth + step);
      setInspectorWidth(next);
      persistWidth(next);
    } else if (event.key === "Home") {
      event.preventDefault();
      setInspectorWidth(DEFAULT_INSPECTOR_WIDTH);
      persistWidth(DEFAULT_INSPECTOR_WIDTH);
    }
  };

  return (
    <div
      ref={mapViewRef}
      className={`map-view${dragging ? " is-resizing" : ""}`}
      data-testid="map-view"
      style={{ "--inspector-width": `${inspectorWidth}px` } as CSSProperties}
    >
      <section className="map-panel">
        <div className="map-toolbar">
          <label className="search-field">
            <Icon><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></Icon>
            <span className="sr-only">{copy.searchLabel}</span>
            <input name="wiki-search" autoComplete="off" spellCheck={false} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.searchPlaceholder} />
            <button
              type="button"
              className="search-kbd-btn"
              onClick={(event) => { event.preventDefault(); onOpenCommandPalette?.(); }}
              title={zh ? "打开命令面板 (⌘K)" : "Open command palette (⌘K)"}
              aria-label={zh ? "打开命令面板" : "Open command palette"}
            >
              <kbd>⌘ K</kbd>
            </button>
          </label>
          <div className="kind-tabs" role="group" aria-label={copy.filterLabel}>
            {KINDS.map((item) => (
              <button key={item} type="button" aria-pressed={kind === item} className={kind === item ? "active" : ""} onClick={() => setKind(item)}>
                {kindLabel(copy, item)}
              </button>
            ))}
          </div>
          <div className="hop-tabs" role="group" aria-label={zh ? "邻域范围" : "Neighborhood scope"}>
            <button type="button" aria-pressed={hopScope === "all"} className={hopScope === "all" ? "active" : ""} onClick={() => setHopScope("all")}>{zh ? "全图" : "All"}</button>
            <button type="button" aria-pressed={hopScope === 1} className={hopScope === 1 ? "active" : ""} disabled={!selectedId} onClick={() => setHopScope(1)}>{zh ? "1 跳" : "1-hop"}</button>
            <button type="button" aria-pressed={hopScope === 2} className={hopScope === 2 ? "active" : ""} disabled={!selectedId} onClick={() => setHopScope(2)}>{zh ? "2 跳" : "2-hop"}</button>
          </div>
          <span className="visible-count" aria-live="polite"><b>{visibleIds.size}</b> {copy.countConnector} {graph.nodes.length}</span>
          <label className="page-jump">
            <span className="sr-only">{copy.openPage}</span>
            <select value={selectedId ?? ""} onChange={(event) => onSelect(event.target.value)}>
              <option value="" disabled>{copy.browsePages}</option>
              {visibleNodes.map((node) => <option value={node.id} key={node.id}>{node.title}</option>)}
            </select>
          </label>
        </div>
        <OkfFindings graph={graph} />
        <div className="canvas-frame">
          <GraphStage
            graph={graph}
            visibleIds={visibleIds}
            selectedId={selectedId}
            layoutMode={layoutMode}
            theme={theme}
            onLayoutChange={onLayoutChange}
            onSelect={onSelect}
            copy={copy}
            locale={locale}
          />
          <div className="legend" aria-label={copy.mapLegend}>
            {KINDS.slice(1).map((item) => (
              <span key={item}><i className={`dot ${item}`} aria-hidden="true" />{kindLabel(copy, item)}</span>
            ))}
          </div>
          <div className="canvas-help">{copy.canvasHelp}</div>
        </div>
      </section>
      <div
        className={`pane-resizer${dragging ? " active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={zh ? "拖拽调整侧栏宽度（双击重置）" : "Drag to resize inspector (double-click to reset)"}
        aria-valuemin={MIN_INSPECTOR_WIDTH}
        aria-valuemax={MAX_INSPECTOR_WIDTH}
        aria-valuenow={inspectorWidth}
        tabIndex={0}
        title={zh ? "拖拽调整侧栏宽度，双击重置" : "Drag to resize, double-click to reset"}
        onPointerDown={handleResizerPointerDown}
        onPointerMove={handleResizerPointerMove}
        onPointerUp={handleResizerPointerUp}
        onPointerCancel={handleResizerPointerUp}
        onDoubleClick={() => { setInspectorWidth(DEFAULT_INSPECTOR_WIDTH); persistWidth(DEFAULT_INSPECTOR_WIDTH); }}
        onKeyDown={handleResizerKeyDown}
      />
      <Inspector
        graph={graph}
        selected={selected}
        live={live}
        locale={locale}
        onSelect={onSelect}
        onAskAgent={onAskAgent}
        copy={copy}
      />
    </div>
  );
}
