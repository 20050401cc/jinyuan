# 烬渊 · Steam 上架交付说明

这是 **1.6.0 Windows x64** 本地候选构建的交付说明。它不代表已上传、已通过 Valve 审核或已发布。`desktop/dist/steam-handoff/` 里的 HANDOFF 验收记录和截图属于 1.5.0，尚未按 1.6.0 更新。

## 一、交付物

| 位置 | 内容 |
| --- | --- |
| `desktop/dist/local-1.6.0-r2/Jinyuan-win32-x64/` | **Windows x64 游戏本体**；此目录是 SteamPipe ContentRoot，启动项是相对路径 `Jinyuan.exe`。 |
| `desktop/dist/local-1.6.0-r2/Jinyuan-1.6.0-win-x64.zip` | 同一 depot 的离线分发包。先解压整个 ZIP，SteamPipe 指向解压后的目录，不直接上传 ZIP。 |
| `desktop/dist/local-1.6.0-r2/SHA256SUMS.txt` | ZIP、单文件以及 depot 内每个文件的 SHA-256 校验。 |
| `desktop/dist/local-1.6.0-r2/烬渊.html` | 本次构建的单文件网页版，和桌面包内嵌版本一致；不额外加入 depot。 |
| `steam/store/` | 商店与库图形候选素材，需要在 Steamworks 分别上传、预览。 |
| `desktop/dist/steam-handoff/screenshots/` | 1.5.0 实机截图（1.6.0 需重拍），不属于 depot；不要把旧版本或剧情过场当作规定数量的游戏玩法截图。 |
| `steam/achievements/` | 16 个游戏内成就的资源及 API 表。当前包不声明 Steam 成就。 |
| `steam/sdk/app_build.vdf` | SteamPipe 预览模板，AppID / DepotID 未填写，预览开启，不设置自动上线。 |
| `assets/fonts/` | 内嵌字体（思源黑体、马善政楷书、霞鹜文楷，均为 SIL OFL 1.1，可商用；霞鹜文楷裁剪后改名 JY Kai，遵守其保留字体名条款）及授权文本。 |

重新生成 Windows 候选包。构建用 Node.js ≥22.12、npm、Python 3，首次需要联网安装已锁定的依赖和下载 Electron；成品游玩不需要这些工具。

```bash
cd desktop
npm ci
npm run pack
```

```bash
npm run pack -- steam-1.6.0-rebuild
```

```bash
cd ..
python tools/art.py
```

打包时会直接从当前源码生成单文件并验证 ZIP。已有输出不会被覆盖，第二次可指定新的输出名；预览 VDF 的 ContentRoot 要指向你要审核的那一版。单独更新根目录网页版仍可运行 `python build.py`。在项目根目录才运行素材生成工具。

## 二、这一版做了什么（相对网页版）

- **桌面版**：独立窗口，默认全屏，记住全屏/窗口状态和窗口大小；F11 或 Alt+Enter 切换；主菜单有「退出游戏」；失去焦点自动暂停；单实例运行；禁止页面跳转和开发者工具。
- **输入**：键鼠；游戏提供基于浏览器 Gamepad API 的手柄映射，尚未完成真实硬件与 Steam Input 审核，不声明完全控制器支持或 Steam Deck 兼容。
- **键盘也能操作所有菜单**：方向键选择、回车确认、Esc 返回。
- **设置界面**：操作方式、主音量 / 音效 / 音乐、全屏、画面清晰度（高清 / 标准）、屏幕震动强度、伤害数字、手柄震动、帧率显示，可恢复默认。
- **画面**：按屏幕分辨率渲染（2K / 4K 下清晰），宽度在 16:10 到 16:9 之间自适应，更宽的屏幕两侧留黑边。
- **内嵌字体**：中文与其他本地化文本优先使用随包字体，不要求玩家自己安装。
- **成就**：16 个，仅游戏内记录并弹出提示。
- **多语言（1.1.0）**：简体中文、繁體中文、English、日本語，按系统语言自动选择，可随时切换。
- **1.4.0**：界面重做为「锻铁与余烬」风格（切角黑铁面板、细金属线、余烬橙单一强调色，去掉满屏光晕和字间空格标题）；新增简单 / 困难 / 噩梦 / 地狱四档难度，默认简单，整体数值偏简单（噩梦约等于原版，地狱比原版更难）。
- **1.3.0**：开局启程之礼、每层精英房、构筑加权抽取；4 种武器进化；暂停界面显示构筑与进化配方；统一的 DPS / 每秒耗能对比；伤害结算重构（先结算伤害再触发效果、余烬爆裂改为逐帧队列）；电弧按武器触发系数折算、守护者减速抗性；地图传送、脱战加速、门框转角滑移；累计成就显示进度；低帧率分步更新；旧存档自动迁移。
- **1.2.0**：7 个机制型增益（燃烧、电弧、冰霜、残血、剑气、影袭，可联动）；武器拾取前显示对比；Tab / 点击小地图展开地图；桌面端右上角地图、静音、暂停按钮；第 1 层开局难度放缓；修复分裂弹仓削弱光束和近战、受击闪烁时角色消失、手机端菜单拥挤等问题。
- **剧情与演出（1.1.0）**：守灯人的故事——序章、两段幕间、终章与片尾字幕，全部为程序绘制的过场插画；守护者电影式登场与阶段台词；楼层标题卡、旅人从光柱落下、Boss 击破慢动作与冲击波、倒下时的慢动作褪色。

## 三、必须由你本人完成的事

这些涉及账号、付款和法律信息，无法代办：

1. 在 [Steamworks](https://partner.steamgames.com/) 完成开发者设置并取得此游戏的真实 AppID / DepotID。
2. 填写商店资料、价格、支持渠道和 [内容问卷](https://partner.steamgames.com/doc/gettingstarted/contentsurvey)。界面/字幕支持简体中文、繁體中文、英语、日语，无配音。系统最低配置需要实际验证，不把本机硬件或 Electron 最低版本当作已测最低配置。
3. 遵守 [审核流程](https://partner.steamgames.com/doc/store/Review_Process)，分别完成商店页和构建检查；确保审核构建可从 Steam 安装并启动。

## 四、技术接入步骤

1. 保持 `ContentRoot` 指向版本目录下的 **Jinyuan-win32-x64**，不能指向其上级，也不能指向源码。保留 `Preview "1"` 和空 `SetLive`，以自有 AppID / DepotID 填写模板的副本。模板保留在原目录时相对路径有效；若移动副本，改成 depot 根的绝对路径。
2. 由账号持有者通过 [SteamPipe](https://partner.steamgames.com/doc/sdk/uploading) 检查预览：在 SteamCMD 中交互登录后，运行 `run_app_build "完整路径\app_build.vdf"`。预览只生成本地记录，不上传内容；不要把密码写进模板、命令行或交付物。
3. 检查文件映射后，才在私有副本中关闭预览并上传。后台配置 Windows x64 启动项为 `Jinyuan.exe`，通过 Steam 客户端安装测试版本，核对启动、运行、退出、重启/续档，再按审核流程处理默认分支。
4. 当前包可独立离线运行，不含 Steamworks 桥接或测试 AppID；也不声明 Steam Cloud、Steam 成就、Overlay、完全控制器支持或 Steam Deck 兼容。Windows 本地进度在 `%APPDATA%\Jinyuan`；不要将 Chromium 存储全量当作未经验证的云存档规则。

## 五、商店图形对照

| Steamworks 字段 | 文件 |
| --- | --- |
| 页眉胶囊 920×430 | `header_capsule_920x430.png` |
| 小胶囊 462×174 | `small_capsule_462x174.png` |
| 主胶囊 1232×706 | `main_capsule_1232x706.png` |
| 竖版胶囊 748×896 | `vertical_capsule_748x896.png` |
| 库胶囊 600×900 | `library_capsule_600x900.png` |
| 库页眉 920×430 | `library_header_920x430.png` |
| 库主视觉 3840×1240（不含文字） | `library_hero_3840x1240.png` |
| 库标志 1280×720（透明） | `library_logo_1280x720.png` |
| 页面背景 1438×810 | `page_background_1438x810.png` |
| 社区图标 184×184 | `community_icon_184x184.jpg` |
| 客户端图标 | `client_icon_32x32.png`；程序图标在 `desktop/icon.ico` |
| 截图（至少 5 张可游玩的实际画面） | `desktop/dist/steam-handoff/screenshots/` |

## 六、上架前仍需核对

- Steam 客户端安装、启动、退出、恢复存档，并从 Steam 正常游玩至少 5 分钟；本地自检不能替代 [Valve 审核](https://partner.steamgames.com/doc/store/Review_Process)。
- 商店后台实测 Windows 定位的最低配置、真人试玩与听感、译文母语校对。默认候选未对修改过的 EXE 进行发布者代码签名。
- 对选用的商店图、预告片和字体核对来源、许可、版权归属，再按 [内容问卷](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) 如实申报画面、文本、音视频等玩家接触内容的制作情况。
- 如计划宣传手柄、Steam Deck、成就同步或 Steam Cloud，先实现相应账户功能并在真实设备上测试，再按审核要求声明。
