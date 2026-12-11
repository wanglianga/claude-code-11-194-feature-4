# 织造工坊试织校样台（React + TypeScript + Vite 修订版）

织工在平板上核对试织布样中需要补织的格位：按**批次（A / B，同款号的两次试织）**与**样号（每批 12 张）**开样，**翻面**核对正/反两面（同一片布，从右边翻过时左右换位、表面纱色切换），**点选实际补织格**并**签认**。签认位置带批次、样号、布面与物理坐标，关页重开后可恢复到当时那片布的布面位置。

本仓库是对题目附件中初版校样台的修订交付：源码可维护、`npm ci && npm run build` 可复现构建、构建产物 `dist/` 为可直接静态托管的发布版，并附带一键 Docker / Compose 配置与按题目条件执行的自动验收脚本（校样台两轮 + 送样台两轮）及报告。

新增 **送样标签底图页（`export/`）**：织工确认样布后，把当前批次与布面一键生成 3600×2400 原生像素、12000 像素/米的**送样 PNG**（左上角标记批次 `1=A / 2=B`，右上角标记布面 `1=正 / 2=反`，左右识别标记完整），用于打样机识别试织批与正反面。校样台页头新增“送样 PNG 出图 →”入口并带入当前批次/布面。

## 功能与修订要点

| 初版问题 | 本版修订 |
| --- | --- |
| 首开拉取 `A-whole.bin`（3.5 MiB / 3,686,400 B，12 张 concatenate），限速下等待很久 | 只按 `批次-样号` 拉单张 `{A\|B}-{n}.bin`，每张恰好 640×480 = **307,200 B = 300 KiB**，满足第一轮织样资料 ≤ 340 KiB |
| 每格一次 `fillRect` + 切换 `fillStyle`，307,200 次状态调用，4× CPU 降速下翻面慢 | 预计算 256 项 Uint32 颜色查找表，整帧写入 `ImageData` 后单次 `putImageData`；每次翻面仍完整重处理 307,200 格，实测绘制 ≤ 9 ms（4× 降速） |
| 快速换批次时旧请求晚返回会覆盖新画面（“还显示上一片布”），旧画布继续按新状态收点 | 加载代次令牌 + `AbortController` + 提交前校验；切换瞬间令当前帧身份失效；点击只接受 `data-paint` 与当前选择一致的已绘帧；加载遮罩拦截在途点击 |
| 反面点击未做左右还原，物理坐标错误 | 严格按题目规则换算：反面屏幕列 `sx` ↔ 记录经纱 `warp = 639 - sx`；纬纱行不变。标记也按同一映射定位 |
| 签认只存列表、重开回到默认正面 | `localStorage` 持久化签认记录（沿用原键 `weave-marks` 并增量扩展 `face/id/signedAt`，兼容旧数据）与最近会话 `weave-proof:session:v1`（批次/样号/布面/待选点）；刷新与关页重开均恢复 |
| 画面未完整显示也可签认 | 签认按钮仅在“整帧 `putImageData` 完成且画面键等于当前选择且已选格”时可用；处理函数内还有身份二次校验 |
| 无验收度量 | 内置 `window.__WEAVE_PROOF__` 指标单例与页面“校样性能记录”面板；`scripts/acceptance.mjs` 产出 JSON/Markdown 报告与截图 |

界面保留了初版的自动化契约元素 id：`#batch`、`#sample`、`#flip`、`#weave`（canvas，`data-paint="{批次}:{样号}:{正|反}"`）、`#label`、`#cursor`、`#sign`、`#message`、`#history`。

## 数据与坐标规则

- 每个 `public/weave/{A,B}-{1..12}.bin` 是一张 640×480 织样的逐格记录，每格 1 字节：**低四位为正面色号、高四位为反面色号**，16 色板与附件一致。
- 记录坐标从左上角 `(0,0)` 起：`warp` 为正面从左到右的经纱编号 0..639，`weft` 为纬纱行 0..479。
- 正面视图：屏幕坐标 = 记录坐标。从右边翻布后，正面第 0 根经纱移到视图最右侧：反面屏幕 `x = 639 - warp`，颜色取高四位。两面使用同一份物理格记录。
- 附件中的 `*-whole.bin`（12 张拼接）与 `*-group*.bin`（无映射清单的 200 字节行块重组文件）本应用不使用，故未随发布版携带。

## 送样标签底图（`export/`）

打开 **`export/`** 页（或从校样台页头“送样 PNG 出图 →”进入，自动带入当前批次与布面）。

- **成品规格**：固定 3600×2400 原生像素，PNG 为 8-bit truecolour RGB；`pHYs` = 12000×12000 像素/米（unit=1），即物理分辨率 12000 像素/米。逐像素与附件 `export/app.js` 的 `ink()` 规则一致：主纹样每格 6×6 像素放大；正面按记录方向排列，反面从右边翻过后横向镜像并取反面色。左右两端各 44×44 的识别标记完整：**左上** = 批次（1=A 深蓝，2=B 铁红），**右上** = 布面（1=正 深蓝，2=反 铁红）。
- **正反面同批取料**：成品只依据“批次 + 布面”生成，一枚 `{A|B}` 决定整张纹样和左侧标记、一枚 `{正|反}` 决定左右镜像/取色与右侧标记，不会混入其他试织批或上一张的内容。
- **换样 / 取消即失效**：正在制作时切换批次或布面、或点“取消制作”，都会立即废弃当前任务并**移除上一张的下载入口**（回收 ObjectURL）；重新制作同样先废弃旧成品。因此取消或换样后不会再出现上一张的下载入口。
- **内存约束**：生成过程**流式**进行——逐行写入扫描行缓冲，按小批量并入定长块后交给 `CompressionStream` 压缩，压缩产物立即封成 IDAT 存入 Blob 片段。网页同时持有的“未编码像素 + 扫描行工作区”只有一个扫描行缓冲加一个在途块，**峰值 ≈ 95 KiB，远低于 3 MiB**；已编码的 IDAT 数据与页面上 300×200 的缩略预览不计入该工作区。
- **指标入口**：`window.__SHEET_EXPORT__.snapshot()` 给出状态、最近成品、每张成品等待、被放弃像素与放弃事件、以及每轮工作区峰值；页面底部同步显示“成品等待 / 被放弃像素 / 工作区峰值”。

“正反面材料须取自同批且按各自朝向排列”在本实现中的含义：A 批正/反两面用同一枚批次标记、各自的朝向标记与镜像/取色规则，两项独立选择不会把 B 批物料混入 A 批成品；换布面只切换朝向（镜像与高四位取色），不改变批次。

## 环境要求

- Node.js 22（题目容器预装 `/opt/node-22/bin/node`，npm 10）；或任意带 Docker / Docker Compose 的环境。
- 纯静态前端，**无后端、无数据库、无登录**；浏览器需支持 Canvas 2D 与 ES2022（验收使用 Chromium 1255 / Chrome for Testing 159 内核的 headless shell）。

## 本地启动（开发）

```bash
# 已配置 npmmirror  registry（题目容器内默认即是）；如在别处可先：
# npm config set registry https://registry.npmmirror.com
npm ci
npm run dev
# 打开 http://127.0.0.1:5173
```

## 可复现构建与静态托管发布版

```bash
npm ci
npm run build        # tsc --noEmit 类型检查 + vite build，产物在 dist/
```

`vite.config.ts` 使用 `base: './'`，`dist/` 可托管在根路径或任意子目录。三种本地托管方式任选：

```bash
# 方式一：仓库自带零依赖静态服务器（127.0.0.1:8765）
npm run serve:dist

# 方式二：Python 内置静态服务器
python3 -m http.server 8765 --bind 127.0.0.1 --directory dist

# 方式三：Vite 预览
npm run preview      # http://127.0.0.1:4173
```

打开 **http://127.0.0.1:8765/** 即可使用。运行 `npm run build` 后 `dist/` 即为可直接托管的发布版（构建产物不进版本库，已由 `.gitignore` 忽略；校样台在 `/`、送样台在 `/export/`）。

## Docker 一键启动

```bash
docker compose up --build        # 构建并前台启动；或加 -d 后台
# 访问 http://127.0.0.1:8765
docker compose down              # 停止并移除容器
```

- `Dockerfile` 为多阶段构建：`node:22-alpine` 中 `npm ci && npm run build`，运行阶段仅 `nginx:1.27-alpine` 托管 `dist/`（配置见 `docker/nginx.conf`，含哈希资源长缓存、`/weave/` 二进制不压缩、`/` 与 `/export/` 入口 HTML 不缓存）。
- Compose 默认把端口绑定到 `127.0.0.1:8765`；如需平板等局域网设备访问，把 `docker-compose.yml` 端口改为 `"8765:80"`。
- 构建默认使用 npmmirror，可用 `docker compose build --build-arg NPM_REGISTRY=https://registry.npmjs.org` 覆盖。
- 本仓库交付环境未提供 Docker 守护进程，因此镜像未在本容器内实际构建；但已按 `Dockerfile` 的完全相同 COPY 清单在干净目录复跑 `npm ci && npm run build`，产物 `dist/` 与仓库内当前构建（同样源码）**逐字节一致**（含 `export/index.html` 与全部 `assets/`）。

## 测试账号

本项目为**纯静态前端，不设登录与测试账号**，打开页面即为校样台。内置全部合成试织数据：批次 `A`、`B`，样号 `1..12`；默认进入 **A 批 · 1 号 · 正面**。签认数据保存在浏览器本地，可在浏览器开发者工具中清除 `weave-marks` 与 `weave-proof:session:v1` 后回到初始状态。

## 本题验证方式（校样台两轮 + 送样台两轮）

仓库自带 Playwright 验收脚本，按题目规定的条件自动执行两轮：800×680 视口、空缓存（每轮全新 BrowserContext + `Network.clearBrowserCache`）、CPU 4 倍降速、下载 4 MiB/s、往返延迟 100 ms。

```bash
npm ci                      # 已包含 playwright@1.65.1（浏览器使用本机已缓存的 Chromium 1255）
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci   # 若浏览器已预装缓存，可跳过浏览器下载
npm run acceptance
# 产物：
#   reports/acceptance.json   完整结构化结果（时序/字节/像素/指标/全部检查明细）
#   reports/acceptance.md     可读报告
#   reports/round1-*.png、reports/round2-*.png、reports/round2-race-b1.png 截图
```

脚本自动发现 `/home/node/.cache/ms-playwright/chromium_headless_shell-1255/...` 的 headless shell，也可用环境变量 `WEAVE_CHROME_EXE=/path/to/chrome` 指定浏览器；可用 `PORT=xxxx npm run acceptance` 改端口。硬指标失败时脚本以非零码退出。

脚本在原有校样台两轮之外，自动执行**送样台两轮**：

- **送样 R1（冷开制作一张）**：全新上下文冷开发送样台（A 批·正面），按下“制作送样 PNG”，解析下载的 PNG 并逐像素复算，核对 3600×2400、8-bit RGB、`pHYs` 12000×12000 像素/米（unit=1）、左右识别标记、逐像素 0 不一致、成品等待 ≤ 8 秒、工作区峰值 ≤ 3 MiB。
- **送样 R2（制作中途换样重做）**：按下制作后、旧图尚在生成时就切到 B 批·反面并立即重做；核对换样瞬间**已无上一张下载入口**、记录了被放弃像素、重做成品 ≤ 8 秒可下载、解码内容为 B 批反面（逐像素 0 不一致、标记与朝向正确）、取消后同样无残留下载入口、工作区峰值 ≤ 3 MiB。

也可以按以下人工步骤核对：

1. **校样第一轮**：打开页面（默认 A-1 正面），确认 2 秒内画面可点；DevTools Network 中织样资料只有 `weave/A-1.bin`（300 KiB，≤ 340 KiB）；点一个格位，`#cursor` 显示记录坐标；不翻面、不签认，关闭页面。
2. **校样第二轮**：重新打开（冷）A-1，连续点 12 次“翻面”（六次正反往返），每次画面即时切换且坐标规则正确；在反面点选并确认坐标已按左右镜像还原；点“签认补织”；刷新/重开页面确认恢复 A 批 1 号、正面与签认位置；切到 B 批 1 号确认画面为 B 的纹样且旧 A 图不收点；快速来回切批次确认最终稳定在所选批次。
3. **送样第一轮**：点校样台页头“送样 PNG 出图 →”（带入当前批次/布面），在送样台点“制作送样 PNG”，8 秒内出现“下载送样底图”；下载后用支持读取 PNGC 的工具/系统查看：分辨率显示 12000 像素/米、尺寸 3600×2400、左上/右上两个识别标记完整，图片左右朝向与所选布面一致。
4. **送样第二轮**：点“制作送样 PNG”后立刻在批次/布面下拉处改选（如 A 正 → B 反）；确认“下载送样底图”入口立即消失、不再指向上一张；点“制作送样 PNG”重做，8 秒内可下载，文件为 B 批反面对应的纹样与标记；点“取消制作”后入口始终不残留。

### 最近一次实际执行结果（2026-12-11，本容器内 headless Chromium 1255 + 上述限速，经 `npm run acceptance` 复跑）

结果 **63/63 项检查全部通过（退出码 0；校样台 R1 7 项 + R2 34 项 + 全局 1 项，送样台 R1 10 项 + R2 11 项）**，完整明细以仓库内 `reports/acceptance.md` / `reports/acceptance.json` 为准（每次运行都会重新生成）。校样台两轮关键实测：

- 第一轮 A-1 正面：首次正确画面可点 ~0.6–1.1 s（Node 墙钟含导航；限值 2000 ms）；织样资料 **307,200 B = 300.00 KiB**（限值 340 KiB），仅请求 `A-1.bin`；与 bin 复算逐像素比对 **0 不一致**；正面点 (123,234) 坐标映射正确。
- 第二轮 A-1 冷开首帧 < 1 s；12 次翻面端到端均 < 400 ms，页面内整帧绘制约 4–13 ms（4× CPU 降速下），每次重处理 **307,200 格**，12 次校验和全部与独立复算一致；反面点击屏幕列 539/行 200 正确还原物理坐标 `warp=100, weft=200`。
- 签认 `A/1/front (320,240)` 写入 `weave-marks`；刷新后与关页新开页面后均恢复 A-1 正面、`(320,240)` 光标与历史条目。
- 切 B-1 < 2 s 可点，B-1 逐像素 0 不一致；冷缓存竞态：切 B 后请求在途立即点击画布中心被加载遮罩/帧身份闸拦截，光标保持“请点补织格”、无新增签认，B 帧就绪后点击映射正确；快速 A→B 连切最终稳定 B-1。
- 全程无未捕获页面错误或 `console.error`。

送样台两轮关键实测（同条件）：

- **送样 R1**：冷开按下制作到可下载约 **0.7–1.0 s**（限值 8000 ms）；下载 PNG 3600×2400、8-bit colorType 2、`pHYs` 12000×12000 unit=1；全图逐像素复算 **0 不一致**；左上/右上识别标记完整且朝向正确；工作区峰值 **≈ 95 KiB**（限值 3072 KiB）。
- **送样 R2**：在旧图生成途中改选 B 批·反面，换样瞬间无上一张下载入口，记录被放弃像素 **≥ 1 个像素且 < 整张**（实测约 0.9–4.0 M）；重做成品约 **0.7–1.4 s** 可下载，解码为 B 批反面、逐像素 0 不一致、标记正确；取消后无残留入口；工作区峰值 **≈ 95 KiB**。
> 时序数字随机器负载与浏览器版本会有波动；以 `reports/acceptance.md` / `reports/acceptance.json` 中最近一次运行为准，脚本可随时重跑复现。

题目要求记录的校样台三项容量/处理量（同时由页面 `window.__WEAVE_PROOF__` 与报告给出）：

| 指标 | 数值 |
| --- | --- |
| 首次可点前准备的纹样格数 | **307,200**（640×480 整帧一次准备） |
| 翻面时重新处理的格数 | **307,200 格/次**（本轮 12 次翻面合计 3,686,400 格） |
| 浏览器同时保留的已绘像素数 | **307,200**（仅 `#weave` 一块 640×480 图案画布；格位标记为 DOM 覆盖层，不另占画布像素） |

送样台题目要求记录的三项（同时由页面 `window.__SHEET_EXPORT__` 与报告给出）：

| 指标 | 数值（两轮） |
| --- | --- |
| 成品等待（按下制作 → 可下载） | 均约 **0.7–1.4 s**（上限 8 s） |
| 改选期间被放弃的像素量 | 约 **0.9–4.0 M**（换样瞬间已产出但未完成的旧图） |
| 未编码像素 + 扫描行工作区峰值 | 均 **≈ 95 KiB**（上限 3 MiB = 3072 KiB） |

> 时序数字随机器负载与浏览器版本会有波动；以 `reports/acceptance.md` / `reports/acceptance.json` 中最近一次运行为准，脚本可随时重跑复现。

## 目录结构

```
.
├── Dockerfile                  # 多阶段构建 + nginx 托管
├── docker-compose.yml          # 一键启动（127.0.0.1:8765）
├── docker/nginx.conf           # 静态托管/缓存/压缩配置
├── index.html                  # 校样台入口
├── export/                     # 送样标签底图页入口（/export/）
│   └── index.html
├── package.json                # React 19 / Vite 6 / TS / Playwright(验收)
├── package-lock.json           # 可复现依赖锁定
├── tsconfig.json
├── vite.config.ts              # base: './'，多页面 main + export
├── public/weave/               # 24 张单样 bin：A-1..12、B-1..12（各 300 KiB）
├── src/
│   ├── main.tsx
│   ├── App.tsx                 # 状态机：加载代次/帧身份/签认/会话恢复
│   ├── styles.css
│   ├── components/             # Toolbar / WeaveStage / HistoryList / PerfPanel
│   ├── weave/                 # types / palette(LUT) / geometry(镜像换算)
│   │                          # data(单样加载+缓存) / render(ImageData 快绘)
│   │                          # storage(localStorage) / metrics(验收指标)
│   └── export/                 # 送样标签底图：ink(像素规则) / generator(流式 PNG 编码)
│                               # metrics(window.__SHEET_EXPORT__) / main(App) / export.css
├── scripts/
│   ├── serve-dist.mjs          # 零依赖静态服务器（npm run serve:dist；支持 /export/ 子目录）
│   └── acceptance.mjs          # 校样台两轮 + 送样台两轮 Playwright 验收 + 报告生成
└── reports/                    # 验收报告 JSON/MD 与截图（实际执行产物）
```

## 浏览器内调试入口

页面加载后可在控制台使用：

```js
window.__WEAVE_PROOF__.getState()        // 当前批次/样号/布面/画面键/可点状态/计数
window.__WEAVE_PROOF__.flips             // 每次翻面的格数与绘制耗时
window.__WEAVE_PROOF__.paints           // 每帧绘制记录（initial/switch/flip）
window.__WEAVE_PROOF__.loads             // 加载请求与 commit/stale/abort 结果
window.__WEAVE_PROOF__.signs            // 签认记录
```

自动化脚本以 `#weave` 的 `dataset.paint` 作为“正确画面已完整上屏”的判据；该属性只在整帧 `putImageData` 之后写入。

送样台（`export/`）加载后可在控制台使用：

```js
window.__SHEET_EXPORT__.snapshot()
// {
//   status, batch, face,            // 当前选择与状态（idle/generating/ready）
//   asset,                          // 最近成品：{batch, face, bytes, filename}
//   lastWaitMs,                     // 最近一张成品等待（按下制作 → 可下载）
//   abandonedPixels, abandonedEvents, // 改选/取消期间被放弃的像素（按事件明细）
//   workspacePeakBytes,             // 未编码像素 + 扫描行工作区峰值（字节）
//   runs                            // 每次生成（含被取消）的批次/布面/状态/耗时/峰值
// }
```
