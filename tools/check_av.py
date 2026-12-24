"""在离线的临时浏览器中检查《烬渊》的声音和战斗特效，不读写玩家存档。"""
import argparse
import json
import os
from pathlib import Path
import shutil

import playwright
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


# 在实际输出节点分接左右声道。保留页面原有的音频图和播放时钟。
MONITOR = """() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...args) {
    if (dst === this.context.destination && !window.meters) {
      const split = this.context.createChannelSplitter(2);
      connect.call(this, split);
      window.meters = [0, 1].map(i => {
        const a = this.context.createAnalyser();
        a.fftSize = 2048; split.connect(a, i);
        return a;
      });
    }
    return connect.call(this, dst, ...args);
  };
}"""

SAMPLE = """async (ms) => {
  const data = new Float32Array(2048), energy = [0, 0];
  let peak = 0, n = 0;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    meters.forEach((a, i) => {
      a.getFloatTimeDomainData(data);
      for (const x of data) {
        if (!Number.isFinite(x)) throw Error('Invalid audio sample');
        peak = Math.max(peak, Math.abs(x));
        energy[i] += x * x;
      }
    });
    n += data.length;
    await new Promise(r => setTimeout(r, 15));
  }
  return { peak, left: Math.sqrt(energy[0] / n), right: Math.sqrt(energy[1] / n) };
}"""


def check_audio(page):
    page.evaluate("""() => {
      G.debug.manual = true;
      G.settings.music = 0; G.applyAudio();
      G.game.player = G.createPlayer();
    }""")
    page.wait_for_timeout(450)
    results = {}
    for side, x in (('left', -350), ('right', 350)):
        level = page.evaluate("x => { G.sfx('boom', {x, y: 0}); return sample(250); }", x)
        assert 0.02 < level['peak'] < 1 and level[side] > 0.015, (side, level)
        results[side] = level
        page.wait_for_timeout(550)
    assert results['left']['left'] > results['left']['right'] * 1.4, results
    assert results['right']['right'] > results['right']['left'] * 1.4, results
    # 同帧、近身、同类危险：左右都要响，第三次同侧提醒应被限频。
    pans = page.evaluate("""() => {
      const c = G.audio.ctx, create = c.createStereoPanner, nodes = [];
      c.createStereoPanner = () => {
        const node = create.call(c); nodes.push(node); return node;
      };
      try {
        for (const x of [-36, 36, -36]) G.sfx('fuse', {x, y: 0});
        return nodes.map(n => n.pan.value);
      } finally { delete c.createStereoPanner; }
    }""")
    assert len(pans) == 2 and pans[0] < -0.3 and pans[1] > 0.3, pans
    results['warnings'] = page.evaluate(SAMPLE, 240)
    assert min(results['warnings'][k] for k in ('left', 'right')) > 0.003, results
    page.evaluate("G.sfx('win')")
    page.wait_for_timeout(120)
    page.evaluate("G.settings.sfx = 0; G.applyAudio()")
    page.wait_for_timeout(300)
    results['sfx_off'] = page.evaluate(SAMPLE, 370)
    page.evaluate("G.settings.music = 1; G.applyAudio()")
    results['music'] = page.evaluate(SAMPLE, 1300)
    page.evaluate("G.settings.music = 0; G.applyAudio()")
    page.wait_for_timeout(300)
    results['music_off'] = page.evaluate(SAMPLE, 350)
    assert results['music']['peak'] > 0.003, results
    assert max(results[k]['peak'] for k in ('sfx_off', 'music_off')) < 0.0001, results
    page.evaluate("G.settings.sfx = 0.8; G.applyAudio()")
    page.evaluate("G.audio.muted = true; G.sfx('boom')")
    page.wait_for_timeout(250)
    results['muted'] = page.evaluate(SAMPLE, 150)
    assert results['muted']['peak'] < 0.0001, results
    page.evaluate("G.audio.muted = false")
    return results


# 从每层环境声的独立增益节点取样，避免把配乐误当作环境声。
AMBIENCE = """async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const A = G.audio, g = G.game, result = [];
  G.settings.music = 1; G.settings.story = 'off'; G.applyAudio();
  G.newRun(); G.choosePerk(0);
  for (let floor = 1; floor <= 3; floor++) {
    G.startFloor(floor);
    G.settings.ambience = true;
    const connect = AudioNode.prototype.connect;
    const meter = A.ctx.createAnalyser(), data = new Float32Array(meter.fftSize);
    let bus;
    AudioNode.prototype.connect = function (dst, ...args) {
      if (!bus && dst === A.score && this instanceof GainNode && this.gain.value === 0) {
        bus = this; connect.call(this, meter);
      }
      return connect.call(this, dst, ...args);
    };
    try { A.tick(); } finally { AudioNode.prototype.connect = connect; }
    if (!bus) throw Error('missing ambience bus');
    const peak = () => {
      meter.getFloatTimeDomainData(data);
      return Math.max(...data.map(Math.abs));
    };
    await wait(800);
    const on = peak();
    g.active = g.room; A.tick(); await wait(320);
    const battle = bus.gain.value;
    g.active = null;
    G.settings.ambience = false; G.applyAudio(); await wait(520);
    const off = peak();
    if (!(on > 0.0005 && battle > 0.2 && battle < 0.35 && off < 0.0001))
      throw Error(JSON.stringify({floor, on, battle, off}));
    result.push({floor, on, battle, off});
    bus.disconnect(meter);
  }
  return result;
}"""


COMBAT = """async () => {
  const check = (value, msg) => { if (!value) throw Error(msg); };
  // 只在本次临时页面里固定地图、怪物和增益的随机序列。
  let seed = 73;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  G.settings.story = 'off'; G.newRun(); G.choosePerk(0);
  const g = G.game, p = g.player, shots = [];
  const play = G.sfx;
  G.sfx = (name, ...args) => { shots.push(name); return play(name, ...args); };
  const tick = n => { for (let i=0; i<n; i++) G.tick(1/60); };
  G.debug.god = true; p.stats=G.createPlayer().stats;
  tick(60);
  // 震动只能移动渲染视口，不能使真实瞄准坐标漂移。
  const cam = {...g.cam};
  g.shake = 10; G.settings.shake = 1; G.draw(); G.draw();
  check(g.cam.x === cam.x && g.cam.y === cam.y, 'camera drift');
  g.shake = 0; G.settings.shake = 0;
  // 最后两只怪的同向提示会合并。弹幕多时只指示守护者，打开地图后隐藏。
  const target = {x:p.x+G.W, y:p.y, def:{}};
  const scene = {...g, active:{type:'combat'}, enemies:[target, {...target,y:p.y+3}]};
  const arrows = G.edgeHints(scene);
  check(arrows.length===1 && arrows[0].count===2 && arrows[0].x<G.W-20, 'merge hints');
  check(!G.edgeHints({...scene,bigMap:true}).length, 'map hints');
  check(!G.edgeHints({...scene,enemies:[{...target,x:p.x+52}]}).length, 'visible target');
  scene.enemies.push({...target,x:p.x-G.W});
  check(!G.edgeHints(scene).length, 'crowded hints');
  scene.boss = scene.enemies[2]; scene.boss.def={boss:true};
  check(G.edgeHints(scene)[0]?.kind==='elite', 'boss hint');
  scene.active=null; scene.room={type:'boss',cleared:true}; scene.boss=null;
  scene.items=[{kind:'portal',x:p.x,y:p.y-G.H}];
  check(G.edgeHints(scene)[0]?.kind==='gate', 'portal hint');
  // 从大地图返回不能同时打开暂停；暂停/继续都应有菜单反馈。
  const key = code => { G.input.pressed[code] = true; tick(1); };
  key('Tab'); check(g.bigMap && shots.includes('map'), 'map');
  key('Escape'); check(!g.bigMap && g.state === 'play', 'close map');
  for (const state of ['pause', 'play']) {
    const start = shots.length;
    key('Escape');
    check(g.state === state && shots.slice(start).includes('ui'), state + ' feedback');
  }
  const ids = Object.keys(G.WEAPONS);
  check(new Set(ids.map(id => G.WEAPONS[id].sfx)).size === ids.length, 'duplicate cue');
  for (const id of ids) {
    const w = G.WEAPONS[id];
    g.bullets.length = g.ebullets.length = g.effects.length = 0;
    p.weapons[0] = id; p.aim = 0; p.energy = 100; p.beam = null;
    if (w.kind === 'melee') G.eshoot(p.x+40, p.y, Math.PI, 100, 1);
    const start = shots.length;
    G.fireWeapon(p); G.draw();
    check(shots.slice(start).includes(w.sfx), id + ' audio');
    check(Math.abs(100 - p.energy - w.cost*p.stats.costMul) < 1e-6, id + ' cost');
    if (w.kind === 'beam') {
      check(p.beam?.id === id, id + ' beam');
      const timer = setInterval(() => G.sfx(w.sfx), 50);
      try {
        await new Promise(r => setTimeout(r, 450));
        const level = await sample(150);
        check(level.peak > 0.01, id + ' sustain');
      } finally { clearInterval(timer); }
      G.audio.stopBeam();
      await new Promise(r => setTimeout(r, 380));
      check((await sample(130)).peak < 0.002, id + ' stuck');
    } else if (w.kind === 'melee') {
      check(!g.ebullets.length && shots.includes('parry'), 'parry');
      check(g.effects.some(e => e.type === 'slash'), 'slash');
    } else {
      check(g.bullets.length === w.count + p.stats.multishot, id + ' count');
      check(g.bullets.every(b => b.skin === id), id + ' trail');
    }
    tick(8);
  }
  g.bullets.length = 0; p.weapons[0]='pistol'; G.debug.god=false;
  for (const [dmg, sound] of [[8,'shield'], [42,'shatter'], [3,'hurt']]) {
    p.shield = sound==='shield' ? 50 : p.shield; p.invuln=0;
    G.hurtPlayer(dmg, Math.PI); G.draw();
    check(shots.at(-1) === sound, sound);
  }
  p.shield=p.maxShield-0.1; p.shieldT=0; tick(1);
  check(shots.includes('full'), 'charge');
  // 粒子正密集时切换，下一帧就应压到弱特效预算，后续生成也不能超限。
  G.debug.god=true; G.settings.reducedFx=false;
  g.particles.length=0; G.burst(p.x,p.y,'#fff',2000,240,0.3,3);
  check(g.particles.length > 120, 'full effects setup');
  G.settings.reducedFx=true; tick(1);
  check(g.particles.length <= 120,'reduce live particles');
  G.fx.sparks(p.x,p.y,'#fff',2000,240); G.shards(p.x,p.y,'#fff',2000,240);
  check(g.particles.length <= 120,'limited sparks and shards');
  const r = g.dungeon.rooms.find(o => o.type === 'combat');
  p.x=r.cx; p.y=r.cy; tick(1);
  check(g.active===r && shots.includes('lock'), 'lock');
  for (const type of Object.keys(G.ENEMIES).filter(id => !G.ENEMIES[id].boss)) {
    const e=G.spawnEnemy(type,p.x+(type==='fuse'?20:52),p.y,0);
    e.t=0.001;
  }
  tick(100);
  check(shots.includes('aim') && shots.includes('fuse'), 'warnings');
  G.settings.reducedFx=false;
  const bosses = [];
  for (let floor=1; floor<=3; floor++) {
    G.startFloor(floor);
    const r = g.dungeon.boss;
    p.x = r.cx-110; p.y = r.cy;
    tick(1); check(g.cine && g.boss, 'intro');
    for(let i=0;i<90;i++) G.update(0.05);
    const e=g.boss;
    check(!g.cine && e.spawnT <= 0, 'spawn');
    e.hp=e.maxhp*0.6; tick(1); check(e.phase===1 && e.phaseStart===e.age,'phase 2');
    e.hp=e.maxhp*0.25; tick(1); check(e.phase===2 && e.phaseStart===e.age,'phase 3');
    bosses.push(e.type);
    for(const atk of Object.keys(e.def.atks)) {
      Object.assign(e,{rest:0,atk,at:0,acc:0,acc2:0,n:0,tele:0,alpha:1,x:r.cx,y:r.cy});
      g.ebullets.length=0;
      for(let i=0;i<24;i++) { G.update(0.05); if(i%4===0) G.draw(); }
    }
    G.hurtEnemy(e, 10000, true, 0, 0); tick(2);
    check(!g.boss && !g.ebullets.length && r.cleared, 'boss death');
    if (floor<3) {
      G.interact(g.items.find(o => o.kind==='portal'));
      G.choosePerk(0); tick(1); check(g.floor===floor+1, 'next floor');
    }
  }
  for(let i=0;i<100;i++) G.update(0.05);
  G.draw(); check(g.state==='win' && shots.includes('win'), 'win');
  G.newRun(); G.choosePerk(0); tick(2);
  check(G.save.write() && G.save.resume(), 'save');
  G.debug.god=false; g.player.invuln=0; G.hurtPlayer(1000,0);
  for(let i=0;i<45;i++) G.update(0.05);
  G.draw(); check(g.state==='dead' && shots.includes('death'), 'defeat');
  return {weapons:ids.length,bosses,events:[...new Set(shots)],finished:g.state};
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, default=ROOT / "烬渊.html")
    parser.add_argument("--channel", default="msedge", help="浏览器通道，默认 msedge，可用 chrome")
    args = parser.parse_args()
    if not __debug__:
        parser.error("请勿用 python -O 禁用断言")
    if not args.file.is_file():
        parser.error(f"入口文件不存在：{args.file}")
    # 某些 Windows Python 发行版未带 Playwright 的 node.exe。
    if os.name == "nt" and not (Path(playwright.__file__).parent / "driver/node.exe").exists():
        node = shutil.which("node")
        if node:
            os.environ.setdefault("PLAYWRIGHT_NODEJS_PATH", node)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True, timeout=15000)
        try:
            page = browser.new_page(viewport={"width": 960, "height": 600}, locale="zh-CN",
                                    offline=True, service_workers="block")
            page.set_default_timeout(6000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(f"({MONITOR})()")
            page.goto(args.file.resolve().as_uri(), wait_until="networkidle")
            assert not errors, errors
            page.wait_for_function("window.G?.game?.state === 'menu'")
            page.keyboard.press("k")
            if not page.evaluate("G.audio.ctx?.state === 'running'"):
                page.mouse.click(7, 201)
            page.wait_for_function("G.audio.ctx?.state === 'running' && !!window.meters")
            page.evaluate(f"window.sample={SAMPLE}; true")
            print("audio", json.dumps(check_audio(page), ensure_ascii=False))
            result = page.evaluate(COMBAT)
            assert not errors, errors
            print("combat", json.dumps(result, ensure_ascii=False))
            print("ambience", json.dumps(page.evaluate(AMBIENCE)))
            assert not errors, errors
        finally:
            browser.close()


if __name__ == "__main__":
    main()
