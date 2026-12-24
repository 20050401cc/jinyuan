// 世界渲染：地图 → 物体 → 光照暗幕 → 发光层（子弹/火焰/特效）→ 氛围
'use strict';
(function () {
  const G = window.G;
  const TAU = Math.PI * 2, OUT = '#140e14';

  // 字体见 i18n.js；maxW 给定时超宽的文字会自动缩小字号
  G.setFont = function (ctx, str, size, bold, title, maxW) {
    const wt = title && G.lang === 'en' ? '900 ' : bold ? 'bold ' : '', fam = title ? G.FONT_T : G.FONT;
    ctx.font = wt + size + 'px ' + fam;
    if (maxW) {
      const w = ctx.measureText(str).width;
      if (w > maxW) ctx.font = wt + Math.max(7, size * maxW / w).toFixed(1) + 'px ' + fam;
    }
  };
  G.text = function (ctx, str, x, y, size, color, align, bold, title, maxW) {
    str = G.tr(str);
    G.setFont(ctx, str, size, bold, title, maxW);
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  };
  // 带深色描边的文字（世界内飘字、提示）
  G.textO = function (ctx, str, x, y, size, color, align) {
    str = G.tr(str);
    ctx.font = 'bold ' + size + 'px ' + G.FONT;
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,6,10,0.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  };

  let vignette = null, redVig = null, blueVig = null;
  G.resetHooks.push(() => { vignette = redVig = blueVig = null; });
  function vig(inner, outer, color) {
    const c = G.mkCanvas(G.W, G.H), x = c.getContext('2d');
    const gr = x.createRadialGradient(G.W / 2, G.H / 2, inner, G.W / 2, G.H / 2, outer);
    gr.addColorStop(0, 'rgba(' + color + ',0)'); gr.addColorStop(1, 'rgba(' + color + ',0.75)');
    x.fillStyle = gr; x.fillRect(0, 0, G.W, G.H);
    return c;
  }

  function shadow(ctx, x, y, rx) {
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.38, 0, 0, TAU); ctx.fill();
  }

  function visible(cam, x, y, r) {
    return x + r >= cam.x && x - r < cam.x + G.W && y + r >= cam.y && y - r < cam.y + G.H;
  }
  function drawStains(ctx, g, cam) {
    for (const s of g.stains) {
      if (!visible(cam, s.x, s.y, s.r * 1.2)) continue;
      ctx.globalAlpha = s.a; ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.62, s.rot, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s.x + s.r * 0.8, s.y + s.r * 0.2, s.r * 0.35, s.r * 0.25, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawItems(ctx, g, th, cam) {
    for (const it of g.items) {
      if (!visible(cam, it.x, it.y, it.kind === 'portal' ? 70 : 54)) continue;
      const bob = Math.sin(g.time * 3 + it.x) * 3;
      ctx.save();
      ctx.translate(it.x, it.y);
      if (it.kind === 'portal') {
        G.drawPortal(ctx, g, th, g.player.near === it);
        ctx.restore();
        continue;
      }
      if (it.price) {
        // 商店货架底座
        shadow(ctx, 0, 20, 18);
        ctx.beginPath(); ctx.moveTo(-13, 10); ctx.lineTo(13, 10); ctx.lineTo(16, 20); ctx.lineTo(-16, 20); ctx.closePath(); G.ink(ctx, '#4a4450', 2);
        ctx.fillStyle = '#6a6472'; ctx.fillRect(-13, 9, 26, 3);
      } else shadow(ctx, 0, 15, 14);
      if (it.kind === 'weapon') {
        ctx.translate(-13, bob - 2); ctx.rotate(-0.4);
        G.drawWeapon(ctx, it.wid, 1.5);
      } else if (it.kind === 'chest') {
        ctx.beginPath(); ctx.rect(-15, -3, 30, 17); G.ink(ctx, it.opened ? '#5a3c1c' : '#8a5a26', 2.2);
        ctx.fillStyle = it.opened ? '#8a6a30' : '#f0bb4e'; ctx.fillRect(-15, 4, 30, 3);
        ctx.fillRect(-10, -3, 3, 17); ctx.fillRect(7, -3, 3, 17);
        if (it.opened) {
          ctx.beginPath(); ctx.rect(-13, -7, 26, 6); G.ink(ctx, '#140c06', 2);
          ctx.beginPath(); ctx.moveTo(-15, -7); ctx.lineTo(-13, -17); ctx.lineTo(13, -17); ctx.lineTo(15, -7); ctx.closePath(); G.ink(ctx, '#6e4520', 2.2);
        } else {
          ctx.beginPath(); ctx.moveTo(-15, -3); ctx.quadraticCurveTo(-15, -16, 0, -16); ctx.quadraticCurveTo(15, -16, 15, -3); ctx.closePath(); G.ink(ctx, '#b47a2c', 2.2);
          ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(-5, -11, 6, 2, -0.2, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.rect(-3.5, -6, 7, 8); G.ink(ctx, '#fff3c4', 1.6);
          ctx.fillStyle = OUT; ctx.fillRect(-1, -3, 2, 3);
        }
      } else {
        ctx.translate(0, bob - 4);
        if (it.item === 'heal') {
          ctx.beginPath(); ctx.rect(-3.5, -14, 7, 7); G.ink(ctx, '#e8e8f0', 1.8);
          ctx.beginPath(); ctx.arc(0, 2, 10, 0, TAU); G.ink(ctx, '#ff5d6c', 2);
          ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-4, -2, 3, 5, 0.5, 0, TAU); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.fillRect(-1.5, -2.5, 3, 10); ctx.fillRect(-5, 1, 10, 3);
        } else if (it.item === 'energy') {
          ctx.beginPath(); ctx.rect(-3, -15, 6, 4); G.ink(ctx, '#8a909c', 1.6);
          ctx.beginPath(); ctx.rect(-8, -11, 16, 23); G.ink(ctx, '#27313c', 2);
          ctx.fillStyle = '#6fe0ff'; ctx.fillRect(-5, -8, 10, 17);
          ctx.fillStyle = '#eafcff'; ctx.beginPath(); ctx.moveTo(1, -6); ctx.lineTo(-3, 1); ctx.lineTo(0, 1); ctx.lineTo(-1, 7); ctx.lineTo(3, -1); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill();
        } else {
          G.poly(ctx, 6, 15, Math.PI / 6); G.ink(ctx, '#17131c', 2);
          ctx.strokeStyle = it.perk.color; ctx.lineWidth = 2; G.poly(ctx, 6, 11.5, Math.PI / 6); ctx.stroke();
          G.text(ctx, it.perk.glyph, 0, 1, 14, it.perk.color, 'center', true);
        }
      }
      ctx.restore();
    }
  }

  function drawPickups(ctx, g, cam) {
    for (const k of g.pickups) {
      if (!visible(cam, k.x, k.y, 12)) continue;
      if (k.kind === 'coin') {
        const w = Math.abs(Math.cos(g.time * 6 + k.x)) * 4 + 1;
        ctx.beginPath(); ctx.ellipse(k.x, k.y, w, 5, 0, 0, TAU); G.ink(ctx, '#ffcf3e', 1.5);
        ctx.fillStyle = '#fff6c8'; ctx.fillRect(k.x - w * 0.35, k.y - 3, Math.max(1, w * 0.3), 4);
      } else if (k.kind === 'energy') {
        ctx.beginPath(); ctx.moveTo(k.x, k.y - 6); ctx.lineTo(k.x + 4.5, k.y); ctx.lineTo(k.x, k.y + 6); ctx.lineTo(k.x - 4.5, k.y); ctx.closePath(); G.ink(ctx, '#6fe0ff', 1.5);
        ctx.fillStyle = '#eafcff'; ctx.fillRect(k.x - 1, k.y - 3, 2, 3);
      } else {
        const s = 1 + Math.sin(g.time * 6 + k.y) * 0.1;
        ctx.save(); ctx.translate(k.x, k.y); ctx.scale(s, s);
        ctx.beginPath(); ctx.moveTo(0, 6); ctx.bezierCurveTo(-9, -1, -5, -8, 0, -3); ctx.bezierCurveTo(5, -8, 9, -1, 0, 6); ctx.closePath(); G.ink(ctx, '#5dff8a', 1.5);
        ctx.restore();
      }
    }
  }

  function drawEnemies(ctx, g, cam) {
    for (const e of g.enemies) {
      if (e.spawnT > 0 || !visible(cam, e.x, e.y, e.r * 2 + 16)) continue;
      const def = e.def;
      shadow(ctx, e.x, e.y + e.r * 0.85, e.r);
      ctx.save();
      ctx.translate(e.x, e.y);
      if (def.boss && e.alpha < 1) ctx.globalAlpha = Math.max(0.08, e.alpha);
      def.draw(ctx, e);
      ctx.restore();
    }
  }

  // 光照之后绘制：出生法阵、预警线、血条
  function drawEnemyOverlays(ctx, g, cam) {
    for (const e of g.enemies) {
      const def = e.def;
      const onScreen = visible(cam, e.x, e.y, e.r + 46);
      if (e.spawnT > 0) {
        if (!onScreen) continue;
        const k = 1 - e.spawnT / (e.spawnMax || 1), R = e.r + 10;
        const weak = G.settings.reducedFx, a = weak ? 0 : g.time * 4;
        ctx.save(); ctx.translate(e.x, e.y); ctx.scale(1, 0.55);
        ctx.strokeStyle = def.color; ctx.globalAlpha = 0.35 + k * 0.6; ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.arc(0, 0, R, a, a + TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(0, 0, R * k, 0, TAU); ctx.stroke();
        G.poly(ctx, 3, R * 0.8, -a * 0.75); ctx.stroke();
        ctx.restore();
        if (weak) continue;
        const gr = ctx.createLinearGradient(0, e.y - 46, 0, e.y);
        gr.addColorStop(0, G.rgba(def.color, 0)); gr.addColorStop(1, G.rgba(def.color, 0.5 * k));
        ctx.fillStyle = gr; ctx.fillRect(e.x - e.r * k, e.y - 46, e.r * 2 * k, 46);
        ctx.globalAlpha = 1;
        continue;
      }
      if (onScreen) G.fx.status(ctx, e);
      // 敌人本体可能在屏幕外，瞄准线仍可能打进视口。
      G.fx.warning(ctx, e);
      if (onScreen && !def.boss && e.hp < e.maxhp) {
        const w = Math.max(22, e.r * 2), x = e.x - w / 2, y = e.y - e.r - 12;
        ctx.fillStyle = OUT; ctx.fillRect(x - 1, y - 1, w + 2, 5);
        ctx.fillStyle = '#ff5d6c'; ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxhp), 3);
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxhp), 1);
      }
    }
  }

  // 发光层：火焰、子弹光晕、光束（加色混合）
  function drawGlowLayer(ctx, g, th, cam) {
    const p = g.player, weak = G.settings.reducedFx;
    ctx.globalCompositeOperation = 'lighter';
    G.drawTorches(ctx, g, true, cam);
    for (const it of g.items) {
      if ((it.kind === 'chest' && it.opened) || !visible(cam, it.x, it.y, it.kind === 'portal' ? 78 : 30)) continue;
      const col = it.kind === 'portal' ? th.accent : it.kind === 'weapon' ? G.WEAPONS[it.wid].color : it.kind === 'chest' ? '#ffd86b' : it.item === 'heal' ? '#ff5d6c' : it.item === 'energy' ? '#6fe0ff' : it.perk.color;
      G.glow(ctx, col, it.x, it.y, it.kind === 'portal' ? 70 + Math.sin(g.time * 4) * 8 : 30, it.kind === 'portal' ? 0.6 : 0.3);
    }
    for (const k of g.pickups) if (visible(cam, k.x, k.y, 12)) G.glow(ctx, k.kind === 'coin' ? '#ffcf3e' : k.kind === 'energy' ? '#6fe0ff' : '#5dff8a', k.x, k.y, 12, 0.35);
    if (!weak) for (const b of g.bullets) if (visible(cam, b.x, b.y, b.r * 4.2)) G.glow(ctx, b.color, b.x, b.y, b.r * 4.2, 0.6);
    for (const e of g.enemies) {
      if (!visible(cam, e.x, e.y, e.r * 3 + 6)) continue;
      if (e.def.boss && e.spawnT <= 0) G.glow(ctx, e.def.color, e.x, e.y, e.r * 3 + Math.sin(g.time * 5) * 6, 0.28);
      if (e.elite) G.glow(ctx, '#ffd24a', e.x, e.y, e.r * 2.6 + Math.sin(g.time * 6) * 4, 0.45);
      if (e.burnT > 0) G.glow(ctx, '#ff7a2a', e.x, e.y, e.r * 2.4 + Math.sin(g.time * 18 + e.id) * 3, 0.7);
      if (e.slowT > 0) G.glow(ctx, '#9ad8ff', e.x, e.y, e.r * 2.2, 0.55);
    }
    if (p.muzzle > 0 && !weak && G.WEAPONS[p.weapons[p.cur]].kind !== 'melee') {
      G.glow(ctx, G.WEAPONS[p.weapons[p.cur]].color, p.x + Math.cos(p.aim) * 26, p.y + Math.sin(p.aim) * 26, 30 * p.muzzle + 8, 0.52);
    }
    for (const q of g.particles) {
      if (q.tri) continue;
      const margin = q.size + (q.streak ? Math.max(Math.abs(q.vx), Math.abs(q.vy)) * 0.036 : 0);
      if (!visible(cam, q.x, q.y, margin)) continue;
      ctx.globalAlpha = q.life / q.max; ctx.fillStyle = q.color;
      if (q.streak) {
        ctx.lineWidth = q.size * (0.35 + 0.65 * ctx.globalAlpha);
        ctx.strokeStyle = q.color;
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.036, q.y - q.vy * 0.036); ctx.stroke();
      } else ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function drawEnemyBullets(ctx, g, cam) {
    for (const b of g.ebullets) {
      if (!visible(cam, b.x, b.y, Math.ceil(b.r * 2.6) + 0.5)) continue;
      const sp = G.bulletSprite(b.color, b.r);
      ctx.drawImage(sp, Math.round(b.x - sp.R), Math.round(b.y - sp.R));
    }
  }

  function drawFx(ctx, g, cam) {
    for (const q of g.particles) {
      if (!q.tri || !visible(cam, q.x, q.y, q.size * 1.5 + 1)) continue;
      ctx.globalAlpha = Math.min(1, q.life / q.max * 1.6);
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot);
      ctx.beginPath(); ctx.moveTo(-q.size, q.size * 0.7); ctx.lineTo(q.size, q.size * 0.4); ctx.lineTo(0, -q.size); ctx.closePath();
      ctx.fillStyle = q.color; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (const e of g.effects) {
      const k = e.t / e.dur;
      if (!(k >= 0 && k < 1)) continue;
      G.fx.drawEffect(ctx, e, k);
    }
  }

  function drawTexts(ctx, g) {
    for (const t of g.texts) {
      const k = t.t / t.dur, s = t.size * (k < 0.15 ? 1 + (0.15 - k) * 4 : 1);
      ctx.globalAlpha = 1 - Math.pow(k, 3);
      G.textO(ctx, t.str, t.x, t.y, s, t.color, 'center');
    }
    ctx.globalAlpha = 1;
  }

  G.drawWorld = function (ctx) {
    const g = G.game, th = G.theme(), p = g.player;
    G.drawDepth(ctx, g, th);
    // 震屏只改变这一帧的视口。分块裁剪、光斑和弹体共用同一个像素原点，不消耗战斗随机数。
    const sh = g.shake * G.settings.shake;
    const noise = sh > 0.3 && (g.state === 'play' || g.state === 'dead') ? G.prng(Math.floor(g.time * 60)) : null;
    const cam = {
      x: Math.round(g.cam.x + (noise ? (noise() * 2 - 1) * sh : 0)),
      y: Math.round(g.cam.y + (noise ? (noise() * 2 - 1) * sh : 0))
    };
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    G.drawMap(ctx, g, cam);
    G.drawGuardianFloor(ctx, g, th);
    drawStains(ctx, g, cam);
    G.drawExits(ctx, g, th);
    G.drawDoors(ctx, g, th, cam);
    G.drawTorches(ctx, g, false, cam);
    drawItems(ctx, g, th, cam);
    drawPickups(ctx, g, cam);
    drawEnemies(ctx, g, cam);
    // 新楼层：旅人从光柱中落下
    const drop = p.dropT > 0 ? Math.pow(p.dropT / 0.85, 2) * 320 : 0;
    shadow(ctx, p.x, p.y + 11, 11 * (1 - drop / 640));
    ctx.restore();

    G.drawLighting(ctx, g, th, cam);

    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    if (g.floor === 1 && !g.floorCard) {
      const r = g.dungeon.start;
      ctx.globalAlpha = G.clamp((g.time - (g.hintT0 || 0)) / 0.8, 0, 1);
      G.text(ctx, G.controlHints()[0], r.cx, r.cy - 96, 14, 'rgba(255,236,210,0.8)', 'center', false, false, 301);
      G.text(ctx, G.controlHints()[1], r.cx, r.cy + 100, 14, 'rgba(255,236,210,0.8)', 'center', false, false, 301);
      ctx.globalAlpha = 1;
    }
    drawGlowLayer(ctx, g, th, cam);
    if (p.dropT > 0) {
      const k = p.dropT / 0.85, lg = ctx.createLinearGradient(0, p.y - 600, 0, p.y + 20);
      lg.addColorStop(0, 'rgba(255,226,184,0)'); lg.addColorStop(1, 'rgba(255,226,184,' + (0.45 * k).toFixed(3) + ')');
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = lg; ctx.fillRect(p.x - 22 * k - 6, p.y - 600, 44 * k + 12, 620);
      G.glow(ctx, '#ffe2b8', p.x, p.y, 60, 0.5 * k); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(0, -Math.pow(k, 2) * 320); G.drawPlayerSprite(ctx, p, g); ctx.restore();
    }
    if (p.beam) G.fx.beam(ctx, p.beam, g.time);
    for (const b of g.bullets) G.fx.projectile(ctx, b);
    drawFx(ctx, g, cam);
    drawTexts(ctx, g);
    G.drawEdgeHints(ctx, g, cam);
    // 预警线、受击方位、敌弹最后绘制，密集战斗时不被命中特效遮住。
    drawEnemyOverlays(ctx, g, cam);
    if (!drop && g.state !== 'dead') {
      const invulnerable = g.state === 'play' && p.invuln > 0 && p.invuln < 50 && p.dashT <= 0;
      const opacity = G.settings.reducedFx ? 0.86 : 0.8 + Math.sin(g.time * 26) * 0.16;
      ctx.globalAlpha = g.dying > 0 ? 0.4 + 0.6 * (g.dying / 1.3) : invulnerable ? opacity : 1;
      G.drawPlayerSprite(ctx, p, g);
      ctx.globalAlpha = 1;
      G.fx.player(ctx, p);
    }
    drawEnemyBullets(ctx, g, cam);
    for (const it of g.items) if (it.price && visible(cam, it.x + 5, it.y + 33, 22)) G.textO(ctx, String(it.price), it.x + 5, it.y + 33, 12, p.gold >= it.price ? '#ffd86b' : '#ff5d6c', 'center');
    ctx.restore();

    G.drawMotes(ctx, g, th);
    ctx.drawImage(vignette || (vignette = vig(240, 640, '0,0,0')), 0, 0);
    const low = p.hp / p.maxHp;
    if (low < 0.3 && g.state === 'play') {
      const beat = Math.max(0, ((p.beatT || 0) - 0.8) * 4);
      ctx.globalAlpha = (0.3 - low) / 0.3 * (G.settings.reducedFx ? 0.24 : 0.45 + beat * 0.4);
      ctx.drawImage(redVig || (redVig = vig(200, 560, '200,20,40')), 0, 0);
      ctx.globalAlpha = 1;
    }
    // 倒下时画面逐渐褪色
    const ds = g.dying > 0 ? 1 - g.dying / 1.3 : g.state === 'dead' ? 1 : 0;
    if (ds > 0) {
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,' + (ds * 0.9).toFixed(3) + ')'; ctx.fillRect(0, 0, G.W, G.H);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (p.hurtFlash > 0 && g.state === 'play' && !G.settings.reducedFx) {
      ctx.globalAlpha = p.hurtFlash * (p.lostHp ? 2.5 : 1.5);
      const overlay = p.lostHp ? redVig || (redVig = vig(200, 560, '200,20,40')) : blueVig || (blueVig = vig(220, 610, '68,164,255'));
      ctx.drawImage(overlay, 0, 0);
      ctx.globalAlpha = 1;
    }
  };
})();
