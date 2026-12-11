import { useEffect, useRef } from "react";
import cytoscape, { type Core, type LayoutOptions, type Layouts, type StylesheetJson } from "cytoscape";
import type { WikiGraph } from "../../core/types";
import type { ViewerCopy } from "../i18n";

export type GraphLayoutMode = "concentric" | "cose" | "breadthfirst";

function graphFitPadding(width: number): number {
  return width < 600 ? 28 : 72;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function readGraphStylesheet(): StylesheetJson {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const palette = {
    ink: token("--ink") || "#171b24",
    paper: token("--surface") || "#ffffff",
    line: token("--line-strong") || "#b9c2cf",
    relation: token("--relation") || "#c5ccd7",
    index: token("--kind-index") || "#3559a6",
    concept: token("--kind-concept") || "#3f827a",
    source: token("--kind-source") || "#c6813f",
    note: token("--kind-note") || "#dce2e9",
    selected: token("--focus") || "#3559a6",
    verified: token("--verified") || "#247468",
    warning: token("--warning") || "#b66b2d",
    danger: token("--danger") || "#b64b4b",
  };
  return [
    {
      selector: "node",
      style: {
        "background-color": palette.note,
        "border-color": palette.line,
        "border-width": 1.5,
        label: "data(label)",
        color: palette.ink,
        "font-family": "system-ui",
        "font-size": "11px",
        "font-weight": 600,
        "text-wrap": "wrap",
        "text-max-width": "126px",
        "text-valign": "bottom",
        "text-margin-y": 11,
        "text-background-color": palette.paper,
        "text-background-opacity": 0.94,
        "text-background-padding": "4px",
        width: 27,
        height: 27,
        "transition-property": "opacity, border-color, border-width",
        "transition-duration": 160,
      },
    },
    { selector: "node[kind = 'index']", style: { "background-color": palette.index, "border-color": palette.index, shape: "ellipse", width: 44, height: 44, "font-size": "12px", "text-max-width": "154px" } },
    { selector: "node[kind = 'concept']", style: { "background-color": palette.concept, "border-color": palette.concept, shape: "ellipse", width: 34, height: 34 } },
    { selector: "node[kind = 'source']", style: { "background-color": palette.source, "border-color": palette.source, shape: "ellipse", width: 32, height: 32 } },
    { selector: "node[kind = 'note']", style: { "background-color": palette.note, "border-color": palette.line, shape: "ellipse" } },
    { selector: "node[trust = 'machine-confirmed']", style: { "border-color": palette.selected, "border-width": 2.5 } },
    { selector: "node[trust = 'human-reviewed']", style: { "border-color": palette.verified, "border-width": 3 } },
    { selector: "node[lifecycle = 'deprecated']", style: { "border-color": palette.warning, "border-style": "dashed", "border-width": 3 } },
    { selector: "node[stale = 'yes']", style: { "border-color": palette.danger, "border-style": "dashed", "border-width": 3 } },
    { selector: "edge", style: { width: 1.25, "line-color": palette.relation, "target-arrow-color": palette.line, "target-arrow-shape": "triangle", "arrow-scale": 0.65, "curve-style": "bezier", opacity: 0.88, "transition-property": "opacity, line-color, width", "transition-duration": 160 } },
    { selector: "edge.context", style: { width: 2.2, "line-color": palette.selected, "target-arrow-color": palette.selected, opacity: 0.98, "z-index": 20 } },
    { selector: "node.context", style: { "border-color": palette.selected, "border-width": 2.5, opacity: 1 } },
    { selector: ":selected", style: { "border-color": palette.selected, "border-width": 3, "underlay-color": palette.selected, "underlay-opacity": 0.16, "underlay-padding": 10, opacity: 1 } },
    { selector: "node.dimmed", style: { opacity: 0.44 } },
    { selector: "edge.dimmed", style: { opacity: 0.26 } },
    { selector: ".hidden", style: { display: "none" } },
  ];
}

function buildLayoutOptions(mode: GraphLayoutMode, width: number, animate: boolean): LayoutOptions {
  const padding = graphFitPadding(width);
  const anim = animate && !prefersReducedMotion();
  if (mode === "cose") {
    return {
      name: "cose",
      animate: anim ? "end" : false,
      animationDuration: anim ? 260 : 0,
      animationEasing: "ease-out-cubic",
      fit: true,
      padding,
      nodeRepulsion: () => 180_000,
      idealEdgeLength: () => 115,
      edgeElasticity: () => 80,
      nodeOverlap: 24,
      numIter: 450,
      randomize: false,
    } as LayoutOptions;
  }
  if (mode === "breadthfirst") {
    return {
      name: "breadthfirst",
      directed: true,
      animate: anim,
      animationDuration: anim ? 260 : 0,
      animationEasing: "ease-out-cubic",
      fit: true,
      padding,
      spacingFactor: 1.35,
      avoidOverlap: true,
    };
  }
  return {
    name: "concentric",
    animate: anim,
    animationDuration: anim ? 260 : 0,
    animationEasing: "ease-out-cubic",
    fit: true,
    padding,
    avoidOverlap: true,
    nodeDimensionsIncludeLabels: true,
    minNodeSpacing: 76,
    spacingFactor: 1.18,
    equidistant: true,
    startAngle: -Math.PI / 2,
    concentric: (node) => (node.data("kind") === "index" ? 10 : 1),
    levelWidth: () => 5,
  };
}

export function GraphStage({
  graph,
  visibleIds,
  selectedId,
  layoutMode,
  theme,
  onLayoutChange,
  onSelect,
  copy,
  locale,
}: {
  graph: WikiGraph;
  visibleIds: Set<string>;
  selectedId?: string;
  layoutMode: GraphLayoutMode;
  theme: "light" | "dark";
  onLayoutChange: (mode: GraphLayoutMode) => void;
  onSelect: (id: string) => void;
  copy: ViewerCopy;
  locale: "en" | "zh-CN";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const activeLayoutRef = useRef<Layouts | null>(null);
  const onSelectRef = useRef(onSelect);
  const initialLayoutRef = useRef<GraphLayoutMode>(layoutMode);
  const hasMountedLayoutRef = useRef(false);
  onSelectRef.current = onSelect;
  const zh = locale === "zh-CN";

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const cy = cytoscape({
      container,
      elements: [
        ...graph.nodes.map((node) => ({
          data: {
            id: node.id,
            label: node.title,
            kind: node.kind,
            trust: node.trust?.tier ?? "none",
            stale: node.trust?.stale ? "yes" : "no",
            lifecycle: node.trust?.status ?? "none",
          },
        })),
        ...graph.edges.map((edge) => ({
          data: { id: edge.id, source: edge.source, target: edge.target, kind: edge.kind },
        })),
      ],
      style: readGraphStylesheet(),
      layout: buildLayoutOptions(initialLayoutRef.current, container.clientWidth, false),
      minZoom: 0.25,
      maxZoom: 2.4,
      wheelSensitivity: 0.25,
    });
    cy.on("tap", "node", (event) => onSelectRef.current(event.target.id()));
    cyRef.current = cy;
    hasMountedLayoutRef.current = false;

    let rafId = 0;
    const ro = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => {
            cyRef.current?.resize();
          });
        })
      : null;
    ro?.observe(container);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      activeLayoutRef.current?.stop();
      activeLayoutRef.current = null;
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const id = requestAnimationFrame(() => {
      cy.style(readGraphStylesheet());
    });
    return () => cancelAnimationFrame(id);
  }, [theme]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    if (!hasMountedLayoutRef.current) {
      hasMountedLayoutRef.current = true;
      return;
    }
    activeLayoutRef.current?.stop();
    const visible = cy.elements(":visible");
    if (visible.length === 0) return;
    const layout = visible.layout(buildLayoutOptions(layoutMode, ref.current?.clientWidth ?? 1000, true));
    activeLayoutRef.current = layout;
    layout.run();
  }, [layoutMode]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.nodes().forEach((node) => {
        if (visibleIds.has(node.id())) node.removeClass("hidden");
        else node.addClass("hidden");
      });
      cy.edges().forEach((edge) => {
        if (visibleIds.has(edge.source().id()) && visibleIds.has(edge.target().id())) edge.removeClass("hidden");
        else edge.addClass("hidden");
      });
    });
    const visible = cy.elements(":visible");
    if (visible.length === 0) return;
    const padding = graphFitPadding(ref.current?.clientWidth ?? 1000);
    if (prefersReducedMotion()) {
      cy.fit(visible, padding);
    } else {
      cy.stop(true, false);
      cy.animate({ fit: { eles: visible, padding } }, { duration: 220, easing: "ease-out-cubic" });
    }
  }, [visibleIds]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.$(":selected").unselect();
      cy.elements().removeClass("context dimmed");
      if (!selectedId) return;
      const node = cy.getElementById(selectedId);
      if (node.empty()) return;
      const neighborhood = node.closedNeighborhood();
      cy.elements().difference(neighborhood).addClass("dimmed");
      node.select();
      neighborhood.addClass("context");
    });
  }, [selectedId]);

  const fit = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const visible = cy.elements(":visible");
    const padding = graphFitPadding(ref.current?.clientWidth ?? 1000);
    if (prefersReducedMotion()) {
      cy.fit(visible, padding);
    } else {
      cy.stop(true, false);
      cy.animate({ fit: { eles: visible, padding } }, { duration: 220, easing: "ease-out-cubic" });
    }
  };

  const zoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    const level = Math.max(cy.minZoom(), Math.min(cy.maxZoom(), cy.zoom() * factor));
    const renderedPosition = { x: cy.width() / 2, y: cy.height() / 2 };
    if (prefersReducedMotion()) {
      cy.zoom({ level, renderedPosition });
    } else {
      cy.stop(true, false);
      cy.animate({ zoom: { level, renderedPosition } }, { duration: 150, easing: "ease-out-cubic" });
    }
  };

  return (
    <div className="graph-stage">
      <div ref={ref} className="graph-canvas" data-testid="graph-canvas" aria-label={copy.mapTitle} role="img" />
      <div className="graph-layout-switcher" role="group" aria-label={zh ? "图谱布局" : "Graph layout"}>
        <button type="button" aria-pressed={layoutMode === "concentric"} className={layoutMode === "concentric" ? "active" : ""} onClick={() => onLayoutChange("concentric")}>
          {zh ? "环形" : "Ring"}
        </button>
        <button type="button" aria-pressed={layoutMode === "cose"} className={layoutMode === "cose" ? "active" : ""} onClick={() => onLayoutChange("cose")}>
          {zh ? "星图" : "Force"}
        </button>
        <button type="button" aria-pressed={layoutMode === "breadthfirst"} className={layoutMode === "breadthfirst" ? "active" : ""} onClick={() => onLayoutChange("breadthfirst")}>
          {zh ? "分层" : "Tree"}
        </button>
      </div>
      <div className="graph-controls" aria-label={copy.mapControls}>
        <button type="button" onClick={() => zoom(1.22)} aria-label={copy.zoomIn}>+</button>
        <button type="button" onClick={() => zoom(0.82)} aria-label={copy.zoomOut}>−</button>
        <button type="button" onClick={fit} aria-label={copy.fitMap}>{copy.fit}</button>
      </div>
    </div>
  );
}
