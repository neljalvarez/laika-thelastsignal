/**
 * Phase 6: the ending. A short, restrained pixel-art sequence (about 40 s, skippable at any time):
 * the recovery ship on the pad, an astronaut waving, Laika running to her, R-2 rolling beside her,
 * lift-off, Mars shrinking, Earth, a warm home, and a text-only dedication to the real Laika.
 * Then the only completion screen in the game: LAIKA MADE IT HOME.
 */
import Phaser from "phaser";
import { svc } from "../app";
import { VIEW_H } from "../config/constants";
import { DEDICATION } from "../data/story";
import { EQUIPMENT_ORDER } from "../data/equipment";
import { finishEnding } from "../systems/campaign";
import { hasGear } from "../systems/crafting";
import { journal } from "../systems/mission";
import { browserStore, saveGame } from "../systems/save";
import type { GameState } from "../systems/state";
import type { GameSceneData } from "./GameScene";

export interface EndingSceneData {
  state: GameState;
  replay?: boolean;
}

export class EndingScene extends Phaser.Scene {
  private state!: GameState;
  private replay = false;
  private done = false;
  private beats: Phaser.Time.TimerEvent[] = [];

  constructor() {
    super("ending");
  }

  init(data: EndingSceneData): void {
    this.state = data.state;
    this.replay = !!data.replay;
    this.done = false;
    this.beats = [];
  }

  create(): void {
    const { ui, audio, input, settings } = svc();
    ui.showHud(false);
    ui.setPrompt(null);
    audio.playMusic("ending");
    const W = this.scale.width;
    const H = VIEW_H;
    const cam = this.cameras.main;
    cam.setBackgroundColor("#1a1230");
    cam.fadeIn(800, 0, 0, 0);
    const rm = settings.reducedMotion;

    // ---- Scene 1: the landing pad at dusk ----
    const sky = this.add.rectangle(0, 0, W, H, 0x3a2a5a).setOrigin(0, 0);
    const stars = this.add.graphics();
    for (let i = 0; i < 50; i++) stars.fillStyle(0xffffff, 0.5 + (i % 3) * 0.15).fillRect((i * 89) % W, (i * 37) % 150, 1, 1);
    const glow = this.add.rectangle(0, 150, W, 50, 0x8a5a9a, 0.5).setOrigin(0, 0);
    const obs = this.add.image(W * 0.2, 200, "obs_far").setOrigin(0.5, 1).setAlpha(0.9);
    const ground = this.add.rectangle(0, 200, W, H - 200, 0xc9d8ea).setOrigin(0, 0);
    const edge = this.add.rectangle(0, 200, W, 2, 0xffffff).setOrigin(0, 0);
    const pad = this.add.image(W / 2, 200, "pad_ring").setOrigin(0.5, 0.5);
    const ship = this.add.image(W / 2 + 60, 200, "rescue_ship").setOrigin(0.5, 1);
    const laika = this.add.sprite(70, 200, "laika").setOrigin(0.5, 1).play("laika_idle");
    const r2 = this.add.image(44, 200, "r2_happy_0").setOrigin(0.5, 1);
    const astro = this.astronaut(W / 2 + 60, 196);
    astro.setAlpha(0);
    const scene1 = [sky, stars, glow, obs, ground, edge, pad, ship, laika, r2, astro];

    const caption = this.add.text(W / 2, 40, "", { fontFamily: "Pixelify Sans, monospace", fontSize: "12px", color: "#fff1d0", align: "center" }).setOrigin(0.5, 0.5).setResolution(2);
    const say = (t: string) => caption.setText(t);

    const at = (ms: number, f: () => void) => this.beats.push(this.time.delayedCall(rm ? ms * 0.6 : ms, f));
    at(900, () => {
      this.tweens.add({ targets: astro, alpha: 1, y: 200, duration: 600 });
      say("A friendly wave.");
    });
    at(2600, () => {
      laika.play("laika_run");
      this.tweens.add({ targets: laika, x: W / 2 + 34, duration: rm ? 300 : 1500, onComplete: () => laika.play("laika_celebrate") });
      this.tweens.add({ targets: r2, x: W / 2 + 8, duration: rm ? 300 : 1800 });
      say("Laika runs to her.");
    });
    at(5200, () => say("R-2 comes too."));
    at(7400, () => {
      say("Going home.");
      for (const o of [laika, r2, astro]) this.tweens.add({ targets: o, alpha: 0, duration: 500 });
      this.tweens.add({ targets: ship, y: rm ? 120 : -80, duration: rm ? 600 : 2600, ease: "Quad.easeIn" });
    });
    // ---- Scene 2: Mars shrinks, Earth grows ----
    at(10600, () => {
      for (const o of scene1) o.destroy();
      say("");
      const g = this.add.graphics();
      const mars = { r: 90 };
      const earth = { r: 2 };
      const draw = () => {
        g.clear();
        g.fillStyle(0x0a0818, 1).fillRect(0, 0, W, H);
        for (let i = 0; i < 40; i++) g.fillStyle(0xffffff, 0.6).fillRect((i * 97) % W, (i * 61) % H, 1, 1);
        g.fillStyle(0xc25d35, 1).fillCircle(W * 0.3, H * 0.6, mars.r);
        g.fillStyle(0xe9a873, 1).fillCircle(W * 0.3 - mars.r * 0.3, H * 0.6 - mars.r * 0.3, mars.r * 0.25);
        g.fillStyle(0x2f6fd0, 1).fillCircle(W * 0.72, H * 0.38, earth.r);
        g.fillStyle(0x4fae5d, 1).fillCircle(W * 0.72 - earth.r * 0.3, H * 0.38, earth.r * 0.4);
        g.fillStyle(0xffffff, 0.8).fillCircle(W * 0.72 + earth.r * 0.35, H * 0.38 - earth.r * 0.4, earth.r * 0.25);
      };
      draw();
      this.tweens.add({ targets: mars, r: 14, duration: rm ? 800 : 4200, onUpdate: draw });
      this.tweens.add({ targets: earth, r: 46, duration: rm ? 800 : 4200, delay: rm ? 0 : 800, onUpdate: draw });
      say("Mars gets small. Earth gets big.");
    });
    // ---- Scene 3: home ----
    at(16400, () => {
      this.children.removeAll(true);
      this.add.rectangle(0, 0, W, H, 0x5a3a2a).setOrigin(0, 0);
      this.add.rectangle(0, 190, W, H - 190, 0x8a5a3a).setOrigin(0, 0);
      this.add.rectangle(W / 2 - 60, 60, 120, 80, 0x6fb1f5).setOrigin(0, 0).setStrokeStyle(4, 0x2a1a22);
      this.add.rectangle(W / 2 - 60, 120, 120, 20, 0x4fae5d).setOrigin(0, 0);
      this.add.rectangle(W / 2 - 40, 178, 80, 12, 0xe2483d).setOrigin(0, 0).setStrokeStyle(2, 0x2a1a22);
      this.add.sprite(W / 2, 186, "laika").setOrigin(0.5, 1).play("laika_sleep");
      this.add.image(W / 2 + 60, 190, "r2_sleepy_0").setOrigin(0.5, 1);
      this.add.image(W / 2 - 70, 190, "deco_flowerpot").setOrigin(0.5, 1);
      this.add.text(W / 2, 228, "Home. Warm. Safe.", { fontFamily: "Pixelify Sans, monospace", fontSize: "12px", color: "#fff1d0" }).setOrigin(0.5).setResolution(2);
    });
    // ---- Scene 4: dedication (text only) ----
    at(21400, () => {
      this.children.removeAll(true);
      this.add.rectangle(0, 0, W, H, 0x0a0818).setOrigin(0, 0);
      const lines = [
        "This adventure is fiction.",
        "The real Laika flew aboard Sputnik 2 in November 1957,",
        "the first animal to orbit the Earth.",
        "She did not come home. This game imagines a kinder journey.",
        "",
        DEDICATION[DEDICATION.length - 1],
      ];
      this.add.text(W / 2, H / 2, lines.join("\n"), { fontFamily: "Pixelify Sans, monospace", fontSize: "11px", color: "#fff1d0", align: "center", lineSpacing: 4 }).setOrigin(0.5).setResolution(2);
    });
    at(29000, () => this.finish());

    const skip = () => this.finish();
    input.flush();
    this.input.keyboard?.on("keydown", (e: KeyboardEvent) => {
      if (e.code === "Escape" || e.code === "Enter" || e.code === "Space") skip();
    });
    ui.showSkip(skip);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => ui.showSkip(null));
  }

  private astronaut(x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    // Simple, friendly suited figure: helmet, visor, body, one waving arm.
    g.fillStyle(0x2a1a22, 1).fillRect(-7, -30, 14, 30);
    g.fillStyle(0xeef1f6, 1).fillRect(-6, -29, 12, 28);
    g.fillStyle(0x2a1a22, 1).fillCircle(0, -36, 8);
    g.fillStyle(0xeef1f6, 1).fillCircle(0, -36, 7);
    g.fillStyle(0x8fdcec, 1).fillRect(-4, -39, 8, 5);
    g.fillStyle(0xe2483d, 1).fillRect(-6, -20, 12, 2);
    const arm = this.add.rectangle(7, -26, 3, 12, 0xeef1f6).setOrigin(0.5, 1).setStrokeStyle(1, 0x2a1a22);
    c.add([g, arm]);
    if (!svc().settings.reducedMotion) this.tweens.add({ targets: arm, angle: 30, yoyo: true, repeat: -1, duration: 350 });
    return c;
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    for (const b of this.beats) b.remove(false);
    const { ui } = svc();
    ui.showSkip(null);
    finishEnding(this.state);
    saveGame(browserStore(), this.state);
    const s = this.state;
    const j = journal(s);
    const found = j.reduce((a, e) => a + e.have, 0);
    const total = j.reduce((a, e) => a + e.total, 0);
    const gear = EQUIPMENT_ORDER.filter((id) => hasGear(s, id)).length;
    const secrets = s.seen.filter((x) => x.startsWith("secret_")).length;
    ui.showCompletion({
      title: "LAIKA MADE IT HOME",
      lines: [
        "Journey complete.",
        `Discoveries: ${found} / ${total}`,
        `Equipment: ${gear} / ${EQUIPMENT_ORDER.length}`,
        `Secrets found: ${secrets}`,
        "The story is done. Mars is still yours to explore.",
      ],
      onContinue: () => {
        ui.closeScreen();
        s.checkpoint = "cp_north_pad";
        this.scene.start("game", { state: s, isNew: false } satisfies GameSceneData);
      },
      onReplay: () => {
        ui.closeScreen();
        this.scene.restart({ state: s, replay: true } satisfies EndingSceneData);
      },
      onCredits: (back: () => void) => ui.showInfo("Credits", [...DEDICATION, "Design, code and pixel art: made for this project. Music from the original LAIKA project.", "Not affiliated with or endorsed by NASA."], back),
      onMenu: () => {
        ui.closeScreen();
        this.scene.start("title");
      },
    });
    void this.replay;
  }
}
