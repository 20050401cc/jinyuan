// 手柄（标准布局：Xbox / PlayStation / Steam Deck）与菜单焦点导航（手柄、方向键都能操作所有界面）
'use strict';
(function () {
  const G = window.G;

  // ---------- 菜单焦点导航 ----------
  const N = G.nav = { active: false, focus: -1, items: [], activate: false, lr: 0, back: false, screen: '', rep: 0, held: '' };

  // 注册一个可交互区域，返回 { hover, click, lr }；鼠标和焦点导航共用
  let pointerItem = -1, pointerScreen, pendingMove = null;
  G.uiItem = function (x, y, w, h, opt) {
    opt = opt || {};
    const I = G.input, i = N.items.length;
    N.items.push({ x, y, w, h, primary: !!opt.primary, lr: !!opt.lr });
    let hover, click = false, lr = 0;
    if (N.active) {
      hover = i === N.focus;
      if (hover && N.activate) { click = true; N.activate = false; }
      if (hover && opt.lr && N.lr) { lr = N.lr; N.lr = 0; }
    } else {
      hover = I.mx >= x && I.mx <= x + w && I.my >= y && I.my <= y + h;
      if (hover) {
        if (!I.clicked && !opt.quietHover && !G.touch.on && N.screen === pointerScreen && i !== pointerItem) G.sfx('hover');
        pointerItem = i; pointerScreen = N.screen;
      }
      if (hover && I.clicked) { click = true; I.clicked = false; }
    }
    N.hot = hover;
    return { hover, click, lr };
  };
  function syncScreen(screen) {
    if (screen !== N.screen) { N.screen = screen; N.focus = -1; N.items = []; }
  }
  G.navBeginFrame = function () { syncScreen(G.game.state); N.items = []; };
  G.navEndFrame = function () {
    N.activate = false; N.lr = 0; N.back = false;
    if (!pendingMove) return;
    const [screen, dx, dy] = pendingMove;
    pendingMove = null;
    // 首帧方向键可能早于新界面的绘制；等该界面登记完焦点再移动。
    if (!N.active || screen !== N.screen || screen !== G.game.state || !N.items.length) return;
    if (N.focus < 0) N.focus = primary();
    move(dx, dy);
  };

  function primary() {
    const it = N.items;
    for (let i = 0; i < it.length; i++) if (it[i].primary) return i;
    return it.length ? 0 : -1;
  }
  function move(dx, dy) {
    const it = N.items;
    if (!it.length) return;
    if (N.focus < 0 || N.focus >= it.length) { N.focus = primary(); return; }
    const c = it[N.focus];
    if (dx && c.lr) { N.lr = dx; return; }
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    let best = -1, bs = 1e9;
    it.forEach((o, i) => {
      if (i === N.focus) return;
      const ox = o.x + o.w / 2 - cx, oy = o.y + o.h / 2 - cy, along = ox * dx + oy * dy;
      if (along <= 4) return;
      const s = along + Math.abs(ox * dy - oy * dx) * 2.5;
      if (s < bs) { bs = s; best = i; }
    });
    if (best >= 0) { N.focus = best; G.sfx('hover'); }
  }

  // 每帧在游戏逻辑之前调用：把方向键 / 手柄转换成焦点移动与确认
  G.navUpdate = function (dt, dir, ok, back) {
    const g = G.game, screen = g.state;
    syncScreen(screen);
    if (screen === 'play') return;
    const I = G.input, P = I.pressed;
    if (screen === 'story') { N.activate = ok; N.back = back; return; }
    let d = dir;
    if (!d) {
      if (P.ArrowUp || P.KeyW) d = 'u'; else if (P.ArrowDown || P.KeyS) d = 'd';
      else if (P.ArrowLeft || P.KeyA) d = 'l'; else if (P.ArrowRight || P.KeyD) d = 'r';
      if (d) N.active = true;
    }
    if (P.Enter || P.Space) { N.active = true; ok = true; }
    if (N.active && (N.focus < 0 || N.focus >= N.items.length)) N.focus = primary();
    if (d) {
      const dx = d === 'l' ? -1 : d === 'r' ? 1 : 0, dy = d === 'u' ? -1 : d === 'd' ? 1 : 0;
      if (N.items.length) move(dx, dy);
      else pendingMove = [screen, dx, dy];
    }
    if (ok && N.focus >= 0) N.activate = true;
    if (back) N.back = true;
  };

  // ---------- 手柄 ----------
  const PAD = G.pad = { active: false, connected: false, name: '', mvx: 0, mvy: 0, aimAng: 0, prev: [], gp: null, repT: 0, repDir: '' };
  let waitNeutral = false, padFire = false;
  const dz = (x, y, d) => {
    const m = Math.hypot(x, y);
    if (m < d) return [0, 0];
    const k = Math.min(1, (m - d) / (1 - d)) / m;
    return [x * k, y * k];
  };

  G.rumble = function (strong, weak, ms) {
    const gp = PAD.gp;
    if (!gp || !G.settings.rumble || !PAD.active) return;
    try {
      const va = gp.vibrationActuator;
      if (va && va.playEffect) va.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
    } catch (e) { /* 不支持震动 */ }
  };

  G.updatePad = function (dt) {
    const g = G.game, I = G.input;
    PAD.mvx = PAD.mvy = 0;
    if (padFire && (g.state !== 'play' || g.cine)) { I.down = false; padFire = false; }
    let held = null, standard = null, first = null;
    const old = PAD.gp;
    try {
      for (const p of (navigator.getGamepads?.() || [])) {
        if (!p?.connected) continue;
        first = first || p;
        if (p.mapping === 'standard') standard = standard || p;
        if (old && old.index === p.index && old.id === p.id) held = p;
      }
    } catch (e) { /* 嵌套页面可能不允许 Gamepad API；保留键鼠操作 */ }
    const gp = held || standard || first;
    if (old && !held) {
      const used = PAD.active || padFire;
      if (used) {
        I.down = false; padFire = false; waitNeutral = true;
        G.pauseRun();
      }
      PAD.active = false;
      PAD.repDir = ''; PAD.repT = 0;
      PAD.prev = [];
    }
    PAD.connected = !!gp; PAD.gp = gp; PAD.name = gp?.id || '';
    if (!gp) {
      G.navUpdate(dt, null, false, false);
      return;
    }
    const now = gp.buttons.map(b => !!(b && (b.pressed || b.value > 0.5)));
    const last = PAD.prev, edge = i => now[i] && !last[i];
    PAD.prev = now;
    const ax = i => gp.axes[i] || 0;
    const [lx, ly] = dz(ax(0), ax(1), 0.2), [rx, ry] = dz(ax(2), ax(3), 0.25);
    const any = now.some(Boolean) || lx || ly || rx || ry;
    // 重连后先松开所有输入，再接受新的按键，避免瞬间继续或射击。
    if (waitNeutral) {
      if (!any) waitNeutral = false;
      G.navUpdate(dt, null, false, false);
      return;
    }
    if (any) {
      if (!PAD.active || (G.audio.ctx?.state !== 'running' && now.some((b, i) => b && !last[i]))) G.audio.unlock();
      PAD.active = true;
      if (g.state !== 'play') N.active = true;
      if (G.settings.inputMode === 'pc') G.setInputMode('pad');
    }

    if (g.state === 'play') {
      if (g.cine) {
        if (edge(1) || edge(9)) I.pressed.Escape = true;
        if (edge(0) || edge(6)) I.pressed.Space = true;
        return;
      }
      if (edge(9)) I.pressed.Escape = true;
      if (!PAD.active) return;
      PAD.mvx = lx; PAD.mvy = ly;
      const p = g.player, fire = now[7] || now[5] || Math.hypot(rx, ry) > 0.6;
      if (rx || ry) PAD.aimAng = Math.atan2(ry, rx);
      else if (fire) {
        // 只按扳机不推右摇杆：自动瞄准最近的敌人
        let best = null, bd = 520;
        for (const e of g.enemies) { if (e.spawnT > 0) continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
        if (best) PAD.aimAng = Math.atan2(best.y - p.y, best.x - p.x);
        else if (lx || ly) PAD.aimAng = Math.atan2(ly, lx);
      } else if (lx || ly) PAD.aimAng = Math.atan2(ly, lx);
      I.mx = p.x - g.cam.x + Math.cos(PAD.aimAng) * 110;
      I.my = p.y - g.cam.y + Math.sin(PAD.aimAng) * 110;
      I.down = padFire = fire;
      if (edge(0) || edge(6)) I.pressed.Space = true;
      if (edge(2) || edge(1)) I.pressed.KeyE = true;
      if (edge(3) || edge(4)) I.pressed.KeyQ = true;
      if (edge(12)) I.pressed.KeyF = true;
      if (edge(14)) I.pressed.Digit1 = true;
      if (edge(15)) I.pressed.Digit2 = true;
      return;
    }

    // 菜单：十字键 / 左摇杆（带连发）移动焦点，A 确认，B 返回，Start 继续
    let dir = '';
    if (now[12] || ly < -0.6) dir = 'u'; else if (now[13] || ly > 0.6) dir = 'd';
    else if (now[14] || lx < -0.6) dir = 'l'; else if (now[15] || lx > 0.6) dir = 'r';
    let fireDir = null;
    if (dir) {
      if (dir !== PAD.repDir) { fireDir = dir; PAD.repT = 0.38; }
      else { PAD.repT -= dt; if (PAD.repT <= 0) { fireDir = dir; PAD.repT = 0.12; } }
    }
    PAD.repDir = dir;
    if (edge(9) && g.state === 'pause') I.pressed.Escape = true;
    if (g.state === 'perk') for (let i = 0; i < 3; i++) if (edge([2, 0, 1][i]) && !N.active) I.pressed['Digit' + (i + 1)] = true;
    G.navUpdate(dt, fireDir, edge(0), edge(1));
  };

  // 当前操作方式下的按键名称
  G.keyName = function (act) {
    const pad = G.pad.active || G.settings.inputMode === 'pad';
    const T = { use: ['E', 'X'], dash: ['空格', 'A'], swap: ['Q', 'Y'], pause: ['Esc', 'Start'], ok: ['回车', 'A'] };
    return T[act][pad ? 1 : 0];
  };
})();
