import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  applyKnowledgeProposal,
  knowledgeTargetPath,
  parseKnowledgeProposal,
  rejectKnowledgeProposal,
  reviewKnowledgeProposal,
  type KnowledgeProposal,
} from "./proposal.js";
import { proposeKnowledgeIntake, type KnowledgeIntake } from "./intake.js";

const unix = (value: string) => value.split(path.sep).join("/");

export interface VaultMarkdownPage {
  path: string;
  content: string;
  sizeBytes: number;
  updatedAt: string;
}

export type LocalProposalAction = "approve" | "apply" | "approve-and-apply" | "reject";

export interface LocalProposalDecisionInput {
  action: LocalProposalAction;
  confirmation: string;
  reviewer?: string;
  note?: string;
  reason?: string;
}

export interface LocalProposalDecisionResult {
  proposal: KnowledgeProposal;
  file: string;
  appliedPaths: string[];
}

export interface LocalDraftPromoteResult {
  intake: KnowledgeIntake;
  proposal: KnowledgeProposal;
  proposalFile: string;
}

async function assertNoSymlinkPath(root: string, relative: string, label: string): Promise<string> {
  const clean = unix(relative).replace(/^\.\//, "");
  if (!clean || path.posix.isAbsolute(clean) || clean.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error(`Unsafe ${label} path: ${relative}`);
  }
  const absoluteRoot = path.resolve(root);
  let current = absoluteRoot;
  for (const part of clean.split("/")) {
    current = path.join(current, part);
    const info = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!info) break;
    if (info.isSymbolicLink()) throw new Error(`${label} must not cross a symbolic link: ${relative}`);
  }
  const resolved = path.resolve(absoluteRoot, ...clean.split("/"));
  if (!resolved.startsWith(`${absoluteRoot}${path.sep}`)) {
    throw new Error(`${label} escapes vault root: ${relative}`);
  }
  return resolved;
}

export async function readVaultMarkdownPage(root: string, relativePath: string): Promise<VaultMarkdownPage> {
  const absoluteRoot = path.resolve(root);
  const target = knowledgeTargetPath(absoluteRoot, relativePath);
  const cleanRelative = unix(path.relative(absoluteRoot, target));
  await assertNoSymlinkPath(absoluteRoot, cleanRelative, "Markdown page");
  const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") throw new Error(`Page not found: ${cleanRelative}`);
    throw error;
  });
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new Error(`Page is not a regular file: ${cleanRelative}`);
  }
  if (info.size > 1_048_576) {
    throw new Error(`Page exceeds 1MB preview limit: ${cleanRelative}`);
  }
  const content = await readFile(target, "utf8");
  return {
    path: cleanRelative,
    content,
    sizeBytes: info.size,
    updatedAt: info.mtime.toISOString(),
  };
}

export async function decideLocalProposal(
  root: string,
  proposalFile: string,
  input: LocalProposalDecisionInput,
): Promise<LocalProposalDecisionResult> {
  const absoluteRoot = path.resolve(root);
  const cleanFile = unix(proposalFile).replace(/^\.\//, "");
  if (!/^\.lwc\/proposals\/proposal-[a-f0-9]{12}\.json$/.test(cleanFile)) {
    throw new Error(`Proposal file must match .lwc/proposals/proposal-<id>.json: ${proposalFile}`);
  }
  const absoluteFile = await assertNoSymlinkPath(absoluteRoot, cleanFile, "Proposal file");
  const raw = JSON.parse(await readFile(absoluteFile, "utf8")) as unknown;
  const parsed = parseKnowledgeProposal(raw);
  if (parsed.rootName !== path.basename(absoluteRoot)) {
    throw new Error(`Proposal root mismatch: expected ${parsed.rootName}`);
  }

  let updated: KnowledgeProposal;
  let appliedPaths: string[] = [];

  if (input.action === "approve") {
    updated = reviewKnowledgeProposal(parsed, input.confirmation, input.reviewer ?? "", input.note);
  } else if (input.action === "apply") {
    updated = await applyKnowledgeProposal(absoluteRoot, parsed, input.confirmation);
    appliedPaths = updated.changes.map((c) => c.path);
  } else if (input.action === "approve-and-apply") {
    const reviewed = parsed.status === "reviewed"
      ? parsed
      : reviewKnowledgeProposal(parsed, input.confirmation, input.reviewer ?? "", input.note);
    updated = await applyKnowledgeProposal(absoluteRoot, reviewed, input.confirmation);
    appliedPaths = updated.changes.map((c) => c.path);
  } else if (input.action === "reject") {
    updated = rejectKnowledgeProposal(parsed, input.confirmation, input.reason ?? "");
  } else {
    throw new Error(`Unsupported proposal action: ${String(input.action)}`);
  }

  await writeFile(absoluteFile, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  return { proposal: updated, file: cleanFile, appliedPaths };
}

export async function promoteLocalDraft(
  root: string,
  intakeFile: string,
  summary: string,
): Promise<LocalDraftPromoteResult> {
  const absoluteRoot = path.resolve(root);
  const cleanFile = unix(intakeFile).replace(/^\.\//, "");
  if (!/^\.lwc\/drafts\/intake-[a-f0-9]{12}\/intake\.json$/.test(cleanFile)) {
    throw new Error(`Intake file must be .lwc/drafts/<intake-id>/intake.json: ${intakeFile}`);
  }
  const absoluteManifest = await assertNoSymlinkPath(absoluteRoot, cleanFile, "Intake manifest");
  const { intake, proposal } = await proposeKnowledgeIntake(absoluteRoot, absoluteManifest, summary);
  const proposalFile = unix(path.join(".lwc", "proposals", `${proposal.id}.json`));
  const absoluteProposal = await assertNoSymlinkPath(absoluteRoot, proposalFile, "Proposal output");
  await mkdir(path.dirname(absoluteProposal), { recursive: true });
  await writeFile(absoluteProposal, `${JSON.stringify(proposal, null, 2)}\n`, "utf8");
  await writeFile(absoluteManifest, `${JSON.stringify(intake, null, 2)}\n`, "utf8");
  return { intake, proposal, proposalFile };
}
