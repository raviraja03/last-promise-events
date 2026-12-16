import "server-only";
import type { QuotationInput } from "@lp/contracts";
import { computeQuote } from "@/server/domain/quotes";
import { HttpError, toDate } from "@/server/http";

/** Turns validated input (rupees already converted to paise by the schema) into Prisma data; totals are computed here, never taken from the client. */
export function quotationData(input: { items: { description: string; quantity: number; unitPrice: number }[]; discount?: number; tax?: number; taxNote?: string; validUntil?: string; terms?: string }) {
  const quote = computeQuote(input.items, input.discount ?? 0, input.tax ?? 0);
  if (!quote.ok) throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { discount: [quote.error] });
  if (input.validUntil && input.validUntil < new Date().toISOString().slice(0, 10)) {
    throw new HttpError(422, "VALIDATION_FAILED", "Please review the highlighted fields.", { validUntil: ["Choose today or a later date."] });
  }
  return {
    subtotalMinor: BigInt(quote.subtotal), discountMinor: BigInt(quote.discount), taxMinor: BigInt(quote.tax), totalMinor: BigInt(quote.total),
    taxNote: input.taxNote || null, validUntil: toDate(input.validUntil), terms: input.terms || null,
    items: quote.lines.map((line, sortOrder) => ({ description: line.description, quantity: line.quantity, unitPriceMinor: BigInt(line.unitPrice), lineTotalMinor: BigInt(line.lineTotal), sortOrder })),
  };
}
export type { QuotationInput };
