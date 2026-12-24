// node tools/check_rooms.js —— 用固定种子检查地牢通路、门宽、掩体和每波出生位置。
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../src/core.js');
require('../src/dungeon.js');
require('../src/enemies.js');
const G = window.G, T = G.T;
G.diff = () => ({ budget: 3, hp: 1.4 });
G.sfx = () => {};
let rooms = 0, waves = 0, spawns = 0;
const plans = new Set();
for (let seed = 1; seed <= 300; seed++) {
  let state = seed;
  Math.random = () => (state = state * 16807 % 2147483647) / 2147483647;
  for (let floor = 1; floor <= 3; floor++) {
    const d = G.genDungeon(floor), { tiles, w, start } = d, msg = 'seed=' + seed + ' floor=' + floor;
    const g = G.game = { floor, dungeon: d, enemies: [] };
    const walk = i => tiles[i] === T.FLOOR || tiles[i] === T.DOOR;
    const seen = new Uint8Array(tiles.length), q = [start.cty * w + start.ctx];
    seen[q[0]] = 1;
    for (let i = 0; i < q.length; i++) {
      for (const j of [q[i] - 1, q[i] + 1, q[i] - w, q[i] + w]) {
        if (!seen[j] && walk(j)) { seen[j] = 1; q.push(j); }
      }
    }
    const doors = new Int16Array(d.rooms.length);
    for (let i = 0; i < tiles.length; i++) {
      if (walk(i)) assert.ok(seen[i], 'disconnected ' + msg);
      if (tiles[i] === T.DOOR) doors[d.owner[i]]++;
    }
    const layouts = new Set();
    for (const r of d.rooms) {
      rooms++;
      assert.equal(doors[r.id], 3 * r.links.length, 'door ' + msg);
      assert.ok(!G.collides(r.cx, r.cy, 31), 'center ' + msg);
      for (const id of r.links) {
        const next = d.rooms[id], dx = next.gx - r.gx, dy = next.gy - r.gy;
        for (let n = -1; n <= 1; n++) {
          const i = (r.cty + dy * (r.h + 1) / 2 + dx * n) * w + r.ctx + dx * (r.w + 1) / 2 + dy * n;
          assert.equal(tiles[i], T.DOOR, 'missing door ' + msg);
          assert.equal(d.owner[i], r.id, 'owner ' + msg);
          assert.equal(tiles[i - dx - dy * w], T.FLOOR, 'blocked door ' + msg);
        }
      }
      if (r.type !== 'combat') continue;
      layouts.add(r.plan); plans.add(r.plan);
      g.active = r; r.locked = true;
      g.player = { x: r.cx, y: r.cy };
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        if (Math.abs(x - r.ctx) <= 2 || Math.abs(y - r.cty) <= 2) assert.equal(tiles[y * w + x], T.FLOOR, 'aisle ' + msg);
      }
      while (r.wave < r.waves) {
        g.enemies = []; G.spawnWave(r); waves++;
        for (const e of g.enemies) {
          spawns++;
          assert.ok(!G.collides(e.x, e.y, e.r), 'spawn ' + e.type + ' ' + msg);
        }
      }
      r.locked = false;
    }
    assert.equal(layouts.size, 4, 'layout variety ' + msg);
  }
}
console.log('900 floors OK', { rooms, waves, spawns, plans: plans.size });
