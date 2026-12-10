import { useCallback, useEffect, useState } from "react";
import type { DraftInbox, ProposalInbox } from "../core/index.js";
import type { WikiGraph } from "../core/types";
import { AcpTraceDrawer } from "./AcpTraceDrawer";
import { CommandPalette } from "./components/CommandPalette";
import type { GraphLayoutMode } from "./components/GraphStage";
import { changesIcon, draftsIcon, healthIcon, Icon, mapIcon, readableDate } from "./components/Icons";
import { detectViewerLocale, localeHref, REVIEW_COPY, UI_COPY, type ViewerCopy } from "./i18n";
import { ChangesView } from "./views/ChangesView";
import { DraftsView } from "./views/DraftsView";
import { HealthView } from "./views/HealthView";
import { MapView } from "./views/MapView";

type WorkbenchView = "map" | "health" | "drafts" | "changes";
type ThemeMode = "light" | "dark";

function workbenchViewFromSearch(search: string): WorkbenchView {
  const view = new URLSearchParams(search).get("view");
  return view === "health" || view === "drafts" || view === "changes" ? view : "map";
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem("lwc-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

function AppNavigation({ view, onView, drafts, changes, live, copy }: { view: WorkbenchView; onView: (view: WorkbenchView) => void; drafts: number; changes: number; live: boolean; copy: ViewerCopy }) {
  return <nav className="app-nav" aria-label="Workspace views">
    <button className={view === "map" ? "active" : ""} onClick={() => onView("map")} aria-current={view === "map" ? "page" : undefined}>
      {mapIcon}<span>{copy.map}</span>
    </button>
    <button className={view === "health" ? "active" : ""} onClick={() => onView("health")} aria-current={view === "health" ? "page" : undefined}>
      {healthIcon}<span>{copy.health}</span>
    </button>
    <button className={view === "drafts" ? "active" : ""} onClick={() => onView("drafts")} aria-current={view === "drafts" ? "page" : undefined}>
      {draftsIcon}<span>{copy.drafts}</span>{!live && <em className="local-badge">{copy.demoBadge}</em>}{drafts > 0 && <b className="nav-count draft" aria-label={`${drafts} ${copy.draftCountLabel}`}>{drafts}</b>}
    </button>
    <button className={view === "changes" ? "active" : ""} onClick={() => onView("changes")} aria-current={view === "changes" ? "page" : undefined}>
      {changesIcon}<span>{copy.changes}</span>{!live && <em className="local-badge">{copy.demoBadge}</em>}{changes > 0 && <b className="nav-count" aria-label={`${changes} ${copy.proposalCountLabel}`}>{changes}</b>}
    </button>
  </nav>;
}

function ProductThesis({ copy, locale }: { copy: ViewerCopy; locale: "en" | "zh-CN" }) {
  const steps = [
    { label: copy.flowSource, meta: copy.flowSourceMeta, code: "source.md" },
    { label: copy.flowDraft, meta: copy.flowDraftMeta, code: ".lwc/drafts/" },
    { label: copy.flowProposal, meta: copy.flowProposalMeta, code: "proposal.json" },
    { label: copy.flowDecision, meta: copy.flowDecisionMeta, code: "review → apply" },
  ];
  return <section className="product-thesis" aria-labelledby="product-thesis-title" data-testid="product-thesis">
    <div className="thesis-copy">
      <p className="section-kicker">{copy.heroEyebrow}</p>
      <h1 id="product-thesis-title" aria-label={copy.heroTitle}>{locale === "zh-CN" ? <><span>Agent 可以写，</span><span>知识不能悄悄失控。</span></> : copy.heroTitle}</h1>
      <p className="thesis-description">{copy.heroDescription}</p>
      <div className="thesis-actions">
        <a className="primary" href={locale === "zh-CN" ? "https://github.com/chicogong/llm-wiki-canvas/blob/main/README.zh-CN.md#快速开始" : "https://github.com/chicogong/llm-wiki-canvas#quick-start"}>{copy.heroInstall}</a>
        <a href="https://github.com/chicogong/llm-wiki-canvas">{copy.heroSource} <span aria-hidden="true">↗</span></a>
      </div>
      <ul className="thesis-boundaries">
        <li>{copy.heroBoundaryLocal}</li>
        <li>{copy.heroBoundaryModel}</li>
        <li>{copy.heroBoundaryDecision}</li>
      </ul>
    </div>
    <ol className="review-spine" aria-label={copy.evidenceWorkflow}>
      {steps.map((step, index) => <li key={step.label}>
        <span className="spine-index">{String(index + 1).padStart(2, "0")}</span>
        <span className="spine-node" aria-hidden="true" />
        <div><strong>{step.label}</strong><small>{step.meta}</small></div>
        <code>{step.code}</code>
      </li>)}
    </ol>
  </section>;
}

export function App() {
  const [graph, setGraph] = useState<WikiGraph>();
  const [error, setError] = useState<string>();
  const [inbox, setInbox] = useState<ProposalInbox>();
  const [inboxError, setInboxError] = useState<string>();
  const [drafts, setDrafts] = useState<DraftInbox>();
  const [draftsError, setDraftsError] = useState<string>();
  const [view, setView] = useState<WorkbenchView>(() => workbenchViewFromSearch(location.search));
  const [selectedId, setSelectedId] = useState<string>();
  const [acpOpen, setAcpOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>("concentric");
  const params = new URLSearchParams(location.search);
  const live = params.get("live") === "1";
  const locale = detectViewerLocale(location.search, navigator.languages);
  const copy = UI_COPY[locale];
  const reviewCopy = REVIEW_COPY[locale];
  const graphSource = params.get("graph") ?? new URL(live ? "./graph.json" : locale === "zh-CN" ? "./agent-trends-zh.json" : "./graph.json", document.baseURI).toString();
  const inboxSource = live ? "/__lwc/proposals" : new URL(locale === "zh-CN" ? "./demo-proposals-zh.json" : "./demo-proposals.json", document.baseURI).toString();
  const draftsSource = live ? "/__lwc/drafts" : new URL(locale === "zh-CN" ? "./demo-drafts-zh.json" : "./demo-drafts.json", document.baseURI).toString();

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = locale === "zh-CN" ? "LLM Wiki Canvas — Agent 知识变更审查" : "LLM Wiki Canvas — Agent Knowledge Change Review";
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("lwc-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const loadGraph = useCallback(async () => {
    try {
      const response = await fetch(graphSource, { cache: "no-store" });
      if (!response.ok) throw new Error(`Unable to read graph: HTTP ${response.status}`);
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error("Graph response is not JSON. Run pnpm demo:build or check the graph query parameter.");
      }
      const value = await response.json() as WikiGraph;
      setGraph(value);
      setError(undefined);
      setSelectedId((current) => value.nodes.some((node) => node.id === current)
        ? current
        : value.nodes.find((node) => node.path === "index.md")?.id
          ?? value.nodes.find((node) => node.kind === "index")?.id
          ?? value.nodes[0]?.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [graphSource]);

  const loadInbox = useCallback(async () => {
    try {
      const response = await fetch(inboxSource, { cache: "no-store" });
      if (!response.ok) throw new Error(`Unable to read proposals: HTTP ${response.status}`);
      const value = await response.json() as ProposalInbox;
      setInbox(value);
      setInboxError(undefined);
    } catch (reason) {
      setInboxError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [inboxSource]);

  const loadDrafts = useCallback(async () => {
    try {
      const response = await fetch(draftsSource, { cache: "no-store" });
      if (!response.ok) throw new Error(`Unable to read drafts: HTTP ${response.status}`);
      const value = await response.json() as DraftInbox;
      setDrafts(value);
      setDraftsError(undefined);
    } catch (reason) {
      setDraftsError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [draftsSource]);

  const reloadAll = useCallback(() => {
    void loadGraph();
    void loadInbox();
    void loadDrafts();
  }, [loadDrafts, loadGraph, loadInbox]);

  useEffect(() => {
    reloadAll();
    const events = live ? new EventSource("/__lwc/events") : undefined;
    events?.addEventListener("graph", () => { void loadGraph(); });
    events?.addEventListener("proposals", () => { void loadInbox(); });
    events?.addEventListener("drafts", () => { void loadDrafts(); });
    return () => { events?.close(); };
  }, [live, loadDrafts, loadGraph, loadInbox, reloadAll]);

  if (error) return <main className="status-screen"><div className="status-mark">!</div><p className="section-kicker">{copy.graphUnavailable}</p><h1>{copy.graphFailed}</h1><p>{error}</p><code>pnpm demo:build</code></main>;
  if (!graph) return <main className="status-screen"><div className="loading-mark" /><p className="section-kicker">{copy.reading}</p><h1>{copy.opening}</h1></main>;

  const selectView = (next: WorkbenchView) => {
    setView(next);
    const url = new URL(location.href);
    if (next === "map") url.searchParams.delete("view"); else url.searchParams.set("view", next);
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };
  const switchToPage = (id: string) => { setSelectedId(id); selectView("map"); };
  const openChanges = inbox?.proposals.filter((proposal) => proposal.status === "proposed" || proposal.status === "reviewed").length ?? 0;
  const activeDrafts = drafts?.drafts.filter((draft) => draft.state !== "proposed").length ?? 0;
  const viewTitle = view === "map" ? copy.mapTitle : view === "health" ? copy.healthTitle : view === "drafts" ? copy.draftsTitle : copy.changesTitle;
  const selectedNode = graph.nodes.find((node) => node.id === selectedId);

  return <main className="workbench-shell">
    <a className="skip-link" href="#workspace-content">{copy.skip}</a>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /></span><div><strong>LLM Wiki Canvas</strong><small>{copy.localWorkbench}</small></div></div>
      <div className="vault-label"><span>{copy.vaultLabel}</span><strong>{graph.rootName}</strong></div>
      <AppNavigation view={view} onView={selectView} drafts={activeDrafts} changes={openChanges} live={live} copy={copy} />
      <div className="sidebar-note"><span className="status-dot" aria-hidden="true" /><div><strong>{live ? copy.watchingSource : copy.demoEvidence}</strong><small>{live ? copy.liveProjection : copy.demoEvidenceDescription}</small></div></div>
    </aside>

    <section className={`workbench ${live ? "is-live" : "is-demo"}`} id="workspace-content">
      <header className="topbar">
        <div className="mobile-brand"><span className="brand-mark" aria-hidden="true"><i /><i /></span><strong>{graph.rootName}</strong></div>
        <div className="breadcrumb"><span>{graph.rootName}</span><b>/</b><strong>{viewTitle}</strong></div>
        <div className="evidence-route" aria-label={copy.evidenceWorkflow}><span>{copy.markdown}</span><i aria-hidden="true" /> <span>{copy.map}</span><i aria-hidden="true" /> <strong>{copy.review}</strong></div>
        <button
          type="button"
          className="cmd-topbar-btn"
          onClick={() => setCmdOpen(true)}
          title={locale === "zh-CN" ? "命令面板 (⌘K)" : "Command Palette (⌘K)"}
          aria-label={locale === "zh-CN" ? "打开命令面板" : "Open command palette"}
          data-testid="cmd-toggle-btn"
        >
          <kbd>⌘K</kbd>
        </button>
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={toggleTheme}
          title={theme === "dark" ? (locale === "zh-CN" ? "切换浅色主题" : "Switch to light mode") : (locale === "zh-CN" ? "切换深色主题" : "Switch to dark mode")}
          aria-label={theme === "dark" ? (locale === "zh-CN" ? "切换浅色主题" : "Switch to light mode") : (locale === "zh-CN" ? "切换深色主题" : "Switch to dark mode")}
          aria-pressed={theme === "dark"}
          data-testid="theme-toggle-btn"
        >
          {theme === "dark" ? (
            <Icon><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></Icon>
          ) : (
            <Icon><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" /></Icon>
          )}
        </button>
        <button type="button" className={`acp-topbar-btn ${acpOpen ? "active" : ""}`} onClick={() => setAcpOpen((prev) => !prev)} aria-expanded={acpOpen} data-testid="acp-toggle-btn">
          <i aria-hidden="true" /><span>{locale === "zh-CN" ? "Agent 协作" : "Agent ACP"}</span>
        </button>
        <a className="locale-switch" href={localeHref(locale)} hrefLang={locale === "en" ? "zh-CN" : "en"}>{copy.languageName}</a>
        <div className="topbar-meta">{graph.okf && <span className="okf-version">OKF {graph.okf.version}</span>}<span className="status-dot" aria-hidden="true" />{live ? copy.live : copy.generated} {readableDate(graph.generatedAt)}</div>
      </header>
      {!live && view === "map" && <ProductThesis copy={copy} locale={locale} />}
      {!live && <section className="demo-disclosure" aria-label={copy.demoTitle}><div><strong>{copy.demoTitle}</strong><span>{copy.demoDescription}</span></div><code>npm i -g llm-wiki-canvas</code><a href={locale === "zh-CN" ? "https://github.com/chicogong/llm-wiki-canvas/blob/main/README.zh-CN.md#快速开始" : "https://github.com/chicogong/llm-wiki-canvas#quick-start"}>{copy.quickStart}</a></section>}
      {live ? <h1 className="sr-only">{viewTitle}</h1> : <h2 className="sr-only">{viewTitle}</h2>}
      <div className="mobile-nav"><AppNavigation view={view} onView={selectView} drafts={activeDrafts} changes={openChanges} live={live} copy={copy} /></div>
      {view === "map" && (
        <MapView
          graph={graph}
          selectedId={selectedId}
          live={live}
          locale={locale}
          theme={theme}
          layoutMode={layoutMode}
          onLayoutChange={setLayoutMode}
          onSelect={setSelectedId}
          onAskAgent={() => setAcpOpen(true)}
          onOpenCommandPalette={() => setCmdOpen(true)}
          copy={copy}
        />
      )}
      {view === "health" && <HealthView graph={graph} onOpenPage={switchToPage} copy={copy} />}
      {view === "drafts" && <DraftsView inbox={drafts} error={draftsError} copy={reviewCopy} demo={!live} locale={locale} onPromoted={reloadAll} />}
      {view === "changes" && <ChangesView inbox={inbox} error={inboxError} copy={reviewCopy} demo={!live} locale={locale} onMutated={reloadAll} />}
    </section>
    <AcpTraceDrawer open={acpOpen} onClose={() => setAcpOpen(false)} live={live} locale={locale} focusedPagePath={selectedNode?.path} />
    <CommandPalette
      open={cmdOpen}
      onClose={() => setCmdOpen(false)}
      graph={graph}
      locale={locale}
      theme={theme}
      onToggleTheme={toggleTheme}
      onSelectView={selectView}
      onSelectPage={switchToPage}
      onToggleAcp={() => setAcpOpen((prev) => !prev)}
      onChangeLayout={setLayoutMode}
    />
  </main>;
}
