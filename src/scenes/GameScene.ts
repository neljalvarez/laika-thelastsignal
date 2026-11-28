/**
 * The adventure. Owns the simulation state and wires the pieces together:
 * input -> Player (movement) -> interactions (pure rules) -> effects (presentation) -> HUD.
 *
 * Phase 2: Mission 00 (an isolated TutorialState on the ship's upper deck), the scanner's
 * tracking mode, adaptive hints, Bark, the custom camera and Laika's personality context.
 */
import Phaser from "phaser";
import { SNIFF_COOLDOWN_MS, SNIFF_RADIUS, SNIFF_REVEAL_RADIUS, TILE } from "../config/constants";
import { svc, updateSettings } from "../app";
import { ITEMS } from "../data/items";
import { TIPS, TRANSMISSIONS } from "../data/story";
import { stageDef, type PromptContext, type TutorialStageId } from "../data/tutorial";
import { BRIDGE_TILES, HATCH_TILES, objectPos, PRACTICE_IDS, SPAWN, STATION_DOOR_TILES, T, TUTORIAL_EXIT_ROW, TUTORIAL_SPAWN, type WorldObject } from "../data/world";
import { connectionById, findObject, MAPS, mapOfObject, type MapDef, type MapId } from "../data/regions/registry";
import { Lighting } from "../game/Lighting";
import { discover, routeTo } from "../systems/regions";
import { WorldMapUI } from "../ui/WorldMapUI";
import { CameraController } from "../game/CameraController";
import { ObjectsView } from "../game/ObjectsView";
import { Player } from "../game/Player";
import { SniffFx } from "../game/SniffFx";
import { DEPTH, WorldView } from "../game/WorldView";
import { createHints, createStruggle, recordJump, requestHint, updateHints, type HintState, type StruggleState } from "../systems/hints";
import { barkEffects, costText, getInteraction, performInteraction, type Effect, type Interaction, type WorldEvent } from "../systems/interactions";
import { getObjective } from "../systems/mission";
import { deleteSave, saveGame } from "../systems/save";
import { keyLabel, REMAPPABLE, type Action, type Settings } from "../systems/settings";
import { detect, signalLevel, sniffTargets, trend, type SignalLevel } from "../systems/sniff";
import { createNewState, isPowered, type GameState } from "../systems/state";
import { createTutorial, getPracticeInteraction, performPracticeInteraction, tutorialEvent, type TutorialState } from "../systems/tutorial";
import { buildMap, buildWorld } from "../systems/worldBuilder";
import { TutorialUI } from "../ui/TutorialUI";
// ---- Phase 4 ----
import { BaseView } from "../game/BaseView";
import { OPTIONAL_SYSTEMS, type OptionalSystem, type SurvivalMode } from "../data/engineering";
import { scienceEntry, type ScienceCategory } from "../data/science";
import { clampEng, computePower, EngineClock, STAGE_NAMES, stepEngineering, type EngineEvent, type PowerStatus } from "../systems/engineering";
import { completeMission04, lightsOutReady, markReturned, setAllocation, startLightsOut } from "../systems/facilities";
import { airJumpLimit, airJumpUse, canUse, scanRadiusFactor, spend, suitActive, suitMaxOf, SuitReserve } from "../systems/survival";
import { BaseHud, baseStatusCard, distributionCard, scienceCard } from "../ui/BaseUI";
// ---- Phase 5 ----
import { autoAdvance, chapter } from "../systems/chapters";
import { craft, lookOf, revealRadiusFactor, sniffRadiusFactor, headlampFactor, toggleCosmetic } from "../systems/crafting";
import { nextWaypoint, type Waypoint } from "../systems/waypoints";
import type { WorldGrid } from "../systems/worldBuilder";
import { ensureLaikaLook } from "../art/registerTextures";
import { workbenchCard } from "../ui/CraftingUI";
import { EQUIPMENT, type EquipmentId } from "../data/equipment";
import { workbenchCards } from "../systems/crafting";
import { journalCard, type JournalTab } from "../ui/JournalUI";
// ---- Phase 6 ----
import { CompanionView } from "../game/CompanionView";
import { WeatherView } from "../game/WeatherView";
import { NORTH_INTERIORS } from "../data/regions/northernFrontier";
import { WEATHER } from "../data/weather";
import { ACTIVITIES } from "../data/activities";
import { endStorm, enterObservatory, enterShelter } from "../systems/campaign";
import { ReactionGate } from "../systems/companion";
import { advanceClock, environment, stormActive, weatherLook } from "../systems/weather";

type MenuMode = "none" | "pause" | "settings" | "confirm" | "complete" | "controls" | "map" | "base";

/** Global lookup that never fails (falls back to the ship's checkpoint). */
const objectById = (id: string): WorldObject | undefined => findObject(id);

export interface GameSceneData {
  state: GameState;
  isNew: boolean;
  /** Start a Mission 00 replay right away (from the title screen). */
  replayTutorial?: boolean;
  /** Phase 3: arriving through a connection (lift, gate, cable car). */
  arrival?: string;
  facing?: 1 | -1;
}

let mapUI: WorldMapUI | null = null;
function worldMapUI(): WorldMapUI {
  if (!mapUI) mapUI = new WorldMapUI(svc().ui.root);
  return mapUI;
}

let tutUI: TutorialUI | null = null;
function tutorialUI(): TutorialUI {
  if (!tutUI) tutUI = new TutorialUI(svc().ui.root);
  return tutUI;
}

let baseHudEl: BaseHud | null = null;
function baseHud(): BaseHud {
  if (!baseHudEl) {
    baseHudEl = new BaseHud();
    svc().ui.mountHud(baseHudEl.el);
  }
  return baseHudEl;
}

const CRATE_LEFT_X = 11 * TILE;
const UPPER_DECK_FLOOR_Y = 14 * TILE;

export class GameScene extends Phaser.Scene {
  state!: GameState;
  private isNew = false;
  private replayOnStart = false;
  private world!: WorldView;
  private objects!: ObjectsView;
  player!: Player;
  private sniffFx!: SniffFx;
  private camCtl!: CameraController;
  private guide!: Phaser.GameObjects.Image;
  /** Mission 00 state (isolated from the campaign). null = playing the campaign. */
  tutorial: TutorialState | null = null;
  private tutorialReturn: { x: number; y: number } | null = null;
  private tutStageMs = 0;
  private tutHintShown = false;
  private jumpFromX: number | null = null;
  private wakeTimers: Phaser.Time.TimerEvent[] = [];
  private lastX = 0;
  private hints: HintState = createHints();
  private struggle: StruggleState = createStruggle();
  private tracking: { until: number; lastDist: number | null; lastTrendAt: number; trend: "warmer" | "colder" | "steady"; nextPing: number; found: boolean; radius: number } | null = null;
  private target: { o: WorldObject; i: Interaction } | null = null;
  private promptKey = "";
  private regionId = "";
  private regionsShown = new Set<string>();
  private ambienceKey = "";
  private objectiveKey = "";
  private menu: MenuMode = "none";
  private lockedUntil = 0;
  private lastSave = 0;
  private lastSniff = -9999;
  private lastInputAt = 0;
  private stuckFrames = 0;
  private readFrom: { x: number; y: number } | null = null;
  private used = new Set<string>();
  private sniffOfflineToastAt = -99999;
  /** Phase 3: the map Laika is in, its lighting, and travel state. */
  mapDef: MapDef = MAPS.surface;
  private lighting: Lighting | null = null;
  private transitioning = false;
  private arrival: string | undefined;
  private arrivalFacing: 1 | -1 = 1;
  private discoverAt = 0;
  private settingsListener = (s: Settings) => this.onSettings(s);
  // ---- Phase 4: engineering simulation, suit energy and base visuals ----
  private engClock = new EngineClock();
  private reserve = new SuitReserve();
  private baseView: BaseView | null = null;
  private power!: PowerStatus;
  private animFrame: 0 | 1 = 0;
  private engSteps = 0;
  private baseDetailed = false;
  private sciCategory: ScienceCategory = "geology";
  private sciOpen: string | null = null;
  private lightsOutAt = 0;
  private finaleAt = 0;
  private lowSuitWarnAt = -99999;
  // ---- Phase 5: chapters, guidance, auto-advance ----
  private lastChapter: number | null | undefined = undefined;
  private lastTransClosedAt = -99999;
  private grid!: WorldGrid;
  private wp: Waypoint | null = null;
  // Phase 6
  private companion: CompanionView | null = null;
  private weatherView: WeatherView | null = null;
  private envAt = 0;
  private r2Gate = new ReactionGate();
  private shelteredAt = 0;
  private endingStarted = false;
  private wpAt = 0;
  private wpMarker!: Phaser.GameObjects.Image;
  /** A destination picked on the map (guidance only; never skips a requirement). */
  customTarget: string | null = null;
  private askGuideUntil = 0;
  private suitShownUntil = 0;
  private visibilityListener = () => {
    if (document.hidden && this.menu === "none" && !svc().ui.transmissionOpen) this.openPause();
    if (document.hidden) this.save();
  };

  constructor() {
    super("game");
  }

  init(data: GameSceneData): void {
    this.state = data.state;
    this.isNew = data.isNew;
    this.replayOnStart = !!data.replayTutorial;
    this.arrival = data.arrival;
    this.arrivalFacing = data.facing ?? 1;
    this.transitioning = false;
    this.lighting = null;
    this.discoverAt = 0;
    this.menu = "none";
    this.regionsShown.clear();
    this.regionId = "";
    this.ambienceKey = "";
    this.objectiveKey = "";
    this.target = null;
    this.promptKey = "";
    this.tutorial = null;
    this.tutorialReturn = null;
    this.tracking = null;
    this.hints = createHints();
    this.struggle = createStruggle();
    this.used.clear();
  }

  create(): void {
    const { ui, audio, input, settings } = svc();
    this.tutorial = this.state.tutorial.status === "active" ? createTutorial("first", this.state.tutorial.stage) : null;
    // The map is wherever the current checkpoint is (lifts save the arrival checkpoint first).
    const mapId: MapId = this.tutorial || this.isNew ? "surface" : (mapOfObject(this.state.checkpoint) ?? "surface");
    this.mapDef = MAPS[mapId];
    if (this.replayOnStart && mapId !== "surface") this.replayOnStart = false; // Mission 00 lives on the ship
    const grid = mapId === "surface" ? buildWorld() : buildMap(this.mapDef, this.state);
    this.grid = grid;
    this.world = new WorldView(this, grid, this.mapDef);
    this.world.create({
      hatchOpen: this.state.flags.hatchOpen,
      bridge: this.state.flags.bridgeExtended,
      stationDoorOpen: this.state.flags.stationDoorOpen,
      floorHatchOpen: !this.tutorial || this.tutorial.facts.repaired,
      reducedMotion: settings.reducedMotion,
    });
    this.world.onSecretEntered = (id) => this.onSecret(id);
    this.world.setUpperDeckLit(!this.tutorial || this.tutorial.facts.repaired, false);
    this.physics.world.setBounds(0, 0, this.world.widthPx, this.world.heightPx + 200);
    this.objects = new ObjectsView(this, this.mapDef);
    this.objects.syncFromState(this.state);
    this.objects.syncPractice(this.tutorial);

    const spawn = this.spawnPoint();
    this.player = new Player(this, spawn.x, spawn.y);
    if (this.arrival) this.player.face(this.arrivalFacing);
    if (this.mapDef.theme.dark) {
      this.lighting = new Lighting(this, this.mapDef.lights);
      this.lighting.reflective = this.world.reflective;
      for (const g of this.objects.glintPoints) this.lighting.addGlint(g.x, g.y);
    }
    // Phase 6: the sky's mood, and R-2 next to Laika once restored.
    this.weatherView = new WeatherView(this);
    this.applyWeather(true);
    this.companion = null;
    this.endingStarted = false;
    this.shelteredAt = 0;
    if (this.state.flags.r2Restored && !this.tutorial) this.spawnCompanion();
    this.player.setBoots(this.state.abilities.thrusters);
    this.player.airJumpLimit = (used) => (this.tutorial ? 1 : airJumpLimit(this.state, this.mode(), used));
    if (this.mapDef.id === "surface") this.baseView = new BaseView(this, () => svc().settings.reducedMotion);
    this.engClock.reset();
    clampEng(this.state, this.mode());
    this.syncBase();
    this.player.assist = settings.assistJumps;
    this.player.reducedMotion = settings.reducedMotion;
    this.player.onSound = (name, opts) => audio.sfx(name, opts);
    this.player.onStep = (x, y) => this.world.addFootprint(x, y);
    this.physics.add.collider(this.player.sprite, this.world.fg);
    this.sniffFx = new SniffFx(this);
    this.sniffFx.reducedMotion = settings.reducedMotion;
    this.lastX = spawn.x;

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.world.widthPx, this.world.heightPx);
    cam.setRoundPixels(true);
    this.camCtl = new CameraController(cam);
    this.camCtl.reducedMotion = settings.reducedMotion;
    this.camCtl.snapTo(spawn.x, spawn.y);
    this.world.updateParallax(cam);
    this.guide = this.add.image(0, 0, "arrow").setScrollFactor(0).setDepth(DEPTH.ui).setVisible(false).setScale(2);
    // Phase 5: the in-world waypoint marker (a small bobbing chevron over the next place to go).
    this.wpMarker = this.add.image(0, 0, "arrow").setDepth(DEPTH.fx).setVisible(false).setRotation(Math.PI / 2).setScale(1.25).setTint(0xffe27a);
    this.lastChapter = this.tutorial ? 0 : undefined;
    this.refreshLook();

    ui.showHud(true);
    ui.showObjective(!this.tutorial);
    ui.setSniffAvailable(this.state.abilities.sniff || !!this.tutorial);
    ui.setAbilities(this.state.abilities);
    ui.onPauseButton = () => this.togglePause();
    ui.onHintButton = () => this.hintButton();
    ui.onSettingsApplied = () => this.renderTutorialCard();
    input.onPause = () => this.togglePause();
    input.onDeviceChange = () => {
      this.promptKey = "#refresh";
      this.renderTutorialCard();
      if (this.objectiveKey) this.refreshHud(true);
    };
    input.flush();
    tutorialUI().onSkip = () => (this.tutorial?.mode === "replay" ? this.endReplay() : this.confirmSkip());
    svc().settingsListeners.add(this.settingsListener);
    document.addEventListener("visibilitychange", this.visibilityListener);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      ui.setMenuOpen(false);
      svc().settingsListeners.delete(this.settingsListener);
      document.removeEventListener("visibilitychange", this.visibilityListener);
      ui.closeTransmission(false);
      ui.setPrompt(null);
      ui.hideRead();
      ui.setSignal(null);
      tutorialUI().hide();
      input.onDeviceChange = null;
      input.onMap = null;
      this.lighting?.destroy();
      this.lighting = null;
      this.baseView?.destroy();
      this.baseView = null;
      this.companion?.destroy();
      this.companion = null;
      this.weatherView?.destroy();
      this.weatherView = null;
    });
    input.onMap = () => this.toggleMap();
    ui.onMapButton = () => this.toggleMap();
    audio.playMusic("game");
    this.refreshHud(true);

    if (this.tutorial) {
      this.regionsShown.add("ship");
      if (this.tutorial.stage === "wake") this.wakeUp();
      else {
        cam.fadeIn(400, 0, 0, 0);
        this.renderTutorialCard();
        ui.toast("Welcome back! Let's finish your training.", "good");
      }
      this.save();
    } else if (this.isNew) {
      cam.fadeIn(600, 0, 0, 0);
      this.save();
    } else if (this.arrival) {
      cam.fadeIn(settings.reducedMotion ? 120 : 380, 0, 0, 0);
      this.lockedUntil = this.time.now + 250;
      this.save();
    } else {
      cam.fadeIn(400, 0, 0, 0);
      ui.toast("Welcome back, Laika!", "good");
    }
    this.discoverHere(true);
    if (this.replayOnStart) this.time.delayedCall(60, () => this.startReplay());

    // Debug / automated play-testing hooks (only with ?debug in the URL). Read helpers + teleport.
    if (new URLSearchParams(location.search).has("debug")) {
      (window as unknown as { __laika: unknown }).__laika = {
        scene: this,
        state: () => this.state,
        tutorial: () => (this.tutorial ? { mode: this.tutorial.mode, stage: this.tutorial.stage, facts: this.tutorial.facts, holding: this.tutorial.holding } : null),
        player: () => ({
          x: this.player.x,
          y: this.player.feetY,
          vx: this.player.move.vx,
          vy: this.player.move.vy,
          grounded: this.player.move.grounded,
          col: Math.floor(this.player.x / TILE),
          row: Math.floor((this.player.feetY - 1) / TILE),
          anim: this.player.currentAnim,
          facing: this.player.facing,
        }),
        objective: () => getObjective(this.state),
        target: () => (this.target ? { id: this.target.o.id, verb: this.target.i.verb } : null),
        hints: () => ({ level: this.hints.level, activeMs: this.hints.activeMs }),
        tracking: () => !!this.tracking,
        teleport: (col: number, row: number) => this.player.placeAt(col * TILE + 8, row * TILE),
        map: () => this.mapDef.id,
        r2: () => (this.companion ? { x: this.companion.x, feetY: this.companion.feetY, col: Math.floor(this.companion.x / TILE), row: Math.floor((this.companion.feetY - 1) / TILE), hold: this.companion.holdX } : null),
        env: () => environment(this.state),
        waypoint: () => (this.wp ? { ...this.wp, markerShown: this.wpMarker.visible, arrowShown: this.guide.visible } : null),
        discovered: () => this.state.discovered,
        mapOpen: () => this.menu === "map",
        audio: () => ({ unlocked: svc().audio.unlocked, settings: svc().settings }),
      };
    }
  }

  private spawnPoint(): { x: number; y: number } {
    if (this.tutorial) {
      const col = this.tutorial.stage === "wake" ? TUTORIAL_SPAWN.col : (stageDef(this.tutorial.stage)?.respawnCol ?? TUTORIAL_SPAWN.col);
      return { x: col * TILE + 8, y: TUTORIAL_SPAWN.row * TILE };
    }
    if (this.isNew) return { x: SPAWN.col * TILE + 8, y: SPAWN.row * TILE };
    return objectPos(this.checkpointHere());
  }

  private onSettings(s: Settings): void {
    this.player.assist = s.assistJumps;
    this.player.reducedMotion = s.reducedMotion;
    this.sniffFx.reducedMotion = s.reducedMotion;
    this.camCtl.reducedMotion = s.reducedMotion;
    // Survival Assistance can change at any time: clamp the battery to the new capacity.
    clampEng(this.state, s.survival);
    this.syncBase();
    this.renderTutorialCard();
  }

  // ------------------------------------------------------------------
  // Main loop
  // ------------------------------------------------------------------

  update(time: number, delta: number): void {
    const { ui, input, settings } = svc();
    if (this.menu !== "none") return;
    const frame = input.poll();
    if (frame.any) this.lastInputAt = time;
    if (this.player.inScript && frame.any && this.tutorial?.stage === "wake") this.finishWake();
    const blocking = ui.transmissionBlocking;
    if (blocking && (frame.interactPressed || frame.jumpPressed)) {
      ui.advanceTransmission();
      frame.interactPressed = false;
      frame.jumpPressed = false;
    }
    const locked = blocking || this.camCtl.focusing || time < this.lockedUntil || tutorialUI().cardsShowing;
    this.state.playTimeMs += delta;
    // Phase 4: the base simulation runs only during free play (never in menus, transmissions,
    // camera focus, travel or Mission 00), on a fixed step that clamps big frame gaps.
    if (!locked && !ui.transmissionOpen && !this.tutorial && !this.transitioning) {
      this.tickEngineering(delta);
      advanceClock(this.state, delta);
    }

    const t = this.tutorial;
    const carryingModule = this.state.inventory.commsModule > 0 && !this.state.flags.moduleInstalled && !t;
    this.player.setCarry(t?.holding ? "icon_electronics" : carryingModule ? "icon_commsModule" : null);
    const events = this.player.update(frame, delta, time, locked, {
      isSolid: (x, y) => this.world.isSolidPx(x, y),
      idle: {
        nearUnfamiliar: !!this.target && !this.used.has(this.target.o.id) && !this.state.seen.includes(this.target.o.id),
        nearTreasure: this.objects.nearTreasure(this.player.x, this.player.feetY),
        safe: !ui.transmissionOpen && !locked,
      },
    });
    this.safety();
    this.suitJumps(events, frame.jumpPressed, time);
    this.trackJumps(events, time);
    if (t) this.tutorialTick(delta, time);

    if (!t) {
      for (const o of this.objects.touchingPickups(this.player.x, this.player.centerY, this.state)) {
        this.applyEffects(performInteraction(o, this.state, { revealed: this.objects.revealed, mode: this.mode() }), o);
      }
    }

    const target = locked ? null : this.objects.findTarget(this.player.x, this.player.feetY, this.player.facing, (o) => this.interactionFor(o));
    this.target = target;
    const key = target ? `${target.o.id}|${target.i.verb}|${target.i.detail ?? ""}` : "";
    if (key !== this.promptKey) {
      this.promptKey = key;
      ui.setPrompt(target ? target.i : null);
      this.objects.setMarker(target?.o.id ?? null);
    }
    if (frame.interactPressed && !locked && !this.player.busy) {
      if (target) this.interact(target.o);
      else if (ui.readOpen) ui.hideRead();
    }
    if (frame.sniffPressed && !locked && !this.player.busy) this.doSniff(time);
    if (frame.barkPressed && !locked && !this.player.busy) this.doBark();
    this.trackSignal(time);

    if (!t) this.checkpoints();
    this.regions();
    this.world.updateFades(this.player.x, this.player.feetY, settings.reducedMotion);
    this.camCtl.update(
      delta,
      time,
      { x: this.player.x, feetY: this.player.feetY, vx: this.player.move.vx, facing: this.player.facing, grounded: this.player.move.grounded },
      { underground: this.world.isUnderground(this.player.x, this.player.feetY - 8), interestX: target ? objectPos(target.o).x : null },
    );
    this.world.updateParallax(this.cameras.main);
    this.baseView?.update(delta, this.player.feetY > 25 * TILE);
    if (this.companion) {
      this.companion.update({ x: this.player.x, feetY: this.player.feetY, facing: this.player.facing }, time, delta, { glow: this.mapDef.theme.dark });
    }
    if (time >= this.envAt) {
      this.envAt = time + 500;
      this.applyWeather(false);
      if (!t && !locked) this.phase6Checks(time);
    }
    if (this.lighting) {
      this.lighting.update(this.cameras.main, {
        x: this.player.x,
        y: this.player.feetY,
        facing: this.player.facing,
        headlamp: this.state.abilities.headlamp,
        lampScale: headlampFactor(this.state),
        groups: ObjectsView.poweredGroups(this.state),
        bright: settings.brightCaves,
        now: time,
        reducedMotion: settings.reducedMotion,
      });
    }
    if (!t && time >= this.discoverAt) {
      this.discoverAt = time + 250;
      this.discoverHere(false);
      if (!locked) this.phase4Checks(time);
    }

    if (this.readFrom && ui.readOpen && Math.abs(this.player.x - this.readFrom.x) > 70) {
      ui.hideRead();
      this.readFrom = null;
    }
    this.updateHintsTick(delta, time);
    if (time - this.lastSave > 20000) this.save();
  }

  /** The current checkpoint if it is on this map, otherwise this map's first checkpoint. */
  private checkpointHere(): WorldObject {
    const cp = objectById(this.state.checkpoint);
    if (cp && mapOfObject(cp.id) === this.mapDef.id) return cp;
    return this.mapDef.objects.find((o) => o.kind === "checkpoint") ?? objectById("cp_ship")!;
  }

  private interactionFor(o: WorldObject): Interaction | null {
    if (PRACTICE_IDS.has(o.id)) return this.tutorial ? getPracticeInteraction(o, this.tutorial) : null;
    if (this.tutorial) return null; // the campaign is untouched while training
    return getInteraction(o, this.state, { revealed: this.objects.revealed, mode: this.mode() });
  }

  private interact(o: WorldObject): void {
    this.used.add(o.id);
    if (PRACTICE_IDS.has(o.id) && this.tutorial) {
      const { effects, completed } = performPracticeInteraction(o, this.tutorial);
      this.applyEffects(effects, o);
      this.onTutorialAdvance(completed);
    } else {
      this.applyEffects(performInteraction(o, this.state, { revealed: this.objects.revealed, mode: this.mode() }), o);
    }
    this.promptKey = "#refresh";
  }

  /** Never let Laika get stuck in terrain or fall out of the world. */
  private safety(): void {
    if (this.transitioning) return;
    if (this.player.feetY > this.world.heightPx + 24) {
      this.respawn("Whoops! Back to the last checkpoint.");
      return;
    }
    if (this.world.isSolidPx(this.player.x, this.player.centerY)) {
      this.stuckFrames += 1;
      if (this.stuckFrames > 8) {
        this.player.placeAt(this.player.x, Math.floor(this.player.centerY / TILE) * TILE);
        this.stuckFrames = 0;
      }
    } else {
      this.stuckFrames = 0;
    }
  }

  /** Jump bookkeeping: tutorial crate failures and the general "struggling here" detector. */
  private trackJumps(events: string[], time: number): void {
    const { settings } = svc();
    for (const e of events) {
      if (e === "jump") {
        this.jumpFromX = this.player.x;
        if (!settings.assistJumps && !this.tutorial && recordJump(this.struggle, this.player.x, time, this.player.facing)) {
          this.offerEasyJumps("That jump looks tricky.");
        }
      } else if (e === "land" && this.tutorial?.stage === "jump" && this.jumpFromX !== null) {
        if (this.jumpFromX < CRATE_LEFT_X && this.player.x < CRATE_LEFT_X + 4) {
          tutorialEvent(this.tutorial, { type: "jumpFailed" });
          if (this.tutorial.facts.jumpFails === 3) {
            this.renderTutorialCard("Try holding Jump a little longer.");
            if (!settings.assistJumps) this.offerEasyJumps("Try holding Jump a little longer.");
          }
        }
        this.jumpFromX = null;
      }
    }
  }

  private offerEasyJumps(lead: string): void {
    tutorialUI().offerAssist(`${lead} Want Easy Jumps? You'll jump higher and can glide. (Change it any time in Settings.)`, "Turn on Easy Jumps", () => {
      updateSettings({ ...svc().settings, assistJumps: true });
      svc().ui.toast("Easy Jumps on.", "good");
    });
  }

  // ------------------------------------------------------------------
  // Mission 00
  // ------------------------------------------------------------------

  private promptContext(): PromptContext {
    const { settings, input } = svc();
    const keys = {} as Record<Action, string>;
    for (const a of [...REMAPPABLE, "pause" as Action]) keys[a] = keyLabel(settings.bindings[a]);
    return { device: input.lastDevice, keys };
  }

  private renderTutorialCard(hint?: string): void {
    const t = this.tutorial;
    if (!t) return;
    const def = stageDef(t.stage);
    if (!def || def.id === "wake") return;
    tutorialUI().show(def, this.promptContext(), { hint: hint ?? (this.tutHintShown ? def.hint : undefined), replay: t.mode === "replay" });
    this.objects.highlight(def.target && def.target !== "crate" && def.target !== "floor_hatch" ? def.target : null);
  }

  /** Opening: Laika naps, a soft beep wakes her, she stretches and wags. Any input skips it. */
  private wakeUp(): void {
    const { audio, ui } = svc();
    this.cameras.main.fadeIn(900, 0, 0, 0);
    this.player.face(1);
    this.player.playScripted("sleep", 6000, this.time.now);
    this.wakeTimers = [
      this.time.delayedCall(900, () => {
        audio.sfx("track", { pitch: 1.2 });
        this.time.delayedCall(180, () => audio.sfx("track", { pitch: 1.4 }));
        ui.caption("Beep beep!");
      }),
      this.time.delayedCall(1200, () => {
        this.player.playScripted("stretch", 1000, this.time.now);
        audio.sfx("yawn");
      }),
      this.time.delayedCall(2200, () => this.finishWake()),
    ];
  }

  private finishWake(): void {
    if (!this.tutorial || this.tutorial.stage !== "wake") return;
    for (const tm of this.wakeTimers) tm.remove();
    this.wakeTimers = [];
    this.player.clearScripted();
    this.player.wag(this.time.now, 900);
    this.onTutorialAdvance(tutorialEvent(this.tutorial, { type: "woke" }));
  }

  private tutorialTick(delta: number, time: number): void {
    const t = this.tutorial!;
    const onUpperDeck = this.player.feetY <= UPPER_DECK_FLOOR_Y + 2;
    if (onUpperDeck && this.player.move.grounded) {
      const dx = this.player.x - this.lastX;
      if (Math.abs(dx) > 0.05) this.onTutorialAdvance(tutorialEvent(t, { type: "moved", dx, x: this.player.x }));
    }
    this.lastX = this.player.x;
    if (t.facts.repaired && this.player.feetY > TUTORIAL_EXIT_ROW * TILE) this.onTutorialAdvance(tutorialEvent(t, { type: "exited" }));
    // Tutorial hints come sooner than campaign hints, and only while the player is trying things.
    if (time - this.lastInputAt < 2000) this.tutStageMs += delta;
    if (!this.tutHintShown && this.tutStageMs > 12000 && svc().settings.hints) {
      this.tutHintShown = true;
      this.renderTutorialCard();
    }
  }

  private onTutorialAdvance(completed: TutorialStageId[]): void {
    const t = this.tutorial;
    if (!t || completed.length === 0) return;
    const { audio } = svc();
    if (completed.some((c) => c !== "wake")) {
      audio.sfx("stageDone");
      tutorialUI().success(completed.includes("exit") ? "Hello, Mars!" : "Nice!");
    }
    this.tutStageMs = 0;
    this.tutHintShown = false;
    if (t.mode === "first") {
      this.state.tutorial.stage = t.stage;
      this.save();
    }
    if (t.stage === "done") {
      this.completeTutorial();
      return;
    }
    this.time.delayedCall(completed.includes("wake") ? 0 : 650, () => this.renderTutorialCard());
  }

  private completeTutorial(): void {
    const t = this.tutorial!;
    const { ui, audio } = svc();
    tutorialUI().hide();
    this.objects.highlight(null);
    this.player.doAction("celebrate", this.time.now);
    this.time.delayedCall(150, () => audio.sfx("woof"));
    if (t.mode === "replay") {
      ui.toast("Practice done!", "good");
      this.time.delayedCall(900, () => this.endReplay());
      return;
    }
    this.tutorial = null;
    this.state.tutorial = { status: "done", stage: "done" };
    // Laika learned to use her scanner during training.
    this.state.abilities.sniff = true;
    ui.setSniffAvailable(true);
    this.save();
    // Phase 5: no title cards; a small chapter label appears and play continues at once.
    audio.sfx("stageDone");
    this.beginMission01();
  }

  private beginMission01(): void {
    svc().ui.showObjective(true);
    this.lastChapter = 0;
    this.refreshHud(true);
    this.hints = createHints();
    this.openTransmission("wake", false);
  }

  private confirmSkip(): void {
    const { ui } = svc();
    if (this.menu === "none") {
      this.scene.pause();
      this.physics.pause();
    }
    this.menu = "confirm";
    ui.setMenuOpen(true);
    ui.confirm(
      "Skip the training? You can replay it any time from the Pause menu.",
      "Skip tutorial",
      () => {
        this.resume();
        this.skipTutorial();
      },
      () => this.resume(),
    );
  }

  skipTutorial(): void {
    if (!this.tutorial) return;
    if (this.tutorial.mode === "replay") {
      this.endReplay();
      return;
    }
    const { ui } = svc();
    for (const tm of this.wakeTimers) tm.remove();
    this.player.clearScripted();
    this.tutorial = null;
    this.state.tutorial = { status: "skipped", stage: "done" };
    tutorialUI().hide();
    this.objects.highlight(null);
    this.world.setFloorHatch(true);
    this.world.setUpperDeckLit(true, false);
    this.objects.syncPractice(null);
    ui.setSniffAvailable(this.state.abilities.sniff);
    this.teleport(SPAWN.col * TILE + 8, SPAWN.row * TILE);
    this.save();
    tutorialUI().missionCards([{ small: "MISSION 01", big: "A SIGNAL IN THE SILENCE" }], 1500, () => this.beginMission01());
  }

  /** Replays Mission 00 with an isolated practice state; the campaign is untouched. */
  startReplay(): void {
    if (this.tutorial) return;
    const { ui } = svc();
    this.tutorialReturn = this.player.move.grounded ? { x: this.player.x, y: this.player.feetY } : objectPos(objectById(this.state.checkpoint) ?? objectById("cp_ship")!);
    this.tutorial = createTutorial("replay");
    tutorialEvent(this.tutorial, { type: "woke" });
    this.resetTrainingBay();
    ui.showObjective(false);
    ui.setSniffAvailable(true);
    this.renderTutorialCard();
  }

  restartTutorial(): void {
    if (!this.tutorial) return;
    const mode = this.tutorial.mode;
    this.tutorial = createTutorial(mode);
    tutorialEvent(this.tutorial, { type: "woke" });
    if (mode === "first") {
      this.state.tutorial = { status: "active", stage: this.tutorial.stage };
      this.save();
    }
    this.resetTrainingBay();
    this.renderTutorialCard();
  }

  private resetTrainingBay(): void {
    this.world.setFloorHatch(false);
    this.world.setUpperDeckLit(false, false);
    this.objects.revealed.delete("practice_buried");
    this.objects.syncPractice(this.tutorial);
    this.tutStageMs = 0;
    this.tutHintShown = false;
    this.teleport(TUTORIAL_SPAWN.col * TILE + 8, TUTORIAL_SPAWN.row * TILE);
  }

  endReplay(): void {
    const { ui } = svc();
    const back = this.tutorialReturn ?? objectPos(objectById(this.state.checkpoint) ?? objectById("cp_ship")!);
    this.tutorial = null;
    this.tutorialReturn = null;
    tutorialUI().hide();
    this.objects.highlight(null);
    this.world.setFloorHatch(true);
    this.world.setUpperDeckLit(true, false);
    this.objects.syncPractice(null);
    ui.setSniffAvailable(this.state.abilities.sniff);
    this.teleport(back.x, back.y);
    ui.showObjective(true);
    this.refreshHud(true);
    ui.toast("Back to your mission!", "good");
  }

  private teleport(x: number, y: number): void {
    this.player.placeAt(x, y);
    this.lastX = x;
    this.camCtl.snapTo(x, y);
    this.sniffFx.clear();
    this.tracking = null;
    svc().ui.setSignal(null);
  }

  // ------------------------------------------------------------------
  // Sniff (with tracking) and Bark
  // ------------------------------------------------------------------

  private doSniff(now: number): void {
    const { audio, ui } = svc();
    if (!this.tutorial && !this.state.abilities.sniff) {
      if (now - this.sniffOfflineToastAt > 4000) {
        this.sniffOfflineToastAt = now;
        ui.toast("Scanner offline. Find the outpost's comms receiver first.", "warn");
        audio.sfx("error");
      }
      return;
    }
    if (now - this.lastSniff < SNIFF_COOLDOWN_MS) return;
    this.lastSniff = now;
    // Phase 4: a scan uses a little suit energy. With too little, Laika still sniffs, just closer.
    let radius = 1;
    if (!this.tutorial && suitActive(this.state)) {
      const mode = this.mode();
      radius = scanRadiusFactor(this.state, mode);
      if (spend(this.state, "scan", mode)) this.reserve.used();
      else if (now - this.lowSuitWarnAt > 6000) {
        this.lowSuitWarnAt = now;
        ui.caption("Low suit energy: short-range sniff");
      }
      this.syncBase();
    }
    this.player.doAction("sniff", now);
    audio.sfx("sniff", { pitch: 0.95 + Math.random() * 0.1 });
    this.time.delayedCall(200, () => audio.sfx("pulse"));
    this.sniffFx.burst(this.player.x, this.player.feetY - 6, now);
    // Keep tracking the nearest signal for a while: no need to keep pressing the button.
    this.tracking = { until: now + 6000, lastDist: null, lastTrendAt: now, trend: "steady", nextPing: now + 250, found: false, radius };
  }

  private currentTargets() {
    const t = this.tutorial;
    const all = sniffTargets(this.mapDef.objects, this.state, { id: "practice_buried", active: !!t && !t.facts.collected });
    // While training only the practice component matters; in the campaign it never shows up.
    return t ? all.filter((x) => x.kind === "practice") : all;
  }

  private trackSignal(now: number): void {
    const { ui, audio } = svc();
    const tr = this.tracking;
    const px = this.player.x;
    const py = this.player.feetY - 6;
    if (!tr) {
      this.sniffFx.update(px, py, now, false, "none", null);
      return;
    }
    const boost = this.hints.level >= 2 ? 1.6 : 1;
    const dets = detect(px, py, this.currentTargets(), SNIFF_RADIUS * tr.radius * sniffRadiusFactor(this.state), SNIFF_REVEAL_RADIUS * revealRadiusFactor(this.state), boost);
    const near = dets[0] ?? null;
    const level: SignalLevel = near ? signalLevel(near.dist, SNIFF_REVEAL_RADIUS * revealRadiusFactor(this.state), SNIFF_RADIUS * boost * tr.radius * sniffRadiusFactor(this.state)) : "none";
    if (now - tr.lastTrendAt > 300) {
      tr.trend = trend(tr.lastDist, near?.dist ?? null);
      if (tr.trend === "warmer") tr.until = Math.max(tr.until, now + 3000);
      tr.lastDist = near?.dist ?? null;
      tr.lastTrendAt = now;
    }
    if (near?.revealed) this.revealDetection(near.id, near.kind);
    if (near && now >= tr.nextPing) {
      const gap = level === "located" ? 260 : level === "strong" ? 480 : 900;
      tr.nextPing = now + gap;
      audio.sfx("track", { pitch: 0.7 + near.strength * 0.9, volume: 0.5 + near.strength * 0.5 });
      if (level === "strong") ui.caption("Ping... ping (strong signal)");
      if (level === "located") ui.caption("Ping-ping-ping! (found it)");
    }
    ui.setSignal(level, tr.trend);
    const tpos = near ? this.objects.positionOf(near.id) : null;
    this.sniffFx.update(px, py, now, true, level, tpos);
    if (near) tr.found = true;
    // Stop when time runs out, or as soon as the signal we were following is gone (dug up).
    if (now > tr.until || (tr.found && !near)) {
      if (!tr.found) ui.toast("Sniff... nothing nearby. Try somewhere else!");
      this.tracking = null;
      ui.setSignal(null);
      this.sniffFx.update(px, py, now, false, "none", null);
    }
  }

  private revealDetection(id: string, kind: string): void {
    const { ui, audio, settings } = svc();
    if (kind === "secret") {
      if (this.state.seen.includes(`sniffed:${id}`)) return;
      this.state.seen.push(`sniffed:${id}`);
      const p = this.objects.positionOf(id);
      this.objects.sparkleAt(p.x - 8, p.y - 16, 10);
      ui.toast("The rock here smells... hollow?", "info");
      return;
    }
    if (!this.objects.reveal(id)) return;
    audio.sfx("reveal");
    this.player.wag(this.time.now);
    if (kind === "practice" && this.tutorial) {
      this.onTutorialAdvance(tutorialEvent(this.tutorial, { type: "revealed" }));
    } else if (!this.state.seen.includes("tip:firstReveal")) {
      this.state.seen.push("tip:firstReveal");
      ui.toast(`Something's buried here! Press ${keyLabel(settings.bindings.interact)} to dig.`, "good");
    }
    this.promptKey = "#refresh";
  }

  private doBark(): void {
    // Phase 4: barking next to a radiation probe takes its reading (same as pressing E there).
    for (const o of this.mapDef.objects) {
      if (o.kind !== "facility" || (o.part !== "probeOut" && o.part !== "probeIn")) continue;
      const p = objectPos(o);
      if (Math.abs(p.x - this.player.x) < 40 && Math.abs(p.y - this.player.feetY) < 30 && this.interactionFor(o)) {
        this.interact(o);
        return;
      }
    }
    let near: WorldObject | null = null;
    for (const o of this.mapDef.objects) {
      if (o.kind !== "echoSensor" && o.kind !== "rover" && o.kind !== "acousticSensor") continue;
      const p = objectPos(o);
      if (Math.abs(p.x - this.player.x) < 52 && Math.abs(p.y - this.player.feetY) < 30) near = o;
    }
    this.applyEffects(barkEffects(near, this.state), near ?? this.mapDef.objects[0]);
    // Phase 6: R-2 tilts its camera at a bark (now and then).
    if (this.companion && Math.abs(this.companion.x - this.player.x) < 80) this.r2React("bark");
  }

  // ------------------------------------------------------------------
  // Hints
  // ------------------------------------------------------------------

  private progressKey(): string {
    if (this.tutorial) return `t:${this.tutorial.stage}`;
    const o = getObjective(this.state);
    const inv = Object.values(this.state.inventory).reduce((a, b) => a + b, 0);
    return `${o.stage}|${o.primary}|${inv}|${this.regionId}`;
  }

  private inOptionalZone(): boolean {
    const c = Math.floor(this.player.x / TILE);
    const r = Math.floor((this.player.feetY - 1) / TILE);
    return this.mapDef.optionalZones.some((z) => c >= z.x0 && c <= z.x1 && r >= z.y0 && r <= z.y1);
  }

  private updateHintsTick(delta: number, time: number): void {
    const { ui, settings } = svc();
    if (this.tutorial) {
      this.guide.setVisible(false);
      return;
    }
    const level = updateHints(this.hints, delta, {
      enabled: settings.hints,
      blocked: ui.transmissionOpen || document.hidden || this.player.inScript || this.camCtl.focusing,
      active: time - this.lastInputAt < 2000,
      exploringOptional: this.inOptionalZone(),
      progressKey: this.progressKey(),
    });
    const local = this.localTarget();
    this.objects.highlight(level >= 1 && local ? local : null);
    ui.setHintLevel(level);
    this.updateGuidance(level, time);
  }

  /**
   * The objective's target if it is on this map; otherwise the lift / gate that leads towards it.
   * Hints name the region first and never point at objects in a map that is not loaded.
   */
  private localTarget(): string | null {
    const o = getObjective(this.state);
    if (!o.target) return null;
    const r = routeTo(this.state, this.mapDef.id, o.target, Math.floor(this.player.x / TILE));
    return r?.localTarget ?? null;
  }



  private hintButton(): void {
    const { ui } = svc();
    if (this.tutorial) {
      this.tutHintShown = true;
      this.renderTutorialCard();
      return;
    }
    const level = requestHint(this.hints);
    ui.setHintLevel(level);
    // Phase 5: asking for help always shows the way for a while, whatever the guidance setting.
    this.askGuideUntil = this.time.now + 9000;
    this.wpAt = 0;
    ui.toast(level >= 2 ? "Hint added" : "Follow the marker", "info");
  }

  // ------------------------------------------------------------------
  // Effects
  // ------------------------------------------------------------------

  private applyEffects(fx: Effect[], o: WorldObject): void {
    const { ui, audio, settings } = svc();
    const now = this.time.now;
    const digging = fx.some((e) => e.type === "anim" && e.name === "dig");
    for (const e of fx) {
      switch (e.type) {
        case "toast":
          ui.toast(e.text, e.tone);
          break;
        case "item": {
          const delay = digging ? 470 : 0;
          this.objects.collect(e.objectId, this.player.x, this.player.centerY - 6, delay);
          this.time.delayedCall(delay + 60, () => {
            audio.sfx(e.item === "commsModule" || e.item === "treat" ? "collectBig" : "collect", { pitch: 0.97 + Math.random() * 0.06 });
            ui.toast(`+${e.amount} ${ITEMS[e.item].name}`, "good", e.item);
            this.player.wag(this.time.now);
            this.refreshHud();
          });
          break;
        }
        case "spend":
          ui.toast(`Used ${costText(e.cost)}`, "info");
          break;
        case "transmission":
          // Phase 5: radio plays as subtitles while Laika keeps moving; the full text waits in the journal.
          this.openTransmission(e.id, false);
          if (!this.state.seen.includes(`tx:${e.id}`)) this.state.seen.push(`tx:${e.id}`);
          break;
        case "tip":
          // Phase 4 gameplay tips are labelled "Tip"; the rest are short science notes.
          ui.showTip(TIPS[e.key], ["recharge", "suitLow", "priority"].includes(e.key) ? "Tip" : "Science");
          break;
        case "anim": {
          const ox = objectPos(o).x;
          const toward: 1 | -1 = ox >= this.player.x ? 1 : -1;
          // Face the machine; for a tail sweep, turn the tail towards the panel.
          if (e.name === "sweep") this.player.face(Math.abs(ox - this.player.x) < 2 ? this.player.facing : (-toward as 1 | -1));
          else if (e.name !== "celebrate" && e.name !== "bark") this.player.face(toward);
          this.player.doAction(e.name, now);
          if (e.name === "dig") {
            audio.sfx("dig", { pitch: 0.95 + Math.random() * 0.1 });
            const p = objectPos(o);
            const n = settings.reducedMotion ? 2 : 5;
            for (let i = 0; i < n; i++) this.time.delayedCall(140 + i * 90, () => this.objects.digDirt(p.x - this.player.facing * 6, p.y - 2));
          } else if (e.name === "interact") audio.sfx("mech");
          else if (e.name === "repair") {
            audio.sfx("mech");
            this.time.delayedCall(180, () => audio.sfx("mech", { pitch: 1.2 }));
            this.objects.repairBurst(o.id);
          } else if (e.name === "sweep") audio.sfx("sweep", { pitch: 0.9 + Math.random() * 0.2 });
          else if (e.name === "celebrate") this.time.delayedCall(150, () => audio.sfx("woof", { pitch: 1.1 }));
          else if (e.name === "bark") this.showBark();
          break;
        }
        case "sound":
          if (e.name !== "woof") audio.sfx(e.name);
          break;
        case "world":
          this.worldEvent(e.event, e.objectId ?? o.id);
          break;
        case "focus":
          this.focusOn(e.objectId);
          break;
        case "read":
          ui.showRead(e.title, e.lines);
          this.readFrom = objectPos(o);
          audio.sfx("click");
          break;
        case "save":
          this.save();
          break;
        case "travel":
          this.travel(e.connection, e.map as MapId, e.arrive);
          break;
        // ---- Phase 4 ----
        case "stairs":
          this.goStairs(e.to);
          break;
        case "ui":
          this.time.delayedCall(180, () => this.openBasePanel(e.panel));
          break;
        case "science":
          // Phase 5: stored quietly; a small dot on the pause button says the journal has news.
          if (scienceEntry(e.id)) ui.setJournalBadge(true);
          break;
      }
    }
    if (!this.tutorial) {
      this.objects.syncFromState(this.state);
      this.syncWorldGroups(true);
    }
    this.refreshHud();
  }

  /** Visual bark for players who can't hear it: sound arcs from Laika's mouth + caption. */
  private showBark(): void {
    const { ui, audio } = svc();
    audio.sfx("woof", { pitch: 0.92 + Math.random() * 0.16 });
    ui.caption("Woof!");
    const w = this.add
      .image(this.player.x + this.player.facing * 16, this.player.feetY - 16, "bark_wave")
      .setDepth(DEPTH.fx)
      .setFlipX(this.player.facing < 0);
    this.tweens.add({ targets: w, x: w.x + this.player.facing * 6, alpha: 0, duration: 450, onComplete: () => w.destroy() });
  }

  private worldEvent(ev: WorldEvent, objectId: string): void {
    const { ui, audio, settings } = svc();
    switch (ev) {
      case "hatchOpen":
        this.world.setTiles(HATCH_TILES, T.Empty);
        audio.sfx("door");
        this.objects.sparkleAt(23 * TILE + 8, 20 * TILE, 6);
        break;
      case "solarRepaired":
        this.objects.setTexture("solarControl", "solar_control_ok");
        this.objects.sparksAt("solarControl", 14);
        break;
      case "panelClean":
        this.objects.panelDust(objectId, this.player.facing === 1 ? -1 : 1, settings.reducedMotion);
        break;
      case "powerOn":
        audio.sfx("power");
        ui.caption("Machines humming to life");
        this.objects.showPower(true);
        this.time.delayedCall(1400, () => this.syncReceiver());
        break;
      case "moduleInstalled":
        this.objects.showModule();
        this.objects.sparksAt("receiver", 10);
        this.syncReceiver();
        break;
      case "commsOnline":
        this.objects.receiverOn();
        this.objects.setTexture("bridgeControl", "bridge_control_on", false);
        break;
      case "bridgeExtend":
        this.extendBridge();
        break;
      case "stationDoorOpen":
        this.world.setTiles(STATION_DOOR_TILES, T.Empty);
        audio.sfx("door");
        break;
      case "thrusters":
        this.player.setBoots(true);
        this.refreshLook();
        ui.setAbilities(this.state.abilities);
        this.objects.sparkleAt(this.player.x, this.player.feetY - 4, 14);
        break;
      case "demoComplete":
        this.objects.setTexture("beacon", "beacon_on");
        break;
      case "sniffUnlocked":
        ui.setSniffAvailable(true);
        ui.setAbilities(this.state.abilities);
        this.time.delayedCall(300, () => ui.toast(`Scanner unlocked! Press ${keyLabel(settings.bindings.sniff)} to sniff.`, "good"));
        break;
      case "practiceConsole":
        this.objects.consoleOn();
        break;
      case "practiceCollected":
        this.objects.collect("practice_buried", this.player.x, this.player.centerY - 6, 470);
        this.time.delayedCall(530, () => {
          audio.sfx("collect");
          this.player.wag(this.time.now);
        });
        break;
      case "practiceRepaired":
        this.objects.setFan(true);
        this.world.setUpperDeckLit(true, !settings.reducedMotion);
        this.time.delayedCall(250, () => audio.sfx("power"));
        ui.caption("Lights on, fan whirring");
        this.time.delayedCall(900, () => {
          this.world.setFloorHatch(true);
          audio.sfx("door");
          this.objects.sparkleAt(22 * TILE, 14 * TILE, 10);
        });
        break;
      case "echoSensor":
        this.objects.echo(objectId);
        this.time.delayedCall(450, () => {
          audio.sfx("beepTune");
          ui.caption("Beep-boop! The sensor answers");
        });
        break;
      case "roverBeep":
        this.objects.roverBeep(objectId);
        this.time.delayedCall(300, () => {
          audio.sfx("roverBeep");
          ui.caption("Bleep! (R-2 perks up)");
        });
        break;
      // ---------------- Phase 3 ----------------
      case "headlamp":
        this.objects.sparkleAt(this.player.x, this.player.feetY - 14, 12);
        ui.caption("Click! Headlamp on");
        ui.setAbilities(this.state.abilities);
        break;
      case "passageOpen":
        audio.sfx("door");
        ui.caption("Shutter sliding open");
        this.focusOn(objectId);
        break;
      case "circuitOn":
        audio.sfx("power");
        ui.caption("Power humming through the cables");
        this.time.delayedCall(600, () => audio.sfx("door"));
        break;
      case "drill":
        audio.sfx("mech");
        this.time.delayedCall(250, () => audio.sfx("mech", { pitch: 0.8 }));
        ui.caption("Drill whirring");
        this.objects.sparkleAt(this.player.x, this.player.feetY - 20, 10);
        break;
      case "liftStarted":
      case "cableStarted":
        audio.sfx("power");
        ui.caption(ev === "liftStarted" ? "Lift motor starting" : "Cable car motor starting");
        this.objects.sparkleAt(objectPos(objectById(objectId)!).x, objectPos(objectById(objectId)!).y - 30, 10);
        break;
      case "relayOn":
        audio.sfx("checkpoint");
        ui.caption("Relay beep: locked on");
        this.objects.sparklesFor(objectId);
        break;
      case "junctionOn":
        audio.sfx("power");
        ui.caption("Junction humming");
        break;
      case "networkOnline":
        ui.caption("Relay network online");
        this.time.delayedCall(400, () => audio.sfx("door"));
        if (objectById("tower_console") && mapOfObject("tower_console") === this.mapDef.id) this.focusAt(91 * TILE, 20 * TILE);
        break;
      case "towerTrace":
        audio.sfx("power");
        break;
      case "bridgeOut":
        ui.caption("A little bridge unfolds");
        break;
      case "freightUnlocked":
        ui.toast("Freight lift unlocked! It's under the catwalk.", "good");
        break;
      case "locker":
        audio.sfx("door");
        break;
      case "mission02Complete":
      case "mission03Complete":
        // Phase 5: no results screen; the chapter change shows a small label instead.
        break;
      // ---------------- Phase 4 ----------------
      case "m4Brief":
        ui.setAbilities(this.state.abilities);
        this.syncBase();
        break;
      case "batteryRestored":
        audio.sfx("power");
        ui.caption("Battery bank humming: the lower level wakes up");
        this.objects.sparklesFor("battery");
        break;
      case "recyclerFixed":
        audio.sfx("repair");
        ui.caption("Click! Pump cartridge seated");
        this.objects.sparklesFor(objectId);
        break;
      case "recyclerPowered":
      case "growPowered":
        audio.sfx("power", { pitch: 1.15 });
        ui.caption("Power box on");
        break;
      case "recyclerOn":
        audio.sfx("power");
        this.time.delayedCall(300, () => audio.sfx("mech", { pitch: 0.7 }));
        ui.caption("Recycler whirring: fresh air flowing");
        break;
      case "waterOn":
        audio.sfx("mech");
        ui.caption("Gurgle... water flowing through the pipes");
        break;
      case "valveOpen":
        audio.sfx("mech", { pitch: 1.3 });
        ui.caption("Squeak! Water trickles into the tray");
        break;
      case "planted":
        audio.sfx("dig", { pitch: 1.2 });
        ui.caption("Seeds tucked into the soil");
        break;
      case "growLights":
        audio.sfx("power", { pitch: 1.3 });
        ui.caption("Grow lights glowing pink and blue");
        break;
      case "harvest":
        audio.sfx("collectBig");
        ui.caption("Crunch! Fresh lettuce from the greenhouse");
        this.objects.sparklesFor(objectId);
        break;
      case "shelterAwake":
        audio.sfx("beepTune");
        ui.caption("Shelter monitor beeps awake");
        break;
      case "probeRead":
        this.time.delayedCall(350, () => audio.sfx("checkpoint"));
        ui.caption("Probe beep: reading taken");
        break;
      case "shelterOn":
        audio.sfx("door");
        ui.caption("Shelter ready: the walls block most of the radiation");
        break;
      case "rest":
        this.player.doAction("celebrate", this.time.now);
        ui.caption("Laika curls up on her mat... suit recharged");
        audio.sfx("woof", { pitch: 0.8, volume: 0.5 });
        this.syncBase();
        break;
      case "recharge":
        this.objects.chargeFlash(objectId, settings.reducedMotion);
        audio.sfx("power", { pitch: 1.4 });
        ui.caption("Bzzt! Suit energy full");
        this.reserve.used();
        this.syncBase();
        break;
      case "postFixed":
        audio.sfx("repair");
        ui.caption("Recharge post working again");
        this.objects.sparklesFor(objectId);
        break;
      case "seismometer":
      case "deepProbe":
      case "telescope":
        audio.sfx("beepTune");
        ui.caption(ev === "seismometer" ? "Seismometer: faint marsquake wiggles" : ev === "deepProbe" ? "Deep probe: ice layer measured" : "Telescope: the northern signal, clearer");
        this.objects.sparklesFor(objectId);
        break;
      case "lightsOut":
        audio.sfx("error");
        this.time.delayedCall(350, () => audio.sfx("power", { pitch: 0.55 }));
        ui.caption("Power alarm! The lights dim");
        if (!settings.reducedMotion) this.cameras.main.shake(260, 0.004);
        ui.toast("LIGHTS OUT! A dust haze is blocking the sun. Go to the power console on the lower level.", "warn");
        this.syncBase();
        break;
      case "lightsOutBalanced":
        audio.sfx("checkpoint");
        ui.caption("Power balanced: life support safe");
        this.syncBase();
        break;
      case "lightsOutDone":
        audio.sfx("power");
        ui.caption("Sun on clean panels: full power again");
        this.syncBase();
        break;
      case "m4Complete":
        this.syncBase();
        this.player.doAction("celebrate", this.time.now);
        break;
      // ---------------- Phase 5 ----------------
      case "crafted":
        this.refreshLook();
        audio.sfx("repair");
        this.time.delayedCall(250, () => audio.sfx("collectBig"));
        this.objects.sparkleAt(this.player.x, this.player.feetY - 12, settings.reducedMotion ? 4 : 14);
        this.player.wag(this.time.now);
        this.objects.syncGear(this.state);
        break;
      case "blueprint":
        audio.sfx("checkpoint");
        break;
      case "beaconFound":
        this.player.doAction("celebrate", this.time.now);
        break;
      case "m5Brief":
      case "m5Complete":
        audio.sfx("power");
        break;
      // ---- Phase 6 ----
      default:
        this.phase6Event(ev, objectId);
        break;
    }
  }

  // ------------------------------------------------------------------
  // Phase 6: R-2, weather, the north and the ending
  // ------------------------------------------------------------------

  private spawnCompanion(): void {
    const { audio, ui, settings } = svc();
    this.companion = new CompanionView(
      this,
      this.grid,
      { x: this.player.x, feetY: this.player.feetY, facing: this.player.facing },
      (name) => audio.sfx(name),
      (text) => ui.caption(text),
    );
    this.companion.reducedMotion = settings.reducedMotion;
    // R-2 keeps holding the Boreal-3 panel until the door is open.
    if (this.state.flags.northDoorR2 && !this.state.flags.northDoorOpen && this.mapDef.id === "north") this.companion.holdX = objectPos(objectById("boreal_r2")!).x;
  }

  private applyWeather(instant: boolean): void {
    const { settings } = svc();
    const env = environment(this.state);
    this.weatherView?.apply(
      weatherLook(env, { stableLighting: settings.stableLighting, reducedWeather: settings.weatherFx === "reduced", reducedMotion: settings.reducedMotion, dark: this.mapDef.theme.dark }),
      instant,
    );
    // (Storm wind: regions() switches to the stronger ridge wind outdoors while the storm blows.)
  }

  private inRect(r: { x0: number; x1: number; y0: number; y1: number }): boolean {
    const c = Math.floor(this.player.x / TILE);
    const row = Math.floor((this.player.feetY - 1) / TILE);
    return c >= r.x0 && c <= r.x1 && row >= r.y0 && row <= r.y1;
  }

  /** Phase 6 checks that depend on where Laika is (run twice a second). */
  private phase6Checks(time: number): void {
    const f = this.state.flags;
    const anchor = objectById("beacon") ?? this.mapDef.objects[0];
    if (this.mapDef.id === "surface" && stormActive(this.state)) {
      // The survey tunnel and the cavern under the mesa are the storm shelter.
      if (!f.stormSheltered && this.inRect({ x0: 123, x1: 151, y0: 26, y1: 31 })) {
        this.applyEffects(enterShelter(this.state), anchor);
        this.shelteredAt = time;
        this.player.playScripted("lieDown", WEATHER.shelterRestMs, time);
        this.companion?.react("rest", time);
      }
      if (f.stormSheltered && !f.stormDone && this.shelteredAt === 0) this.shelteredAt = time;
      if (f.stormSheltered && !f.stormDone && time - this.shelteredAt > WEATHER.shelterRestMs) {
        this.applyEffects(endStorm(this.state), anchor);
      }
    }
    if (this.mapDef.id === "north" && f.lookoutReached && !f.obsEntered && this.inRect(NORTH_INTERIORS.observatory)) {
      this.applyEffects(enterObservatory(this.state), anchor);
    }
  }

  private r2React(key: string, force = false): void {
    if (!this.companion) return;
    if (this.r2Gate.allow(key, this.time.now, force)) this.companion.react(key, this.time.now);
  }

  private phase6Event(ev: WorldEvent, objectId: string): void {
    const { ui, audio, settings } = svc();
    const o = objectById(objectId);
    const ox = o ? objectPos(o).x : this.player.x;
    switch (ev) {
      case "r2Restored": {
        this.objects.syncFromState(this.state);
        this.spawnCompanion();
        if (this.companion && o) {
          this.companion.body.x = ox;
          this.companion.setEyes("sleepy", this.time.now, 900);
          this.time.delayedCall(900, () => this.companion?.react("discovery", this.time.now));
          this.time.delayedCall(2000, () => this.companion?.showSymbol("♥"));
        }
        this.player.playScripted("wag", 1600, this.time.now);
        audio.sfx("power");
        break;
      }
      case "r2Scan":
      case "r2Link":
        this.companion?.doTask(ox, "scan", 1500);
        this.companion?.showSymbol("◎");
        audio.sfx("beep");
        ui.caption("R-2 scanning");
        break;
      case "r2Hold":
        if (this.companion) this.companion.holdX = ox;
        this.companion?.showSymbol("!");
        audio.sfx("beep");
        break;
      case "r2React":
      case "chime":
        this.r2React(ev === "chime" ? "bark" : "discovery", true);
        if (ev === "chime") ui.caption("The wind sensor chimes");
        break;
      case "stormStart":
        ui.caption("Wind rising");
        this.r2React("storm", true);
        this.applyWeather(false);
        break;
      case "sheltered":
        ui.caption("Wind howling outside");
        break;
      case "stormEnd":
        ui.caption("The wind dies down");
        this.r2React("discovery", true);
        this.applyWeather(false);
        break;
      case "lightsOn": {
        // The strong visual moment: the lights come on one by one across the field.
        const posts = ["navlight_1", "navlight_2", "navlight_3", "navlight_4"];
        posts.forEach((id, i) =>
          this.time.delayedCall(settings.reducedMotion ? 0 : 250 + i * 350, () => {
            this.objects.syncFromState(this.state);
            const p = objectById(id);
            if (p) this.objects.sparkleAt(objectPos(p).x, objectPos(p).y - 30, 6);
            audio.sfx("checkpoint", { pitch: 1 + i * 0.12 });
          }),
        );
        this.time.delayedCall(settings.reducedMotion ? 100 : 1800, () => {
          this.r2React("landmark", true);
          this.player.playScripted("celebrate", 1200, this.time.now);
        });
        break;
      }
      case "borealOpen":
        if (this.companion) this.companion.holdX = null;
        this.syncWorldGroups(true);
        audio.sfx("door");
        break;
      case "roofOpen":
        this.syncWorldGroups(true);
        audio.sfx("door");
        break;
      case "lookout":
        this.syncWorldGroups(false);
        this.r2React("landmark", true);
        break;
      case "obsPower":
        audio.sfx("power");
        this.objects.syncFromState(this.state);
        break;
      case "dishTurn":
      case "dishAligned":
      case "padLight":
      case "padMarker":
        this.objects.syncFromState(this.state);
        if (ev === "dishAligned") audio.sfx("power");
        break;
      case "contact":
        audio.sfx("power");
        this.r2React("discovery", true);
        break;
      case "shipLanding": {
        const ship = objectById("rescue_ship")!;
        const p = objectPos(ship);
        this.objects.shipHidden = true;
        this.objects.syncFromState(this.state);
        const img = this.add.image(p.x, p.y - (settings.reducedMotion ? 40 : 260), "rescue_ship").setOrigin(0.5, 1).setDepth(DEPTH.props);
        const flame = this.add.image(p.x, img.y, "glow").setTint(0xffb070).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.fx).setScale(0.8);
        ui.caption("Engines roaring");
        this.tweens.add({
          targets: img,
          y: p.y,
          duration: settings.reducedMotion ? 300 : 3600,
          ease: "Sine.easeOut",
          onUpdate: () => flame.setPosition(img.x, img.y + 4),
          onComplete: () => {
            img.destroy();
            flame.destroy();
            this.objects.shipHidden = false;
            this.objects.syncFromState(this.state);
            this.r2React("landmark", true);
          },
        });
        this.focusAt(p.x, p.y - 60);
        break;
      }
      case "ending":
        this.startEnding();
        break;
      case "viewpoint":
        this.r2React("landmark");
        break;
      case "garden":
        this.r2React("greenhouse", true);
        break;
      case "activityDone": {
        const a = ACTIVITIES.find((x) => x.id === objectId);
        if (a) ui.toast(`${a.name}: done!`, "good", undefined, "milestone");
        this.refreshLook();
        break;
      }
    }
  }

  private startEnding(): void {
    if (this.endingStarted) return;
    this.endingStarted = true;
    this.transitioning = true;
    this.save();
    const { ui } = svc();
    ui.setPrompt(null);
    ui.clearTouch();
    this.cameras.main.fadeOut(900, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start("ending", { state: this.state, replay: this.state.flags.storyComplete }));
  }

  // ------------------------------------------------------------------
  // Phase 4: engineering, suit energy, base panels
  // ------------------------------------------------------------------

  private mode(): SurvivalMode {
    return svc().settings.survival;
  }

  private tickEngineering(delta: number): void {
    const mode = this.mode();
    const n = this.engClock.advance(delta, (dt) => {
      for (const e of stepEngineering(this.state, mode, dt).events) this.engineEvent(e);
    });
    const suitChanged = this.reserve.tick(this.state, mode, delta);
    if (n > 0) {
      this.engSteps += n;
      if (this.engSteps >= 2) {
        this.engSteps = 0;
        this.animFrame = this.animFrame ? 0 : 1;
      }
      this.syncBase();
    } else if (suitChanged) baseHud().update(this.state, this.power, mode, this.hudContext());
  }

  private engineEvent(e: EngineEvent): void {
    const { ui } = svc();
    if (e === "batteryEmpty") {
      ui.toast("Base battery empty. Optional systems pause until the sun catches up. Life support is safe.", "warn");
    } else if (e.startsWith("stage:")) {
      const n = Number(e.slice(6));
      ui.caption(`Greenhouse: ${STAGE_NAMES[n].toLowerCase()}`);
      if (n === 4) ui.toast("The greenhouse crop is ready to harvest!", "good");
      this.refreshHud();
    } else if (e.startsWith("brownout:")) {
      ui.caption(`Low power: ${e.slice(9)} paused`);
    }
  }

  /** Re-reads the power state and updates machines, base decor and the HUD meters. */
  private syncBase(): void {
    const mode = this.mode();
    this.power = computePower(this.state, mode);
    const frame = svc().settings.reducedMotion ? 0 : this.animFrame;
    if (!this.tutorial) this.objects.syncBase(this.state, this.power, frame);
    this.baseView?.sync(this.state, this.power);
    baseHud().update(this.state, this.power, mode, this.hudContext());
  }

  /** Thruster jumps use suit energy from Mission 04 (Laika can always walk, jump, sniff and bark). */
  private suitJumps(events: string[], jumpPressed: boolean, now: number): void {
    if (this.tutorial || !suitActive(this.state)) return;
    const mode = this.mode();
    if (events.includes("airJump")) {
      spend(this.state, airJumpUse(this.player.move.airJumpsUsed), mode);
      this.reserve.used();
      this.suitShownUntil = this.time.now + 3000;
      baseHud().update(this.state, this.power, mode, this.hudContext());
      return;
    }
    if (!jumpPressed || this.player.move.grounded || !this.state.abilities.thrusters || events.includes("jump")) return;
    const used = this.player.move.airJumpsUsed;
    if (used >= 2) return;
    if (!canUse(this.state, used === 0 ? "thrust" : "boost", mode) && now - this.lowSuitWarnAt > 4000) {
      this.lowSuitWarnAt = now;
      svc().ui.caption(used === 0 ? "Suit energy too low for thrusters" : "Not enough suit energy for a boost");
      if (!this.state.seen.includes("tip:suitLow")) {
        this.state.seen.push("tip:suitLow");
        svc().ui.showTip(TIPS.suitLow, "Tip");
      }
    }
  }

  /** Arriving home, the LIGHTS OUT event and the Mission 04 finale. */
  private phase4Checks(now: number): void {
    // Phase 5: the next chapter's call arrives by itself, a moment after the last radio message.
    if (!this.tutorial && !this.transitioning && !svc().ui.transmissionOpen && now - this.lastTransClosedAt > 1400) {
      const fx = autoAdvance(this.state);
      if (fx.length) {
        this.applyEffects(fx, objectById("beacon")!);
        return;
      }
    }
    if (this.tutorial || this.mapDef.id !== "surface" || this.transitioning || svc().ui.transmissionOpen) return;
    const col = Math.floor(this.player.x / TILE);
    const row = Math.floor((this.player.feetY - 1) / TILE);
    const atOutpost = col >= 28 && col <= 90 && row >= 16 && row <= 31;
    if (!atOutpost) {
      this.lightsOutAt = 0;
      return;
    }
    if (markReturned(this.state)) {
      svc().ui.toast("Home sweet home. Check the base terminal next to the habitat.", "good");
      this.refreshHud();
      this.save();
    }
    if (lightsOutReady(this.state)) {
      if (!this.lightsOutAt) this.lightsOutAt = now + 3500;
      else if (now >= this.lightsOutAt) {
        this.lightsOutAt = 0;
        this.applyEffects(startLightsOut(this.state), objectById("dist_console")!);
      }
    }
    if (this.state.flags.lightsOutDone && !this.state.flags.m4Complete && row <= 24) {
      if (!this.finaleAt) {
        // A short moment: Laika looks at the glowing habitat and wags; then the station calls.
        const hx = objectPos(objectById("habitat")!).x;
        this.player.face(hx >= this.player.x ? 1 : -1);
        this.player.wag(now);
        this.focusAt(hx, 22 * TILE);
        this.finaleAt = now + 2200;
      } else if (now >= this.finaleAt) {
        this.finaleAt = 0;
        this.applyEffects(completeMission04(this.state), objectById("base_terminal")!);
      }
    }
  }

  /** The habitat ladder between the surface and the lower level: a quick fade, no loading. */
  private goStairs(to: [number, number]): void {
    const { settings, audio } = svc();
    const cam = this.cameras.main;
    const ms = settings.reducedMotion ? 80 : 220;
    this.lockedUntil = this.time.now + ms * 2 + 120;
    audio.sfx("door", { pitch: 1.2, volume: 0.6 });
    cam.fadeOut(ms, 0, 0, 0);
    this.time.delayedCall(ms, () => {
      this.teleport(to[0] * TILE + 8, to[1] * TILE);
      this.companion?.snap({ x: this.player.x, feetY: this.player.feetY, facing: this.player.facing });
      cam.fadeIn(ms, 0, 0, 0);
      this.regions();
      this.discoverHere(false);
      this.syncBase();
    });
  }

  /**
   * Phase 5: the suit meter only shows while energy matters (used recently, not full, or low) and
   * never in Relaxed; the base power chip only at the outpost or during LIGHTS OUT. The detailed
   * HUD setting shows both all the time.
   */
  private hudContext(): { suit: boolean; power: boolean } {
    const { settings } = svc();
    if (settings.hud === "detailed") return { suit: true, power: true };
    const max = suitMaxOf(this.state);
    const low = this.state.eng.suit <= max * 0.25;
    const suit = settings.survival !== "relaxed" && (this.time.now < this.suitShownUntil || this.state.eng.suit < max - 0.5 || low);
    const col = Math.floor(this.player.x / TILE);
    const power = !!this.power?.haze || (this.mapDef.id === "surface" && col >= 26 && col <= 90 && this.state.flags.batteryRestored && this.nearBaseMachine());
    return { suit, power };
  }

  private nearBaseMachine(): boolean {
    return !!this.target && ["battery", "base_terminal", "dist_console"].includes(this.target.o.id);
  }

  /** Phase 5: Laika's sprite follows her equipment and cosmetics (generated once per look). */
  private refreshLook(): void {
    if (!this.player) return;
    const key = ensureLaikaLook(this, lookOf(this.state));
    this.player.setLookTexture(key, this.state.abilities.thrusters);
  }

  /**
   * Phase 5: one primary navigation indicator. The waypoint follows the real route (lifts, the
   * habitat ladder, around walls). Guided: a marker over the next place, or an arrow at the screen
   * edge when it is off-screen. Explorer: only the small direction arrow in the objective line
   * (the marker appears when hints kick in). Minimal: nothing until the player asks (? button).
   */
  private updateGuidance(level: number, time: number): void {
    const { settings, ui } = svc();
    const hide = () => {
      this.guide.setVisible(false);
      this.wpMarker.setVisible(false);
    };
    const target = this.customTarget ?? getObjective(this.state).target ?? null;
    if (this.tutorial || !target || this.transitioning) {
      hide();
      ui.setDirection(null);
      return;
    }
    if (time >= this.wpAt) {
      this.wpAt = time + 450;
      this.wp = nextWaypoint(this.grid, this.state, this.mapDef.id, { col: Math.floor(this.player.x / TILE), row: Math.floor((this.player.feetY - 1) / TILE) }, target);
      if (this.customTarget && this.wp && this.wp.kind === "target" && this.wp.steps >= 0 && this.wp.steps <= 2) this.customTarget = null;
    }
    const wp = this.wp;
    if (!wp) {
      hide();
      ui.setDirection(null);
      return;
    }
    const dx = wp.x - this.player.x;
    const dy = wp.y - (this.player.feetY - 12);
    const dir = Math.abs(dx) < 14 && Math.abs(dy) < 28 ? "here" : Math.abs(dy) > Math.abs(dx) * 1.2 && Math.abs(dy) > 40 ? (dy < 0 ? "up" : "down") : dx < 0 ? "left" : "right";
    const asked = time < this.askGuideUntil;
    const mode = settings.guidance;
    ui.setDirection(mode === "minimal" && !asked && level < 2 ? null : dir);
    const show = mode === "guided" || asked || level >= 3 || (mode === "explorer" && level >= 2);
    // Close enough to use it: the interaction prompt takes over.
    const atTarget = this.target && wp.objectId === this.target.o.id;
    if (!show || atTarget || this.menu !== "none") {
      hide();
      return;
    }
    const cam = this.cameras.main;
    const sx = wp.x - cam.scrollX;
    const sy = wp.y - cam.scrollY;
    const bob = settings.reducedMotion ? 0 : Math.sin(time / 220) * 2;
    if (sx > 10 && sx < cam.width - 10 && sy > 10 && sy < cam.height - 10) {
      this.guide.setVisible(false);
      this.wpMarker.setVisible(true).setPosition(Math.round(wp.x), Math.round(wp.y - 10 + bob));
    } else {
      this.wpMarker.setVisible(false);
      const cx = cam.width / 2;
      const cy = cam.height / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const x = Phaser.Math.Clamp(cx + Math.cos(ang) * (cx - 18 + bob), 14, cam.width - 14);
      const y = Phaser.Math.Clamp(cy + Math.sin(ang) * (cy - 18 + bob), 14, cam.height - 14);
      this.guide.setVisible(true).setRotation(ang).setPosition(Math.round(x), Math.round(y));
    }
  }

  private benchSel: EquipmentId = "boots";
  private benchDetail = false;
  private journalView: { tab: JournalTab; sciCategory: ScienceCategory; sciOpen: string | null } = { tab: "gear", sciCategory: "geology", sciOpen: null };

  private openBasePanel(panel: "baseStatus" | "distribution" | "science" | "workbench" | "journal"): void {
    const { ui } = svc();
    if (this.menu !== "none" || this.tutorial) return;
    this.scene.pause();
    this.physics.pause();
    this.menu = "base";
    ui.clearTouch();
    ui.setMenuOpen(true);
    const mode = this.mode();
    this.power = computePower(this.state, mode);
    const close = () => this.resume();
    if (panel === "baseStatus") {
      const render = () => ui.showCustom(baseStatusCard(this.state, this.power, mode, this.baseDetailed, () => {
        this.baseDetailed = !this.baseDetailed;
        render();
      }, close));
      render();
    } else if (panel === "distribution") {
      let draft = { ...this.state.eng.alloc } as Record<OptionalSystem, boolean>;
      const render = () =>
        ui.showCustom(
          distributionCard(this.state, this.power, mode, draft, (d) => {
            draft = { ...d };
            for (const id of OPTIONAL_SYSTEMS) draft[id] = !!d[id];
            render();
          }, () => {
            this.resume();
            this.applyEffects(setAllocation(this.state, mode, draft), objectById("dist_console")!);
            this.syncBase();
          }, close),
        );
      render();
    } else if (panel === "workbench") {
      ui.peekInventory(0, true);
      const powered = isPowered(this.state);
      const cards = () => workbenchCards(this.state, powered);
      const first = cards().find((c) => c.status === "ready") ?? cards().find((c) => c.status !== "built") ?? cards()[0];
      if (first && !cards().some((c) => c.id === this.benchSel && c.status === "ready")) this.benchSel = first.id;
      let building = false;
      const render = () =>
        ui.showCustom(
          workbenchCard(cards(), { metal: this.state.inventory.metal, circuits: this.state.inventory.electronics }, this.benchSel, this.benchDetail, {
            select: (id) => {
              this.benchSel = id;
              render();
            },
            build: (id) => {
              if (building) return; // rapid clicks build once
              building = true;
              const fx = craft(this.state, id, powered);
              if (!fx.length) {
                building = false;
                return;
              }
              ui.peekInventory(0, false);
              this.resume();
              this.applyEffects(fx, objectById("workstation")!);
              ui.toast(`${EQUIPMENT[id].name.toUpperCase()} BUILT!`, "good", undefined, "milestone");
            },
            detail: () => {
              this.benchDetail = !this.benchDetail;
              render();
            },
            close: () => {
              ui.peekInventory(0, false);
              close();
            },
          }),
        );
      render();
    } else if (panel === "journal") {
      ui.setJournalBadge(false);
      const v = this.journalView;
      const render = () =>
        ui.showCustom(
          journalCard(this.state, v, {
            tab: (t) => {
              v.tab = t;
              render();
            },
            sciCategory: (c) => {
              v.sciCategory = c;
              v.sciOpen = null;
              render();
            },
            sciOpen: (id) => {
              v.sciOpen = id;
              render();
            },
            wear: (id) => {
              if (toggleCosmetic(this.state, id)) {
                this.refreshLook();
                this.save();
              }
              render();
            },
            close,
          }),
        );
      render();
    } else {
      const render = () =>
        ui.showCustom(scienceCard(this.state, this.sciCategory, this.sciOpen, (c) => {
          this.sciCategory = c;
          this.sciOpen = null;
          render();
        }, (id) => {
          this.sciOpen = id;
          render();
        }, close));
      render();
    }
  }



  /** Doors and bridges of this map that changed with the state (shutters, tower door, cache bridge). */
  private syncWorldGroups(animate: boolean): void {
    if (this.mapDef.id === "surface") return;
    const { audio } = svc();
    const changed = this.world.syncGroups(this.state, animate, (c, r, i, n) => {
      audio.sfx("bridge", { pitch: 1 + i * 0.04 });
      this.objects.sparkleAt(c * TILE + 8, r * TILE, 2);
      if (i === n - 1) audio.sfx("repair");
    });
    if (changed.length && animate) this.objects.syncCables(this.state, true);
  }

  /** Phase 3 travel between maps. Saves the arrival checkpoint FIRST, so a reload mid-way is safe. */
  private travel(connection: string, map: MapId, arrive: string): void {
    if (this.transitioning) return;
    const { ui, input, settings } = svc();
    const c = connectionById(connection);
    if (!c || !c.open(this.state)) return;
    this.transitioning = true;
    this.lockedUntil = this.time.now + 99999;
    this.state.checkpoint = arrive;
    if (!this.state.visitedCheckpoints.includes(arrive)) this.state.visitedCheckpoints.push(arrive);
    this.save();
    ui.setPrompt(null);
    ui.hideRead();
    ui.clearTouch();
    input.flush();
    const facing = this.player.facing;
    const go = () => this.scene.restart({ state: this.state, isNew: false, arrival: connection, facing } satisfies GameSceneData);
    ui.caption(c.id === "skyline" ? "Cable car humming" : c.id === "northGate" ? "Hatch clanking" : c.id === "crawler" ? "Crawler engine" : "Lift whirring");
    if (c.id === "crawler") {
      // A short, cinematic jump over 1,200 km (Laika does not walk it).
      ui.showTravel(map === "north" ? "1,200 km north..." : "Back home to the south...", settings.reducedMotion ? 900 : 2600);
      this.cameras.main.fadeOut(settings.reducedMotion ? 120 : 400, 0, 0, 0);
      this.time.delayedCall(settings.reducedMotion ? 900 : 2400, go);
      return;
    }
    svc().audio.sfx("door");
    if (settings.reducedMotion) this.time.delayedCall(120, go);
    else {
      this.cameras.main.fadeOut(360, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, go);
    }
    void map;
  }

  /** Map discovery, region title cards, arrival flags and one-time contextual tips. */
  private discoverHere(first: boolean): void {
    if (this.tutorial) return;
    const { ui, audio, settings } = svc();
    const col = Math.floor(this.player.x / TILE);
    const row = Math.floor((this.player.feetY - 1) / TILE);
    const d = discover(this.state, this.mapDef.id, col, row);
    let changed = false;
    for (const sec of d.sections) {
      changed = true;
      if (!first && this.mapDef.id !== "surface") ui.caption(`Map updated: ${sec.name}`);
    }
    for (const lm of d.landmarks) {
      changed = true;
      if (!first) ui.toast(`Landmark: ${lm.name}`, "info");
    }
    for (const f of d.flags) {
      changed = true;
      if (f === "relayCFound") {
        audio.sfx("reveal");
        ui.toast("Found it: Relay C, hidden inside the rock!", "good");
      }
    }
    for (const z of this.mapDef.tipZones ?? []) {
      if (this.state.seen.includes(z.id)) continue;
      if (col < z.rect.x0 || col > z.rect.x1 || row < z.rect.y0 || row > z.rect.y1) continue;
      if (z.id === "tip:needLamp" && this.state.abilities.headlamp) continue;
      this.state.seen.push(z.id);
      changed = true;
      if (z.id === "tip:needLamp") ui.toast("It gets dark down here. The survey lamp by the entrance would help.", "info");
      if (z.id === "tip:bootsRidge") {
        ui.toast(
          this.state.abilities.thrusters
            ? `Those ledges are high: jump, then press ${keyLabel(settings.bindings.jump)} again in mid-air for your Thruster Boots.`
            : "Those ledges are too high for now. Thruster Boots (outpost workstation) would reach them. Optional!",
          "info",
        );
      }
    }
    if (changed) {
      this.refreshHud();
      if (!first) this.save();
    }
  }


  private focusAt(x: number, y: number): void {
    if (this.camCtl.focus(x, y, 1900, this.time.now)) this.lockedUntil = this.time.now + 1900;
  }



  toggleMap(): void {
    const { ui } = svc();
    if (this.menu === "map") {
      worldMapUI().hide();
      this.resume();
      return;
    }
    if (this.menu !== "none" || this.tutorial || this.transitioning) return;
    this.save();
    this.scene.pause();
    this.physics.pause();
    this.menu = "map";
    ui.clearTouch();
    ui.setMenuOpen(true);
    const o = getObjective(this.state);
    worldMapUI().show({
      state: this.state,
      here: { map: this.mapDef.id, col: Math.floor(this.player.x / TILE), row: Math.floor((this.player.feetY - 1) / TILE) },
      target: o.target ?? null,
      objective: o.primary,
      onClose: () => this.toggleMap(),
      onPick: (id) => {
        this.customTarget = id;
        this.wpAt = 0;
        this.askGuideUntil = this.time.now + 30000;
        this.toggleMap();
        svc().ui.toast("Marker set", "info");
      },
    });
  }

  private syncReceiver(): void {
    if (isPowered(this.state) && this.state.flags.moduleInstalled) this.objects.setTexture("receiver", "receiver_on");
  }

  private extendBridge(): void {
    const { audio, ui } = svc();
    this.lockedUntil = this.time.now + 400 + BRIDGE_TILES.length * 110;
    this.camCtl.focus(206 * TILE, 22 * TILE, 450 + BRIDGE_TILES.length * 110 + 400, this.time.now);
    BRIDGE_TILES.forEach(([c, r], i) =>
      this.time.delayedCall(250 + i * 110, () => {
        this.world.setTiles([[c, r]], T.Bridge);
        audio.sfx("bridge", { pitch: 1 + i * 0.03 });
        this.objects.sparkleAt(c * TILE + 8, r * TILE, 2);
        if (i === BRIDGE_TILES.length - 1) {
          ui.toast("The bridge is out! The station is just across.", "good");
          audio.sfx("repair");
        }
      }),
    );
  }

  private focusOn(objectId: string): void {
    const p = this.objects.positionOf(objectId);
    if (this.camCtl.focus(p.x, p.y - 50, 1900, this.time.now)) this.lockedUntil = this.time.now + 1900;
  }

  private openTransmission(id: string, blocking: boolean): void {
    const { ui, audio, input } = svc();
    const t = TRANSMISSIONS[id];
    if (!t) return;
    if (blocking) audio.duckMusic(true);
    if (t.lines.some((l) => l.static)) {
      audio.sfx("static");
      ui.caption("Radio static");
    }
    ui.setPrompt(null);
    this.promptKey = "#refresh";
    ui.showTransmission(
      t,
      () => {
        audio.duckMusic(false);
        input.flush();
        if (blocking) this.lockedUntil = this.time.now + 150;
        this.lastTransClosedAt = this.time.now;
      },
      blocking,
    );
  }

  // ------------------------------------------------------------------
  // Checkpoints, regions, secrets
  // ------------------------------------------------------------------

  private checkpoints(): void {
    for (const o of this.mapDef.objects) {
      if (o.kind !== "checkpoint" || o.hidden || this.state.checkpoint === o.id) continue;
      const p = objectPos(o);
      if (Math.abs(p.x - this.player.x) < 14 && Math.abs(p.y - this.player.feetY) < 20) {
        this.state.checkpoint = o.id;
        const first = !this.state.visitedCheckpoints.includes(o.id);
        if (first) this.state.visitedCheckpoints.push(o.id);
        this.objects.setTexture(o.id, "checkpoint_on");
        if (first) {
          svc().audio.sfx("checkpoint");
          svc().ui.toast(`Checkpoint: ${o.label ?? ""}`, "good");
          this.r2React("checkpoint");
          this.objects.sparkleAt(p.x, p.y - 26, 6);
        }
        this.save();
      }
    }
  }

  private regions(): void {
    const { ui, audio } = svc();
    const col = Math.floor(this.player.x / TILE);
    const regions = this.mapDef.regions;
    const region = regions.find((r) => col >= r.x0 && col <= r.x1) ?? regions[0];
    const inShip = this.world.isInside("ship", this.player.x, this.player.feetY);
    const inStation = this.world.isInside("station", this.player.x, this.player.feetY);
    if (region.id !== this.regionId) {
      this.regionId = region.id;
      if (!this.regionsShown.has(region.id) && !(region.id === "station" && !inStation) && !this.tutorial) {
        this.regionsShown.add(region.id);
        ui.showRegion(region.name, `REGION ${String(region.regionNo ?? 1).padStart(2, "0")}`);
      }
      if (region.id === "outpost" && !this.state.flags.reachedOutpost) {
        this.state.flags.reachedOutpost = true;
        this.save();
      }
    }
    if (inStation && !this.regionsShown.has("station")) {
      this.regionsShown.add("station");
      ui.showRegion("Ares Research Station", "REGION 03");
    }
    if (inStation && !this.state.flags.reachedStation) {
      this.state.flags.reachedStation = true;
      this.refreshHud();
      this.save();
    }
    const theme = this.mapDef.theme.ambience;
    const storm = stormActive(this.state) && !this.state.flags.stormSheltered && this.mapDef.id === "surface" && !inShip && !inStation;
    const kind = theme === "depths" ? "depths" : theme === "ridge" || storm ? "ridge" : inShip ? "ship" : inStation ? "station" : "outside";
    const nearOutpost = this.mapDef.id === "surface" && isPowered(this.state) && col >= 30 && col <= 85 ? 1 : this.mapDef.id === "depths" && this.state.flags.circuitRestored ? 1 : 0;
    const k = `${kind}|${nearOutpost}`;
    if (k !== this.ambienceKey) {
      this.ambienceKey = k;
      audio.setAmbience(kind, nearOutpost);
    }
  }

  private onSecret(id: string): void {
    if (this.state.seen.includes(id)) return;
    this.state.seen.push(id);
    svc().audio.sfx("reveal");
    svc().ui.toast("You found a secret room!", "good");
    this.save();
  }

  // ------------------------------------------------------------------
  // HUD, saving, menus
  // ------------------------------------------------------------------

  private refreshHud(force = false): void {
    const { ui } = svc();
    const o = getObjective(this.state);
    const key = JSON.stringify(o.steps) + o.title + o.primary + JSON.stringify(o.optional);
    if (force || key !== this.objectiveKey) {
      this.objectiveKey = key;
      ui.setObjective(o, this.hints.level);
      this.wpAt = 0;
    }
    ui.setInventory(this.state.inventory);
    this.chapterCheck(o.chapter ?? null);
  }

  /**
   * Phase 5: chapter changes are a small milestone line plus a fading chapter label. No results
   * screen, no button to press, and Laika keeps moving.
   */
  private chapterCheck(ch: number | null): void {
    if (this.tutorial) return;
    if (this.lastChapter === undefined) {
      this.lastChapter = ch;
      return;
    }
    if (ch === this.lastChapter) return;
    const prev = this.lastChapter;
    this.lastChapter = ch;
    const { ui, audio } = svc();
    if (prev !== null && ch !== null && ch < prev) return; // never announce going "back"
    const done = prev !== null ? chapter(prev)?.done : undefined;
    if (done && prev !== 0) {
      ui.toast(done, "good", undefined, "milestone");
      audio.sfx("stageDone");
    }
    const next = ch !== null ? chapter(ch) : undefined;
    if (next) this.time.delayedCall(done ? 1600 : 200, () => ui.showChapter(next.label, next.title));
  }

  save(): void {
    this.lastSave = this.time.now;
    saveGame(svc().store, this.state);
  }

  private respawn(msg: string): void {
    if (this.tutorial) {
      this.teleport((stageDef(this.tutorial.stage)?.respawnCol ?? TUTORIAL_SPAWN.col) * TILE + 8, TUTORIAL_SPAWN.row * TILE);
      return;
    }
    const p = objectPos(this.checkpointHere());
    this.teleport(p.x, p.y);
    svc().ui.toast(msg);
  }

  togglePause(): void {
    const { ui } = svc();
    if (!this.scene.isActive() && !this.scene.isPaused()) return;
    if (this.menu === "map") {
      this.toggleMap();
      return;
    }
    if (this.menu === "base") {
      this.resume();
      return;
    }
    if (this.menu === "none") this.openPause();
    else if (this.menu === "pause" || this.menu === "confirm") this.resume();
    else if (this.menu === "settings" || this.menu === "controls") this.openPause();
    else if (this.menu === "complete") {
      ui.closeScreen();
      this.resume();
    }
  }

  private openPause(): void {
    const { ui } = svc();
    if (this.menu === "none") {
      this.save();
      this.scene.pause();
      this.physics.pause();
    }
    this.menu = "pause";
    ui.clearTouch();
    ui.setMenuOpen(true);
    const t = this.tutorial;
    ui.showPause({
      tutorial: t ? t.mode : null,
      onResume: () => this.resume(),
      onSettings: () => {
        this.menu = "settings";
        ui.showSettings(svc().settings, (s) => updateSettings(s), () => this.openPause());
      },
      onControls: () => {
        this.menu = "controls";
        ui.showControls(() => this.openPause());
      },
      onMap: t
        ? undefined
        : () => {
            this.resume();
            this.toggleMap();
          },
      onBase:
        !t && suitActive(this.state)
          ? () => {
              this.resume();
              this.openBasePanel("baseStatus");
            }
          : undefined,
      onJournal: t
        ? undefined
        : () => {
            this.resume();
            this.openBasePanel("journal");
          },
      onCheckpoint: () => {
        this.resume();
        this.respawn("Back at the last checkpoint.");
      },
      onSkipTutorial: () => {
        this.resume();
        this.skipTutorial();
      },
      onRestartTutorial: () => {
        this.resume();
        this.restartTutorial();
      },
      onEndReplay: () => {
        this.resume();
        this.endReplay();
      },
      onReplayTutorial:
        this.state.tutorial.status !== "active" && !t && this.mapDef.id === "surface"
          ? () => {
              this.resume();
              this.startReplay();
            }
          : undefined,
      onRestart: () => {
        this.menu = "confirm";
        ui.confirm(
          "Restart the adventure from the beginning? Your current progress will be erased.",
          "Restart",
          () => {
            deleteSave(svc().store);
            ui.closeScreen();
            this.menu = "none";
            this.scene.restart({ state: createNewState(), isNew: true } satisfies GameSceneData);
          },
          () => this.openPause(),
        );
      },
      onMenu: () => {
        this.save();
        ui.closeScreen();
        ui.showHud(false);
        this.menu = "none";
        this.scene.start("title");
      },
    });
  }

  private resume(): void {
    const { ui } = svc();
    ui.closeScreen();
    this.menu = "none";
    ui.clearTouch();
    ui.setMenuOpen(false);
    this.physics.resume();
    this.scene.resume();
  }


}
