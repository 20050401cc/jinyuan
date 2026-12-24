// 子弹、爆炸、粒子、飘字、掉落物
'use strict';
(function () {
  const G = window.G;
  const MAX_EB = 900, MAX_PART = 420, MAX_TEXT = 40;

  G.spawnBullet = function (o) {
    const g = G.game;
    const b = {
      x: o.x, y: o.y, vx: o.vx, vy: o.vy, r: o.r || 4, dmg: o.dmg || 1, crit: !!o.crit,
      life: o.life || 1.5, color: o.color || '#fff', bounce: o.bounce || 0, pierce: o.pierce || 0,
      homing: o.homing || 0, explode: o.explode || 0, hits: null, fx: o.fx || null,
      skin: o.skin || o.fx?.id, trail: o.friendly && (o.homing || o.bounce || o.recall) ? [] : null,
      recall: o.recall, returning: false
    };
    if (o.friendly) g.bullets.push(b);
    else if (g.ebullets.length < MAX_EB) g.ebullets.push(b);
    return b;
  };

  // 敌方射击的简写
  G.eshoot = function (x, y, ang, speed, dmg, o) {
    o = o || {};
    speed *= G.diff().bspd;
    return G.spawnBullet({
      x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, dmg: dmg * G.game.dmgMul,
      r: o.r || 5, color: o.color || '#ff5d5d', life: o.life || 6, homing: o.homing || 0, friendly: false
    });
  };
  G.ering = function (x, y, n, speed, dmg, offset, o) {
    for (let i = 0; i < n; i++) G.eshoot(x, y, offset + i * Math.PI * 2 / n, speed, dmg, o);
  };

  function steer(b, tx, ty, rate, dt) {
    const sp = Math.hypot(b.vx, b.vy), cur = Math.atan2(b.vy, b.vx);
    const d = G.angDiff(Math.atan2(ty - b.y, tx - b.x), cur);
    const a = cur + G.clamp(d, -rate * dt, rate * dt);
    b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
  }

  // 列举弹道穿过的每个格边，防止飞得快时跨过墙；同时得到反弹方向。
  function traceWall(x, y, dx, dy) {
    const size = G.TILE, sx = Math.sign(dx), sy = Math.sign(dy);
    let tx = Math.floor(x / size), ty = Math.floor(y / size);
    if (G.tileSolid(tx, ty)) return { t: 0, x: true, y: true };
    let nextX = sx ? ((tx + (sx > 0 ? 1 : 0)) * size - x) / dx : Infinity;
    let nextY = sy ? ((ty + (sy > 0 ? 1 : 0)) * size - y) / dy : Infinity;
    const stepX = Math.abs(size / dx), stepY = Math.abs(size / dy);
    while (Math.min(nextX, nextY) <= 1) {
      if (Math.abs(nextX - nextY) <= 1e-10) {
        const bx = G.tileSolid(tx + sx, ty), by = G.tileSolid(tx, ty + sy);
        if (bx || by) return { t: Math.min(nextX, nextY), x: bx, y: by };
        tx += sx; ty += sy;
        if (G.tileSolid(tx, ty)) return { t: Math.min(nextX, nextY), x: true, y: true };
        nextX += stepX; nextY += stepY;
      } else if (nextX < nextY) {
        tx += sx;
        if (G.tileSolid(tx, ty)) return { t: nextX, x: true, y: false };
        nextX += stepX;
      } else {
        ty += sy;
        if (G.tileSolid(tx, ty)) return { t: nextY, x: false, y: true };
        nextY += stepY;
      }
    }
    return null;
  }

  // 返回线段第一次进入命中圆的时刻，未命中则为 Infinity。
  function contact(x, y, dx, dy, l2, e, r, end) {
    const ox = e.x - x, oy = e.y - y, c = ox * ox + oy * oy - r * r;
    if (c < 0) return 0;
    const dot = ox * dx + oy * dy, disc = dot * dot - l2 * c;
    if (dot <= 0 || disc <= 0) return Infinity;
    const t = (dot - Math.sqrt(disc)) / l2;
    return t < end ? Math.max(0, t) : Infinity;
  }

  function stepList(list, dt, friendly) {
    const g = G.game, p = g.player, en = g.enemies;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      const travel = Math.max(0, Math.min(dt, b.life));
      b.life -= dt;
      let dead = travel <= 0;
      if (b.recall != null) {
        b.recall -= dt;
        if (!b.returning && b.recall <= 0) {
          b.returning = true; b.hits = null;
          G.fx.sparks(b.x, b.y, b.color, 5, 140);
        }
        if (b.returning) {
          const dx = p.x - b.x, dy = p.y - b.y, distance = Math.hypot(dx, dy);
          const speed = Math.hypot(b.vx, b.vy);
          if (distance <= p.r + speed * travel) dead = true;
          else { b.vx = dx * speed / distance; b.vy = dy * speed / distance; }
        }
      }
      if (!dead) {
        if (b.homing) {
          if (friendly) {
            let best = null, bd = 320 * 320;
            for (const e of en) {
              if (e.spawnT > 0 || e.dead || b.hits?.has(e.id)) continue;
              const d2 = (e.x - b.x) * (e.x - b.x) + (e.y - b.y) * (e.y - b.y);
              if (d2 < bd) { bd = d2; best = e; }
            }
            if (best) steer(b, best.x, best.y, b.homing, travel);
          } else steer(b, p.x, p.y, b.homing, travel);
        }
        const x = b.x, y = b.y, dx = b.vx * travel, dy = b.vy * travel, l2 = dx * dx + dy * dy;
        if (b.trail) {
          // 切到弱特效时丢弃旧轨迹，切回后从当前位置重新采样。
          if (G.settings.reducedFx) b.trail.length = 0;
          else if (!b.trail.length || (b.trailT -= dt) <= 0) {
            b.trailT = 0.021; b.trail.unshift(b.x, b.y);
            if (b.trail.length > 14) b.trail.length = 14;
          }
        }
        const wall = traceWall(x, y, dx, dy), end = wall?.t ?? 1;
        let reached = end;
        if (end > 0 && friendly) {
          const canPierce = !b.explode && b.pierce > 0;
          const endX = x + dx * end, endY = y + dy * end;
          const minX = dx < 0 ? endX : x, maxX = dx < 0 ? x : endX;
          const minY = dy < 0 ? endY : y, maxY = dy < 0 ? y : endY;
          let earliest = Infinity, target = null, crossed;
          for (const e of en) {
            const r = e.r + b.r;
            if (e.x < minX - r || e.x > maxX + r || e.y < minY - r || e.y > maxY + r ||
                e.spawnT > 0 || e.dead || b.hits?.has(e.id)) continue;
            const t = contact(x, y, dx, dy, l2, e, r, end);
            if (t === Infinity) continue;
            if (canPierce) (crossed ||= []).push({ e, t });
            else if (t < earliest) { earliest = t; target = e; }
          }
          if (target) {
            if (!b.explode) G.hurtEnemy(target, b.dmg, b.crit, b.vx * 0.25, b.vy * 0.25, b.fx);
            reached = earliest; dead = true;
          } else if (crossed) {
            crossed.sort((a, b) => a.t - b.t);
            for (const { e, t } of crossed) {
              if (e.dead) continue; // 前一击可能已通过爆炸或电弧击杀此目标。
              G.hurtEnemy(e, b.dmg, b.crit, b.vx * 0.25, b.vy * 0.25, b.fx);
              if (b.pierce <= 0) { reached = t; dead = true; break; }
              (b.hits ||= new Set()).add(e.id);
              b.pierce--;
            }
          }
        } else if (end > 0 && !friendly && p.dashT <= 0) {
          const t = contact(x, y, dx, dy, l2, p, p.r + b.r - 3, end);
          if (t !== Infinity) {
            if (p.invuln <= 0) G.hurtPlayer(b.dmg, Math.atan2(-b.vy, -b.vx));
            reached = t; dead = true;
          }
        }
        const stoppedByWall = wall && !dead;
        if (stoppedByWall) reached = Math.max(0, reached - 0.000001); // 停在墙外，避免反弹后卡在墙内。
        b.x = x + dx * reached; b.y = y + dy * reached;
        if (stoppedByWall) {
          if (b.recall != null && !b.returning) {
            b.recall = 0;
          } else if (b.bounce > 0) {
            b.bounce--; b.hits = null;
            if (wall.x) b.vx = -b.vx;
            if (wall.y) b.vy = -b.vy;
            G.burst(b.x, b.y, b.color, 3, 80, 0.25, 2);
            if (friendly) {
              G.sfx('ricochet', b);
              G.fx.sparks(b.x, b.y, b.color, 6, 205, Math.atan2(b.vy, b.vx), 2.1);
            }
          } else {
            if (friendly && !b.explode) {
              G.sfx('wall', b);
              G.fx.sparks(b.x, b.y, b.color, 4, 165, Math.atan2(-b.vy, -b.vx), 2.9);
            }
            dead = true;
          }
        }
        if (b.life <= 0) dead = true;
      }
      if (dead) {
        if (b.explode) G.explode(b.x, b.y, b.explode, b.dmg, friendly, b.crit, b.fx);
        else G.burst(b.x, b.y, b.color, 3, 70, 0.2, 2);
        list[i] = list[list.length - 1];
        list.pop();
      }
    }
  }
  G.updateBullets = function (dt) {
    stepList(G.game.bullets, dt, true);
    stepList(G.game.ebullets, dt, false);
  };

  G.explode = function (x, y, rad, dmg, friendly, crit, fx) {
    const g = G.game, p = g.player;
    g.effects.push({ type: 'boom', x, y, rad, t: 0, dur: 0.32, color: friendly ? '#ffc56b' : '#ff6a4a' });
    G.burst(x, y, friendly ? '#ffd58a' : '#ff8a5a', 14, 220, 0.45, 3);
    G.fx.sparks(x, y, friendly ? '#ffd58a' : '#ff8a5a', 19, 540);
    g.effects.push({ type: 'ring', x, y, rad: rad * 1.5, t: 0, dur: 0.4, color: '#ffffff' });
    G.stain(x, y, rad * 0.5, '#050304', 0.4);
    g.shake = Math.max(g.shake, 7);
    G.sfx('boom', { x, y });
    G.rumble(0.45, 0.3, 140);
    if (friendly) {
      for (const e of g.enemies.slice()) {
        if (e.spawnT > 0 || e.dead) continue;
        const d = Math.hypot(e.x - x, e.y - y);
        if (d < rad + e.r) G.hurtEnemy(e, dmg, crit, (e.x - x) / (d || 1) * 160, (e.y - y) / (d || 1) * 160, fx);
      }
    } else if (Math.hypot(p.x - x, p.y - y) < rad + p.r) G.hurtPlayer(dmg, Math.atan2(y - p.y, x - p.x));
  };

  // ---------- 粒子与飘字 ----------
  G.particleLimit = () => G.settings.reducedFx ? 120 : MAX_PART;
  G.burst = function (x, y, color, n, speed, life, size) {
    const ps = G.game.particles;
    if (G.settings.reducedFx) n = Math.ceil(n * 0.32);
    for (let i = 0; i < n && ps.length < G.particleLimit(); i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size: size * (0.6 + Math.random() * 0.8) });
    }
  };
  // 带描边的三角碎片（敌人死亡时飞散）
  G.shards = function (x, y, color, n, speed) {
    const ps = G.game.particles;
    if (G.settings.reducedFx) n = Math.ceil(n * 0.32);
    for (let i = 0; i < n && ps.length < G.particleLimit(); i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random() * 0.65), life = 0.45 + Math.random() * 0.35;
      ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size: 2.5 + Math.random() * 3.5, tri: true, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 18 });
    }
  };
  // 留在地面上的污渍 / 焦痕
  G.stain = function (x, y, r, color, a) {
    const st = G.game.stains;
    if (st.length >= 70) st.shift();
    st.push({ x, y, r, color, a, rot: Math.random() * 3.14 });
  };
  G.floatText = function (x, y, str, color, size) {
    const ts = G.game.texts;
    if (ts.length >= MAX_TEXT) ts.shift();
    ts.push({ x: x + G.rand(-6, 6), y, str, color: color || '#fff', size: size || 13, t: 0, dur: 0.7 });
    return ts[ts.length - 1];
  };
  G.updateFx = function (dt) {
    const g = G.game, ps = g.particles;
    const limit = G.particleLimit();
    if (ps.length > limit) ps.length = limit;
    const drag = Math.exp(-5 * dt), travel = (1 - drag) / 5;
    for (let i = ps.length - 1; i >= 0; i--) {
      const q = ps[i];
      q.life -= dt;
      if (q.life <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      q.x += q.vx * travel; q.y += q.vy * travel; q.vx *= drag; q.vy *= drag;
      if (q.streak) q.vy += 110 * dt;
      if (q.tri) q.rot += q.vr * dt;
    }
    for (let i = g.texts.length - 1; i >= 0; i--) {
      const t = g.texts[i];
      t.t += dt; t.y -= 34 * dt;
      if (t.t >= t.dur) g.texts.splice(i, 1);
    }
    for (let i = g.effects.length - 1; i >= 0; i--) {
      const e = g.effects[i];
      e.t += dt;
      if (e.t >= e.dur) g.effects.splice(i, 1);
    }
  };

  // ---------- 自动拾取的掉落物 ----------
  G.dropPickup = function (kind, x, y, val) {
    const a = Math.random() * Math.PI * 2, s = G.rand(60, 160);
    G.game.pickups.push({ kind, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, val, t: 0, r: 5 });
  };
  G.updatePickups = function (dt) {
    const g = G.game, p = g.player, list = g.pickups;
    const range = g.active ? 80 : 420;
    for (let i = list.length - 1; i >= 0; i--) {
      const k = list[i];
      k.t += dt;
      const dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy) || 1;
      if (k.kind === 'health' && p.hp >= p.maxHp) { /* 满血时不吸附 */ }
      else if (k.t > 0.35 && d < range) {
        const pull = 900 * dt;
        k.vx += dx / d * pull; k.vy += dy / d * pull;
      }
      k.vx *= 0.9; k.vy *= 0.9;
      G.moveEntity(k, k.vx * dt, k.vy * dt);
      if (d < 18 && k.t > 0.2) {
        if (k.kind === 'coin') {
          const v = Math.max(1, Math.round(k.val * p.stats.goldMul));
          p.gold += v; g.goldTotal += v; G.sfx('coin');
        } else if (k.kind === 'energy') {
          p.energy = Math.min(p.maxEnergy, p.energy + k.val); G.sfx('orb');
        } else if (k.kind === 'health') {
          if (p.hp >= p.maxHp) continue;
          p.hp = Math.min(p.maxHp, p.hp + k.val); G.sfx('heal');
          G.floatText(p.x, p.y - 20, '+' + k.val, '#7dff9a');
        }
        G.fx.pickup(p, k.kind);
        list[i] = list[list.length - 1];
        list.pop();
      }
    }
  };
})();
