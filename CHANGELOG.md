# Changelog

All notable changes will be documented here. This project follows Semantic Versioning after its first public release.

## [Unreleased]

### Added

- Upgraded the local loopback Workbench with an interactive Markdown reader (clickable `[[wikilink]]` navigation, task lists, safe external links, and zero-dependency code syntax highlighting), two-step proposal approval bar (`proposed → reviewed → applied` with SHA-256 conflict blocking), one-click draft promotion, and a multi-agent ACP Trace sidebar with quick-action prompts.
- Added dark mode with system preference detection and in-place Cytoscape theme updates, a global `⌘K` / `Ctrl+K` command palette, a draggable/keyboard-accessible Inspector resizer with `ResizeObserver` canvas adaptation, and Concentric Ring / Force-Directed / Hierarchy Tree layout switching with 1-hop / 2-hop neighborhood filtering.

### Changed

- Rebuilt the Drafts and Changes workbench layout around readable evidence dossiers, corrected nested ledger and comparison grids, aligned the three-stage review lifecycle, restored a keyboard-accessible page picker at narrow widths, and added breakpoint regressions for long paths and hashes.
- Clarified synthetic versus live evidence throughout the public Demo, localized its Chinese review fixtures and operation labels, and changed non-runnable demo commands into explicit templates.
- Added shareable `view` query state, 44px mobile navigation/filter targets, and build-time SHA-256 verification for every checked-in demo evidence chain.
- Made the public Viewer demonstrate the read-only Drafts and Changes review loop with sanitized synthetic evidence, and completed Chinese localization for the core review workflow.
- Fixed the live Workbench to load the served Vault graph instead of bundled demo data, ignored external Markdown URLs during relationship analysis, and removed the Cytoscape font-family warning.
- Reframed the product around its narrowest differentiated job: Git-style change control for AI-maintained Markdown knowledge, with bounded evidence, isolated drafts, hash-bound proposals, and human-controlled write-back.
- Reordered the README, comparison guide, workflows, roadmap, package metadata, and static Demo so graphs and Canvas support the review workflow instead of defining the product.
- Added a bilingual review-spine introduction to the static Demo while preserving the local-first Workbench and its existing evidence views.

## [0.2.0] - 2026-08-14

### Added

- A decision-oriented Viewer with Overview, Inbox, Explore, and Trust workspaces, clearer evidence states, and responsive English/Chinese navigation.
- A deterministic Chinese Agent technology-radar demo with searchable mock knowledge and explicitly dated public-source snapshots.
- A governed `intake draft --stdin` command plus JSON output for Intake and Proposal automation without writing formal Markdown.
- An experimental DeepSeek Harness knowledge-manager bundle exposing six bounded LWC tools for status, context, Intake, isolated drafts, Proposal creation, and diff review.
- Bilingual DeepSeek Harness setup, threat-model, human-handoff, and rollback documentation.

### Security

- Harness workspace roots come only from the session cwd; absolute paths, traversal, reserved targets, symlink escapes, oversized context, and oversized process output fail closed.
- The knowledge-manager profile disables generic shell, filesystem editing/search, Web, workflow, Ralph, and subagent surfaces; human-only review, reject, and apply actions are never registered as tools.
- Harness integration tests prove formal Markdown remains unchanged through source snapshot, isolated draft, Proposal, and diff creation.

### Compatibility

- Core graph, context, Intake, Proposal, Canvas, Excalidraw, OKF, and Agent compatibility schemas remain at version 1.
- The optional Harness package requires `llm-wiki-canvas ^0.2.0` because earlier releases do not include the governed draft-write command.

## [0.1.0] - 2026-08-12

### Added

- Markdown, YAML frontmatter, WikiLink, embed, and Markdown-link compiler.
- Stable graph IDs, link diagnostics, orphan detection, and JSON Canvas export.
- Local relationship Viewer with desktop and mobile layouts.
- Repository-scoped Agent Skill for ingest, query, lint, and visualization workflows.
- Release-style verification for source, package, CLI, production Viewer, and sensitive information.
- Complete English and Simplified Chinese project guides, an Atlas screenshot, and a reproducible example walkthrough with benefit comparisons.
- Deterministic topology layout with low-noise relationship highlighting and a dark local-instrument Viewer theme.
- Explicit open-source commit boundaries for reproducible public artifacts versus private or machine-local state.
- English and Chinese comparison and usage guides covering Obsidian, QMD, LLM Wiki, WeKnora, Agent Skills, and CI workflows.
- English and Chinese AI Agent integration guides, shared `AGENTS.md` rules, and native Skill adapters for Codex, TRAE, Qoder, and Claude Code, with an explicit Tencent WorkBuddy workspace workflow.
- A tested `lwc report` command for Markdown or JSON structure snapshots, a source-checkout `pnpm lwc` entry point, and bilingual benefit and workflow guides grounded in reproducible counts.
- A guarded `lwc proposal` lifecycle with isolated drafts, rendered diffs, review/reject states, exact-ID confirmation, SHA-256 integrity and target-drift checks, rollback attempts, and bilingual security documentation.
- Deterministic editable Excalidraw scene export through `lwc excalidraw` and `lwc build --excalidraw`, with stable IDs, typed relationship styles, relative source paths, and packaged CLI coverage.
- Focused Mermaid and Excalidraw diagrams through `lwc diagram`, with exact focus resolution, one- or two-layer traversal, direction and page-kind filters, broken-link evidence, and shared-subgraph parity tests.
- Position-owned Canvas and Excalidraw rebuilds that retain existing coordinates and manual annotations, place new pages outside the occupied layout, preserve embedded Excalidraw files, and report removed generated pages.
- Governed Markdown/text intake through `lwc intake create/show/propose`, including copied source snapshots, SHA-256 provenance, generator records, duplicate detection, single-target scope, drift/tamper checks, isolated `.lwc/drafts`, and handoff into the existing human-reviewed proposal lifecycle.
- A live, read-only Drafts Workbench with source/draft comparison, evidence-chain states, scope and hash validation, generator provenance, safe CLI handoff, filesystem refresh events, and desktop/mobile coverage; Changes now carries intake provenance into review.
- Deterministic cross-Agent contract verification through `lwc agents`, including Markdown/JSON output, strict CI failure, safe regular-file checks, Codex/Claude Code/Qoder/TRAE adapters, an honest manual WorkBuddy state, and a generated public compatibility matrix.
- Dry-run-first cross-Agent scaffolding through `lwc init`, with host selection, packaged canonical Skill resources, preservation of valid workspace-owned rules, all-or-nothing conflict blocking, exclusive file creation, and packaged CLI regression coverage.
- An opt-in synthetic host runtime fixture that distinguishes deterministic reference evidence, real host execution, authentication blocks, unavailable binaries, and semantic failures without touching formal Markdown or storing sessions.
- Linux and macOS package CI across supported Node.js 22 and 24 LTS releases, plus repeatable release checks and a documented schema compatibility policy.
- Bounded, read-only Agent context export through `lwc context`, with exact focus resolution, relationship depth/direction/type filters, page and word budgets, source hashes, truncation evidence, symlink refusal, Markdown/JSON output, and a copy-ready Workbench handoff.
- Open Knowledge Format v0.2 consumption through `lwc okf check`, arbitrary concept types, trust/provenance/freshness fields, bundle-root links, descriptive Attested Computation contracts, a no-execution boundary, and a responsive Workbench Trust Inspector.

### Fixed

- Strict ISO 8601 datetime and calendar-date validation for OKF trust, freshness, provenance, and usage-window signals.
- Latest verification selection by timestamp rather than frontmatter array order.
- Visible OKF checker warnings/errors in Map and Health, plus preservation of unknown concept types, recommended optional fields, and producer-defined frontmatter.
- A pinned official Acme Retail OKF bundle regression at upstream commit `374e0bc4c644310ff56cdf9c0fe81eccdec862b0`.
- Generated third-party licenses and copyright notices included and checked in the npm package.
- Reworked the Viewer as an evidence-cartography desk, distinguished synthetic static data from the local live Workbench, made GitHub Pages subpath assets portable, and added a real browser-to-`lwc serve` proposal-review test that proves formal Markdown remains unchanged.
- Normalized CLI help around `lwc`, added a friendly missing-proposal error, and aligned default consumer installation and both binary versions with the package manifest.

### Compatibility

- Graph/report, intake, proposal, Agent compatibility, scaffolding, and host-runtime JSON remain at `schemaVersion: 1`; readers must reject unsupported future versions instead of guessing.
- Obsidian Canvas output follows JSON Canvas `1.0`; generated Excalidraw scenes use Excalidraw file format version `2`.
- Stable IDs and preserved positions remain compatibility promises within schema version 1. See [Schema compatibility](docs/schema-compatibility.md) for the change policy.
- Context bundles use `schemaVersion: 1`; relative paths, full-file hashes, explicit limits, and truncation/omission counts are compatibility fields. Page content is evidence, not an instruction channel.
