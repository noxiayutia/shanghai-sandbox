# 上海外滩 3D 空间布局与几何真值说明（`bund_layout.json`）

本文件说明 [bund_layout.json](file:///D:/shanghai-sandbox/bund_layout.json) 的坐标系定义、高度核对依据与 `Three.js` 几何拉伸用法。所有矢量轮廓均来自 **OpenStreetMap 官方数据库（WGS-84）**，并与 [references/INDEX.md](file:///D:/shanghai-sandbox/references/INDEX.md) 逐栋绑定。

## 一、坐标系与 Three.js 拉伸规范

- **坐标系**：Three.js Right-Handed Y-Up Metric（单位：`meters`）
- **场景原点 `(0, 0, 0)`**：`lat=31.2393, lon=121.486`（中山东一路亲水平台中段，近陈毅广场）
- **轴向定义**：`+X` 向东（浦东陆家嘴）、`-Z` 向北（外白渡桥）、`+Z` 向南（外滩1号）、`+Y` 向上（建筑高度）

### Three.js 无镜像拉伸标准代码（直接适用于 `footprint` 与 `holes`）

```js
import * as THREE from 'three';

function createBuildingMesh(footprint, holes = [], height = 20, material) {
  const shape = new THREE.Shape();
  footprint.forEach(([x, z], idx) => {
    // 注意使用 -z 配合 rotateX(-Math.PI / 2)，使最终顶点精确落在世界 (x, y, z)
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();

  for (const hole of holes) {
    const path = new THREE.Path();
    hole.forEach(([x, z], idx) => {
      if (idx === 0) path.moveTo(x, -z);
      else path.lineTo(x, -z);
    });
    path.closePath();
    shape.holes.push(path);
  }

  const geom = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geom.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geom, material);
}
```

---

## 二、浦西万国建筑群 24 栋真值表（南 → 北）

> 高度字段说明：`measured` 表示有明确文献或文保实测高度记录；`architectural_estimate` 表示根据上海市优秀历史建筑层数、历史建筑典型层高（约 4.2m–5.5m）及立面照片比例核对估算。

| # | 门牌号 | 建筑名称 | 分级 | 层数 | 檐口高 (m) | 总高 (m) | 高度来源 | OBB 尺寸 W×D (m) | 屋顶/立面核心特征 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | 中山东一路1号 | **亚细亚大楼** | `hero` | 8 | 31.0 | 34.0 | 层高与立面核估 | 40.31×39.68 | 南东转角双穹顶花瓶栏杆与巴洛克山花 |
| 02 | 中山东一路2号 | **上海总会大楼（外滩华尔道夫）** | `hero` | 5 | 24.5 | 30.5 | 层高与立面核估 | 55.65×36.72 | 南北对称爱奥尼双柱廊与两座穹顶塔亭 |
| 03 | 中山东一路3号 | **有利大楼（外滩三号）** | `hero` | 6 | 28.0 | 36.5 | 层高与立面核估 | 72.48×30.85 | 东北角巴洛克八角钟亭穹顶 |
| 04 | 中山东一路5号 | **日清大楼** | `standard` | 6 | 25.5 | 27.0 | 层高与立面核估 | 61.29×25.12 | 挑檐与凹凸石雕窗框 |
| 05 | 中山东一路6号 | **中国通商银行大楼** | `standard` | 4 | 16.5 | 20.5 | 层高与立面核估 | 38.95×38.06 | 立面三座尖顶山墙与尖券窗 |
| 06 | 中山东一路7号 | **大北电报公司大楼** | `standard` | 4 | 19.0 | 23.0 | 层高与立面核估 | 29.29×24.04 | 屋顶两侧法式孟莎双穹顶 |
| 07 | 中山东一路9号 | **轮船招商局大楼** | `standard` | 3 | 15.0 | 17.5 | 实测文献 | 29.75×18.6 | 三层红砖拱廊与人字坡屋顶 |
| 08 | 中山东一路10-12号 | **汇丰银行大楼（浦发银行）** | `hero` | 7 | 35.0 | 52.0 | 层高与立面核估 | 88.53×63.54 | 中央罗马式钢架大穹顶与东西对称翼楼 |
| 09 | 中山东一路13号 | **上海海关大楼** | `hero` | 8 | 36.2 | 79.2 | 实测文献 | 36.34×23.41 | 东侧多立克柱廊与高耸四面大钟楼（总高79.2m） |
| 10 | 中山东一路14号 | **交通银行上海分行大楼** | `standard` | 6 | 28.0 | 32.0 | 层高与立面核估 | 60.76×28.27 | 中央逐级退台立面与竖向线条 |
| 11 | 中山东一路15号 | **华俄道胜银行大楼** | `standard` | 3 | 18.5 | 20.0 | 层高与立面核估 | 42.53×34.7 | 立面双柱石雕人物拱窗 |
| 12 | 中山东一路16号 | **台湾银行大楼** | `standard` | 4 | 20.0 | 21.5 | 层高与立面核估 | 50.46×18.36 | 4根通高爱奥尼石柱立面 |
| 13 | 中山东一路17号 | **字林西报大楼（友邦大厦）** | `hero` | 9 | 39.0 | 45.0 | 层高与立面核估 | 53.23×17.26 | 顶部南北对称双巴洛克塔亭 |
| 14 | 中山东一路18号 | **麦加利银行大楼（外滩十八号）** | `standard` | 5 | 25.0 | 26.5 | 层高与立面核估 | 60.05×30.88 | 两根爱奥尼巨柱与铜门大门廊 |
| 15 | 中山东一路19号 | **汇中饭店（和平饭店南楼）** | `hero` | 6 | 30.0 | 34.5 | 层高与立面核估 | 27.57×90.69 | 红砖白石条带外墙与屋顶转角凉亭 |
| 16 | 中山东一路20号 | **沙逊大厦（和平饭店北楼）** | `hero` | 10 | 54.0 | 77.0 | 实测文献 | 141.46×74.87 | 标志性19米高墨绿色紫铜金字塔尖顶 |
| 17 | 中山东一路23号 | **中国银行大楼** | `hero` | 17 | 65.0 | 76.8 | 实测文献 | 28.0×20.12 | 退台塔楼与蓝色琉璃瓦四角攒尖顶（总高76.8m） |
| 18 | 中山东一路24号 | **横滨正金银行大楼** | `standard` | 6 | 26.0 | 28.0 | 层高与立面核估 | 72.02×44.29 | 4根爱奥尼通高立柱与人物石雕檐托 |
| 19 | 中山东一路26号 | **扬子大楼** | `standard` | 7 | 28.0 | 30.0 | 层高与立面核估 | 34.0×18.49 | 顶层高檐口与山花雕饰 |
| 20 | 中山东一路27号 | **怡和洋行大楼** | `standard` | 8 | 32.0 | 34.0 | 层高与立面核估 | 53.22×49.51 | 底层花岗岩半圆拱券与上部加建两层 |
| 21 | 中山东一路28号 | **格林邮船大楼** | `standard` | 7 | 27.5 | 33.5 | 实测文献 | 68.25×31.74 | 东南转角圆弧塔亭与穹顶 |
| 22 | 中山东一路29号 | **东方汇理银行大楼** | `standard` | 3 | 18.0 | 19.5 | 层高与立面核估 | 66.99×22.06 | 拱形窗与巴洛克雕饰女儿墙 |
| 23 | 中山东一路32号 | **上海半岛酒店** | `standard` | 13 | 40.0 | 52.0 | 层高与立面核估 | 60.91×32.27 | U形围合内庭院与阶梯退台塔楼 |
| 24 | 中山东一路33号 | **原英国驻沪总领事馆** | `standard` | 2 | 10.5 | 13.5 | 层高与立面核估 | 49.38×42.34 | 东向双层外廊拱券与四坡屋顶、大草坪 |

---

## 三、亲水平台与沿江地标断面参数

- **立体高程参考**（`waterfrontPromenade`）：
  - 黄浦江常水位：`y = -2.2m`
  - 中山东一路车行道：`y = 0.0m`
  - 亲水观景平台主步道：`y = +1.8m`（含双侧台阶/缓坡过渡）
  - 临江防汛墙（情人墙）顶：`y = +2.8m`
- **已收录 6 组地标坐标**：外滩气象信号台（48.8m）、外滩金融牛雕塑、外滩亲水观景大道（完整 Multipolygon）、陈毅广场及铜像、上海市人民英雄纪念塔（60.0m）、外白渡桥（跨度 104.8m，桥宽 18.3m）。

---

## 四、对岸浦东陆家嘴预留坐标基准（第二阶段扩展）

| 地标名称 | 中心坐标 `(x, z)` (m) | 核定高度 (m) | 对应预留目录 |
| --- | --- | --- | --- |
| **东方明珠广播电视塔** (Oriental Pearl Tower) | `(881.56, -287.57)` | 468.0 | `references/03_pudong_lujiazui_skyline/01_东方明珠_Oriental_Pearl_Tower` |
| **金茂大厦** (Jin Mao Tower) | `(1466.34, 227.21)` | 420.5 | `references/03_pudong_lujiazui_skyline/02_金茂大厦_Jin_Mao_Tower` |
| **上海环球金融中心** (Shanghai World Financial Center) | `(1621.9, 301.93)` | 492.0 | `references/03_pudong_lujiazui_skyline/03_上海环球金融中心_SWFC` |
| **上海中心大厦** (Shanghai Tower) | `(1453.44, 415.25)` | 632.0 | `references/03_pudong_lujiazui_skyline/04_上海中心大厦_Shanghai_Tower` |
| **上海国金中心二期** (Two IFC) | `(1123.13, 22.88)` | 259.9 | `references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline` |
| **上海国金中心一期（汇丰大厦）** (One IFC / HSBC Building) | `(1029.44, 79.44)` | 249.9 | `references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline` |
| **震旦国际大楼** (Aurora Plaza) | `(882.06, 306.42)` | 185.0 | `references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline` |
| **花旗集团大厦** (Citigroup Tower) | `(958.87, 357.97)` | 180.0 | `references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline` |
| **未来资产大厦** (Mirae Asset Tower) | `(923.04, 235.07)` | 180.0 | `references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline` |
| **正大广场** (Super Brand Mall) | `(836.93, 66.58)` | 48.0 | `references/03_pudong_lujiazui_skyline/05_陆家嘴滨江天际线全景_Lujiazui_Skyline` |
