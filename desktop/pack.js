// 从当前源码构建干净的 Windows x64 Steam depot。npm run pack [-- 新目录名]
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const pkg = require('./package.json');

(async () => {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('请在 Windows x64 上构建这个 depot。');
  const name = process.argv[2] || 'steam-' + pkg.version;
  if (process.argv.length > 3 || !/^[A-Za-z0-9][A-Za-z0-9._-]*[A-Za-z0-9]$/.test(name)) throw Error('输出名只能是 dist 下的单个 ASCII 目录名。');
  const project = path.dirname(__dirname);
  const output = path.join(__dirname, 'dist', name);
  if (fs.existsSync(output)) throw Error('输出目录已存在，未覆盖：' + output);
  const gameVersion = fs.readFileSync(path.join(project, 'src', 'settings.js'), 'utf8').match(/G\.VERSION\s*=\s*['"]([^'"]+)['"]/);
  if (gameVersion?.[1] !== pkg.version) throw Error('桌面包版本与游戏版本不一致。');
  if (require('electron/package.json').version !== pkg.devDependencies.electron) throw Error('请先在 desktop 运行 npm ci。');
  const { packager } = await import('@electron/packager');
  const python = process.env.PYTHON || 'python';
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'Jinyuan-pack-'));
  try {
    const src = path.join(stage, 'app');
    fs.mkdirSync(path.join(src, 'game'), { recursive: true });
    // 只带游戏本体；不复制研发记录、npm 目录、App ID 文本或认证文件。
    for (const f of ['main.js', 'preload.js', 'icon.png']) fs.copyFileSync(path.join(__dirname, f), path.join(src, f));
    fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({
      name: pkg.name, productName: pkg.productName, version: pkg.version, main: pkg.main,
      description: pkg.description, license: 'MIT', private: true
    }, null, 2));
    const html = path.join(src, 'game', 'index.html');
    execFileSync(python, [path.join(project, 'build.py'), '--output', html], { stdio: 'inherit' });
    const [game] = await packager({
      dir: src, name: 'Jinyuan', executableName: 'Jinyuan', platform: 'win32', arch: 'x64',
      electronVersion: pkg.devDependencies.electron, out: output, overwrite: false, asar: true,
      icon: path.join(__dirname, 'icon.ico'), appVersion: pkg.version, appCopyright: '© 2026 烬渊',
      win32metadata: { ProductName: '烬渊', FileDescription: '烬渊', CompanyName: '烬渊', InternalName: 'Jinyuan', OriginalFilename: 'Jinyuan.exe' }
    });
    if (!game || !fs.existsSync(path.join(game, 'Jinyuan.exe'))) throw Error('桌面构建未生成 Jinyuan.exe。');
    const notices = path.join(game, 'game-licenses');
    fs.mkdirSync(notices);
    fs.copyFileSync(path.join(project, 'LICENSE'), path.join(notices, 'LICENSE-Jinyuan.txt'));
    for (const f of fs.readdirSync(path.join(project, 'assets', 'fonts')).filter(s => /^LICENSE-.+\.txt$/.test(s))) {
      fs.copyFileSync(path.join(project, 'assets', 'fonts', f), path.join(notices, f));
    }
    const standalone = path.join(output, '烬渊.html');
    fs.copyFileSync(html, standalone, fs.constants.COPYFILE_EXCL);
    execFileSync(python, [path.join(__dirname, 'steam_bundle.py'), game, pkg.version], { stdio: 'inherit' });
    console.log('Depot：' + game);
  } finally {
    // 仅移除本次 mkdtemp 创建、且位于临时目录中的应用输入副本。
    fs.rmSync(stage, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
