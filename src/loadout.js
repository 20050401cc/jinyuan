// 整备只影响下一次开局。正在进行的远征由存档恢复。
'use strict';
(function () {
  const G = window.G, tabs = { hero: '人物库', weapon: '武器库', skill: '技能库' };
  let tab = 'hero';
  G.openLibrary = function (key) { tab = key; G.openSub('loadout'); };
  G.drawLibrary = function (ctx) {
    G.drawMenuBackdrop(ctx);
    const x = G.W / 2 - 390, s = G.settings;
    G.ui.panel(ctx, x - 28, 26, 836, 548, '#ffb05a', 0.97);
    Object.keys(tabs).forEach((k, i) => {
      if (G.button(ctx, x + i * 260, 53, 247, 45, tabs[k], tab === k)) tab = k;
    });
    const list = tab === 'hero' ? G.HEROES : tab === 'skill' ? G.SKILLS : G.WEAPONS;
    let shown = s[tab]; // 鼠标或手柄焦点所在的一项，没有时为已选项
    const keys = tab === 'weapon' ? G.WEAPON_IDS : Object.keys(list);
    keys.forEach((id, i) => {
      const bx = x + i % 3 * 260, by = 113 + Math.floor(i / 3) * (tab === 'weapon' ? 48 : 90);
      const h = tab === 'weapon' ? 41 : 78;
      if (G.button(ctx, bx, by, 247, h, (s[tab] === id ? '✓ ' : '') + G.tr(list[id].name))) {
        s[tab] = id;
        if (tab === 'hero') { s.weapon = list[id].weapon; s.skill = list[id].skill; }
        G.saveSettings();
      }
      if (G.nav.hot && !G.touch.on) shown = id;
      ctx.save(); ctx.translate(bx + 29, by + h / 2);
      if (tab === 'hero') {
        const preview = G.createPlayer();
        preview.hero = id; preview.weapons[0] = list[id].weapon; preview.aim = -1.25;
        ctx.translate(0, 10); ctx.scale(1.23, 1.23);
        G.drawPlayerSprite(ctx, preview, G.game);
      } else if (tab === 'weapon') {
        ctx.translate(-11, 5); ctx.rotate(-.42); G.drawWeapon(ctx, id, 1.06);
      } else {
        ctx.fillStyle = list[id].color; ctx.strokeStyle = '#271927'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        G.text(ctx, list[id].cd + 's', 0, 0, 13, '#211829', 'center', true);
      }
      ctx.restore();
    });
    const current = list[shown];
    const kit = { hero: s.hero, weapon: s.weapon, skill: s.skill, [tab]: shown };
    if (tab === 'hero' && shown !== s.hero) { kit.weapon = current.weapon; kit.skill = current.skill; }
    G.text(ctx, current.trait || current.desc, G.W / 2, 427, 17, '#ffe9c8', 'center', true, false, 744);
    G.text(ctx, [G.HEROES[kit.hero], G.WEAPONS[kit.weapon], G.SKILLS[kit.skill]].map(o => G.tr(o.name)).join('  ·  '),
      G.W / 2, 468, 16, shown === s[tab] ? '#83e6dc' : '#c9b6a6', 'center', true, false, 744);
    if (G.button(ctx, G.W / 2 - 110, 504, 220, 44, '返回')) G.closeSub();
  };
})();
