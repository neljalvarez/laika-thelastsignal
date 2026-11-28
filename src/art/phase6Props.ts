/**
 * Phase 6 art, drawn in code like everything else: Rover R-2 (frames x eye shapes), its little
 * symbols, the Northern Frontier's machines and landmarks, the recovery ship, and new habitat
 * souvenirs. Integer pixels, the shared palette, dark outlines.
 */
import { C } from "./palette";
import type { Painter } from "./painter";
import type { PropDef } from "./props";

const ICE = "#dfeaf5";
const FROST = "#c9d8ea";

function box(p: Painter, x: number, y: number, w: number, h: number, fill: string): void {
  p.rect(x, y, w, h, C.out).rect(x + 1, y + 1, w - 2, h - 2, fill);
}

// ---------------------------------------------------------------- R-2
type Eyes = "normal" | "happy" | "scan" | "sleepy" | "surprised";

function r2(p: Painter, eyes: Eyes, frame: 0 | 1, wreck = false): void {
  // Antenna and sensor mast.
  p.vline(5, 1, 6, C.out).px(5, 0, wreck ? C.steel : C.yellow);
  p.rect(14, 3, 4, 3, C.out).rect(15, 4, 2, 1, wreck ? C.steelD : C.water);
  p.vline(16, 6, 7, C.out);
  // Body.
  box(p, 2, 7, 18, 8, wreck ? C.steel : C.hullL);
  p.rect(3, 13, 16, 1, C.hullD);
  p.rect(3, 8, 3, 2, C.red);
  // Face screen.
  box(p, 8, 8, 9, 5, C.navy);
  const e = wreck ? C.steelD : C.water;
  if (eyes === "normal") p.rect(10, 9, 2, 2, e).rect(14, 9, 2, 2, e);
  if (eyes === "surprised") p.rect(10, 9, 2, 3, e).rect(14, 9, 2, 3, e);
  if (eyes === "happy") p.px(10, 10, e).px(11, 9, e).px(12, 10, e).px(13, 10, e).px(14, 9, e).px(15, 10, e);
  if (eyes === "scan") p.rect(9, 10, 7, 1, frame ? C.mint : e);
  if (eyes === "sleepy") p.rect(10, 10, 2, 1, e).rect(14, 10, 2, 1, e);
  // Wheels (three, bogie style); frame 1 turns the hubs.
  for (const wx of [3, 9, 15]) {
    p.rect(wx, 15, 5, 4, C.out).rect(wx + 1, 16, 3, 2, C.steelD);
    p.px(wx + (frame ? 1 : 3), 16, C.steelL);
  }
}

const R2_SIZE = { w: 22, h: 19 };
const EYES: Eyes[] = ["normal", "happy", "scan", "sleepy", "surprised"];

// ---------------------------------------------------------------- symbols over R-2
const SYMBOLS: Record<string, string[]> = {
  sym_heart: [".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."],
  sym_excl: ["yy", "yy", "yy", "yy", "..", "yy"],
  sym_excl2: ["yy.yy", "yy.yy", "yy.yy", "yy.yy", ".....", "yy.yy"],
  sym_q: [".yyy.", "y...y", "...y.", "..y..", ".....", "..y.."],
  sym_z: ["bbbb", "..b.", ".b..", "bbbb"],
  sym_flower: [".m.m.", "mmymm", ".mmm.", "..g..", ".gg.."],
  sym_scan: [".ccc.", "c...c", "c.c.c", "c...c", ".ccc."],
};
const SYM_PAL: Record<string, string> = { r: C.red, y: C.yellow, b: C.blueL, m: "#f08a9a", g: C.green, c: C.mint };

function sym(g: string[]): PropDef {
  return {
    w: g[0].length + 2,
    h: g.length + 2,
    draw: (p) => {
      g.forEach((row, y) =>
        [...row].forEach((ch, x) => {
          if (ch === ".") return;
          for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.px(x + 1 + dx, y + 1 + dy, C.out);
        }),
      );
      g.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && p.px(x + 1, y + 1, SYM_PAL[ch])));
    },
  };
}

// ---------------------------------------------------------------- north machines
function navLight(on: boolean, empty: boolean): PropDef {
  return {
    w: 12,
    h: 32,
    draw: (p) => {
      p.rect(5, 8, 2, 24, C.out).rect(5, 8, 1, 24, C.steel);
      p.rect(1, 29, 10, 3, C.out).rect(2, 30, 8, 1, C.steelD);
      box(p, 2, 0, 8, 9, C.steelD);
      if (!empty) p.rect(3, 1, 6, 7, on ? C.yellow : "#6a6650").rect(4, 2, 2, 2, on ? C.cream : "#86826a");
      p.rect(2, 9, 8, 1, FROST);
    },
  };
}

function crawler(on: boolean): PropDef {
  return {
    w: 44,
    h: 26,
    draw: (p) => {
      box(p, 4, 4, 34, 14, C.hullL);
      p.rect(5, 15, 32, 2, C.hullD);
      box(p, 26, 6, 10, 7, C.navy);
      p.rect(27, 7, 8, 5, on ? C.glass : C.steelD);
      p.rect(6, 6, 16, 2, C.red);
      p.rect(10, 0, 2, 4, C.out).px(10, 0, on ? C.yellow : C.steel);
      for (const wx of [4, 14, 24, 34]) p.rect(wx, 18, 7, 7, C.out).rect(wx + 1, 19, 5, 5, C.steelD).px(wx + 3, 21, C.steelL);
      p.rect(38, 10, 4, 3, C.out).px(39, 11, on ? C.yellow : C.steel);
    },
  };
}

function obsPanel(dusty: boolean): PropDef {
  return {
    w: 20,
    h: 16,
    draw: (p) => {
      p.rect(9, 9, 2, 7, C.out);
      box(p, 0, 2, 20, 8, C.blue);
      for (let x = 3; x < 18; x += 4) p.vline(x, 3, 8, C.blueL);
      if (dusty) p.dither(1, 3, 18, 6, C.dust, C.soilL, 0.6);
    },
  };
}

function console(screen: string, w = 14, h = 18, arrow?: string): PropDef {
  return {
    w,
    h,
    draw: (p) => {
      box(p, 1, 4, w - 2, h - 4, C.steel);
      box(p, 3, 6, w - 6, 6, C.navy);
      p.rect(4, 7, w - 8, 4, screen);
      if (arrow === "up") p.px(Math.floor(w / 2), 7, C.out).rect(Math.floor(w / 2) - 1, 8, 3, 1, C.out).px(Math.floor(w / 2), 9, C.out).px(Math.floor(w / 2), 10, C.out);
      p.rect(3, 0, 2, 4, C.out);
    },
  };
}

function padLight(on: boolean): PropDef {
  return {
    w: 10,
    h: 14,
    draw: (p) => {
      p.rect(4, 4, 2, 10, C.out);
      box(p, 1, 0, 8, 6, C.steelD);
      p.rect(2, 1, 6, 4, on ? "#ff6a5a" : "#5a3a3a");
    },
  };
}

function padMarker(dusty: boolean): PropDef {
  return {
    w: 24,
    h: 6,
    draw: (p) => {
      p.rect(0, 2, 24, 4, C.out).rect(1, 3, 22, 2, dusty ? C.dust : C.yellow);
      if (!dusty) for (let x = 2; x < 22; x += 4) p.rect(x, 3, 2, 2, C.out);
      else p.dither(1, 3, 22, 2, C.soilL, C.dust, 0.5);
    },
  };
}

function rescueShip(p: Painter): void {
  // A rounded lander with legs, a big window and a red stripe.
  p.dome(28, 30, 22, C.out);
  p.dome(28, 29, 21, C.hullL);
  p.rect(7, 29, 42, 18, C.out).rect(8, 29, 40, 17, C.hullL);
  p.rect(8, 34, 40, 3, C.red);
  box(p, 21, 12, 14, 11, C.navy);
  p.rect(22, 13, 12, 9, C.glass).rect(23, 14, 4, 3, C.glassL);
  box(p, 24, 37, 8, 10, C.steel);
  p.rect(26, 39, 4, 6, C.navy);
  for (const lx of [6, 46]) p.rect(lx, 45, 4, 10, C.out).rect(lx + 1, 45, 2, 9, C.steel).rect(lx - 2, 54, 8, 2, C.out);
  p.rect(27, 2, 2, 7, C.out).px(27, 1, C.yellow);
}

// ---------------------------------------------------------------- decor
function frostInstrument(p: Painter): void {
  p.rect(6, 6, 2, 16, C.out);
  box(p, 1, 0, 12, 8, C.steel);
  p.rect(2, 1, 10, 2, ICE).dither(2, 3, 10, 4, FROST, C.steelL, 0.5);
  p.rect(2, 20, 10, 2, ICE);
}

function obsDome(p: Painter): void {
  p.dome(40, 40, 36, C.out);
  p.dome(40, 39, 35, C.hullL);
  p.dome(40, 39, 30, C.hull);
  p.rect(36, 4, 8, 36, C.navy).rect(37, 5, 6, 35, C.steelD);
  // the big dish on top
  p.rect(48, 0, 22, 4, C.out).rect(49, 1, 20, 2, C.hullL).rect(57, 4, 3, 6, C.out);
}

function obsFar(p: Painter): void {
  p.dome(30, 30, 24, "#8a94b8");
  p.dome(30, 30, 20, "#a8b2d2");
  p.rect(34, 0, 18, 3, "#8a94b8").rect(42, 3, 2, 6, "#8a94b8");
  p.rect(4, 30, 52, 4, "#7a84a8");
}

function laikaBadge(p: Painter): void {
  // An original round badge: a small dog head in a bubble helmet and a star (the network's emblem).
  p.disc(9, 9, 9, C.out).disc(9, 9, 8, C.navy).disc(9, 10, 5, C.glass);
  p.rect(6, 8, 6, 5, C.orange).rect(7, 10, 4, 3, C.cream).px(8, 10, C.out).px(10, 10, C.out).px(9, 12, C.out);
  p.rect(5, 6, 2, 3, C.soil).rect(11, 6, 2, 3, C.soil);
  p.px(9, 2, C.yellow).px(8, 3, C.yellow).px(10, 3, C.yellow).px(9, 3, C.yellow);
}

function padRing(p: Painter): void {
  p.rect(0, 2, 64, 4, C.out).rect(1, 3, 62, 2, C.steelD);
  for (let x = 3; x < 62; x += 6) p.rect(x, 3, 3, 1, C.yellow);
}

function formation(p: Painter): void {
  p.rect(1, 2, 18, 13, C.out);
  const bands = ["#c97a4a", "#e0a070", "#b8603a", ICE, "#d08a5a", "#a85a3a"];
  bands.forEach((b, i) => p.rect(2, 3 + i * 2, 16, 2, b));
  p.rect(0, 14, 20, 1, C.out);
}

function oldRover(p: Painter): void {
  box(p, 1, 4, 18, 8, "#b8b0a0");
  box(p, 4, 0, 10, 6, C.navy);
  p.rect(5, 1, 8, 4, C.mint).px(7, 2, C.out).px(11, 2, C.out).rect(7, 4, 5, 1, C.out);
  for (const wx of [1, 13]) p.rect(wx, 12, 6, 4, C.out).rect(wx + 1, 13, 4, 2, C.steelD);
  p.rect(2, 5, 16, 1, ICE);
}

function chime(p: Painter): void {
  p.rect(4, 6, 2, 18, C.out);
  p.rect(0, 4, 10, 2, C.out);
  for (const x of [1, 4, 8]) p.rect(x, 6, 1, 5 + (x % 3), C.steelL);
  p.rect(0, 22, 10, 2, C.out);
}

function viewpoint(p: Painter): void {
  p.rect(2, 2, 2, 16, C.out);
  p.rect(4, 2, 8, 6, C.out).rect(5, 3, 6, 4, "#4f8fe0").px(7, 4, C.cream).px(8, 5, C.cream);
}

function crate(p: Painter): void {
  box(p, 0, 2, 16, 10, C.yellowD);
  p.rect(1, 6, 14, 1, C.out).rect(7, 3, 2, 8, C.out);
  p.rect(2, 0, 4, 2, C.out).px(3, 1, C.steelL);
}

function shelterSign(p: Painter): void {
  p.rect(9, 10, 2, 8, C.out);
  box(p, 0, 0, 20, 11, C.cream);
  p.rect(3, 3, 14, 2, C.navy).rect(5, 6, 10, 2, C.navy).px(9, 2, C.red).px(10, 2, C.red);
}

function r2Post(p: Painter): void {
  p.rect(3, 6, 2, 12, C.out);
  box(p, 0, 0, 8, 8, C.steel);
  p.rect(2, 2, 4, 3, C.water);
}

function panelLow(p: Painter): void {
  box(p, 0, 0, 12, 10, C.steel);
  p.rect(2, 2, 8, 3, C.navy).rect(3, 3, 2, 1, C.mint).rect(2, 6, 8, 2, C.yellowD);
}

function lever(up: boolean): PropDef {
  return {
    w: 10,
    h: 16,
    draw: (p) => {
      box(p, 1, 8, 8, 8, C.steel);
      if (up) p.rect(4, 0, 2, 9, C.out).rect(3, 0, 4, 2, C.red);
      else p.rect(4, 6, 2, 3, C.out).rect(5, 2, 4, 2, C.red);
    },
  };
}

function scanner(frozen: boolean): PropDef {
  return {
    w: 18,
    h: 20,
    draw: (p) => {
      box(p, 1, 2, 16, 18, C.steel);
      box(p, 3, 4, 12, 6, C.navy);
      p.rect(4, 5, 10, 4, frozen ? FROST : C.mint);
      p.rect(3, 12, 12, 6, C.steelD).rect(5, 13, 8, 4, "#7a5a3a");
      if (frozen) p.rect(1, 0, 16, 3, ICE).dither(2, 11, 14, 8, ICE, C.steelL, 0.4);
    },
  };
}

function lookoutPost(p: Painter): void {
  p.rect(5, 6, 2, 12, C.out);
  box(p, 0, 2, 12, 5, C.steelD);
  p.rect(10, 3, 3, 3, C.out).px(11, 4, C.glass);
}

// ---------------------------------------------------------------- habitat souvenirs
function decoR2Dock(p: Painter): void {
  p.rect(0, 10, 26, 4, C.out).rect(1, 11, 24, 2, C.steel);
  p.rect(2, 4, 4, 6, C.out).rect(3, 5, 2, 4, C.mint);
  p.rect(20, 6, 4, 4, C.out).rect(21, 7, 2, 2, C.yellow);
}
function decoNorthPatch(p: Painter): void {
  box(p, 0, 0, 16, 16, C.navy);
  p.disc(8, 8, 5, ICE).rect(7, 3, 2, 10, C.yellow).rect(3, 7, 10, 2, C.yellow).px(8, 8, C.red);
}
function decoMiniObs(p: Painter): void {
  p.dome(9, 12, 8, C.out);
  p.dome(9, 11, 7, C.hullL);
  p.rect(0, 12, 18, 3, C.out).rect(1, 12, 16, 2, C.steel).rect(11, 1, 6, 2, C.out);
}
function decoRockGarden(p: Painter): void {
  p.rect(0, 8, 20, 4, C.out).rect(1, 9, 18, 2, C.soilD);
  p.rect(2, 4, 5, 5, C.out).rect(3, 5, 3, 3, "#c97a4a");
  p.rect(8, 2, 5, 7, C.out).rect(9, 3, 3, 5, ICE);
  p.rect(14, 5, 5, 4, C.out).rect(15, 6, 3, 2, "#b8603a");
}
function decoFlowerPot(p: Painter): void {
  p.rect(3, 8, 8, 6, C.out).rect(4, 9, 6, 4, C.soil);
  p.rect(6, 3, 2, 6, C.green).rect(4, 1, 6, 3, C.out).rect(5, 1, 4, 2, "#f08a9a").px(6, 2, C.yellow);
}

export const PHASE6_PROPS: Record<string, PropDef> = {
  ...Object.fromEntries(
    EYES.flatMap((e) =>
      ([0, 1] as const).map((f) => [`r2_${e}_${f}`, { ...R2_SIZE, draw: (p: Painter) => r2(p, e, f) }]),
    ),
  ),
  r2_wreck: { ...R2_SIZE, draw: (p) => r2(p, "sleepy", 0, true) },
  ...Object.fromEntries(Object.entries(SYMBOLS).map(([k, g]) => [k, sym(g)])),
  navlight_on: navLight(true, false),
  navlight_off: navLight(false, false),
  navlight_empty: navLight(false, true),
  crawler_on: crawler(true),
  crawler_off: crawler(false),
  obs_panel_dusty: obsPanel(true),
  obs_panel_clean: obsPanel(false),
  obs_port_off: console(C.steelD, 12, 14),
  obs_port_on: console(C.mint, 12, 14),
  obs_dish_off: console(C.steelD),
  obs_dish_on: console(C.glass, 14, 18, "up"),
  obs_monitor_off: console(C.steelD, 16, 20),
  obs_monitor_on: console(C.mint, 16, 20),
  pad_light_off: padLight(false),
  pad_light_on: padLight(true),
  pad_marker_dusty: padMarker(true),
  pad_marker_clean: padMarker(false),
  rescue_ship: { w: 56, h: 58, draw: rescueShip },
  frost_instrument: { w: 14, h: 22, draw: frostInstrument },
  obs_dome: { w: 80, h: 41, draw: obsDome },
  obs_far: { w: 60, h: 34, draw: obsFar },
  laika_badge: { w: 19, h: 19, draw: laikaBadge },
  pad_ring: { w: 64, h: 6, draw: padRing },
  formation: { w: 20, h: 15, draw: formation },
  old_rover: { w: 20, h: 16, draw: oldRover },
  chime: { w: 10, h: 24, draw: chime },
  viewpoint: { w: 12, h: 18, draw: viewpoint },
  r2_crate: { w: 16, h: 12, draw: crate },
  shelter_sign: { w: 20, h: 18, draw: shelterSign },
  r2_post: { w: 8, h: 18, draw: r2Post },
  r2_panel: { w: 12, h: 10, draw: panelLow },
  door_lever_down: lever(false),
  door_lever_up: lever(true),
  core_scanner_frozen: scanner(true),
  core_scanner_on: scanner(false),
  lookout_post: { w: 14, h: 18, draw: lookoutPost },
  deco_r2dock: { w: 26, h: 14, draw: decoR2Dock },
  deco_northpatch: { w: 16, h: 16, draw: decoNorthPatch },
  deco_miniobs: { w: 18, h: 15, draw: decoMiniObs },
  deco_rockgarden: { w: 20, h: 12, draw: decoRockGarden },
  deco_flowerpot: { w: 12, h: 14, draw: decoFlowerPot },
};
