/**
 * Accessibility rules shared by both apps.
 * - Touch targets: at least 48pt high (every existing button uses `minHeight: 48`).
 * - Text: never disable OS font scaling; layouts must wrap rather than clip.
 * - Contrast on `colors.background` (#252322), WCAG 2.x: ivory 14.4:1, stone 8.6:1,
 *   champagne 7.5:1 (all AA and AAA for normal text). Espresso on champagne is 7.5:1.
 * - Motion: when the OS "reduce motion" setting is on, use `durations.none`.
 */
export const accessibility = {
  minTouchTarget: 48,
} as const;
