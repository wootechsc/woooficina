/**
 * Quote state machine and idempotent Work Order conversion rules for
 * WooTech Oficina 360.
 */

import {
  calculateQuoteTotals,
  type QuoteLineInput,
  type QuoteTotals,
} from "./money";

export type QuoteStatus =
  | "draft"
  | "sent"
  | "partially_approved"
  | "approved"
  | "rejected"
  | "expired"
  | "cancelled"
  | "converted";

export type VehicleType = "car" | "motorcycle" | "utility" | "truck" | "other";

export const QUOTE_ALLOWED_TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  draft: ["sent", "cancelled"],
  sent: ["partially_approved", "approved", "rejected", "expired", "cancelled"],
  partially_approved: ["approved", "converted", "cancelled"],
  approved: ["converted", "cancelled"],
  rejected: ["draft"],
  expired: ["draft"],
  cancelled: [],
  converted: [],
};

export function canTransitionQuoteStatus(from: QuoteStatus, to: QuoteStatus): boolean {
  return QUOTE_ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Locked/approved versions are immutable — changes must create a new version.
 */
export function assertVersionEditable(status: QuoteStatus, isLocked: boolean): void {
  if (isLocked || status === "approved" || status === "partially_approved" || status === "converted") {
    throw new Error(
      `Quote version in status "${status}" is immutable. Create a new version instead.`,
    );
  }
}

export interface QuoteVersionSnapshot {
  accountId: string;
  quoteId: string;
  versionNumber: number;
  status: QuoteStatus;
  isLocked: boolean;
  items: QuoteLineInput[];
  headerDiscountCents: number;
}

export interface WorkOrderConversionDraft {
  accountId: string;
  sourceQuoteId: string;
  sourceVersionNumber: number;
  idempotencyKey: string;
  statusAfterConversion: QuoteStatus;
  approvedItemIds: string[];
  totals: QuoteTotals;
}

export function buildWorkOrderFromApproval(
  snapshot: QuoteVersionSnapshot,
  approvedItemIds: string[],
): WorkOrderConversionDraft {
  if (snapshot.status !== "approved" && snapshot.status !== "partially_approved") {
    throw new Error(
      `Cannot convert quote in status "${snapshot.status}" to a Work Order.`,
    );
  }

  const approvedSet = new Set(approvedItemIds);
  const selectedItems = snapshot.items.filter((item) => approvedSet.has(item.id));

  if (selectedItems.length === 0) {
    throw new Error("At least one approved item is required to open a Work Order.");
  }

  // Only carry header discount in full approval; partial approval recalculates cleanly
  // on the authorized subset unless revised in a new quote version.
  const isFullApproval = selectedItems.length === snapshot.items.length;
  const headerDiscount = isFullApproval ? snapshot.headerDiscountCents : 0;
  const totals = calculateQuoteTotals(selectedItems, headerDiscount);

  return {
    accountId: snapshot.accountId,
    sourceQuoteId: snapshot.quoteId,
    sourceVersionNumber: snapshot.versionNumber,
    idempotencyKey: `quote:${snapshot.quoteId}:v${snapshot.versionNumber}:wo`,
    statusAfterConversion: "converted",
    approvedItemIds: selectedItems.map((i) => i.id),
    totals,
  };
}

/**
 * Sample illustrative quote from the Master Prompt (clearly labeled as
 * fictitious example data for the interactive calculator preview).
 */
export const SAMPLE_CG160_ITEMS: QuoteLineInput[] = [
  {
    id: "cg160-kit-transmissao",
    itemType: "moto_part",
    description: "Kit Transmissão Honda CG 160",
    quantity: 1,
    unitPriceCents: 18900,
    discountCents: 0,
  },
  {
    id: "cg160-mao-de-obra",
    itemType: "service",
    description: "Mão de obra — substituição de kit relação",
    quantity: 1,
    unitPriceCents: 9000,
    discountCents: 0,
  },
];
