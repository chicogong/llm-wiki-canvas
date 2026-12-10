import { useEffect, useMemo, useRef, useState } from "react";
import type { WikiGraph } from "../../core/types";
import type { GraphLayoutMode } from "./GraphStage";
import { Icon } from "./Icons";

export type CommandWorkbenchView = "map" | "health" | "drafts" | "changes";

interface PaletteItem {
  id: string;
  group: "command" | "page";
  label: string;
  meta: string;
  dotKind?: string;
  shortcut?: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  graph,
  locale,
  theme,
  onToggleTheme,
  onSelectView,
  onSelectPage,
  onToggleAcp,
  onChangeLayout,
}: {
  open: boolean;
  onClose: () => void;
  graph: WikiGraph;
  locale: "en" | "zh-CN";
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onSelectView: (view: CommandWorkbenchView) => void;
  onSelectPage: (id: string) => void;
  onToggleAcp: () => void;
  onChangeLayout: (layout: GraphLayoutMode) => void;
}) {
  const zh = locale === "zh-CN";
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const commands: PaletteItem[] = [
      {
        id: "cmd-view-map",
        group: "command",
        label: zh ? "切换到知识图谱 (Map)" : "Go to Knowledge Map",
        meta: zh ? "视图" : "View",
        shortcut: "Map",
        run: () => onSelectView("map"),
      },
      {
        id: "cmd-view-changes",
        group: "command",
        label: zh ? "打开变更收件箱 (Changes)" : "Open Changes Inbox",
        meta: zh ? "审阅提案与 Diff" : "Review proposals & diff",
        shortcut: "Changes",
        run: () => onSelectView("changes"),
      },
      {
        id: "cmd-view-drafts",
        group: "command",
        label: zh ? "打开隔离草稿箱 (Drafts)" : "Open Isolated Drafts",
        meta: zh ? "检查来源提取草稿" : "Inspect source intake drafts",
        shortcut: "Drafts",
        run: () => onSelectView("drafts"),
      },
      {
        id: "cmd-view-health",
        group: "command",
        label: zh ? "查看图谱健康度 (Health)" : "Open Graph Health",
        meta: zh ? "断链、孤岛与可信度" : "Broken links, orphans & trust",
        shortcut: "Health",
        run: () => onSelectView("health"),
      },
      {
        id: "cmd-theme",
        group: "command",
        label: theme === "dark"
          ? (zh ? "切换为浅色主题" : "Switch to Light Theme")
          : (zh ? "切换为深色主题" : "Switch to Dark Theme"),
        meta: zh ? "外观主题" : "Appearance",
        shortcut: theme === "dark" ? "Light" : "Dark",
        run: onToggleTheme,
      },
      {
        id: "cmd-acp",
        group: "command",
        label: zh ? "打开 / 收起 Agent ACP 协作抽屉" : "Toggle Agent ACP Trace Drawer",
        meta: zh ? "多 Agent 协作与追踪" : "Multi-agent trace & prompts",
        shortcut: "ACP",
        run: onToggleAcp,
      },
      {
        id: "cmd-layout-ring",
        group: "command",
        label: zh ? "图谱布局：环形 (Ring)" : "Graph Layout: Concentric Ring",
        meta: zh ? "切换布局" : "Layout",
        run: () => { onSelectView("map"); onChangeLayout("concentric"); },
      },
      {
        id: "cmd-layout-force",
        group: "command",
        label: zh ? "图谱布局：星图 (Force)" : "Graph Layout: Force-Directed",
        meta: zh ? "切换布局" : "Layout",
        run: () => { onSelectView("map"); onChangeLayout("cose"); },
      },
      {
        id: "cmd-layout-tree",
        group: "command",
        label: zh ? "图谱布局：分层 (Tree)" : "Graph Layout: Hierarchy Tree",
        meta: zh ? "切换布局" : "Layout",
        run: () => { onSelectView("map"); onChangeLayout("breadthfirst"); },
      },
    ];

    const pages: PaletteItem[] = graph.nodes.map((node) => ({
      id: `page-${node.id}`,
      group: "page",
      label: node.title,
      meta: `${node.path}${node.tags.length ? ` · ${node.tags.slice(0, 3).join(", ")}` : ""}`,
      dotKind: node.kind,
      run: () => onSelectPage(node.id),
    }));

    const needle = query.trim().toLowerCase();
    if (!needle) {
      return [...commands, ...pages.slice(0, 12)];
    }

    const terms = needle.split(/\s+/).filter(Boolean);
    const matchItem = (item: PaletteItem) => {
      const hay = `${item.label} ${item.meta} ${item.shortcut ?? ""}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    };

    const matchedPages = pages.filter(matchItem).slice(0, 20);
    const matchedCommands = commands.filter(matchItem);
    return [...matchedPages, ...matchedCommands];
  }, [graph.nodes, onChangeLayout, onSelectPage, onSelectView, onToggleAcp, onToggleTheme, query, theme, zh]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  if (!open) return null;

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    onClose();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      execute(items[activeIndex]);
    }
  };

  return (
    <div
      className="cmd-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="cmd-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={zh ? "快速命令与页面跳转" : "Command palette"}
        data-testid="command-palette"
        onKeyDown={handleKeyDown}
      >
        <div className="cmd-input-row">
          <Icon><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></Icon>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={zh ? "搜索页面、路径、标签，或输入命令（如 主题 / 布局 / 变更）…" : "Jump to page, path, tag, or run a command…"}
            aria-label={zh ? "搜索命令或页面" : "Search commands or pages"}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="cmd-list" ref={listRef} role="listbox">
          {items.length === 0 ? (
            <div className="cmd-empty">{zh ? "没有匹配的页面或命令。" : "No matching pages or commands."}</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                data-active={idx === activeIndex ? "true" : undefined}
                className={`cmd-item ${idx === activeIndex ? "active" : ""}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => execute(item)}
              >
                {item.dotKind ? <i className={`dot ${item.dotKind}`} aria-hidden="true" /> : <span className="cmd-glyph" aria-hidden="true">⌘</span>}
                <span className="cmd-item-text">
                  <strong>{item.label}</strong>
                  <small>{item.meta}</small>
                </span>
                {item.shortcut && <kbd className="cmd-kbd">{item.shortcut}</kbd>}
              </button>
            ))
          )}
        </div>
        <footer className="cmd-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> {zh ? "选择" : "Navigate"}</span>
          <span><kbd>↵</kbd> {zh ? "执行" : "Run"}</span>
          <span><kbd>ESC</kbd> {zh ? "关闭" : "Close"}</span>
        </footer>
      </div>
    </div>
  );
}
