/**
 * Phase 6: Rover R-2, the companion. Tuning for its following behaviour, its reactions and the
 * final-puzzle constants it takes part in. R-2 talks in beeps, eye shapes and tiny symbols.
 */
export const R2 = {
  /** Where R-2 likes to be, behind Laika (px). */
  followGap: 26,
  /** Closer than this: R-2 stops (px). */
  stopGap: 14,
  /** Rolling speed (px/s) and its catch-up speed when far behind. */
  speed: 70,
  catchUpSpeed: 150,
  /** Farther than this (px) or stuck this long (ms): R-2 reappears safely behind Laika. */
  teleportDist: 220,
  stuckMs: 1600,
  /** Highest ledge R-2 rolls up without help (tiles). Higher steps: it hops (a short tween). */
  climbTiles: 3,
  /** How often the follow target is recomputed (ms) — never every frame. */
  thinkMs: 120,
  /** Minimum time between two personality reactions (ms). */
  reactionCooldownMs: 9000,
};

/** Little reactions: an eye shape and an optional symbol over R-2's head. */
export type R2Eyes = "normal" | "happy" | "scan" | "sleepy" | "surprised";
export interface R2Reaction {
  eyes: R2Eyes;
  symbol?: string;
  sound?: string;
  caption?: string;
}

export const R2_REACTIONS: Record<string, R2Reaction> = {
  bark: { eyes: "surprised", symbol: "?", sound: "rover", caption: "R-2 tilts its camera" },
  discovery: { eyes: "happy", symbol: "!", sound: "rover", caption: "R-2 beeps happily" },
  checkpoint: { eyes: "happy", symbol: "♥", sound: "rover" },
  rest: { eyes: "sleepy", symbol: "z" },
  landmark: { eyes: "surprised", symbol: "!!", sound: "rover", caption: "R-2 beeps" },
  greenhouse: { eyes: "happy", symbol: "✿", sound: "rover", caption: "R-2 admires the plants" },
  scan: { eyes: "scan", symbol: "◎", sound: "beep", caption: "R-2 scanning" },
  storm: { eyes: "surprised", symbol: "!", sound: "rover", caption: "R-2 beeps nervously" },
};

/** Observatory solar panels (Chapter 8) and the transmitter's target direction. */
export const OBS_PANELS = ["obs_panel_1", "obs_panel_2"];
/** Dish directions: 0 west, 1 up-west, 2 up, 3 up-east. The plaque says: straight up, to orbit. */
export const DISH_ARROWS = ["←", "↖", "↑", "↗"];
export const DISH_TARGET = 2;
