/**
 * Region 06: THE NORTHERN FRONTIER (Phase 6). Pale ice near the north polar cap, 1,200 km from the
 * outpost, reached by the expedition crawler. One handcrafted map, read left to right:
 *
 *   1  Northern camp         crawler (return transport), checkpoint, recharge post
 *   -  Hidden ice room       behind the camp's rock knob (secret: a Golden Treat)
 *   2  Frost corridor        under an ice overhang: frosted instruments, a lost recording (sniff),
 *                            an old rover (secret); Thruster Boots reach a viewpoint on top (optional)
 *   3  Beacon field          four old navigation lights; one lamp is missing (sniff, dig, install)
 *   4  Boreal-3 station      two-paw door (R-2 holds a panel, Laika pulls the lever); R-2 scans the
 *                            frozen core scanner, which opens the roof hatch
 *   5  Observation point     a climb from the roof to the lookout: the observatory comes into view
 *   6  Lantern Observatory   final puzzle: sweep two panels, Ask R-2, aim the dish, send the signal
 *   7  Recovery landing site light the pad, sweep the marker, meet the ship
 *
 * Main route: 2-tile steps at most (basic jump). Everything here is fiction except where the
 * Science Journal says otherwise (north polar ice is real).
 */
import { B, T, type TerrainOp, type WorldObject } from "../world";
import type { MapDef } from "./types";

const fill = (t: T, x0: number, x1: number, y0: number, y1: number): TerrainOp => ({ op: "fill", t, x0, x1, y0, y1 });
const clear = (x0: number, x1: number, y0: number, y1: number): TerrainOp => ({ op: "clear", x0, x1, y0, y1 });
const surface = (t: T, x0: number, x1: number, row: number): TerrainOp => ({ op: "surface", t, x0, x1, row });
const back = (b: B, x0: number, x1: number, y0: number, y1: number): TerrainOp => ({ op: "back", b, x0, x1, y0, y1 });

export const NORTH_W = 170;
export const NORTH_H = 40;

/** Where Laika is out of the storm-free wind, used by the camera and ambience. */
export const NORTH_INTERIORS = {
  station: { x0: 83, x1: 102, y0: 21, y1: 29 },
  observatory: { x0: 135, x1: 143, y0: 19, y1: 27 },
};

const TERRAIN: TerrainOp[] = [
  // Map edges.
  fill(T.FrostRock, 0, 1, 0, NORTH_H - 1),
  fill(T.FrostRock, NORTH_W - 2, NORTH_W - 1, 0, NORTH_H - 1),

  // 1: camp, with a rock knob whose east face hides a small ice room.
  surface(T.Ice, 2, 26, 30),
  fill(T.FrostRock, 3, 9, 25, 29),
  clear(4, 9, 27, 29),
  back(B.Frost, 4, 9, 27, 29),

  // 2: frost corridor under an overhang (rows 27-29 open), with a boots-only climb onto it.
  surface(T.Ice, 27, 48, 30),
  fill(T.FrostRock, 28, 46, 20, 26),
  fill(T.IceLedge, 23, 25, 26, 26),
  fill(T.IceLedge, 19, 21, 22, 22),
  fill(T.IceLedge, 24, 26, 18, 18),

  // 3: beacon field, gentle one-tile steps.
  surface(T.Ice, 49, 56, 30),
  surface(T.Ice, 57, 64, 29),
  surface(T.Ice, 65, 72, 30),
  surface(T.Ice, 73, 81, 29),

  // 4: Boreal-3 station. West door (two-paw), roof hatch (opens after R-2's scan), scaffold steps.
  surface(T.Ice, 82, 103, 30),
  fill(T.Hull, 82, 103, 20, 20), // roof
  fill(T.Hull, 82, 82, 21, 26), // west wall above the door
  fill(T.Shutter, 82, 82, 27, 29), // the door
  fill(T.Hull, 103, 103, 21, 29), // east wall
  back(B.Lab, 83, 102, 21, 29),
  fill(T.Scaffold, 91, 93, 28, 28),
  fill(T.Scaffold, 94, 96, 26, 26),
  fill(T.Scaffold, 97, 99, 24, 24),
  fill(T.Scaffold, 100, 102, 22, 22),
  fill(T.Shutter, 99, 100, 20, 20), // roof hatch

  // 5: observation outcrop east of the roof, up to the lookout, then down to the observatory plain.
  surface(T.FrostRock, 104, 108, 20),
  surface(T.FrostRock, 109, 112, 18),
  surface(T.FrostRock, 113, 118, 16),
  surface(T.FrostRock, 119, 120, 18),
  surface(T.FrostRock, 121, 122, 20),
  surface(T.FrostRock, 123, 124, 22),
  surface(T.FrostRock, 125, 126, 24),
  surface(T.FrostRock, 127, 128, 26),

  // 6: the plain and the Lantern Observatory.
  surface(T.Ice, 129, 167, 28),
  fill(T.Hull, 134, 144, 18, 18), // roof
  fill(T.Hull, 134, 134, 19, 24), // west wall above the door
  fill(T.Shutter, 134, 134, 25, 27), // observatory door
  fill(T.Hull, 144, 144, 19, 24), // east wall (open doorway to the landing site below)
  back(B.Station, 135, 143, 19, 27),
];

const OBJECTS: WorldObject[] = [
  // ---- 1: camp ----
  { id: "crawler_north", kind: "transit", col: 13, row: 30, label: "expedition crawler", link: "crawler" },
  { id: "cp_north_crawler", kind: "checkpoint", col: 16, row: 30, label: "Crawler", hidden: true },
  { id: "cp_north_camp", kind: "checkpoint", col: 19, row: 30, label: "Northern Camp" },
  { id: "sign_north", kind: "log", col: 22, row: 30, label: "camp board", text: ["NORTHERN FRONTIER", "Lantern Search Network: camp 1", "Follow the lights."] },
  { id: "recharge_north", kind: "recharge", col: 25, row: 30, label: "camp charger" },
  { id: "secret_iceroom", kind: "secret", col: 7, row: 30, label: "ice room" },
  { id: "treat_north", kind: "pickup", col: 5, row: 30, item: "treat", label: "Golden Treat" },

  // ---- 2: frost corridor ----
  {
    id: "log_frost",
    kind: "log",
    col: 30,
    row: 30,
    label: "frosted logbook",
    text: [
      "SURVEY NOTE",
      "REAL: Mars has thick caps of water ice at its north pole.",
      "GAME: the search network and its lights are fiction.",
    ],
  },
  { id: "rec_north", kind: "buried", col: 36, row: 30, item: "recording", label: "lost recording" },
  { id: "old_rover", kind: "adventure", p6: "oldRover", col: 42, row: 30, label: "old rover" },
  { id: "formation_ice", kind: "adventure", p6: "formation", col: 46, row: 30, label: "ice layers" },
  { id: "north_view", kind: "adventure", p6: "viewpoint", col: 40, row: 20, label: "viewpoint" },

  // ---- 3: beacon field ----
  { id: "cp_north_field", kind: "checkpoint", col: 50, row: 30, label: "Beacon Field" },
  { id: "navlight_1", kind: "adventure", p6: "navLight", col: 53, row: 30, label: "nav light" },
  { id: "north_cache", kind: "buried", col: 57, row: 29, item: "metal", needs: "booster", label: "survey cache" },
  { id: "navlight_2", kind: "adventure", p6: "navLight", col: 60, row: 29, label: "nav light" },
  { id: "nav_lamp", kind: "buried", col: 64, row: 29, item: "navLamp", label: "beacon lamp" },
  { id: "navlight_3", kind: "adventure", p6: "navLight", col: 68, row: 30, label: "nav light" },
  { id: "chime", kind: "adventure", p6: "chime", col: 71, row: 30, label: "wind sensor" },
  { id: "navlight_4", kind: "adventure", p6: "navLight", col: 75, row: 29, label: "nav light" },
  { id: "boreal_r2", kind: "adventure", p6: "r2Panel", col: 78, row: 29, label: "rover panel" },
  { id: "boreal_lever", kind: "adventure", p6: "doorLever", col: 80, row: 29, label: "door lever" },

  // ---- 4: Boreal-3 ----
  { id: "cp_north_station", kind: "checkpoint", col: 84, row: 30, label: "Boreal-3" },
  { id: "core_scanner", kind: "adventure", p6: "coreScanner", col: 88, row: 30, label: "core scanner" },
  {
    id: "log_boreal",
    kind: "log",
    col: 86,
    row: 30,
    label: "search log",
    text: ["LANTERN SEARCH NETWORK", "Boreal-3: listening post.", "Every 88 minutes: call her name. Then listen."],
  },

  // ---- 5: lookout ----
  { id: "cp_north_lookout", kind: "checkpoint", col: 114, row: 16, label: "Lookout" },
  { id: "lookout", kind: "adventure", p6: "lookout", col: 117, row: 16, label: "lookout" },

  // ---- 6: observatory ----
  { id: "cp_north_obs", kind: "checkpoint", col: 129, row: 28, label: "Observatory" },
  { id: "obs_panel_1", kind: "adventure", p6: "obsPanel", col: 131, row: 28, label: "panel" },
  { id: "obs_panel_2", kind: "adventure", p6: "obsPanel", col: 133, row: 28, dx: -4, label: "panel" },
  {
    id: "obs_archive",
    kind: "log",
    col: 136,
    row: 28,
    label: "search archive",
    text: [
      "SEARCH ARCHIVE",
      "1957: a small dog's capsule goes silent.",
      "Years later: its beacon is heard again, near Mars.",
      "The Lantern Network is built to find her.",
      "Status: STILL LISTENING.",
    ],
  },
  { id: "obs_port", kind: "adventure", p6: "obsPort", col: 138, row: 28, label: "rover port" },
  { id: "obs_dish", kind: "adventure", p6: "obsDish", col: 140, row: 28, label: "dish control" },
  { id: "obs_monitor", kind: "adventure", p6: "obsMonitor", col: 142, row: 28, label: "radio monitor" },

  // ---- 7: landing site ----
  { id: "pad_light_1", kind: "adventure", p6: "padLight", col: 149, row: 28, label: "pad light" },
  { id: "pad_marker", kind: "adventure", p6: "padMarker", col: 155, row: 28, label: "pad marker" },
  { id: "pad_light_2", kind: "adventure", p6: "padLight", col: 161, row: 28, label: "pad light" },
  { id: "rescue_ship", kind: "adventure", p6: "rescueShip", col: 158, row: 28, label: "recovery ship" },
  { id: "cp_north_pad", kind: "checkpoint", col: 152, row: 28, label: "Landing Site" },
];

export const NORTHERN_FRONTIER: MapDef = {
  id: "north",
  name: "Northern Frontier",
  w: NORTH_W,
  h: NORTH_H,
  terrain: TERRAIN,
  objects: OBJECTS,
  regions: [{ id: "north", name: "Northern Frontier", x0: 0, x1: NORTH_W - 1, music: "game", ambience: "outside", regionNo: 6 }],
  sections: [
    { id: "n_iceroom", name: "Hidden Ice Room", region: "north", rect: { x0: 4, x1: 9, y0: 27, y1: 29 }, optional: true },
    { id: "n_camp", name: "Northern Camp", region: "north", rect: { x0: 2, x1: 26, y0: 18, y1: 30 } },
    { id: "n_view", name: "Ice Viewpoint", region: "north", rect: { x0: 19, x1: 46, y0: 10, y1: 21 }, optional: true },
    { id: "n_corridor", name: "Frost Corridor", region: "north", rect: { x0: 27, x1: 48, y0: 22, y1: 30 } },
    { id: "n_field", name: "Beacon Field", region: "north", rect: { x0: 49, x1: 81, y0: 18, y1: 30 } },
    { id: "n_station", name: "Boreal-3", region: "north", rect: { x0: 82, x1: 103, y0: 19, y1: 30 } },
    { id: "n_lookout", name: "Lookout", region: "north", rect: { x0: 104, x1: 128, y0: 6, y1: 26 } },
    { id: "n_obs", name: "Lantern Observatory", region: "north", rect: { x0: 129, x1: 144, y0: 10, y1: 28 } },
    { id: "n_pad", name: "Landing Site", region: "north", rect: { x0: 145, x1: 167, y0: 10, y1: 28 } },
  ],
  landmarks: [
    { id: "lm_observatory", name: "Lantern Observatory", col: 139, row: 16, seenFrom: { x0: 104, x1: NORTH_W - 1, y0: 0, y1: NORTH_H - 1 } },
    { id: "lm_lights", name: "Navigation Lights", col: 64, row: 27, seenFrom: { x0: 40, x1: 82, y0: 10, y1: 31 } },
    { id: "lm_boreal", name: "Boreal-3 Station", col: 92, row: 20, seenFrom: { x0: 60, x1: 103, y0: 10, y1: 31 } },
  ],
  secrets: [{ id: "secret_iceroom", rect: { x0: 4, x1: 9, y0: 27, y1: 29 } }],
  optionalZones: [
    { x0: 4, x1: 9, y0: 27, y1: 29 },
    { x0: 19, x1: 46, y0: 10, y1: 21 },
  ],
  theme: { backdrop: "north", dark: false, ambience: "ridge", particles: "frost", refY: 300 },
  decor: [
    { key: "camp_tent", col: 10, row: 30 },
    { key: "storage_box", col: 28, row: 30 },
    { key: "frost_instrument", col: 33, row: 30 },
    { key: "frost_instrument", col: 39, row: 30, flip: true },
    { key: "frost_instrument", col: 107, row: 20 },
    { key: "old_antenna", col: 86, row: 20 },
    { key: "obs_dome", col: 139, row: 18 },
    { key: "laika_badge", col: 139, row: 26, dy: -10 },
    { key: "pad_ring", col: 155, row: 28 },
    { key: "hoodoo", col: 47, row: 30, scale: 0.8, alpha: 0.9 },
  ],
  cables: [],
  lights: [],
  doors: {
    boreal: { tiles: [[82, 27], [82, 28], [82, 29]], when: (s) => s.flags.northDoorOpen },
    roof: { tiles: [[99, 20], [100, 20]], when: (s) => s.flags.coreScanned },
    observatory: { tiles: [[134, 25], [134, 26], [134, 27]], when: (s) => s.flags.lookoutReached },
  },
  bridges: {},
  frame: { x: 6, y: 4, w: 60, h: 14 },
};
