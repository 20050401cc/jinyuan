// 玩家：移动、闪避、三条资源、射击、互动
'use strict';
(function () {
  const G = window.G;

  G.createPlayer = function () {
    return {
      x: 0, y: 0, r: 11, aim: 0,
      hp: 100, maxHp: 100, shield: 50, maxShield: 50, energy: 200, maxEnergy: 200,
      gold: 0, weapons: ['pistol', null], cur: 0,
      hero: 'keeper', skill: 'lights', skillCd: 0, boostT: 0, castT: 0, swapT: 0, swingT: 0, landT: 0,
      cd: 0, invuln: 0, shieldT: 0, dashT: 0, dashCd: 0, dvx: 0, dvy: 0, ghostT: 0,
      emptyT: 0, recoil: 0, muzzle: 0, moving: false, capeX: 0, capeY: 0, stepT: 0, beam: null, near: null, walk: 0, hurtFlash: 0,
      stats: {
        dmg: 1, rate: 1, speed: 1, crit: 0.05, pierce: 0, multishot: 0, costMul: 1, bulletSpeed: 1,
        shieldDelay: 3.5, shieldRate: 14, dashCd: 1.1, killEnergy: 0, killHeal: 0, thorns: false, goldMul: 1,
        burn: 0, burnBlast: false, chain: 0, frost: false, blood: false, wave: false, shadow: false,
        regen: 1.5, skillRate: 1, skillPower: 1, skillShield: 0, dashBurst: false, killSkill: 0
      }
    };
  };

  G.equipSlot = function (slot) {
    const p = G.game.player;
    if (!p.weapons[slot] || p.cur === slot) return;
    p.cur = slot;
    p.swapT = 0.23; p.swingT = 0;
    p.beam = null; p.muzzle = 0;
    G.audio.stopBeam();
    G.sfx('swap');
  };

  G.updatePlayer = function (dt) {
    const g = G.game, p = g.player, I = G.input, K = I.keys, s = p.stats;
    p.aim = Math.atan2(I.my + g.cam.y - p.y, I.mx + g.cam.x - p.x);
    G.updateAbility(p, dt);

    let mx = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
    let my = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0);
    let ml = Math.hypot(mx, my);
    if (ml) { mx /= ml; my /= ml; }
    if (G.touch.mvx || G.touch.mvy) { mx = G.touch.mvx; my = G.touch.mvy; ml = 1; }
    if (G.pad.mvx || G.pad.mvy) { mx = G.pad.mvx; my = G.pad.mvy; ml = 1; }

    p.shadowT = (p.shadowT || 0) - dt;
    p.hitT = Math.max(0, (p.hitT || 0) - dt);
    if (p.hp < p.maxHp * 0.3 && p.shield <= 0 && g.active) {
      p.beatT = (p.beatT || 0) - dt;
      if (p.beatT <= 0) { p.beatT = 1.05; G.sfx('beat'); }
    } else p.beatT = 0;
    if (p.dashCd > 0 && p.dashCd <= dt && g.active && !I.pressed.Space) G.sfx('ready');
    p.dashCd -= dt; p.invuln -= dt; p.cd -= dt; p.emptyT -= dt; p.hurtFlash -= dt;
    p.recoil = Math.max(0, p.recoil - dt * 8);
    p.muzzle = Math.max(0, p.muzzle - dt * 14);
    p.moving = ml > 0 || p.dashT > 0;
    p.moveX = mx; p.moveY = my;
    const cvx = p.dashT > 0 ? p.dvx / 640 * 9 : mx * 5, cvy = p.dashT > 0 ? p.dvy / 640 * 9 : my * 5, ck = 1 - Math.exp(-12 * dt);
    p.capeX += (cvx - p.capeX) * ck; p.capeY += (cvy - p.capeY) * ck;
    if (p.beam) { p.beam.t -= dt; if (p.beam.t <= 0) p.beam = null; }

    if (p.dashT > 0) {
      p.dashT -= dt;
      G.moveEntity(p, p.dvx * dt, p.dvy * dt);
      p.ghostT -= dt;
      if (p.ghostT <= 0) {
        p.ghostT = G.settings.reducedFx ? 0.07 : 0.028;
        G.fx.ghost(p);
      }
    } else {
      if (I.pressed.Space && p.dashCd <= 0) {
        const dx = ml ? mx : Math.cos(p.aim), dy = ml ? my : Math.sin(p.aim);
        p.dashT = 0.17; p.dvx = dx * 640; p.dvy = dy * 640;
        p.dashCd = s.dashCd; p.invuln = Math.max(p.invuln, 0.24);
        if (s.shadow) p.shadowT = 1.5;
        if (s.dashBurst) G.skillBurst(p);
        G.sfx('dash');
        G.fx.ghost(p);
        G.fx.sparks(p.x, p.y, s.shadow ? '#d199ff' : '#57ffdb', 10, 270, Math.atan2(-dy, -dx), 1.6);
        G.ach.ev('dash');
        for (let i = 0; i < 5; i++) g.effects.push({ type: 'dust', x: p.x + G.rand(-8, 8), y: p.y + 8 + G.rand(-4, 4), t: 0, dur: 0.4 });
      } else if (ml) {
        // 没有战斗时走得快一些，减少空房间跑图
        const sp = 195 * s.speed * (p.boostT > 0 ? 1.25 : 1) * (g.active || g.boss ? 1 : 1.25);
        const x0 = p.x, y0 = p.y;
        G.moveEntity(p, mx * sp * dt, my * sp * dt);
        const moved = Math.hypot(p.x - x0, p.y - y0);
        p.moving = moved > 0;
        p.walk += moved / 15;
        p.stepT -= moved / 230;
        if (p.moving && p.stepT <= 0) {
          p.stepT = 0.2;
          if (!g.active && p.dropT <= 0) G.sfx('step');
          g.effects.push({ type: 'dust', x: p.x - mx * 6, y: p.y + 10, t: 0, dur: 0.3 });
        }
      }
    }

    // 护盾：一段时间未受伤后自动恢复；能量有微量自然回复
    p.shieldT -= dt;
    if (p.shieldT <= 0 && p.shield < p.maxShield) {
      p.shield = Math.min(p.maxShield, p.shield + s.shieldRate * dt);
      if (p.shield === p.maxShield) { G.sfx('full'); G.fx.shield(p, 'full'); }
    }
    if (p.energy < p.maxEnergy) p.energy = Math.min(p.maxEnergy, p.energy + s.regen * dt);

    if (p.weapons[1]) {
      if (I.pressed.KeyQ || I.wheel) { G.equipSlot(p.cur ^ 1); p.cd = Math.max(p.cd, 0.12); }
      if (I.pressed.Digit1) G.equipSlot(0);
      if (I.pressed.Digit2) G.equipSlot(1);
    }
    if (I.down && p.cd <= 0 && p.dashT <= 0) G.fireWeapon(p);
    if (!I.down || !p.beam || p.dashT > 0) G.audio.stopBeam();

    // 最近的可互动物
    p.near = null;
    let bd = 64;
    for (const it of g.items) {
      if (it.kind === 'chest' && it.opened) continue;
      const d = Math.hypot(it.x - p.x, it.y - p.y);
      if (d < bd) { bd = d; p.near = it; }
    }
    if (I.pressed.KeyE && p.near) G.interact(p.near);
  };

  G.hurtPlayer = function (dmg, from) {
    const g = G.game, p = g.player;
    if (g.state !== 'play' || p.invuln > 0 || p.dashT > 0 || G.debug.god) return;
    dmg = Math.round(dmg);
    g.dmgTaken += dmg;
    G.rumble(0.7, 0.9, 160);
    const abs = Math.min(p.shield, dmg);
    p.shield -= abs;
    p.hp -= dmg - abs;
    p.invuln = 0.5; p.shieldT = p.stats.shieldDelay; p.hurtFlash = 0.25;
    g.shake = Math.max(g.shake, dmg - abs > 0 ? 9 : 5);
    p.hurtFrom = from; p.lostHp = dmg > abs;
    if (abs > 0) {
      const kind = p.shield > 0 ? 'shield' : 'shatter';
      G.sfx(kind); G.fx.shield(p, kind);
    }
    if (p.lostHp) G.sfx('hurt');
    G.burst(p.x, p.y, dmg - abs > 0 ? '#ff5d6c' : '#8fb7ff', 8, 160, 0.35, 3);
    if (p.stats.thorns) {
      const off = Math.random() * 6.28;
      for (let i = 0; i < 12; i++) {
        const a = off + i * Math.PI / 6;
        G.spawnBullet({ friendly: true, x: p.x, y: p.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, dmg: 16 * p.stats.dmg, color: '#8fb7ff', life: 0.8 });
      }
    }
    if (p.hp <= 0) { p.hp = 0; G.endRun(false); }
  };

  // ---------- 互动：武器、宝箱、商店、传送门 ----------
  G.takeWeapon = function (it) {
    const g = G.game, p = g.player;
    if (!p.weapons[1]) {
      p.weapons[1] = it.wid; p.cur = 1;
      g.items.splice(g.items.indexOf(it), 1);
    } else {
      const old = p.weapons[p.cur];
      p.weapons[p.cur] = it.wid;
      it.wid = old; it.price = 0;
    }
    p.cd = 0.2;
    p.swapT = 0.23; p.swingT = 0;
    p.beam = null; G.audio.stopBeam();
    G.sfx('pick');
    G.fx.seal(p.x, p.y, G.WEAPONS[p.weapons[p.cur]].color, 38);
    G.ach.ev('weapon', p.weapons[p.cur]);
    G.floatText(p.x, p.y - 26, G.WEAPONS[p.weapons[p.cur]].name, '#fff', 14);
  };

  G.randomWeapon = function () {
    const p = G.game.player;
    const pool = G.WEAPON_IDS.filter(id => id !== 'pistol' && p.weapons.indexOf(id) < 0 && !G.game.items.some(it => it.wid === id));
    return G.pick(pool.length ? pool : G.WEAPON_IDS.filter(id => id !== 'pistol'));
  };

  G.interact = function (it) {
    const g = G.game, p = g.player;
    if (it.price) {
      if (p.gold < it.price) { G.floatText(p.x, p.y - 22, '金币不足', '#ffcf6b'); G.sfx('empty'); return; }
      p.gold -= it.price;
      G.ach.ev('buy');
    }
    if (it.kind === 'weapon') {
      G.takeWeapon(it);
    } else if (it.kind === 'chest') {
      it.opened = true;
      G.ach.ev('chest');
      G.sfx('chest', it);
      G.fx.seal(it.x, it.y, '#ffd86b', 62);
      G.burst(it.x, it.y, '#ffd86b', 18, 200, 0.5, 3);
      g.items.push({ kind: 'weapon', wid: G.randomWeapon(), x: it.x, y: it.y + 40, price: 0 });
      for (let i = 0; i < 8; i++) G.dropPickup('coin', it.x, it.y, 2);
      for (let i = 0; i < 3; i++) G.dropPickup('energy', it.x, it.y, 15);
    } else if (it.kind === 'goods') {
      if (it.item === 'heal') { p.hp = Math.min(p.maxHp, p.hp + 40); G.floatText(p.x, p.y - 22, '+40 生命', '#7dff9a'); }
      else if (it.item === 'energy') { p.energy = p.maxEnergy; G.floatText(p.x, p.y - 22, '能量已充满', '#6fe0ff'); }
      else if (it.item === 'perk') { G.applyPerk(it.perk); G.floatText(p.x, p.y - 22, it.perk.name, '#ffd86b', 14); }
      if (it.item === 'perk') G.sfx('perk');
      else {
        G.sfx(it.item === 'heal' ? 'heal' : 'orb');
        G.fx.pickup(p, it.item === 'heal' ? 'health' : 'energy');
      }
      g.items.splice(g.items.indexOf(it), 1);
    } else if (it.kind === 'portal') {
      G.sfx('portal');
      G.openPerkChoice();
    }
  };

  G.itemLabel = function (it) {
    const price = it.price ? G.tf('（{0} 金币）', it.price) : '';
    if (it.kind === 'weapon') return G.tf(it.price ? '购买 {0}' : '拾取 {0}', G.tr(G.WEAPONS[it.wid].name)) + price;
    if (it.kind === 'chest') return G.tr('打开宝箱');
    if (it.kind === 'portal') return G.tr('进入传送门');
    if (it.item === 'heal') return G.tf('购买 {0}', G.tr('生命药剂')) + price;
    if (it.item === 'energy') return G.tf('购买 {0}', G.tr('能量电池')) + price;
    return G.tf('购买 {0}', G.tr(it.perk.name)) + price;
  };
})();
