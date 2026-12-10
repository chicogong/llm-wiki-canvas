import type { NodeKind, WikiGraph } from "../../core/types";
import type { ViewerCopy } from "../i18n";
import { KINDS, kindLabel } from "../components/Icons";

export function HealthView({
  graph,
  onOpenPage,
  copy,
}: {
  graph: WikiGraph;
  onOpenPage: (id: string) => void;
  copy: ViewerCopy;
}) {
  const allDiagnostics = [...graph.diagnostics, ...(graph.okf?.issues ?? [])];
  const errors = allDiagnostics.filter((item) => item.level === "error").length;
  const warnings = allDiagnostics.filter((item) => item.level === "warning").length;
  const healthyPages = Math.max(0, graph.stats.files - graph.stats.orphanNodes);
  const kindCounts = KINDS.slice(1).map((item) => ({
    value: item as NodeKind,
    label: kindLabel(copy, item),
    count: graph.nodes.filter((node) => node.kind === item).length,
  }));
  const hubs = graph.nodes
    .map((node) => ({
      node,
      connections: graph.edges.filter((edge) => edge.source === node.id || edge.target === node.id).length,
    }))
    .sort((a, b) => b.connections - a.connections || a.node.title.localeCompare(b.node.title))
    .slice(0, 5);

  return (
    <div className="health-view" data-testid="health-view">
      <section className="health-intro">
        <div>
          <p className="section-kicker">{copy.vaultHealth}</p>
          <h2>{errors === 0 ? copy.healthyTitle : copy.attentionTitle}</h2>
        </div>
        <p>{copy.healthDescription}</p>
      </section>
      <section className="metric-grid" aria-label={copy.healthMetrics}>
        <article><span>{copy.pages}</span><strong>{graph.stats.files}</strong><small>{healthyPages} {copy.connected}</small></article>
        <article><span>{copy.relationships}</span><strong>{graph.stats.links}</strong><small>{copy.resolvedLinks}</small></article>
        <article className={graph.stats.brokenLinks ? "attention" : "verified"}><span>{copy.brokenLinks}</span><strong>{graph.stats.brokenLinks}</strong><small>{graph.stats.brokenLinks ? copy.needsReview : copy.allResolve}</small></article>
        <article className={graph.stats.orphanNodes ? "attention" : "verified"}><span>{copy.orphanPages}</span><strong>{graph.stats.orphanNodes}</strong><small>{graph.stats.orphanNodes ? copy.notConnected : copy.everyConnected}</small></article>
      </section>
      <div className="health-columns">
        <section className="health-card diagnostics-card">
          <div className="card-title">
            <div><p className="section-kicker">{copy.diagnostics}</p><h3>{copy.scanResults}</h3></div>
            <span>{errors} {copy.errors} · {warnings} {copy.warnings}</span>
          </div>
          {allDiagnostics.length ? (
            <ul className="diagnostic-list">
              {allDiagnostics.map((item, index) => (
                <li key={`${item.path}-${item.code}-${index}`}>
                  <span className={`diagnostic-level ${item.level}`} />
                  <div><strong>{item.message}</strong><small>{item.path} · {item.code}</small></div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="healthy-state"><span>✓</span><div><strong>{copy.noIssues}</strong><p>{copy.allParticipate}</p></div></div>
          )}
        </section>
        <section className="health-card">
          <div className="card-title">
            <div><p className="section-kicker">{copy.structure}</p><h3>{copy.pageTypes}</h3></div>
            <span>{graph.nodes.length} {copy.total}</span>
          </div>
          <div className="kind-breakdown">
            {kindCounts.map((item) => (
              <div key={item.value}>
                <span><i className={`dot ${item.value}`} aria-hidden="true" />{item.label}</span>
                <b>{item.count}</b>
                <i className="bar" aria-hidden="true"><i style={{ width: `${graph.nodes.length ? (item.count / graph.nodes.length) * 100 : 0}%` }} /></i>
              </div>
            ))}
          </div>
        </section>
        <section className="health-card hubs-card">
          <div className="card-title">
            <div><p className="section-kicker">{copy.navigation}</p><h3>{copy.mostConnected}</h3></div>
            <span>{copy.top} {hubs.length}</span>
          </div>
          <div className="hub-list">
            {hubs.map(({ node, connections }, index) => (
              <button key={node.id} onClick={() => onOpenPage(node.id)}>
                <span className="hub-rank">{String(index + 1).padStart(2, "0")}</span>
                <span><strong>{node.title}</strong><small>{kindLabel(copy, node.kind)} · {node.path}</small></span>
                <b>{connections}</b>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
