/**
 * Motion timing in milliseconds, matching the durations used on the website
 * (0.2s–1s transitions, ease-out). Always honour the OS "reduce motion" setting:
 * use `durations.none` when it is enabled, as the website does.
 */
export const durations = {
  none: 0,
  fast: 200,
  base: 300,
  slow: 600,
  emphasis: 1000,
} as const;

/** Cubic-bezier control points; `easeOut` is the CSS `ease-out` curve. */
export const easings = {
  easeOut: [0, 0, 0.58, 1],
  standard: [0.25, 0.1, 0.25, 1],
} as const;
