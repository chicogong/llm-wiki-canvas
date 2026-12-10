import { describe, expect, it } from "vitest";
import type { WikiGraph } from "../src/core/types.js";
import { tokenizeCode } from "../src/viewer/components/code-highlight.js";
import { isSafeExternalUrl, resolveWikiTarget, stripFrontmatter } from "../src/viewer/components/markdown-helpers.js";

const mockGraph: WikiGraph = {
  schemaVersion: 1,
  rootName: "test-vault",
  generatedAt: "2026-12-10T00:00:00.000Z",
  nodes: [
    {
      id: "n1",
      path: "concepts/Agent.md",
      title: "Agent Architecture",
      kind: "concept",
      tags: [],
      summary: "",
      wordCount: 40,
      headings: [],
      modifiedAt: "2026-12-10T00:00:00.000Z",
    },
    {
      id: "n2",
      path: "archive/Agent.md",
      title: "Legacy Agent",
      kind: "note",
      tags: [],
      summary: "",
      wordCount: 20,
      headings: [],
      modifiedAt: "2026-12-10T00:00:00.000Z",
    },
  ],
  edges: [],
  diagnostics: [],
  stats: { files: 2, links: 0, brokenLinks: 0, orphanNodes: 2 },
};

describe("MarkdownPreview helpers", () => {
  it("strips YAML frontmatter for both LF and CRLF without touching horizontal rules", () => {
    expect(stripFrontmatter("---\ntitle: A\n---\n\n# Hello\n\n---\nBody")).toBe("# Hello\n\n---\nBody");
    expect(stripFrontmatter("---\r\ntitle: A\r\n---\r\n\r\n# Hello")).toBe("# Hello");
    expect(stripFrontmatter("# No frontmatter\n\n---\nRule")).toBe("# No frontmatter\n\n---\nRule");
  });

  it("resolves wikilinks with exact path precedence, heading fragments, and basename fallback", () => {
    expect(resolveWikiTarget(mockGraph, "archive/Agent#History")?.id).toBe("n2");
    expect(resolveWikiTarget(mockGraph, "./concepts/Agent.md")?.id).toBe("n1");
    expect(resolveWikiTarget(mockGraph, "Agent Architecture")?.id).toBe("n1");
    expect(resolveWikiTarget(mockGraph, "Agent")?.id).toBe("n1");
    expect(resolveWikiTarget(mockGraph, "Nonexistent")).toBeUndefined();
  });

  it("allows only http/https external links and blocks javascript/data URIs", () => {
    expect(isSafeExternalUrl("https://example.com/docs")).toBe(true);
    expect(isSafeExternalUrl("http://localhost:4173")).toBe(true);
    expect(isSafeExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeExternalUrl("not-a-url")).toBe(false);
  });

  it("tokenizes code blocks losslessly into syntax tokens without HTML injection", () => {
    const snippet = 'const count = 42; // total\nconst msg = "ok";';
    const tokens = tokenizeCode(snippet, "ts");
    expect(tokens.map((t) => t.text).join("")).toBe(snippet);
    expect(tokens.some((t) => t.kind === "keyword" && t.text === "const")).toBe(true);
    expect(tokens.some((t) => t.kind === "number" && t.text === "42")).toBe(true);
    expect(tokens.some((t) => t.kind === "comment" && t.text === "// total")).toBe(true);
    expect(tokens.some((t) => t.kind === "string" && t.text === '"ok"')).toBe(true);

    const yamlTokens = tokenizeCode("title: Demo # note", "yaml");
    expect(yamlTokens.some((t) => t.kind === "property" && t.text === "title")).toBe(true);
    expect(yamlTokens.some((t) => t.kind === "comment" && t.text === "# note")).toBe(true);
  });
});
