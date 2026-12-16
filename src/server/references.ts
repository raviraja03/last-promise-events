import { randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** e.g. LP-ENQ-261216-7KQ2MX: readable, unguessable enough for display, unique-checked by the DB. */
export function newReference(kind: "ENQ" | "QUO" | "BKG") {
  const date = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const bytes = randomBytes(6);
  const suffix = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `LP-${kind}-${date}-${suffix}`;
}
