/**
 * Accessibility rules shared by both apps.
 * - Touch targets: at least 48×48pt (Android) and never under 44pt (iOS). Small visual controls use
 *   `hitSlop` to reach the target.
 * - Text: never disable OS font scaling. Display variants cap growth (`maxScale`) and wrap.
 * - Contrast (WCAG 2.2 AA): text ≥ 4.5:1, large text and control boundaries ≥ 3:1. Enforced for the
 *   semantic tokens by `tests/brand-contrast.test.ts`.
 * - Status is never colour alone: badges carry words, the timeline carries labels.
 * - Motion: honour "reduce motion" (see motion.ts).
 */
export const accessibility = {
  minTouchTarget: 48,
  minTextContrast: 4.5,
  minLargeTextContrast: 3,
  minNonTextContrast: 3,
} as const;
