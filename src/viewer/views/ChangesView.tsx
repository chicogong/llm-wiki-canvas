import { useEffect, useState } from "react";
import type { LocalProposalAction, ProposalInbox, ProposalInboxItem } from "../../core/index.js";
import type { ReviewCopy } from "../i18n";
import { readableDate, shellQuote } from "../components/Icons";

function proposalCommands(proposal: ProposalInboxItem, copy: ReviewCopy, demo: boolean): Array<{ label: string; command: string }> {
  const file = demo ? "<proposal.json>" : shellQuote(proposal.file);
  const id = demo ? "<proposal-id>" : proposal.id;
  if (proposal.status === "proposed") return [
    { label: copy.reviewCommand, command: `lwc proposal review ${file} --approve ${id} --reviewer "<name>"` },
    { label: copy.rejectCommand, command: `lwc proposal reject ${file} --confirm ${id} --reason "<reason>"` },
  ];
  if (proposal.status === "reviewed") return [
    { label: copy.applyCommand, command: `lwc proposal apply ${file} "<vault>" --confirm ${id}` },
  ];
  return [];
}

function Lifecycle({ proposal, copy }: { proposal: ProposalInboxItem; copy: ReviewCopy }) {
  const applied = proposal.status === "applied";
  const reviewed = proposal.status === "reviewed" || applied;
  const rejected = proposal.status === "rejected";
  return (
    <ol className={`lifecycle ${rejected ? "rejected" : ""}`} aria-label={copy.lifecycle}>
      <li className="complete"><i aria-hidden="true">✓</i><span><strong>{copy.proposed}</strong><small>{readableDate(proposal.createdAt)}</small></span></li>
      {rejected ? (
        <li className="current rejected"><i aria-hidden="true">×</i><span><strong>{copy.rejected}</strong><small>{proposal.rejection ? readableDate(proposal.rejection.rejectedAt) : copy.decisionRecorded}</small></span></li>
      ) : (
        <>
          <li className={reviewed ? "complete" : "current"}><i aria-hidden="true">{reviewed ? "✓" : "2"}</i><span><strong>{copy.reviewed}</strong><small>{proposal.review ? readableDate(proposal.review.reviewedAt) : copy.humanDecision}</small></span></li>
          <li className={applied ? "complete" : reviewed ? "current" : "pending"}><i aria-hidden="true">{applied ? "✓" : "3"}</i><span><strong>{copy.applied}</strong><small>{proposal.application ? readableDate(proposal.application.appliedAt) : copy.unchanged}</small></span></li>
        </>
      )}
    </ol>
  );
}

function TopologyPreview({ proposal, copy }: { proposal: ProposalInboxItem; copy: ReviewCopy }) {
  const { addedLinks, removedLinks, conflicts } = proposal.topology;
  const linkChanges = addedLinks.length + removedLinks.length;
  return (
    <section className={`topology-preview ${conflicts.length ? "has-conflicts" : ""}`} data-testid="topology-preview">
      <div className="topology-heading">
        <div><p className="section-kicker">{copy.relationshipImpact}</p><h3>{copy.blueprint}</h3></div>
        <div className="topology-totals" aria-label={copy.impactTotals}>
          <span><b>{proposal.changes.length}</b> {copy.pages}</span>
          <span><b>{linkChanges}</b> {copy.links}</span>
          <span className={conflicts.length ? "danger" : "safe"}><b>{conflicts.length}</b> {copy.conflicts}</span>
        </div>
      </div>
      {conflicts.length > 0 && <div className="conflict-banner" role="alert"><strong>{copy.targetChanged}</strong><span>{copy.reviewAgain}: {conflicts.join(", ")}</span></div>}
      <div className="topology-board">
        <div className="changed-pages">
          <span className="blueprint-label">{copy.changedPages}</span>
          {proposal.changes.map((change) => (
            <div className={`page-chip ${change.targetState}`} key={change.path}>
              <i aria-hidden="true" />
              <span><strong>{change.path}</strong><small>{copy.operations[change.operation]} · {change.targetState === "unchanged" ? copy.baseVerified : change.targetState === "matches-proposal" ? copy.matchesProposal : copy.hashConflict}</small></span>
            </div>
          ))}
        </div>
        <div className="topology-links">
          <span className="blueprint-label">{copy.relationshipDelta}</span>
          {addedLinks.map((link) => (
            <div className="topology-link added" key={`add-${link.source}-${link.kind}-${link.target}`}>
              <span className="link-sign">+</span><code>{link.source}</code><span className="link-arrow">→</span><strong>{link.target}</strong><small>{copy.linkKinds[link.kind]}</small>
            </div>
          ))}
          {removedLinks.map((link) => (
            <div className="topology-link removed" key={`remove-${link.source}-${link.kind}-${link.target}`}>
              <span className="link-sign">−</span><code>{link.source}</code><span className="link-arrow">→</span><strong>{link.target}</strong><small>{copy.linkKinds[link.kind]}</small>
            </div>
          ))}
          {linkChanges === 0 && <div className="topology-stable"><span>＝</span><div><strong>{copy.noRelationshipChanges}</strong><small>{copy.contentOnly}</small></div></div>}
        </div>
      </div>
      <div className="topology-legend"><span><i className="amber" aria-hidden="true" />{copy.pageChanged}</span><span><i className="green" aria-hidden="true" />{copy.linkAdded}</span><span><i className="red" aria-hidden="true" />{copy.linkRemoved}</span></div>
    </section>
  );
}

function LocalDecisionBar({
  proposal,
  locale,
  onMutated,
}: {
  proposal: ProposalInboxItem;
  locale: "en" | "zh-CN";
  onMutated?: () => void;
}) {
  const zh = locale === "zh-CN";
  const [reviewer, setReviewer] = useState(() => {
    try {
      return localStorage.getItem("lwc-reviewer") || "local-reviewer";
    } catch {
      return "local-reviewer";
    }
  });
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setRejectOpen(false);
    setReason("");
    setFeedback(null);
  }, [proposal.id, proposal.status]);

  if (proposal.status !== "proposed" && proposal.status !== "reviewed") return null;
  const hasConflicts = proposal.topology.conflicts.length > 0;

  async function submitDecision(action: LocalProposalAction) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      try {
        localStorage.setItem("lwc-reviewer", reviewer.trim() || "local-reviewer");
      } catch {
        // ignore storage restrictions
      }
      const res = await fetch("/__lwc/proposals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file: proposal.file,
          action,
          confirmation: proposal.id,
          reviewer: reviewer.trim() || "local-reviewer",
          reason: action === "reject" ? reason.trim() : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; appliedPaths?: string[] };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setFeedback({
        kind: "ok",
        text:
          action === "reject"
            ? zh ? "已拒绝该提案，正式知识库未改动。" : "Proposal rejected. Vault unchanged."
            : action === "approve"
              ? zh ? "已记录人工批准，随时可点击应用到知识库。" : "Approval recorded. Ready to apply."
              : zh ? `已写入 ${data.appliedPaths?.length ?? 0} 个文件并重建图谱。` : `Applied ${data.appliedPaths?.length ?? 0} file(s) and rebuilt graph.`,
      });
      onMutated?.();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="local-decision-bar" data-testid="local-decision-bar">
      <div className="decision-bar-head">
        <div>
          <p className="section-kicker">{zh ? "本地回环快速审批" : "Local Loopback Decision"}</p>
          <h3>{zh ? "确认 Diff 后直接完成决策" : "Decide directly after checking the diff"}</h3>
        </div>
        {proposal.status === "proposed" && (
          <label className="reviewer-field">
            <span>{zh ? "审阅人" : "Reviewer"}</span>
            <input type="text" value={reviewer} onChange={(e) => setReviewer(e.target.value)} disabled={busy} />
          </label>
        )}
      </div>

      <div className="decision-actions">
        {proposal.status === "proposed" && (
          <button
            type="button"
            className="btn-primary-decision"
            disabled={busy || !reviewer.trim()}
            onClick={() => void submitDecision("approve")}
          >
            {busy ? (zh ? "处理中…" : "Working…") : zh ? "批准提案" : "Approve Proposal"}
          </button>
        )}
        {proposal.status === "reviewed" && (
          <button
            type="button"
            className="btn-primary-decision"
            disabled={busy || hasConflicts}
            onClick={() => void submitDecision("apply")}
            title={hasConflicts ? (zh ? "目标文件已发生变更，SHA-256 校验阻断写入" : "Target changed; SHA-256 blocks apply") : undefined}
          >
            {busy ? (zh ? "写入中…" : "Applying…") : zh ? "写入 Vault 并重建图谱" : "Apply to Vault"}
          </button>
        )}
        <button
          type="button"
          className="btn-danger-decision"
          disabled={busy}
          onClick={() => setRejectOpen((v) => !v)}
        >
          {zh ? "拒绝提案" : "Reject"}
        </button>
      </div>

      {rejectOpen && (
        <div className="reject-reason-box">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={zh ? "填写拒绝原因（例如：事实不准确 / 缺少来源）" : "Reason for rejection (e.g. missing citation)"}
            disabled={busy}
          />
          <button
            type="button"
            className="btn-danger-decision"
            disabled={busy || !reason.trim()}
            onClick={() => void submitDecision("reject")}
          >
            {zh ? "确认拒绝" : "Confirm Reject"}
          </button>
        </div>
      )}

      {feedback && (
        <div className={`decision-feedback ${feedback.kind}`} role="status">
          {feedback.text}
        </div>
      )}
    </section>
  );
}

function ProposalDossier({
  proposal,
  copy,
  demo,
  locale,
  onMutated,
}: {
  proposal: ProposalInboxItem;
  copy: ReviewCopy;
  demo: boolean;
  locale: "en" | "zh-CN";
  onMutated?: () => void;
}) {
  const commands = proposalCommands(proposal, copy, demo);
  return (
    <article className="proposal-dossier" data-testid="proposal-dossier">
      <header className="dossier-header">
        <div><p className="section-kicker">{proposal.id}</p><h2>{proposal.summary}</h2></div>
        <span className={`proposal-status ${proposal.status}`}>{copy.proposalStatus[proposal.status]}</span>
      </header>

      <Lifecycle proposal={proposal} copy={copy} />

      {!demo && <LocalDecisionBar proposal={proposal} locale={locale} onMutated={onMutated} />}

      {proposal.intake && (
        <section className="intake-provenance" aria-label={copy.sourceIntakeProvenance}>
          <div><p className="section-kicker">{copy.sourceProvenance}</p><h3>{proposal.intake.sourceName}</h3></div>
          <dl>
            <div><dt>{copy.intake}</dt><dd><code>{proposal.intake.id}</code></dd></div>
            <div><dt>{copy.sourceHash}</dt><dd><code>{proposal.intake.sourceHash}</code></dd></div>
            <div><dt>{copy.declaredTarget}</dt><dd><code>{proposal.intake.target}</code></dd></div>
            {proposal.intake.generator && <div><dt>{copy.generator}</dt><dd>{proposal.intake.generator}</dd></div>}
          </dl>
        </section>
      )}

      <TopologyPreview proposal={proposal} copy={copy} />

      {(proposal.review || proposal.rejection || proposal.application) && (
        <section className="decision-record">
          <h3>{copy.decisionRecord}</h3>
          {proposal.review && <dl><div><dt>{copy.reviewer}</dt><dd>{proposal.review.reviewer}</dd></div><div><dt>{copy.reviewNote}</dt><dd>{proposal.review.note || "—"}</dd></div><div><dt>{copy.reviewHash}</dt><dd><code>{proposal.review.reviewHash}</code></dd></div></dl>}
          {proposal.rejection && <p><strong>{copy.reason}:</strong> {proposal.rejection.reason}</p>}
          {proposal.application && <p>{copy.appliedAt} <code>{proposal.application.appliedAt}</code>.</p>}
        </section>
      )}

      <section className="file-review">
        <div className="review-heading"><div><p className="section-kicker">{copy.exactDiff}</p><h3>{proposal.changes.length} {proposal.changes.length === 1 ? copy.changedFile : copy.changedFiles}</h3></div><span>{copy.readOnlyEvidence}</span></div>
        {proposal.changes.map((change, index) => (
          <details key={change.path} open={index === 0}>
            <summary><span className={`operation ${change.operation}`}>{copy.operations[change.operation]}</span><strong>{change.path}</strong><small>{change.diff.filter((line) => line.kind === "add").length}+ · {change.diff.filter((line) => line.kind === "remove").length}−</small></summary>
            <div className={`hash-pair ${change.targetState === "conflict" ? "conflict" : ""}`}><div><span>{copy.baseHash}</span><code>{change.baseHash ?? copy.missing}</code></div><div><span>{copy.proposedHash}</span><code>{change.contentHash}</code></div>{change.targetState === "conflict" && <div><span>{copy.currentHash}</span><code>{change.currentHash ?? copy.missing}</code></div>}</div>
            <pre className="diff-block" aria-label={`${copy.diffFor} ${change.path}`}>{change.diff.map((line, lineIndex) => <span className={line.kind} key={`${line.kind}-${lineIndex}`}><b>{line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}</b>{line.text || " "}</span>)}</pre>
          </details>
        ))}
      </section>

      {commands.length > 0 && (
        <section className="next-step">
          <div><p className="section-kicker">{demo ? copy.commandTemplate : copy.safeNextStep}</p><h3>{demo ? copy.demoNoDecision : copy.noDecision}</h3><p>{demo ? copy.demoCommandHelp : copy.commandHelp}</p></div>
          <div className="command-list">{commands.map((item) => <div key={item.label}><span>{item.label}</span><code>{item.command}</code></div>)}</div>
        </section>
      )}
    </article>
  );
}

export function ChangesView({
  inbox,
  error,
  copy,
  demo,
  locale,
  onMutated,
}: {
  inbox?: ProposalInbox;
  error?: string;
  copy: ReviewCopy;
  demo: boolean;
  locale: "en" | "zh-CN";
  onMutated?: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [selectedId, setSelectedId] = useState<string>();
  const proposals = inbox?.proposals ?? [];
  const filtered = proposals.filter((proposal) => filter === "all" || (filter === "open" ? ["proposed", "reviewed"].includes(proposal.status) : ["applied", "rejected"].includes(proposal.status)));

  useEffect(() => {
    if (!filtered.some((proposal) => proposal.id === selectedId)) setSelectedId(filtered[0]?.id);
  }, [filter, inbox, selectedId]);
  const selected = proposals.find((proposal) => proposal.id === selectedId);

  if (error) return <div className="changes-unavailable" data-testid="changes-view"><div className="empty-symbol issue">!</div><p className="section-kicker">{copy.inboxUnavailable}</p><h2>{copy.proposalReadFailed}</h2><p>{error}</p></div>;
  if (!inbox) return <div className="changes-unavailable" data-testid="changes-view"><div className="loading-mark" /><p className="section-kicker">{copy.readingProposals}</p><h2>{copy.openingQueue}</h2></div>;

  return (
    <div className="changes-view" data-testid="changes-view">
      <aside className="inbox-panel">
        <header><div><p className="section-kicker">{copy.agentChanges}</p><h2>{copy.inbox}</h2></div><strong>{proposals.length}</strong></header>
        <div className="inbox-filters" role="group" aria-label={copy.filterProposals}>
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>{copy.all}</button>
          <button className={filter === "open" ? "active" : ""} onClick={() => setFilter("open")}>{copy.open}</button>
          <button className={filter === "closed" ? "active" : ""} onClick={() => setFilter("closed")}>{copy.closed}</button>
        </div>
        <div className="proposal-list">
          {filtered.map((proposal) => (
            <button key={proposal.id} className={proposal.id === selectedId ? "active" : ""} onClick={() => setSelectedId(proposal.id)}>
              <span className={`proposal-status ${proposal.status}`}>{copy.proposalStatus[proposal.status]}</span>
              <strong>{proposal.summary}</strong>
              <small>{proposal.changes.length} {proposal.changes.length === 1 ? copy.file : copy.files} · {readableDate(proposal.createdAt)}</small>
              <code>{proposal.id}</code>
            </button>
          ))}
          {!filtered.length && <div className="inbox-empty"><strong>{proposals.length ? copy.noProposalsState : copy.noProposals}</strong><p>{proposals.length ? copy.chooseFilter : copy.proposalsBoundary}</p>{!proposals.length && <code>lwc proposal create &lt;vault&gt; --from &lt;draft&gt;</code>}</div>}
        </div>
        {inbox.issues.length > 0 && <section className="inbox-issues"><h3>{copy.unreadableFiles} <span>{inbox.issues.length}</span></h3>{inbox.issues.map((issue) => <div key={issue.file}><strong>{issue.file}</strong><small>{issue.message}</small></div>)}</section>}
      </aside>
      <div className="dossier-panel">
        {selected ? <ProposalDossier proposal={selected} copy={copy} demo={demo} locale={locale} onMutated={onMutated} /> : <div className="dossier-empty"><span>←</span><p>{copy.selectProposal}</p></div>}
      </div>
    </div>
  );
}
