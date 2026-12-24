// 标题场景：缓存远景与岩台，实时绘制灯火、披风、余烬和视差。
'use strict';
(function () {
  const G = window.G, TAU = Math.PI * 2;
  let sky, ledge, parallax = 0;
  function shape(c, color, ...p) {
    c.fillStyle = color; c.beginPath(); c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath(); c.fill();
  }
  function gradient(g, ...stops) {
    for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
    return g;
  }
  function disk(c, x, y, r, color) {
    c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  function stone(c, x, y, w, h, color, light) {
    c.fillStyle = color; c.fillRect(x, y, w, h);
    c.fillStyle = light; c.fillRect(x, y, w, 1); c.fillRect(x, y, 1, h);
  }
  function spire(c, x, y, w, base, col, light, rng) {
    const h = base - y, lip = w * 0.16;
    c.save(); c.translate(x, y);
    c.fillStyle = col; c.fillRect(-w / 2, 0, w, h);
    shape(c, col, -w * 0.62, 1, -w * 0.36, -w * 0.45, 0, -w * 1.92, w * 0.28, -w * 0.56, w * 0.6, 1);
    shape(c, light, -w * 0.61, 0, 0, -w * 1.92, -w * 0.16, -w * 0.28);
    for (const s of [-1, 1]) {
      c.fillStyle = col; c.fillRect(s * w * 0.42 - 1, -w * 0.75, 2, w);
      c.fillRect(s * w * 0.47 - lip / 2, 0, lip, h);
      c.fillStyle = light; c.fillRect(s * w * 0.47, 0, 0.75, h);
    }
    for (let p = 4; p < h - 6; p += 22) {
      c.fillStyle = col; c.fillRect(-w * 0.62, p - 4, w * 1.24, 4);
      c.fillStyle = light; c.fillRect(-w * 0.62, p - 4, w * 1.24, 0.7);
      for (let i = -1; i <= 1; i++) if (rng() < 0.43) {
        const l = i * w * 0.23;
        c.fillStyle = rng() < 0.3 ? '#ffda78' : '#ec702f'; c.fillRect(l, p, Math.max(1, w / 18), rng() * 7 + 1);
      }
    }
    c.restore();
  }
  function chain(c, x, y, n, angle, scale) {
    c.save(); c.translate(x, y); c.rotate(angle); c.scale(scale, scale);
    for (let i = 0; i < n; i++) {
      c.strokeStyle = '#130f14'; c.lineWidth = 2.9;
      c.beginPath(); c.ellipse(0, i * 10, i % 2 ? 1 : 3, 7, 0, 0, TAU); c.stroke();
      c.strokeStyle = '#854431'; c.lineWidth = 0.7;
      c.beginPath(); c.ellipse(0, i * 10, i % 2 ? 2 : 4, 7, 0, 0.45, 2.86); c.stroke();
    }
    c.restore();
  }
  function panorama(c, rng) {
    const x = 657, y = 191, r = 95;
    c.fillStyle = gradient(c.createLinearGradient(0, 0, 0, 600), 0, '#090d16', 0.28, '#39202a', 0.54, '#d15326', 0.86, '#ff963e', 1, '#391725');
    c.fillRect(0, 0, 1000, 600);
    const corona = gradient(c.createRadialGradient(x, y, r - 5, x, y, 360), 0, '#fff6b5', 0.037, '#ffb156', 0.11, '#f3581c', 0.36, '#9f2e1590', 1, '#2e0e0800');
    disk(c, x, y, 360, corona);
    for (let i = 0; i < 740; i++) {
      const a = rng() * TAU, d = r + 6 + rng() ** 4 * 135;
      c.strokeStyle = 'rgba(255,222,138,' + (0.02 + rng() * 0.09) + ')'; c.lineWidth = rng() * 2.6;
      c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); c.stroke();
    }
    disk(c, x, y, r + 2, '#ffefac');
    disk(c, x + 1, y - 1, r, gradient(c.createRadialGradient(x + 2, y - 12, 0, x, y, r + 1), 0, '#080912', 0.83, '#160f1a', 0.965, '#45171c', 1, '#d84218'));
    c.save(); c.translate(x, y);
    for (const radius of [114, 118, 151, 176]) {
      c.strokeStyle = 'rgba(255,213,134,0.47)'; c.lineWidth = radius === 118 ? 1.6 : 0.65;
      c.beginPath(); c.arc(0, 0, radius, 0, TAU); c.stroke();
    }
    for (let i = 0; i < 96; i++) {
      c.rotate(TAU / 96);
      c.fillStyle = i % 8 ? '#ffe19e80' : '#ffefb8'; c.fillRect(118, -0.5, i % 8 ? 4 : 20, 1);
      if (!(i % 8)) shape(c, '#ffc162', 143, 0, 151, -3.4, 159, 0, 151, 3.4);
    }
    c.restore();
    // 横向云带与远处起伏的火山岩
    for (let i = 0; i < 190; i++) {
      const px = 265 + rng() * 770, py = rng() * 315, len = 24 + rng() * 195;
      if (Math.abs(px - x) < 90 && Math.abs(py - y) < 65) continue;
      const color = rng() < 0.3 ? 'rgba(255,184,102,0.14)' : 'rgba(25,11,24,0.15)';
      shape(c, color, px - len, py + 4, px - len * 0.24, py, px, py - rng() * 7, px + len * 0.81, py - 4, px + len, py - 5, px + len * 0.34, py + 1);
    }
    for (let j = 0; j < 3; j++) {
      const ridge = [190, 590];
      let ry = 200;
      for (let px = 195; px < 1025; px += 5) {
        ry += (rng() - 0.5) * 30;
        const real = 292 - Math.abs(px - 666) * 0.43 + 42 * j;
        ry += (real - ry) * 0.21;
        ridge.push(px, ry);
      }
      shape(c, ['#74312782', '#4a2027b5', '#301522d8'][j], ...ridge, 1024, 600);
    }
    // 没入火海的高架桥、城寨与尖顶
    for (let j = 0; j < 2; j++) {
      const base = 335 + 86 * j, col = j ? '#211420' : '#482027';
      for (let i = 0; i < 36; i++) {
        const px = 320 + rng() * 692, w = 4 + rng() * 15;
        spire(c, px, base - rng() * 90, w, base + 8, col, '#ca674034', rng);
      }
      for (let px = 296; px < 990; px += 64) {
        c.fillStyle = col; c.fillRect(px, base - 4, 65, 10);
        c.fillRect(px, base, 10, 600 - base);
        c.beginPath(); c.moveTo(px + 9, base + 48); c.quadraticCurveTo(px + 35, base - 28, px + 65, base + 48);
        c.lineTo(px + 65, base); c.lineTo(px + 9, base); c.fill();
      }
      if (!j) {
        const warm = '#ff884333';
        for (const [dx, top, w] of [[-59,270,14], [48,271,18], [-34,243,18], [29,247,20], [0,213,32]]) spire(c, x + dx, top, w, 355, '#261520', warm, rng);
        c.fillStyle = '#ffc55a'; c.fillRect(x - 0.75, 127, 1.5, 94);
        shape(c, '#fff8b7', x, 127, x + 3.4, 151, x, 181, x - 3.4, 151);
        G.glow(c, '#ff7226', x, 151, 33, 0.75); c.globalAlpha = 1;
      }
      c.fillStyle = gradient(c.createLinearGradient(0, base - 45, 0, base + 121), 0, '#fc4b0a00', 0.55, '#ff751985', 1, '#ffa541ed');
      c.fillRect(300, base - 45, 720, 300);
    }
    for (const [xx, yy, w] of [[895,156,54], [836,243,39], [493,210,28], [442,127,64]]) spire(c, xx, yy, w, 560, '#17121c', '#ee8f4f47', rng);
    chain(c, 1002, -9, 25, 1.17, 1.05);
    chain(c, 425, -11, 29, -0.49, 0.72);
    // 近处石壁与断崖
    for (const side of [0, 1]) {
      for (let i = 0; i < 42; i++) {
        const dx = rng() * 214, px = side ? 1000 - dx : 338 + dx;
        const height = 73 + rng() * 114 - dx * 0.47;
        shape(c, rng() > 0.5 ? '#120e16' : '#0e0c13', px - 46, -5, px + 34, -5, px + 15, height * 0.44, px, height, px - 10, height * 0.57);
      }
    }
    c.fillStyle = gradient(c.createLinearGradient(0, 0, 0, 82), 0, '#07080ff9', 1, '#07080f00');
    c.fillRect(0, 0, 1000, 82);
    c.fillStyle = gradient(c.createLinearGradient(0, 435, 0, 600), 0, '#170e1900', 0.55, '#1a0d1ab8', 1, '#090811');
    c.fillRect(0, 435, 1000, 165);
    for (let i = 0; i < 18000; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,213,153,0.054)' : 'rgba(9,3,7,0.088)';
      c.fillRect(320 + rng() * 660, rng() * 600, rng() * 1.8, rng() * 1.6);
    }
  }

  function crag(c, rng) {
    shape(c, '#0b0b12', 605, 482, 733, 454, 826, 462, 912, 422, 1000, 393, 1000, 610, 730, 610, 700, 526);
    for (let i = 0; i < 65; i++) {
      const x = 631 + rng() * 365, y = 492 - (x - 620) * 0.17 + rng() * 55;
      const w = 10 + rng() * 52;
      shape(c, '#110f17', x - w, y, x + 8, y - 9, x + w, y + 2, x + w * 0.8, y + 39, x - w * 0.7, y + 74);
      shape(c, '#231821', x - w, y, x + 8, y - 9, x + w, y + 2, x - w * 0.77, y + 7);
      shape(c, '#743222', x - w, y, x + 8, y - 9, x + 5, y - 8, x - w + 4, y + 2);
    }
    shape(c, '#0b0c14', 604, 477, 694, 458, 762, 444, 879, 448, 938, 426, 987, 428, 980, 599, 805, 571, 754, 509, 635, 498);
    shape(c, '#442222', 604, 477, 694, 458, 762, 444, 880, 448, 938, 426, 928, 440, 800, 475, 667, 482);
    for (let i = 0; i < 39; i++) {
      const x = 629 + rng() * 330, y = 479 - (x - 620) * 0.14 + rng() * 22;
      shape(c, i % 2 ? '#231522' : '#311d22', x - 20, y, x + 4, y - 5, x + 18, y, x + 5, y + 3);
    }
    for (let i = 0; i < 19; i++) {
      const x = 680 + i * 16, y = 460 - (x - 680) * 0.067;
      if (x > 702 && x < 838) continue;
      for (let j = 0; j < 9; j++) shape(c, '#150f16', x, y, x + rng() * 24 - 10, y - rng() * 31, x + 3, y);
    }
    shape(c, '#ff9348', 605, 478, 704, 454, 765, 443, 692, 459);
    c.fillStyle = gradient(c.createLinearGradient(0, 488, 0, 604), 0, '#08090f00', 1, '#08090f');
    c.fillRect(523, 488, 480, 118);
  }
  // 提灯旅人背向镜头，面朝城堡。头巾包住斗篷，风向与余烬一致。
  function pilgrim(c, t) {
    c.save(); c.translate(783, 453);
    const f = Math.sin(t * 2.3) * 5, lift = Math.sin(t * 2.6) * 1.5;
    shape(c, '#130f17', -23, -47, 20, -44, 12, -19, 20, 1, 3, 0, -3, -25, -13, -4, -33, -3, -24, -12);
    c.translate(0, lift);
    shape(c, '#191721', -22, -99, 23, -94, 39, -40, 21, -21, -34, -29, -29, -58, -48, -48, -58, -63);
    shape(c, '#34414a', -22, -96, -46, -71, -50, -57, -40, -58, -26, -68);
    shape(c, '#e57833', -58, -63, -41, -80, -55, -62, -48, -50);
    shape(c, '#20161e', -18, -105, 24, -102, 57, -70, 117, -41 + f, 85, -40 + f, 101, -23 + f, 59, -29 + f, 66, -13, 37, -22, 20, -13, -24, -28);
    shape(c, '#384451', -9, -94, 15, -96, 77, -42 + f, 38, -54, 52, -25 + f, 23, -48, 19, -24, 0, -42, -17, -37);
    shape(c, '#162431', -9, -87, 2, -90, 28, -49, 2, -68, 11, -37, -19, -31);
    shape(c, '#c56736', 26, -103, 58, -70, 118, -41 + f, 83, -52 + f, 44, -77);
    shape(c, '#3a171b', -29, -104, -6, -112, 36, -103, 39, -91, 8, -78, -30, -91);
    for (let j = 0; j < 2; j++) {
      const dy = j * 13;
      c.beginPath(); c.moveTo(22, -106 + dy);
      c.bezierCurveTo(78, -94 + f, 96, -148 + f + dy * 2, 175 - dy, -122 - f + dy * 2);
      c.bezierCurveTo(116, -136 + dy * 2 - f, 87, -89 + dy + f, 20, -92 + dy); c.closePath();
      c.fillStyle = j ? '#a52b17' : '#eb5220'; c.fill();
    }
    shape(c, '#ee6826', -26, -100, 6, -99, 39, -104, 25, -92, 1, -88, -29, -94);
    const hood = new Path2D('M -37 -121 Q -35 -150 -6 -161 L 13 -165 Q 8 -158 22 -150 Q 43 -132 38 -108 L 22 -97 L -15 -97 Q -37 -103 -37 -121 Z');
    c.fillStyle = gradient(c.createLinearGradient(-39, -162, 30, -104), 0, '#88efcc', 0.26, '#228f89', 0.72, '#12535f', 1, '#152638');
    c.fill(hood); c.strokeStyle = '#1c171c'; c.lineWidth = 2; c.stroke(hood);
    shape(c, '#1b4450', 12, -164, 20, -147, 10, -150, 28, -133, 29, -126, 15, -136, 4, -155);
    shape(c, '#319186', 3, -155, -18, -141, -29, -126, -28, -138, -10, -154);
    c.fillStyle = '#09151c'; c.beginPath(); c.ellipse(-22, -119, 17, 19, 0.4, 0, TAU); c.fill();
    shape(c, '#123d45', -21, -101, -4, -119, -7, -145, 10, -121, 0, -100);
    shape(c, '#ffd37b', -37, -128, -29, -148, -7, -160, 11, -165, -9, -157, -27, -144);
    disk(c, -34, -119, 2.5, '#ffe7a1'); disk(c, -22, -117, 3.3, '#ffe7a1');
    c.translate(-54, -57); c.rotate(Math.sin(t * 2.1) * 0.064);
    c.lineWidth = 2; c.strokeStyle = '#211420'; c.beginPath(); c.ellipse(0, 8, 6, 10, 0, 0, TAU); c.stroke();
    stone(c, -10, 12, 20, 25, '#371c1b', '#e7a053');
    stone(c, -7, 14, 14, 20, '#ffb347', '#ffe892');
    c.fillStyle = '#fff4ad'; c.fillRect(-4, 18, 8, 13);
    c.fillStyle = '#692919'; c.fillRect(-11, 12, 22, 3); c.fillRect(-12, 34, 24, 3);
    c.globalCompositeOperation = 'lighter';
    G.glow(c, '#ff8b29', 0, 23, 71 + f, 0.59); G.glow(c, '#ffbd43', 0, 23, 27 - f, 0.85);
    c.restore();
  }
  G.drawMenuBackdrop = function (ctx) {
    if (!sky) {
      const rng = G.prng(4983);
      sky = G.mkCanvas(2000, 1200); ledge = G.mkCanvas(840, 420);
      const a = sky.getContext('2d'), b = ledge.getContext('2d');
      a.scale(2, 2); b.scale(2, 2); b.translate(-580, -390);
      panorama(a, rng); crag(b, rng);
    }
    const still = G.settings.reducedFx, t = still ? 0 : G.game.time;
    // 用帧时长做平滑，弱特效下直接停住斗篷、灯火与视差。
    parallax = still ? 0 : G.lerp(parallax, G.input.mx / G.W - 0.5, 1 - Math.pow(0.965, (G.frameDt || 1 / 60) * 60));
    ctx.save();
    ctx.translate(G.W - 960, 0);
    ctx.drawImage(sky, -12 + parallax * 9, 0, 1000, 600);
    ctx.drawImage(ledge, 580 - parallax * 16, 390, 420, 210);
    ctx.save(); ctx.translate(-parallax * 16, 0); pilgrim(ctx, t); ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    const spark = G.glowSprite('#ff8a26');
    for (let i = 0; i < (still ? 39 : 114); i++) {
      const v = 14 + i * 31 % 45, x = 379 + (i * 173.2 + Math.sin(i + t * 0.72) * 14 + t * 11) % 650;
      const y = 605 - (t * v + i * 127) % 582, size = 1 + i % 4;
      ctx.globalAlpha = (0.23 + i % 4 * 0.18) * Math.min(1, y / 240);
      ctx.drawImage(spark, x - size, y - size, size * 2, size * 2);
      ctx.fillStyle = '#ffb158'; ctx.fillRect(x, y, 1, size);
    }
    ctx.restore();
    const edge = (G.W - 960) * 0.55;
    ctx.fillStyle = gradient(ctx.createLinearGradient(0, 0, 585 + edge, 0), 0, '#090a10', 0.58, '#0d0b10fa', 0.78, '#0e0b10da', 1, '#0c080d00');
    ctx.fillRect(0, 0, G.W, G.H);
  };
})();
