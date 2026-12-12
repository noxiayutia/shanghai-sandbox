# 「白昼」暖色化 · 改前 / 改后对照

同机位、同尺寸（1600×1000）、同一套无头 Chrome（SwiftShader）截图，仅切换氛围时段与预设视角。
调参入口见 `src/daylightTheme.js`（`WARM_DAY` / `WARM_PALETTE`）。

| 文件 | 内容 |
|---|---|
| `01-before-panorama.jpg` / `02-after-panorama.jpg` | 总览全景 · 改前 / 改后 |
| `03-before-top.jpg` / `04-after-top.jpg` | 正俯视 · 改前 / 改后 |
| `05-before-lujiazui.jpg` / `06-after-lujiazui.jpg` | 陆家嘴近景 · 改前 / 改后 |
| `07-before-bund.jpg` / `08-after-bund.jpg` | 外滩近景 · 改前 / 改后 |
| `09-sunset-panorama.jpg` | 改后「黄金日落」（保持琥珀黄昏，与白昼拉开区分） |
| `10-night-panorama.jpg` | 改后「璀璨夜景」（夜景自发光 / 倒影保持不变） |

## 主要观测量（画面裁切 140..900 × 60..1540 的平均值与亮度标准差）

| 视角 | 指标 | 改前 | 改后 |
|---|---|---|---|
| 陆家嘴近景 | R−B（负值=偏冷） | −15.5 | **+1.2** |
| 陆家嘴近景 | 平均亮度 / 对比度(σ) | 169.2 / 41.4 | 167.2 / **45.3** |
| 正俯视 | R−B | −13.9 | **+4.3** |
| 外滩近景 | R−B | −7.0 | **+4.9** |
| 黄金日落 | 平均亮度 / R−B | 111.9 / +25.3 | 114.2 / +28.0 |
| 璀璨夜景 | 平均亮度 / 对比度(σ) | 16.97 / 24.40 | 17.14 / 24.38 |

结论：白昼整体由冷灰转为暖中性（R−B 由负转正），亮度基本不变、局部对比度略升（没有因“柔化”而发灰发闷）；日落只做轻微材质暖化，夜景几乎零变化。

## 复现方式

```bash
npm run dev -- --host 127.0.0.1 --port 5199
# 另开一个终端
node tools/shot.mjs "http://127.0.0.1:5199/bund.html" out.png <view> <mood> <waitMs> [sequence]
# 例：node tools/shot.mjs "http://127.0.0.1:5199/bund.html" day.png lujiazui day 2500 night,sunset
```

`tools/shot.mjs` 为本次验证临时加入的无头截图脚本（Windows Chrome 路径写死），不属于页面运行时代码。
