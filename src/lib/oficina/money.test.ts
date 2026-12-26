import { describe, expect, it } from "vitest";
import {
  calculateLineTotalCents,
  calculateQuoteTotals,
  formatBRL,
} from "./money";

describe("oficina money utilities", () => {
  it("computes the Honda CG 160 example exactly in integer cents", () => {
    const totals = calculateQuoteTotals([
      {
        id: "1",
        itemType: "moto_part",
        description: "Kit transmissão CG 160",
        quantity: 1,
        unitPriceCents: 18900,
      },
      {
        id: "2",
        itemType: "service",
        description: "Mão de obra",
        quantity: 1,
        unitPriceCents: 9000,
      },
    ]);

    expect(totals.subtotalPartsCents).toBe(18900);
    expect(totals.subtotalLaborCents).toBe(9000);
    expect(totals.totalCents).toBe(27900);
    expect(formatBRL(totals.totalCents)).toContain("279,00");
  });

  it("handles fractional quantities without floating-point drift", () => {
    const line = calculateLineTotalCents({
      id: "oil",
      itemType: "fluid",
      description: "Óleo 10W30",
      quantity: 1.5,
      unitPriceCents: 4990,
    });
    expect(line.grossCents).toBe(7485);
    expect(line.lineTotalCents).toBe(7485);
  });

  it("rejects discounts exceeding subtotal or max discount cap", () => {
    expect(() =>
      calculateQuoteTotals(
        [
          {
            id: "1",
            itemType: "part",
            description: "Pastilha de freio",
            quantity: 1,
            unitPriceCents: 10000,
          },
        ],
        15000,
      ),
    ).toThrow(/exceed quote subtotal/i);

    expect(() =>
      calculateQuoteTotals(
        [
          {
            id: "1",
            itemType: "part",
            description: "Pastilha de freio",
            quantity: 1,
            unitPriceCents: 10000,
          },
        ],
        1500,
        { maxDiscountBps: 1000 }, // 10%
      ),
    ).toThrow(/exceeds allowed limit/i);
  });
});
