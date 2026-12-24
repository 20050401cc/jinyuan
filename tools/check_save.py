"""Test expedition checkpoints through the shipped HTML in an isolated Edge context."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


HELPERS = """() => {
  G.debug.manual = true;
  window.runKey = 'jinyuan.run.v1';
  window.check = (value, message) => { if (!value) throw new Error(message); };
  window.saved = () => JSON.parse(localStorage.getItem(runKey));
  window.ids = () => G.game.perkChoices.map(k => k.id);
}"""

START = """() => {
  G.settings.story = 'off'; G.settings.difficulty = 'nightmare';
  G.newRun();
  check(G.game.state === 'perk' && saved()?.pending?.mode === 'start', 'opening reward checkpoint');
  return ids();
}"""

ELITE_AND_COMBAT = """opening => {
  const g = G.game;
  check(G.save.meta?.diff === 'nightmare' && G.save.resume(), 'continue opening reward');
  check(g.state === 'perk' && JSON.stringify(ids()) === JSON.stringify(opening), 'opening cards changed');
  G.choosePerk(0); G.choosePerk(0);
  check(saved().perks.length === 1 && !saved().pending, 'opening reward applied once');
  const elite = g.dungeon.rooms.find(r => r.elite), p = g.player;
  Object.assign(p, { x: elite.cx, y: elite.cy });
  G.updateRooms();
  check(g.active === elite && !G.save.write(), 'combat must not replace checkpoint');
  check(saved().player.x !== p.x, 'combat checkpoint location overwritten');
  g.enemies.length = 0;
  G.clearRoom(elite); // Equivalent to finishing the room after the last wave.
  check(saved().rooms[elite.id].cleared && saved().pending?.mode === 'elite', 'elite reward checkpoint');
  return ids();
}"""

BOSS_AND_FLOOR = """elite => {
  const g = G.game;
  check(G.save.resume() && g.state === 'perk' && saved().pending.mode === 'elite', 'continue elite reward');
  check(JSON.stringify(ids()) === JSON.stringify(elite), 'elite cards changed');
  G.choosePerk(0);
  let p = g.player;
  p.gold = 53;
  G.input.keys.KeyW = true; G.input.pressed.Enter = true; G.input.clicked = true; G.input.down = true;
  p.beam = { x1: p.x, y1: p.y, x2: p.x + 85, y2: p.y };
  window.dispatchEvent(new Event('blur'));
  check(g.state === 'pause' && !p.beam && !G.input.pressed.Enter && !G.input.keys.KeyW && !G.input.clicked && !G.input.down, 'focus loss input or beam');
  check(saved().player.gold === 53, 'pause did not flush latest safe state');
  g.state = 'play';
  const room = g.dungeon.boss;
  Object.assign(p, { x: room.cx, y: room.cy });
  G.updateRooms();
  check(g.cine && g.boss && !G.save.write(), 'invalid boss checkpoint');
  window.dispatchEvent(new Event('blur'));
  check(g.state === 'pause' && g.cine, 'intro pause');
  g.state = 'menu';
  check(G.save.resume() && !g.cine && !g.boss && !g.active && g.player.gold === 53, 'stale boss state after continue');

  p = g.player;
  Object.assign(p, { x: g.dungeon.boss.cx, y: g.dungeon.boss.cy, weapons: ['shotgun', 'pistol'] });
  g.perksTaken.push(...G.PERKS.filter(k => ['burn', 'blast'].includes(k.id)));
  G.updateRooms();
  G.updateCine(5);
  G.hurtEnemy(g.boss, 100000, true, 0, 0);
  const portal = g.items.find(it => it.kind === 'portal');
  check(portal && !g.boss, 'boss fight complete');
  G.interact(portal);
  check(saved().pending?.mode === 'floor' && ids()[1] === 'evo_dragon', 'evolution reward checkpoint');
  return ids();
}"""

TRANSITION = """floorCards => {
  const g = G.game;
  check(G.save.resume() && g.state === 'perk' && JSON.stringify(ids()) === JSON.stringify(floorCards), 'continue evolution reward');
  G.settings.story = 'always';
  G.choosePerk(1);
  check(g.state === 'story' && saved().floor === 2 && !saved().pending && saved().player.weapons[0] === 'dragon', 'floor was not saved before the interlude');
}"""

COMPAT = """() => {
  const g = G.game;
  check(G.save.meta?.floor === 2 && G.save.resume(), 'continue from interlude');
  check(g.floor === 2 && g.player.weapons[0] === 'dragon' && g.state === 'play' && !g.cine && !g.slow, 'new floor state');
  G.draw();
  const fixture = saved();
  const originalTiles = fixture.dungeon.tiles;
  const originalDmg = 1.2;
  delete fixture.sv; delete fixture.diff;
  fixture.perks.push('multi');
  const splits = fixture.perks.filter(id => id === 'multi').length;
  fixture.player.stats.dmg = originalDmg * Math.pow(0.88, splits);
  fixture.player.stats.multishot = splits;
  localStorage.setItem(runKey, JSON.stringify(fixture));
  check(G.save.resume(), 'legacy v1 fixture');
  check(g.diff === 'nightmare' && Math.abs(g.player.stats.dmg - originalDmg) < 1e-9, 'legacy damage migration');
  check(G.save.write() && saved().dungeon.tiles === originalTiles, 'legacy map changed');
  G.draw();
  g.state = 'menu';
  return saved();
}"""


TERMINAL_RESULTS = """() => {
  const g = G.game, ticks = n => { for (let i = 0; i < n; i++) G.update(0.05); };
  const initial = {...G.save.rec};
  G.settings.story = 'off'; G.newRun(); G.choosePerk(0); G.startFloor(3);
  const p = g.player;
  check(G.save.write(), 'pre-finale checkpoint');
  Object.assign(p, { x: g.dungeon.boss.cx, y: g.dungeon.boss.cy, dropT: 0 });
  G.updateRooms(); G.updateCine(5);
  G.hurtEnemy(g.boss, 100000, true, 0, 0);
  G.input.pressed.Escape = true; ticks(1); G.endFrameInput();
  check(g.state === 'play' && g.winT > 0 && !G.pauseRun(), 'terminal victory cannot open pause menu');
  const record = () => JSON.parse(localStorage.getItem('jinyuan.cfg.v1')).rec;
  check(!saved() && record().wins === initial.wins + 1 && record().runs === initial.runs + 1, 'victory was not persisted before ending');
  ticks(180);
  check(g.state === 'win' && record().runs === initial.runs + 1, 'victory recorded twice');

  G.newRun(); G.choosePerk(0);
  g.player.invuln = 0;
  G.hurtPlayer(100000, 0);
  check(g.dying > 0 && !G.pauseRun() && !saved() && record().runs === initial.runs + 2, 'defeat was not persisted before ending');
  ticks(60);
  check(g.state === 'dead' && record().runs === initial.runs + 2 && record().wins === initial.wins + 1, 'defeat recorded twice');
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, default=Path("烬渊.html"))
    parser.add_argument("--channel", default="msedge")
    args = parser.parse_args()
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        try:
            page = browser.new_context(viewport={"width": 960, "height": 600}).new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(args.file.resolve().as_uri(), wait_until="load")
            page.evaluate(HELPERS)

            def reload():
                page.reload(wait_until="load")
                page.evaluate(HELPERS)

            cards = page.evaluate(START)
            for script in (ELITE_AND_COMBAT, BOSS_AND_FLOOR, TRANSITION):
                reload()
                cards = page.evaluate(script, cards)
            reload()
            snapshot = page.evaluate(COMPAT)

            for bad in ("{", json.dumps({**snapshot, "v": 999}), json.dumps({**snapshot, "sv": 999}), json.dumps({
                    **snapshot, "dungeon": {**snapshot["dungeon"], "tiles": "AA=="}
            }), json.dumps({**snapshot, "dungeon": {**snapshot["dungeon"], "doors": []}})):
                page.evaluate("raw => localStorage.setItem(runKey, raw)", bad)
                reload()
                page.evaluate("""raw => {
                  check(!G.save.meta && !G.save.resume() && G.game.state === 'menu', 'bad save must not launch');
                  check(localStorage.getItem(runKey) === raw, 'bad save must not be deleted');
                }""", bad)
            page.evaluate(TERMINAL_RESULTS)
            assert not errors, errors
            print("OK: opening/elite rewards, blur, boss rollback, evolution, next floor, legacy/malformed saves, terminal results")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
