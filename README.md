# LLM Wiki Canvas

[English](README.md) · [简体中文](README.zh-CN.md)

[![CI](https://github.com/chicogong/llm-wiki-canvas/actions/workflows/ci.yml/badge.svg)](https://github.com/chicogong/llm-wiki-canvas/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/llm-wiki-canvas.svg)](https://www.npmjs.com/package/llm-wiki-canvas)
[![License](https://img.shields.io/badge/license-Apache--2.0-163A5F.svg)](LICENSE)

**A Git-style Proposal review layer before AI Agents change Markdown knowledge.**

Agents can write. Knowledge should not drift silently.

LLM Wiki Canvas gives Codex, Claude Code, DeepSeek Harness, Qoder, TRAE, and Tencent WorkBuddy a bounded way to understand Markdown and propose changes. Its core is source SHA-256, an Evidence Ledger of what the Agent received and produced, exact diffs, explicit omission disclosure, stale-base blocking, and a human accept/reject decision.

Markdown remains the source of truth. LWC does not upload your Vault or ship an LLM, vector database, chat UI, cloud service, or required MCP server.

[Explore the synthetic Atlas](https://realtime-ai.chat/llm-wiki-canvas/) · [中文热点雷达](https://realtime-ai.chat/llm-wiki-canvas/?lang=zh-CN) · [Install from npm](#quick-start) · [Read the usage guide](docs/usage.md)

![LLM Wiki Canvas Agent knowledge change review flow](public/social-preview.png)

## Interactive local workbench

Running `lwc serve /path/to/vault` opens a local loopback Workbench with live Markdown reading, two-step proposal approval, and multi-agent ACP collaboration:

- **Knowledge Map & Markdown Reader**: Switch between Concentric Ring, Force-Directed, and Hierarchy Tree layouts with 1-hop / 2-hop neighborhood filters, drag-to-resize inspector, clickable `[[wikilink]]` navigation, task lists, and zero-dependency syntax highlighting.
- **Dark Mode & `⌘K` Command Palette**: Press `⌘K` / `Ctrl+K` from any view to fuzzy-jump across pages, switch views/layouts, toggle dark/light theme, or open the ACP drawer.
- **Two-Step Local Approval**: Review exact diffs, SHA-256 hashes, and topology impact in **Changes**, approve first (`proposed → reviewed`), then apply to the Vault (`reviewed → applied`) with automatic stale-base conflict blocking.
- **Multi-Agent ACP Trace Sidebar**: Inspect agent reasoning, tool calls, and quick-action prompts side by side with the focused Markdown page.

![Knowledge Map with local Markdown reader, clickable wikilinks, and syntax highlighting](docs/assets/workbench-map-markdown.png)

| Dark Mode & `⌘K` Command Palette | Two-Step Proposal Approval & Exact Diff |
| --- | --- |
| ![Dark mode and Cmd+K command palette](docs/assets/workbench-dark-cmdk.png) | ![Local two-step proposal review and diff](docs/assets/workbench-changes-review.png) |

![Multi-Agent ACP Trace sidebar](docs/assets/workbench-acp-drawer.png)

## The problem it solves

Code changes can use branches, diffs, CI, review, and merge protection. When Agent-authored knowledge bypasses equivalent controls, a plausible Markdown edit can hide a stale source, an over-broad read, a concurrent overwrite, or a conclusion that cannot be traced back to evidence.

LWC adds that missing change-control loop without moving your files into another platform:

```text
selected source + bounded context → Evidence Ledger → hash-bound draft → exact Proposal diff → human accept/reject → Markdown
```

## The core loop

- **Give an Agent bounded evidence.** Export an exact page neighborhood with page and word limits, relative paths, full-file hashes, and explicit omissions.
- **Keep generated work outside formal knowledge.** Capture one selected source, retain its snapshot and SHA-256, and let the Agent edit only the declared isolated draft.
- **Review the change, not a promise.** Inspect the exact diff, source and target hashes, target scope, structural impact, and conflicts before approval.
- **Fail closed when evidence drifts.** A changed source, draft, proposal, or target invalidates the earlier handoff instead of silently applying it.
- **Keep the decision human.** A person explicitly accepts or rejects the Proposal; an Agent or Viewer never invents that decision.
- **Keep the workflow portable.** The same file contract and CLI work across Agent hosts; the optional DeepSeek Harness bundle exposes only the bounded knowledge-manager surface.

## Supporting capabilities

- **Markdown stays the source of truth.** No proprietary database or forced migration.
- **Evidence stays inspectable.** The Evidence Ledger shows the selected source, captured copy, source hash, declared target, isolated draft, and what the Agent produced.
- **Relationships become visible.** Search, filter by kind or 1/2-hop neighborhood, switch Ring/Force/Tree layouts, and read full Markdown pages with clickable `[[wikilink]]` jumps.
- **Wiki quality becomes testable.** Broken links, ambiguous links, missing titles, and orphan pages have exact paths.
- **OKF trust stays inspectable.** Open Knowledge Format v0.2 origin, verification, freshness, lifecycle, sources, and Attested Computation contracts travel through the graph and bounded context without becoming an opaque score or executable payload.
- **The Canvas stays yours.** Rebuilds preserve adjusted positions, text/link/group annotations, and manual edges while placing only new pages.
- **Excalidraw stays an open handoff.** Rebuilds retain page positions, hand-drawn annotations, and embedded files while refreshing typed relationships.
- **Large maps become small explanations.** Select one page and one or two relationship layers, then export the same evidence to Mermaid or Excalidraw.
- **Agents use the same repository contract.** The included Skill guides file-first, human-reviewed changes without requiring MCP.
- **Agent support is testable.** `lwc agents . --strict` verifies the actual Codex, Claude Code, Qoder, TRAE, and WorkBuddy entry files and emits a deterministic compatibility matrix for CI.
- **Agent setup is conflict-safe.** `lwc init <workspace>` previews every entry point; `--write` creates only missing files and refuses the entire operation when an existing file is stale or unsafe.
- **Proposals enforce two-step governance.** Changes shows status, file actions, full hashes, exact diff lines, and safe CLI next steps; the static public demo stays strictly read-only, while the loopback local Workbench enforces explicit `Approve Proposal` before `Apply to Vault`.
- **Relationship impact is visible before review.** The Change blueprint marks affected pages, added or removed links, and target-hash conflicts before anything is applied.
- **Generated views are reproducible.** Stable node and edge IDs make graph fixtures and Git diffs meaningful.

## Quick start

Requires Node.js 22 or 24. Install the public package; do not install the unrelated Salesforce package named `lwc`.

```bash
npm install --global llm-wiki-canvas
lwc serve /path/to/vault
```

Then open <http://127.0.0.1:4173>. The server binds to loopback by default, reads ordinary Markdown, and does not upload your Vault.

To try the checked-in synthetic example from source:

The checked-in **Agent Knowledge Atlas** is a small, synthetic, inspectable wiki about LLM Wiki, visual knowledge, source provenance, and human review. It is a product fixture, not evidence from a real user Vault.

```bash
git clone https://github.com/chicogong/llm-wiki-canvas.git
cd llm-wiki-canvas
pnpm install
pnpm report:demo
pnpm demo:build
pnpm dev
```

Open <http://127.0.0.1:4173>.

The static Viewer reads only checked-in, hash-verified synthetic graph, draft, and proposal fixtures, so visitors can explore the review flow without local data. Its CLI snippets are templates rather than runnable fixture paths. Real Drafts and Changes require the loopback-only `lwc serve` command; neither mode uploads a Vault.

The demo build has a verifiable result:

```text
Built 8 files · 16 links · 0 broken
Graph → public/graph.json
Canvas → examples/atlas-wiki/Atlas.canvas
```

Explore the inputs and outputs:

```text
examples/atlas-wiki/
├── index.md                 # Entry point
├── concepts/                # Structured wiki pages
├── sources/                 # Inspectable source notes
├── Agent Workflow.md        # Agent operating model
├── log.md                   # Maintenance record
├── Atlas.canvas             # Editable generated Canvas
└── Atlas.excalidraw         # Editable generated Excalidraw scene

public/graph.json            # Deterministic Viewer input
```

See [Examples](examples/README.md) for a guided walkthrough and commands you can copy.

See the bilingual [product roadmap](ROADMAP.md) for current boundaries and the next validated product steps.

## How it compares

LLM Wiki Canvas occupies a deliberately small layer: governed read context and reviewable write-back for an existing Markdown wiki. It does not compete on broad ingestion, semantic search, chat, or autonomous Wiki generation.

| Tool | Primary job | Choose it when | Relationship to LLM Wiki Canvas |
| --- | --- | --- | --- |
| **LLM Wiki Canvas** | Hash-bound Agent context, drafts, proposals, and human-controlled write-back | Markdown already exists and Agent changes need traceable review | This project |
| **Obsidian** | Human Markdown authoring and personal knowledge management | You want the best day-to-day editing experience | Use together: edit the Vault in Obsidian and generate its Canvas with `lwc` |
| **QMD** | Local BM25, vector, and reranked document retrieval | Agents need high-quality local search | Use together: QMD retrieves; `lwc` visualizes and checks structure |
| **LLM Wiki** | LLM-driven ingest into a maintained desktop wiki | You want documents automatically synthesized into wiki pages | Use instead for generation/chat, or run `lwc` over its Markdown when JSON Canvas matters |
| **WeKnora** | Full RAG, Agent, Wiki, ingestion, and team knowledge platform | You need broad formats, retrieval infrastructure, integrations, or RBAC | Use instead when a platform is required; it is not the same lightweight layer |
| **DeepSeek Harness** | Plugin-first Agent runtime | You want Skill discovery or a governed knowledge-inbox workflow | Use native Skill discovery by default; the optional experimental knowledge-manager plugin limits writes to Intake drafts and Proposals |

Read [the complete comparison and decision guide](docs/comparison.md). The feature snapshot was verified against official project documentation on 2026-08-14.

## Benefit comparison

This project does not claim an invented percentage or time saving. The comparison below describes concrete operations you can verify with the example.

| Task | Files alone | With LLM Wiki Canvas |
| --- | --- | --- |
| Understand a new wiki | Open pages and follow links one by one | See the whole relationship graph, then inspect a node and its neighbors |
| Find structural problems | Manually inspect links and filenames | Run `lwc lint`; each diagnostic includes a code and source path |
| Draw an Obsidian Canvas | Create and reconnect nodes manually | Generate it from the wiki while preserving later manual positions |
| Let an Agent contribute | Give broad access and review scattered edits | Stage drafts, review a hash-bound proposal, then explicitly apply it |
| Review generated changes | Compare unstable or opaque output | Diff deterministic JSON with stable node and edge IDs |
| Leave the tool | Export or migrate from a database | Keep the original Markdown and delete generated views at any time |

For the included example, one deterministic build turns **8 source pages and 16 resolved links** into both a searchable graph and an editable Canvas, with **0 broken links**. Those figures come from the compiler, not a benchmark estimate.

Run `pnpm report:demo` to reproduce the full structural snapshot, including connected pages, source metadata, diagnostics, page types, and the most-connected pages. See [Benefits and workflows](docs/value-and-workflows.md) for personal Vault, Agent, and CI usage patterns.

## Use it on your own vault

The npm package name is `llm-wiki-canvas`. The short `lwc` name is a command only; the unrelated unscoped npm package `lwc` belongs to Salesforce.

During development:

```bash
pnpm build
pnpm lwc serve /path/to/vault
pnpm lwc report /path/to/vault
pnpm lwc build /path/to/vault \
  --graph public/graph.json \
  --canvas /path/to/vault/Wiki.canvas \
  --excalidraw /path/to/vault/Wiki.excalidraw
```

After `pnpm build`, the package exposes both `llm-wiki-canvas` and `lwc`:

```bash
lwc serve /path/to/vault
lwc scan /path/to/vault -o .lwc/graph.json
lwc lint /path/to/vault
lwc report /path/to/vault
lwc context /path/to/vault --focus "Human Review" --depth 1 --max-pages 8 --max-words 2000
lwc okf check /path/to/okf-bundle --strict
lwc agents /path/to/workspace --strict
lwc init /path/to/workspace             # dry-run
lwc init /path/to/workspace --write     # create missing files only
lwc intake create /path/to/vault --source /path/to/meeting.txt --target concepts/Meeting.md --generator Codex
lwc canvas /path/to/vault -o /path/to/vault/Wiki.canvas
lwc excalidraw /path/to/vault -o /path/to/vault/Wiki.excalidraw
lwc diagram /path/to/vault --focus "Human Review" --depth 1 --format mermaid -o Human-Review.mmd
lwc build /path/to/vault \
  --graph .lwc/graph.json \
  --canvas /path/to/vault/Wiki.canvas \
  --excalidraw /path/to/vault/Wiki.excalidraw
```

`lwc serve` opens the complete Map, Health, Drafts, and Changes Workbench at <http://127.0.0.1:4173>. It refreshes after Markdown, intake, or proposal changes, binds to loopback by default, keeps the last valid graph if a rebuild fails, and does not write generated state into the Vault. Use `--port <number>` to change the port or `--no-watch` for a fixed snapshot.

For reproducible checked-in fixtures, pass `--generated-at <ISO timestamp>` to `lwc build`. It fixes graph generation and node modification timestamps for that output.

For Obsidian, QMD, Agent Skill, and CI workflows, see the [usage guide](docs/usage.md).

For source intake, edit only the draft path printed by `lwc intake create`, inspect the live evidence in **Drafts** or with `lwc intake show <manifest>`, then run `lwc intake propose <manifest> /path/to/vault`. The CLI rechecks the original source, copied snapshot, declared target, and draft state before creating a proposal. It does not call a model or change formal Markdown. See [Governed source intake](docs/intake.md).

## Use it with AI coding agents

The repository now includes one shared Agent contract plus native entry points where each tool expects them:

| Agent | Ready-to-use repository files |
| --- | --- |
| Codex | `AGENTS.md` + `.agents/skills/llm-wiki-canvas/` |
| DeepSeek Harness | Automatic discovery of `.agents/skills/llm-wiki-canvas/` |
| TRAE | `AGENTS.md` + the same `.agents/skills/` Skill |
| Qoder | `AGENTS.md` + `.qoder/skills/llm-wiki-canvas/` adapter |
| Claude Code | `CLAUDE.md` + `.claude/skills/llm-wiki-canvas/` adapter |
| Tencent WorkBuddy | Select the repository as workspace and `@`-reference `AGENTS.md` and the shared Skill |

See [Using AI agents](docs/ai-agents.md) for exact setup, compatibility limits, permissions, and copy-ready tasks. Local file access plus `lwc` is sufficient; use the [experimental knowledge-manager plugin](docs/deepseek-harness.md) when Harness should have a deliberately narrower mutation surface.

Run `lwc init .` first to preview missing cross-Agent entry points. Nothing is written without `--write`; existing valid files remain workspace-owned, and one conflict blocks all writes. Then use `lwc agents . --strict` to verify the result. `ready` means the repository contract is internally consistent, `manual` means explicit context attachment is required, and `incomplete` fails strict mode. See the generated [compatibility matrix](docs/agent-compatibility.md). These checks do not pretend to execute proprietary host binaries.

## Review Agent knowledge changes

Formal Markdown changes can now stay outside the Vault until a person accepts their exact content:

```bash
lwc proposal create /path/to/vault --from /path/to/draft --summary "Add reviewed notes"
lwc proposal show /path/to/proposal.json
lwc proposal review /path/to/proposal.json --approve <proposal-id> --reviewer "Alice"
lwc proposal apply /path/to/proposal.json /path/to/vault --confirm <proposal-id>
```

Apply verifies the reviewed payload, review record, target paths, and original SHA-256 hashes before writing. A concurrent source edit or any post-review proposal change blocks the apply. See [Reviewed knowledge changes](docs/proposals.md) for rejection, security boundaries, and the runnable example.

## Supported knowledge conventions

- Markdown files and headings
- YAML frontmatter: `title`, `type`/`kind`, `tags`, `summary`, and `source`
- OKF v0.2 trust metadata: `sources`, `generated`, `verified`, `status`, `stale_after`, and descriptive Attested Computation contracts
- WikiLinks: `[[Page]]`, aliases, headings, paths, and embeds
- Markdown links to `.md` files
- Page kinds: `index`, `concept`, `source`, and `note`
- Obsidian-compatible JSON Canvas
- Repository instructions such as `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, and `.qoder/` are excluded from the knowledge graph

## Architecture

```mermaid
flowchart LR
  M["Markdown + sources"] --> C["Deterministic compiler"]
  C --> G["graph.json"]
  C --> J["Obsidian JSON Canvas"]
  C --> E["Excalidraw scene"]
  C --> K["Bounded Agent context"]
  G --> V["Local relationship Viewer"]
  S["Codex / Claude / Qoder / TRAE / WorkBuddy"] --> P["Proposal review gate"]
  K --> S
  P --> M
  S --> C
```

Markdown is durable knowledge. The graph, Canvas, and Viewer data are disposable projections that can be rebuilt.

## Current capabilities

- Parse Markdown, YAML frontmatter, WikiLinks, embeds, and `.md` links.
- Check OKF v0.2 bundles and surface factual origin, review, freshness, lifecycle, source, and computation-contract signals without executing them.
- Generate stable node and edge IDs.
- Report broken and ambiguous links, missing titles, and orphan pages.
- Produce Markdown or JSON health reports from observed structure without inventing a score.
- Export a deterministic, source-hashed Agent context bundle with explicit relationship, page, and word limits.
- Create one source-bound Markdown/text intake with a copied snapshot, SHA-256 provenance, generator record, isolated target, and drift/tamper checks.
- Stage, diff, review, reject, and hash-check Markdown proposals before applying Agent changes.
- Generate an Obsidian-compatible `.canvas` file.
- Generate an editable `.excalidraw` scene with stable IDs and typed relationship styles.
- Export a focused one- or two-layer neighborhood to Mermaid or Excalidraw with direction and page-kind filters.
- Preserve manual Canvas positions on regeneration.
- Browse, search, filter, and inspect relationships in the local Viewer.
- Guide repository-scoped Agents through the included `llm-wiki-canvas` Skill.

## Verification

Run the complete release-style verification:

```bash
pnpm verify
```

It performs secret scanning, dependency auditing, unit tests, a reproducible demo build, TypeScript and production builds, Skill validation, a deterministic host fixture, a packed npm install smoke test, and production Viewer tests on desktop and mobile. CI also repeats package smoke on Linux/macOS with the supported Node.js 22/24 LTS matrix.

## Direction

Governed source intake, OKF trust inspection, Agent scaffolding, static compatibility, opt-in host execution, and bounded local context now form one tested loop. Real host evidence remains separate from deterministic CI and never turns a blocked login or missing binary into a pass. See [Open Knowledge Format v0.2](docs/okf.md), [Bounded Agent context](docs/context.md), [Host runtime fixtures](docs/host-runtime.md), [Schema compatibility](docs/schema-compatibility.md), and [Releasing](RELEASING.md).

See [Contributing](CONTRIBUTING.md), [Security](SECURITY.md), and the [Changelog](CHANGELOG.md).

Apache-2.0
