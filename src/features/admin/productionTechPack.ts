import { APPROVAL_REFERENCE_MIN, type JacketApproval, type ProductionTechPackState, type TechPackRecord } from "@/features/admin/api";

/**
 * What the admin sees for one jacket of an order, derived from GET …/production-techpack.
 * Pure (no React, no fetch) so the rules are unit-tested (scripts/admin/production-techpack-panel.test.mjs).
 */
export type JacketTechPackView = {
  /** 1-based, as the API and the admin speak about jackets. */
  line: number;
  jacketId: string;
  size: string | null;
  status: "NOT_GENERATED" | "PENDING" | "GENERATED" | "FAILED";
  statusLabel: string;
  /** The pack's own master revision once generated; otherwise the active master's. */
  masterRevision: string | null;
  generatedAt: string | null;
  pages: number | null;
  error: string | null;
  approval: JacketApproval | null;
  /** No approval recorded yet: generating requires a customer approval reference. */
  needsReference: boolean;
  pack: TechPackRecord | null;
  /** The generate / retry / regenerate action offered, or null when none is safe or useful. */
  action: { label: string } | null;
};

const LABEL: Record<JacketTechPackView["status"], string> = {
  NOT_GENERATED: "NOT GENERATED",
  PENDING: "GENERATING…",
  GENERATED: "GENERATED",
  FAILED: "FAILED",
};

export const isApprovalReferenceValid = (reference: string) => reference.trim().length >= APPROVAL_REFERENCE_MIN;

export function jacketTechPackViews(state: ProductionTechPackState): JacketTechPackView[] {
  const active = state.master.revision;
  return state.jackets.map(({ line, jacketId, size }) => {
    const pack = state.techpacks.find((p) => p.line === line) ?? null;
    const approval = state.approvals.find((a) => a.line === line) ?? null;
    const status: JacketTechPackView["status"] = pack ? pack.status : "NOT_GENERATED";
    // Generation is idempotent and never overwrites a folder: the same master + approved design returns the
    // existing pack. So a GENERATED pack is only offered again when the active master has moved on.
    let action: JacketTechPackView["action"] = null;
    if (active) {
      if (status === "NOT_GENERATED") action = { label: "Generate Tech Pack" };
      else if (status === "FAILED") action = { label: "Retry generation" };
      else if (status === "GENERATED" && pack && pack.masterRevision !== active) action = { label: `Regenerate with ${active}` };
    }
    return {
      line: line + 1,
      jacketId: approval?.jacketId ?? pack?.jacketId ?? jacketId,
      size,
      status,
      statusLabel: LABEL[status],
      masterRevision: status === "GENERATED" && pack ? pack.masterRevision : active,
      generatedAt: pack?.generatedAt ?? null,
      pages: pack?.pages ?? null,
      error: status === "FAILED" ? (pack?.error ?? "Generation failed.") : null,
      approval,
      needsReference: !approval,
      pack,
      action,
    };
  });
}
