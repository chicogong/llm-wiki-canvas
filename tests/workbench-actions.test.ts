import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createKnowledgeIntake,
  createKnowledgeProposal,
  decideLocalProposal,
  promoteLocalDraft,
  readVaultMarkdownPage,
} from "../src/core/index.js";

const dirs: string[] = [];

async function makeTempVault(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "lwc-workbench-"));
  dirs.push(dir);
  await mkdir(path.join(dir, "concepts"), { recursive: true });
  await mkdir(path.join(dir, ".lwc", "proposals"), { recursive: true });
  await writeFile(path.join(dir, "index.md"), "# Index\n\nSee [[concepts/Alpha]].\n", "utf8");
  await writeFile(path.join(dir, "concepts", "Alpha.md"), "# Alpha\n\nOriginal alpha note.\n", "utf8");
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("workbench-actions", () => {
  it("reads a regular markdown page and blocks path traversal or symlinks", async () => {
    const vault = await makeTempVault();
    const page = await readVaultMarkdownPage(vault, "concepts/Alpha.md");
    expect(page.path).toBe("concepts/Alpha.md");
    expect(page.content).toContain("Original alpha note.");
    expect(page.sizeBytes).toBeGreaterThan(0);

    await expect(readVaultMarkdownPage(vault, "../escape.md")).rejects.toThrow();
    await expect(readVaultMarkdownPage(vault, ".lwc/proposals/p.json")).rejects.toThrow();

    const outside = await mkdtemp(path.join(os.tmpdir(), "lwc-outside-"));
    dirs.push(outside);
    await writeFile(path.join(outside, "secret.md"), "# Secret\n", "utf8");
    await symlink(path.join(outside, "secret.md"), path.join(vault, "concepts", "Link.md"));
    await expect(readVaultMarkdownPage(vault, "concepts/Link.md")).rejects.toThrow(/symbolic link/i);
  });

  it("approves, applies, and rejects proposals locally while enforcing SHA-256 stale-base guard", async () => {
    const vault = await makeTempVault();
    const draftDir = path.join(vault, "draft-staging");
    await mkdir(path.join(draftDir, "concepts"), { recursive: true });
    await writeFile(path.join(draftDir, "concepts", "Alpha.md"), "# Alpha\n\nUpdated via workbench.\n", "utf8");

    const proposal = await createKnowledgeProposal(vault, draftDir, "Update Alpha note");
    const proposalRel = `.lwc/proposals/${proposal.id}.json`;
    await writeFile(path.join(vault, proposalRel), `${JSON.stringify(proposal, null, 2)}\n`, "utf8");

    // 1) Approve only
    const approved = await decideLocalProposal(vault, proposalRel, {
      action: "approve",
      confirmation: proposal.id,
      reviewer: "alice",
    });
    expect(approved.proposal.status).toBe("reviewed");
    expect(approved.proposal.review?.reviewer).toBe("alice");
    expect(approved.appliedPaths).toEqual([]);
    expect(await readFile(path.join(vault, "concepts", "Alpha.md"), "utf8")).toContain("Original alpha note.");

    // 2) Apply reviewed proposal
    const applied = await decideLocalProposal(vault, proposalRel, {
      action: "apply",
      confirmation: proposal.id,
    });
    expect(applied.proposal.status).toBe("applied");
    expect(applied.appliedPaths).toEqual(["concepts/Alpha.md"]);
    expect(await readFile(path.join(vault, "concepts", "Alpha.md"), "utf8")).toContain("Updated via workbench.");

    // 3) Stale-base conflict blocks approve-and-apply
    await writeFile(path.join(draftDir, "concepts", "Alpha.md"), "# Alpha\n\nStale proposal body.\n", "utf8");
    const staleProposal = await createKnowledgeProposal(vault, draftDir, "Stale update");
    const staleRel = `.lwc/proposals/${staleProposal.id}.json`;
    await writeFile(path.join(vault, staleRel), `${JSON.stringify(staleProposal, null, 2)}\n`, "utf8");
    // Modify vault file behind the proposal's back
    await writeFile(path.join(vault, "concepts", "Alpha.md"), "# Alpha\n\nConcurrent manual edit.\n", "utf8");

    await expect(
      decideLocalProposal(vault, staleRel, {
        action: "approve-and-apply",
        confirmation: staleProposal.id,
        reviewer: "alice",
      }),
    ).rejects.toThrow(/changed|hash|conflict/i);

    // 4) Reject proposal leaves vault untouched
    const rejected = await decideLocalProposal(vault, staleRel, {
      action: "reject",
      confirmation: staleProposal.id,
      reason: "Superseded by manual edit",
    });
    expect(rejected.proposal.status).toBe("rejected");
    expect(rejected.proposal.rejection?.reason).toBe("Superseded by manual edit");

    // 5) Non-canonical proposal filename is rejected
    await expect(
      decideLocalProposal(vault, ".lwc/proposals/arbitrary.json", {
        action: "approve",
        confirmation: staleProposal.id,
        reviewer: "alice",
      }),
    ).rejects.toThrow(/must match/i);
  });

  it("promotes a ready draft intake into .lwc/proposals/ and then supports approve-and-apply", async () => {
    const vault = await makeTempVault();
    const sourceFile = path.join(vault, "raw-source.md");
    await writeFile(sourceFile, "# Raw Source\n\nSome source material.\n", "utf8");

    const created = await createKnowledgeIntake(vault, sourceFile, "concepts/Beta.md", "codex-acp");
    await writeFile(created.draftPath, "# Beta\n\nSynthesized from [[concepts/Alpha]].\n", "utf8");

    const intakeRel = `.lwc/drafts/${created.intake.id}/intake.json`;
    const promoted = await promoteLocalDraft(vault, intakeRel, "Add Beta concept");
    expect(promoted.proposal.status).toBe("proposed");
    expect(promoted.proposalFile).toBe(`.lwc/proposals/${promoted.proposal.id}.json`);

    const applied = await decideLocalProposal(vault, promoted.proposalFile, {
      action: "approve-and-apply",
      confirmation: promoted.proposal.id,
      reviewer: "chico",
    });
    expect(applied.proposal.status).toBe("applied");
    expect(await readFile(path.join(vault, "concepts", "Beta.md"), "utf8")).toContain("Synthesized from [[concepts/Alpha]].");
  });
});
