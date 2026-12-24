// 战斗反馈。粒子与短动画只读取事件快照，预警直接读取敌人的招式时钟。
'use strict';
(function () {
  const G = window.G, F = G.fx = {}, TAU = Math.PI * 2;
  const weak = () => G.settings.reducedFx;
  const accentLimit = () => weak() ? 26 : 72;
  const ease = k => 1 - (1 - k) ** 3;
  // 装饰随机数独立于战斗判定。绘制时只用时间和已保存的形状。
  let seed = 807;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  function accent(type, x, y, color, rad, dur, extra) {
    const list = G.game.effects;
    if (list.length >= accentLimit()) return;
    list.push({ type, x, y, color, rad, dur, t: 0, ...extra });
  }
  F.sparks = function (x, y, color, n, speed, dir = 0, spread = TAU) {
    const ps = G.game.particles, reduced = weak();
    // 接近粒子上限时，剩余火星仍应覆盖整个扇形。
    n = Math.min(reduced ? Math.floor(n / 3) : n, G.particleLimit() - ps.length);
    if (reduced) speed *= 0.7;
    for (let i = 0; i < n; i++) {
      const a = dir + ((i + rand()) / n - 0.5) * spread, v = (0.45 + rand() * 0.75) * speed;
      const life = (0.16 + rand() * 0.21) * (reduced ? 0.75 : 1);
      ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, life, max: life, streak: true, size: 1 + rand() * 1.6 });
    }
  };
  F.muzzle = function (p, w, id) {
    if (w.kind === 'beam') return;
    const a = p.aim, dx = Math.cos(a), dy = Math.sin(a), side = dx < 0 ? -4 : 4;
    const x = p.x + dx * (4 + w.len) - dy * side, y = p.y + dy * (4 + w.len) + dx * side;
    const heavy = w.count >= 6 || w.explode, size = heavy ? 33 : id === 'smg' ? 13 : 19;
    accent('flare', x, y, w.color, size, heavy ? 0.15 : 0.097, { ang: a, id });
    F.sparks(x, y, w.color, heavy ? 9 : 3, heavy ? 375 : 235, a, heavy ? 1.65 : 1.1);
  };
  F.parry = function (b, reflect) {
    const color = reflect ? '#ff83de' : '#97fff3';
    G.sfx('parry', b);
    accent('star', b.x, b.y, color, 19, 0.2, { ang: -0.7 });
    F.sparks(b.x, b.y, color, 6, 240);
  };
  F.ghost = function (p) {
    accent('ghost', p.x, p.y, p.shadowT > 0 ? '#d593ff' : '#45f6d9', 12, 0.24, { ang: Math.atan2(p.dvy, p.dvx) });
  };
  F.shield = function (p, kind) {
    accent('shield', p.x, p.y, '#87ccff', 22, kind === 'full' ? 0.48 : 0.32, { kind });
    if (kind === 'shatter') { F.sparks(p.x, p.y, '#9ee9ff', 12, 315); G.shards(p.x, p.y, '#8fc8ff', 7, 245); }
  };
  F.seal = function (x, y, color, r) {
    accent('seal', x, y, color, r, r >= 100 ? 0.82 : 0.56);
    F.sparks(x, y, color, r >= 100 ? 28 : 12, r * 4.5);
  };
  F.doors = function (room, locked) {
    G.pulseGates?.(room, locked);
    const d = G.game.dungeon, col = locked ? G.theme().accent : '#73f8cc';
    for (const door of d.doors) {
      if (d.rooms[door.owner] !== room) continue;
      const x = (door.tx + 0.5) * G.TILE, y = (door.ty + 0.5) * G.TILE;
      F.sparks(x, y, col, 7, locked ? 160 : 225, Math.atan2(room.cy - y, room.cx - x), 2.7);
      accent('ring', x, y, col, 24, 0.35);
    }
  };
  F.pickup = function (p, kind) {
    const heal = kind === 'health', color = heal ? '#85ff9a' : kind === 'coin' ? '#ffd558' : '#79e3ff';
    if (heal) accent('heal', p.x, p.y, color, 26, 0.5);
    F.sparks(p.x, p.y, color, heal ? 8 : 3, 150, -Math.PI / 2, 2.6);
  };
  F.hit = function (e, crit, kx, ky, fx) {
    const p = G.game.player;
    G.sfx(crit ? 'crit' : 'hit', e);
    if (crit || !p.hitCrit || !p.hitT) { p.hitT = crit ? 0.16 : 0.09; p.hitCrit = crit; }
    // 同一目标短时间内的多段命中只亮一次，暴击可覆盖普通命中。
    if (e.age < e.nextSpark && (!crit || e.sparkCrit)) return;
    e.nextSpark = e.age + 0.09; e.sparkCrit = crit;
    const a = kx || ky ? Math.atan2(ky, kx) : Math.atan2(e.y - p.y, e.x - p.x);
    const x = e.x - Math.cos(a) * e.r * 0.8, y = e.y - Math.sin(a) * e.r * 0.8;
    const col = crit ? '#ffdc57' : G.WEAPONS[fx?.id]?.color || '#ffeec9';
    F.sparks(x, y, col, crit ? 10 : 4, crit ? 310 : 170, a + Math.PI, 3.5);
    if (crit) accent('star', x, y, col, 29, 0.2, { ang: a - 0.6 });
  };
  // 把短时间内同一目标的多段伤害合计，保留暴击标记，限制高射速下的重叠。
  F.damage = function (e, dmg, crit) {
    let n = e.number;
    if (!n || n.t >= 0.18 || !G.game.texts.includes(n)) {
      e.lane = !e.lane;
      const lift = e.elite ? 37 : e.def.boss ? 17 : 25;
      n = e.number = G.floatText(e.x + (e.lane ? -10 : 10), e.y - e.r - lift, '', '#fff', 12);
      n.dmg = 0; n.dur = 0.56;
    }
    n.dmg += dmg;
    if (crit) { n.color = '#ffe14a'; n.size = 16; }
    n.str = String(Math.max(1, Math.round(n.dmg)));
  };
  F.arc = function (e, pts, prism) {
    const key = prism ? 'prismT' : 'arcT';
    if (e.age < e[key]) return;
    e[key] = e.age + (prism ? 0.094 : 0.068);
    G.sfx(prism ? 'spark' : 'arc', e);
    if (G.game.effects.length >= accentLimit()) return;
    // 折射保持直线，电弧在命中帧生成折点，避免每次重绘随机跳动。
    const lines = new Path2D();
    for (let i = 2; i < pts.length; i += 2) {
      lines.moveTo(e.x, e.y);
      if (!prism && !weak()) for (let j = 1; j < 6; j++) {
        lines.lineTo(G.lerp(e.x, pts[i], j / 6) + rand() * 15 - 7, G.lerp(e.y, pts[i + 1], j / 6) + rand() * 15 - 7);
      }
      lines.lineTo(pts[i], pts[i + 1]);
    }
    accent('bolt', 0, 0, prism ? '#ffe494' : '#76d7ff', 0, prism ? 0.15 : 0.19, { lines });
  };

  function circle(ctx, r, color, width, a = 0, b = TAU) {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(0, 0, r, a, b); ctx.stroke();
  }
  function diamond(ctx, x, y, w, h, color) {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(x - w, y); ctx.lineTo(x, y - h); ctx.lineTo(x + w, y); ctx.lineTo(x, y + h); ctx.fill();
  }
  function star(ctx, r, color) {
    diamond(ctx, 0, 0, r, r * 0.088, color); diamond(ctx, 0, 0, r * 0.075, r * 0.7, color);
    diamond(ctx, 0, 0, r * 0.6, 1.1, '#fffdeb'); diamond(ctx, 0, 0, 1.1, r * 0.51, '#fffdeb');
  }
  function crescent(ctx, r, start, end, w, color) {
    // 两条相切的弧线，刀尖细、刀腹厚。
    ctx.beginPath(); ctx.arc(0, 0, r, start, end);
    for (let i = 14; i >= 0; i--) {
      const a = G.lerp(start, end, i / 15), d = r - Math.sin(i * Math.PI / 15) * w;
      ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }
  F.drawEffect = function (ctx, e, k) {
    const r = e.rad, c = e.color, a = 1 - k, u = ease(k), reduced = weak(), dim = reduced ? 0.58 : 1;
    const follow = e.type === 'shield' && e.kind !== 'shatter' ? G.game.player : e;
    ctx.save(); ctx.translate(follow.x, follow.y);
    ctx.globalAlpha = a;
    if (e.type === 'slash') {
      const start = e.ang - e.arc / 2, end = start + e.arc * Math.min(1, 0.28 + k * 2.3);
      const tail = start + Math.max(0, k - 0.44) * e.arc * 1.25;
      if (!reduced) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.38;
        crescent(ctx, r, tail, end, 39, c);
      }
      ctx.globalAlpha = Math.sqrt(a) * dim;
      crescent(ctx, r - 1, tail, end, reduced ? 9 : 15, c);
      crescent(ctx, r - 2, tail, end, reduced ? 2 : 5, '#fff3ff');
      if (e.evo && !reduced) {
        crescent(ctx, r - 25, tail - 0.07, end - 0.3, 5, '#bd91ff');
        circle(ctx, r + 5, '#ff7aca', 1.3, tail + 0.1, end - 0.05);
      }
      if (!reduced) {
        ctx.translate(Math.cos(end) * (r - 4), Math.sin(end) * (r - 4));
        ctx.rotate(end); star(ctx, a * 20, c);
      }
    } else if (e.type === 'flare' || e.type === 'star') {
      ctx.rotate(e.ang);
      if (reduced) ctx.scale(0.7, 0.7);
      else {
        ctx.globalCompositeOperation = 'lighter';
        G.glow(ctx, c, 0, 0, r * 1.42, a * 0.65);
      }
      ctx.globalAlpha = Math.sqrt(a) * dim;
      if (e.type === 'star') star(ctx, r * (1.15 - k * 0.68), c);
      else if (e.id === 'permafrost' || e.id === 'seeker' || e.id === 'bouncer') {
        ctx.scale(0.46, 1); circle(ctx, r * (0.48 + k * 0.55), c, 2); star(ctx, r * a, c);
      } else {
        const length = r * (1.2 - k);
        diamond(ctx, length * 0.47, 0, length * 0.73, length * 0.28, c);
        diamond(ctx, length * 0.3, 0, length * 0.49, length * 0.12, '#fff9d5');
        diamond(ctx, 3, 0, 2, r * a * 0.47, c);
      }
    } else if (e.type === 'ghost') {
      ctx.rotate(e.ang); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * 0.47 * dim;
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(-2, -9); ctx.lineTo(-29, -6); ctx.lineTo(-20, 0); ctx.lineTo(-31, 7); ctx.lineTo(0, 8); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 9, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d6fff2'; ctx.fillRect(-40, -6, 30, 1.4); ctx.fillRect(-31, 6, 22, 1);
    } else if (e.type === 'bolt') {
      ctx.lineJoin = 'round';
      if (!reduced) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.43; ctx.strokeStyle = c; ctx.lineWidth = 6; ctx.stroke(e.lines);
      }
      ctx.globalAlpha = a * (reduced ? 0.8 : 0.95); ctx.strokeStyle = reduced ? c : '#f5ffff'; ctx.lineWidth = 1.6; ctx.stroke(e.lines);
    } else if (e.type === 'shield') {
      const full = e.kind === 'full', broken = e.kind === 'shatter';
      const d = r + (broken ? u * 22 : full ? a * 12 : u * 5);
      if (!reduced) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.14; G.poly(ctx, 6, d, Math.PI / 6); ctx.fillStyle = c; ctx.fill();
      }
      ctx.globalAlpha = Math.sqrt(a); ctx.strokeStyle = full ? '#9afffa' : '#a7dfff'; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(TAU / 6); const gap = broken ? (0.5 - k * 0.36) : 0.445;
        ctx.beginPath(); ctx.moveTo(d * 0.866, -gap * d); ctx.lineTo(d * 0.866, gap * d); ctx.stroke();
        diamond(ctx, d * 0.866, 0, 2.5, 3.5, '#eaffff');
      }
    } else if (e.type === 'heal') {
      ctx.fillStyle = c;
      for (let i = -1; i <= 1; i++) {
        const x = i * 16, y = -u * 27 + Math.abs(i) * 13;
        ctx.fillRect(x - 4, y - 1.5, 8, 3); ctx.fillRect(x - 1.5, y - 4, 3, 8);
      }
    } else if (e.type === 'seal') {
      const d = r * (0.26 + u * 0.74);
      if (!reduced) {
        ctx.globalCompositeOperation = 'lighter';
        G.glow(ctx, c, 0, 0, d * 1.25, a * 0.42);
      }
      ctx.globalAlpha = a * dim; circle(ctx, d, c, 1.8);
      if (!reduced) ctx.rotate(k * 0.6);
      for (let i = 0; i < 8; i++) {
        ctx.rotate(TAU / 8);
        if (!reduced) circle(ctx, d * 0.9, c, 1 + 2 * a, 0.07, 0.71);
        diamond(ctx, d * 0.91, 0, r * 0.115 * a, 3, '#fff5d0');
        if (!reduced) diamond(ctx, d * 0.66, 0, d * a * 0.28, d * 0.026, c);
      }
    } else if (e.type === 'boom') {
      const d = r * (0.25 + u * 0.78);
      if (!reduced) {
        ctx.globalCompositeOperation = 'lighter';
        G.glow(ctx, c, 0, 0, r * (0.86 + u * 0.75), a);
      }
      ctx.globalAlpha = a * dim; circle(ctx, d, c, 2 + 6 * a);
      if (!reduced) {
        circle(ctx, d * 0.98, '#fff9d8', 1.7);
        ctx.globalAlpha = a * a * 0.71;
        for (let i = 0; i < 13; i++) {
          ctx.rotate(TAU / 13);
          diamond(ctx, d * 0.75, 0, d * (i % 2 ? 0.39 : 0.55) * a, d * 0.1, c);
        }
        star(ctx, d * a, '#fff1ac');
      }
    } else if (e.type === 'ring') {
      ctx.globalAlpha = a * 0.65 * dim; circle(ctx, r * (0.2 + u * 0.8), c, 2.4 * a + 0.7);
    } else if (e.type === 'dust') {
      ctx.globalAlpha = a * 0.23 * dim; ctx.fillStyle = '#d8cfc4';
      ctx.beginPath(); ctx.arc(0, -k * 6, 3 + k * 6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  };

  F.projectile = function (ctx, b) {
    const id = b.skin, r = b.r;
    ctx.save();
    if (b.trail?.length && !weak()) {
      const trail = b.trail;
      ctx.strokeStyle = b.color; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(b.x, b.y);
      // 两次描边共用同一路径：近端留宽光带，远端只保留细线。
      let i = 0;
      for (; i < Math.min(6, trail.length); i += 2) ctx.lineTo(trail[i], trail[i + 1]);
      ctx.globalAlpha = 0.28; ctx.lineWidth = 4.5; ctx.stroke();
      for (; i < trail.length; i += 2) ctx.lineTo(trail[i], trail[i + 1]);
      ctx.globalAlpha = 0.68; ctx.lineWidth = 1.25; ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx));
    if (id === 'wave') {
      ctx.translate(-16, 0);
      crescent(ctx, 22, -0.86, 0.86, 8, b.color); crescent(ctx, 22, -0.73, 0.73, 3, '#fff');
    } else if (id === 'abyssblade') {
      // 反弹弹丸沿用断渊之刃的双层刃光，与仍有威胁的敌弹区分。
      diamond(ctx, -3, 0, 10, 4, b.color); diamond(ctx, 0, 0, 4, 2, '#fff3ff');
      ctx.translate(-13, 0); crescent(ctx, 12, -0.74, 0.74, 2.6, '#e5baff');
    } else if (id === 'moon' || id === 'twinmoon') {
      if (!weak()) ctx.rotate(b.life * 18);
      for (let j = 0; j < 2; j++) {
        ctx.rotate(Math.PI);
        crescent(ctx, r + 2, -1.4, 1.1, 4.6, b.color);
        crescent(ctx, r + 2, -1, 1.1, 1.6, '#fff');
      }
      diamond(ctx, 0, 0, 3, 3, b.returning ? '#fff1a7' : b.color);
    } else if (id === 'rime' || id === 'fan' || id === 'phoenix') {
      const ice = id === 'rime';
      for (const s of [-1, 1]) {
        ctx.save(); ctx.rotate(s * (ice ? 0.88 : 0.49));
        diamond(ctx, -7, 0, 6, 1.9, ice ? '#61acff' : '#ffbc55'); ctx.restore();
      }
      diamond(ctx, -3, 0, 11, 4, b.color); diamond(ctx, 0, 0, 7, 1.5, '#fff');
    } else if (id === 'lyre' || id === 'tempest') {
      ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-8, -4); ctx.lineTo(-12, 4); ctx.lineTo(-26, 0);
      ctx.strokeStyle = b.color; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      diamond(ctx, 0, 0, 7, 4.5, b.color);
    } else if (id === 'comet') {
      diamond(ctx, -10, 0, 17, 6, '#ff7923');
      diamond(ctx, 0, 0, 7, 7, b.color); diamond(ctx, 0, 0, 4, 4, '#fff');
    } else if (id === 'bouncer' || id === 'launcher') {
      ctx.fillStyle = '#321f25'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
      circle(ctx, r, b.color, 2.6); diamond(ctx, 0, 0, 3.8, 3.8, '#fffddd');
      if (id === 'launcher') diamond(ctx, -r - 7, 0, 9, 3, '#ff9d37');
    } else if (id === 'seeker' || id === 'permafrost') {
      diamond(ctx, -3, 0, 12, 4.5, id === 'seeker' ? '#a964ff' : '#57c7ff');
      diamond(ctx, -1, 0, 9, 2.3, '#fff');
      if (id === 'permafrost') { ctx.rotate(Math.PI / 4); diamond(ctx, -4, 0, 1.4, 8, '#b4f8ff'); }
    } else {
      const L = id === 'dragon' ? 31 : id === 'shotgun' ? 14 : id === 'smg' ? 10 : 21;
      if (id === 'dragon') diamond(ctx, -17, 0, 23, 4.8, '#d9481f');
      ctx.fillStyle = b.color; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.arc(0, 0, r, -1.62, 1.62); ctx.fill();
      diamond(ctx, -2, 0, 6, r * 0.66, '#fffee1');
    }
    ctx.restore();
  };
  F.beam = function (ctx, b, time) {
    const prism = b.id === 'judgement', c = prism ? '#ffd164' : '#3fd8ff';
    const len = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
    ctx.save(); ctx.translate(b.x1, b.y1); ctx.rotate(Math.atan2(b.y2 - b.y1, b.x2 - b.x1));
    if (weak()) {
      // 保留照射方向与落点，但不叠加端点光晕、旋转亮星和高频明暗脉动。
      ctx.globalAlpha = 0.86; ctx.fillStyle = c; ctx.fillRect(0, -1.5, len, 3);
      diamond(ctx, len, 0, 6, 4, c);
      ctx.restore(); return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 32);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.34; ctx.fillStyle = c; ctx.fillRect(0, -6, len, 12);
    ctx.globalAlpha = 0.96; ctx.fillStyle = prism ? '#fff9ea' : '#cbfaff';
    ctx.fillRect(0, -1.6 - pulse * 0.45, len, 3.2 + pulse * 0.9);
    if (prism) for (const s of [-1, 1]) {
      ctx.fillStyle = s < 0 ? '#7bf4ff' : '#e596ff'; ctx.fillRect(0, s * 5, len, 1.5);
    }
    for (let x = time * 375 % 63; x < len - 8; x += 63) diamond(ctx, x, 0, 9, 5, c);
    G.glow(ctx, c, 0, 0, 22, 0.68); G.glow(ctx, c, len, 0, 30 + pulse * 6, 0.82);
    ctx.translate(len, 0); ctx.rotate(time * 2.5); star(ctx, 15 + pulse * 4, c);
    ctx.restore();
  };

  // 箭头跟随当前锁定方向，外圈表示范围，内圈随蓄力合拢。减速和暂停不会抢跑。
  F.warning = function (ctx, e) {
    const wind = e.state === 'wind', aim = e.state === 'aim', fuse = e.state === 'fuse';
    const spore = e.type === 'spore' && e.t < 0.45;
    const radial = e.atk === 'ring' || e.atk === 'nova' || e.atk === 'gapring';
    if (!wind && !aim && !fuse && !spore && !e.tele && !radial) return;
    ctx.save(); ctx.translate(e.x, e.y);
    if (wind || aim || e.tele === 2) {
      const charge = e.atk === 'charge', dir = aim || wind ? e.face : e.aimA;
      const progress = aim ? 1 - e.t : wind ? 1 - e.t / 0.45 : charge ? e.at / 0.65 : Math.min(1, (e.at % 1.1) / 0.5);
      const locked = wind || (aim ? e.t <= 0.3 : charge ? e.at >= 0.45 : progress >= 1);
      const d = G.raycast(e.x, e.y, dir, wind ? 146 : charge ? 324 : 900).d;
      const radius = wind || charge ? e.r : aim ? 5 : 12;
      ctx.rotate(dir);
      ctx.fillStyle = locked ? 'rgba(255,57,38,0.24)' : 'rgba(255,70,75,0.13)';
      ctx.fillRect(0, -radius, d, 2 * radius);
      ctx.strokeStyle = locked ? '#ff6145' : '#ff8787'; ctx.lineWidth = 1.4;
      ctx.globalAlpha = locked ? 0.98 : 0.72;
      if (!locked) ctx.setLineDash([9, 6]);
      ctx.beginPath();
      for (const s of [-1, 1]) { ctx.moveTo(0, s * radius); ctx.lineTo(d, s * radius); }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = locked ? '#fff2ac' : '#ffbeb6'; ctx.lineWidth = locked ? 2 : 1.3;
      ctx.beginPath();
      const h = Math.min(radius * 0.75, 7);
      for (let x = e.r + 8 + (progress * 85) % 36; x < d - 7; x += 36) {
        ctx.moveTo(x, -h); ctx.lineTo(x + 6, 0); ctx.lineTo(x, h);
      }
      ctx.stroke();
      circle(ctx, e.r + 7, '#ffcf86', 2.5, -Math.PI * progress, Math.PI * progress);
    } else {
      const interval = e.atk === 'ring' ? 0.45 : e.atk === 'gapring' ? 0.7 : 0.5;
      const windup = e.n === 0 && e.atk !== 'gapring' ? 0.5 : 0;
      const k = fuse ? 1 - e.t / 0.5 : spore ? 1 - e.t / 0.45 :
        G.clamp((windup ? Math.min(e.at, windup) + e.acc : e.acc) / (windup + interval), 0, 1);
      const r = fuse ? 72 : e.r + 17, c = fuse ? '#ff5949' : spore ? '#b1ff80' : '#ffac64';
      if (fuse) {
        ctx.fillStyle = 'rgba(255,45,25,0.15)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        circle(ctx, r - 1, '#4e1419', 4);
      }
      circle(ctx, r, c, 2.2);
      circle(ctx, r * (1 - k) + e.r * k, '#ffe4a3', 1.5);
      for (let i = 0; i < 8; i++) {
        ctx.rotate(TAU / 8); diamond(ctx, r, 0, 5, 2.5, '#fff1c2');
      }
    }
    ctx.restore();
  };

  F.status = function (ctx, e) {
    if (!(e.burnT > 0 || e.slowT > 0 || e.elite)) return;
    ctx.save(); ctx.translate(e.x, e.y);
    if (e.elite) {
      ctx.translate(0, -e.r - 19); diamond(ctx, 0, 0, 5, 6, '#ffbf31'); diamond(ctx, 0, 0, 2, 3, '#fff7bd');
      ctx.translate(0, e.r + 19);
    }
    if (e.burnT > 0) {
      for (let i = 0; i < (weak() ? 2 : 5); i++) {
        const t = (e.age * 1.95 + i * 0.39) % 1;
        const x = Math.sin(i * 4.7 + t) * e.r * 0.91, y = e.r * (0.83 - t * 2.12);
        ctx.globalAlpha = 1 - t; diamond(ctx, x, y, 3, 8, '#ff6325'); diamond(ctx, x, y + 1.5, 1.7, 4, '#fff27c');
      }
    }
    if (e.slowT > 0) {
      ctx.globalAlpha = Math.min(1, e.slowT * 4);
      const d = e.r + 3;
      for (let i = -2; i <= 2; i++) {
        const x = i * d * 0.42, y = e.r * 0.8 + Math.cos(i * 1.2) * 2;
        const h = (e.slowK <= 0.3 ? 11 : 6) + Math.abs(i);
        diamond(ctx, x, y, 3.6, h, '#499ede'); diamond(ctx, x - 0.9, y - 1, 1.5, h - 1, '#c3fcff');
      }
    }
    ctx.restore();
  };
  F.player = function (ctx, p) {
    const charging = p.shield < p.maxShield && p.shieldT <= 0;
    if (!(p.hurtFlash > 0 || p.shadowT > 0 || charging)) return;
    ctx.save(); ctx.translate(p.x, p.y);
    if (charging) {
      ctx.globalAlpha = 0.67;
      circle(ctx, 18, '#6fbfff', 1.5, -Math.PI / 2, TAU * p.shield / p.maxShield - Math.PI / 2);
    }
    if (p.shadowT > 0) {
      ctx.globalAlpha = Math.min(1, p.shadowT * 3);
      for (let i = 0; i < 3; i++) {
        const a = p.shadowT * 5 + i * TAU / 3;
        circle(ctx, 22, '#e19fff', 1.8, a - 0.66, a); diamond(ctx, Math.cos(a)*22, Math.sin(a)*22, 3.5, 3.5, '#f8d1ff');
      }
    }
    if (p.hurtFlash > 0 && Number.isFinite(p.hurtFrom)) {
      const a = p.hurtFrom;
      ctx.globalAlpha = Math.min(1, p.hurtFlash * 7);
      crescent(ctx, 34, a - 0.8, a + 0.8, 5, p.lostHp ? '#ff4055' : '#7edaff');
      crescent(ctx, 34, a - 0.8, a + 0.8, 1.8, '#fff6eb');
    }
    ctx.restore();
  };
})();
