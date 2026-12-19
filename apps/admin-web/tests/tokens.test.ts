import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { palette } from "../../../packages/brand/src/colors.ts";

test("globals.css brand variables match @lp/brand palette", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  for (const [name, hex] of Object.entries(palette)) {
    const match = css.match(new RegExp(`--lp-${name}:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(match, `--lp-${name} is defined`);
    assert.equal(match[1]!.toLowerCase(), hex.toLowerCase(), `--lp-${name}`);
  }
});

test("admin-web does not use Tailwind (it would leak into the customer site's CSS)", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.ok(!/@import\s+["']tailwindcss["']/.test(css));
});
