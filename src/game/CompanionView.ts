/**
 * Phase 6: Rover R-2 on screen. Movement rules live in systems/companion.ts (pure); this view runs
 * them on a timer (not every frame), interpolates the sprite, animates the wheels and eyes, and
 * shows a tiny symbol above R-2 for reactions. R-2 has no physics body, so it can never push or
 * block Laika.
 */
import Phaser from "phaser";
import { R2, R2_REACTIONS, type R2Eyes } from "../data/companion";
import { spawnBody, stepBody, type Leader, type R2Body } from "../systems/companion";
import type { WorldGrid } from "../systems/worldBuilder";
import { DEPTH } from "./WorldView";

const SYMBOL_TEX: Record<string, string> = { "?": "sym_q", "!": "sym_excl", "!!": "sym_excl2", "♥": "sym_heart", z: "sym_z", "✿": "sym_flower", "◎": "sym_scan" };

export class CompanionView {
  body: R2Body;
  private sprite: Phaser.GameObjects.Image;
  private symbol: Phaser.GameObjects.Image;
  private light: Phaser.GameObjects.Image;
  private eyes: R2Eyes = "normal";
  private eyesUntil = 0;
  private frame: 0 | 1 = 0;
  private wheelAt = 0;
  private thinkAt = 0;
  private dist = 0;
  /** A task (drive to an object and do something), then come back. */
  private task: { x: number; until: number; eyes: R2Eyes } | null = null;
  /** Stay put (holding a panel) until released. */
  holdX: number | null = null;
  reducedMotion = false;

  constructor(
    private scene: Phaser.Scene,
    private grid: WorldGrid,
    leader: Leader,
    private onSound: (name: string) => void,
    private onCaption: (text: string) => void,
  ) {
    this.body = spawnBody(grid, leader);
    this.sprite = scene.add.image(this.body.x, this.body.feetY, "r2_normal_0").setOrigin(0.5, 1).setDepth(DEPTH.player - 1);
    this.symbol = scene.add.image(0, 0, "sym_heart").setOrigin(0.5, 1).setDepth(DEPTH.fx).setVisible(false);
    this.light = scene.add.image(0, 0, "glow").setDepth(DEPTH.fx - 1).setTint(0xbfe8ff).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(0.6);
  }

  get x(): number {
    return this.body.x;
  }
  get feetY(): number {
    return this.body.feetY;
  }

  /** R-2 drives to a spot, shows an expression for a moment, then returns to following. */
  doTask(x: number, eyes: R2Eyes, ms = 1400): void {
    this.task = { x, until: this.scene.time.now + ms + 900, eyes };
  }

  react(key: keyof typeof R2_REACTIONS | string, now: number): void {
    const r = R2_REACTIONS[key];
    if (!r) return;
    this.setEyes(r.eyes, now, 1800);
    if (r.symbol) this.showSymbol(r.symbol);
    if (r.sound) this.onSound(r.sound);
    if (r.caption) this.onCaption(r.caption);
  }

  setEyes(e: R2Eyes, now: number, ms: number): void {
    this.eyes = e;
    this.eyesUntil = now + ms;
  }

  showSymbol(s: string): void {
    const tex = SYMBOL_TEX[s];
    if (!tex) return;
    this.symbol.setTexture(tex).setVisible(true).setAlpha(1).setPosition(this.sprite.x, this.sprite.y - 22);
    this.scene.tweens.killTweensOf(this.symbol);
    this.scene.tweens.add({ targets: this.symbol, y: this.sprite.y - (this.reducedMotion ? 22 : 30), alpha: 0, delay: 900, duration: 700, onComplete: () => this.symbol.setVisible(false) });
  }

  /** Place R-2 next to Laika at once (map arrival, ladders). */
  snap(leader: Leader): void {
    this.body = spawnBody(this.grid, leader);
    this.sprite.setPosition(this.body.x, this.body.feetY);
  }

  update(leader: Leader, time: number, delta: number, opts: { glow: boolean }): void {
    if (time >= this.thinkAt) {
      const dt = time - (this.thinkAt - R2.thinkMs);
      this.thinkAt = time + R2.thinkMs;
      let goal: number | undefined;
      if (this.task) goal = time < this.task.until - 900 ? this.task.x : undefined;
      if (this.task && time > this.task.until) this.task = null;
      if (this.holdX !== null) goal = this.holdX;
      const before = this.body.x;
      const res = stepBody(this.body, leader, this.grid, Math.max(16, Math.min(dt, 200)), goal);
      if (res === "teleport") this.poof();
      this.dist += Math.abs(this.body.x - before);
      if (this.task && Math.abs(this.body.x - this.task.x) < 20) this.setEyes(this.task.eyes, time, 600);
    }
    // Smooth the sprite towards the body (no physics).
    const k = Math.min(1, delta / 90);
    this.sprite.x += (this.body.x - this.sprite.x) * k;
    this.sprite.y += (this.body.feetY - this.sprite.y) * Math.min(1, delta / 60);
    this.sprite.setFlipX(this.body.facing < 0);
    if (this.body.moving && time >= this.wheelAt) {
      this.wheelAt = time + 120;
      this.frame = this.frame ? 0 : 1;
    }
    if (time > this.eyesUntil) this.eyes = this.body.moving ? "normal" : time % 6000 < 180 ? "sleepy" : "normal";
    const key = `r2_${this.eyes}_${this.frame}`;
    if (this.sprite.texture.key !== key) this.sprite.setTexture(key);
    if (this.symbol.visible) this.symbol.x = this.sprite.x;
    // Illuminate: a soft light around R-2 in dark places.
    this.light.setPosition(this.sprite.x, this.sprite.y - 10).setAlpha(opts.glow ? 0.45 : 0);
  }

  private poof(): void {
    this.sprite.setPosition(this.body.x, this.body.feetY);
    if (this.reducedMotion) return;
    this.sprite.setAlpha(0);
    this.scene.tweens.add({ targets: this.sprite, alpha: 1, duration: 260 });
  }

  destroy(): void {
    this.sprite.destroy();
    this.symbol.destroy();
    this.light.destroy();
  }
}
