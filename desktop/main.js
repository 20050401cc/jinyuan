// 烬渊 桌面版（Electron 主进程）
'use strict';
const { app, BrowserWindow, dialog, ipcMain, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');

// 存档和设置固定放在 %APPDATA%/Jinyuan，便于配置 Steam 云存档
// 自检使用全新的临时存档，不复用上次检查，也不碰玩家数据。
const SMOKE = process.env.JY_SMOKE || '';
const profile = SMOKE ? fs.mkdtempSync(path.join(app.getPath('temp'), 'Jinyuan-smoke-'))
  : path.join(app.getPath('appData'), 'Jinyuan');
app.setPath('userData', profile);
if (SMOKE) app.once('quit', () => {
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* 下次自检使用新的目录 */ }
});

// ---------- Steamworks（可选） ----------
// 默认 depot 不含桥接模块。未来接入时从 Steam 客户端提供的 App ID 初始化；
// steam_appid.txt 只支持本地开发，不在发布构建中读取。
let steam = null;
function initSteam() {
  if (SMOKE) return;
  try {
    let rawId = process.env.SteamAppId || process.env.SteamGameId;
    const idFile = path.join(__dirname, 'steam_appid.txt');
    if (!rawId && !app.isPackaged && fs.existsSync(idFile)) rawId = fs.readFileSync(idFile, 'utf8').trim();
    const appId = Number(rawId);
    if (!/^\d+$/.test(rawId || '') || appId <= 0 || appId > 0xffffffff) return;
    const sw = require('steamworks.js');
    steam = sw.init(appId);
    sw.electronEnableSteamOverlay();
  } catch (e) {
    steam = null;
  }
}

// ---------- 窗口状态（全屏 / 窗口大小）持久化 ----------
const cfgPath = () => path.join(app.getPath('userData'), 'window.json');
function readCfg() {
  let c;
  try { c = JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch (_) { /* defaults */ }
  const size = (value, fallback, min) => Number.isInteger(value) && value >= min && value <= 8192 ? value : fallback;
  return { fullscreen: c?.fullscreen !== false, width: size(c?.width, 1280, 800), height: size(c?.height, 800, 500) };
}
function failStartup(error) {
  if (SMOKE) fs.writeFileSync(SMOKE + '.json', JSON.stringify({ fail: String(error) }));
  else dialog.showErrorBox('烬渊 / Jinyuan', 'Could not start the game. Verify the installed files and try again.\n无法启动游戏，请验证安装文件后重试。');
  app.exit(1);
}
function writeCfg(c) { try { fs.writeFileSync(cfgPath(), JSON.stringify(c)); } catch (e) { /* 忽略 */ } }

let win = null, quitting = false;
async function create() {
  const cfg = readCfg();
  if (SMOKE) cfg.fullscreen = false;
  win = new BrowserWindow({
    width: cfg.width || 1280, height: cfg.height || 800, minWidth: 800, minHeight: 500,
    fullscreen: cfg.fullscreen !== false,
    backgroundColor: '#060506', title: '烬渊', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, devTools: !app.isPackaged
    }
  });
  win.once('ready-to-show', () => { if (!SMOKE) win.show(); });
  if (SMOKE) smoke();
  // 离线游戏不跳转外部页面，也不借用系统浏览器。
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.once('render-process-gone', (_, details) => {
    if (!quitting) failStartup(details.reason);
  });
  const save = () => {
    if (!win || win.isDestroyed()) return;
    const c = readCfg();
    c.fullscreen = win.isFullScreen();
    if (!c.fullscreen && !win.isMaximized()) { const b = win.getBounds(); c.width = b.width; c.height = b.height; }
    writeCfg(c);
  };
  win.on('enter-full-screen', save);
  win.on('leave-full-screen', save);
  win.on('resized', save);
  win.on('closed', () => { win = null; });
  await win.loadFile(path.join(__dirname, 'game', 'index.html'));
}

function smoke() {
  const logs = [];
  const assert = require('node:assert/strict');
  win.webContents.on('console-message', (e, details) => {
    if (details.level === 'error' || details.level === 'warning') logs.push(details.message);
  });
  win.webContents.once('did-finish-load', async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const run = js => win.webContents.executeJavaScript(js);
    try {
      await wait(1500);
      const cdp = win.webContents.debugger;
      cdp.attach('1.3');
      await cdp.sendCommand('Network.emulateNetworkConditions', {
        offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
      });
      const r = await run(`(() => ({ hasGame: typeof G === 'object', desktop: !!G.desktop, version: G.VERSION, offline: !navigator.onLine,
        sans: document.fonts.check('16px "JY Sans"'), brush: document.fonts.check('16px "JY Brush"'), state: G.game.state }))()`);
      assert(r.hasGame && r.desktop && r.offline && r.sans && r.brush && r.state === 'menu', JSON.stringify(r));
      assert.equal(r.version, app.getVersion());
      r.electron = process.versions.electron;
      await run('G.newRun(); G.debug.god = true; true');
      await wait(2500);
      r.afterStart = await run('({ state: G.game.state, floor: G.game.floor, fps: Math.round(G.fps), lang: G.lang })');
      await run('G.setLang("en"); true');
      await wait(3000);
      r.storyEn = await run('({ state: G.game.state, fps: Math.round(G.fps), title: G.tr(G.STORY.prologue.title) })');
      assert(r.afterStart.floor === 1 && r.storyEn.title === 'Prologue · The Lampkeeper');
      await run('G.setFullscreen(true); true');
      await wait(800);
      r.fullscreenOn = win.isFullScreen();
      await run('G.setFullscreen(false); true');
      await wait(800);
      r.fullscreenOff = !win.isFullScreen();
      assert(r.fullscreenOn && r.fullscreenOff, 'full screen toggle');
      assert.deepEqual(logs, [], 'renderer logs');
      const img = await win.webContents.capturePage();
      fs.writeFileSync(SMOKE + '.png', img.toPNG());
      r.errors = logs;
      fs.writeFileSync(SMOKE + '.json', JSON.stringify(r, null, 1));
    } catch (err) {
      fs.writeFileSync(SMOKE + '.json', JSON.stringify({ fail: String(err), errors: logs }));
      app.exit(1);
      return;
    }
    app.quit();
  });
}

const isGame = e => win && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame;
ipcMain.on('jy:fullscreen', (e, on) => { if (isGame(e)) win.setFullScreen(!!on); });
ipcMain.on('jy:isFullscreen', e => { e.returnValue = !!(isGame(e) && win.isFullScreen()); });
ipcMain.on('jy:quit', e => { if (isGame(e)) app.quit(); });
ipcMain.on('jy:achieve', (e, api) => {
  try { if (isGame(e) && steam && /^[a-z][a-z0-9_]{0,63}$/.test(api)) steam.achievement.activate(api); } catch (err) { /* Steam 不可用 */ }
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.once('before-quit', () => { quitting = true; });
  Menu.setApplicationMenu(null);
  initSteam();
  app.whenReady().then(() => {
    session.defaultSession.webRequest.onBeforeRequest((details, done) => {
      done({ cancel: /^(?:https?|wss?):/i.test(details.url) });
    });
    if (SMOKE) session.defaultSession.enableNetworkEmulation({ offline: true });
    return create();
  }).catch(failStartup);
  app.on('window-all-closed', () => app.quit());
}
