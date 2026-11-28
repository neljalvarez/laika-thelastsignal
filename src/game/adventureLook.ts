/**
 * Phase 6, pure: which texture a Chapter 6-8 object shows for a given state (null = not drawn).
 * Unit-tested like facilityLook.ts.
 */
import { DISH_TARGET } from "../data/companion";
import type { WorldObject } from "../data/world";
import type { GameState } from "../systems/state";

export function adventureTexture(o: WorldObject, s: GameState): string | null {
  const f = s.flags;
  switch (o.p6) {
    case "r2Crate":
      return "r2_crate";
    case "r2Post":
      return "r2_post";
    case "shelterSign":
      return "shelter_sign";
    case "navLight":
      if (o.id === "navlight_3") return f.lightsRestored ? "navlight_on" : "navlight_empty";
      return f.lightsRestored ? "navlight_on" : "navlight_off";
    case "r2Panel":
      return "r2_panel";
    case "doorLever":
      return f.northDoorOpen ? "door_lever_up" : "door_lever_down";
    case "coreScanner":
      return f.coreScanned ? "core_scanner_on" : "core_scanner_frozen";
    case "lookout":
      return "lookout_post";
    case "obsPanel":
      return s.adv.obsSwept.includes(o.id) ? "obs_panel_clean" : "obs_panel_dusty";
    case "obsPort":
      return f.obsLink ? "obs_port_on" : "obs_port_off";
    case "obsDish":
      return f.obsAligned || s.adv.dishAim === DISH_TARGET ? "obs_dish_on" : "obs_dish_off";
    case "obsMonitor":
      return f.obsPower ? "obs_monitor_on" : "obs_monitor_off";
    case "padLight":
      return s.seen.includes(`pad:${o.id}`) ? "pad_light_on" : "pad_light_off";
    case "padMarker":
      return f.markerCleared ? "pad_marker_clean" : "pad_marker_dusty";
    case "rescueShip":
      return f.shipLanded ? "rescue_ship" : null;
    case "formation":
      return "formation";
    case "viewpoint":
      return "viewpoint";
    case "chime":
      return "chime";
    case "oldRover":
      return "old_rover";
    default:
      return null;
  }
}
