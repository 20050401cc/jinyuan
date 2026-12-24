// 存档：把进行中的远征和设置写进浏览器本地存储，刷新或重开后可继续
'use strict';
(function () {
  const G = window.G;
  const KEY_RUN = 'jinyuan.run.v1', KEY_CFG = 'jinyuan.cfg.v1';
  const S = G.save = { meta: null, timer: 0, cfgStr: '', rec: { runs: 0, wins: 0, best: 0 }, ok: true };

  function get(k) { try { return window.localStorage.getItem(k); } catch (e) { S.ok = false; return null; } }
  function set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { S.ok = false; return false; } }
  function del(k) { try { window.localStorage.removeItem(k); } catch (e) { S.ok = false; } }

  function packTiles(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return btoa(s);
  }
  function unpackTiles(b64, n) {
    const s = atob(b64);
    if (s.length !== n) throw new Error('bad tiles');
    const u8 = new Uint8Array(n);
    for (let i = 0; i < n; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }

  // 只在安全的时刻存档：不在战斗中、没有 Boss、角色活着
  function canSave() {
    const g = G.game;
    const safeState = g.state === 'play' || g.state === 'pause' || g.state === 'perk' || (g.state === 'settings' && g.back === 'pause');
    return safeState && g.player && g.player.hp > 0 && !g.active && !g.boss && !g.cine && !g.dying && g.winT < 0 && g.dungeon;
  }

  S.write = function () {
    if (!canSave()) return false;
    const g = G.game, p = g.player, d = g.dungeon, doors = [];
    for (let i = 0; i < d.owner.length; i++) if (d.owner[i] >= 0) doors.push(i, d.owner[i]);
    const data = {
      v: 1, sv: 3, diff: g.diff, floor: g.floor, runTime: g.runTime, kills: g.kills, goldTotal: g.goldTotal, dmgTaken: g.dmgTaken, dmgDealt: g.dmgDealt,
      perks: g.perksTaken.map(k => k.id),
      pending: g.state === 'perk' ? { mode: g.perkMode, ids: g.perkChoices.map(k => k.id) } : undefined,
      player: { x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, shield: p.shield, maxShield: p.maxShield, energy: p.energy, maxEnergy: p.maxEnergy, gold: p.gold, weapons: p.weapons, cur: p.cur, stats: p.stats,
        hero: p.hero, skill: p.skill, skillCd: p.skillCd, boostT: p.boostT },
      dungeon: { w: d.w, h: d.h, tiles: packTiles(d.tiles), doors },
      rooms: d.rooms.map(r => Object.assign({}, r, { locked: false })),
      items: g.items.map(it => ({ kind: it.kind, x: it.x, y: it.y, price: it.price || 0, wid: it.wid, opened: it.opened, item: it.item, perk: it.perk ? it.perk.id : undefined })),
      pickups: g.pickups.map(k => ({ kind: k.kind, x: k.x, y: k.y, val: k.val }))
    };
    if (!set(KEY_RUN, JSON.stringify(data))) return false;
    S.meta = { floor: g.floor, kills: g.kills, diff: g.diff };
    S.timer = 0;
    return true;
  };

  S.clear = function () { del(KEY_RUN); S.meta = null; };

  const int = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const coord = o => o && Number.isFinite(o.x) && Number.isFinite(o.y);
  const perkOf = id => G.PERKS.find(k => k.id === id);
  const positive = x => Number.isFinite(x) && x > 0;
  const count = x => Number.isFinite(x) && x > 0 ? x : 0;

  // 完整验证后才替换运行状态。损坏或新版存档不上菜单，但保留原始数据。
  function decodeRun(data) {
    if (!data || data.v !== 1 || (data.sv != null && !int(data.sv, 0, 3)) || !int(data.floor, 1, G.MAX_FLOOR)) throw new Error('bad save');
    const sp = data.player, p = G.createPlayer(), dd = data.dungeon, rooms = data.rooms;
    const fields = ['x', 'y', 'hp', 'maxHp', 'shield', 'maxShield', 'energy', 'maxEnergy', 'gold', 'cur'];
    if (!sp || !fields.every(k => Number.isFinite(sp[k])) || !Array.isArray(sp.weapons) ||
        !positive(sp.hp) || !positive(sp.maxHp) || !positive(sp.maxShield) || !positive(sp.maxEnergy)) throw new Error('bad player');
    for (const k of fields) p[k] = sp[k];
    // 只还原已经结算的数值，不在读档时叠加角色天赋或当前菜单配装。
    if (has(G.HEROES, sp.hero)) p.hero = sp.hero;
    if (has(G.SKILLS, sp.skill)) p.skill = sp.skill;
    p.skillCd = Math.min(count(sp.skillCd), G.SKILLS[p.skill].cd);
    p.boostT = p.skill === 'wind' ? Math.min(4, count(sp.boostT)) : 0;
    p.weapons = [has(G.WEAPONS, sp.weapons[0]) ? sp.weapons[0] : 'pistol', has(G.WEAPONS, sp.weapons[1]) ? sp.weapons[1] : null];
    if (!int(p.cur, 0, 1) || !p.weapons[p.cur]) p.cur = 0;
    for (const k of Object.keys(p.stats)) {
      const value = sp.stats?.[k];
      if (typeof p.stats[k] === 'boolean' ? typeof value === 'boolean' : Number.isFinite(value) && value >= 0) p.stats[k] = value;
    }
    for (const k of ['rate', 'dmg', 'speed', 'bulletSpeed', 'dashCd', 'skillRate', 'skillPower']) if (!positive(p.stats[k])) throw new Error('bad stats');
    const perks = (Array.isArray(data.perks) ? data.perks : []).map(perkOf).filter(Boolean);
    // 旧版的分裂弹仓把全局伤害乘 0.88，读旧档时还原。
    if (!data.sv) p.stats.dmg /= Math.pow(0.88, perks.filter(k => k.id === 'multi').length);
    if (!dd || !int(dd.w, 1, 256) || !int(dd.h, 1, 256) || !Array.isArray(dd.doors) ||
        dd.doors.length % 2 !== 0 || !Array.isArray(rooms) || !int(rooms.length, 2, 64) || rooms[0]?.type !== 'start') throw new Error('bad dungeon');
    const { w, h } = dd, n = w * h, tiles = unpackTiles(dd.tiles, n), owner = new Int16Array(n).fill(-1);
    for (const [i, r] of rooms.entries()) {
      if (!coord(r) || r.id !== i || !int(r.x, 0, w - 1) || !int(r.y, 0, h - 1) || !int(r.w, 1, w - r.x) || !int(r.h, 1, h - r.y) ||
          !int(r.ctx, r.x, r.x + r.w - 1) || !int(r.cty, r.y, r.y + r.h - 1) ||
          r.cx !== (r.ctx + 0.5) * G.TILE || r.cy !== (r.cty + 0.5) * G.TILE ||
          !Array.isArray(r.links) || !r.links.every(j => int(j, 0, rooms.length - 1))) throw new Error('bad room');
      r.locked = false;
    }
    const start = rooms[0], boss = rooms.find(r => r.type === 'boss');
    if (!boss || tiles[start.cty * w + start.ctx] !== G.T.FLOOR) throw new Error('bad dungeon');
    for (let i = 0; i < dd.doors.length; i += 2) {
      const t = dd.doors[i], r = dd.doors[i + 1];
      if (!int(t, 0, n - 1) || !int(r, 0, rooms.length - 1) || tiles[t] !== G.T.DOOR) throw new Error('bad door');
      owner[t] = r;
    }
    for (let i = 0; i < n; i++) if (tiles[i] > G.T.BLOCK || (tiles[i] === G.T.DOOR && owner[i] < 0)) throw new Error('bad tiles');
    const dungeon = { w, h, tiles, owner, rooms, floor: data.floor, start, boss };
    const items = [], pickups = [];
    for (const it of data.items) {
      if (!coord(it)) continue;
      const o = { kind: it.kind, x: it.x, y: it.y, price: count(it.price) };
      if (it.kind === 'weapon' && has(G.WEAPONS, it.wid)) o.wid = it.wid;
      else if (it.kind === 'chest') o.opened = !!it.opened;
      else if (it.kind === 'goods' && ['heal', 'energy', 'perk'].includes(it.item)) {
        o.item = it.item;
        if (it.item === 'perk') { o.perk = perkOf(it.perk); if (!o.perk) continue; }
      } else if (it.kind !== 'portal') continue;
      items.push(o);
    }
    for (const k of data.pickups || []) {
      if (coord(k) && ['coin', 'energy', 'health'].includes(k.kind) && positive(k.val)) pickups.push({ kind: k.kind, x: k.x, y: k.y, vx: 0, vy: 0, val: k.val, t: 1, r: 5 });
    }
    const pending = data.pending, mode = pending?.mode;
    let choices = [];
    if (pending) {
      if (!['start', 'elite', 'floor'].includes(mode) || (mode === 'floor' && data.floor >= G.MAX_FLOOR) ||
          !Array.isArray(pending.ids) || !int(pending.ids.length, 1, 3)) throw new Error('bad perk choices');
      choices = pending.ids.map(G.perkFromId);
      if (!choices.every(k => k && (!k.evo || p.weapons.includes(k.evo.from)))) throw new Error('bad perk choices');
    }
    const diff = has(G.DIFFS, data.diff) ? data.diff : 'nightmare';
    const meta = { floor: data.floor, kills: count(data.kills), diff };
    return { data, p, dungeon, perks, items, pickups, choices, mode, meta };
  }

  function loadRun() {
    try { return decodeRun(JSON.parse(get(KEY_RUN))); } catch (e) { return null; }
  }

  S.resume = function () {
    const run = loadRun(), g = G.game;
    if (!run) { S.meta = null; return false; }
    const { data, p, dungeon: d, perks, items, pickups, choices, mode, meta } = run;
    G.decorate(d);
    G.audio.stopBeam();
    g.enemies.length = g.bullets.length = g.ebullets.length = 0;
    g.particles.length = g.texts.length = g.effects.length = g.stains.length = 0;
    Object.assign(g, {
      player: p, diff: meta.diff, floor: meta.floor, dungeon: d, items, pickups,
      runTime: count(data.runTime), kills: meta.kills, goldTotal: count(data.goldTotal), dmgTaken: count(data.dmgTaken), dmgDealt: count(data.dmgDealt),
      perksTaken: perks, perkChoices: choices, perkMode: mode,
      active: null, boss: null, winT: -1, shake: 0, fade: 1, cine: null, bigMap: false,
      blastQ: [], sub: null, slow: null, flash: 0, dying: 0, floorCard: null, resultRecorded: false
    });
    g.dmgMul = (1 + 0.2 * (g.floor - 1)) * G.diff().dmg;
    if (G.collides(p.x, p.y, p.r)) { p.x = d.start.cx; p.y = d.start.cy; }
    p.invuln = 1;
    g.room = G.roomAt(p.x, p.y, 0) || d.start;
    g.cam.x = p.x - G.W / 2; g.cam.y = p.y - G.H / 2;
    G.prebakeNear(d, p.x, p.y);
    g.banner = { text: G.tf('继续远征 · 第 {0} 层', g.floor), t: 2.2 };
    // 卡片从菜单绘制过程中恢复时不应留在未淡入的黑场。
    if (choices.length) g.fade = 0;
    g.state = choices.length ? 'perk' : 'play'; g.stateT = 0;
    G.input.down = false;
    S.meta = meta; S.timer = 0;
    return true;
  };

  // 游戏中每隔两秒自动存一次
  S.auto = function (dt) {
    S.timer += dt;
    if (S.timer < 2) return;
    S.timer = 0;
    S.write();
  };

  // ---------- 设置与战绩 ----------
  function cfgNow() { return JSON.stringify({ touch: !!G.touch.on, muted: !!G.audio.muted, music: !!G.audio.musicOn, rec: S.rec }); }
  S.syncCfg = function () {
    const s = cfgNow();
    if (s !== S.cfgStr && set(KEY_CFG, s)) S.cfgStr = s;
  };
  S.record = function (win, floor) {
    S.rec.runs++;
    if (win) S.rec.wins++;
    S.rec.best = Math.max(S.rec.best, win ? G.MAX_FLOOR : floor);
    S.syncCfg();
  };

  S.init = function () {
    try {
      const c = JSON.parse(get(KEY_CFG));
      if (c) {
        if (typeof c.touch === 'boolean') G.touch.on = c.touch;
        if (typeof c.muted === 'boolean') G.audio.muted = c.muted;
        if (typeof c.music === 'boolean') G.audio.musicOn = c.music;
        if (c.rec) S.rec = { runs: c.rec.runs | 0, wins: c.rec.wins | 0, best: c.rec.best | 0 };
      }
    } catch (e) { /* 设置损坏时用默认值 */ }
    S.cfgStr = cfgNow();
    S.meta = loadRun()?.meta || null;
    // 切到后台或关闭页面前再存一次
    const flush = () => { S.write(); S.syncCfg(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  };
})();
