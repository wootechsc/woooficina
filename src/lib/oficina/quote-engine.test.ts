import { describe, expect, it } from "vitest";
import {
  assertVersionEditable,
  buildWorkOrderFromApproval,
  canTransitionQuoteStatus,
  SAMPLE_CG160_ITEMS,
} from "./quote-engine";

describe("oficina quote engine", () => {
  it("enforces valid quote lifecycle transitions", () => {
    expect(canTransitionQuoteStatus("draft", "sent")).toBe(true);
    expect(canTransitionQuoteStatus("sent", "partially_approved")).toBe(true);
    expect(canTransitionQuoteStatus("partially_approved", "converted")).toBe(true);
    expect(canTransitionQuoteStatus("converted", "draft")).toBe(false);
    expect(canTransitionQuoteStatus("draft", "converted")).toBe(false);
  });

  it("blocks editing approved or locked versions", () => {
    expect(() => assertVersionEditable("approved", false)).toThrow(/immutable/i);
    expect(() => assertVersionEditable("draft", true)).toThrow(/immutable/i);
    expect(() => assertVersionEditable("draft", false)).not.toThrow();
  });

  it("converts only approved items on partial approval with stable idempotency key", () => {
    const draft = buildWorkOrderFromApproval(
      {
        accountId: "acc-1",
        quoteId: "qt-42",
        versionNumber: 2,
        status: "partially_approved",
        isLocked: true,
        items: SAMPLE_CG160_ITEMS,
        headerDiscountCents: 1000,
      },
      ["cg160-kit-transmissao"],
    );

    expect(draft.idempotencyKey).toBe("quote:qt-42:v2:wo");
    expect(draft.approvedItemIds).toEqual(["cg160-kit-transmissao"]);
    expect(draft.totals.subtotalPartsCents).toBe(18900);
    expect(draft.totals.subtotalLaborCents).toBe(0);
    expect(draft.totals.totalCents).toBe(18900);
    expect(draft.statusAfterConversion).toBe("converted");
  });

  it("throws when trying to convert with zero approved items", () => {
    expect(() =>
      buildWorkOrderFromApproval(
        {
          accountId: "acc-1",
          quoteId: "qt-42",
          versionNumber: 1,
          status: "partially_approved",
          isLocked: true,
          items: SAMPLE_CG160_ITEMS,
          headerDiscountCents: 0,
        },
        [],
      ),
    ).toThrow(/at least one approved item/i);
  });
});
