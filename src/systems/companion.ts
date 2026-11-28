/**
 * Phase 6: Rover R-2's movement, as pure rules over the tile grid (no Phaser), so it can be tested.
 *
 * R-2 rolls along standing cells (the same ones Laika's navigation solver uses). It never collides
 * with Laika and never blocks her. It follows a little behind, stops when she stops, climbs small
 * steps, and when it cannot keep up (a big jump, a ladder, a gap, being too far away or stuck for a
 * moment) it simply reappears safely next to her. An escort can therefore never fail a mission.
 */
import { R2 } from "../data/companion";
import { canStand } from "./navigation";
import type { WorldGrid } from "./worldBuilder";

export interface R2Body {
  x: number;
  /** Bottom of the wheels (px). */
  feetY: number;
  facing: 1 | -1;
  moving: boolean;
  stuckMs: number;
}

export interface Leader {
  x: number;
  feetY: number;
  facing: 1 | -1;
}

const TILE = 16;
const rowOf = (feetY: number) => Math.floor((feetY - 1) / TILE);
const feetOf = (row: number) => (row + 1) * TILE;

/** Nearest standing row in a column near `row`: same row, then up to `climb`, then falling down. */
export function groundRow(g: WorldGrid, col: number, row: number, climb = R2.climbTiles, fall = 10): number | null {
  if (canStand(g, col, row)) return row;
  for (let d = 1; d <= climb; d++) if (canStand(g, col, row - d)) return row - d;
  for (let d = 1; d <= fall; d++) if (canStand(g, col, row + d)) return row + d;
  return null;
}

/** A safe place next to the leader (behind her if possible). Always returns a position. */
export function safeSpot(g: WorldGrid, l: Leader): { x: number; feetY: number } {
  const lc = Math.floor(l.x / TILE);
  const lr = rowOf(l.feetY);
  for (const off of [-l.facing * 2, -l.facing, l.facing, 0]) {
    const c = lc + off;
    for (const r of [lr, lr - 1, lr + 1, lr + 2]) {
      if (canStand(g, c, r)) return { x: c * TILE + 8, feetY: feetOf(r) };
    }
  }
  return { x: l.x, feetY: l.feetY };
}

export function spawnBody(g: WorldGrid, l: Leader): R2Body {
  const p = safeSpot(g, l);
  return { x: p.x, feetY: p.feetY, facing: l.facing, moving: false, stuckMs: 0 };
}

/**
 * Moves R-2 one step. `goalX` is where it wants to be (behind Laika, or a task spot).
 * Returns "teleport" when it had to reappear next to Laika.
 */
export function stepBody(b: R2Body, l: Leader, g: WorldGrid, dtMs: number, goalX?: number): "move" | "idle" | "teleport" {
  const dt = Math.min(dtMs, 100) / 1000;
  const target = goalX ?? l.x - l.facing * R2.followGap;
  const far = Math.abs(l.x - b.x) > R2.teleportDist || Math.abs(l.feetY - b.feetY) > 6 * TILE;
  if (far && goalX === undefined) return teleport(b, g, l);
  const dx = target - b.x;
  if (Math.abs(dx) < R2.stopGap) {
    b.moving = false;
    b.stuckMs = 0;
    return "idle";
  }
  const dir: 1 | -1 = dx > 0 ? 1 : -1;
  b.facing = dir;
  const speed = Math.abs(l.x - b.x) > 90 ? R2.catchUpSpeed : R2.speed;
  const nx = b.x + dir * Math.min(Math.abs(dx), speed * dt);
  const col = Math.floor(nx / TILE);
  const row = groundRow(g, col, rowOf(b.feetY));
  if (row === null) {
    b.moving = false;
    b.stuckMs += dtMs;
    if (b.stuckMs > R2.stuckMs && goalX === undefined) return teleport(b, g, l);
    return "idle";
  }
  b.x = nx;
  b.feetY = feetOf(row);
  b.moving = true;
  b.stuckMs = 0;
  return "move";
}

function teleport(b: R2Body, g: WorldGrid, l: Leader): "teleport" {
  const p = safeSpot(g, l);
  b.x = p.x;
  b.feetY = p.feetY;
  b.facing = l.facing;
  b.moving = false;
  b.stuckMs = 0;
  return "teleport";
}

/** Reaction cooldown: R-2 reacts at most once per cooldown, and repeats the same reaction only rarely. */
export class ReactionGate {
  private last = -Infinity;
  private lastKey = "";
  allow(key: string, now: number, force = false): boolean {
    const wait = key === this.lastKey ? R2.reactionCooldownMs * 3 : R2.reactionCooldownMs;
    if (!force && now - this.last < wait) return false;
    this.last = now;
    this.lastKey = key;
    return true;
  }
}
