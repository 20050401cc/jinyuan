// node tools/check_combat.js —— 在全新的内存房间检查弹道与敌人接触，不读取存档。
'use strict';
const assert = require('node:assert/strict');
global.window = {};
for (const file of ['core', 'dungeon', 'bullets', 'player', 'enemies', 'bosses']) require('../src/' + file + '.js');
const G = window.G, W = 19, S = G.TILE, cx = 9.5 * S, cy = 9.5 * S;
const room = { id: 0, x: 0, y: 0, w: W, h: W, cx, cy, locked: false };
const no = () => {};
G.diff = () => ({ bspd: 1.1, hp: 1, boss: 1 });
G.sfx = G.rumble = no;
G.settings = { dmgNum: false, reducedFx: false };
G.fx = { sparks: no, seal: no, hit: no, shield: no };
function reset() {
  const p = G.createPlayer(), tiles = new Uint8Array(W * W).fill(G.T.FLOOR);
  Object.assign(p, { x: cx, y: cy });
  room.locked = false;
  G.game = { state: 'play', floor: 1, dmgMul: 1, dmgTaken: 0, dmgDealt: 0, player: p, room, active: room,
    dungeon: { w: W, h: W, tiles, owner: new Int16Array(tiles.length), rooms: [room] },
    enemies: [], bullets: [], ebullets: [], effects: [], particles: [], stains: [] };
  return G.game;
}
const shot = (props = {}) => G.spawnBullet({ friendly: true, x: cx - 17, y: cy, vx: 3000, vy: 0, r: 4, ...props });
const loss = e => e.maxhp - e.hp;
function ticks(duration, dt) {
  for (let i = 0; i < Math.ceil(duration / dt); i++) G.updateBullets(dt);
}
for (const dt of [1 / 20, 1 / 60, 1 / 120]) {
  let g = reset();
  G.eshoot(cx - 17, cy, 0, 620, 18, { r: 6 });
  ticks(.05, dt);
  assert.equal(g.player.shield, 32, '敌弹单步越过玩家时仍命中');
  assert.equal(g.ebullets.length, 0);
  g = reset();
  g.player.dashT = .12;
  G.eshoot(cx - 17, cy, 0, 620, 18, { r: 6 });
  ticks(.05, dt);
  assert.equal(g.player.shield, 50, '闪避仍能躲过敌弹');
  assert.equal(g.ebullets.length, 1);
  reset();
  const far = G.spawnEnemy('mite', cx + 42, cy, 0), near = G.spawnEnemy('mite', cx + 19, cy, 0);
  shot();
  ticks(.05, dt);
  assert.deepEqual([loss(far), loss(near)], [0, 1], '先命中路径上近的敌人而非数组靠前者');
  g = reset();
  const a = G.spawnEnemy('mite', cx + 5, cy, 0), b = G.spawnEnemy('mite', cx + 5, cy, 0), c = G.spawnEnemy('mite', cx + 27, cy, 0);
  shot({ x: cx - 5, vx: 90, pierce: 2 });
  ticks(.4, dt);
  assert.deepEqual([a, b, c].map(loss), [1, 1, 1], '重叠敌人也只各被同一发贯穿弹命中一次');
  assert.equal(g.bullets.length, 0);
  reset();
  const z = G.spawnEnemy('mite', cx + 13, cy, 0);
  shot({ x: cx - 8, vx: 1000, life: .025 });
  ticks(.06, dt);
  assert.equal(loss(z), 1, '保留最后不足一帧的射程');
  g = reset();
  const front = G.spawnEnemy('mite', cx + 3, cy, 0), behind = G.spawnEnemy('mite', cx + 66, cy, 0);
  g.dungeon.tiles[9 * W + 10] = G.T.BLOCK;
  const bounce = shot({ x: cx - 8, vx: 1150, bounce: 2, pierce: 5 });
  ticks(.065, dt);
  assert.deepEqual([loss(front), loss(behind), bounce.bounce], [2, 0, 1], '实际撞墙后反弹，可再次命中来路敌人');
  assert.ok(bounce.vx < 0);
  g = reset();
  g.dungeon.tiles[9 * W + 10] = G.T.BLOCK;
  shot({ x: cx - 8, vx: 2500, explode: 65 });
  G.updateBullets(.05);
  const boom = g.effects.find(e => e.type === 'boom');
  assert.ok(boom && Math.abs(boom.x - 10 * S) < .005, '榴弹在碰到墙的位置引爆');
  g = reset();
  g.dungeon.tiles[9 * W + 10] = G.T.DOOR;
  room.locked = true;
  g.player.x = cx + 72;
  G.eshoot(cx - 7, cy, 0, 2400, 18, { r: 6 });
  G.updateBullets(.05);
  assert.equal(g.player.shield, 50, '锁门挡住高速敌弹');
  assert.equal(g.ebullets.length, 0);
}

for (const [start, samples, end] of [
  [8, [190], 190], [-100, [190], 190], [-100, [5, 90], 90], [-100, [5, 6], -100]
]) {
  const g = reset(), boss = G.spawnEnemy('boss2', cx + start, cy, 0);
  Object.assign(boss, { phase: 0, atk: 'blink', at: .295, n: 0, alpha: .02, rest: 0 });
  const randomSpot = G.randomSpot;
  try {
    G.randomSpot = () => ({ x: cx + samples.shift(), y: cy });
    G.updateEnemies(.016);
  } finally { G.randomSpot = randomSpot; }
  assert.equal(boss.x, cx + end, '瞬移拒绝不安全落点');
  assert.equal(g.player.shield, 50, '瞬移离开时或穿过玩家时不扣盾');
}
for (const dash of [false, true]) {
  const g = reset(), enemy = G.spawnEnemy('lunger', cx - 10, cy + 19, 0);
  Object.assign(enemy, { state: 'dash', t: .2, face: 0 });
  g.player.dashT = dash ? .1 : 0;
  G.updateEnemies(.05);
  assert.equal(g.player.shield, dash ? 50 : 36, '扑咬冲撞沿真实路径命中，闪避状态除外');
}
console.log('30 combat cases OK (20 / 60 / 120 Hz)');
