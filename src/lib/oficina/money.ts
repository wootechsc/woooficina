/**
 * Exact integer-cents arithmetic for WooTech Oficina 360.
 * Never use floating-point math to persist or display quote / OS totals.
 */

export type CatalogItemType =
  | "part"
  | "moto_part"
  | "tire"
  | "accessory"
  | "fluid"
  | "service";

export interface QuoteLineInput {
  id: string;
  itemType: CatalogItemType;
  description: string;
  /** Quantity supporting fractional units (e.g. 1.5 L of oil), rounded to 3 decimals. */
  quantity: number;
  /** Unit price in exact integer cents (e.g. R$ 189,00 = 18900). */
  unitPriceCents: number;
  /** Line discount in exact integer cents. */
  discountCents?: number;
}

export interface ComputedQuoteLine extends QuoteLineInput {
  grossCents: number;
  discountCents: number;
  lineTotalCents: number;
}

export interface QuoteTotals {
  subtotalPartsCents: number;
  subtotalLaborCents: number;
  lineDiscountsCents: number;
  headerDiscountCents: number;
  totalDiscountCents: number;
  totalCents: number;
  lines: ComputedQuoteLine[];
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer in cents.`);
  }
}

export function isServiceItem(itemType: CatalogItemType): boolean {
  return itemType === "service";
}

/**
 * Multiplies integer unit price (cents) by quantity (up to 3 decimal places)
 * using integer milli-units to avoid IEEE-754 rounding drift.
 */
export function calculateLineTotalCents(line: QuoteLineInput): ComputedQuoteLine {
  if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
    throw new Error(`Quantity for "${line.description}" must be greater than zero.`);
  }
  assertNonNegativeInteger(line.unitPriceCents, `unitPriceCents for "${line.description}"`);

  const discountCents = line.discountCents ?? 0;
  assertNonNegativeInteger(discountCents, `discountCents for "${line.description}"`);

  const qtyMilli = Math.round(line.quantity * 1000);
  const grossCents = Math.round((line.unitPriceCents * qtyMilli) / 1000);

  if (discountCents > grossCents) {
    throw new Error(
      `Line discount (${discountCents}) cannot exceed gross amount (${grossCents}) for "${line.description}".`,
    );
  }

  return {
    ...line,
    grossCents,
    discountCents,
    lineTotalCents: grossCents - discountCents,
  };
}

/**
 * Computes authoritative quote totals separating parts and labor, enforcing
 * non-negative bounds and optional maximum discount cap (basis points, 100 = 1%).
 */
export function calculateQuoteTotals(
  items: QuoteLineInput[],
  headerDiscountCents = 0,
  options?: { maxDiscountBps?: number },
): QuoteTotals {
  assertNonNegativeInteger(headerDiscountCents, "headerDiscountCents");

  const lines = items.map(calculateLineTotalCents);
  let subtotalPartsCents = 0;
  let subtotalLaborCents = 0;
  let lineDiscountsCents = 0;

  for (const line of lines) {
    if (isServiceItem(line.itemType)) {
      subtotalLaborCents += line.grossCents;
    } else {
      subtotalPartsCents += line.grossCents;
    }
    lineDiscountsCents += line.discountCents;
  }

  const grossTotalCents = subtotalPartsCents + subtotalLaborCents;
  const totalDiscountCents = lineDiscountsCents + headerDiscountCents;

  if (totalDiscountCents > grossTotalCents) {
    throw new Error("Total discount cannot exceed quote subtotal.");
  }

  if (options?.maxDiscountBps !== undefined && grossTotalCents > 0) {
    const maxAllowed = Math.floor((grossTotalCents * options.maxDiscountBps) / 10000);
    if (totalDiscountCents > maxAllowed) {
      throw new Error(
        `Discount (${totalDiscountCents}) exceeds allowed limit (${maxAllowed} cents).`,
      );
    }
  }

  return {
    subtotalPartsCents,
    subtotalLaborCents,
    lineDiscountsCents,
    headerDiscountCents,
    totalDiscountCents,
    totalCents: grossTotalCents - totalDiscountCents,
    lines,
  };
}

export function formatBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
