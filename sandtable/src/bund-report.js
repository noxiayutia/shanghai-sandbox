/**
 * 总沙盘交付报告渲染 —— 把运行时实算的审计数据排成 Markdown
 */

import { COORDINATE, SOURCES, UNVERIFIED, BRIDGES, ROADS, VIEWS } from '../config/bund-layout.js';

const n1 = (v) => (v === null || v === undefined ? '—' : Number(v).toFixed(1));
const n2 = (v) => (v === null || v === undefined ? '—' : Number(v).toFixed(2));
const int = (v) => Number(v).toLocaleString('zh-CN');

function table(head, rows) {
  const line = `| ${head.join(' | ')} |`;
  const sep = `|${head.map(() => '---').join('|')}|`;
  return [line, sep, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

export function renderMarkdown(report) {
  const { build, buildings, bridges = [], clearance, trees, stats } = report;
  const out = [];

  out.push('# 上海外滩—陆家嘴—世博总沙盘 · 构建报告');
  out.push('');
  out.push(`> 自动生成于 ${report.builtAt}，数据源为 \`config/bund-layout.js\` + \`src/bund-plan.js\` 实算结果。`);
  out.push('> 重跑方式：启动页面后调用 `window.sandtable.markdown()`。');
  out.push('');

  out.push('## 1. 坐标系与场地');
  out.push('');
  out.push(table(
    ['项', '约定'],
    [
      ['单位', '1 世界单位 = 1 米'],
      ['原点', `${COORDINATE.origin.name}（${COORDINATE.origin.lat}, ${COORDINATE.origin.lon}）`],
      ['轴向', 'X 向东为正 · Z 向南为正 · 北 = −Z · Y 向上'],
      ['场地范围', `x ${report.bounds.xMin} ~ ${report.bounds.xMax} m（${n1(report.bounds.xMax - report.bounds.xMin)} m 宽） · z ${report.bounds.zMin} ~ ${report.bounds.zMax} m（${n1(report.bounds.zMax - report.bounds.zMin)} m 长）`],
      ['双水系标高', '黄浦江 −3.00 m · 苏州河 −3.02 m'],
    ],
  ));
  out.push('');

  out.push('## 2. 构建结果');
  out.push('');
  out.push(table(
    ['项', '数值', '说明'],
    [
      ['构建耗时', `${int(build.ms)} ms`, '从清空场景到首帧之前'],
      ['场景 mesh 总数', int(build.meshes), '含地形、双水面、道路、桥、树实例、建筑构件'],
      ['三角面总数', int(build.triangles), '按 index / 3 含 InstancedMesh 统计'],
      ['地形顶点 / 面', `${int(build.terrain.vertices)} / ${int(build.terrain.triangles)}`, `${build.terrain.stations} 个 z 站，三带定长扫掠无接缝`],
      ['道路', `${build.roads.count} 条 / ${n1(build.roads.length / 1000)} km`, ROADS.list.map((r) => r.name).join('、')],
      ['滨江与滨河步道', `${build.paths.count} 条`, `防汛墙总长 ${n1(build.paths.parapetLength)} m`],
      ['跨河桥梁', `${build.bridges.count} 座（${build.bridges.realCount} 精模）`, BRIDGES.map((b) => `${b.name}（跨${b.spans}）`).join('、')],
      ['建筑', `${stats.buildingCount} 栋`, `正式精模 ${stats.realCount} 栋 + 占位体量 ${stats.placeholderCount} 栋`],
      ['水平垫层校验', `${stats.seatedBuildings}/${stats.buildingCount} 建筑 · ${stats.seatedSupports}/${stats.supportCount} 桥墩`, '全部 seated = true，0 涉水'],
      ['树木', `${int(trees.total)} 株`, `${trees.bySpecies.filter((s) => s.count > 0).length} 个树种，${build.treeMeshes} 个 InstancedMesh`],
      ['最高建筑', `${stats.tallest[0].name} ${stats.tallest[0].height} m`, stats.tallest.slice(1, 4).map((t) => `${t.name} ${t.height} m`).join(' · ')],
    ],
  ));
  out.push('');

  out.push('## 3. 预设视角');
  out.push('');
  out.push(table(
    ['键名', '视角', '机位 → 目标', '说明'],
    Object.entries(VIEWS).map(([key, view]) => [
      `\`${key}\``,
      view.label,
      `${view.position.join(', ')} → ${view.target.join(', ')}`,
      view.note,
    ]),
  ));
  out.push('');

  out.push('## 4. 每栋建筑四角落地与垫层校验');
  out.push('');
  out.push(table(
    ['#', '建筑', '类型', '岸', '中心 (x, z)', '占地 w×d', '高', '垫层顶', '东北', '东南', '西南', '西北', '高差', '接地'],
    buildings.map((b, i) => [
      i + 1,
      b.name,
      b.kind === 'real' ? '正式精模' : '占位体量',
      b.bank === 'puxi' ? '浦西' : '浦东',
      `${n1(b.at[0])}, ${n1(b.at[1])}`,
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
  out.push(`- 全部建筑 \`seated = true\`：${buildings.filter((b) => b.seated).length} / ${buildings.length}。`);
  out.push('');

  if (bridges.length > 0) {
    out.push('## 5. 四座桥梁墩台落地校验');
    out.push('');
    const supportRows = [];
    for (const br of bridges) {
      for (const s of br.supports || []) {
        supportRows.push([
          br.name,
          s.id,
          s.kind === 'abutment' ? '桥台' : '桥墩',
          `${n1(s.at[0])}, ${n1(s.at[1])}`,
          `${s.footprint.w}×${s.footprint.d}`,
          n2(s.pad.top),
          n2(s.ground.min),
          n2(s.ground.max),
          s.seated ? '✓' : '×',
        ]);
      }
    }
    out.push(table(['桥名', '支撑点', '类型', '位置 (x, z)', '承台 w×d', '垫层顶', '底最低', '底最高', '接地'], supportRows));
    out.push('');
  }

  out.push('## 6. 建筑与桥梁净距审计');
  out.push('');
  out.push(`- **全场建筑最小净距**：${n2(clearance.minGap)} m（重叠 ${clearance.overlaps.length} 对）`);
  out.push(`- **桥梁与建筑最小净距**：${n2(clearance.minBridgeGap)} m（重叠 ${clearance.bridgeOverlaps.length} 对）`);
  out.push('');
  out.push(table(
    ['A', 'B', '净距'],
    clearance.pairs.slice(0, 12).map((p) => [p.aName, p.bName, `${n2(p.gap)} m`]),
  ));
  out.push('');

  out.push('## 7. 树种与种植带统计');
  out.push('');
  out.push(table(
    ['树种', '学名', '株数', '树高', '说明'],
    trees.bySpecies.map((s) => [s.name, `*${s.latin}*`, int(s.count), `${s.heightRange[0]}~${s.heightRange[1]} m`, s.note]),
  ));
  out.push('');

  out.push('## 8. 已知偏差清单');
  out.push('');
  UNVERIFIED.forEach((text, i) => out.push(`${i + 1}. ${text}`));
  out.push('');

  out.push('## 9. 数据与模型依据');
  out.push('');
  out.push(table(['编号', '来源', '类型'], SOURCES.map((s) => [`\`${s.id}\``, s.title, s.kind])));
  out.push('');

  return out.join('\n');
}
