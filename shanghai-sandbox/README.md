# 上海精细化建筑单体库 · shanghai-sandbox

> 从主工程 `../sandtable` 里把**已经做过精细化**的建筑与桥梁挑出来，按「一栋一个模型文件、一栋一个预览页」重组成一个可以单独交付的单体库；参考图从 `../references` 按建筑归位。
> 全部几何仍由 JS 程序化生成，**1 世界单位 = 1 米**，坐标与主沙盘完全同源，随时可以整栋并回去。

---

## 0. 先回答：哪些是「做过精细化的」

主工程 `sandtable` 里一共有 **78 栋建筑 + 4 座跨河桥**，但两者的精细化程度差着量级：

| 类别 | 数量 | 判定依据 | 本库是否收录 |
| --- | --- | --- | --- |
| **精模建筑 / 桥梁** | 21 栋 + 4 座 | `models/` 下有独立几何工厂文件，并在 `config/bund-layout.js` 的 `REAL_MODELS` / `BRIDGES` 里以 `factory` 注册；文件头写明参照的实拍/多视图，主体不是盒子 | 见下方两表 |
| **占位体量** | 72 栋（含 24 栋纯肌理填充） | 只有 `PLACEHOLDERS` 里的位置 / 朝向 / 占地 / 高度四要素，几何是一段程序化立面贴图的 box | ❌ 未精细化，不收录 |

也就是说：**「做过精细化」= 有独立精模工厂，而不是占位体**。在这一层里再按「有没有参考图可对照」筛一遍，得到本库收录的 12 项。

### 1.1 已收录：12 项（有精模 + `references/` 里有对应参考图）

| # | 建筑 / 桥梁 | 年代 | 高 m | 占地 m | 精度 | 模型文件 | 参考图来源 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 上海海关大楼 | 1927 | 81.5 | 58 × 36 | **精修 A** | `customs-house.js` | `01_puxi_bund_buildings/13_海关大楼` |
| 2 | 汇丰银行大楼 | 1923 | 64.1 | 74 × 50 | 精模 B | `hsbc-building.js` | `01_puxi_bund_buildings/12_汇丰银行大楼` |
| 3 | 沙逊大厦（和平饭店北楼） | 1929 | 76.2 | 58 × 84 | 精模 B | `peace-hotel.js` | `01_puxi_bund_buildings/20_沙逊大厦` |
| 4 | 上海大厦（原百老汇大厦） | 1934 | 78 | 64 × 42 | 精模 B | `broadway-mansions.js` | `02_waterfront_promenade/06_外白渡桥/03_detail` |
| 5 | 上海市人民英雄纪念塔 | 1994 | 60 | 36 × 36 | 精模 B | `peoples-heroes-monument.js` | `02_waterfront_promenade/05_人民英雄纪念塔` |
| 6 | 外白渡桥 | 1908 | 8.4 | 18.4 × 106.7 | 精模 B | `waibaidu-bridge.js` | `02_waterfront_promenade/06_外白渡桥` |
| 7 | 东方明珠广播电视塔 | 1994 | 468 | 80 × 80 | **精修 A** | `oriental-pearl-tower.js` | `03_pudong_lujiazui_skyline/01_东方明珠` |
| 8 | 金茂大厦 | 1999 | 421 | 54 × 54 | 精模 B | `jin-mao-tower.js` | `03_pudong_lujiazui_skyline/02_金茂大厦` |
| 9 | 上海环球金融中心 | 2008 | 492 | 58 × 58 | 精模 B | `swfc.js` | `03_pudong_lujiazui_skyline/03_SWFC` |
| 10 | 上海中心大厦 | 2015 | 632 | 82 × 82 | **精修 A** | `shanghai-tower.js` | `03_pudong_lujiazui_skyline/04_上海中心` |
| 11 | 中华艺术宫（原中国馆） | 2010 | 68.8 | 156 × 165 | **精修 A** | `china-art-palace.js` | `03_pudong_lujiazui_skyline/06_梅赛德斯、中华文化馆` |
| 12 | 梅赛德斯-奔驰文化中心 | 2010 | 35.1 | 300 × 235 | **精修 A** | `mercedes-benz-arena.js` | `03_pudong_lujiazui_skyline/06_梅赛德斯、中华文化馆` |

> **A 精修级**：多视图精修 + 程序化 PBR 材质套件（1000～1600 行参数化几何，含 InstancedMesh 与三态灯光语义）。
> **B 精模级**：对照实拍 / 真实尺度做的合批精模（标志性轮廓、主要构件齐全，按材质合批 ≤ 10～16 mesh）。

### 1.2 未收录：13 项（是精模，但 `references/` 里没有该建筑的专门参考图）

| 建筑 / 桥梁 | 模型文件 | 缺图情况 |
| --- | --- | --- |
| 上海邮政总局 | `post-office.js` | 无专门图（`02` 里四川路桥照片边缘可见，不够建模用） |
| 浦江饭店（原礼查饭店） | `astor-house.js` | 同上 |
| 俄罗斯领事馆 | `russian-consulate.js` | 仅 `06_外白渡桥/01_overview` 左侧远景 |
| 河滨大楼 | `embankment-building.js` | 无 |
| 震旦国际大楼 | `aurora-plaza.js` | 无 |
| 花旗集团大厦 | `citigroup-tower.js` | 无 |
| 东方汇经中心 | `exchange-plaza.js` | 无 |
| 上海国金中心双子塔 | `ifc-towers.js` | 无 |
| 上海国际会议中心 | `convention-center.js` | 无 |
| 上海海洋水族馆 | `ocean-aquarium.js` | 无 |
| 南浦大桥 | `nanpu-bridge.js` | 无（`05_陆家嘴滨江天际线全景` 为空目录） |
| 乍浦路桥 | `zhapu-bridge.js` | 无 |
| 四川路桥 | `sichuan-bridge.js` | 无 |

这 13 项可以直接沿用本库的目录规范补进来：往 `config/shanghai-layout.js` 的 `PAVILIONS` 加一条、往 `models/` 放文件、`src/` 加一个三行入口、根目录加一个 html 即可。

> 另：`references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline/` 是空目录，原本预留给整段天际线对照图，目前没有内容。

---

## 1. 目录结构

对照你给的长沙样例，一一对位（没有严格照搬，页面数量按实际建筑数来）：

```text
shanghai-sandbox/
├── index.html                 # 总览页（12 张卡片，封面直接用参考图）
├── customs.html               # 上海海关大楼
├── hsbc.html                  # 汇丰银行大楼
├── peace.html                 # 沙逊大厦（和平饭店北楼）
├── broadway.html              # 上海大厦
├── monument.html              # 上海市人民英雄纪念塔
├── waibaidu.html              # 外白渡桥
├── oriental-pearl.html        # 东方明珠广播电视塔
├── jin-mao.html               # 金茂大厦
├── swfc.html                  # 上海环球金融中心
├── shanghai-tower.html        # 上海中心大厦
├── art-palace.html            # 中华艺术宫
├── arena.html                 # 梅赛德斯-奔驰文化中心        # 共 13 个预览页
├── package.json
├── vite.config.js             # 多页输入，一页一个 html 入口
├── config/
│   └── shanghai-layout.js     # ★ 全部布局数字（摆位 / 占地 / 高度 / 四组视角）
├── models/                    # ★ 每栋楼一个文件，纯几何工厂
│   ├── customs-house.js
│   ├── hsbc-building.js
│   ├── peace-hotel.js
│   ├── broadway-mansions.js
│   ├── peoples-heroes-monument.js
│   ├── waibaidu-bridge.js
│   ├── oriental-pearl-tower.js
│   ├── jin-mao-tower.js
│   ├── swfc.js
│   ├── shanghai-tower.js
│   ├── china-art-palace.js
│   ├── mercedes-benz-arena.js
│   └── merge-by-material.js   # 按材质合批工具（模型共用）
├── src/                       # 每个页面一个入口
│   ├── pavilion-viewer.js     # 通用单体预览器（渲染器 / 灯光 / 视角缓动 / 接地）
│   ├── pavilion.css
│   ├── index-main.js          # 总览页（读 config + references/manifest.json 生成卡片）
│   ├── index.css
│   └── *-main.js              # 12 个页面入口，每个三行：import 工厂 → mountPavilion
├── screenshots/               # 交付截图（00-index 总览 + 每栋 正面 / 斜俯视，1600×1000）
├── references/                # 参考图，按建筑归位：12 栋共 30 张 + 全场总布局 3 张
│   ├── manifest.json          # 参考图清单（来源目录 / 文件 / 体积）
│   ├── 00_site/               # 全场总布局 3 张（俯瞰 / 全景 / 楼宇图例）
│   ├── customs/ hsbc/ peace/ broadway/ monument/ waibaidu/
│   └── oriental-pearl/ jin-mao/ swfc/ shanghai-tower/ art-palace/ arena/
└── tools/
    └── copy-references.mjs     # 构建后把 references/ 搬进 dist/
```

---

## 2. 怎么跑

```bash
npm install          # 依赖只有 three + vite
npm run dev          # http://127.0.0.1:5174/index.html
npm run build        # 产出 dist/（13 个 html + references 参考图）
npm run preview      # 预构建的静态预览
```

预览页支持 `?view=front|side|iso|top` 直接指定初始视角，截图脚本与外部深链都用它，例如：

```text
http://127.0.0.1:5174/shanghai-tower.html?view=iso
```

### 2.1 要发给别人看（离线单文件版）

```bash
node tools/build-offline.mjs      # 产出 dist-offline/：13 个自包含 HTML（three 与几何全部内联）
```

- 产物：`dist-offline/`，每个页面 0.5～0.6 MB，**双击即开**，不需要服务器、不需要联网、不需要装依赖。
- 打包分享：把 `dist-offline/` 整个文件夹压缩发出即可（内含 `references/` 供总览页当封面，`HOW-TO-OPEN.txt` 给对方看）。
- 只想发一栋楼：直接发单个 `customs.html` 这类文件就行，3D 页不依赖任何外部资源。

页面交互：左键旋转 / 滚轮缩放 / 右键平移；键盘 `1` `2` `3` `4` 切换正视、侧视、斜俯视、顶视。控制台暴露 `window.pavilion`（`spec`、`getBounds()`、`setView()`、`getCameraState()`）。

---

## 3. 四条工程约定（沿用主工程，不能破）

1. **模型文件不碰场景**：`models/*.js` 只产 `THREE.Group` 几何，不含相机、灯光、地面、控制器。
2. **每个页面自带入口**：`src/*-main.js` 独立挂载，互不共享状态；共用的只有 `pavilion-viewer.js`。
3. **数字只认 config**：摆位、占地、高度、四组预览视角全部在 `config/shanghai-layout.js`，页面与模型里不允许出现坐标魔法数。
4. **尺度只认 SPEC**：每个模型文件顶部导出 `*_SPEC`（如 `CUSTOMS_SPEC`、`NANPU_BRIDGE_SPEC`），改比例只改常量。

预览器的接地处理也刻意做成「不造地貌」：地面是一块只吃阴影的透明板（`ShadowMaterial`），加一圈浅渐变接触阴影和一小片尺度网格——既不出现地平线切开建筑，也不会让建筑看着悬空。

---

## 4. 和主工程的关系

- 本库的 12 个模型文件是 `../sandtable/models/` 的**逐字节拷贝**，没有改过一行几何。主工程继续演进时，直接覆盖同名文件即可。
- `at` / `yawDeg` / `footprint` / `height` 与 `../sandtable/config/bund-layout.js` 的 `REAL_MODELS` / `BRIDGES` 完全一致，因此任何一栋都能按原坐标并回 2400 × 7550 m 的总沙盘。
- 主工程的 72 栋占位体量、地形水系、道路、树木、桥梁引桥、灯光预设、审计报告都不在本库范围内——本库只负责「单栋看清」。
