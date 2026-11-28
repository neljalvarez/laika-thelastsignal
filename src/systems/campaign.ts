/**
 * Phase 6: Chapters 6-8 (A Friend in the Dust, Where the Lights Go North, The Last Signal), the
 * companion's contextual abilities and the optional activities. Pure rules: interactions return
 * Effect[] like every other system and are checked FIRST by systems/interactions.ts.
 *
 * R-2's abilities are contextual: near an object it can help with, the prompt simply says
 * "Ask R-2" and R-2 does the right thing (scan, hold a panel, link up). No command wheel.
 */
import { ACTIVITIES, SURVEY_SITES } from "../data/activities";
import { DISH_ARROWS, DISH_TARGET, OBS_PANELS } from "../data/companion";
import type { WorldObject } from "../data/world";
import type { Effect, Interaction, InteractionContext } from "./effects";
import { count } from "./inventory";
import type { GameState } from "./state";

const PAD_LIGHTS = ["pad_light_1", "pad_light_2"];

export function r2Here(s: GameState): boolean {
  return s.flags.r2Restored;
}

function mark(s: GameState, m: string): boolean {
  if (s.adv.activities.includes(m)) return false;
  s.adv.activities.push(m);
  return true;
}

export function activityDone(s: GameState, id: string): boolean {
  return s.adv.activities.includes(`done:${id}`);
}

/** Records a progress mark; finishing an activity gives its reward once. */
export function markActivity(s: GameState, m: string): Effect[] {
  if (!mark(s, m)) return [];
  const fx: Effect[] = [];
  for (const a of ACTIVITIES) {
    if (!a.marks.includes(m) || activityDone(s, a.id)) continue;
    if (a.marks.every((x) => s.adv.activities.includes(x))) {
      mark(s, `done:${a.id}`);
      fx.push({ type: "world", event: "activityDone", objectId: a.id });
    }
  }
  fx.push({ type: "save" });
  return fx;
}

const padLit = (s: GameState, id: string) => s.seen.includes(`pad:${id}`);

// ---------------------------------------------------------------------------
// Interactions
// ---------------------------------------------------------------------------

/** undefined = not a Phase 6 object (fall through to the older rules). null = nothing to do now. */
export function phase6Interaction(o: WorldObject, s: GameState, _ctx: InteractionContext): Interaction | null | undefined {
  const f = s.flags;
  if (o.id === "rover" && f.r2Signal) {
    if (f.r2Restored) return null;
    return count(s, "roverPart") >= 2 ? { verb: "Fix R-2" } : { verb: "Check R-2", detail: "Needs 2 rover parts" };
  }
  if (o.kind !== "adventure") return undefined;
  const ask = (ready: boolean, why: string): Interaction | null => (!r2Here(s) ? null : ready ? { verb: "Ask R-2" } : { verb: "Ask R-2", detail: why });
  switch (o.p6) {
    case "r2Crate":
      return f.r2Signal && !f.r2Restored && !s.seen.includes("took:r2_crate") ? { verb: "Open crate" } : null;
    case "r2Post":
      if (!f.r2Restored) return { verb: "Read" };
      return f.r2Scanned ? { verb: "Read" } : { verb: "Ask R-2" };
    case "shelterSign":
      return { verb: "Read" };
    case "navLight":
      if (o.id !== "navlight_3" || f.lightsRestored) return null;
      return count(s, "navLamp") > 0 ? { verb: "Fit lamp" } : { verb: "Dark light", detail: "Its lamp is missing" };
    case "r2Panel":
      if (f.northDoorOpen || f.northDoorR2) return null;
      return ask(f.lightsRestored, "No power yet");
    case "doorLever":
      return f.northDoorOpen ? null : { verb: "Pull lever", detail: f.northDoorR2 ? undefined : "Needs two paws" };
    case "coreScanner":
      if (f.coreScanned) return { verb: "Read", detail: "Scanned" };
      return ask(f.northDoorOpen, "");
    case "lookout":
      return f.coreScanned ? { verb: "Look north" } : null;
    case "obsPanel":
      if (!f.obsEntered || s.adv.obsSwept.includes(o.id)) return null;
      return { verb: "Sweep" };
    case "obsPort":
      if (!f.obsEntered || f.obsLink) return null;
      return ask(f.obsPower, "No power yet");
    case "obsDish":
      if (!f.obsEntered || f.obsAligned) return null;
      return f.obsPower ? { verb: "Turn dish", detail: `${DISH_ARROWS[s.adv.dishAim]} · plaque ${DISH_ARROWS[DISH_TARGET]}` } : { verb: "Turn dish", detail: "No power yet" };
    case "obsMonitor":
      if (!f.obsEntered) return null;
      if (f.contactMade) return { verb: "Listen" };
      return { verb: "Send signal", detail: f.obsPower && f.obsLink && f.obsAligned ? undefined : finalChecklist(s) };
    case "padLight":
      return f.contactMade && !padLit(s, o.id) ? { verb: "Light up" } : null;
    case "padMarker":
      return f.contactMade && !f.markerCleared ? { verb: "Sweep marker" } : null;
    case "rescueShip":
      if (!f.shipLanded) return null;
      return { verb: f.storyComplete ? "Replay ending" : "Go home" };
    case "formation":
      if (s.adv.activities.includes(`survey:${o.id}`)) return null;
      return r2Here(s) ? { verb: "Ask R-2", detail: "Survey" } : null;
    case "viewpoint":
      return { verb: "Look" };
    case "chime":
      return { verb: "Bark" };
    case "oldRover":
      return { verb: "Read" };
    default:
      return null;
  }
}

function finalChecklist(s: GameState): string {
  const f = s.flags;
  return `Power ${f.obsPower ? "✔" : "·"} R-2 ${f.obsLink ? "✔" : "·"} Dish ${f.obsAligned ? "✔" : "·"}`;
}

export function performPhase6(o: WorldObject, s: GameState, ctx: InteractionContext): Effect[] | undefined {
  const it = phase6Interaction(o, s, ctx);
  if (it === undefined) return undefined;
  const fx: Effect[] = [];
  if (it === null) return fx;
  const f = s.flags;
  const r2 = (event: "r2Scan" | "r2Hold" | "r2Link", then: Effect[]) => [{ type: "world", event, objectId: o.id } as Effect, ...then];

  if (o.id === "rover") {
    if (count(s, "roverPart") < 2) {
      fx.push({ type: "anim", name: "interact" }, { type: "toast", text: "Needs 2 rover parts", tone: "info" });
      return fx;
    }
    f.r2Restored = true;
    fx.push(
      { type: "anim", name: "repair" },
      { type: "world", event: "r2Restored", objectId: o.id },
      { type: "transmission", id: "r2Wake" },
      { type: "toast", text: "R-2 restored!", tone: "good" },
      { type: "save" },
    );
    return fx;
  }

  switch (o.p6) {
    case "r2Crate": {
      s.seen.push("took:r2_crate");
      const need = Math.max(0, 2 - count(s, "roverPart"));
      if (need > 0) {
        s.inventory.roverPart += need;
        fx.push({ type: "item", item: "roverPart", objectId: o.id, amount: need });
      } else fx.push({ type: "toast", text: "Spare bolts. You have the parts!" });
      fx.push({ type: "anim", name: "interact" }, { type: "save" });
      return fx;
    }
    case "r2Post":
      if (f.r2Restored && !f.r2Scanned) {
        f.r2Scanned = true;
        f.stormStarted = true;
        return r2("r2Scan", [{ type: "transmission", id: "stormWarn" }, { type: "world", event: "stormStart", objectId: o.id }, { type: "save" }]);
      }
      fx.push({ type: "read", title: "R-2 DATA POST", lines: ["Search rover R-2: home dock.", "Route north: expedition crawler, East Rim."] });
      return fx;
    case "shelterSign":
      fx.push({ type: "read", title: "STORM SHELTER", lines: ["Survey tunnel 4.", "Safe from dust storms."] });
      return fx;
    case "navLight":
      fx.push({ type: "anim", name: "repair" });
      if (count(s, "navLamp") > 0) {
        s.inventory.navLamp = 0;
        f.lightsRestored = true;
        fx.push({ type: "world", event: "lightsOn", objectId: o.id }, { type: "transmission", id: "lightsOn" }, { type: "save" });
      } else fx.push({ type: "toast", text: "Sniff for its lamp", tone: "info" });
      return fx;
    case "r2Panel":
      if (!f.lightsRestored) {
        fx.push({ type: "toast", text: "No power yet", tone: "warn" });
        return fx;
      }
      f.northDoorR2 = true;
      return r2("r2Hold", [{ type: "toast", text: "R-2 holds it! Pull the lever" }, { type: "save" }]);
    case "doorLever":
      fx.push({ type: "anim", name: "interact" });
      if (!f.lightsRestored) fx.push({ type: "toast", text: "No power yet", tone: "warn" });
      else if (!f.northDoorR2) fx.push({ type: "sound", name: "error" }, { type: "toast", text: "Needs two paws. Ask R-2!", tone: "info" });
      else {
        f.northDoorOpen = true;
        fx.push({ type: "world", event: "borealOpen", objectId: o.id }, { type: "toast", text: "Door open!", tone: "good" }, { type: "save" });
      }
      return fx;
    case "coreScanner":
      if (f.coreScanned) {
        fx.push({ type: "read", title: "CORE SCANNER", lines: ["Ice layers: thousands of years.", "Search log: still listening."] });
        return fx;
      }
      f.coreScanned = true;
      return r2("r2Scan", [{ type: "transmission", id: "coreScan" }, { type: "world", event: "roofOpen", objectId: o.id }, { type: "save" }]);
    case "lookout":
      fx.push({ type: "anim", name: "celebrate" });
      if (!f.lookoutReached) {
        f.lookoutReached = true;
        fx.push({ type: "focus", objectId: "obs_monitor" }, { type: "world", event: "lookout", objectId: o.id }, { type: "transmission", id: "lookout" }, { type: "save" });
      }
      return fx;
    case "obsPanel":
      s.adv.obsSwept.push(o.id);
      fx.push({ type: "anim", name: "sweep" }, { type: "world", event: "panelClean", objectId: o.id });
      if (OBS_PANELS.every((p) => s.adv.obsSwept.includes(p))) {
        f.obsPower = true;
        fx.push({ type: "world", event: "obsPower", objectId: o.id }, { type: "toast", text: "Power on!", tone: "good" });
      }
      fx.push({ type: "save" });
      return fx;
    case "obsPort":
      if (!f.obsPower) {
        fx.push({ type: "toast", text: "No power yet", tone: "warn" });
        return fx;
      }
      f.obsLink = true;
      return r2("r2Link", [{ type: "toast", text: "R-2 linked!", tone: "good" }, { type: "save" }]);
    case "obsDish":
      fx.push({ type: "anim", name: "interact" });
      if (!f.obsPower) {
        fx.push({ type: "toast", text: "No power yet", tone: "warn" });
        return fx;
      }
      s.adv.dishAim = (s.adv.dishAim + 1) % DISH_ARROWS.length;
      fx.push({ type: "world", event: "dishTurn", objectId: o.id });
      if (s.adv.dishAim === DISH_TARGET) {
        f.obsAligned = true;
        fx.push({ type: "world", event: "dishAligned", objectId: o.id }, { type: "toast", text: "Dish aligned!", tone: "good" });
      }
      fx.push({ type: "save" });
      return fx;
    case "obsMonitor":
      fx.push({ type: "anim", name: "interact" });
      if (f.contactMade) {
        fx.push({ type: "transmission", id: "contact" });
        return fx;
      }
      if (!(f.obsPower && f.obsLink && f.obsAligned)) {
        fx.push({ type: "toast", text: finalChecklist(s), tone: "info" });
        return fx;
      }
      f.contactMade = true;
      fx.push({ type: "world", event: "contact", objectId: o.id }, { type: "transmission", id: "contact" }, { type: "save" });
      return fx;
    case "padLight":
      s.seen.push(`pad:${o.id}`);
      fx.push({ type: "anim", name: "interact" }, { type: "world", event: "padLight", objectId: o.id });
      if (PAD_LIGHTS.every((p) => padLit(s, p))) f.padLights = true;
      return [...fx, ...landingCheck(s), { type: "save" }];
    case "padMarker":
      f.markerCleared = true;
      fx.push({ type: "anim", name: "sweep" }, { type: "world", event: "padMarker", objectId: o.id });
      return [...fx, ...landingCheck(s), { type: "save" }];
    case "rescueShip":
      fx.push({ type: "world", event: "ending", objectId: o.id });
      return fx;
    case "formation": {
      fx.push({ type: "world", event: "r2Scan", objectId: o.id }, { type: "toast", text: "Rock surveyed!", tone: "good" });
      return [...fx, ...markActivity(s, `survey:${o.id}`)];
    }
    case "viewpoint":
      fx.push({ type: "anim", name: "celebrate" }, { type: "world", event: "viewpoint", objectId: o.id });
      if (!s.adv.activities.includes("found:viewpoint")) fx.push({ type: "toast", text: "What a view!", tone: "good" });
      return [...fx, ...markActivity(s, "found:viewpoint")];
    case "chime":
      fx.push({ type: "anim", name: "bark" }, { type: "sound", name: "woof" }, { type: "world", event: "chime", objectId: o.id });
      return fx;
    case "oldRover":
      fx.push({ type: "read", title: "ROVER MK-0", lines: ["HELLO. I AM ALSO LOST.", "...JUST KIDDING. GOOD DOG.", "BATTERY: 1%. STILL WAVING."] });
      if (r2Here(s)) fx.push({ type: "world", event: "r2React", objectId: o.id });
      return fx;
    default:
      return fx;
  }
}

/** Both pad lights on and the marker clean: the ship comes down. */
function landingCheck(s: GameState): Effect[] {
  const f = s.flags;
  if (!f.padLights || !f.markerCleared || f.shipLanded) return [];
  f.shipLanded = true;
  return [{ type: "transmission", id: "landing" }, { type: "world", event: "shipLanding", objectId: "rescue_ship" }];
}

/** Runs after every interaction: optional activities that ride on older objects. */
export function afterInteraction(o: WorldObject, s: GameState): Effect[] {
  const fx: Effect[] = [];
  if (o.id === "treat_north" && s.collected.includes(o.id)) fx.push(...markActivity(s, "found:iceRoom"));
  if (o.id === "rec_north" && s.collected.includes(o.id) && !s.adv.activities.includes("found:recording")) {
    fx.push({ type: "transmission", id: "lostRecording" }, ...markActivity(s, "found:recording"));
  }
  if (o.id === "planter" && r2Here(s) && s.flags.seedsPlanted && !s.adv.activities.includes("found:garden")) {
    fx.push({ type: "world", event: "garden", objectId: o.id }, { type: "toast", text: "R-2 loves the plants!", tone: "good" }, ...markActivity(s, "found:garden"));
  }
  return fx;
}

// ---------------------------------------------------------------------------
// Story beats that happen by themselves (called from chapters.autoAdvance and the scene)
// ---------------------------------------------------------------------------

export function startChapter6(s: GameState): Effect[] {
  if (!s.flags.m5Complete || s.flags.r2Signal) return [];
  s.flags.r2Signal = true;
  const fx: Effect[] = [{ type: "transmission", id: "r2Signal" }, { type: "world", event: "r2Signal" }, { type: "save" }];
  // Players who already found R-2's lost parts are recognised (and need nothing more).
  if (count(s, "roverPart") >= 2) fx.push({ type: "toast", text: "You have R-2's parts!", tone: "good" });
  return fx;
}

/** Laika and R-2 are inside the storm shelter. */
export function enterShelter(s: GameState): Effect[] {
  if (!s.flags.stormStarted || s.flags.stormDone || s.flags.stormSheltered) return [];
  s.flags.stormSheltered = true;
  return [{ type: "world", event: "sheltered" }, { type: "toast", text: "Safe! Rest a moment", tone: "good" }, { type: "save" }];
}

/** The storm passes (after a short rest in the shelter). */
export function endStorm(s: GameState): Effect[] {
  if (!s.flags.stormSheltered || s.flags.stormDone) return [];
  s.flags.stormDone = true;
  return [{ type: "world", event: "stormEnd" }, { type: "transmission", id: "stormOver" }, { type: "save" }];
}

export function startChapter7(s: GameState): Effect[] {
  if (!s.flags.stormDone || s.flags.northBriefed) return [];
  s.flags.northBriefed = true;
  return [{ type: "toast", text: "Follow the northern lights", tone: "good" }, { type: "save" }];
}

export function arriveNorth(s: GameState): Effect[] {
  if (!s.flags.northReached || s.seen.includes("north:arrive")) return [];
  s.seen.push("north:arrive");
  return [{ type: "transmission", id: "northArrive" }, { type: "save" }];
}

/** Laika steps inside the observatory for the first time (Chapter 8 begins in earnest). */
export function enterObservatory(s: GameState): Effect[] {
  if (!s.flags.lookoutReached || s.flags.obsEntered) return [];
  s.flags.obsEntered = true;
  return [{ type: "transmission", id: "obsArchive" }, { type: "save" }];
}

/**
 * The ending was watched. The story is complete; rewards (souvenirs) are derived from the flag, so
 * watching it again gives nothing twice.
 */
export function finishEnding(s: GameState): { first: boolean } {
  const first = !s.flags.storyComplete;
  s.flags.storyComplete = true;
  s.adv.endings += 1;
  return { first };
}

export function surveyProgress(s: GameState): number {
  return SURVEY_SITES.filter((id) => s.adv.activities.includes(`survey:${id}`)).length;
}
