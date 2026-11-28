/**
 * Phase 6: Dynamic Mars. Every number for the day cycle and the weather lives here.
 * The day is FICTIONAL accelerated time (a real Martian sol is about 24 h 40 min); the game never
 * claims to simulate Mars' real day length.
 */
export type SkyPhase = "day" | "sunset" | "dusk" | "night" | "sunrise";
export type WeatherKind = "clear" | "dusty" | "storm" | "calm";

export const WEATHER = {
  /** One full fictional day of active play (ms). */
  dayMs: 6 * 60 * 1000,
  /** Phase boundaries as fractions of the day: [start, phase]. */
  phases: [
    [0, "day"],
    [0.55, "sunset"],
    [0.64, "dusk"],
    [0.72, "night"],
    [0.92, "sunrise"],
  ] as Array<[number, SkyPhase]>,
  /**
   * Sunlight reaching the panels. The night value is a GAME BALANCE choice (not physics: real panels
   * make nothing at night). With the battery it keeps the restored base low-maintenance.
   */
  sun: { day: 1, sunset: 0.7, dusk: 0.5, night: 0.4, sunrise: 0.7 } as Record<SkyPhase, number>,
  /** Extra dimming of the panels by dust in the air. */
  dustSun: { clear: 1, calm: 1, dusty: 0.8, storm: 0.35 } as Record<WeatherKind, number>,
  /** In free exploration, one day in this many is a dusty one (picked deterministically per day). */
  dustyEvery: 3,
  /** Sheltering from the Chapter 6 storm: rest this long before it passes (ms). */
  shelterRestMs: 4500,
  /** Screen tint per phase: colour and strength (kept light so terrain always reads). */
  tint: {
    day: [0xffffff, 0],
    sunset: [0xff9a5a, 0.16],
    dusk: [0x6a4a9a, 0.22],
    night: [0x1a2a5a, 0.32],
    sunrise: [0xffb070, 0.12],
  } as Record<SkyPhase, [number, number]>,
  /** Storm haze over the screen (normal / "clearer storm visibility"). */
  stormHaze: { full: 0.3, reduced: 0.14 },
  /** Particle caps (bounded emitters). */
  particles: { storm: 70, dusty: 24, snow: 30 },
} as const;
