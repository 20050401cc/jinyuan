// 设置：音量、显示（全屏 / 清晰度 / 自适应宽高比）、操作方式、手柄震动等，以及设置界面
'use strict';
(function () {
  const G = window.G;
  const KEY = 'jinyuan.settings.v1';
  G.VERSION = '1.6.0';
  G.desktop = window.jinyuanDesktop || null; // 桌面版（Electron）注入的接口

  const DEF = {
    lang: '', story: 'first', difficulty: 'easy', inputMode: 'auto', master: 0.8, sfx: 0.8, music: 0.6,
    hero: 'keeper', weapon: 'pistol', skill: 'lights',
    fullscreen: true, hires: true, shake: 1, reducedFx: false, ambience: true, dmgNum: true, rumble: true, fps: false
  };
  const S = G.settings = Object.assign({}, DEF);

  function store() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 存储不可用时忽略 */ } }
  G.saveSettings = store;

  G.initSettings = function () {
    try {
      const c = JSON.parse(localStorage.getItem(KEY));
      if (c) for (const k in DEF) if (typeof c[k] === typeof DEF[k]) S[k] = c[k];
    } catch (e) { /* 损坏时用默认值 */ }
    for (const k of ['master', 'sfx', 'music']) S[k] = G.clamp(S[k], 0, 1);
    if (!Object.hasOwn(G.HEROES, S.hero)) S.hero = DEF.hero;
    if (!G.WEAPON_IDS.includes(S.weapon)) S.weapon = DEF.weapon;
    if (!Object.hasOwn(G.SKILLS, S.skill)) S.skill = DEF.skill;
    if (!S.lang) S.lang = G.detectLang();
    G.setLang(S.lang);
    const touchDev = G.touch.on || (navigator.maxTouchPoints > 0 && window.innerHeight > window.innerWidth);
    if (S.inputMode === 'auto') S.inputMode = touchDev ? 'touch' : 'pc';
    if (G.desktop && G.desktop.isFullscreen) S.fullscreen = !!G.desktop.isFullscreen();
    G.applySettings();
  };

  // 操作方式：pc（键鼠）| touch（触屏）| pad（手柄）
  G.setInputMode = function (m) {
    if (S.inputMode === m) return;
    S.inputMode = m;
    G.touch.on = m === 'touch';
    if (m !== 'touch' && G.motion) { G.motion.on = false; G.motion.status = 'off'; }
    store();
  };

  G.applySettings = function () {
    G.touch.on = S.inputMode === 'touch';
    G.debug.fps = S.fps;
    G.applyAudio();
  };

  // ---------- 显示 ----------
  let canvasRef = null;
  G.fit = function (canvas) {
    if (canvas) canvasRef = canvas;
    const cv = canvasRef, iw = window.innerWidth, ih = window.innerHeight;
    // 逻辑高度固定 600，宽度随屏幕在 16:10 ~ 16:9 之间自适应，更宽的屏幕两侧留黑边
    const W = Math.round(G.H * G.clamp(iw / ih, 1.6, 16 / 9));
    if (W !== G.W) { G.W = W; G.resetHooks.forEach(f => f()); }
    const s = Math.min(iw / G.W, ih / G.H), dpr = window.devicePixelRatio || 1;
    cv.style.width = Math.floor(G.W * s) + 'px';
    cv.style.height = Math.floor(G.H * s) + 'px';
    const k = S.hires ? G.clamp(s * dpr, 1, 3) : G.clamp(s, 0.75, 1.25);
    const bw = Math.round(G.W * k), bh = Math.round(G.H * k);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    G.pxk = bw / G.W;
  };

  G.isFullscreen = () => (G.desktop ? S.fullscreen : !!document.fullscreenElement);
  G.setFullscreen = function (on) {
    if (G.desktop) { S.fullscreen = on; G.desktop.setFullscreen(on); store(); return; }
    try {
      if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch (e) { /* 浏览器不支持 */ }
  };

  // ---------- 设置界面 ----------
  const pct = v => Math.round(v * 100) + '%';
  const VOL = v => G.clamp(Math.round((v + 0.0001) * 10) / 10, 0, 1);
  const MODES = ['pc', 'touch', 'pad'], MODE_NAME = { pc: '键盘 + 鼠标', touch: '触屏', pad: '手柄' };
  const SHAKES = [0, 0.5, 1], SHAKE_NAME = ['关', '弱', '标准'];
  const STORY = ['first', 'always', 'off'], STORY_NAME = { first: '仅首次', always: '每次', off: '关闭' };
  const ROWS = [
    { label: '语言 / Language', get: () => G.langName(), step: d => G.cycleLang(d) },
    { label: '剧情过场', get: () => STORY_NAME[S.story] || '仅首次', step: d => { S.story = STORY[(Math.max(0, STORY.indexOf(S.story)) + d + 3) % 3]; } },
    { label: '操作方式', get: () => MODE_NAME[S.inputMode], step: d => G.setInputMode(MODES[(MODES.indexOf(S.inputMode) + d + 3) % 3]) },
    { label: '主音量', channel: 'master' },
    { label: '音效音量', channel: 'sfx' },
    { label: '音乐音量', channel: 'music' },
    { label: '显示模式', get: () => (G.isFullscreen() ? '全屏' : '窗口'), step: () => G.setFullscreen(!G.isFullscreen()) },
    { label: '画面清晰度', get: () => (S.hires ? '高清' : '标准（更流畅）'), step: () => { S.hires = !S.hires; G.fit(); } },
    { label: '屏幕震动', get: () => SHAKE_NAME[SHAKES.indexOf(S.shake)] || '标准', step: d => { S.shake = SHAKES[(Math.max(0, SHAKES.indexOf(S.shake)) + d + 3) % 3]; } },
    { label: '战斗特效', get: () => S.reducedFx ? '弱' : '标准', step: () => { S.reducedFx = !S.reducedFx; } },
    { label: '伤害数字', get: () => (S.dmgNum ? '显示' : '隐藏'), step: () => { S.dmgNum = !S.dmgNum; } },
    { label: '手柄震动', get: () => (S.rumble ? '开' : '关'), step: () => { S.rumble = !S.rumble; if (S.rumble) G.rumble(0.6, 0.6, 180); } },
    { label: '显示帧率', get: () => (S.fps ? '开' : '关'), step: () => { S.fps = !S.fps; G.debug.fps = S.fps; } }
  ];

  const panelW = 600, rowTop = 88, rowStep = 31;
  const volume = channel => channel === 'music' && !G.audio.musicOn ? 0 : S[channel];
  let changed = null, changedAt = 0, arrow = 0;
  function adjust(row, direction) {
    const channel = row.channel;
    if (channel) {
      S[channel] = VOL(volume(channel) + direction * 0.1);
      if (channel === 'music') { G.audio.musicOn = true; G.save.syncCfg(); }
      G.applyAudio();
      if (channel !== 'music') G.sfx(channel === 'sfx' ? 'coin' : 'ui');
    } else {
      row.step(direction);
      G.sfx('ui');
    }
    changed = row; changedAt = G.game.time; arrow = direction;
    store();
  }
  // 在指针按下时逐次处理。两次点按即便落在同一帧也不会合成一次。
  G.settingsClick = function (x, y) {
    if (G.game.state !== 'settings') return false;
    const left = (G.W - panelW) / 2, i = Math.floor((y - rowTop) / rowStep);
    if (!ROWS[i] || x < left + 24 || x > left + panelW - 24) return false;
    adjust(ROWS[i], x < left + panelW - 150 ? -1 : 1);
    return true;
  };
  G.drawSettings = function (ctx) {
    const g = G.game, U = G.ui, w = panelW, x0 = (G.W - w) / 2;
    if (g.back === 'menu') G.drawMenuBackdrop(ctx);
    ctx.fillStyle = 'rgba(7,4,9,0.78)'; ctx.fillRect(0, 0, G.W, G.H);
    U.panel(ctx, x0, 18, w, 570, '#ff9d4a', 0.92);
    U.glowText(ctx, '设置', G.W / 2, 54, 32, '#ffe9c8', '#ff9d4a', true);
    U.divider(ctx, G.W / 2, 80, 120, '#ff9d4a');
    ROWS.forEach((r, i) => {
      // 指针按下已由 settingsClick 即时处理，避免这一帧再叠一个悬停音。
      const quietHover = changed === r && g.time - changedAt < 0.18;
      const y = rowTop + i * rowStep, it = G.uiItem(x0 + 24, y, w - 48, rowStep - 1, { lr: true, primary: i === 0, quietHover });
      const d = it.lr || (it.click ? 1 : 0);
      if (d) adjust(r, d);
      if (i === 3 || i === 6) { ctx.fillStyle = 'rgba(255,196,122,0.18)'; ctx.fillRect(x0 + 28, y - 1, w - 56, 1); }
      if (it.hover) { ctx.fillStyle = 'rgba(255,176,90,0.12)'; U.rr(ctx, x0 + 24, y, w - 48, 30, 6); ctx.fill(); ctx.strokeStyle = 'rgba(255,176,90,0.6)'; ctx.lineWidth = 1; ctx.stroke(); }
      G.text(ctx, r.label, x0 + 44, y + 16, 15, it.hover ? '#fff' : '#d8ccd4', 'left', true, false, 240);
      const vx = x0 + w - 150, v = r.channel ? volume(r.channel) : 0;
      const active = quietHover || d;
      const tint = it.hover ? '#ffb05a' : '#6a6070';
      G.text(ctx, '◀', vx - 92, y + 16, 13, active && arrow < 0 ? '#fff5bb' : tint, 'center');
      G.text(ctx, r.channel ? pct(v) : r.get(), vx, y + 16, 15, active ? '#fff' : '#ffe9c8', 'center', true, false, 160);
      G.text(ctx, '▶', vx + 92, y + 16, 13, active && arrow > 0 ? '#fff5bb' : tint, 'center');
      if (r.channel) {
        const n = Math.round(v * 10), silent = G.audio.muted || !S.master;
        for (let j = 0; j < 10; j++) {
          ctx.fillStyle = j >= n ? '#493b3c' : silent ? '#a98783' : active ? '#fff5bb' : '#ffb05a';
          ctx.fillRect(vx - 60 + 12 * j, y + 25, 10, 3);
        }
      }
    });
    const soundscape = G.tr('环境声') + ' · ' + G.tr(S.ambience ? '开' : '关');
    if (G.button(ctx, x0 + 26, 37, 124, 32, soundscape)) {
      S.ambience = !S.ambience; G.applyAudio(); store();
    }
    U.muteButton(ctx, x0 + w - 80, 37);
    const by = 508;
    if (G.button(ctx, G.W / 2 - 230, by, 200, 44, '恢复默认')) {
      const keep = { lang: S.lang, inputMode: S.inputMode, fullscreen: S.fullscreen };
      Object.assign(S, DEF, keep); G.audio.musicOn = true; G.save.syncCfg(); G.applySettings(); G.fit(); store();
    }
    if (G.button(ctx, G.W / 2 + 30, by, 200, 44, '返回', true)) G.closeSub();
    G.text(ctx, G.pad.active ? '方向键 / 左摇杆 选择 · 左右 调整 · B 返回' : '点击左右两侧调整 · Esc 返回', G.W / 2, 566, 12, '#8a8088', 'center');
  };

  G.openSub = function (state) { const g = G.game; g.back = g.state; g.state = state; g.stateT = 0; };
  G.closeSub = function () {
    if (G.nav.back || G.input.pressed.Escape) G.sfx('ui');
    const g = G.game; g.state = g.back || 'menu'; g.stateT = 0; store();
  };
})();
