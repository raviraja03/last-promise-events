import test from "node:test";
import assert from "node:assert/strict";
import { computeQuote } from "../src/server/domain/quotes.ts";
import { nextBookingStatus } from "../src/server/domain/bookings.ts";

test("quotation totals are computed in paise from the items", () => {
  const quote = computeQuote([{ description: "Photography", quantity: 2, unitPrice: 5_000_000 }, { description: "Album", quantity: 1.5, unitPrice: 333 }], 100_000, 50_000);
  assert.equal(quote.ok, true);
  if (!quote.ok) return;
  assert.equal(quote.subtotal, 10_000_000 + 500);
  assert.equal(quote.total, 10_000_500 - 100_000 + 50_000);
});

test("a discount larger than the subtotal is rejected", () => {
  assert.equal(computeQuote([{ description: "x", quantity: 1, unitPrice: 100 }], 101).ok, false);
});

test("vendors confirm, decline (with reason), complete and cancel (with reason)", () => {
  const today = "2026-12-16";
  assert.deepEqual(nextBookingStatus("BUSINESS", "confirm", "PENDING_VENDOR_CONFIRMATION", { today }), { ok: true, to: "CONFIRMED" });
  assert.equal(nextBookingStatus("BUSINESS", "decline", "PENDING_VENDOR_CONFIRMATION", { today }).ok, false);
  assert.deepEqual(nextBookingStatus("BUSINESS", "decline", "PENDING_VENDOR_CONFIRMATION", { today, reason: "Fully booked" }), { ok: true, to: "CANCELLED_BY_VENDOR" });
  assert.equal(nextBookingStatus("BUSINESS", "cancel", "CONFIRMED", { today }).ok, false);
  assert.equal(nextBookingStatus("BUSINESS", "complete", "CONFIRMED", { today, serviceDate: "2027-01-10" }).ok, false);
  assert.deepEqual(nextBookingStatus("BUSINESS", "complete", "CONFIRMED", { today, serviceDate: "2026-12-16" }), { ok: true, to: "COMPLETED" });
});

test("consumers may only cancel active bookings, and terminal states never change", () => {
  const today = "2026-12-16";
  assert.deepEqual(nextBookingStatus("CONSUMER", "cancel", "CONFIRMED", { today, reason: "Plans changed" }), { ok: true, to: "CANCELLED_BY_CONSUMER" });
  assert.equal(nextBookingStatus("CONSUMER", "confirm", "PENDING_VENDOR_CONFIRMATION", { today }).ok, false);
  assert.equal(nextBookingStatus("CONSUMER", "cancel", "COMPLETED", { today, reason: "x" }).ok, false);
  assert.equal(nextBookingStatus("BUSINESS", "confirm", "CANCELLED_BY_CONSUMER", { today }).ok, false);
});
