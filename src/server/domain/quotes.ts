// Pure quotation arithmetic (amounts in paise). No imports, so it is unit-testable with node --test.

export type QuoteLineInput = { description: string; quantity: number; unitPrice: number };

export function computeQuote(items: QuoteLineInput[], discount = 0, tax = 0) {
  const lines = items.map((item) => ({ ...item, lineTotal: Math.round(item.quantity * item.unitPrice) }));
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  if (discount > subtotal) return { ok: false as const, error: "The discount cannot be larger than the subtotal." };
  return { ok: true as const, lines, subtotal, discount, tax, total: subtotal - discount + tax };
}
