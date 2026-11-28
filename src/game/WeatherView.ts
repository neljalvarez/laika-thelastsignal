/**
 * Phase 6: the sky's mood on screen: a light colour wash for the time of day, a few stars at night,
 * dust haze and a bounded dust emitter during storms. Everything is screen-fixed and capped, and
 * the accessibility settings (stable lighting, reduced weather, reduced motion) are applied in
 * systems/weather.weatherLook before anything is drawn.
 */
import Phaser from "phaser";
import { VIEW_H, VIEW_W } from "../config/constants";
import type { WeatherLook } from "../systems/weather";
import { DEPTH } from "./WorldView";

export class WeatherView {
  private wash: Phaser.GameObjects.Rectangle;
  private haze: Phaser.GameObjects.Rectangle;
  private stars: Phaser.GameObjects.Image[] = [];
  private dust: Phaser.GameObjects.Particles.ParticleEmitter;
  private cur = { tint: -1, wash: -1, haze: -1, particles: -1, stars: false };

  constructor(private scene: Phaser.Scene) {
    const w = scene.scale.width;
    this.wash = scene.add.rectangle(0, 0, w, VIEW_H, 0xffffff, 1).setAlpha(0).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.fx - 2).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.haze = scene.add.rectangle(0, 0, w, VIEW_H, 0xd9a070, 1).setAlpha(0).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.fx - 1);
    for (let i = 0; i < 26; i++) {
      const x = (i * 97) % w;
      const y = (i * 53) % 90;
      this.stars.push(scene.add.image(x, y, "px_frost").setScrollFactor(0).setDepth(DEPTH.sky + 1).setAlpha(0));
    }
    this.dust = scene.add.particles(0, 0, "px_dust", {
      x: { min: -40, max: VIEW_W },
      y: { min: 0, max: VIEW_H },
      speedX: { min: 120, max: 220 },
      speedY: { min: -10, max: 20 },
      lifespan: 2600,
      alpha: { start: 0.8, end: 0 },
      scale: { min: 1, max: 2 },
      frequency: -1,
      maxAliveParticles: 70,
    });
    this.dust.setScrollFactor(0).setDepth(DEPTH.fx);
    scene.time.addEvent({ delay: 100, loop: true, callback: () => this.emit() });
  }

  private emit(): void {
    if (this.cur.particles > 0) this.dust.explode(Math.max(1, Math.round(this.cur.particles / 14)));
  }

  apply(look: WeatherLook, instant = false): void {
    const s = this.scene;
    if (look.tint !== this.cur.tint || look.tintAlpha !== this.cur.wash) {
      this.cur.tint = look.tint;
      this.cur.wash = look.tintAlpha;
      // MULTIPLY with a lighter colour = a gentle wash (alpha keeps it readable).
      this.wash.setFillStyle(look.tint, 1);
      s.tweens.killTweensOf(this.wash);
      if (instant) this.wash.setAlpha(look.tintAlpha);
      else s.tweens.add({ targets: this.wash, alpha: look.tintAlpha, duration: 2500 });
    }
    if (look.haze !== this.cur.haze) {
      this.cur.haze = look.haze;
      s.tweens.killTweensOf(this.haze);
      if (instant) this.haze.setAlpha(look.haze);
      else s.tweens.add({ targets: this.haze, alpha: look.haze, duration: 3000 });
    }
    this.cur.particles = look.particles;
    if (look.stars !== this.cur.stars) {
      this.cur.stars = look.stars;
      for (const st of this.stars) {
        s.tweens.killTweensOf(st);
        if (instant) st.setAlpha(look.stars ? 0.8 : 0);
        else s.tweens.add({ targets: st, alpha: look.stars ? 0.8 : 0, duration: 2500 });
      }
    }
  }

  destroy(): void {
    this.wash.destroy();
    this.haze.destroy();
    for (const st of this.stars) st.destroy();
    this.dust.destroy();
  }
}
