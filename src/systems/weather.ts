/**
 * Phase 6: Dynamic Mars, the rules (pure: no Phaser). The scene asks `environment(state, map)` and
 * presents it; engineering asks `weatherSun(state)` for solar output.
 *
 * - The day cycle only runs once the outpost is home (Chapter 4 done) and never during scripted
 *   story beats, so early chapters keep their familiar warm daylight.
 * - Story weather is deterministic: the Chapter 6 dust storm starts when R-2's data post warns of it
 *   and ends a few seconds after Laika and R-2 shelter. Free exploration gets a dusty day now and then,
 *   chosen per day from the day number (no randomness that could surprise a mission).
 * - Weather never damages Laika, drains anything permanently or blocks a route.
 */
import { WEATHER, type SkyPhase, type WeatherKind } from "../data/weather";
import type { GameState } from "./state";

export interface Environment {
  phase: SkyPhase;
  weather: WeatherKind;
  /** 0..1 within the day. */
  dayFrac: number;
  /** Solar multiplier for the base (phase x dust). */
  sun: number;
}

export function clockRuns(s: GameState): boolean {
  return s.flags.m4Complete && !stormActive(s);
}

/** Advance fictional time (active play only; the scene decides when). */
export function advanceClock(s: GameState, dtMs: number): void {
  if (!clockRuns(s) || !(dtMs > 0)) return;
  s.adv.clockMs = (s.adv.clockMs + Math.min(dtMs, 1000)) % (WEATHER.dayMs * 1000);
}

export function dayIndex(s: GameState): number {
  return Math.floor(s.adv.clockMs / WEATHER.dayMs);
}

export function phaseAt(frac: number): SkyPhase {
  let p: SkyPhase = "day";
  for (const [start, ph] of WEATHER.phases) if (frac >= start) p = ph;
  return p;
}

export function stormActive(s: GameState): boolean {
  return s.flags.stormStarted && !s.flags.stormDone;
}

export function environment(s: GameState): Environment {
  const frac = s.flags.m4Complete ? (s.adv.clockMs % WEATHER.dayMs) / WEATHER.dayMs : 0.2;
  let phase = phaseAt(frac);
  let weather: WeatherKind = "clear";
  if (stormActive(s)) {
    weather = "storm";
    phase = "day";
  } else if (s.flags.stormDone && !s.flags.northReached) {
    weather = "calm"; // the air settles after the storm, until the trip north
  } else if (s.flags.contactMade && !s.flags.storyComplete) {
    phase = "dusk"; // the landing lights shine in the evening (the finale's look is scripted)
  } else if (s.flags.m4Complete && dayIndex(s) % WEATHER.dustyEvery === WEATHER.dustyEvery - 1) {
    weather = "dusty";
  }
  const sun = WEATHER.sun[phase] * WEATHER.dustSun[weather];
  return { phase, weather, dayFrac: frac, sun };
}

/** Solar multiplier used by the engineering simulation. */
export function weatherSun(s: GameState): number {
  return environment(s).sun;
}

/** What the screen should show, after the accessibility settings. */
export interface WeatherLook {
  phase: SkyPhase;
  weather: WeatherKind;
  tint: number;
  tintAlpha: number;
  haze: number;
  particles: number;
  stars: boolean;
}

export function weatherLook(env: Environment, opts: { stableLighting: boolean; reducedWeather: boolean; reducedMotion: boolean; dark: boolean }): WeatherLook {
  const phase: SkyPhase = opts.stableLighting ? "day" : env.phase;
  const storm = env.weather === "storm";
  // The storm darkens the sky to a dusty brown (lighter with reduced weather effects).
  const [tint, a] = storm ? ([0xb87a58, opts.reducedWeather ? 0.12 : 0.22] as [number, number]) : WEATHER.tint[phase];
  const haze = storm ? (opts.reducedWeather ? WEATHER.stormHaze.reduced : WEATHER.stormHaze.full) : env.weather === "dusty" ? 0.08 : 0;
  let particles = storm ? WEATHER.particles.storm : env.weather === "dusty" ? WEATHER.particles.dusty : 0;
  if (opts.reducedWeather) particles = Math.round(particles / 3);
  if (opts.reducedMotion) particles = 0;
  return {
    phase,
    weather: env.weather,
    tint,
    // Caves (dark maps) keep their own lighting; the sky tint is for the open air only.
    tintAlpha: opts.dark ? 0 : a,
    haze: opts.dark ? 0 : haze,
    particles: opts.dark ? 0 : particles,
    stars: !opts.dark && (phase === "night" || phase === "dusk"),
  };
}
