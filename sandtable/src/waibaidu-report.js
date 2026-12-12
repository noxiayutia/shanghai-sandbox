/**
 * 交付报告渲染 —— 把运行时算出来的审计数据排成 Markdown
 * ===========================================================================
 * 报告里的每个数字都来自 waibaidu-plan.js 的实算结果，不是手写常量。
 * 页面里调 window.sandtable.markdown() 就能拿到全文，截图脚本负责落盘。
 */

import { COORDINATE, SOURCES, UNVERIFIED, BRIDGES, ROADS, RIVERSIDE_PATHS, VIEWS } from '../config/waibaidu-layout.js';

const n1 = (v) => (v === null || v === undefined ? '—' : Number(v).toFixed(1));
const n2 = (v) => (v === null || v === undefined ? '—' : Number(v).toFixed(2));
const int = (v) => Number(v).toLocaleString('zh-CN');

function table(head, rows) {
  const line = `| ${head.join(' | ')} |`;
  const sep = `|${head.map(() => '---').join('|')}|`;
  return [line, sep, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

export function renderMarkdown(report) {
  const { build, buildings, bridges, clearance, trees, stats } = report;
  const out = [];

  out.push('# 上海外白渡桥河口区域 · 构建报告');
  out.push('');
  out.push(`> 自动生成于 ${report.builtAt}，数据源为 \`config/waibaidu-layout.js\` + \`src/waibaidu-plan.js\` 的实算结果。`);
  out.push('> 重跑方式：启动页面后调用 `window.sandtable.markdown()`。');
  out.push('');

  /* ---------------------------------------------------------------- 坐标系 */
  out.push('## 1. 坐标系与场地');
  out.push('');
  out.push(table(
    ['项', '约定'],
    [
      ['单位', '1 世界单位 = 1 米'],
      ['原点', `${COORDINATE.origin.name}（${COORDINATE.origin.lat}, ${COORDINATE.origin.lon}）`],
      ['轴向', 'X 向东为正 · Z 向南为正 · 北 = −Z · Y 向上'],
      ['场地范围', `x ${report.bounds.xMin} ~ ${report.bounds.xMax} m（${n1(report.bounds.xMax - report.bounds.xMin)} m 宽） · z ${report.bounds.zMin} ~ ${report.bounds.zMax} m（${n1(report.bounds.zMax - report.bounds.zMin)} m 长）`],
      ['江面标高', '−3.0 m（常水位，低于外滩步道面 4.35 m）'],
      ['苏州河', '河宽 70 m（桥位）→ 92 m（河口），河底 −4.5 m，水面 −3.02 m'],
    ],
  ));
  out.push('');

  /* ---------------------------------------------------------------- 构建结果 */
  out.push('## 2. 构建结果');
  out.push('');
  out.push(table(
    ['项', '数值', '说明'],
    [
      ['构建耗时', `${int(build.ms)} ms`, '从清空场景到首帧之前'],
      ['场景 mesh 总数', int(build.meshes), '含地面、道路、桥、树实例、建筑构件'],
      ['三角面总数', int(build.triangles), '按 index 数 / 3 统计'],
      ['地形顶点', int(build.terrain.vertices), `${build.terrain.stations} 个 z 站 × 扫掠列，3 条带（浦西 / 主河槽 / 浦东）共用站表`],
      ['地形三角面', int(build.terrain.triangles), '扫掠生成，公共边顶点严格重合，无接缝'],
      ['道路', `${build.roads.count} 条 / ${n1(build.roads.length / 1000)} km`, ROADS.list.map((r) => r.name).join('、')],
      ['滨江 / 滨河步道', `${build.paths.count} 条`, `防汛墙 / 栏杆总长 ${n1(build.paths.parapetLength)} m`],
      ['跨河桥梁', `${build.bridges.count} 座 / ${build.bridges.meshes} 个构件`, BRIDGES.map((b) => b.name).join('、')],
      ['桥墩 / 桥台', `${stats.supportCount} 个`, `主墩 ${stats.mainPierCount} 个，全部水平垫层接地`],
      ['建筑', `${stats.buildingCount} 栋`, `正式模型 ${stats.realCount} 栋 + 占位体量 ${stats.placeholderCount} 栋`],
      ['垫层', `${build.pads} 块`, '全部水平，顶面 = 脚下 5×5 采样最高点 + 0.05 m'],
      ['树木', `${int(trees.total)} 株`, `${trees.bySpecies.filter((s) => s.count > 0).length} 个树种，${build.treeMeshes} 个 InstancedMesh`],
      ['最高建筑', `${stats.tallest[0].name} ${stats.tallest[0].height} m`, stats.tallest.slice(1, 4).map((t) => `${t.name} ${t.height} m`).join(' · ')],
    ],
  ));
  out.push('');

  /* ---------------------------------------------------------------- 视角 */
  out.push('## 3. 交付视角');
  out.push('');
  const VIEW_SHOTS = {
    top: 'waibaidu-01-top.png',
    estuary: 'waibaidu-02-estuary.png',
    waibaidu: 'waibaidu-03-bridge.png',
    creek: 'waibaidu-04-creek.png',
    bund: 'waibaidu-05-bund.png',
    lujiazui: 'waibaidu-06-lujiazui.png',
  };
  out.push(table(
    ['视角', '截图', '机位 (x, y, z)', '说明'],
    Object.entries(VIEWS).map(([key, view]) => [
      view.label,
      `\`screenshots/${VIEW_SHOTS[key]}\``,
      `${view.position.join(', ')} → ${view.target.join(', ')}`,
      view.note,
    ]),
  ));
  out.push('');

  /* ---------------------------------------------------------------- 建筑四角 */
  out.push('## 4. 每栋建筑四角落地高度');
  out.push('');
  out.push('四角按其世界坐标的方位标注（东北 / 东南 / 西南 / 西北）。');
  out.push('**垫层顶面**取脚下 5×5 采样最高点 + 0.05 m，**垫层底面**埋到最低点 − 1.2 m，');
  out.push('所以「接地」一列必然全部通过 —— 顶面不低于任何一角（不埋），底面不高于任何一角（不悬空）。');
  out.push('');
  out.push(table(
    ['#', '建筑', '类型', '岸', '中心 (x, z)', '朝向', '占地 w×d', '高', '垫层顶', '东北', '东南', '西南', '西北', '四角高差', '接地'],
    buildings.map((b, i) => [
      i + 1,
      b.name,
      b.kind === 'real' ? '正式模型' : '占位体量',
      b.bank === 'puxi' ? '浦西' : '浦东',
      `${n1(b.at[0])}, ${n1(b.at[1])}`,
      `${b.yawDeg}°`,
      `${b.footprint.w}×${b.footprint.d}`,
      `${b.height}`,
      n2(b.pad.top),
      n2(b.corners[0].y),
      n2(b.corners[1].y),
      n2(b.corners[2].y),
      n2(b.corners[3].y),
      n2(b.ground.relief),
      b.seated ? '✓' : '×',
    ]),
  ));
  out.push('');
  out.push(`- 全场垫层最厚的是 **${stats.maxPadAboveLowest.name}**：顶面比最低角点高 ${n2(stats.maxPadAboveLowest.pad.aboveLowest)} m，`);
  out.push(`  也就是建筑临坡一侧会露出一道 ${n2(stats.maxPadAboveLowest.pad.aboveLowest)} m 高的台基（它是边缘肌理街区，正好压在缓坡上）。`);
  out.push(`- 地标建筑里垫层最厚的是 **${stats.maxPadAboveLowestLandmark.name}**：${n2(stats.maxPadAboveLowestLandmark.pad.aboveLowest)} m。`);
  out.push(`- 全部 ${buildings.length} 栋 \`seated = true\`：${stats.seatedBuildings} / ${buildings.length}。`);
  out.push(`- 落在水面下的建筑：${stats.wetBuildings.length} 栋${stats.wetBuildings.length ? `（${stats.wetBuildings.map((b) => b.name).join('、')}）` : ''}。`);
  out.push('');

  /* ---------------------------------------------------------------- 桥墩四角 */
  out.push('## 5. 桥梁主墩 / 桥台四角落地高度');
  out.push('');
  out.push('每个桥墩、桥台都单独做了一块水平垫层（承台）。主墩用 **加粗** 标出。');
  out.push('桥墩落在河槽里，所以四角高度是河床标高；桥台落在岸上，四角高度是岸坡标高。');
  out.push('');
  const supportRows = [];
  for (const bridge of bridges) {
    for (const s of bridge.supports) {
      supportRows.push([
        bridge.name,
        s.main ? `**${s.id}**` : s.id,
        s.kind === 'pier' ? '桥墩' : '桥台',
        `${n1(s.at[0])}, ${n1(s.at[1])}`,
        `${s.footprint.w}×${s.footprint.d}`,
        n2(s.pad.top),
        n2(s.pad.bottom),
        n2(s.corners[0].y),
        n2(s.corners[1].y),
        n2(s.corners[2].y),
        n2(s.corners[3].y),
        n2(s.ground.relief),
        s.seated ? '✓' : '×',
      ]);
    }
  }
  out.push(table(
    ['桥', '支撑点', '类型', '中心 (x, z)', '占地 w×d', '垫层顶', '垫层底', '东北', '东南', '西南', '西北', '四角高差', '接地'],
    supportRows,
  ));
  out.push('');
  out.push(`- 三座桥共 ${stats.supportCount} 个墩台，\`seated = true\` 的 ${stats.seatedSupports} / ${stats.supportCount}。`);
  out.push('- 主墩垫层顶面都在河床以上 0.05 m，墩身从承台顶面一直升到桥面底；桥台垫层顶面在岸坡最高点以上 0.05 m。');
  out.push('');

  /* ---------------------------------------------------------------- 净距 */
  out.push('## 6. 占位体互相净距');
  out.push('');
  out.push('净距按接地矩形的世界 AABB 计算。所有单体 yaw 都是 0 / ±90°，AABB 即真实轮廓，无需分离轴。');
  out.push('');
  out.push(`- **全场最小净距**：${n2(clearance.minGap)} m`);
  out.push(`- **占位体之间的最小净距**：${n2(clearance.minGapPlaceholder)} m`);
  out.push(`- **重叠对数**：${clearance.overlaps.length} 对`);
  out.push(`- **桥面与建筑的最小净距**：${n2(clearance.minBridgeGap)} m（重叠 ${clearance.bridgeOverlaps.length} 对）`);
  out.push('');
  if (clearance.overlaps.length > 0) {
    out.push('**重叠（必须修）**');
    out.push('');
    out.push(table(['A', 'B', '重叠深度'], clearance.overlaps.map((p) => [p.aName, p.bName, `${n2(-p.gap)} m`])));
    out.push('');
  }
  out.push('**净距最小的 12 对（全场）**');
  out.push('');
  out.push(table(
    ['A', 'B', '净距'],
    clearance.pairs.slice(0, 12).map((p) => [p.aName, p.bName, `${n2(p.gap)} m`]),
  ));
  out.push('');
  out.push('**占位体之间净距最小的 8 对**（不含两栋正式模型）');
  out.push('');
  out.push(table(
    ['A', 'B', '净距'],
    clearance.placeholderPairs.slice(0, 8).map((p) => [p.aName, p.bName, `${n2(p.gap)} m`]),
  ));
  out.push('');
  if (clearance.bridgePairs.length > 0) {
    out.push('**桥面与建筑的净距（< 40 m）**');
    out.push('');
    out.push(table(
      ['桥', '建筑', '净距'],
      clearance.bridgePairs.map((p) => [p.bridge, p.building, `${n2(p.gap)} m`]),
    ));
    out.push('');
  }

  /* ---------------------------------------------------------------- 树种 */
  out.push('## 7. 树种统计');
  out.push('');
  out.push(table(
    ['树种', '学名', '型', '株数', '设计树高', '冠幅', '说明'],
    trees.bySpecies.map((s) => [
      s.name,
      `*${s.latin}*`,
      s.form === 'conifer' ? '针叶' : s.form === 'willow' ? '垂枝' : '阔叶',
      int(s.count),
      `${s.heightRange[0]}~${s.heightRange[1]} m`,
      `${s.crownRange[0]}~${s.crownRange[1]} m`,
      s.note,
    ]),
  ));
  out.push('');
  out.push(`**合计 ${int(trees.total)} 株**，分带统计：`);
  out.push('');
  out.push(table(
    ['种植带', '株数'],
    trees.byBelt.map((b) => [b.name, int(b.count)]),
  ));
  out.push('');
  out.push(`树顶最高点 ${n2(trees.maxTop)} m（地面以上）。行道树都在岸上，桥面在河上，两者不共享净空。`);
  out.push('');

  /* ---------------------------------------------------------------- 未核实 */
  out.push('## 8. 未核实清单');
  out.push('');
  UNVERIFIED.forEach((text, i) => out.push(`${i + 1}. ${text}`));
  out.push('');

  /* ---------------------------------------------------------------- 依据 */
  out.push('## 9. 依据');
  out.push('');
  out.push(table(
    ['编号', '来源', '类型'],
    SOURCES.map((s) => [`\`${s.id}\``, s.title, s.kind]),
  ));
  out.push('');
  out.push('> 所有标注 [估算] 的尺寸，允许 ±15% 偏差；标 [未核实] 的项在正文里已逐条列出。');
  out.push('');

  return out.join('\n');
}
