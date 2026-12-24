// 远征整备和主动技能。新开局只应用一次天赋，局内装备独立于菜单。
'use strict';
(function () {
  const G = window.G, TAU = Math.PI * 2;

  G.HEROES = {
    tide: { name: '潮汐祭司', trait: '护盾回复速度 +50%，能量上限 +20', weapon: 'pearl', skill: 'tides',
      hood: '#1987bc', trim: '#95fff1', cape: '#195383', apply: p => { p.stats.shieldRate *= 1.5; p.maxEnergy += 20; } },
    briar: { name: '荆棘守林人', trait: '生命上限 +20，投射物穿透 +1', weapon: 'thorn', skill: 'bloom',
      hood: '#6ba94c', trim: '#fff19c', cape: '#34644c', apply: p => { p.maxHp += 20; p.stats.pierce++; } },
    dawn: { name: '晨星舞者', trait: '攻速 +18%，能量上限 -30', weapon: 'halo', skill: 'nova',
      hood: '#d56191', trim: '#fff3bc', cape: '#873258', apply: p => { p.stats.rate *= 1.18; p.maxEnergy -= 30; } },
    keeper: { name: '提灯旅人', trait: '每秒额外回复 1 点能量', weapon: 'pistol', skill: 'lights',
      hood: '#32c3ac', trim: '#ff9942', cape: '#c34530', apply: p => { p.stats.regen += 1; } },
    forge: { name: '铸炉卫士', trait: '护盾上限 +25，移速 -6%', weapon: 'glaive', skill: 'guard',
      hood: '#bc6141', trim: '#ffca62', cape: '#762d2a', apply: p => { p.maxShield += 25; p.stats.speed *= 0.94; } },
    winter: { name: '霜羽使', trait: '能量上限 +50，武器耗能 -15%', weapon: 'rime', skill: 'snow',
      hood: '#619ae0', trim: '#b9faff', cape: '#4355a4', apply: p => { p.maxEnergy += 50; p.stats.costMul *= 0.85; } },
    volt: { name: '引雷师', trait: '技能冷却缩短 20%，生命上限 -10', weapon: 'lyre', skill: 'storm',
      hood: '#8165c3', trim: '#faff91', cape: '#543880', apply: p => { p.stats.skillRate *= 1.25; p.maxHp -= 10; } },
    fox: { name: '赤尾游侠', trait: '移速 +12%，闪避冷却缩短 15%', weapon: 'fan', skill: 'wind',
      hood: '#e34c40', trim: '#ffdfaa', cape: '#b72750', apply: p => { p.stats.speed *= 1.12; p.stats.dashCd *= 0.85; } },
    dusk: { name: '月影客', trait: '暴击率 +12%，护盾上限 -10', weapon: 'moon', skill: 'eclipse',
      hood: '#364778', trim: '#d5bbff', cape: '#6637a1', apply: p => { p.stats.crit += 0.12; p.maxShield -= 10; } }
  };

  G.makeAdventurer = function (kit) {
    const p = G.createPlayer();
    p.hero = kit.hero; p.skill = kit.skill;
    G.HEROES[p.hero].apply(p);
    p.hp = p.maxHp; p.shield = p.maxShield; p.energy = p.maxEnergy;
    if (kit.weapon !== 'pistol') p.weapons = [kit.weapon, 'pistol'];
    return p;
  };

  function pulse(p, radius, color) {
    G.game.effects.push({ type: 'ring', x: p.x, y: p.y, rad: radius, t: 0, dur: 0.36, color });
    G.fx.seal(p.x, p.y, color, radius * 0.72);
  }
  function sweep(p, radius, damage, fx) {
    for (const e of G.game.enemies.slice()) {
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > radius + e.r || e.dead || e.spawnT > 0) continue;
      const k = 215 / (d || 1);
      G.hurtEnemy(e, damage * p.stats.dmg * p.stats.skillPower, false, dx * k, dy * k, fx);
    }
  }
  function repel(p, radius, reflect) {
    const shots = G.game.ebullets;
    let count = 0;
    for (let i = shots.length - 1; i >= 0; i--) {
      const b = shots[i], dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
      if (d > radius) continue;
      if (count < 8) {
        G.fx.sparks(b.x, b.y, reflect ? '#deb2ff' : '#ffcc79', 4, 155);
        if (reflect) {
          const a = d > 0 ? Math.atan2(dy, dx) : p.aim;
          G.spawnBullet({ friendly: true, x: b.x, y: b.y, vx: 460 * Math.cos(a), vy: 460 * Math.sin(a),
            dmg: 13 * p.stats.dmg * p.stats.skillPower, color: '#cf9cff', skin: 'moon', life: 0.94 });
        }
      }
      count++;
      shots[i] = shots[shots.length - 1]; shots.pop();
    }
  }
  G.SKILLS = {
    tides: { name: '回潮', desc: '清除周围敌弹，回复 40 能量，每枚额外回复 4 护盾，最多 32', cd: 12, color: '#75faff',
      cast(p) {
        const before = G.game.ebullets.length;
        repel(p, 180, false);
        p.energy = Math.min(p.maxEnergy, p.energy + 40);
        p.shield = Math.min(p.maxShield, p.shield + 4 * Math.min(8, before - G.game.ebullets.length));
        pulse(p, 180, this.color);
      } },
    bloom: { name: '棘雨', desc: '向四周射出 12 枚穿透荆棘，每枚造成 19 点伤害', cd: 8, color: '#bafa74',
      cast(p) {
        for (let i = 0; i < 12; i++) {
          const a = p.aim + i * TAU / 12;
          G.spawnBullet({ friendly: true, x: p.x, y: p.y, vx: 410 * Math.cos(a), vy: 410 * Math.sin(a),
            dmg: 19 * p.stats.dmg * p.stats.skillPower, r: 5, pierce: 3, life: .85, color: this.color });
        }
        pulse(p, 90, this.color);
      } },
    nova: { name: '星火踏', desc: '震退并点燃附近敌人，造成 48 点伤害，立即重置闪避', cd: 10, color: '#ff93b9',
      cast(p) {
        p.dashCd = 0;
        sweep(p, 148, 48, { ignite: 2 }); pulse(p, 148, this.color);
      } },
    lights: { name: '流灯', desc: '放出 6 盏追踪火灯，每盏造成 16 点伤害', cd: 8, color: '#ffd475',
      cast(p) {
        for (let i = 0; i < 6; i++) {
          const a = p.aim + (i - 2.5) * 0.44;
          G.spawnBullet({ friendly: true, x: p.x, y: p.y, vx: 335 * Math.cos(a), vy: 335 * Math.sin(a),
            homing: 9, dmg: 16 * p.stats.dmg * p.stats.skillPower, fx: { proc: 0.5 },
            r: 5, life: 1.6, color: this.color, skin: 'comet' });
        }
        pulse(p, 62, this.color);
      } },
    guard: { name: '熔金护壁', desc: '清除近处敌弹，回复 24 点护盾，无敌 1 秒', cd: 13, color: '#ff9d5f',
      cast(p) {
        repel(p, 143, false);
        p.invuln = Math.max(1, p.invuln);
        p.shield = Math.min(p.maxShield, p.shield + 24);
        G.fx.shield(p, 'full'); pulse(p, 143, this.color);
      } },
    snow: { name: '冰花绽放', desc: '霜环造成 42 点范围伤害并大幅减速敌人', cd: 10, color: '#8aeaff',
      cast(p) { sweep(p, 198, 42, { freeze: true }); pulse(p, 198, this.color); } },
    storm: { name: '落雷', desc: '雷光击中最近的 5 名敌人，各造成 45 点伤害', cd: 11, color: '#b2baff',
      cast(p) {
        const dist = e => Math.hypot(e.x - p.x, e.y - p.y);
        const targets = G.game.enemies.filter(e => !e.dead && e.spawnT <= 0 && dist(e) < 370)
          .sort((a, b) => dist(a) - dist(b)).slice(0, 5);
        if (!targets.length) return false;
        for (const e of targets) {
          G.fx.arc(e, [e.x, e.y, e.x - 30, e.y - 205, e.x + 24, e.y - 80], false);
          G.hurtEnemy(e, 45 * p.stats.dmg * p.stats.skillPower, false, 0, 0, { proc: 0.6 });
        }
        pulse(p, 65, this.color);
      } },
    wind: { name: '追风', desc: '4 秒内攻速 +60%，移速 +25%，立即回复 30 点能量', cd: 15, color: '#69ffd0',
      cast(p) {
        p.boostT = 4; p.energy = Math.min(p.maxEnergy, p.energy + 30);
        pulse(p, 84, this.color);
      } },
    eclipse: { name: '月蚀', desc: '环斩造成 65 点伤害，清除近处敌弹并反射至多 8 枚', cd: 9, color: '#e09aff',
      cast(p) {
        repel(p, 125, true); sweep(p, 125, 65, { proc: 1 });
        G.game.effects.push({ type: 'slash', x: p.x, y: p.y, ang: p.aim, rad: 125, arc: TAU, t: 0, dur: 0.33, color: this.color, evo: true });
      } }
  };
  G.skillBurst = function (p) {
    pulse(p, 82, '#ff8447'); sweep(p, 82, 14, { ignite: 1 });
  };
  G.skillDelay = p => G.SKILLS[p.skill].cd / p.stats.skillRate;
  G.updateAbility = function (p, dt) {
    for (const k of ['castT', 'boostT', 'swapT', 'swingT', 'landT', 'skillCd']) p[k] = Math.max(0, p[k] - dt);
    const g = G.game;
    if (!G.input.pressed.KeyF || g.bigMap || p.dropT > 0 || g.winT > 0 || p.dashT > 0) return;
    if (p.skillCd > 0) { G.sfx('empty'); return; }
    const skill = G.SKILLS[p.skill];
    if (skill.cast(p) === false) {
      G.floatText(p.x, p.y - 28, '附近没有目标', skill.color); G.sfx('empty'); return;
    }
    p.skillCd = G.skillDelay(p); p.castT = 0.42;
    p.shield = Math.min(p.maxShield, p.shield + p.stats.skillShield);
    G.sfx('cast_' + p.skill); G.rumble(0.27, 0.38, 105);
    G.floatText(p.x, p.y - 30, skill.name, skill.color, 15);
  };
})();
