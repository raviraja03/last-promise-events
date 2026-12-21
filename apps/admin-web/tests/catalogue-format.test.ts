import test from "node:test";
import assert from "node:assert/strict";

import {
  formatBytes,
  formatPrice,
  isoToZonedLocal,
  minorToRupees,
  parseWholeNumber,
  rupeesToMinor,
  zonedLocalToIso,
} from "../src/lib/catalogue-format.ts";

test("wall-clock times convert to instants in the event's zone", () => {
  assert.equal(zonedLocalToIso("2027-01-15T18:30", "Asia/Kolkata"), "2027-01-15T13:00:00.000Z");
  assert.equal(zonedLocalToIso("2027-01-15T00:15", "Asia/Kolkata"), "2027-01-14T18:45:00.000Z");
  assert.equal(zonedLocalToIso("2027-07-01T12:00", "Europe/London"), "2027-07-01T11:00:00.000Z");
  assert.equal(zonedLocalToIso("2027-01-01T12:00", "Europe/London"), "2027-01-01T12:00:00.000Z");
  assert.equal(zonedLocalToIso("", "Asia/Kolkata"), null);
  assert.equal(zonedLocalToIso("2027-01-15", "Asia/Kolkata"), null);
  assert.equal(zonedLocalToIso("2027-01-15T18:30", "Not/AZone"), null);
});

test("instants show as wall-clock times in the event's zone", () => {
  assert.equal(isoToZonedLocal("2027-01-15T13:00:00.000Z", "Asia/Kolkata"), "2027-01-15T18:30");
  assert.equal(isoToZonedLocal("2027-07-01T11:00:00.000Z", "Europe/London"), "2027-07-01T12:00");
  assert.equal(isoToZonedLocal(null, "Asia/Kolkata"), "");
  for (const local of ["2027-03-01T09:05", "2027-12-31T23:59"]) {
    assert.equal(isoToZonedLocal(zonedLocalToIso(local, "Asia/Kolkata"), "Asia/Kolkata"), local);
  }
});

test("prices are converted to paise exactly", () => {
  assert.equal(rupeesToMinor("1499"), 149_900);
  assert.equal(rupeesToMinor("1,499.5"), 149_950);
  assert.equal(rupeesToMinor("0.07"), 7);
  assert.equal(rupeesToMinor("0"), 0);
  assert.equal(rupeesToMinor("19.999"), null);
  assert.equal(rupeesToMinor("-5"), null);
  assert.equal(rupeesToMinor("abc"), null);
  assert.equal(minorToRupees(149_950), "1499.50");
  assert.equal(minorToRupees(7), "0.07");
  assert.equal(formatPrice(0), "Free");
  assert.match(formatPrice(149_950), /1,499\.50/);
});

test("whole numbers and sizes", () => {
  assert.equal(parseWholeNumber(""), null);
  assert.equal(parseWholeNumber(" 1,200 "), 1200);
  assert.equal(parseWholeNumber("12.5"), undefined);
  assert.equal(parseWholeNumber("-1"), undefined);
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1536), "2 KB");
  assert.equal(formatBytes(1.5 * 1024 * 1024), "1.5 MB");
});
