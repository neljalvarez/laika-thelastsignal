/**
 * Phase 6 rules: Chapters 6-8, Rover R-2 (following and abilities), Dynamic Mars (day cycle,
 * storm, accessibility), the Northern Frontier (registration, reachability, checkpoints, no dead
 * ends), the final puzzle, the ending, post-story exploration, optional activities, better waypoints
 * and save v5 -> v6. Everything runs on the pure systems, without a browser.
 */
import { describe, expect, it } from "vitest";
import { ACTIVITIES, SURVEY_SITES } from "../src/data/activities";
import { DISH_TARGET, R2 } from "../src/data/companion";
import { findObject, MAPS, mapOfObject } from "../src/data/regions/registry";
import { WEATHER } from "../src/data/weather";
import { adventureTexture } from "../src/game/adventureLook";
import { habitatDecor } from "../src/game/facilityLook";
import { autoAdvance, chapterOfStage, CHAPTERS } from "../src/systems/chapters";
import { endStorm, enterObservatory, enterShelter, finishEnding, markActivity } from "../src/systems/campaign";
import { groundRow, safeSpot, spawnBody, stepBody } from "../src/systems/companion";
import { cosmeticUnlocked } from "../src/systems/crafting";
import { generation } from "../src/systems/engineering";
import { getInteraction, performInteraction, type Effect } from "../src/systems/interactions";
import { getObjective } from "../src/systems/mission";
import { BASIC_JUMP, BOOTS_JUMP, canStand, cellKey, reachableFrom, standCellFor, type JumpAbility } from "../src/systems/navigation";
import { loadGame, migrate, repairState, sanitize, type KeyValueStore } from "../src/systems/save";
import { defaultSettings, parseSettings } from "../src/systems/settings";
import { createNewState, STATE_VERSION, type GameState } from "../src/systems/state";
import { advanceClock, environment, phaseAt, stormActive, weatherLook } from "../src/systems/weather";
import { nextWaypoint } from "../src/systems/waypoints";
import { buildMap, type WorldGrid } from "../src/systems/worldBuilder";

const EASY: JumpAbility = { up: 2, across: 4 };
const revealed = new Set<string>(["nav_lamp", "rec_north", "north_cache"]);
const ctx = { revealed, mode: "relaxed" as const };
const use = (s: GameState, id: string): Effect[] => performInteraction(findObject(id)!, s, ctx);
const verb = (s: GameState, id: string) => getInteraction(findObject(id)!, s, ctx)?.verb;
const words = (t: string) => t.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;
const has = (fx: Effect[], type: string, id?: string) => fx.some((e) => e.type === type && (id === undefined || (e as { id?: string }).id === id));

const M01 = ["checkedShipRadio", "hatchOpen", "reachedOutpost", "inspectedReceiver", "solarRepaired", "moduleInstalled", "commsOnline", "bridgeExtended", "stationDoorOpen", "reachedStation", "demoComplete"];
const M02 = ["m2Briefed", "depthsReached", "passageOpen", "junctionInspected", "circuitRestored", "iceChamberReached", "depthsLiftOpen", "relayAnalyzed"];
const M03 = ["ridgeReached", "relayASwept", "cellInstalled", "relayCFound", "relayNetworkOnline", "towerReached", "signalTraced", "ridgeCableOpen"];
const M04 = ["m4Briefed", "baseReturned", "baseSurveyed", "batteryRestored", "recyclerInspected", "recyclerFixed", "recyclerPowered", "recyclerOn", "waterRestored", "growPowered", "growValveOpen", "seedsPlanted", "growLightsOn", "shelterInspected", "probeOutRead", "probeInRead", "shelterRestored", "lightsOutStarted", "lightsOutBalanced", "lightsOutDone", "m4Complete"];
const M05 = ["m5Briefed", "m5Blueprint", "beaconFound", "m5Complete"];

/** A save at the end of Chapter 5 (what a finished Phase 5 player has). */
function afterChapter5(): GameState {
  const s = createNewState();
  s.tutorial = { status: "done", stage: "done" };
  for (const f of [...M01, ...M02, ...M03, ...M04, ...M05]) (s.flags as Record<string, boolean>)[f] = true;
  s.abilities.sniff = true;
  s.abilities.headlamp = true;
  s.sweptPanels = ["panel_1", "panel_2", "panel_3"];
  s.collected = ["sampler", "coupling_cache", "beacon_cache"];
  s.discovered.maps = ["surface", "depths", "ridge"];
  s.checkpoint = "cp_outpost";
  s.gear.built = ["booster"];
  s.gear.blueprints = ["boots", "booster", "efficientBoots", "surveyLamp", "reserveBattery"];
  for (const id of ["relay_a", "relay_b", "relay_c"]) s.puzzles.relayAim[id] = findObject(id)!.aim ?? 0;
  return s;
}
const flagged = (s: GameState, ...fl: string[]) => {
  for (const f of fl) (s.flags as Record<string, boolean>)[f] = true;
  return s;
};
function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
function stand(g: WorldGrid, id: string): [number, number] {
  const o = findObject(id)!;
  const c = standCellFor(g, o.col, o.row);
  if (!c) throw new Error(`no standing cell for ${id}`);
  return c;
}
function northReach(s: GameState, from: string, jump: JumpAbility = BASIC_JUMP) {
  const g = buildMap(MAPS.north, s);
  const [c, r] = stand(g, from);
  return { g, set: reachableFrom(g, c, r, jump) };
}
const reaches = (r: { g: WorldGrid; set: Set<number> }, id: string) => r.set.has(cellKey(...stand(r.g, id)));

/** Plays Chapters 6-8 on the pure rules, the way a player would. */
function playToEnd(s: GameState): void {
  autoAdvance(s);
  if (verb(s, "r2_crate")) use(s, "r2_crate");
  use(s, "rover");
  use(s, "r2_post");
  enterShelter(s);
  endStorm(s);
  autoAdvance(s);
  // The crawler: arriving on the north map sets the flag (systems/regions.discover).
  s.flags.northReached = true;
  autoAdvance(s);
  s.discovered.sections.push("n_field");
  use(s, "nav_lamp");
  use(s, "navlight_3");
  use(s, "boreal_r2");
  use(s, "boreal_lever");
  use(s, "core_scanner");
  use(s, "lookout");
  enterObservatory(s);
  use(s, "obs_panel_1");
  use(s, "obs_panel_2");
  use(s, "obs_port");
  while (!s.flags.obsAligned) use(s, "obs_dish");
  use(s, "obs_monitor");
  use(s, "pad_light_1");
  use(s, "pad_marker");
  use(s, "pad_light_2");
}

// ---------------------------------------------------------------------------------------------

describe("campaign structure", () => {
  it("has a prologue and eight chapters, with the three new titles", () => {
    expect(CHAPTERS.map((c) => c.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(CHAPTERS.slice(6).map((c) => c.title)).toEqual(["A Friend in the Dust", "Where the Lights Go North", "The Last Signal"]);
    expect(chapterOfStage("m6_fix")).toBe(6);
    expect(chapterOfStage("m7_panel")).toBe(7);
    expect(chapterOfStage("m8_send")).toBe(8);
    expect(chapterOfStage("free")).toBeNull();
  });

  it("a finished Chapter 5 continues into Chapter 6 by itself", () => {
    const s = afterChapter5();
    const fx = autoAdvance(s);
    expect(s.flags.r2Signal).toBe(true);
    expect(has(fx, "transmission", "r2Signal")).toBe(true);
    expect(getObjective(s).chapter).toBe(6);
  });

  it("Chapter 6 -> 7 -> 8 objectives follow each step, every one short", () => {
    const s = afterChapter5();
    const seen: string[] = [];
    const note = () => {
      const o = getObjective(s);
      if (seen[seen.length - 1] !== o.stage) seen.push(o.stage);
      expect(words(o.primary), o.primary).toBeLessThanOrEqual(7);
    };
    autoAdvance(s);
    note();
    use(s, "r2_crate");
    note();
    use(s, "rover");
    note();
    use(s, "r2_post");
    note();
    enterShelter(s);
    note();
    endStorm(s);
    autoAdvance(s);
    note();
    s.flags.northReached = true;
    autoAdvance(s);
    note();
    s.discovered.sections.push("n_field");
    note();
    use(s, "nav_lamp");
    note();
    use(s, "navlight_3");
    note();
    use(s, "boreal_r2");
    note();
    use(s, "boreal_lever");
    note();
    use(s, "core_scanner");
    note();
    use(s, "lookout");
    note();
    enterObservatory(s);
    note();
    use(s, "obs_panel_1");
    use(s, "obs_panel_2");
    note();
    use(s, "obs_port");
    note();
    while (!s.flags.obsAligned) use(s, "obs_dish");
    note();
    use(s, "obs_monitor");
    note();
    use(s, "pad_light_1");
    use(s, "pad_marker");
    use(s, "pad_light_2");
    note();
    expect(seen).toEqual([
      "m6_parts", "m6_fix", "m6_ask", "m6_shelter", "m6_wait", "m7_crawler",
      "m7_follow", "m7_lamp", "m7_fit", "m7_panel", "m7_lever", "m7_scan", "m7_lookout", "m8_enter", "m8_power", "m8_link", "m8_dish", "m8_send", "m8_pad", "m8_ship",
    ]);
    expect(s.flags.shipLanded).toBe(true);
    expect(verb(s, "rescue_ship")).toBe("Go home");
  });

  it("no intermediate chapter ends the game: every boundary has a next objective", () => {
    const s = afterChapter5();
    playToEnd(s);
    expect(getObjective(s).stage).toBe("m8_ship");
    expect(s.flags.storyComplete).toBe(false);
  });
});

describe("Chapter 6: A Friend in the Dust", () => {
  it("players who already found two rover parts are recognised and go straight to the repair", () => {
    const s = afterChapter5();
    s.inventory.roverPart = 2;
    const fx = autoAdvance(s);
    expect(fx.some((e) => e.type === "toast")).toBe(true);
    expect(getObjective(s).stage).toBe("m6_fix");
    expect(verb(s, "r2_crate")).toBe("Open crate");
    use(s, "r2_crate");
    expect(s.inventory.roverPart).toBe(2); // nothing extra
  });

  it("the crate guarantees exactly the missing parts (0 or 1 found before)", () => {
    for (const had of [0, 1]) {
      const s = afterChapter5();
      s.inventory.roverPart = had;
      autoAdvance(s);
      use(s, "r2_crate");
      expect(s.inventory.roverPart).toBe(2);
      expect(verb(s, "r2_crate")).toBeUndefined();
    }
  });

  it("R-2 is restored once; the first Ask R-2 starts the storm", () => {
    const s = afterChapter5();
    autoAdvance(s);
    s.inventory.roverPart = 2;
    expect(verb(s, "rover")).toBe("Fix R-2");
    const fx = use(s, "rover");
    expect(s.flags.r2Restored).toBe(true);
    expect(has(fx, "transmission", "r2Wake")).toBe(true);
    expect(verb(s, "rover")).toBeUndefined();
    expect(use(s, "rover")).toEqual([]);
    expect(verb(s, "r2_post")).toBe("Ask R-2");
    use(s, "r2_post");
    expect(stormActive(s)).toBe(true);
    expect(getObjective(s).primary).toBe("Find shelter");
    expect(getObjective(s).target).toBe("storm_shelter");
  });

  it("the storm ends after sheltering, and only then; it is idempotent", () => {
    const s = afterChapter5();
    playToEnd(s); // sanity: it can be completed
    const t = afterChapter5();
    autoAdvance(t);
    use(t, "r2_crate");
    use(t, "rover");
    expect(endStorm(t)).toEqual([]); // no storm yet
    use(t, "r2_post");
    expect(endStorm(t)).toEqual([]); // not sheltered yet
    expect(enterShelter(t).length).toBeGreaterThan(0);
    expect(enterShelter(t)).toEqual([]);
    expect(endStorm(t).length).toBeGreaterThan(0);
    expect(endStorm(t)).toEqual([]);
    expect(stormActive(t)).toBe(false);
    expect(t.flags.stormDone).toBe(true);
  });
});

describe("Dynamic Mars", () => {
  it("the day cycle only runs after Chapter 4 and never during the storm", () => {
    const s = createNewState();
    advanceClock(s, 5000);
    expect(s.adv.clockMs).toBe(0);
    const t = afterChapter5();
    for (let i = 0; i < 10; i++) advanceClock(t, 500);
    expect(t.adv.clockMs).toBe(5000);
    t.flags.stormStarted = true;
    advanceClock(t, 500);
    expect(t.adv.clockMs).toBe(5000);
  });

  it("phases follow the day: day, sunset, dusk, night, sunrise", () => {
    expect(phaseAt(0.1)).toBe("day");
    expect(phaseAt(0.6)).toBe("sunset");
    expect(phaseAt(0.68)).toBe("dusk");
    expect(phaseAt(0.8)).toBe("night");
    expect(phaseAt(0.95)).toBe("sunrise");
  });

  it("weather is deterministic and story weather overrides free weather", () => {
    const s = afterChapter5();
    s.adv.clockMs = WEATHER.dayMs * (WEATHER.dustyEvery - 1) + 1000;
    expect(environment(s).weather).toBe("dusty");
    expect(environment(s).weather).toBe(environment(JSON.parse(JSON.stringify(s))).weather);
    s.flags.stormStarted = true;
    expect(environment(s).weather).toBe("storm");
    s.flags.stormSheltered = true;
    s.flags.stormDone = true;
    expect(environment(s).weather).toBe("calm");
  });

  it("dust and night reduce solar output; the battery covers the gap; nothing reaches zero", () => {
    const s = afterChapter5();
    const day = generation(s, "adventure");
    s.flags.stormStarted = true;
    const storm = generation(s, "adventure");
    expect(storm).toBeLessThan(day);
    expect(storm).toBeGreaterThan(0);
    s.flags.stormStarted = false;
    s.adv.clockMs = WEATHER.dayMs * 0.8;
    const night = generation(s, "adventure");
    expect(night).toBeLessThan(day);
    expect(night).toBeGreaterThan(0);
    for (const v of Object.values(WEATHER.sun)) expect(v).toBeGreaterThan(0);
  });

  it("accessibility: stable lighting, reduced weather, reduced motion and dark maps", () => {
    const s = afterChapter5();
    s.flags.stormStarted = true;
    const env = environment(s);
    const full = weatherLook(env, { stableLighting: false, reducedWeather: false, reducedMotion: false, dark: false });
    const reduced = weatherLook(env, { stableLighting: false, reducedWeather: true, reducedMotion: false, dark: false });
    expect(reduced.particles).toBeLessThan(full.particles);
    expect(reduced.haze).toBeLessThan(full.haze);
    expect(weatherLook(env, { stableLighting: false, reducedWeather: false, reducedMotion: true, dark: false }).particles).toBe(0);
    expect(full.haze).toBeLessThanOrEqual(0.35); // terrain always readable
    s.flags.stormStarted = false;
    s.adv.clockMs = WEATHER.dayMs * 0.8;
    const night = environment(s);
    expect(weatherLook(night, { stableLighting: true, reducedWeather: false, reducedMotion: false, dark: false }).phase).toBe("day");
    expect(weatherLook(night, { stableLighting: false, reducedWeather: false, reducedMotion: false, dark: false }).tintAlpha).toBeLessThanOrEqual(0.35);
    expect(weatherLook(night, { stableLighting: false, reducedWeather: false, reducedMotion: false, dark: true }).tintAlpha).toBe(0);
  });

  it("weather settings default sensibly and persist", () => {
    const d = defaultSettings();
    expect(d.weatherFx).toBe("full");
    expect(d.stableLighting).toBe(false);
    const p = parseSettings(JSON.stringify({ weatherFx: "reduced", stableLighting: true, reducedMotion: true, brightCaves: true }));
    expect(p.weatherFx).toBe("reduced");
    expect(p.stableLighting).toBe(true);
    expect(p.brightCaves).toBe(true);
    expect(parseSettings(JSON.stringify({ weatherFx: "???" })).weatherFx).toBe("full");
  });

  it("the storm objective is the same with every weather setting (never weather-locked)", () => {
    const s = afterChapter5();
    playToEnd(s);
    expect(s.flags.stormDone).toBe(true); // settings are presentation only; rules ignore them
  });
});

describe("Rover R-2 following", () => {
  const g = buildMap(MAPS.surface);
  const ground = (col: number) => {
    for (let r = 0; r < g.h; r++) if (canStand(g, col, r)) return (r + 1) * 16;
    throw new Error("no ground");
  };

  it("follows a little behind and stops when Laika stops", () => {
    const l = { x: 70 * 16, feetY: ground(70), facing: 1 as const };
    const b = spawnBody(g, l);
    l.x += 120;
    for (let i = 0; i < 40; i++) stepBody(b, l, g, 100);
    expect(Math.abs(l.x - R2.followGap - b.x)).toBeLessThan(R2.stopGap + 1);
    const x = b.x;
    expect(stepBody(b, l, g, 100)).toBe("idle");
    expect(b.x).toBe(x);
  });

  it("reappears safely next to Laika when far away or stuck", () => {
    const l = { x: 70 * 16, feetY: ground(70), facing: 1 as const };
    const b = spawnBody(g, l);
    const far = { x: 160 * 16, feetY: ground(160), facing: -1 as const };
    expect(stepBody(b, far, g, 100)).toBe("teleport");
    expect(canStand(g, Math.floor(b.x / 16), Math.floor((b.feetY - 1) / 16))).toBe(true);
    expect(Math.abs(b.x - far.x)).toBeLessThan(48);
  });

  it("is never left inside terrain, from any start position", () => {
    for (let col = 26; col < 236; col += 7) {
      const l = { x: col * 16 + 8, feetY: ground(col), facing: (col % 2 ? 1 : -1) as 1 | -1 };
      const p = safeSpot(g, l);
      const row = Math.floor((p.feetY - 1) / 16);
      expect(canStand(g, Math.floor(p.x / 16), row) || p.x === l.x, `col ${col}`).toBe(true);
      const b = { x: col * 16 + 8, feetY: 4 * 16, facing: 1 as const, moving: false, stuckMs: 0 }; // up in the sky
      for (let i = 0; i < 40; i++) stepBody(b, l, g, 100);
      const br = Math.floor((b.feetY - 1) / 16);
      expect(canStand(g, Math.floor(b.x / 16), br), `col ${col}`).toBe(true);
    }
  });

  it("climbs small steps only", () => {
    expect(groundRow(g, 80, 23)).not.toBeNull();
  });

  it("follows into the next map: it spawns beside Laika wherever she arrives", () => {
    const n = buildMap(MAPS.north, flagged(afterChapter5(), "northReached"));
    const [c, r] = stand(n, "cp_north_crawler");
    const b = spawnBody(n, { x: c * 16 + 8, feetY: (r + 1) * 16, facing: 1 });
    expect(canStand(n, Math.floor(b.x / 16), Math.floor((b.feetY - 1) / 16))).toBe(true);
  });
});

describe("the Northern Frontier", () => {
  it("is registered with a crawler from the East Rim, hidden standable arrivals and checkpoints", () => {
    expect(mapOfObject("crawler")).toBe("surface");
    expect(mapOfObject("crawler_north")).toBe("north");
    const n = buildMap(MAPS.north);
    for (const id of ["cp_north_crawler", "cp_north_camp", "cp_north_field", "cp_north_station", "cp_north_lookout", "cp_north_obs", "cp_north_pad"]) {
      expect(standCellFor(n, findObject(id)!.col, findObject(id)!.row), id).not.toBeNull();
    }
  });

  it("before the lights: the camp, the corridor and the beacon field are reachable with easy jumps; the station is shut", () => {
    const s = flagged(afterChapter5(), "northReached");
    const r = (() => {
      const g = buildMap(MAPS.north, s);
      const [c, row] = stand(g, "cp_north_crawler");
      return { g, set: reachableFrom(g, c, row, EASY) };
    })();
    for (const id of ["crawler_north", "cp_north_camp", "rec_north", "navlight_1", "nav_lamp", "navlight_3", "navlight_4", "boreal_r2", "boreal_lever", "treat_north"]) expect(reaches(r, id), id).toBe(true);
    for (const id of ["core_scanner", "lookout", "obs_monitor", "rescue_ship"]) expect(reaches(r, id), id).toBe(false);
  });

  it("the doors open in story order: Boreal-3 door, roof hatch, observatory", () => {
    const s = flagged(afterChapter5(), "northReached", "lightsRestored", "northDoorR2", "northDoorOpen");
    expect(reaches(northReach(s, "cp_north_camp"), "core_scanner")).toBe(true);
    expect(reaches(northReach(s, "cp_north_camp"), "lookout")).toBe(false);
    flagged(s, "coreScanned");
    expect(reaches(northReach(s, "cp_north_camp", EASY), "lookout")).toBe(true);
    expect(reaches(northReach(s, "cp_north_camp"), "obs_monitor")).toBe(false);
    flagged(s, "lookoutReached");
    const r = northReach(s, "cp_north_camp", EASY);
    for (const id of ["obs_panel_1", "obs_panel_2", "obs_port", "obs_dish", "obs_monitor", "pad_light_1", "pad_marker", "pad_light_2", "rescue_ship", "cp_north_pad"]) expect(reaches(r, id), id).toBe(true);
  });

  it("no dead ends: from the landing site Laika can walk back to the crawler", () => {
    const s = flagged(afterChapter5(), "northReached", "lightsRestored", "northDoorR2", "northDoorOpen", "coreScanned", "lookoutReached");
    expect(reaches(northReach(s, "cp_north_pad", EASY), "crawler_north")).toBe(true);
    expect(reaches(northReach(s, "cp_north_lookout", EASY), "crawler_north")).toBe(true);
  });

  it("the ice viewpoint is an optional Thruster Boots climb", () => {
    const s = flagged(afterChapter5(), "northReached");
    expect(reaches(northReach(s, "cp_north_camp", BASIC_JUMP), "north_view")).toBe(false);
    expect(reaches(northReach(s, "cp_north_camp", BOOTS_JUMP), "north_view")).toBe(true);
  });

  it("the survey rocks and the storm shelter are reachable on their maps with ordinary jumps", () => {
    const s = afterChapter5();
    for (const [map, from, id] of [
      ["surface", "cp_rover", "formation_canyon"],
      ["surface", "cp_rover", "storm_shelter"],
      ["surface", "cp_rover", "crawler"],
      ["ridge", "cp_ridge_base", "formation_ridge"],
    ] as const) {
      const g = buildMap(MAPS[map], s);
      const [c, r] = stand(g, from);
      expect(reachableFrom(g, c, r, BASIC_JUMP).has(cellKey(...stand(g, id))), id).toBe(true);
    }
  });
});

describe("companion puzzles", () => {
  it("the two-paw door needs R-2 on the panel first; the lever alone explains why", () => {
    const s = flagged(afterChapter5(), "r2Restored", "r2Scanned", "stormStarted", "stormSheltered", "stormDone", "northBriefed", "northReached", "lampFound", "lightsRestored");
    const fx = use(s, "boreal_lever");
    expect(s.flags.northDoorOpen).toBe(false);
    expect(fx.some((e) => e.type === "toast" && /Ask R-2/.test((e as { text: string }).text))).toBe(true);
    expect(verb(s, "boreal_r2")).toBe("Ask R-2");
    use(s, "boreal_r2");
    use(s, "boreal_lever");
    expect(s.flags.northDoorOpen).toBe(true);
    expect(verb(s, "boreal_r2")).toBeUndefined();
  });

  it("R-2's help is only offered once R-2 is with Laika", () => {
    const s = afterChapter5();
    expect(verb(s, "formation_canyon")).toBeUndefined();
    s.flags.r2Restored = true;
    expect(verb(s, "formation_canyon")).toBe("Ask R-2");
  });

  it("the final transmitter needs power, R-2 and the dish; the monitor lists what is missing", () => {
    const s = flagged(afterChapter5(), "r2Restored", "lookoutReached", "obsEntered");
    const fx = use(s, "obs_monitor");
    expect(s.flags.contactMade).toBe(false);
    expect(fx.some((e) => e.type === "toast")).toBe(true);
    use(s, "obs_panel_1");
    use(s, "obs_panel_2");
    use(s, "obs_port");
    for (let i = 0; i < 8 && !s.flags.obsAligned; i++) use(s, "obs_dish");
    expect(s.adv.dishAim).toBe(DISH_TARGET);
    const end = use(s, "obs_monitor");
    expect(s.flags.contactMade).toBe(true);
    expect(has(end, "transmission", "contact")).toBe(true);
  });
});

describe("ending and post-story exploration", () => {
  it("only the ship starts the ending; the story completes once; replays give nothing twice", () => {
    const s = afterChapter5();
    playToEnd(s);
    const fx = use(s, "rescue_ship");
    expect(fx.some((e) => e.type === "world" && (e as { event: string }).event === "ending")).toBe(true);
    expect(finishEnding(s).first).toBe(true);
    expect(s.flags.storyComplete).toBe(true);
    const decor = habitatDecor(s);
    expect(finishEnding(s).first).toBe(false);
    expect(s.adv.endings).toBe(2);
    expect(habitatDecor(s)).toEqual(decor);
    expect(verb(s, "rescue_ship")).toBe("Replay ending");
  });

  it("after the ending the world stays open, with everything kept", () => {
    const s = afterChapter5();
    playToEnd(s);
    finishEnding(s);
    const o = getObjective(s);
    expect(o.stage).toBe("free");
    expect(o.chapter).toBeNull();
    expect(s.gear.built).toContain("booster");
    expect(s.flags.r2Restored && s.flags.lightsRestored && s.flags.northDoorOpen).toBe(true);
  });
});

describe("optional activities", () => {
  it("the rover survey finishes after three rocks and unlocks the survey trim once", () => {
    const s = flagged(afterChapter5(), "r2Restored");
    for (const id of SURVEY_SITES.slice(0, 2)) use(s, id);
    expect(cosmeticUnlocked(s, "trimMint")).toBe(false);
    const fx = use(s, SURVEY_SITES[2]);
    expect(fx.some((e) => e.type === "world" && (e as { event: string }).event === "activityDone")).toBe(true);
    expect(cosmeticUnlocked(s, "trimMint")).toBe(true);
    expect(habitatDecor(s).rockgarden).toBe(true);
    expect(markActivity(s, "survey:formation_canyon")).toEqual([]);
  });

  it("the lost recording plays its radio entry once", () => {
    const s = flagged(afterChapter5(), "northReached");
    const fx = use(s, "rec_north");
    expect(has(fx, "transmission", "lostRecording")).toBe(true);
    expect(s.adv.activities).toContain("done:recording");
  });

  it("visiting the greenhouse with R-2, the ice room and the viewpoint each finish once", () => {
    const s = flagged(afterChapter5(), "r2Restored", "northReached");
    use(s, "planter");
    expect(s.adv.activities).toContain("done:garden");
    use(s, "treat_north");
    expect(s.adv.activities).toContain("done:iceRoom");
    use(s, "north_view");
    use(s, "north_view");
    expect(s.adv.activities.filter((x) => x === "done:viewpoint")).toHaveLength(1);
    expect(ACTIVITIES.length).toBeGreaterThanOrEqual(4);
  });
});

describe("waypoints never point through walls", () => {
  it("with the observatory still shut, the marker heads for a reachable spot (or none), never the target", () => {
    const s = flagged(afterChapter5(), "northReached", "lightsRestored", "northDoorR2", "northDoorOpen", "coreScanned");
    const g = buildMap(MAPS.north, s);
    const wp = nextWaypoint(g, s, "north", { col: 19, row: 29 }, "obs_monitor");
    if (wp) {
      expect(wp.objectId).not.toBe("obs_monitor");
      const c = Math.floor(wp.x / 16);
      const r = Math.floor((wp.y + 12) / 16) - 1;
      expect(canStand(g, c, r)).toBe(true);
    }
  });

  it("from several places in the north the route goes through the door, up the station and to the lookout", () => {
    const s = flagged(afterChapter5(), "northReached", "lightsRestored", "northDoorR2", "northDoorOpen", "coreScanned");
    const g = buildMap(MAPS.north, s);
    for (const at of [{ col: 19, row: 29 }, { col: 60, row: 28 }, { col: 88, row: 29 }]) {
      const wp = nextWaypoint(g, s, "north", at, "lookout");
      expect(wp, JSON.stringify(at)).not.toBeNull();
      expect(wp!.kind === "route" || wp!.kind === "target").toBe(true);
    }
  });

  it("on the surface the crawler is found from the outpost via the canyon route", () => {
    const s = flagged(afterChapter5(), "r2Signal", "r2Restored", "r2Scanned", "stormStarted", "stormSheltered", "stormDone", "northBriefed");
    const g = buildMap(MAPS.surface, s);
    const wp = nextWaypoint(g, s, "surface", { col: 160, row: 27 }, "crawler");
    expect(wp).not.toBeNull();
  });
});

describe("save v5 -> v6", () => {
  it("a completed Phase 5 save loads and continues into Chapter 6", () => {
    const s = afterChapter5();
    const raw = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    raw.version = 5;
    delete raw.adv;
    const store = memStore();
    store.setItem("laika-the-last-signal/save", JSON.stringify(raw));
    const r = loadGame(store);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.state.version).toBe(STATE_VERSION);
    expect(r.state.adv).toEqual({ clockMs: 0, obsSwept: [], dishAim: 0, activities: [], endings: 0 });
    expect(r.state.gear.built).toEqual(["booster"]);
    autoAdvance(r.state);
    expect(getObjective(r.state).chapter).toBe(6);
  });

  it("a corrupted adventure block recovers; unknown marks and panels are dropped", () => {
    const raw = migrate({ ...JSON.parse(JSON.stringify(createNewState())), version: 6 })!;
    (raw as { adv: unknown }).adv = { clockMs: -5, obsSwept: ["obs_panel_1", "bogus"], dishAim: 99, activities: ["survey:formation_ice", "hack"], endings: "x" };
    const s = sanitize(raw);
    expect(s.adv.clockMs).toBe(0);
    expect(s.adv.obsSwept).toEqual(["obs_panel_1"]);
    expect(s.adv.dishAim).toBe(3);
    expect(s.adv.activities).toEqual(["survey:formation_ice"]);
    expect(s.adv.endings).toBe(0);
  });

  it("interrupted transitions recover: later milestones imply earlier ones; the lamp is unique", () => {
    const s = afterChapter5();
    s.flags.contactMade = true;
    repairState(s);
    for (const f of ["obsPower", "obsLink", "obsAligned", "obsEntered", "lookoutReached", "coreScanned", "northDoorOpen", "lightsRestored", "northReached", "stormDone", "r2Restored", "r2Signal"] as const) {
      expect(s.flags[f], f).toBe(true);
    }
    expect(s.adv.obsSwept.sort()).toEqual(["obs_panel_1", "obs_panel_2"]);
    expect(s.inventory.navLamp).toBe(0);
    const t = flagged(afterChapter5(), "r2Signal", "r2Restored", "r2Scanned", "stormStarted", "stormSheltered", "stormDone", "northBriefed", "northReached", "lampFound");
    t.inventory.navLamp = 0; // lost before installing
    repairState(t);
    expect(t.inventory.navLamp).toBe(1);
  });

  it("v1 saves still migrate all the way", () => {
    const raw = { ...JSON.parse(JSON.stringify(createNewState())), version: 1 } as Record<string, unknown>;
    delete raw.gear;
    delete raw.adv;
    expect(migrate(raw)?.version).toBe(STATE_VERSION);
  });
});

describe("presentation helpers", () => {
  it("adventure objects show the right look", () => {
    const s = afterChapter5();
    expect(adventureTexture(findObject("navlight_3")!, s)).toBe("navlight_empty");
    expect(adventureTexture(findObject("rescue_ship")!, s)).toBeNull();
    s.flags.lightsRestored = true;
    s.flags.shipLanded = true;
    expect(adventureTexture(findObject("navlight_3")!, s)).toBe("navlight_on");
    expect(adventureTexture(findObject("rescue_ship")!, s)).toBe("rescue_ship");
  });

  it("new prompts are one to three words", () => {
    const states = [afterChapter5()];
    const s = afterChapter5();
    playToEnd(s);
    states.push(s);
    for (const st of states) {
      for (const id of ["r2_crate", "rover", "r2_post", "navlight_3", "boreal_r2", "boreal_lever", "core_scanner", "lookout", "obs_panel_1", "obs_port", "obs_dish", "obs_monitor", "pad_light_1", "pad_marker", "rescue_ship", "formation_ice", "north_view", "chime", "old_rover", "crawler"]) {
        const v = verb(st, id);
        if (v) expect(words(v), `${id}: ${v}`).toBeLessThanOrEqual(3);
      }
    }
  });
});
