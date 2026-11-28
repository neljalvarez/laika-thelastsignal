# Phase 6 handoff: the complete adventure

Branch: `feature/phase-06-complete-adventure` (from `main` after PR #4, Phase 5, was merged). Save format: **v6**.

Phase 6 combined three of the original phases into one: **dynamic Mars**, **story and companionship**, and **fun
and replayability**. The roadmap is now an eight-phase plan (ROADMAP.md).

> **No human playtesting was done in this phase either.** Everything below was checked by unit tests and by
> scripted browser runs (headless Chrome, SwiftShader, Playwright driving real key presses and emulated touch).
> A bot that knows the route proves the game *can* be finished, not that it is fun or clear. The blind-playtest
> procedure is in §10.

## 1. What was implemented

| Area | Summary |
| --- | --- |
| Campaign | Prologue + 8 chapters. New: **Ch6 A Friend in the Dust**, **Ch7 Where the Lights Go North**, **Ch8 The Last Signal**. Every chapter flows into the next by itself; only Ch8 ends with a completion screen. |
| Rover R-2 | A companion with eye expressions, symbols, beeps and short captions. It follows, waits, catches up and reappears safely if stuck. Contextual "Ask R-2" abilities (scan, hold/activate, link) and a light in dark caves. Reactions have cooldowns. |
| Dynamic Mars | A fictional, accelerated day cycle (after Chapter 4), deterministic dusty days, one scripted dust storm, calm after it, and a dusk finale. Solar output follows the sky; the battery covers the gap. |
| Dust storm | The sky darkens and dust streams across. The wind changes, R-2 beeps nervously and solar drops. The objective becomes "Find shelter", with a marker to the survey tunnel; resting there with R-2 ends it. No damage, no timer. |
| Northern Frontier | A new 170×40 region, reached by the expedition crawler with a short travel card ("1,200 km north..."). Camp, hidden ice room, frost corridor, beacon field, Boreal-3 station, lookout, Lantern Observatory and landing site. |
| Story resolution | The fictional **Lantern Search Network** searched for Laika; its recordings are the 88-minute signal. Laika's restorations complete the two-way link: *"Laika?" "We found you."* |
| Recovery and ending | Light the pad, sweep the marker, watch the ship land, walk to it. A skippable ~30 s ending: astronaut, Laika runs, R-2 comes too, lift-off, Mars → Earth, home, then a text-only dedication. |
| Completion | **LAIKA MADE IT HOME**: journey, discoveries, equipment, secrets. Buttons: Continue exploring, Replay ending, Credits, Main menu. |
| Post-story | A labelled "before departure" free-exploration state at the landing site. Everything is kept; the ship offers "Replay ending"; rewards are never duplicated. |
| Optional content | 5 activities (rover survey, hidden ice room, ice viewpoint, greenhouse visit with R-2, lost recording) and 2 secrets (an old rover's joke, a wind sensor that answers a bark). Also 1 new look (Survey Trim), 5 habitat souvenirs and 2 Science Journal entries. |
| Waypoints | Never point through a wall: no route means the closest reachable spot (or no marker). The marker points at the next level change rather than skipping climbs. Crossing maps prefers the nearer open connection. |
| Settings | **Stable lighting** and **Weather effects: Full / Reduced**. Reduced motion also removes particles and bobbing. |
| Saves | v6 with migration from v1–v5; Chapter 5 players continue into Chapter 6. |

Rover driving (optional activity F in the brief) was **omitted** on purpose (see §8).

## 2. Campaign structure

| Chapter | Steps (objective lines as shown) |
| --- | --- |
| 6 | <ul><li>"Listen to the radio" (the beacon hears R-2)</li><li>"Find R-2's spare parts" (only if the player has fewer than 2 rover parts: the crate tops them up)</li><li>"Fix R-2"</li><li>"Ask R-2 for help"</li><li>"Find shelter"</li><li>"Rest with R-2"</li></ul> |
| 7 | <ul><li>"Ride the crawler north"</li><li>"Follow the lights"</li><li>"Sniff for the lost lamp"</li><li>"Fix the dark light" (the lights cascade on)</li><li>"Ask R-2 to hold the panel"</li><li>"Pull the lever"</li><li>"Ask R-2 to scan"</li><li>"Climb to the lookout"</li></ul> |
| 8 | <ul><li>"Enter the observatory"</li><li>"Sweep the solar panels"</li><li>"Ask R-2 to link up"</li><li>"Point the dish up"</li><li>"Send Laika's location"</li><li>"Light the landing pad" / "Sweep the pad marker"</li><li>"Go to the ship"</li></ul> |
| After | "Explore Mars before you leave" |

The "waiting for the call" stages (`m2_brief`, `mN_call`) now belong to the chapter that just ended. The new
chapter's banner therefore appears when its call arrives, including after loading a save made in between. This
fixes Phase 5's known issue 5.

## 3. Narrative explanation (fiction)

| Clue from earlier chapters | Resolution |
| --- | --- |
| Repeats every 88 minutes | The Lantern Network's transmission window: it calls her name, then listens. |
| ~1,200 km north | The Lantern Observatory by the north polar ice. |
| Older than the station | The search network came first; the Ares research station was built later. |
| A voice that recognises Laika / "keep following" | The search crew's recordings, looped by the network. |
| "we waited where the lights go north" | The crew's navigation lights lead to the observatory. The lost recording says they "leave the lights on. Always." |
| "we see your light, Laika" | The network detected the restored nav beacon. |
| R-2's Phase 1 log ("Strange signal from the east. Investigating.") | R-2 was the network's search rover; on waking it says "TARGET FOUND: LAIKA ♥". |

**No earlier transmission was reworded.** The search archive in the observatory and the ending's dedication say
plainly that this is fiction: the real Laika flew aboard Sputnik 2 in November 1957 and did not survive. The game
depicts no suffering and uses no historical photographs.

## 4. Architecture (new modules)

| Module | Role |
| --- | --- |
| `src/data/regions/northernFrontier.ts` | Region 06: terrain, objects, story doors (Boreal-3 door, roof hatch, observatory), landmarks. |
| `src/data/weather.ts`, `src/systems/weather.ts` | Day/weather numbers; `environment(state)`, `weatherLook(env, settings)`, `advanceClock`. |
| `src/data/companion.ts`, `src/systems/companion.ts` | R-2 tuning and reactions; pure movement over standing cells (`stepBody`, `safeSpot`), `ReactionGate`. |
| `src/data/activities.ts` | Optional activities and their marks. |
| `src/systems/campaign.ts` | Chapter 6–8 interactions (dispatched first), story beats (storm, shelter, observatory, ending), activities. |
| `src/game/CompanionView.ts`, `src/game/WeatherView.ts`, `src/game/adventureLook.ts` | Presentation (R-2 sprite, sky wash, stars, haze, dust; object textures). |
| `src/scenes/EndingScene.ts` | The ending and the completion screen. |
| `src/art/phase6Props.ts` | All new pixel art (generated in code). |

The design rules are the same as before: data-driven content, pure rules returning `Effect[]`, derived objectives,
versioned saves and stable ids. Details are in ARCHITECTURE.md → "Phase 6".

- **Weather:** pure state from the save; settings only change how it is drawn, never the rules. The storm can't
  be weather-locked by a setting.
- **Companion:** pathing runs every 120 ms, not every frame. It has no physics body, so it can't block Laika, and
  "teleport to a safe spot" is the universal fallback.

## 5. Optional activities

| Activity | How | Reward (once) |
| --- | --- | --- |
| Rover survey | Ask R-2 to scan 3 layered rocks (Crimson Canyon, Echo Ridge, Frost Corridor) | Survey Trim look; rock garden souvenir; Science Journal *Ice in layers* |
| Hidden ice room | Walk into the camp's rock knob | Golden Treat (secret) |
| Ice viewpoint | Thruster Boots climb above the corridor | Northern patch souvenir |
| Greenhouse visit | Use the planter with R-2 | R-2's flower pot souvenir |
| Lost recording | Sniff and dig in the frost corridor | Radio journal entry |

Secrets: an old rover ("HELLO. I AM ALSO LOST. ...JUST KIDDING. GOOD DOG.") and a wind sensor that chimes to a
bark. Neither is marked on the map.

New habitat souvenirs: R-2's dock (replaces the rover model), the northern patch, a mini observatory (after the
story), a rock garden and a flower pot.

## 6. Save migration (v5 → v6)

**What v6 adds:**
- 23 flags;
- the `navLamp` item;
- `adv: { clockMs, obsSwept, dishAim, activities, endings }`.

**How older saves are handled:**
- **Migration:** a v5 save gets an empty `adv` block and continues into Chapter 6 by itself. v1–v4 saves chain
  through to v6.
- **`sanitize`:** clamps and filters the adventure block, so a corrupted block recovers.
- **`repairState`:**
  - later milestones imply earlier ones, from `storyComplete` back to `m5Complete`;
  - fills the swept panels and the dish aim;
  - keeps the lamp unique: restored if lost before installing, removed once installed;
  - never shows fewer than 2 rover parts after R-2's repair;
  - adds "north" to the known maps.

**Reloading mid-chapter:** R-2 keeps holding the Boreal-3 panel; a mid-storm save is still "Find shelter".

## 7. Test results (2026-11-28)

### Automated

- `npm run typecheck`: clean.
- `npm test`: **276 / 276 pass**, of which 43 are new in `tests/phase6.test.ts`.
  - Earlier tests that changed say why in a comment:
    - 4 maps / 6 regions;
    - chapters 0–8;
    - version 6;
    - the `navLamp` inventory key;
    - one more treat and recording in the journal totals;
    - the Phase 5 cosmetic cap raised to 6;
    - "Check lift" stays.
  - None were removed or weakened.
- `npm run build`: succeeds.

### Phase 6 browser scenarios

`python playtest/phase6.py`. Results of the runs on this build:

| Scenario | Result | What it checks |
| --- | --- | --- |
| A | **35/35** | Fresh game → Prologue → Chapters 1–8 → LAIKA MADE IT HOME. No teleports, no injected save, real keys. The bot took 11.5 min of real time (11.4 min in game); that is a bot that knows the route, not a human estimate. One earlier attempt stopped in Chapter 2 on an old route helper (fixed, see P), and one passed Chapter 2 only on re-run. |
| B | 7/7 | v5 save loads; Ch6 starts by itself; banner; waypoint; no card |
| C | pass | Crate → R-2 restored and on screen → first "Ask R-2" → R-2 drives to the post |
| D | pass | Storm weather + less sun; "Find shelter"; marker; real walk into the tunnel; storm passes; calm skies; Ch7 objective |
| E | pass | Crawler travel card; arrival north; R-2 came along; objective; crawler back home with R-2 |
| F | 10/10 | Real keys: sniff, dig, fit lamp; lever alone refused; R-2 holds the panel; door; scan; scaffold climb and roof; lookout; Ch8 begins |
| G | pass | Panels (tail sweep), R-2 link, dish, monitor; contact; the voice says "Laika" |
| H–K | pass | Pad lights, marker, ship lands; "Go home"; ending; Skip; LAIKA MADE IT HOME; saved once; Continue exploring → free state with R-2; "Replay ending"; endings = 2, nothing duplicated; main menu |
| L | pass | Survey on 3 maps; recording; hidden ice room; viewpoint* |
| M | pass | Reload in Ch6 (R-2 present), Ch7 (R-2 still holding the panel), Ch8 (continues at the right step) |
| N | pass (with D: 28/28) | Storm and all Ch7 puzzles with reduced motion, reduced weather, stable lighting, easy jumps, Relaxed, text 1.25, at night |
| O | 5/5 | Phone: "Ask R-2" and the lever with the touch action button; ending Skip with a tap; completion buttons fit |
| P | see below | Previous chapters |
| Q | pass | Marker inside Boreal-3 points at the first stair (not through the roof); outpost → crawler heads east; lower level → ladder |
| R | pass | 8/8 crawler trips with R-2 (2 round trips); R-2 follows down the habitat ladder |
| S | pass | Reload mid-storm keeps "Find shelter"; night in the north; FPS measured |

\* The viewpoint's Thruster Boots climb is proven by the reachability solver (unit test). In the browser the bot
starts on the overhang (teleport) and uses the viewpoint like a player.

### 7a. Notes on the runs

After the last code change, these were all re-run on the final build and pass:
- F, G and H–K: 28/28 together;
- D and N: 28/28;
- C, E, M, O, Q, R and S: 36/36;
- L and B: 12/12.

Scenario A (35/35) ran on the build before two drawing-only changes: the storm haze fix and the glows on lit
lights. Screenshots are in `docs/screenshots/phase6/`.

### Previous chapters (P)

| Run | Result |
| --- | --- |
| `playtest/phase3.py A` (fresh game → end of Chapter 3) | 7/7 checks pass on this build, after updating `m02_station_to_depths` to wait for the relay logs. They arrive by radio since Phase 5, and this route had not been re-run since then. |
| `playtest/phase3.py C` (Frozen Depths) | 8/8 checks pass. |
| `playtest/phase4.py` and `playtest/phase5.py` | Not re-run in full on this build (time). Their Chapter 4–5 routes are exercised inside scenario A. |
| `phase5.py` K | Its touch selector was wrong: it fell back to the keyboard in Phase 5. It is fixed now (`.t-act`) but was not re-run. |

### Performance (headless Chrome, SwiftShader software GL, 1280×720; not a real device)

| Scene | FPS |
| --- | --- |
| Crimson Canyon, clear | 58–60 |
| Crimson Canyon, dust storm | 60–61 |
| Northern Frontier at night with R-2 | 60 |

The weather effects did not measurably lower the frame rate in this environment. The dust emitter is capped at
70 particles. Pathing runs every 120 ms. The north map is loaded only when Laika is there. **No real phone or GPU
was measured.**

## 8. Known issues

1. **Rover driving omitted.** It would need a second movement model; the brief allowed leaving it out.
2. **Art is functional, not final.**
   - The ending is drawn with simple shapes (astronaut, planets, home).
   - The north backdrop is the ridge backdrop recoloured.
   - A hand-made art pass is a Phase 7 item.
3. **No new audio.**
   - R-2 reuses the rover beep; the storm reuses the ridge wind; the ending reuses the ending music.
   - Nobody has listened to any of it.
4. **Night solar is 40 %.** This is a game-balance value, not physics, and is documented in `data/weather.ts` and
   the journal entry's fiction line.
5. **Day cycle and storm length are untuned:** the day is 6 minutes, the shelter rest 4.5 s. They need human
   playtests.
6. **R-2 can appear to "pop" next to Laika** after big jumps or ladders. This is a short fade, by design (it can
   never get stuck). Players may notice it on the Echo Ridge climbs.
7. **The ending's text captions are short and not localised.**
8. **The completion screen counts** secrets as secret rooms entered, and discoveries from the journal's
   categories. The numbers are honest but coarse.
9. **The Phase 2–5 browser suites were not all re-run** on this build (see §7).
10. **The map has no filter** for activities or secrets. Secrets stay off the map by design.

## 9. Unverified functionality

- Enjoyment, clarity, pacing and the 30–45-minute target: **no human has played Phase 6**.
- Real phones (iOS Safari, Android Chrome), gamepads, screen readers, real GPUs.
- The audio mix of the reused cues in their new contexts.
- How a first-time player reacts to the storm, R-2's pop-in, and the ending.

## 10. Blind human playtest procedure (to do)

**Who.** 3–6 players who have never seen the game, including children aged 9–13 and one adult who rarely plays.
Use a laptop with a keyboard; add one phone session if possible.

**Setup.**
- Clear saves: use a private window.
- Say only: *"This is a game about a dog on Mars. Play however you like and think out loud. I can't help you, and
  you can stop whenever you want."*
- No explanations of controls, goals or menus.

**Sessions.**
1. *Fresh start*, 30 min: from New Game.
2. *Late game*, 25 min: from a provided save at the end of Chapter 5, to cover R-2, the storm, the north and the
   ending.

Record the real time each chapter takes.

**Observe (timestamps help):**
1. Do they understand what to do at each chapter start?
2. Do they notice the landmarks (the tower, the observatory far away, the lights)?
3. Do they follow the marker? Where does it mislead them?
4. Do they enjoy controlling Laika? (Watch for voluntary jumping and exploring.)
5. Do they understand R-2: what "Ask R-2" does, and that it follows them? Do they worry when it pops in?
6. Is the storm interesting, or just a delay?
7. Do they explore optional areas on their own?
8. Do they care about the radio mystery? Ask after Ch7: "Who is sending the signal?"
9. Does the ending feel satisfying? Ask: "How did the ending make you feel?"
10. Are they overwhelmed by text?
11. Do they finish the campaign?

Note every hesitation over 10 s and every wrong turn over 20 s: the place, what was on screen, and what they said.

**Afterwards.** Ask three questions:
1. "What was the story about?"
2. "What was your favourite moment?"
3. "Was anything confusing?"

Do not record names or faces without consent (and a parent's for children).

## 11. Recommended priorities for Phases 7 and 8

1. Run the blind playtests (§10), then fix what they find **before** polishing.
2. **Phase 7, polish:**
   - a hand-made art pass (the ending, the north, R-2's animation);
   - real sound for R-2, the storm, the lights cascade and the ending;
   - an accessibility audit (screen reader menus, colour review, one-switch play);
   - performance on real phones.
3. **Phase 8, balance and release:**
   - day length, storm length and night solar;
   - text review and localisation readiness;
   - a final regression of every browser suite on real devices;
   - the release checklist.
