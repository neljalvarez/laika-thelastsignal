"""
Phase 6 browser play-tests (scenarios A-S from the Phase 6 brief), real keyboard / touch input.

    npm run build && npm run preview          # http://localhost:4173
    CHROME=/usr/bin/google-chrome python playtest/phase6.py [B C D ...]

window.__laika (enabled by ?debug) is used to READ state, R-2's position, the environment and the
waypoint, and to teleport to a scenario's start. Saves are injected through localStorage. Every
interaction, jump, sniff, bark and sweep is a real key press or touch.
"""
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright

sys.path.insert(0, os.path.dirname(__file__))
from playthrough import Bot, URL  # noqa: E402
from phase3 import until_row, wait_map  # noqa: E402
from phase4 import FLAGS_M01, FLAGS_M02, FLAGS_M03, ALL_RESTORED, after_m03, new_browser, tp  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "out", "phase6") + os.sep
os.makedirs(OUT, exist_ok=True)
CHROME = os.environ.get("CHROME") or None
RESULTS = {}
CUR = ["?"]
SAVE_KEY = "laika-the-last-signal/save"
SET_KEY = "laika-the-last-signal/settings"
M04 = ALL_RESTORED + ["m4Briefed", "baseReturned", "baseSurveyed", "lightsOutStarted", "lightsOutBalanced", "lightsOutDone", "m4Complete", "cropHarvested"]
M05 = ["m5Briefed", "m5Blueprint", "beaconFound", "m5Complete"]
CH6 = ["r2Signal", "r2Restored", "r2Scanned", "stormStarted", "stormSheltered", "stormDone"]
CH7 = ["northBriefed", "northReached", "lampFound", "lightsRestored", "northDoorR2", "northDoorOpen", "coreScanned", "lookoutReached"]


def ok(name, cond, detail=""):
    RESULTS.setdefault(CUR[0], []).append((name, bool(cond), detail))
    print(("  PASS " if cond else "  FAIL ") + name + (f"  [{detail}]" if detail else ""))


async def shot(pg, name):
    await pg.screenshot(path=OUT + name + ".png")


async def S(pg):
    return await pg.evaluate("window.__laika.state()")


async def OBJ(pg):
    return await pg.evaluate("window.__laika.objective()")


async def MAP(pg):
    return await pg.evaluate("window.__laika.map()")


async def R2(pg):
    return await pg.evaluate("window.__laika.r2()")


async def WP(pg):
    return await pg.evaluate("window.__laika.waypoint()")


def v6(flags=(), checkpoint="cp_outpost", inv=None, **over):
    """A Phase 6 save: everything up to Chapter 5 done, plus `flags`."""
    s = after_m03(checkpoint=checkpoint)
    s["version"] = 6
    for f in [*M04, *M05, *flags]:
        s["flags"][f] = True
    s["inventory"].update({"regulator": 0, "recyclerPart": 0, "waterCoupling": 0, "seeds": 0, "powerCell": 0, "navBeacon": 0, "navLamp": 0, "roverPart": 0, **(inv or {})})
    s["eng"] = {"battery": 80, "alloc": {"water": True, "greenhouse": True, "research": True}, "growMs": 60000, "suit": 100, "dusty": []}
    s["science"] = []
    s["seen"] = ["took:cargo_locker", "took:habitat_storage"]
    s["gear"] = {"built": ["booster"], "blueprints": ["boots", "booster", "efficientBoots", "surveyLamp", "reserveBattery"], "wear": []}
    s["adv"] = {"clockMs": 0, "obsSwept": [], "dishAim": 0, "activities": [], "endings": 0}
    s["collected"] = s["collected"] + ["beacon_cache"]
    if any(f in flags for f in ("northReached",)):
        s["discovered"]["maps"] = s["discovered"]["maps"] + ["north"]
    s.update(over)
    return s


async def inject(pg, state, settings=None):
    await pg.goto(URL)
    await pg.wait_for_timeout(700)
    await pg.evaluate(f"s => localStorage.setItem('{SAVE_KEY}', s)", json.dumps(state))
    if settings:
        await pg.evaluate(f"s => localStorage.setItem('{SET_KEY}', s)", json.dumps(settings))
    await pg.reload()
    await pg.wait_for_timeout(1300)
    await pg.get_by_text("Continue").click()
    await pg.wait_for_timeout(2300)


async def use(bot, obj, wait=700):
    t = await bot.interact(obj)
    await bot.pg.wait_for_timeout(wait)
    return t


async def wait_flag(pg, flag, ms=12000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < ms:
        if (await S(pg))["flags"].get(flag):
            return True
        await pg.wait_for_timeout(250)
    return False


async def snap_scene(p):
    """Exploration screenshots of the new content (used while building the art)."""
    b, pg, errs = await new_browser(p)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached"], checkpoint="cp_north_camp"))
    for name, col, row in (("X1_camp", 19, 29), ("X2_field", 62, 28), ("X3_station", 90, 29), ("X4_lookout", 115, 15), ("X5_obs", 132, 27), ("X6_pad", 154, 27)):
        await tp(pg, col, row)
        await pg.wait_for_timeout(900)
        await shot(pg, name)
    print("errors:", errs[:3])
    await b.close()


FPS_JS = "new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); })"


async def r2_ok(pg, max_dx=260):
    """R-2 exists, stands on ground near Laika."""
    r = await R2(pg)
    p = await pg.evaluate("window.__laika.player()")
    return bool(r) and abs(r["x"] - p["x"]) <= max_dx, str(r)


async def banner(pg, ms=8000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < ms:
        t = await pg.evaluate("(() => { const e = document.querySelector('.region-banner'); return e && !e.classList.contains('hidden') ? e.textContent : ''; })()")
        if t and "CHAPTER" in t.upper():
            return t
        await pg.wait_for_timeout(150)
    return ""


async def to_shelter(bot, pg):
    """From R-2's post: west along the canyon floor, down the shaft into the survey tunnel."""
    for c in (160, 152, 150):
        await bot.walk_to(c)
    for _ in range(12):
        if (await bot.P())["row"] >= 29:
            break
        await pg.keyboard.press("ArrowDown")
        await bot.walk_to(150, jump_stuck=False)
        await pg.wait_for_timeout(250)
    await bot.walk_to(143, jump_stuck=False)


async def scenario_B(p):
    """A completed Phase 5 save (v5) loads and continues into Chapter 6 by itself."""
    b, pg, errs = await new_browser(p)
    s = v6(checkpoint="cp_outpost")
    s["version"] = 5
    del s["adv"]
    await inject(pg, s)
    st = await S(pg)
    ok("v5 save loads as v6 with an adventure block", st["version"] == 6 and st["adv"]["endings"] == 0)
    ok("Chapter 6 starts by itself", await wait_flag(pg, "r2Signal"))
    t = await banner(pg)
    o = await OBJ(pg)
    ok("Chapter 6 banner", "6" in t, t)
    ok("objective: find R-2's parts", o["stage"] in ("m6_parts", "m6_fix") and o["chapter"] == 6, o["primary"])
    ok("no completion card", not await pg.evaluate("!!document.querySelector('.complete-card, .complete-final')"))
    await shot(pg, "B1_chapter6_start")
    w = await WP(pg)
    ok("a waypoint leads towards the canyon", bool(w), str(w))
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def chapter6(bot, pg, shots=True):
    await bot.walk_to(172)
    await use(bot, "r2_crate", 900)
    ok("C: spare parts from the crate (2 rover parts)", (await S(pg))["inventory"]["roverPart"] >= 2)
    await bot.walk_to(175)
    await use(bot, "rover", 1200)
    ok("C: R-2 restored", (await S(pg))["flags"]["r2Restored"])
    await pg.wait_for_timeout(1500)
    good, d = await r2_ok(pg)
    ok("C: R-2 is on screen next to Laika", good, d)
    if shots:
        await shot(pg, "C1_r2_activation")
    await bot.walk_to(178)
    t = await bot.T()
    ok("C: the first companion prompt reads 'Ask R-2'", t and t["verb"] == "Ask R-2", str(t))
    await use(bot, "r2_post", 1400)
    st = await S(pg)
    ok("C: R-2 scanned the post; the storm begins", st["flags"]["r2Scanned"] and st["flags"]["stormStarted"])


async def scenario_C(p):
    """Restore R-2 and its first companion interaction (real keys)."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(["r2Signal"], checkpoint="cp_rover"))
    await chapter6(bot, pg)
    r = await R2(pg)
    post = 178 * 16 + 8
    ok("R-2 drove to the post for its scan (or is on its way back)", r and abs(r["x"] - post) < 120, str(r))
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_D(p, settings=None, prefix="D"):
    """The scripted dust storm: Find shelter, rest with R-2, the storm passes."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(["r2Signal", "r2Restored", "r2Scanned", "stormStarted"], checkpoint="cp_rover", inv={"roverPart": 2}), settings)
    await pg.wait_for_timeout(1200)
    env = await pg.evaluate("window.__laika.env()")
    o = await OBJ(pg)
    ok(f"{prefix}: storm weather and less sunlight", env["weather"] == "storm" and env["sun"] < 0.5, str(env))
    ok(f"{prefix}: objective is 'Find shelter'", o["primary"] == "Find shelter", o["primary"])
    w = await WP(pg)
    ok(f"{prefix}: the marker leads to reachable shelter", bool(w) and w["kind"] in ("route", "target", "partial", "transit"), str(w))
    await shot(pg, f"{prefix}1_storm")
    await to_shelter(bot, pg)
    ok(f"{prefix}: sheltered in the survey tunnel", await wait_flag(pg, "stormSheltered", 6000), str(await bot.P()))
    await shot(pg, f"{prefix}2_shelter")
    ok(f"{prefix}: the storm passes after a short rest", await wait_flag(pg, "stormDone", 9000))
    await pg.wait_for_timeout(2500)
    env = await pg.evaluate("window.__laika.env()")
    ok(f"{prefix}: calm skies after the storm", env["weather"] == "calm", str(env))
    o = await OBJ(pg)
    ok(f"{prefix}: Chapter 7 objective: ride the crawler", o["stage"] == "m7_crawler", o["primary"])
    good, d = await r2_ok(pg)
    ok(f"{prefix}: R-2 sheltered with Laika", good, d)
    ok(f"{prefix}: no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_E(p):
    """The crawler takes Laika and R-2 north (a short travel card), and back again."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(CH6 + ["northBriefed"], checkpoint="cp_rim", inv={"roverPart": 2}))
    await bot.walk_to(193)
    await bot.interact("crawler")
    await pg.wait_for_timeout(900)
    card = await pg.evaluate("document.querySelector('.travel-card')?.textContent || ''")
    ok("travel card: 1,200 km north", "1,200 km" in card, card)
    await shot(pg, "E1_travel")
    ok("arrives in the Northern Frontier", await wait_map(pg, "north", 9000))
    await pg.wait_for_timeout(2500)
    st = await S(pg)
    ok("northReached saved", st["flags"]["northReached"])
    good, d = await r2_ok(pg)
    ok("R-2 came along", good, d)
    t = await banner(pg, 5000)
    o = await OBJ(pg)
    ok("objective: follow the lights", o["primary"] == "Follow the lights", o["primary"])
    await shot(pg, "E2_arrival")
    await bot.walk_to(13)
    await bot.interact("crawler_north")
    ok("the crawler drives back home", await wait_map(pg, "surface", 9000))
    await pg.wait_for_timeout(1500)
    good, d = await r2_ok(pg)
    ok("R-2 came back too", good, d)
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def north_puzzles(bot, pg, prefix="F", shots=True):
    """Chapter 7 from the camp: lights, two-paw door, core scan, roof, lookout."""
    for c in (30, 46, 56, 63):
        await bot.walk_to(c)
    await bot.tap("KeyF")
    await pg.wait_for_timeout(1300)
    await bot.walk_to(64)
    await use(bot, "nav_lamp", 1300)
    ok(f"{prefix}: beacon lamp dug up", (await S(pg))["inventory"]["navLamp"] == 1)
    await bot.walk_to(68)
    await use(bot, "navlight_3", 1200)
    ok(f"{prefix}: the navigation lights come on", (await S(pg))["flags"]["lightsRestored"])
    await pg.wait_for_timeout(1800)
    if shots:
        await shot(pg, f"{prefix}1_lights_on")
    await bot.walk_to(80)
    await use(bot, "boreal_lever", 800)
    ok(f"{prefix}: the lever alone does not open the door (needs R-2)", not (await S(pg))["flags"]["northDoorOpen"])
    await bot.walk_to(78)
    await use(bot, "boreal_r2", 1500)
    ok(f"{prefix}: R-2 holds the panel", (await S(pg))["flags"]["northDoorR2"])
    await pg.wait_for_timeout(1200)
    r = await R2(pg)
    ok(f"{prefix}: R-2 stays at the panel", r and r["hold"] is not None, str(r))
    await bot.walk_to(80)
    await use(bot, "boreal_lever", 1000)
    ok(f"{prefix}: the two-paw door opens", (await S(pg))["flags"]["northDoorOpen"])
    if shots:
        await shot(pg, f"{prefix}2_door")
    await bot.walk_to(88)
    await use(bot, "core_scanner", 1500)
    ok(f"{prefix}: R-2 scans the core scanner; the roof hatch opens", (await S(pg))["flags"]["coreScanned"])
    # Up the scaffold stairs and out through the roof hatch (2-tile hops to the right).
    for start, row in ((90, 27), (93, 25), (96, 23), (99, 21), (100, 19)):
        await bot.walk_to(start, jump_stuck=False)
        await until_row(bot, row, tries=5, key="ArrowRight", steer=140)
    for c in (104, 110, 114, 117):
        await bot.walk_to(c)
    await use(bot, "lookout", 2000)
    ok(f"{prefix}: the lookout reveals the observatory", (await S(pg))["flags"]["lookoutReached"], str(await bot.P()))
    if shots:
        await shot(pg, f"{prefix}3_lookout")


async def scenario_F(p):
    """All mandatory companion puzzles (real keys; one climb uses jumps through the roof)."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached"], checkpoint="cp_north_camp", inv={"roverPart": 2}, seen=["took:cargo_locker", "took:habitat_storage", "north:arrive"]))
    await north_puzzles(bot, pg)
    o = await OBJ(pg)
    ok("Chapter 8 begins", o["chapter"] == 8, o["primary"])
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def final_signal(bot, pg, prefix="G"):
    await bot.walk_to(129)
    await bot.walk_to(131)
    await use(bot, "obs_panel_1", 900)
    await bot.walk_to(133)
    await use(bot, "obs_panel_2", 900)
    await bot.walk_to(136)
    ok(f"{prefix}: observatory entered (archive)", await wait_flag(pg, "obsEntered", 3000))
    if not (await S(pg))["flags"]["obsPower"]:
        await bot.walk_to(131)
        await use(bot, "obs_panel_1", 900)
        await bot.walk_to(133)
        await use(bot, "obs_panel_2", 900)
    ok(f"{prefix}: power restored (tail sweep)", (await S(pg))["flags"]["obsPower"])
    await bot.walk_to(138)
    await use(bot, "obs_port", 1500)
    ok(f"{prefix}: R-2 linked", (await S(pg))["flags"]["obsLink"])
    await bot.walk_to(140)
    for _ in range(5):
        if (await S(pg))["flags"]["obsAligned"]:
            break
        await use(bot, "obs_dish", 600)
    ok(f"{prefix}: dish aligned with the plaque", (await S(pg))["flags"]["obsAligned"])
    await bot.walk_to(142)
    await bot.tap("KeyE")
    await pg.wait_for_timeout(1200)
    txt = await pg.evaluate("document.querySelector('.transmission')?.innerText || ''")
    ok(f"{prefix}: contact made", (await S(pg))["flags"]["contactMade"])
    await shot(pg, f"{prefix}1_contact")
    await pg.wait_for_timeout(4500)
    return txt


async def scenario_G(p):
    """Trace and reveal the final signal: the observatory puzzle (real keys)."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(CH6 + CH7, checkpoint="cp_north_obs", inv={"roverPart": 2}))
    txt = await final_signal(bot, pg)
    ok("the voice says Laika's name", "Laika" in txt, txt.replace("\n", " | ")[:120])
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def recovery(bot, pg, prefix="H"):
    await bot.walk_to(149)
    await use(bot, "pad_light_1", 800)
    await bot.walk_to(155)
    await use(bot, "pad_marker", 900)
    await bot.walk_to(161)
    await use(bot, "pad_light_2", 900)
    ok(f"{prefix}: landing pad lit and swept", (await S(pg))["flags"]["shipLanded"])
    await pg.wait_for_timeout(1500)
    await shot(pg, f"{prefix}1_ship_descending")
    await pg.wait_for_timeout(3000)
    await bot.walk_to(158)
    await shot(pg, f"{prefix}2_ship_landed")
    t = await bot.T()
    ok(f"{prefix}: the ship says 'Go home'", t and t["verb"] == "Go home", str(t))
    await bot.tap("KeyE")
    for _ in range(30):
        if await pg.evaluate("!!document.querySelector('.ending-skip')"):
            break
        await pg.wait_for_timeout(300)
    ok(f"{prefix}: the ending starts", await pg.evaluate("!!document.querySelector('.ending-skip')"))


async def scenario_HIJK(p):
    """Recovery, the ending (watched a little, then skipped), continue exploring, and a replay."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(CH6 + CH7 + ["obsEntered", "obsPower", "obsLink", "obsAligned", "contactMade"], checkpoint="cp_north_obs", inv={"roverPart": 2}, adv={"clockMs": 0, "obsSwept": ["obs_panel_1", "obs_panel_2"], "dishAim": 2, "activities": [], "endings": 0}))
    await bot.walk_to(144)
    await recovery(bot, pg)
    await pg.wait_for_timeout(4000)
    await shot(pg, "I1_ending_scene")
    await pg.wait_for_timeout(8000)
    await shot(pg, "I2_ending_space")
    await pg.locator(".ending-skip").click()
    await pg.wait_for_timeout(1200)
    comp = await pg.evaluate("document.querySelector('.complete-final')?.innerText || ''")
    ok("I: the completion screen reads LAIKA MADE IT HOME", "LAIKA MADE IT HOME" in comp, comp[:80])
    await shot(pg, "I3_completion")
    st = await S(pg) if await pg.evaluate("!!window.__laika") else None
    raw = json.loads(await pg.evaluate(f"localStorage.getItem('{SAVE_KEY}')"))
    ok("I: story complete saved once", raw["flags"]["storyComplete"] and raw["adv"]["endings"] == 1)
    await pg.get_by_role("button", name="Continue exploring").click()
    await pg.wait_for_timeout(3500)
    o = await OBJ(pg)
    ok("J: back on Mars, free exploration", o["stage"] == "free", o["primary"])
    good, d = await r2_ok(pg)
    ok("J: R-2 is still with Laika", good, d)
    await shot(pg, "J1_post_story")
    await bot.walk_to(158)
    t = await bot.T()
    ok("K: the ship offers 'Replay ending'", t and t["verb"] == "Replay ending", str(t))
    await bot.tap("KeyE")
    for _ in range(30):
        if await pg.evaluate("!!document.querySelector('.ending-skip')"):
            break
        await pg.wait_for_timeout(300)
    await pg.locator(".ending-skip").click()
    await pg.wait_for_timeout(1200)
    raw2 = json.loads(await pg.evaluate(f"localStorage.getItem('{SAVE_KEY}')"))
    ok("K: replayed; rewards not duplicated", raw2["adv"]["endings"] == 2 and raw2["adv"]["activities"] == raw["adv"]["activities"] and raw2["inventory"] == raw["inventory"])
    await pg.get_by_role("button", name="Main menu").click()
    await pg.wait_for_timeout(1500)
    ok("K: main menu reachable", await pg.get_by_text("Continue").count() >= 1)
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_L(p):
    """Optional activities: rover survey (3 maps), hidden ice room, lost recording, viewpoint (boots), greenhouse."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    base = CH6 + ["northBriefed", "northReached"]
    seen = ["took:cargo_locker", "took:habitat_storage", "north:arrive"]
    await inject(pg, v6(base, checkpoint="cp_rover", inv={"roverPart": 2}, seen=seen))
    await bot.walk_to(160)
    await use(bot, "formation_canyon", 1500)
    st = await S(pg)
    await inject(pg, st | {"checkpoint": "cp_ridge_base"})
    await bot.walk_to(25)
    await use(bot, "formation_ridge", 1500)
    st = await S(pg)
    st["abilities"]["thrusters"] = True
    await inject(pg, st | {"checkpoint": "cp_north_camp"})
    await bot.walk_to(46)
    await use(bot, "formation_ice", 1500)
    st = await S(pg)
    ok("rover survey complete (3 rocks)", "done:survey" in st["adv"]["activities"], str(st["adv"]["activities"]))
    await shot(pg, "L1_survey_done")
    await bot.walk_to(36)
    await bot.tap("KeyF")
    await pg.wait_for_timeout(1300)
    await use(bot, "rec_north", 1500)
    ok("lost recording found; radio entry added", "done:recording" in (await S(pg))["adv"]["activities"])
    for c in (12, 8, 5):
        await bot.walk_to(c)
    await pg.wait_for_timeout(800)
    st = await S(pg)
    ok("hidden ice room: secret and treat", "secret_iceroom" in st["seen"] and "done:iceRoom" in st["adv"]["activities"], str(st["seen"][-3:]))
    await shot(pg, "L2_ice_room")
    # The boots-only climb itself is proven by the reachability solver (tests/phase6.test.ts); here
    # the bot starts on the overhang (teleport) and uses the viewpoint like a player.
    await tp(pg, 37, 19)
    await bot.walk_to(40, jump_stuck=False)
    await use(bot, "north_view", 1200)
    ok("viewpoint reached with Thruster Boots", "done:viewpoint" in (await S(pg))["adv"]["activities"], str(await bot.P()))
    await shot(pg, "L3_viewpoint")
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_M(p):
    """Save and reload in each new chapter: R-2, the held panel and the final puzzle survive."""
    b, pg, errs = await new_browser(p)
    await inject(pg, v6(["r2Signal", "r2Restored"], checkpoint="cp_rover", inv={"roverPart": 2}))
    good, d = await r2_ok(pg)
    ok("Ch6 reload: R-2 is there", good, d)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached", "lampFound", "lightsRestored", "northDoorR2"], checkpoint="cp_north_field", inv={"roverPart": 2}))
    await pg.wait_for_timeout(1500)
    r = await R2(pg)
    ok("Ch7 reload: R-2 still holds the Boreal-3 panel", r and r["hold"] is not None, str(r))
    o = await OBJ(pg)
    ok("Ch7 reload: objective 'Pull the lever'", o["primary"] == "Pull the lever", o["primary"])
    await inject(pg, v6(CH6 + CH7 + ["obsEntered", "obsPower"], checkpoint="cp_north_obs", inv={"roverPart": 2}, adv={"clockMs": 0, "obsSwept": ["obs_panel_1", "obs_panel_2"], "dishAim": 1, "activities": [], "endings": 0}))
    o = await OBJ(pg)
    ok("Ch8 reload: continues at 'Ask R-2 to link up'", o["stage"] == "m8_link", o["primary"])
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_N(p):
    """Accessibility: reduced motion + reduced weather + stable lighting + easy jumps + relaxed: storm and puzzles still work."""
    st = {"reducedMotion": True, "weatherFx": "reduced", "stableLighting": True, "assistJumps": True, "survival": "relaxed", "textScale": 1.25}
    await scenario_D(p, settings=st, prefix="N")
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached"], checkpoint="cp_north_camp", inv={"roverPart": 2}, seen=["took:cargo_locker", "took:habitat_storage", "north:arrive"], adv={"clockMs": 290000, "obsSwept": [], "dishAim": 0, "activities": [], "endings": 0}), st)
    look = await pg.evaluate("window.__laika.scene.weatherView ? 1 : 0")
    ok("N: night-time save with stable lighting loads", look == 1)
    await north_puzzles(bot, pg, prefix="N", shots=False)
    ok("N: no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_O(p):
    """Phone: touch the action button for the companion puzzle and tap Skip in the ending."""
    b = await p.chromium.launch(executable_path=CHROME, args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    c = await b.new_context(viewport={"width": 844, "height": 390}, is_mobile=True, has_touch=True, device_scale_factor=2)
    pg = await c.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    bot = Bot(pg)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached", "lampFound", "lightsRestored"], checkpoint="cp_north_field", inv={"roverPart": 2}))
    act = pg.locator(".t-act").first
    await bot.walk_to(78)
    t = await bot.T()
    ok("O: 'Ask R-2' prompt on the phone", t and t["verb"] == "Ask R-2", str(t))
    await act.tap()
    await pg.wait_for_timeout(1500)
    await bot.walk_to(80)
    await act.tap()
    await pg.wait_for_timeout(1000)
    ok("O: two-paw door opened with touch", (await S(pg))["flags"]["northDoorOpen"])
    await shot(pg, "O1_mobile_puzzle")
    await inject(pg, v6(CH6 + CH7 + ["obsEntered", "obsPower", "obsLink", "obsAligned", "contactMade", "padLights", "markerCleared", "shipLanded"], checkpoint="cp_north_pad", inv={"roverPart": 2}, seen=["took:cargo_locker", "took:habitat_storage", "pad:pad_light_1", "pad:pad_light_2"]))
    await bot.walk_to(158)
    await act.tap()
    for _ in range(30):
        if await pg.evaluate("!!document.querySelector('.ending-skip')"):
            break
        await pg.wait_for_timeout(300)
    await pg.wait_for_timeout(3000)
    await shot(pg, "O2_mobile_ending")
    await pg.locator(".ending-skip").tap()
    await pg.wait_for_timeout(1200)
    ok("O: completion screen on the phone", await pg.evaluate("!!document.querySelector('.complete-final')"))
    box = await pg.get_by_role("button", name="Continue exploring").bounding_box()
    ok("O: completion buttons fit the phone screen", box and box["y"] + box["height"] <= 390 and box["height"] >= 36, str(box))
    await shot(pg, "O3_mobile_completion")
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_Q(p):
    """Waypoints around walls, ladders, lifts and locked routes in the new content."""
    b, pg, errs = await new_browser(p)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached", "lampFound", "lightsRestored", "northDoorR2", "northDoorOpen", "coreScanned"], checkpoint="cp_north_station", inv={"roverPart": 2}))
    await pg.wait_for_timeout(1200)
    w = await WP(pg)
    ok("inside Boreal-3, the marker points at the first stair, not through the roof", w and w["kind"] in ("route", "target") and w["y"] > 21 * 16 and w["x"] < 100 * 16, str(w))
    await shot(pg, "Q1_station_route")
    await inject(pg, v6(CH6 + ["northBriefed"], checkpoint="cp_outpost", inv={"roverPart": 2}))
    await pg.wait_for_timeout(1200)
    w = await WP(pg)
    px = (await pg.evaluate("window.__laika.player()"))["x"]
    ok("from the outpost the crawler route heads east (no wall crossing)", w and w["x"] > px, str(w))
    await inject(pg, v6(CH6 + ["northBriefed"], checkpoint="cp_lower", inv={"roverPart": 2}))
    await pg.wait_for_timeout(1200)
    w = await WP(pg)
    ok("from the lower level the marker sits on the ladder", w and w["objectId"] == "lower_stairs", str(w))
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_R(p):
    """Repeated transitions with R-2: crawler both ways twice, habitat ladder, R-2 always on ground nearby."""
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached"], checkpoint="cp_crawler", inv={"roverPart": 2}, seen=["took:cargo_locker", "took:habitat_storage", "north:arrive"]))
    trips = 0
    for _ in range(2):
        await bot.walk_to(193)
        await bot.interact("crawler")
        trips += await wait_map(pg, "north", 9000)
        await pg.wait_for_timeout(1500)
        good, _ = await r2_ok(pg)
        trips += good
        await bot.walk_to(13)
        await bot.interact("crawler_north")
        trips += await wait_map(pg, "surface", 9000)
        await pg.wait_for_timeout(1500)
        good, _ = await r2_ok(pg)
        trips += good
    ok(f"{trips}/8 crawler trips with R-2", trips == 8)
    await inject(pg, v6(CH6, checkpoint="cp_outpost", inv={"roverPart": 2}))
    await bot.walk_to(61)
    await use(bot, "habitat", 1200)
    good, d = await r2_ok(pg, 120)
    ok("R-2 follows down the habitat ladder", good, d)
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def scenario_S(p):
    """Weather never locks progress: reload mid-storm, night-time puzzles, performance with the storm."""
    b, pg, errs = await new_browser(p)
    await inject(pg, v6(["r2Signal", "r2Restored", "r2Scanned", "stormStarted"], checkpoint="cp_rover", inv={"roverPart": 2}))
    f_storm = await pg.evaluate(FPS_JS)
    o = await OBJ(pg)
    ok("reload mid-storm keeps 'Find shelter'", o["primary"] == "Find shelter", o["primary"])
    await inject(pg, v6(CH6, checkpoint="cp_rover", inv={"roverPart": 2}))
    f_clear = await pg.evaluate(FPS_JS)
    await inject(pg, v6(CH6 + ["northBriefed", "northReached"], checkpoint="cp_north_camp", inv={"roverPart": 2}, adv={"clockMs": 290000, "obsSwept": [], "dishAim": 0, "activities": [], "endings": 0}))
    env = await pg.evaluate("window.__laika.env()")
    ok("night in the north", env["phase"] == "night", str(env))
    f_north = await pg.evaluate(FPS_JS)
    await shot(pg, "S1_north_night")
    print(f"   measured fps (headless, software GL): canyon clear {f_clear:.0f}, canyon storm {f_storm:.0f}, north night {f_north:.0f}")
    ok("fps recorded", f_clear > 0 and f_storm > 0 and f_north > 0, f"clear {f_clear:.0f} storm {f_storm:.0f} north {f_north:.0f}")
    ok("no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


async def mission05_route(bot, pg):
    """Chapter 5 like a player (same route as phase5.py N, without injecting a save)."""
    for _ in range(30):
        if (await S(pg))["flags"].get("m5Briefed"):
            break
        await pg.wait_for_timeout(300)
    await bot.walk_to(77)
    await bot.tap("KeyE")
    await pg.wait_for_timeout(900)
    await pg.keyboard.press("Escape")
    await pg.wait_for_timeout(500)
    await bot.walk_to(61)
    await use(bot, "habitat", 900)
    for col, oid in ((66, "metal_hab"), (86, "metal_lower"), (45, "elec_lower")):
        await bot.walk_to(col)
        await use(bot, oid, 600)
    await bot.walk_to(61)
    await use(bot, "lower_stairs", 900)
    await bot.walk_to(77)
    await bot.tap("KeyE")
    await pg.wait_for_timeout(900)
    await pg.locator(".bench-item", has_text="Signal Booster").click()
    await pg.wait_for_timeout(200)
    await pg.locator(".build-btn").click()
    await pg.wait_for_timeout(1200)
    await bot.walk_to(104)
    await bot.tap("KeyF")
    await pg.wait_for_timeout(1300)
    await bot.tap("KeyE")
    await pg.wait_for_timeout(1500)
    await bot.walk_to(70)
    await bot.tap("KeyE")
    await pg.wait_for_timeout(2000)


async def scenario_A(p):
    """Fresh game through the complete campaign: Prologue to LAIKA MADE IT HOME, no teleports, no injected saves."""
    from phase3 import m02_station_to_depths, m02_depths, m02_finish, m03_to_ridge, m03_ridge
    from phase2 import mission01, tutorial_keyboard
    import phase4
    b, pg, errs = await new_browser(p)
    bot = Bot(pg)
    t0 = time.time()
    await pg.goto(URL)
    await pg.wait_for_timeout(1300)
    await pg.get_by_text("New Game").click()
    await pg.wait_for_timeout(1300)
    await tutorial_keyboard(bot, pg, shots=False)
    ok("A: prologue done", (await S(pg))["tutorial"]["status"] == "done")
    await mission01(bot, pg, prefix="../phase6/A0")
    ok("A: Chapter 1 done", (await S(pg))["flags"]["demoComplete"])
    await pg.wait_for_timeout(1500)
    await m02_station_to_depths(bot, pg, shots=False)
    ok("A: down the freight lift", await MAP(pg) == "depths", str({"map": await MAP(pg), "p": await bot.P(), "m2": (await S(pg))["flags"]["m2Briefed"]}))
    await shot(pg, "A2a_depths")
    await m02_depths(bot, pg, shots=False)
    await shot(pg, "A2b_after_depths")
    await m02_finish(bot, pg, shots=False)
    st = await S(pg)
    ok("A: Chapter 2 done", st["flags"]["relayAnalyzed"], str({k: v for k, v in st["flags"].items() if v and k in ("depthsReached", "passageOpen", "circuitRestored", "iceChamberReached", "depthsLiftOpen", "relayAnalyzed")}) + " " + str(await bot.P()))
    await m03_to_ridge(bot, pg)
    await m03_ridge(bot, pg, shots=False)
    ok("A: Chapter 3 done", (await S(pg))["flags"]["ridgeCableOpen"])
    await pg.wait_for_timeout(800)
    await bot.interact("ridge_cable")
    await wait_map(pg, "surface", 10000)
    await phase4.answer_call(bot, pg)
    phase4.CUR[0] = "A"
    await phase4.mission04(bot, pg, prefix="A4", shots=False)
    ok("A: Chapter 4 done", (await S(pg))["flags"]["m4Complete"])
    await mission05_route(bot, pg)
    ok("A: Chapter 5 done", (await S(pg))["flags"]["m5Complete"], str({k: (await S(pg))["flags"][k] for k in ("m5Briefed", "m5Blueprint", "beaconFound")}))
    ok("A: Chapter 6 call arrives", await wait_flag(pg, "r2Signal"))
    for c in (100, 117, 135, 156, 166):
        await bot.walk_to(c, timeout=40000)
    await chapter6(bot, pg, shots=False)
    await to_shelter(bot, pg)
    ok("A: Chapter 6 done (storm survived)", await wait_flag(pg, "stormDone", 12000))
    await pg.wait_for_timeout(2500)
    for c in (156, 175, 190, 193):
        await bot.walk_to(c, timeout=40000)
    await bot.interact("crawler")
    ok("A: north", await wait_map(pg, "north", 9000))
    await pg.wait_for_timeout(3000)
    await north_puzzles(bot, pg, prefix="A7", shots=False)
    ok("A: Chapter 7 done", (await S(pg))["flags"]["lookoutReached"])
    for c in (120, 126, 129):
        await bot.walk_to(c)
    await final_signal(bot, pg, prefix="A8")
    await bot.walk_to(144)
    await recovery(bot, pg, prefix="A8")
    await pg.wait_for_timeout(2000)
    await pg.locator(".ending-skip").click()
    await pg.wait_for_timeout(1200)
    ok("A: LAIKA MADE IT HOME", await pg.evaluate("!!document.querySelector('.complete-final')"))
    st = json.loads(await pg.evaluate(f"localStorage.getItem('{SAVE_KEY}')"))
    mins = (time.time() - t0) / 60
    ok("A: bot completion time recorded (a bot that knows the route; not a human estimate)", True, f"{mins:.1f} min real time, in-game {st['playTimeMs'] / 60000:.1f} min")
    ok("A: no page errors", not errs, "; ".join(errs[:3]))
    await b.close()


SCEN = {"A": scenario_A, "B": scenario_B, "C": scenario_C, "D": scenario_D, "E": scenario_E, "F": scenario_F, "G": scenario_G, "HIJK": scenario_HIJK, "L": scenario_L, "M": scenario_M, "N": scenario_N, "O": scenario_O, "Q": scenario_Q, "R": scenario_R, "S": scenario_S, "X": snap_scene}


async def main():
    which = [a.upper() for a in sys.argv[1:]] or [k for k in SCEN if k != "X"]
    async with async_playwright() as p:
        for k in which:
            CUR[0] = k
            print(f"== Scenario {k}")
            try:
                await SCEN[k](p)
            except Exception as e:  # report and keep going
                ok("scenario ran without exceptions", False, repr(e)[:300])
    json.dump({k: [(n, c, d) for n, c, d in v] for k, v in RESULTS.items()}, open(OUT + f"results_{'_'.join(which)}.json", "w"), indent=1)
    fails = sum(1 for v in RESULTS.values() for _, c, _ in v if not c)
    total = sum(len(v) for v in RESULTS.values())
    print(f"\n{total - fails}/{total} checks passed")


if __name__ == "__main__":
    asyncio.run(main())
