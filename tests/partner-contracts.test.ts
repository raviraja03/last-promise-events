import assert from "node:assert/strict";
import test from "node:test";
import "./resolve-extensionless.mjs";

const { updateBusinessSchema, createBusinessSchema } = await import("../packages/contracts/src/partner.ts");

test("editing a business leaves omitted fields out, so service areas are not erased", () => {
  assert.deepEqual(updateBusinessSchema.parse({ displayName: "New name" }), { displayName: "New name" });
  assert.deepEqual(updateBusinessSchema.parse({ serviceAreas: [] }), { serviceAreas: [] });
});

test("description and phone can be cleared with an empty string", () => {
  assert.deepEqual(updateBusinessSchema.parse({ description: "", contactPhone: "" }), { description: "", contactPhone: "" });
  assert.equal(updateBusinessSchema.safeParse({ contactPhone: "12" }).success, false);
});

test("creating a business still defaults service areas to an empty list", () => {
  const input = { displayName: "Studio", primaryCategoryId: "0b0f7a52-3c0f-4a57-9c53-0f6c1d2b7a11", city: "Pune" };
  assert.deepEqual(createBusinessSchema.parse(input).serviceAreas, []);
});
