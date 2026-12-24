// 实时合成。音效、音乐有各自的混响回路，干声和尾音一起经过对应的音量控制。
'use strict';
(function () {
  const G = window.G;
  const A = G.audio = { ctx: null, failed: false, last: {}, _muted: false, musicOn: true };
  // 混响、音色浮动和环境声不能改变下一间地牢的随机序列。
  let timbre, air = null;
  let focused = true, pageActive = !document.hidden, timer = null, suspendPending = null;
  let hasPlayed = false, retryAt = 0;
  A.vol = () => 0.9 * G.settings.master;
  function fade(node, value, time = 0.016) {
    node.gain.setTargetAtTime(value, A.ctx.currentTime, time);
  }
  Object.defineProperty(A, 'muted', {
    get() { return A._muted; },
    set(v) { A._muted = !!v; if (A.master) G.applyAudio(); }
  });
  function gain(out, v = 1) {
    const g = A.ctx.createGain();
    g.gain.value = v; g.connect(out);
    return g;
  }
  function room(out, early, late, amount) {
    const c = A.ctx, a = c.createDelay(), b = c.createDelay(), lp = c.createBiquadFilter();
    a.delayTime.value = early; b.delayTime.value = late;
    lp.type = 'lowpass'; lp.frequency.value = 2650;
    a.connect(b); b.connect(lp); lp.connect(gain(a, 0.27));
    a.connect(gain(out, amount)); lp.connect(gain(out, amount * 0.62));
    return a;
  }
  // 短立体声脉冲只生成一次。早期反射分散在两侧，尾部逐渐吸收高频。
  function reflections(out) {
    const c = A.ctx, rate = c.sampleRate, size = Math.floor(rate * 0.38);
    const impulse = c.createBuffer(2, size, rate), reverb = c.createConvolver();
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let smooth = 0;
      for (let i = Math.round(rate * (0.014 + ch * 0.004)); i < size; i++) {
        const k = i / size;
        smooth += (timbre() * 2 - 1 - smooth) * (0.7 - 0.6 * k);
        data[i] = smooth * (1 - k) ** 4 * 0.024;
      }
    }
    reverb.normalize = false; reverb.buffer = impulse; reverb.connect(out);
    return reverb;
  }
  // 保留正常音量下的瞬态，极端叠音时平滑收住峰值。
  function output(c) {
    const node = c.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1;
      curve[i] = Math.abs(x) <= 0.72 ? x : Math.sign(x) * (0.72 + 0.22 * Math.tanh((Math.abs(x) - 0.72) / 0.22));
    }
    node.curve = curve; node.connect(c.destination);
    return node;
  }
  G.applyAudio = function () {
    if (!A.master) return;
    const s = G.settings;
    fade(A.sfxBus, 0.56 * s.sfx);
    fade(A.musBus, A.musicOn ? 0.4 * s.music : 0);
    fade(A.master, A.muted ? 0 : A.vol());
    if (!s.ambience || !A.musicOn || A.muted || !s.master || !s.music) quietAir();
    if (A.muted || !s.master || !s.sfx) A.stopBeam();
  };
  function discard(c) {
    if (A.ctx !== c) return;
    clearInterval(timer);
    timer = null;
    suspendPending = null;
    beam = null;
    air = null;
    nextT = recover = coinNote = 0;
    A.last = {};
    A.ctx = A.master = A.sfxBus = A.battle = A.musBus = A.score = A.sfxRoom = A.musRoom = A.noiseBuf = null;
  }
  function retryAudio() {
    // 曾成功出声才自动重建，并限制后台尝试频率；失败时仍可由下一次操作重试。
    if (!A.ctx && hasPlayed && pageActive && performance.now() >= retryAt) {
      retryAt = performance.now() + 2000;
      A.unlock();
    }
  }
  A.unlock = function () {
    if (!pageActive) return;
    if (A.ctx?.state === 'closed') discard(A.ctx);
    if (A.ctx) {
      if (A.ctx.state !== 'running') A.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { A.failed = true; return; }
    let c;
    try {
      c = A.ctx = new AC();
      timbre = G.prng(834197);
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -13; comp.knee.value = 14; comp.ratio.value = 6;
      comp.attack.value = 0.003; comp.release.value = 0.16;
      comp.connect(output(c));
      A.master = gain(comp, A.muted ? 0 : A.vol());
      A.sfxBus = gain(A.master, 0.56 * G.settings.sfx);
      A.battle = gain(A.sfxBus);
      A.musBus = gain(A.master, A.musicOn ? 0.4 * G.settings.music : 0);
      A.score = gain(A.musBus);
      A.sfxRoom = reflections(A.sfxBus);
      A.musRoom = room(A.score, 0.217, 0.351, 0.48);
      A.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = A.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = timbre() * 2 - 1;
      hasPlayed ||= c.state === 'running';
      c.addEventListener('statechange', () => {
        if (A.ctx !== c) return;
        if (c.state === 'running') {
          hasPlayed = true;
          if (!pageActive) suspendAudio(c);
        }
        else if (c.state === 'closed') { discard(c); retryAudio(); }
      });
      A.tick = schedule;
      timer = setInterval(schedule, 60);
      A.failed = false;
      if (c.state !== 'running') c.resume().catch(() => {});
    } catch (err) {
      if (c) { discard(c); if (c.state !== 'closed') c.close().catch(() => {}); }
      if (!A.failed) console.warn('Web Audio unavailable', err);
      A.failed = true;
    }
  };
  function suspendAudio(c) {
    if (suspendPending) return;
    const pending = c.suspend().catch(() => {});
    suspendPending = pending;
    pending.then(() => {
      if (suspendPending !== pending) return;
      suspendPending = null;
      if (A.ctx === c && pageActive && c.state !== 'closed') c.resume().catch(() => {});
    });
  }
  function syncPageAudio() {
    const active = focused && !document.hidden;
    if (pageActive === active) return;
    pageActive = active;
    const c = A.ctx;
    if (!c) { retryAudio(); return; }
    if (c.state === 'closed') { discard(c); retryAudio(); return; }
    if (active) {
      // 快速切回时，Chromium 可能合并尚未完成的 suspend 和 resume；等挂起完成再按最新前后台状态恢复。
      if (!suspendPending) c.resume().catch(() => {});
    } else {
      A.stopBeam();
      quietAir();
      nextT = 0;
      suspendAudio(c);
    }
  }
  window.addEventListener('blur', () => { focused = false; syncPageAudio(); });
  window.addEventListener('focus', () => { focused = true; syncPageAudio(); });
  document.addEventListener('visibilitychange', syncPageAudio);

  // ---------- 单次声音的包络、滤波与定位 ----------
  const now = () => A.ctx.currentTime;
  const ready = () => pageActive && A.ctx && A.ctx.state === 'running' && !A.muted && G.settings.master && G.settings.sfx;
  function envelope(bus, t, dur, vol, attack) {
    const g = gain(bus, 0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.008);
    return g;
  }
  function tone(type, f0, f1, dur, vol, t, bus, send, attack = 0.005) {
    const o = A.ctx.createOscillator(), g = envelope(bus, t, dur, vol, attack);
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    o.connect(g);
    if (send) g.connect(gain(A.musRoom, send));
    o.start(t); o.stop(t + dur + 0.01);
  }
  function noise(dur, vol, f0, f1, type, t, bus, q = 0.8, attack = 0.002) {
    const c = A.ctx, s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = A.noiseBuf; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(f); f.connect(envelope(bus, t, dur, vol, attack));
    s.start(t, timbre() * 0.8); s.stop(t + dur + 0.01);
  }
  function voice(out, pan, level, wet) {
    let bus = out;
    if (A.ctx.createStereoPanner && Math.abs(pan) > 0.01) {
      bus = A.ctx.createStereoPanner();
      bus.pan.value = pan;
      bus.connect(out);
    }
    const v = gain(bus, level);
    if (wet) v.connect(gain(A.sfxRoom, wet));
    return v;
  }

  // 光束长按时共享一个持续声部。停止续期后独立淡出，暂停或切换武器时立即释放。
  let beam = null;
  A.stopBeam = function () {
    if (!beam) return;
    fade(beam.bus, 0, 0.012);
    for (const o of beam.sources) o.stop(now() + 0.075);
    beam = null;
  };
  function sustain(id) {
    const t = now(), nova = id === 'judgement';
    if (beam && (beam.id !== id || t > beam.until)) A.stopBeam();
    if (!beam) {
      const bus = gain(A.battle, 0);
      beam = { id, bus, sources: [] };
      const freqs = nova ? [147, 294, 441.8, 883] : [196, 392, 395.2];
      const lfo = A.ctx.createOscillator(), mod = A.ctx.createGain();
      lfo.frequency.value = nova ? 8.25 : 5.5;
      mod.gain.value = nova ? 23 : 12;
      lfo.connect(mod); lfo.start(t); beam.sources.push(lfo);
      freqs.forEach((f, i) => {
        const o = A.ctx.createOscillator();
        o.type = i ? 'sine' : 'triangle';
        o.frequency.setValueAtTime(f * 0.73, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.085);
        if (i) mod.connect(o.detune);
        o.connect(gain(bus, [0.103, 0.072, 0.05, 0.039][i]));
        o.start(t); beam.sources.push(o);
      });
      const hiss = A.ctx.createBufferSource(), filter = A.ctx.createBiquadFilter();
      hiss.buffer = A.noiseBuf; hiss.loop = true;
      filter.type = 'bandpass'; filter.frequency.value = nova ? 2450 : 1480; filter.Q.value = 2;
      hiss.connect(filter); filter.connect(gain(bus, 0.095)); hiss.start(t); beam.sources.push(hiss);
      tone('sine', nova ? 1760 : 1240, 400, 0.16, 0.13, t, A.battle);
    }
    const env = beam.bus.gain;
    beam.until = t + 0.16;
    env.cancelScheduledValues(t);
    env.setTargetAtTime(1, t, 0.016);
    env.setTargetAtTime(0, beam.until, 0.024);
    for (const o of beam.sources) o.stop(beam.until + 0.15);
  }

  // 同一事件共享音高、声像和起音点。装饰音单独限频，危险提示不与命中音抢占。
  const gaps = {
    hit: 0.069, crit: 0.105, kill: 0.082, wall: 0.095, ricochet: 0.073,
    arc: 0.165, ice: 0.2, burn: 0.23, shatter: 0.15, spark: 0.15, coin: 0.064, orb: 0.088,
    eshoot: 0.12, emberVolley: 0.2, voidVolley: 0.22, heartVolley: 0.21, spore: 0.18,
    warn: 0.14, aim: 0.14, fuse: 0.12, rush: 0.12, call: 0.18, boom: 0.11, step: 0.135, hover: 0.09, ready: 0.45
  };
  const dry = new Set(['hit', 'wall', 'step', 'smg', 'shoot', 'eshoot', 'empty', 'swap', 'ui', 'beat', 'hover', 'ready']);
  const tuned = new Set(['ui', 'rank', 'ready', 'hover', 'coin', 'orb', 'pick', 'heal', 'perk', 'chest', 'clear', 'evolve', 'win', 'death', 'portal', 'full', 'achieve', 'bell', 'thread', 'dawn', 'title']);
  const duck = new Set(['shatter', 'hurt', 'phase', 'collapse', 'evolve', 'win', 'death']);
  const warnings = new Set(['rush', 'fuse', 'aim', 'warn']);
  const battle = new Set([
    'moon', 'twinmoon', 'fan', 'phoenix', 'glaive', 'midnight', 'lyre', 'tempest', 'rime', 'comet', 'pearl', 'thorn', 'halo',
    'shoot', 'smg', 'dragon', 'shotgun', 'bounce', 'ricochet', 'abyssblade', 'slash', 'launch', 'permafrost', 'seeker',
    'wall', 'hit', 'crit', 'kill', 'arc', 'spark', 'ice', 'burn', 'boom', 'eshoot', 'spore', 'emberVolley', 'voidVolley', 'heartVolley'
  ]);
  let coinNote = 0, recover = 0;
  G.sfx = function (name, pos) {
    if (!ready()) return;
    if (name === 'laser' || name === 'judgement') { sustain(name); return; }
    const warning = warnings.has(name), p = G.game.player;
    const dx = p && pos ? pos.x - p.x : 0, dist = p && pos ? Math.hypot(dx, pos.y - p.y) : 0;
    // 贴身预警按相对方位而非屏幕宽度定位。左、中、右各自限频，夹击时保留两侧声音。
    const pan = warning ? 0.76 * dx / Math.max(48, dist) : G.clamp(dx / (G.W * 0.55), -0.8, 0.8);
    const key = warning && Math.abs(pan) > 0.24 ? name + (pan < 0 ? ':L' : ':R') : name;
    const t = now(), last = A.last[key] ?? -1;
    if (t - last < (gaps[name] || 0.043)) return;
    A.last[key] = t;
    if (warning) {
      // 仅压低连续战斗声，受伤、护盾和操作反馈不受影响。用音频时钟恢复，不依赖帧率。
      const mix = A.battle.gain;
      mix.cancelScheduledValues(t);
      mix.setTargetAtTime(0.58, t, 0.008);
      mix.setTargetAtTime(1, t + 0.15, 0.075);
    }
    if (warning || duck.has(name)) {
      fade(A.score, 0.54, 0.025);
      recover = Math.max(recover, t + (name === 'collapse' ? 1.1 : 0.3));
    }
    const level = 1 / (1 + Math.max(0, dist - 90) * 0.0019);
    const wet = dry.has(name) ? 0 : tuned.has(name) ? 0.52 : 0.28;
    const v = voice(battle.has(name) ? A.battle : A.sfxBus, pan, warning ? Math.max(0.72, level) : level, wet);
    const pitch = tuned.has(name) ? 1 : 0.955 + timbre() * 0.09;
    const T = (type, f, end, dur, vol, delay = 0, attack) =>
      tone(type, f * pitch, end * pitch, dur, vol, t + delay, v, 0, attack);
    const N = (dur, vol, f, end, delay = 0, q = 0.85, attack) =>
      noise(dur, vol, f, end, 'bandpass', t + delay, v, q, attack);
    // 金属敲击带一缕非整数泛音
    const bell = (f, vol, dur, delay = 0) => {
      T('sine', f, f * 0.998, dur, vol, delay);
      T('sine', f * 2.68, f * 2.67, dur * 0.35, vol * 0.24, delay);
    };
    const chime = (notes, step, dur, vol, offset = 0) =>
      notes.forEach((f, i) => bell(f, vol, dur, offset + i * step));
    switch (name) {
      case 'moon': case 'twinmoon':
        N(0.24, 0.33, 450, 3400); N(0.27, 0.27, 3000, 520, 0.13);
        T('sine', 830, 332, 0.33, 0.17);
        if (name === 'twinmoon') T('triangle', 1245, 498, 0.33, 0.12, 0.065);
        break;
      case 'rime':
        bell(1175, 0.21, 0.45); bell(1760, 0.09, 0.32, 0.047); N(0.21, 0.35, 3600, 870); break;
      case 'lyre': case 'tempest':
        chime(name === 'lyre' ? [440, 660] : [330, 494, 660, 988], 0.032, 0.28, 0.19);
        T('triangle', 1750, 108, 0.091, 0.21); N(0.09, 0.24, 5600, 550); break;
      case 'fan': case 'phoenix':
        for (let i = 0; i < 3; i++) N(0.13, 0.38, 950 + i * 290, 4300, i * 0.04);
        T('sine', 245, 98, 0.15, 0.43);
        if (name === 'phoenix') T('triangle', 490, 1175, 0.24, 0.19, 0.06, 0.044);
        break;
      case 'glaive': case 'midnight':
        N(0.33, 0.69, 750, 3310, 0, 0.8, 0.077); bell(370, 0.17, 0.5, 0.085);
        T('triangle', 169, 50, 0.25, 0.41);
        if (name === 'midnight') { N(0.25, 0.49, 2410, 260, 0.14); bell(555, 0.21, 0.36, 0.16); }
        break;
      case 'comet':
        T('sine', 510, 105, 0.19, 0.31); bell(880, 0.19, 0.34);
        N(0.32, 0.37, 140, 1520, 0, 1.2, 0.05); break;
      case 'pearl':
        T('sine', 300, 720, 0.12, 0.3); T('sine', 420, 1010, 0.13, 0.22, 0.075);
        N(0.16, 0.2, 700, 1900, 0.02, 1.8); break;
      case 'thorn':
        for (let i = 0; i < 3; i++) N(0.045, 0.36, 2900 - i * 480, 1300, i * 0.03, 2.2);
        T('triangle', 392, 147, 0.12, 0.3); T('sine', 131, 62, 0.1, 0.3); break;
      case 'halo':
        chime([1319, 1976], 0.05, 0.3, 0.13); T('triangle', 620, 1240, 0.2, 0.13, 0, 0.03);
        N(0.18, 0.2, 5200, 2300, 0, 1.4); break;
      case 'cast_tides':
        chime([330, 494, 659, 988], .07, .64, .15); T('sine', 120, 460, .42, .22); break;
      case 'cast_bloom':
        N(.22, .34, 3600, 940); chime([523, 784, 1047], .035, .32, .15); break;
      case 'cast_nova':
        T('sine', 260, 48, .38, .42); chime([988, 740, 494], .054, .49, .16); break;
      case 'cast_lights':
        chime([440, 659, 880, 1109, 1319, 1760], 0.047, 0.57, 0.13);
        T('sine', 147, 294, 0.46, 0.27); break;
      case 'cast_guard':
        T('sine', 197, 44, 0.5, 0.53); N(0.21, 0.54, 3200, 190);
        chime([196, 294, 392], 0.083, 0.81, 0.19); break;
      case 'cast_snow':
        N(0.65, 0.4, 1200, 6500, 0, 1.35, 0.16); chime([1760, 1397, 1175, 880], 0.054, 0.75, 0.12); break;
      case 'cast_storm':
        N(0.16, 0.59, 5800, 250); N(0.52, 0.71, 901, 100, 0.094);
        T('sine', 250, 42, 0.65, 0.43, 0.087); break;
      case 'cast_wind':
        N(0.62, 0.48, 360, 2450, 0, 1.4, 0.18);
        for (const f of [330, 494]) T('sine', f, f * 2, 0.48, 0.14, 0.04, 0.12);
        break;
      case 'cast_eclipse':
        N(0.42, 0.6, 3500, 290); T('triangle', 540, 66, 0.38, 0.39);
        chime([990, 660, 330], 0.066, 0.54, 0.16, 0.04); break;
      case 'shoot':
        T('triangle', 740, 195, 0.094, 0.23); T('sine', 255, 69, 0.135, 0.44);
        N(0.055, 0.48, 5700, 1100); N(0.045, 0.19, 2250, 3800, 0.077); break;
      case 'smg':
        T('triangle', 590, 220, 0.054, 0.2); T('sine', 195, 85, 0.08, 0.31);
        N(0.042, 0.38, 4900, 1500); break;
      case 'dragon':
        N(0.68, 0.8, 320, 1900, 0.02, 0.65, 0.095); N(0.39, 0.3, 5200, 480, 0.13);
        T('triangle', 92, 39, 0.57, 0.33, 0.03);
        // fall through
      case 'shotgun':
        N(0.28, 1.08, 2900, 190); N(0.075, 0.62, 6900, 1300);
        T('sine', 170, 37, 0.32, 0.78); T('triangle', 330, 80, 0.12, 0.27);
        N(0.086, 0.31, 1200, 3000, 0.18); N(0.066, 0.28, 3500, 1600, 0.26); break;
      case 'bounce':
        T('sine', 290, 910, 0.21, 0.33); T('triangle', 590, 1820, 0.13, 0.085); N(0.09, 0.29, 930, 3500); break;
      case 'ricochet':
        T('sine', 680, 1260, 0.14, 0.19); bell(1109, 0.08, 0.22, 0.015); break;
      case 'abyssblade':
        T('triangle', 170, 47, 0.35, 0.43); bell(932, 0.17, 0.46, 0.053);
        N(0.32, 0.5, 4500, 730, 0.055, 1.3, 0.05);
        // fall through
      case 'slash':
        N(0.18, 0.8, 800, 7300, 0, 1, 0.04); T('triangle', 730, 170, 0.16, 0.21, 0, 0.026);
        bell(1397, 0.085, 0.23, 0.045); break;
      case 'parry':
        N(0.12, 0.48, 7000, 1500); bell(1568, 0.23, 0.43); bell(2093, 0.11, 0.32, 0.033); break;
      case 'launch':
        T('sine', 190, 48, 0.35, 0.66); N(0.34, 0.68, 950, 330); N(0.06, 0.26, 4200, 1100); break;
      case 'permafrost':
        chime([1047, 1568, 2093], 0.038, 0.41, 0.12); N(0.24, 0.28, 5800, 2800, 0.02, 2.6); break;
      case 'seeker':
        T('triangle', 310, 790, 0.13, 0.22); T('sine', 465, 1360, 0.14, 0.16, 0.034);
        N(0.12, 0.42, 3550, 760); break;
      case 'wall': N(0.08, 0.18, 3100, 820); T('triangle', 415, 210, 0.052, 0.07); break;
      case 'hit': T('sine', 294, 84, 0.089, 0.28); N(0.066, 0.32, 2150, 530); break;
      case 'crit':
        T('sine', 260, 46, 0.22, 0.52); N(0.13, 0.44, 5400, 650);
        bell(1175, 0.14, 0.32); bell(1760, 0.08, 0.2, 0.026); break;
      case 'kill':
        T('triangle', 370, 58, 0.23, 0.28); N(0.24, 0.56, 2300, 360); T('sine', 550, 1250, 0.12, 0.12, 0.044); break;
      case 'arc': case 'spark':
        N(0.083, 0.34, 6350, 1900); T('sawtooth', 1030, 174, 0.094, 0.085);
        T('sine', 1760, 320, 0.11, 0.092, 0.043); break;
      case 'ice': chime([1480, 2218], 0.031, 0.27, 0.08); N(0.15, 0.24, 4800, 8600); break;
      case 'burn': N(0.35, 0.44, 1250, 260); N(0.11, 0.26, 6300, 2100, 0.07); break;
      case 'boom': case 'collapse':
        N(0.73, 1.2, 1830, 80); T('sine', 125, 30, 0.69, 0.82);
        T('triangle', 201, 46, 0.32, 0.31); N(0.14, 0.64, 6500, 1060);
        if (name === 'collapse') {
          T('sine', 86, 36, 1.9, 0.64, 0.23, 0.11); N(1.52, 0.75, 380, 1700, 0.14, 1, 0.23);
          chime([784, 588, 392, 196], 0.16, 1.5, 0.18, 0.25);
        }
        break;
      case 'shield': T('sine', 520, 195, 0.23, 0.31); bell(784, 0.16, 0.33); N(0.1, 0.38, 4800, 1600); break;
      case 'shatter':
        chime([1568, 1175, 784, 587], 0.039, 0.38, 0.15); N(0.43, 0.62, 6100, 530); T('sine', 180, 40, 0.42, 0.4); break;
      case 'full': T('sine', 330, 660, 0.38, 0.15, 0, 0.08); bell(988, 0.11, 0.45, 0.16); break;
      case 'hurt': T('triangle', 230, 55, 0.36, 0.44); N(0.26, 0.67, 1250, 260); T('sawtooth', 135, 60, 0.19, 0.16); break;
      case 'beat': T('sine', 90, 45, 0.19, 0.3); T('sine', 101, 51, 0.14, 0.18, 0.17); break;
      case 'dash': N(0.29, 0.69, 480, 5000, 0, 1, 0.042); T('sine', 205, 610, 0.21, 0.16); N(0.23, 0.39, 2900, 400, 0.104); break;
      case 'step': {
        // 同样的落脚冲击，矿道有砂砾，冻层有冰裂，祭坛有石质回响
        const fl = G.game.floor;
        N(0.094, 0.14, 620, 240); T('sine', 123, 61, 0.09, 0.076);
        if (fl === 2) { N(0.09, 0.12, 6300, 1900); bell(1690, 0.028, 0.18, 0.014); }
        else if (fl === 3) { bell(335, 0.05, 0.29); N(0.061, 0.065, 1250, 770, 0.054); }
        else { N(0.077, 0.11, 3790, 1200, 0.019); N(0.04, 0.07, 1360, 880, 0.078); }
        break;
      }
      case 'land': T('sine', 180, 47, 0.4, 0.51); N(0.33, 0.63, 1400, 270); bell(660, 0.09, 0.55, 0.055); break;
      case 'swap': N(0.06, 0.34, 1950, 4900); N(0.061, 0.35, 4200, 1200, 0.072); T('triangle', 420, 180, 0.08, 0.15, 0.075); break;
      case 'coin':
        coinNote = t - last < 0.32 ? (coinNote + 1) % 5 : 0;
        bell([988, 1109, 1319, 1480, 1661][coinNote], 0.13, 0.22);
        N(0.044, 0.14, 7000, 3100); break;
      case 'orb': T('sine', 570, 1110, 0.18, 0.18); T('sine', 855, 1665, 0.13, 0.085); break;
      case 'heal': chime([392, 588, 784], 0.07, 0.43, 0.16); break;
      case 'pick': chime([523, 659, 784], 0.05, 0.26, 0.18); break;
      case 'chest':
        N(0.1, 0.53, 3200, 800); T('triangle', 190, 67, 0.19, 0.32);
        chime([392, 588, 784, 988], 0.075, 0.52, 0.17, 0.1); break;
      case 'lock': T('triangle', 155, 50, 0.47, 0.52); N(0.17, 0.73, 2100, 350); bell(185, 0.23, 0.47, 0.066); break;
      case 'clear': chime([523, 659, 784, 1047], 0.075, 0.48, 0.19); T('sine', 262, 262, 0.61, 0.18); break;
      case 'achieve': chime([784, 1175, 1568], 0.084, 0.62, 0.1, 0.21); break;
      case 'perk': chime([440, 554, 659, 880, 1109], 0.065, 0.55, 0.17); T('sine', 220, 220, 0.8, 0.18); break;
      case 'evolve':
        T('sine', 110, 440, 0.7, 0.25, 0, 0.14); N(0.8, 0.41, 390, 5100, 0, 1.4, 0.22);
        chime([330, 494, 659, 988, 1319], 0.074, 0.88, 0.2, 0.1); break;
      case 'phase': {
        const stage = G.game.boss?.phase || 0, power = stage === 2 ? 1.2 : 1;
        N(0.74, 0.7, 220, 2450, 0, 1, 0.13); T('triangle', 55, 186 * power, 0.8, 0.38); T('sine', 95, 40, 0.96, 0.52);
        if (G.game.floor === 1) {
          // 炉门落闩，金属回声逐次下沉。
          for (let i = 0; i <= stage; i++) {
            N(0.14, 0.4, 3400, 540, i * 0.14);
            bell(224 - 26 * i, 0.2, 0.55, i * 0.14);
          }
        } else if (G.game.floor === 2) {
          chime([587, 880, 1175, 1760].slice(0, 2 + stage), 0.082, 0.72, 0.13, 0.06);
          N(0.32, 0.32, 7100, 2800, 0.26);
        } else {
          for (const delay of [0, 0.24]) T('sine', 150, 42, 0.34, 0.35, delay);
          T('sine', 554 * power, 138, 1.12, 0.19, 0.04, 0.13);
        }
        break;
      }
      case 'empty': T('triangle', 170, 150, 0.06, 0.23); T('triangle', 130, 110, 0.07, 0.21, 0.074); break;
      case 'hover': T('sine', 696, 830, 0.065, 0.052); N(0.045, 0.048, 2600, 900); break;
      case 'rank': {
        const root = [392, 494, 587, 740][G.DIFF_IDS.indexOf(G.settings.difficulty)] || 392;
        T('triangle', 290, 110, 0.12, 0.13); bell(root, 0.14, 0.31); bell(root * 1.5, 0.072, 0.23, 0.058); break;
      }
      case 'ready': T('sine', 659, 988, 0.14, 0.063); T('sine', 1318, 1318, 0.12, 0.036, 0.06); break;
      case 'map': N(0.18, 0.19, 510, 3200, 0, 1.2, 0.048); bell(660, 0.093, 0.28, 0.05); break;
      case 'wave': T('triangle', 147, 76, 0.4, 0.33); bell(294, 0.17, 0.54); bell(220, 0.16, 0.69, 0.14); break;
      case 'ui': T('sine', 880, 1180, 0.078, 0.14); N(0.035, 0.09, 4500, 2100); break;
      case 'eshoot': T('triangle', 430, 210, 0.11, 0.15); N(0.08, 0.19, 1900, 620); break;
      case 'spore': T('sine', 240, 470, 0.18, 0.21); T('sine', 350, 155, 0.15, 0.18, 0.053); break;
      case 'call': N(0.43, 0.48, 450, 1850, 0, 2, 0.07); T('triangle', 165, 330, 0.32, 0.18); break;
      case 'warn': T('triangle', 230, 690, 0.44, 0.24, 0, 0.075); bell(660, 0.14, 0.28); break;
      case 'rush': T('triangle', 190, 75, 0.26, 0.28); N(0.26, 0.51, 460, 1570, 0, 1.2, 0.034); break;
      case 'aim': T('sine', 580, 1220, 0.26, 0.21, 0, 0.053); bell(1175, 0.14, 0.15, 0.074); break;
      case 'fuse': T('triangle', 880, 1240, 0.13, 0.23); N(0.22, 0.29, 3600, 6800); break;
      case 'emberVolley': T('triangle', 171, 67, 0.27, 0.29); N(0.21, 0.43, 1430, 350); break;
      case 'voidVolley': T('sine', 740, 245, 0.27, 0.19); T('sine', 1120, 440, 0.19, 0.091); break;
      case 'heartVolley': T('triangle', 310, 74, 0.21, 0.21); T('sine', 415, 160, 0.16, 0.13, 0.056); break;
      case 'blink': N(0.38, 0.51, 3900, 540, 0, 1.4, 0.045); bell(1319, 0.15, 0.36); break;
      case 'bell':
        bell(880, 0.16, 1.85); T('sine', 883, 881, 1.6, 0.078); bell(1319, 0.064, 1.28); break;
      case 'wind': N(2.6, 0.24, 270, 1240, 0, 1.65, 0.59); T('sine', 105, 52, 2.1, 0.14, 0, 0.58); break;
      case 'thread': chime([1319, 988, 1175, 880], 0.145, 0.94, 0.073); break;
      case 'dawn': chime([440, 659, 880, 1319], 0.21, 1.35, 0.1); N(1.65, 0.14, 600, 2600, 0, 1.5, 0.42); break;
      case 'title': T('sine', 110, 55, 1.4, 0.31); N(1.1, 0.29, 420, 2400, 0, 1.3, 0.29); bell(440, 0.13, 1.55, 0.18); break;
      case 'portal': T('sine', 220, 880, 0.82, 0.21, 0, 0.08); N(0.81, 0.35, 550, 5200, 0, 2, 0.15); break;
      case 'death': chime([392, 349, 294, 220, 147], 0.2, 0.72, 0.25); T('sine', 73, 55, 1.6, 0.4, 0.8); break;
      case 'win':
        chime([523, 659, 784, 1047, 784, 1047, 1319], 0.13, 0.69, 0.2);
        [262, 330, 392].forEach(f => T('sine', f, f, 1.8, 0.14, 0.78)); break;
    }
  };

  // ---------- 生成式背景音乐 ----------
  // 四小节和弦循环（相对根音的半音）：i - VI - III - VII
  const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
  const PENTA = [0, 3, 5, 7, 10, 12, 15];
  const ROOTS = [57, 62, 54]; // 三层各自的调：A、D、升F
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  let step = 0, nextT = 0, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  function mode() {
    const g = G.game;
    if (!g || g.state === 'menu' || g.state === 'story' || g.state === 'gallery') return 'menu';
    if ((g.state === 'settings' || g.state === 'ach') && g.back === 'menu') return 'menu';
    if (g.state === 'dead' || g.state === 'win') return 'end';
    if (g.state !== 'play' || g.cine || g.dying) return 'explore';
    if (g.boss) return 'boss';
    if (g.active) return 'combat';
    return 'explore';
  }
  function pad(t, root, ch, dur, vol) {
    const c = A.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(900, t + dur * 0.5); f.frequency.linearRampToValueAtTime(380, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.08);
    f.connect(g); g.connect(A.score);
    const s = c.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(A.musRoom);
    for (const n of ch) for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(root + n); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur * 1.1);
    }
  }
  const mt = (type, m, dur, vol, t, send) => tone(type, hz(m), hz(m), dur, vol, t, A.score, send);

  function playStep(t, md, s) {
    const g = G.game, fl = md === 'menu' ? 0 : Math.min(g.floor, 3) - 1, root = ROOTS[fl];
    const bar = Math.floor(s / 16) % 4, k = s % 16, ch = CHORDS[bar];
    const spb = md === 'boss' ? 0.125 - 0.006 * g.boss.phase : md === 'combat' ? 0.142 : md === 'menu' ? 0.2 : 0.165;
    if (md === 'end') return spb;
    if (k === 0) { pad(t, root - 12, ch, spb * 16, md === 'boss' ? 0.05 : 0.075); seed = 11 + bar * 97 + fl * 13 + (Math.floor(s / 64) % 3) * 31; }
    // 低音
    const bass = root - 24 + ch[0] + (ch[0] < -2 ? 12 : 0);
    if (md === 'boss') { if (k % 2 === 0) mt('triangle', bass + (k % 8 === 6 ? 12 : 0), spb * 1.6, 0.2, t); }
    else if (md === 'combat') { if (k % 4 === 0 || k === 10) mt('triangle', bass + 12, spb * 2.6, 0.34, t); }
    else if (k === 0 || k === 10) mt('sine', bass + 12, spb * 5, 0.36, t);
    // 琶音 / 旋律
    const dens = md === 'boss' ? 0.56 : md === 'combat' ? 0.46 : md === 'menu' ? 0.3 : 0.4;
    if ((k % 2 === 0 || md === 'boss' || md === 'combat') && rnd() < dens) {
      const fromChord = rnd() < 0.65;
      const n = fromChord ? ch[Math.floor(rnd() * 3)] + (rnd() < 0.5 ? 12 : 0) : PENTA[Math.floor(rnd() * PENTA.length)];
      const oct = fl === 1 && n <= 5 ? 24 : 12;
      mt(fl === 1 ? 'sine' : 'triangle', root + oct + n, spb * (md === 'explore' || md === 'menu' ? 3.2 : 1.5), fl === 1 ? 0.1 : 0.14, t, 0.52);
      if (fl === 1 && rnd() < 0.4) mt('sine', root + 24 + n, spb * 4, 0.04, t + spb * 0.5, 0.9);
    }
    // 鼓
    if (md === 'combat' || md === 'boss') {
      if (k % 4 === 0) { tone('sine', 130, 38, 0.16, 0.6, t, A.score); }
      if (k % 4 === 2) noise(0.054, md === 'boss' ? 0.115 : 0.08, 8000, 6000, 'highpass', t, A.score);
      if (md === 'boss') {
        if (k % 8 === 4) { noise(0.13, 0.3, 2600, 900, 'bandpass', t, A.score, 0.9); tone('triangle', 210, 140, 0.08, 0.2, t, A.score); }
        if (k === 14 || k === 15) noise(0.03, 0.12, 9000, 7000, 'highpass', t, A.score);
      }
    }
    return spb;
  }

  // 环境声接在音乐总线下，独立开关。只调度有限时长的声部，换层时旧声部自然结束。
  function quietAir() {
    if (!air) return;
    fade(air.bus, 0, 0.038);
    air = null;
  }
  function ambience(t) {
    const g = G.game, p = g.player, d = g.dungeon;
    if (!G.settings.ambience || g.state !== 'play' || !d || !p || g.cine || g.dying || g.winT > 0) {
      quietAir(); return;
    }
    if (air?.dungeon !== d) {
      quietAir();
      air = { dungeon: d, bus: gain(A.score, 0), level: 0, at: 0, rng: G.prng(851 + g.floor) };
    }
    const level = g.boss ? 0.14 : g.active ? 0.28 : 1;
    if (air.level !== level) { air.level = level; fade(air.bus, level, level < 1 ? 0.045 : 0.16); }
    if (t < air.at) return;
    const rand = air.rng, root = hz(ROOTS[d.fi] - 12);
    air.at = t + 1.58 + rand() * 0.86;
    // 取最近的火把或已开启的门，利用真实距离和方位控制细节声，远处只剩底噪。
    let dx = 0, distance = 415;
    const portal = g.items.find(it => it.kind === 'portal' && Math.hypot(it.x - p.x, it.y - p.y) < 310);
    for (const source of portal ? [portal] : d.torches) {
      const m = Math.hypot(source.x - p.x, source.y - p.y);
      if (m < distance) { distance = m; dx = source.x - p.x; }
    }
    const v = voice(air.bus, G.clamp(dx / 245, -0.77, 0.77), 1 - distance / 415, 0);
    const f = root * [1, 1.5, 2][Math.floor(rand() * 3)];
    if (d.fi === 0) {
      noise(3.1, 0.26, 146, 360, 'bandpass', t, air.bus, 0.8, 0.62);
      for (let i = 0; i < 5; i++) noise(0.052 + rand() * 0.09, 0.12 + rand() * 0.12,
        3200 + rand() * 1600, 610, 'bandpass', t + rand() * 1.3, v, 1.3);
    } else if (d.fi === 1) {
      noise(3.3, 0.16, 1340, 390, 'bandpass', t, air.bus, 1.4, 0.74);
      tone('sine', f * 4, f * 3.996, 1.9, 0.077, t + 0.2, v, 0, 0.04);
      tone('sine', f * 6, f * 5.988, 1.24, 0.041, t + 0.44, v, 0, 0.046);
    } else {
      tone('sine', root / 2, root * 0.496, 3.4, 0.21, t, air.bus, 0, 0.69);
      for (const ratio of [1.49, 1.51]) tone('sine', f * ratio, f * 1.5, 2.45, 0.065, t, v, 0, 0.53);
    }
    if (portal) {
      noise(2.7, 0.24, 470, 1670, 'bandpass', t, v, 2.2, 0.55);
      tone('sine', root * 3, root * 6, 1.55, 0.087, t + 0.14, v, 0, 0.19);
    }
  }

  function schedule() {
    const c = A.ctx;
    if (!pageActive || !c || c.state !== 'running') { nextT = 0; return; }
    if (beam && (c.currentTime > beam.until || G.game.state !== 'play' || G.game.cine || G.game.dying)) A.stopBeam();
    if (recover && c.currentTime > recover) { fade(A.score, 1, 0.19); recover = 0; }
    if (!A.musicOn || A.muted || !G.settings.music || !G.settings.master) { nextT = 0; return; }
    ambience(c.currentTime);
    if (nextT < c.currentTime) nextT = c.currentTime + 0.05;
    let guard = 0;
    while (nextT < c.currentTime + 0.22 && guard++ < 8) {
      const md = mode();
      nextT += playStep(nextT, md, step);
      step++;
    }
  }
})();
