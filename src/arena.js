// 场地美术。远景只缓存当前楼层，墙饰、地纹与地砖一次烘焙到分块。
'use strict';
(function () {
  const G = window.G, S = G.TILE, TAU = Math.PI * 2;
  const box = (c, x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  function path(c, x, y, ...pts) {
    c.beginPath(); c.moveTo(x, y);
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  }
  function poly(c, fill, ...pts) {
    path(c, ...pts); c.closePath(); c.fillStyle = fill; c.fill();
  }
  function circle(c, r, width, color) {
    c.lineWidth = width; c.strokeStyle = color;
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
  }
  function halo(c, x, y, radius, color, a) {
    c.save(); c.globalCompositeOperation = 'lighter'; G.glow(c, color, x, y, radius, a); c.restore();
  }
  function chain(c, x, y, h, rot, color) {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.strokeStyle = color; c.lineWidth = 3;
    for (let n = 0; n < h; n += 12) {
      c.beginPath(); c.ellipse(0, n, n % 24 ? 1.2 : 4.4, 8, 0, 0, TAU); c.stroke();
    }
    c.restore();
  }
  function depthLayer(fi, th) {
    const bg = G.mkCanvas(1200, 760), c = bg.getContext('2d'), rng = G.prng(237 + fi);
    const hot = ['#f45712', '#48d7ff', '#b34eff'][fi], mid = ['#702a1c', '#255476', '#542379'][fi];
    const ink = ['#160d10', '#0a1624', '#130e26'][fi];
    const gr = c.createLinearGradient(0, 0, 0, 760);
    gr.addColorStop(0, ink); gr.addColorStop(0.47, mid); gr.addColorStop(1, fi ? ink : '#c63c10');
    box(c, 0, 0, 1200, 760, gr);
    for (let i = 0; i < 22; i++) halo(c, rng() * 1200, rng() * 760, 80 + rng() * 260, hot, 0.33);
    if (fi === 2) {
      // 星海中的残环与两层断柱
      c.save(); c.translate(595, 390); c.scale(1.32, 0.8); c.rotate(-0.28);
      for (const r of [274, 288, 363, 392]) circle(c, r, 3, '#bb81fc66');
      c.restore();
      for (let i = 0; i < 1400; i++) {
        const x = rng() * 1200, y = rng() * 760, k = i % 18 === 0 ? 2 : 1;
        box(c, x, y, k, k, '#f9c9fe');
        if (k > 1) halo(c, x, y, 9, hot, 0.84);
      }
    }
    for (let j = 0; j < 2; j++) {
      const stone = j ? ink : G.rgba(ink, 0.53), unit = [96, 114, 143][fi];
      for (let x = j * 32 - unit; x < 1220; x += unit) {
        const top = (j ? 300 : 42) + rng() * (j ? 406 : 370), w = unit * (0.16 + rng() * 0.37);
        if (fi === 0) {
          // 冶炉、熔铁瀑布与跨谷栈道
          box(c, x, top, w, 770, stone); box(c, x - 4, top, w + 8, 10, stone);
          const y = top + 29;
          for (let k = 0; k < 3; k++) box(c, x + w * 0.5 - 8 + k * 6, y, 3, 13, hot);
          if (rng() < 0.5) {
            box(c, x - 9, y + 36, w * 0.24, 720, '#f2440f');
            box(c, x - 8, y + 39, 2, 720, '#ffc451'); halo(c, x, y + 97, 108, hot, 0.85);
          }
          box(c, x, top + 100, unit, 9, stone);
          for (let k = 0; k <= unit; k += 12) box(c, x + k, top + 89, 3, 15, stone);
          box(c, x, top + 88, unit, 2, stone); box(c, x + unit - 6, top + 109, 6, 660, stone);
        } else if (fi === 1) {
          // 书库天窗，冰凌石柱
          box(c, x, 0, w, 760, stone);
          for (let y = top % 138; y < 800; y += 138) {
            box(c, x - 7, y, w + 14, 11, stone); box(c, x - 7, y, w + 14, 2, '#5899b0');
            for (let m = 0; m < 7; m++) {
              const ax = x + 5 + (w - 9) * rng();
              poly(c, '#7fedff55', ax - 4, y + 10, ax + 4, y + 10, ax - 1, y + 15 + rng() * 48);
            }
          }
          if (!j) {
            c.beginPath(); c.moveTo(x + w, top); c.quadraticCurveTo(x + w, top - 86, x + (unit + w) / 2, top - 124);
            c.quadraticCurveTo(x + unit, top - 86, x + unit, top);
            c.strokeStyle = stone; c.lineWidth = 12; c.stroke();
            halo(c, x + (unit + w) / 2, top - 27, 88, th.accent, 0.55);
          }
        } else {
          const h = 112 + rng() * 400;
          poly(c, stone, x, top, x + w * 0.57, top - 17, x + w, top, x + w, top + h, x + w * 0.4, top + h + 56, x, top + h);
          poly(c, '#ca95ff55', x, top, x + w * 0.57, top - 17, x + w, top, x + w * 0.35, top + 14);
          box(c, x + w * 0.35, top + 14, 2, h * 0.8, '#b278db88');
          box(c, x - 3, top + 29, w + 6, 4, '#8f60b577');
        }
      }
    }
    if (fi !== 2) for (let x = -48; x < 1450; x += 180 + rng() * 240) chain(c, x, 0, 945, rng() * 0.8 - 0.4, ink);
    for (let i = 0; i < 370; i++) {
      const x = rng() * 1200, y = rng() * 760, k = 0.4 + 2 * rng();
      box(c, x, y, k, k + 1, th.mote);
      if (i % 3 === 0) halo(c, x, y, 12, hot, 0.62);
    }
    box(c, 0, 0, 1200, 760, fi === 0 ? '#0b060e54' : '#0905162b');
    return bg;
  }
  let bg, lastFloor;
  G.drawDepth = function (c, g, th) {
    const fi = g.dungeon.fi;
    if (lastFloor !== fi) { bg = depthLayer(fi, th); lastFloor = fi; }
    const par = G.settings.reducedFx ? 0 : 1;
    c.drawImage(bg, Math.round((G.W - 1200) / 2 - Math.sin(g.cam.x / 490) * 54 * par),
      Math.round(-80 - Math.sin(g.cam.y / 510) * 65 * par));
  };

  // 地面纹章压低反差，包围玩家的预警圈始终画在上面。
  function crest(c, fi, a, R, boss) {
    c.save(); c.scale(R / 100, R / 100);
    const dim = G.rgba(a, boss ? 0.25 : 0.19), line = G.rgba(a, boss ? 0.42 : 0.34);
    circle(c, 100, 3, '#06050970'); circle(c, 98, 1, line);
    circle(c, 90, 12, '#07070b4d'); circle(c, 83, 1.5, dim);
    for (let i = 0; i < 48; i++) {
      c.rotate(TAU / 48);
      if (i % 6) box(c, -0.7, -94, 1.4, i % 2 ? 5 : 8, dim);
      else poly(c, line, 0, -103, 5, -91, 0, -76, -5, -91);
    }
    if (fi === 0) {
      // 炉芯齿轮
      circle(c, 54, 10, dim); circle(c, 44, 2, dim); circle(c, 17, 4, line);
      for (let i = 0; i < 12; i++) {
        c.rotate(TAU / 12);
        poly(c, dim, -10, -58, -7, -72, 7, -72, 10, -58);
        if (i % 2) box(c, -5, -43, 10, 24, dim);
      }
      G.poly(c, 6, 29, 0); c.strokeStyle = dim; c.lineWidth = 3; c.stroke();
    } else if (fi === 1) {
      G.poly(c, 6, 66, TAU / 4); c.strokeStyle = dim; c.lineWidth = 1.5; c.stroke();
      for (let i = 0; i < 6; i++) {
        c.rotate(TAU / 6);
        poly(c, dim, 0, -78, 4, -43, 0, -11, -4, -43);
        path(c, -15, -53, 0, -37, 15, -53); c.lineWidth = 3; c.stroke();
        path(c, 0, -28, 17, -31, 14, -13); c.lineWidth = 2; c.stroke();
        poly(c, line, 0, -76, 3, -69, 0, -62, -3, -69);
      }
    } else {
      circle(c, 38, 2, dim); circle(c, 19, 6, dim);
      for (const s of [1, -1]) {
        c.beginPath(); c.moveTo(-77, 0); c.quadraticCurveTo(0, 69 * s, 77, 0);
        c.strokeStyle = line; c.lineWidth = 3; c.stroke();
        path(c, -35, 40 * s, 0, 74 * s, 35, 40 * s); c.lineWidth = 1.5; c.stroke();
        poly(c, dim, -7, 45 * s, 0, 70 * s, 7, 45 * s, 0, 53 * s);
      }
      poly(c, line, 0, -20, 7, 0, 0, 20, -7, 0);
    }
    c.restore();
  }
  const crestRadius = r => r.type === 'boss' ? 153 : r.type === 'start' ? 72 : Math.round(r.h * S * 0.24);
  G.bakeArena = function (c, d, th, x, y, span) {
    for (const r of d.rooms) {
      const w = r.w * S / 2, h = r.h * S / 2;
      if (r.cx + w < x || r.cy + h < y || r.cx - w > x + span || r.cy - h > y + span) continue;
      c.save(); c.translate(r.cx, r.cy);
      const a = r.elite || r.type === 'chest' ? '#ffbf50' : r.type === 'shop' ? '#72ebb1' : th.accent;
      const k = (r.cut || 0) * S;
      for (const off of [8, 15]) {
        const u = w - off, v = h - off, ch = k + 13 - off * 0.5;
        G.chamfer(c, -u, -v, u * 2, v * 2, ch);
        c.strokeStyle = off === 8 ? '#0c080f66' : G.rgba(a, 0.28); c.lineWidth = off === 8 ? 8 : 1.5; c.stroke();
        if (off === 8) { c.strokeStyle = G.rgba(a, 0.35); c.lineWidth = 1; c.stroke(); }
      }
      // 楼层标志与通往四边的嵌条
      if (r.type !== 'shop' && r.type !== 'chest') {
        const boss = r.type === 'boss', R = crestRadius(r);
        for (let i = 0; i < 4; i++) {
          const l = (i % 2 ? h : w) - 22;
          for (const s of [-1, 1]) {
            box(c, R + 4, s * 5, l - R, 1, G.rgba(a, 0.21));
            for (let j = 0; j < 6; j++) box(c, l - j * 6, s * 10, 3, 2, G.rgba(a, 0.22));
          }
          poly(c, G.rgba(a, 0.34), R, 0, R + 14, 4, R + 27, 0, R + 14, -4);
          c.rotate(TAU / 4);
        }
        crest(c, d.fi, a, R, boss);
      }
      for (const sx of [1, -1]) for (const sy of [1, -1]) {
        c.save(); c.scale(sx, sy); c.translate(-w, -h);
        const p = Math.max(31, k / 2 + 23);
        c.translate(p, p); c.rotate(-TAU / 8);
        box(c, -33, -5, 66, 2, G.rgba(a, 0.36));
        box(c, -17, 1, 34, 2, G.rgba(a, 0.46));
        poly(c, '#110f16', -11, 0, 0, -11, 11, 0, 0, 11);
        poly(c, G.rgba(a, 0.7), -6, 0, 0, -7, 6, 0, 0, 7);
        c.restore();
      }
      c.restore();
    }
  };

  // 每块外沿都以房内一侧为基准画包边。让走廊和切角使用相同的碰撞边界。
  G.bakeWall = function (c, fi, th, x, y, face, key) {
    c.save(); c.translate(x + 16, y + 16); c.rotate(face * TAU / 4);
    const accent = th.accent, spot = key % 4;
    if (face !== 0) {
      box(c, -16, -12, 32, 24, '#08070ccc');
      box(c, -15, -10, 30, 19, th.face);
      box(c, -14, -7, 28, 14, th.roof);
      box(c, -16, -12, 32, 2, G.shade(th.wall, -0.22));
      box(c, -16, 11, 32, 2, th.wall);
      if (spot < 2) {
        for (let i = -10; i < 12; i += 5) {
          box(c, i, -5, 2, 10, G.rgba(accent, 0.33));
          box(c, i, 2, 2, 3, accent);
        }
      } else {
        for (const j of [-1, 1]) box(c, j * 11 - 1, -1, 2, 2, th.wall);
        poly(c, th.face, 0, -6, -6, 0, 0, 6, 6, 0);
        poly(c, accent, 0, -3, -3, 0, 0, 3, 3, 0);
      }
    } else if (fi === 0) {
      box(c, -16, -14, 32, 4, '#3c2421');
      box(c, -16, -13, 32, 1, '#e49b60');
      if (spot !== 3) {
        box(c, -15, -4, 30, 20, '#281a1e');
        box(c, -14, -3, 28, 17, '#110e12');
        for (let j = -11; j < 13; j += 6) {
          const h = 8 + ((j + key) & 5);
          box(c, j, 12 - h, 3, h, '#dd5019'); box(c, j, 9, 3, 3, '#ffbb49');
        }
        halo(c, 0, 10, 22, '#ff5617', 0.35);
      } else {
        box(c, -11, -16, 22, 31, '#351d18');
        box(c, -9, -14, 18, 27, '#855033');
        box(c, -4, -13, 8, 26, '#462825');
        for (let j = -10; j < 13; j += 15) box(c, -2, j, 4, 4, '#dc985c');
      }
    } else if (fi === 1) {
      box(c, -16, -10, 32, 26, '#15202f');
      box(c, -15, -9, 3, 25, '#628091');
      for (let n = 0; n < 6; n++) {
        const z = -11 + n * 4, h = 9 + ((key >> (n * 3)) & 7);
        box(c, z, 13 - h, 3, h, ['#70433a', '#4e89a7', '#785744', '#a78250'][(key + n) % 4]);
        box(c, z, 15 - h, 3, 1, '#ecda93aa');
      }
      box(c, -16, -16, 32, 6, '#b1e2eb'); box(c, -16, -16, 32, 2, '#effffc');
      for (let i = 0; i < 4; i++) {
        const j = -14 + i * 8, v = (key >> (i * 4)) & 15;
        poly(c, '#9de9ffcf', j, -10, j + 7, -10, j + 2, v - 7);
        poly(c, '#d4fdff', j, -11, j + 2, -11, j + 2, v - 7);
      }
    } else {
      box(c, -14, -15, 28, 30, '#2f1b42');
      box(c, -11, -12, 22, 26, '#171025');
      poly(c, '#673a83', -10, 14, -10, -5, 0, -12, 10, -5, 10, 14);
      poly(c, '#2a173e', -8, 14, -8, -4, 0, -10, 8, -4, 8, 14);
      if (spot) {
        poly(c, '#bb75ff', 0, -6, 4, 2, 0, 10, -4, 2);
        poly(c, '#ffd3ff', 0, -4, 1, 1, 0, 7, -2, 1);
        halo(c, 0, 2, 15, '#9e33ff', 0.69);
      }
      box(c, -16, -15, 32, 1, '#efbc73'); box(c, -16, 13, 32, 2, '#80508a');
    }
    c.restore();
  };

  // 封门时光沿嵌条汇入纹章，解锁时从纹章流向真实出口。单独计时，不占用战斗粒子。
  let pulse = null;
  G.pulseGates = function (room, locked) {
    pulse = G.settings.reducedFx ? null : { room, locked, start: G.game.time };
  };
  function drawGatePulse(c, g, r, th) {
    const k = (g.time - pulse.start) / 0.8;
    if (k >= 1 || pulse.room !== r || pulse.locked !== r.locked || G.settings.reducedFx) {
      pulse = null;
      return;
    }
    const R = crestRadius(r), col = pulse.locked ? th.accent : '#73f8cc';
    const u = pulse.locked ? 1 - k : k, strength = Math.sin(Math.PI * k);
    c.save(); c.translate(r.cx, r.cy);
    c.globalCompositeOperation = 'lighter';
    c.lineWidth = 2; c.strokeStyle = col;
    c.globalAlpha = strength * (1 - u) * 0.72;
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      c.beginPath(); c.arc(0, 0, R * 0.91, a + 0.08, a + TAU / 8 - 0.08); c.stroke();
    }
    for (const i of r.links) {
      const next = g.dungeon.rooms[i], dx = next.gx - r.gx, dy = next.gy - r.gy;
      const edge = (dx ? r.w : r.h) * S / 2 - 8;
      const x = G.lerp(R, edge, u), tail = G.clamp(x + (pulse.locked ? 38 : -38), R, edge);
      c.save(); c.rotate(Math.atan2(dy, dx));
      halo(c, x, 0, 35, col, strength * 0.45);
      c.globalAlpha = strength * 0.8;
      for (const y of [-5, 5]) { path(c, tail, y, x, y); c.stroke(); }
      poly(c, col, x - 6, 0, x, -3, x + 6, 0, x, 3);
      c.restore();
    }
    c.restore();
  }

  // 光沿地面刻槽从中心传到墙边。同步守护者自身时钟，暂停和慢动作都不会提前播放。
  G.drawGuardianFloor = function (c, g, th) {
    const b = g.boss, r = g.active;
    if (!b || b.dead || b.spawnT > 0 || !r || r.type !== 'boss') return;
    const phase = b.phase, weak = G.settings.reducedFx, t = weak ? 0 : b.age;
    const elapsed = b.phaseStart == null ? 1 : b.age - b.phaseStart;
    const wave = !weak && elapsed >= 0 && elapsed < 1 ? Math.sin(elapsed * Math.PI) : 0;
    const fi = g.dungeon.fi, a = th.accent, R = crestRadius(r);
    const light = 0.1 + phase * 0.065 + wave * 0.36;
    c.save(); c.translate(r.cx, r.cy);
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = a; c.globalAlpha = light; c.lineWidth = 2;
    // 矿道的炉齿、书库的六瓣霜花和祭坛的星环跟随各自的地纹。
    if (fi === 0) {
      for (let j = 0; j < 12; j++) {
        c.rotate(TAU / 12);
        c.globalAlpha = light * (0.75 + 0.24 * Math.cos(t * (1 + phase) - j * TAU / 12));
        poly(c, a, -15, -89, -10, -111, 10, -111, 15, -89);
        if (phase) box(c, -6, -106, 12, 2 + phase, '#ffda80');
      }
    } else if (fi === 1) {
      for (let j = 0; j < 6; j++) {
        c.rotate(TAU / 6);
        path(c, 0, -18, 0, -115); c.stroke();
        for (let i = 0; i <= phase; i++) {
          const y = -45 - i * 20;
          path(c, -18, y - 18, 0, y, 18, y - 18); c.stroke();
        }
        poly(c, '#c6ffff', 0, -123, 5, -105, 0, -95, -5, -105);
      }
    } else {
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(-118, 0); c.quadraticCurveTo(0, 106 * s, 118, 0); c.stroke();
        c.save(); c.rotate(t * s * 0.17);
        c.beginPath(); c.arc(0, 0, 59 + phase * 4, s * Math.PI, s * Math.PI + 2.5); c.stroke();
        c.restore();
      }
    }
    // 每个阶段点亮一段刻度，换阶段的高亮在下一招蓄力前消退。
    c.globalAlpha = light;
    for (let j = 0; j < 8; j++) {
      c.save(); c.rotate(j * TAU / 8);
      const start = -(phase + 1) * 0.097;
      for (let k = 0; k <= phase; k++) {
        c.beginPath(); c.arc(0, 0, R * 0.906, start + k * 0.194, start + k * 0.194 + 0.16);
        c.strokeStyle = k === phase ? '#ffebc0' : a; c.lineWidth = 3; c.stroke();
      }
      c.restore();
    }
    for (let j = 0; j < 4; j++) {
      const edge = (j % 2 ? r.h : r.w) * S / 2 - 15;
      const len = edge - R - 14;
      const u = wave ? elapsed : weak ? 0.52 : (t * (0.19 + phase * 0.07)) % 1;
      const pos = R + 7 + len * u;
      c.globalAlpha = light;
      for (const s of [-1, 1]) {
        box(c, R + 4, 5 * s, len + 6, 1, a);
        box(c, pos - 5, 5 * s - 1, 10, 3, '#ffdaa3');
      }
      halo(c, pos, 0, 24 + 38 * wave, a, light * 0.65);
      c.globalAlpha = light * 0.9;
      for (const s of [-1, 1]) {
        const end = 50 + (phase + 1) * 25;
        box(c, edge - 1, s * 50, 2, s * (end - 50), a);
        poly(c, a, edge - 6, s * end, edge, s * (end - 10), edge + 6, s * end, edge, s * (end + 10));
      }
      c.rotate(TAU / 4);
    }
    c.restore();
  };

  // 房间清空后的下行门。粒子只在局部绘制，和拾取物、碰撞、存档互不干扰。
  G.drawPortal = function (c, g, th, near) {
    const weak = G.settings.reducedFx, t = weak ? 0 : g.time, col = th.accent;
    c.fillStyle = '#090712'; c.beginPath(); c.arc(0, 0, 34, 0, TAU); c.fill();
    circle(c, 34, 2, '#e5b76b'); circle(c, 37, 1, G.rgba(col, 0.45));
    c.save(); c.rotate(t * 0.23);
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12);
      poly(c, i % 3 ? col : '#fff0b4', 39, -3, i % 3 ? 44 : 50, 0, 39, 3, 35, 0);
    }
    c.restore();
    for (let i = 0; i < 3; i++) {
      const r = 30 - i * 5, a = t * (i % 2 ? -1 : 1) * (0.88 + i * 0.4) + i * 0.75;
      c.lineWidth = i ? 1.8 : 3; c.strokeStyle = i % 2 ? '#fff4cc' : col;
      for (let j = 0; j < 3; j++) {
        const angle = a + j * TAU / 3;
        c.beginPath(); c.arc(0, 0, r, angle, angle + 1.64); c.stroke();
      }
    }
    if (!weak) for (let i = 0; i < 18; i++) {
      const k = (t * 0.53 + i * 0.38197) % 1, r = 68 - k * 43, a = i * 2.4 + k * k * 3;
      c.globalAlpha = Math.sin(k * Math.PI) * 0.85;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      box(c, x - 1, y - 1, 2, 2, i % 2 ? col : '#ffe9ad');
    }
    c.globalAlpha = 1;
    c.lineWidth = 2.5; c.strokeStyle = near ? '#ffffff' : '#ffde9e';
    for (let i = 0; i < 2; i++) {
      const y = -7 + i * 7 + 2 * Math.sin(t * 3);
      path(c, -7, y, 0, y + 5, 7, y); c.stroke();
    }
  };

  // 在当前房间的出口标出下一间房，亮色表示尚未探索。
  G.drawExits = function (c, g, th) {
    const r = g.room;
    if (!r || !r.visited) return;
    if (pulse) drawGatePulse(c, g, r, th);
    if (r.locked) return;
    const t = G.settings.reducedFx ? 0 : Math.sin(g.time * 3);
    for (const i of r.links) {
      const next = g.dungeon.rooms[i], dx = next.gx - r.gx, dy = next.gy - r.gy;
      const col = next.visited ? '#bcc4cc' : next.type === 'boss' ? '#ff6565' : next.elite ? '#ffc35a' : next.type === 'combat' ? '#ffe2ae' : G.roomColor[next.type] || th.accent;
      c.save(); c.translate(r.cx + dx * (r.w + 1) * S / 2, r.cy + dy * (r.h + 1) * S / 2);
      c.rotate(Math.atan2(dy, dx));
      box(c, -15, -46, 30, 92, '#100f17');
      for (const s of [-1, 1]) {
        box(c, s * 13 - 1, -44, 2, 88, G.rgba(col, 0.5));
        for (let j = 0; j < 4; j++) box(c, -6, s * (23 + j * 6) - 1, 12, 2, G.rgba(col, 0.38));
      }
      if (!next.visited) halo(c, 0, 0, 42, col, 0.28 + t * 0.075);
      c.strokeStyle = col; c.lineWidth = 2.5;
      for (const m of [-8, 0]) {
        const x = m + t * 2;
        path(c, x, -9, x + 6, 0, x, 9); c.stroke();
      }
      c.restore();
    }
  };
})();
