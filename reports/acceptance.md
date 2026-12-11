# 校样台两轮验收报告

生成时间：2026-12-11T08:15:13.793Z

## 验收条件（与题目一致）

| 项 | 值 |
| --- | --- |
| 视口 | 800×680（deviceScaleFactor=1） |
| 缓存 | 空缓存：每轮全新 BrowserContext，并执行 Network.clearBrowserCache |
| CPU 降速 | 4×（Emulation.setCPUThrottlingRate） |
| 下载限速 | 4 MiB/s = 4194304 B/s（Network.emulateNetworkConditions） |
| 往返延迟 | 100 ms |
| 浏览器 | /home/node/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell |

## 题目要求记录的三项处理量

| 指标 | 实测值 |
| --- | --- |
| 首次可点前准备的纹样格数 | **307200**（整张 640×480 = 307 200 格，首帧一次性 prepare） |
| 翻面时重新处理的格数 | **307200 格/次**（每次翻面重建整帧 ImageData；本轮 12 次翻面共 3,686,400 格） |
| 浏览器同时保留的已绘像素数 | **307200**（单块 640×480 图案画布；标记为 DOM 层） |

## 第一轮：A 批第 1 张 · 只看正面

- 首次正确画面可点用时（Node 墙钟，含导航）：**745 ms**（限值 2000 ms）；页面时钟 383 ms。
- 实际收到织样资料：**307200 B = 300.00 KiB**（限值 340 KiB = 348160 B）；请求：/weave/A-1.bin。
- 逐像素核对 A-1 正面 vs bin 复算：不一致像素 **0**。
- 正面物理选点：点击网格 (123,234) → `#cursor` = 经纱 123 · 纬纱 234（front）。

## 第二轮：A-1 冷开 · 六次往返 · 签认 · 切 B

- 冷开首帧可点：814 ms。

| 翻面 # | 方向 | 端到端观测 ms | 绘制 ms（页面） | 重处理格数 | 校验和 |
| --- | --- | --- | --- | --- | --- |
| 1 | front→back | 205 | 10.8 | 307200 | OK |
| 2 | back→front | 92 | 4.6 | 307200 | OK |
| 3 | front→back | 127 | 7.6 | 307200 | OK |
| 4 | back→front | 175 | 7 | 307200 | OK |
| 5 | front→back | 181 | 8.4 | 307200 | OK |
| 6 | back→front | 192 | 6.2 | 307200 | OK |
| 7 | front→back | 168 | 11.9 | 307200 | OK |
| 8 | back→front | 110 | 6.1 | 307200 | OK |
| 9 | front→back | 87 | 5.8 | 307200 | OK |
| 10 | back→front | 97 | 5.2 | 307200 | OK |
| 11 | front→back | 94 | 6.4 | 307200 | OK |
| 12 | back→front | 95 | 4.8 | 307200 | OK |

- 最大翻面端到端用时 **205 ms**（限值 400 ms）；最大页面绘制耗时 11.9 ms。
- 反面镜像选点：在反面点击屏幕列 539（物理 warp=100）、行 200 → 还原为 经纱 100 · 纬纱 200（face=back）。
- 签认记录（localStorage `weave-marks` 末条）：A 批 1 号 front · warp=320 weft=240。
- 刷新恢复：batch=A sample=1 cursor=320/240 face=front；历史 1 条。
- 关页重开（新页面）恢复：batch=A sample=1 cursorWarp=320 history=1。
- 冷缓存竞态：切 B-1 后 131 ms 即在画布中心点击（请求在途），即时光标=`请点补织格`，B 就绪后光标=`请点补织格`，签认数=0，被身份闸/遮罩拦截计数=0；B 切换用时 313 ms。
- 页面错误：无。

## 送样 PNG 出图

条件：同一 800×680 Chromium、4× CPU 降速、4 MiB/s 下载、100 ms 往返；每轮全新 BrowserContext 并清缓存。

| 轮次 | 场景 | 等待（Node 墙钟 / 页面时钟） | 下载字节 | 逐像素不一致 | 左右标记 | 工作区峰值 |
| --- | --- | --- | --- | --- | --- | --- |
| 送样R1 | 冷开直接制作 A 批·正面 | 1200 ms / 779 ms | 440313 | 0 | OK | 94.93 KiB |
| 送样R2 | 制作中换样 B 批·反面后重做 | 1240 ms / 976 ms | 490752 | 0 | OK | 94.93 KiB |

- 成品等待上限 8000 ms：送样R1 **779 ms**，送样R2 **976 ms**（页面时钟，自按下制作至可下载）。
- 成品格式：3600×2400、8-bit、colorType 2；pHYs 12000×12000 像素/米（unit=1）。
- 识别标记：R1 左=批次(21,44,65) 右=布面(21,44,65)；R2 左=批次(204,50,65) 右=布面(204,50,65)。
- 换样期间被放弃的像素：**1,238,400**（已产出且未完成的旧图随即丢弃；换样后无上一张下载入口）。
- 未编码像素 + 扫描行工作区峰值：R1 **94.93 KiB**，R2 **94.93 KiB**（上限 3072 KiB）。

## 全部检查结果

| 结果 | 检查 | 明细 |
| --- | --- | --- |
| ✅ PASS | R1 首次正确画面 ≤2000ms 可点 | {"nodeMs":745,"pageMs":383.29999999981374,"pollElapsedMs":389} |
| ✅ PASS | R1 首帧准备纹样格数 = 307200 | {"cells":307200} |
| ✅ PASS | R1 A-1 正面逐像素与 bin 记录一致 | {"mismatches":0,"firstMismatchByte":-1,"actualBytes":1228800,"expectedBytes":1228800} |
| ✅ PASS | R1 正面点选物理坐标映射正确 | {"text":"经纱 123 · 纬纱 234","warp":"123","weft":"234","face":"front"} |
| ✅ PASS | R1 织样资料实际收到 ≤340 KiB | {"bytes":307200,"KiB":"300.00","limitKiB":340,"requests":["/weave/A-1.bin"]} |
| ✅ PASS | R1 只请求 A-1.bin（无 whole/group 大文件） | ["/weave/A-1.bin"] |
| ✅ PASS | R1 A-1.bin 字节数 = 307200 | {"path":"/weave/A-1.bin","status":200,"contentLength":0,"bodyBytes":307200} |
| ✅ PASS | R2 冷开 A-1 首帧可点 | {"coldOpenMs":814,"pageMs":407.70000000018626} |
| ✅ PASS | R2 A-1 初始正面纹样一致 | {"mismatches":0,"firstMismatchByte":-1,"actualBytes":1228800,"expectedBytes":1228800} |
| ✅ PASS | R2 翻面 #1 front→back ≤400ms 且画面正确 | {"elapsedMs":205,"paintMs":10.8,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 反面点击 (屏幕539,200) 还原物理坐标 warp=100 | {"text":"经纱 100 · 纬纱 200","warp":"100","weft":"200","face":"back"} |
| ✅ PASS | R2 翻面 #2 back→front ≤400ms 且画面正确 | {"elapsedMs":92,"paintMs":4.6,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #3 front→back ≤400ms 且画面正确 | {"elapsedMs":127,"paintMs":7.6,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #4 back→front ≤400ms 且画面正确 | {"elapsedMs":175,"paintMs":7,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #5 front→back ≤400ms 且画面正确 | {"elapsedMs":181,"paintMs":8.4,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #6 back→front ≤400ms 且画面正确 | {"elapsedMs":192,"paintMs":6.2,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #7 front→back ≤400ms 且画面正确 | {"elapsedMs":168,"paintMs":11.9,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #8 back→front ≤400ms 且画面正确 | {"elapsedMs":110,"paintMs":6.1,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #9 front→back ≤400ms 且画面正确 | {"elapsedMs":87,"paintMs":5.8,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #10 back→front ≤400ms 且画面正确 | {"elapsedMs":97,"paintMs":5.2,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #11 front→back ≤400ms 且画面正确 | {"elapsedMs":94,"paintMs":6.4,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 翻面 #12 back→front ≤400ms 且画面正确 | {"elapsedMs":95,"paintMs":4.8,"cells":307200,"checksumOk":true} |
| ✅ PASS | R2 十二次翻面后回到正面纹样仍一致 | {"mismatches":0,"firstMismatchByte":-1,"actualBytes":1228800,"expectedBytes":1228800} |
| ✅ PASS | R2 签认前选点坐标正确且签认按钮可用 | {"signCursor":{"text":"经纱 320 · 纬纱 240","warp":"320","weft":"240","face":"front"},"signDisabled":false} |
| ✅ PASS | R2 签认提示与 localStorage 记录正确 | {"messageText":"补织格已签认（A 批 1 号 · 正面 · 经纱 320 · 纬纱 240）","lastStored":{"batch":"A","sample":1,"warp":320,"weft":240,"face":"front","at":1796976902109,"id":"5569453a-4adf-4389-a6fe-c6e5c3c12164","signedAt":1796976902218},"historyCount":1} |
| ✅ PASS | R2 历史列表渲染签认条目 | {"historyCount":1} |
| ✅ PASS | R2 刷新后恢复 A 批 1 号正面 | {"reloadPaint":{"ok":true,"elapsedMs":364,"key":"A:1:正"},"restoredAfterReload":{"batch":"A","sample":"1","label":"A 批 · 1 号 · 正面","cursorWarp":"320","cursorWeft":"240","cursorFace":"front","marker":{"marker":"cursor","batch":"A","sample":"1","face":"front","warp":"320","weft":"240"},"history":1,"session":{"batch":"A","sample":1,"face":"front","cursor":{"batch":"A","sample":1,"warp":320,"weft":240,"face":"front","at":1796976902109},"savedAt":1796976902923}}} |
| ✅ PASS | R2 刷新后找回签认时布面位置 (320,240) | {"batch":"A","sample":"1","label":"A 批 · 1 号 · 正面","cursorWarp":"320","cursorWeft":"240","cursorFace":"front","marker":{"marker":"cursor","batch":"A","sample":"1","face":"front","warp":"320","weft":"240"},"history":1,"session":{"batch":"A","sample":1,"face":"front","cursor":{"batch":"A","sample":1,"warp":320,"weft":240,"face":"front","at":1796976902109},"savedAt":1796976902923}} |
| ✅ PASS | R2 刷新后签认记录仍在历史列表 | {"history":1} |
| ✅ PASS | R2 关页重开后打开原批次/样号并找回位置 | {"batch":"A","sample":"1","cursorWarp":"320","history":1} |
| ✅ PASS | R2 切 B 批同号 ≤2000ms 且画面正确 | {"switchMs":302,"ok":true,"elapsedMs":249,"paintKey":"B:1:正","metricsKey":"B:1:正","firstClickableMs":488,"cells":307200,"rectWidth":640,"rectHeight":480} |
| ✅ PASS | R2 B-1 正面逐像素与 bin 一致（确为 B 片布） | {"mismatches":0,"firstMismatchByte":-1,"actualBytes":1228800,"expectedBytes":1228800} |
| ✅ PASS | R2 B 批点选归属 B 片布物理坐标 | {"bCursor":{"text":"经纱 400 · 纬纱 120","warp":"400","weft":"120","face":"front"},"lastClick":{"accepted":true,"batch":"B","sample":1,"face":"front","screenX":400,"screenY":120,"warp":400,"weft":120,"at":1534.2000000001863}} |
| ✅ PASS | R2 快速连切后最终画面稳定为 B-1 | {"rapid":{"ok":true,"elapsedMs":17,"key":"B:1:正"},"rapidState":{"paintKey":"B:1:正","selectionKey":"B:1:正","loading":false,"lastPaint":{"reason":"switch","batch":"B","sample":1,"face":"front","cells":307200,"paintMs":5.5,"id":4,"at":1650.4000000003725}},"hashMatch":true} |
| ✅ PASS | R2 最后一次绘制身份与最终选择一致（B-1） | {"reason":"switch","batch":"B","sample":1,"face":"front","cells":307200,"paintMs":5.5,"id":4,"at":1650.4000000003725} |
| ✅ PASS | R2 page2 切回 A-1 画面正确 | {"mismatches":0,"firstMismatchByte":-1,"actualBytes":1228800,"expectedBytes":1228800} |
| ✅ PASS | R2 新画面就绪后点击正常映射 A 坐标 | {"text":"经纱 200 · 纬纱 300","warp":"200","weft":"300","face":"front"} |
| ✅ PASS | R2-cold 切 B 加载在途点击被拦截，旧 A 图不收点 | {"inFlight":true,"raceClickAtMs":131,"raceSwitchMs":313,"raceCursorImmediately":{"text":"请点补织格","warp":"","weft":"","face":""},"raceCursorAfter":{"text":"请点补织格","warp":"","weft":"","face":""},"raceMarksCount":0,"raceBlocked":0,"raceBReady":{"ok":true,"elapsedMs":174,"key":"B:1:正"}} |
| ✅ PASS | R2-cold B 批切换 ≤2000ms 且画面正确 | {"raceSwitchMs":313,"raceBReady":{"ok":true,"elapsedMs":174,"key":"B:1:正"}} |
| ✅ PASS | R2-cold B-1 逐像素纹样正确 | {"mismatches":0,"firstMismatchByte":-1,"actualBytes":1228800,"expectedBytes":1228800} |
| ✅ PASS | R2-cold B 帧就绪后点击映射 B 物理坐标 | {"text":"经纱 250 · 纬纱 350","warp":"250","weft":"350","face":"front"} |
| ✅ PASS | 送样R1 入口带入批次/布面 | {"batch":"A","face":"front"} |
| ✅ PASS | 送样R1 按下制作后 ≤8s 可下载（冷开·一张） | {"nodeWaitMs":1200,"pageWaitMs":779} |
| ✅ PASS | 送样R1 下载入口有文件 | {"name":"试织-正.png","bytes":440313} |
| ✅ PASS | 送样R1 尺寸 3600×2400 | {"width":3600,"height":2400} |
| ✅ PASS | 送样R1 物理分辨率 12000 像素/米（pHYs unit=1） | {"x":12000,"y":12000,"unit":1} |
| ✅ PASS | 送样R1 8-bit truecolour RGB | {"bitDepth":8,"colorType":2} |
| ✅ PASS | 送样R1 全图逐像素与附样规则一致 | {"mismatches":0,"first":null} |
| ✅ PASS | 送样R1 左右两端识别标记完整且朝向正确 | {"left":[21,44,65],"right":[21,44,65],"expectedLeft":[21,44,65],"expectedRight":[21,44,65],"ok":true} |
| ✅ PASS | 送样R1 主纹样为逐格放大（非纯色） | [[1800,1200,184,135,85],[900,600,43,66,75],[2700,1800,112,86,62],[1800,300,112,86,62]] |
| ✅ PASS | 送样R1 未编码像素+扫描行工作区峰值 ≤3 MiB | {"peakBytes":97209,"peakKiB":94.93,"limitBytes":3145728} |
| ✅ PASS | 送样R2 生成进行中即改选（确有上一张在制作） | {"startedProducing":true} |
| ✅ PASS | 送样R2 换样后不再出现上一张的下载入口 | {"downloadAfterSwitch":false,"placeholder":"尚未生成可下载的底图"} |
| ✅ PASS | 送样R2 记录换样期间被放弃的像素 | {"abandonedPixels":1238400,"events":[{"reason":"reselect","pixels":1238400,"batch":"A","face":"front"}]} |
| ✅ PASS | 送样R2 换样重做 ≤8s 可下载 | {"redoNodeMs":1240,"redoPageMs":976} |
| ✅ PASS | 送样R2 当前成品确为 B 批·反面 | {"batch":"B","face":"back","bytes":490752,"filename":"试织-反.png"} |
| ✅ PASS | 送样R2 重做后有可下载文件 | {"name":"试织-反.png","bytes":490752} |
| ✅ PASS | 送样R2 重做尺寸 3600×2400 且 pHYs 12000 | {"width":3600,"height":2400,"phys":{"x":12000,"y":12000,"unit":1}} |
| ✅ PASS | 送样R2 重做全图逐像素为 B 批反面 | {"mismatches":0,"first":null} |
| ✅ PASS | 送样R2 左右两端识别标记对应 B 批·反面 | {"left":[204,50,65],"right":[204,50,65],"expectedLeft":[204,50,65],"expectedRight":[204,50,65],"ok":true} |
| ✅ PASS | 送样R2 取消后不残留上一张下载入口 | {"download":false,"href":null,"placeholder":"尚未生成可下载的底图"} |
| ✅ PASS | 送样R2 未编码像素+扫描行工作区峰值 ≤3 MiB | {"peakBytes":97209,"peakKiB":94.93,"limitBytes":3145728} |
| ✅ PASS | 全程无未捕获页面错误或 console.error | [] |

**总体结论：ALL CHECKS PASSED**（63/63）
