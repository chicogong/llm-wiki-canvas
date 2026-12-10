import type { ReactNode } from "react";
import type { WikiGraph } from "../../core/types";
import { tokenizeCode } from "./code-highlight";
import { isSafeExternalUrl, resolveWikiTarget, stripFrontmatter } from "./markdown-helpers";

function renderInline(
  text: string,
  graph: WikiGraph,
  onSelectNode: (id: string) => void,
  keyPrefix: string,
): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRe = /(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let last = 0;
  let idx = 0;

  for (const match of text.matchAll(tokenRe)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));

    if (match[2]) {
      const rawTarget = match[2].trim();
      const label = (match[3] ?? rawTarget.split("#")[0]).trim();
      const node = resolveWikiTarget(graph, rawTarget);
      if (node) {
        parts.push(
          <button
            type="button"
            className="md-wikilink"
            key={`${keyPrefix}-wl-${idx++}`}
            onClick={() => onSelectNode(node.id)}
            title={node.path}
          >
            {label}
          </button>,
        );
      } else {
        parts.push(
          <span className="md-wikilink-missing" key={`${keyPrefix}-wl-${idx++}`} title={rawTarget}>
            {label}
          </span>,
        );
      }
    } else if (match[4] && match[5]) {
      const linkLabel = match[4];
      const href = match[5];
      const internalNode = !/^https?:/i.test(href) ? resolveWikiTarget(graph, href) : undefined;
      if (internalNode) {
        parts.push(
          <button
            type="button"
            className="md-wikilink"
            key={`${keyPrefix}-ml-${idx++}`}
            onClick={() => onSelectNode(internalNode.id)}
            title={internalNode.path}
          >
            {linkLabel}
          </button>,
        );
      } else if (isSafeExternalUrl(href)) {
        parts.push(
          <a
            className="md-ext-link"
            key={`${keyPrefix}-el-${idx++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {linkLabel}
          </a>,
        );
      } else {
        parts.push(<span key={`${keyPrefix}-ul-${idx++}`}>{linkLabel}</span>);
      }
    } else if (match[6]) {
      parts.push(<code key={`${keyPrefix}-c-${idx++}`}>{match[6]}</code>);
    } else if (match[7]) {
      parts.push(<strong key={`${keyPrefix}-b-${idx++}`}>{match[7]}</strong>);
    } else if (match[8]) {
      parts.push(<em key={`${keyPrefix}-i-${idx++}`}>{match[8]}</em>);
    }
    last = start + match[0].length;
  }

  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function MarkdownPreview({
  content,
  graph,
  onSelectNode,
}: {
  content: string;
  graph: WikiGraph;
  onSelectNode: (id: string) => void;
}) {
  const body = stripFrontmatter(content);
  const lines = body.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim().split(/\s+/)[0] || "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      const tokens = tokenizeCode(codeLines.join("\n"), lang);
      blocks.push(
        <div className="md-code-wrap" key={`code-${i}`}>
          {lang && <span className="md-code-lang">{lang}</span>}
          <pre className="md-code-block">
            <code>
              {tokens.map((tok, tIdx) =>
                tok.kind === "plain" ? tok.text : <span key={tIdx} className={`tok-${tok.kind}`}>{tok.text}</span>,
              )}
            </code>
          </pre>
        </div>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const rendered = renderInline(heading[2], graph, onSelectNode, `h-${i}`);
      if (level === 1) blocks.push(<h3 className="md-h1" key={`h-${i}`}>{rendered}</h3>);
      else if (level === 2) blocks.push(<h4 className="md-h2" key={`h-${i}`}>{rendered}</h4>);
      else blocks.push(<h5 className="md-h3" key={`h-${i}`}>{rendered}</h5>);
      i += 1;
      continue;
    }

    if (line.trim().startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote className="md-quote" key={`q-${i}`}>
          {renderInline(quoteLines.join(" "), graph, onSelectNode, `q-${i}`)}
        </blockquote>,
      );
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const rawItem = lines[i].replace(/^\s*[-*]\s+/, "");
        const task = rawItem.match(/^\[( |x|X)\]\s+(.+)$/);
        if (task) {
          const checked = task[1].toLowerCase() === "x";
          items.push(
            <li key={`li-${i}`} className={`md-task${checked ? " is-done" : ""}`}>
              <span className="md-checkbox" aria-hidden="true">{checked ? "✓" : ""}</span>
              <span>{renderInline(task[2], graph, onSelectNode, `li-${i}`)}</span>
            </li>,
          );
        } else {
          items.push(<li key={`li-${i}`}>{renderInline(rawItem, graph, onSelectNode, `li-${i}`)}</li>);
        }
        i += 1;
      }
      blocks.push(<ul className="md-list" key={`ul-${i}`}>{items}</ul>);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, "");
        items.push(<li key={`oli-${i}`}>{renderInline(itemText, graph, onSelectNode, `oli-${i}`)}</li>);
        i += 1;
      }
      blocks.push(<ol className="md-list ordered" key={`ol-${i}`}>{items}</ol>);
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith(">") &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p className="md-para" key={`p-${i}`}>
        {renderInline(paraLines.join(" "), graph, onSelectNode, `p-${i}`)}
      </p>,
    );
  }

  return <div className="md-reader" data-testid="markdown-reader">{blocks}</div>;
}
