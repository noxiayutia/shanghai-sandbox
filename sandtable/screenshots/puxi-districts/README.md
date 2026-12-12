# 浦西腹地城市肌理与视觉层次升级 · 交付截图

同一套无头 Chrome / 1600×1000 截图；「改前」为上一版（仅做暖色调、浦西仍为均质低层配楼），
「改后」为本次浦西腹地升级。相机机位、白昼光照与全局暖色调完全一致，便于对照。

| 文件 | 内容 |
|---|---|
| `01-before-top.jpg` / `02-after-top.jpg` | 正俯视 · 改前 / 改后（路网、公园、四分区、屋顶分色） |
| `03-before-panorama.jpg` / `04-after-panorama.jpg` | 总览全景 · 改前 / 改后 |
| `05-oldtown.jpg` | 老城厢 / 豫园片区近景：粉墙 + 深青灰坡屋顶、砖红石库门、古城公园 |
| `06-finance.jpg` | 十六铺 / BFC 南外滩金融带：90~170 m 塔楼、独立屋顶色板 |
| `07-dongjiadu-nanpu.jpg` | 董家渡 / 南浦大桥螺旋引桥：点楼 + 板楼混合、南车站路与南浦引道 |
| `08-psas-day.jpg` | 上海当代艺术博物馆：主厂房、附属厂房、165 m 红白烟囱与滨江公园 |
| `09-psas-night.jpg` | 夜景：厂房高窗暖光灯、烟囱温度计微光带、顶部红色航空障碍灯 |
| `10-sunset-panorama.jpg` | 黄金日落：新增浦西肌理保持琥珀黄昏氛围 |
| `11-night-panorama.jpg` | 璀璨夜景：新增路网灯带、塔楼轮廓灯、老城厢暖窗 |
| `12-oldtown-night.jpg` | 老城厢夜景近景 |

## 构建统计（运行 `window.sandtable.report.build.cityContext`）

| 项 | 数值 |
|---|---|
| 背景配楼总数（含浦东） | 1705 |
| 浦西分区：金融带 / 老城厢 / 董家渡 / 世博 | 142 / 370 / 46 / 18 |
| 浦西独立屋顶薄板 | 571 |
| 老城厢坡屋顶 | 370 |
| 路灯实例 | 1388 |
| 灌木实例 | 1346 |
| 地标网格 / Draw Call | 12 / 12，烟囱 165 m |
| 正俯视 Draw Call（含阴影/水域反射） | 3203 |
| 总览全景 Draw Call | 3155 |
| 控制台错误 / 页面异常 | 0 / 0 |

## 穿模审计

```bash
node tools/puxi-audit.mjs
# 新增道路 9 条；问题 0 项。既有占位体 53 栋。
```

审计内容：新增道路（采样中心线 ± 半宽）与既有 74 栋建筑 AABB、黄浦江/苏州河水域、边界、
南浦大桥浦西螺旋引桥环形投影；地标保护盒与既有建筑。0 项问题。

## 复现

```bash
npm run dev -- --host 127.0.0.1 --port 5199
node tools/shot.mjs "http://127.0.0.1:5199/bund.html" out.png top day 3000
node tools/shot.mjs "http://127.0.0.1:5199/bund.html" out.png panorama day 3000 "" "250,420,2400,20,30,1400"
```

`tools/shot.mjs` 为本次验证用的无头截图脚本（Windows Chrome 路径写死），不属于页面运行时代码。
