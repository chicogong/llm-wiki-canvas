import { useEffect, useState } from "react";
import type { DraftInbox, DraftInboxItem, EvidenceState } from "../../core/index.js";
import type { ReviewCopy } from "../i18n";

function DraftRelay({ draft, copy }: { draft: DraftInboxItem; copy: ReviewCopy }) {
  const sourceComplete = draft.source.state === "verified" && draft.source.snapshotState === "verified";
  const draftComplete = draft.draft.state === "edited" && draft.draft.scope === "declared-only";
  const proposalComplete = draft.proposal?.state === "verified";
  return (
    <ol className="evidence-relay" aria-label={copy.sourceChain}>
      <li className={sourceComplete ? "complete" : "blocked"}><i aria-hidden="true">{sourceComplete ? "✓" : "!"}</i><span><b>01</b><strong>{copy.source}</strong><small>{sourceComplete ? copy.sourceVerified : copy.evidenceAttention}</small></span></li>
      <li className={draftComplete ? "complete current" : draft.state === "blocked" ? "blocked current" : "current"}><i aria-hidden="true">{draftComplete ? "✓" : draft.state === "blocked" ? "!" : "2"}</i><span><b>02</b><strong>{copy.draft}</strong><small>{draft.draft.state === "edited" ? draft.draft.scope === "declared-only" ? copy.isolatedEdit : copy.scopeExpanded : draft.draft.state === "placeholder" ? copy.placeholder : copy.draftMissing}</small></span></li>
      <li className={proposalComplete ? "complete" : "pending"}><i aria-hidden="true">{proposalComplete ? "✓" : "3"}</i><span><b>03</b><strong>{copy.proposal}</strong><small>{proposalComplete ? copy.provenanceVerified : copy.notInQueue}</small></span></li>
    </ol>
  );
}

function EvidenceBadge({ state, label, copy }: { state: EvidenceState; label: string; copy: ReviewCopy }) {
  return <span className={`evidence-badge ${state}`}><i aria-hidden="true" />{label} {copy.evidenceStatus[state]}</span>;
}

function DraftDossier({
  draft,
  copy,
  demo,
  locale,
  onPromoted,
}: {
  draft: DraftInboxItem;
  copy: ReviewCopy;
  demo: boolean;
  locale: "en" | "zh-CN";
  onPromoted?: () => void;
}) {
  const zh = locale === "zh-CN";
  const [summary, setSummary] = useState(() => (zh ? `从 ${draft.source.name} 提炼知识到 ${draft.draft.path}` : `Update ${draft.draft.path} from ${draft.source.name}`));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setSummary(zh ? `从 ${draft.source.name} 提炼知识到 ${draft.draft.path}` : `Update ${draft.draft.path} from ${draft.source.name}`);
    setFeedback(null);
  }, [draft.id, draft.source.name, draft.draft.path, zh]);

  const nextCommand = demo
    ? 'lwc intake propose <intake.json> <vault> --summary "Explain why this knowledge belongs in the Vault"'
    : `lwc intake propose '${draft.file.replaceAll("'", "'\\''")}' . --summary "Explain why this knowledge belongs in the Vault"`;

  async function handlePromote() {
    if (busy || !summary.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/__lwc/drafts/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: draft.file, summary: summary.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; proposal?: { id: string } };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setFeedback({
        kind: "ok",
        text: zh ? `已生成提案 ${data.proposal?.id ?? ""}，可前往变更收件箱审批。` : `Created proposal ${data.proposal?.id ?? ""}. Ready to review in Changes.`,
      });
      onPromoted?.();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="draft-dossier" data-testid="draft-dossier">
      <header className="dossier-header draft-header">
        <div><p className="section-kicker">{copy.declaredKnowledgeTarget}</p><h2>{draft.draft.path}</h2><p>{draft.source.name} <span>→</span> {draft.target.operation === "create" ? copy.newPage : draft.target.operation === "update" ? copy.existingPage : copy.unsafeTarget}</p></div>
        <span className={`draft-state ${draft.state}`}>{copy.draftStatus[draft.state]}</span>
      </header>

      <DraftRelay draft={draft} copy={copy} />

      {!demo && draft.state === "ready" && (
        <section className="local-decision-bar" data-testid="draft-promote-bar">
          <div className="decision-bar-head">
            <div>
              <p className="section-kicker">{zh ? "本地快捷流转" : "Local Quick Promote"}</p>
              <h3>{zh ? "一键提交到变更收件箱" : "Promote this draft into a Proposal"}</h3>
            </div>
          </div>
          <div className="reject-reason-box">
            <input type="text" value={summary} onChange={(e) => setSummary(e.target.value)} disabled={busy} />
            <button type="button" className="btn-primary-decision" disabled={busy || !summary.trim()} onClick={() => void handlePromote()}>
              {busy ? (zh ? "生成中…" : "Promoting…") : zh ? "生成 Proposal →" : "Promote to Proposal →"}
            </button>
          </div>
          {feedback && <div className={`decision-feedback ${feedback.kind}`} role="status">{feedback.text}</div>}
        </section>
      )}

      {draft.blockers.length > 0 && <section className="draft-blockers" role="alert"><div><strong>{copy.evidenceGate}</strong><span>{draft.blockers.length} {draft.blockers.length === 1 ? copy.issue : copy.issues}</span></div><ul>{draft.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></section>}

      <section className="evidence-ledger">
        <header><div><p className="section-kicker">{copy.evidenceLedger}</p><h3>{copy.receivedProduced}</h3></div><span>{demo ? copy.readOnlyDemo : copy.readOnlyLocal}</span></header>
        <div className="ledger-grid">
          <dl>
            <div><dt>{copy.originalSource}</dt><dd><code>{draft.source.path}</code><EvidenceBadge state={draft.source.state} label={copy.original} copy={copy} /></dd></div>
            <div><dt>{copy.capturedCopy}</dt><dd><code>{draft.source.snapshot}</code><EvidenceBadge state={draft.source.snapshotState} label={copy.snapshot} copy={copy} /></dd></div>
            <div><dt>{copy.sourceHash}</dt><dd><code>{draft.source.sha256}</code></dd></div>
          </dl>
          <dl>
            <div><dt>{copy.generator}</dt><dd>{draft.generator ?? copy.notRecorded}</dd></div>
            <div><dt>{copy.created}</dt><dd><code>{draft.createdAt}</code></dd></div>
            <div><dt>{copy.draftScope}</dt><dd><span className={`scope-state ${draft.draft.scope}`}>{draft.draft.scope === "declared-only" ? copy.oneTarget : copy.expandedTarget}</span></dd></div>
          </dl>
        </div>
      </section>

      <section className="evidence-compare">
        <article><header><span>{copy.sourceSnapshot}</span><EvidenceBadge state={draft.source.snapshotState} label={copy.copy} copy={copy} /></header><pre>{draft.source.snapshotContent ?? copy.snapshotUnavailable}</pre><footer><code>{draft.source.sha256}</code></footer></article>
        <article className="generated"><header><span>{copy.isolatedDraft}</span><span className={`draft-edit-state ${draft.draft.state}`}>{copy.draftEditStates[draft.draft.state]}</span></header><pre>{draft.draft.content ?? copy.draftUnavailable}</pre><footer><code>{draft.draft.currentHash ?? copy.noDraftHash}</code></footer></article>
      </section>

      <section className={`draft-next-step ${draft.state}`}>
        <div><p className="section-kicker">{demo ? copy.commandTemplate : copy.safeNextStep}</p><h3>{draft.state === "ready" ? copy.promote : draft.state === "needs-draft" ? copy.writeFirst : draft.state === "proposed" ? copy.continueChanges : copy.repairEvidence}</h3><p>{demo ? copy.demoCommandHelp : draft.state === "ready" ? copy.promoteHelp : draft.state === "needs-draft" ? copy.editHelp(draft.draft.path) : draft.state === "proposed" ? copy.proposedHelp(draft.proposal?.id ?? copy.unavailable) : copy.blockedHelp}</p></div>
        {draft.state === "ready" && <code>{nextCommand}</code>}
        {draft.state === "needs-draft" && <code>{draft.file.replace(/intake\.json$/, draft.draft.path)}</code>}
        {draft.state === "proposed" && draft.proposal && <code>{draft.proposal.file}</code>}
      </section>
    </article>
  );
}

export function DraftsView({
  inbox,
  error,
  copy,
  demo,
  locale,
  onPromoted,
}: {
  inbox?: DraftInbox;
  error?: string;
  copy: ReviewCopy;
  demo: boolean;
  locale: "en" | "zh-CN";
  onPromoted?: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "actionable" | "proposed">("all");
  const [selectedId, setSelectedId] = useState<string>();
  const drafts = inbox?.drafts ?? [];
  const filtered = drafts.filter((draft) => filter === "all" || (filter === "actionable" ? draft.state !== "proposed" : draft.state === "proposed"));

  useEffect(() => {
    if (!filtered.some((draft) => draft.id === selectedId)) setSelectedId(filtered[0]?.id);
  }, [filter, inbox, selectedId]);
  const selected = drafts.find((draft) => draft.id === selectedId);

  if (error) return <div className="changes-unavailable" data-testid="drafts-view"><div className="empty-symbol issue">!</div><p className="section-kicker">{copy.draftsUnavailable}</p><h2>{copy.intakeReadFailed}</h2><p>{error}</p></div>;
  if (!inbox) return <div className="changes-unavailable" data-testid="drafts-view"><div className="loading-mark violet" /><p className="section-kicker">{copy.readingIntake}</p><h2>{copy.verifyingChain}</h2></div>;

  return (
    <div className="drafts-view" data-testid="drafts-view">
      <aside className="inbox-panel draft-inbox">
        <header><div><p className="section-kicker">{copy.sourceIntake}</p><h2>{copy.drafts}</h2></div><strong>{drafts.length}</strong></header>
        <div className="inbox-filters" role="group" aria-label={copy.filterDrafts}>
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>{copy.all}</button>
          <button className={filter === "actionable" ? "active" : ""} onClick={() => setFilter("actionable")}>{copy.active}</button>
          <button className={filter === "proposed" ? "active" : ""} onClick={() => setFilter("proposed")}>{copy.proposedFilter}</button>
        </div>
        <div className="proposal-list draft-list">
          {filtered.map((draft) => (
            <button key={draft.id} className={draft.id === selectedId ? "active" : ""} onClick={() => setSelectedId(draft.id)}>
              <span className={`draft-state ${draft.state}`}>{copy.draftStatus[draft.state]}</span>
              <strong>{draft.draft.path}</strong>
              <small>{draft.source.name} · {draft.generator ?? copy.unknownGenerator}</small>
              <code>{draft.id}</code>
            </button>
          ))}
          {!filtered.length && <div className="inbox-empty"><strong>{drafts.length ? copy.noIntakesState : copy.noIntakes}</strong><p>{drafts.length ? copy.chooseFilter : copy.captureSource}</p>{!drafts.length && <code>lwc intake create &lt;source&gt; &lt;vault&gt; --target &lt;page.md&gt;</code>}</div>}
        </div>
        {inbox.issues.length > 0 && <section className="inbox-issues"><h3>{copy.unreadableIntakes} <span>{inbox.issues.length}</span></h3>{inbox.issues.map((issue) => <div key={issue.file}><strong>{issue.file}</strong><small>{issue.message}</small></div>)}</section>}
      </aside>
      <div className="dossier-panel">
        {selected ? <DraftDossier draft={selected} copy={copy} demo={demo} locale={locale} onPromoted={onPromoted} /> : <div className="dossier-empty"><span className="violet-arrow">←</span><p>{copy.selectIntake}</p></div>}
      </div>
    </div>
  );
}
