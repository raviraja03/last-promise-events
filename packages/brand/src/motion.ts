/**
 * Motion. Short and functional: nothing delays an action. When the OS "reduce motion" setting is
 * on, components use `durations.none` and skip non-essential movement (they check
 * `useReducedMotion`).
 */
export const durations = {
  none: 0,
  instant: 100,
  fast: 180,
  base: 260,
  slow: 420,
} as const;

/** Cubic-bezier control points. */
export const easings = {
  /** Entering elements. */
  easeOut: [0.16, 1, 0.3, 1],
  /** Elements moving within the screen. */
  standard: [0.2, 0, 0, 1],
  /** Leaving elements. */
  easeIn: [0.4, 0, 1, 1],
} as const;

/** Spring for sheets and drag release (react-native Animated / Reanimated). */
export const springs = {
  sheet: { damping: 28, stiffness: 260, mass: 1 },
} as const;
