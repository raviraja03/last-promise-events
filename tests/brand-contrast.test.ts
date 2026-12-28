import test from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, darkColors, lightColors, type ThemeColors } from "../packages/brand/src/colors.ts";

const AA_TEXT = 4.5;
const NON_TEXT = 3;

for (const [name, c] of [["light", lightColors], ["dark", darkColors]] as [string, ThemeColors][]) {
  test(`${name} theme: text tokens meet WCAG AA on background and surface`, () => {
    for (const surface of ["background", "surface"] as const) {
      for (const fg of ["text", "textMuted", "accent", "success", "warning", "danger"] as const) {
        const ratio = contrastRatio(c[fg], c[surface]);
        assert.ok(ratio >= AA_TEXT, `${name}: ${fg} on ${surface} is ${ratio.toFixed(2)}:1`);
      }
    }
  });

  test(`${name} theme: status text meets AA on its tinted surface`, () => {
    for (const [fg, bg] of [["success", "successSurface"], ["warning", "warningSurface"], ["danger", "dangerSurface"]] as const) {
      const ratio = contrastRatio(c[fg], c[bg]);
      assert.ok(ratio >= AA_TEXT, `${name}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name} theme: primary action label, band text and control boundaries`, () => {
    assert.ok(contrastRatio(c.onPrimary, c.primary) >= AA_TEXT, "onPrimary on primary");
    assert.ok(contrastRatio(c.textOnBand, c.band) >= AA_TEXT, "textOnBand on band");
    assert.ok(contrastRatio(c.textOnBandMuted, c.band) >= AA_TEXT, "textOnBandMuted on band");
    assert.ok(contrastRatio(c.accentOnBand, c.band) >= AA_TEXT, "accentOnBand on band");
    assert.ok(contrastRatio(c.borderStrong, c.background) >= NON_TEXT, "borderStrong on background");
    assert.ok(contrastRatio(c.focus, c.background) >= NON_TEXT, "focus on background");
  });
}
