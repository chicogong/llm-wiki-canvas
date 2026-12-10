import type { WikiGraph, WikiNode } from "../../core/types.js";

export function stripFrontmatter(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) return normalized;
  const end = normalized.indexOf("\n---\n", 4);
  if (end === -1) return normalized;
  return normalized.slice(end + 5).trimStart();
}

export function resolveWikiTarget(graph: WikiGraph, rawTarget: string): WikiNode | undefined {
  const clean = rawTarget.split("#")[0].trim().replace(/^\.\//, "").toLowerCase();
  if (!clean) return undefined;
  const cleanMd = clean.endsWith(".md") ? clean : `${clean}.md`;
  // Prefer exact path match first, then title, then basename to avoid collisions in nested folders.
  return (
    graph.nodes.find((node) => {
      const p = node.path.toLowerCase();
      return p === clean || p === cleanMd;
    }) ??
    graph.nodes.find((node) => node.title.toLowerCase() === clean) ??
    graph.nodes.find((node) => {
      const p = node.path.toLowerCase();
      const base = p.split("/").pop() ?? p;
      return base === clean || base === cleanMd;
    })
  );
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
