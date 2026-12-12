/**
 * 上海海关大楼（原江海关大楼，中山东一路 13 号，1927）—— 实拍精修合批模型
 * ===========================================================================
 * 对照 references/01_puxi_bund_buildings/13_海关大楼_Customs_House/ 三张实拍精修：
 *   · 底层粗面花岗石水平凹槽分缝 + 4 根希腊凹槽多立克巨柱门廊 + 3 级贴地石踏步
 *   · 二层檐下门额题字「江海關」+ 窗台回纹石栏板
 *   · 三至六层 7 开间竖向贯通窗列（中央 5 开间 + 两翼各 1 开间）+ 绿铜色浮雕窗间板
 *   · 顶部深挑出双联牛腿托座大檐口 + 铸铁屋顶护栏
 *   · 退台七层阁楼 + 两座平顶切角角楼（三角山花拱窗与铁艺小阳台，非尖锥顶）
 *   · 钟楼两翼方柱墩 + 方形凹饰带 + 三道格栅竖缝 + 四面 Ø5.4m 放射纹毛玻璃大钟盘
 *     + 切角钟室横窗层 + 金色切角方亭冠 + 旗杆与红旗
 *   · 按材质 mergeGroupByMaterial 合批至 ≤ 16 mesh，严格保持 58 × 36 × 81.5 m 尺度
 *
 * 坐标约定：+Y 向上，正门朝局部 +Z，台基中心 (0, 0)，最低点 y = 0，1 单位 = 1 米。
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const CUSTOMS_SPEC = {
  /** [实测/布局对齐] 主立面面宽 58 m，与外滩建筑控制线及汇丰大楼衔接 */
  width: 58,
  /** [布局对齐] 建筑总进深 36 m，使正立面严格压齐外滩东侧控制线 x = +18 m */
  depth: 36,

  /** [实拍校准] 主入口贴近街面，仅 3 级低平花岗石踏步 */
  platformY: 0.72,
  steps: { count: 3, rise: 0.24, run: 0.52, width: 16.8 },

  /** [实拍校准] 底层粗面花岗石基座顶标高（含门廊多立克柱楣构） */
  baseTop: 10.6,
  /** [实拍校准] 二层过渡夹层顶标高（上方设回纹石栏板与重线脚） */
  mezzanineTop: 16.8,
  /** [实拍校准] 三至六层主立面顶标高（大挑檐下口） */
  bodyTop: 42.0,
  /** 主体三至六层 4 层竖向窗列 */
  shaftFloors: 4,
  /** 大檐口顶标高 */
  corniceTop: 45.6,
  /** 七层退台阁楼顶标高 */
  atticTop: 49.6,

  /** [实拍校准] 中央希腊多立克柱廊（4 根凹槽石柱 + 两侧贴壁方墩） */
  portico: {
    openingWidth: 16.4,
    recessDepth: 5.2,
    columnZ: 17.15,
    columnDiameter: 1.56,
    columnHeight: 8.1,
    entablatureTop: 10.6,
    doorCount: 3,
  },

  /** [实拍校准] 两座平顶切角角楼（位于大檐口上方两翼转角，带三角山花拱窗） */
  cornerPavilion: {
    x: 22.8,
    width: 11.4,
    depth: 11.6,
    frontZ: 17.3,
    y0: 45.6,
    wallTop: 52.2,
    capTop: 53.6,
  },

  /** [实拍校准] 顶部四面钟楼与金色方切角亭冠，总高精确 81.5 m */
  tower: {
    pedestal: { y0: 49.6, y1: 55.6, w: 20.6, d: 15.8 },
    flankPier: { x: 11.1, w: 3.4, d: 4.0, y0: 49.6, y1: 56.6 },
    stageA: { y0: 55.6, y1: 62.6, size: 13.8 },
    stageB: { y0: 62.6, y1: 70.8, size: 12.8 },
    stageC: { y0: 70.8, y1: 74.0, size: 10.2 },
    /** [实测] 上海海关大钟表盘直径 5.4 m */
    clockDiameter: 5.4,
    clockCenterY: 66.8,
    /** [实拍校准] 顶部金色切角方亭 + 阶梯顶 + 旗杆 */
    lantern: { y0: 74.0, y1: 77.2, size: 6.2 },
    roof: { y0: 77.2, y1: 78.3, size: 5.6 },
    mastTop: 81.5,
  },

  inscription: { text: '江海關' },
};

/* -------------------------------------------------------------------------- */
/* 安全 Canvas 与程序化贴图                                                    */
/* -------------------------------------------------------------------------- */

function createSafeCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return {
    width: w,
    height: h,
    getContext: () => ({
      createImageData: (cw, ch) => ({ data: new Uint8ClampedArray(cw * ch * 4) }),
      putImageData() {},
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      fill() {},
      stroke() {},
      fillText() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
    }),
  };
}

let randSeed = 20251204;
function rand() {
  randSeed = (randSeed * 1664525 + 1013904223) % 4294967296;
  return randSeed / 4294967296;
}

function createGrainTexture(size = 256) {
  const canvas = createSafeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 226 + rand() * 29;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * 对照 13_海关大楼 实拍重绘的放射菱格纹大钟盘：
 *   · 乳白磨砂玻璃底 + 外圈 60 格铁艺刻度环 + 十二边形内放射菱格钢肋 + 罗马数字 + 黑色粗指针
 */
function createClockTexture(size = 1024) {
  const canvas = createSafeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const R = size * 0.47;

  // 磨砂白底盘
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fillStyle = '#f4efe2';
  ctx.fill();

  // 外圈黑铁框
  ctx.lineWidth = size * 0.022;
  ctx.strokeStyle = '#202224';
  ctx.stroke();

  // 刻度双环
  ctx.beginPath();
  ctx.arc(c, c, R * 0.87, 0, Math.PI * 2);
  ctx.lineWidth = size * 0.008;
  ctx.strokeStyle = '#25282b';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, R * 0.62, 0, Math.PI * 2);
  ctx.lineWidth = size * 0.007;
  ctx.strokeStyle = '#2c3034';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, R * 0.28, 0, Math.PI * 2);
  ctx.lineWidth = size * 0.007;
  ctx.strokeStyle = '#2c3034';
  ctx.stroke();

  // 实拍标志性的 12 瓣放射几何钢窗棂（内环星形菱格）
  ctx.strokeStyle = '#2a2d31';
  ctx.lineWidth = size * 0.006;
  for (let i = 0; i < 12; i += 1) {
    const a0 = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const aMid = ((i + 0.5) / 12) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / 12) * Math.PI * 2 - Math.PI / 2;
    // 径向主肋
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a0) * R * 0.28, c + Math.sin(a0) * R * 0.28);
    ctx.lineTo(c + Math.cos(a0) * R * 0.87, c + Math.sin(a0) * R * 0.87);
    ctx.stroke();
    // 交叉菱形窗棂
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a0) * R * 0.28, c + Math.sin(a0) * R * 0.28);
    ctx.lineTo(c + Math.cos(aMid) * R * 0.62, c + Math.sin(aMid) * R * 0.62);
    ctx.lineTo(c + Math.cos(a1) * R * 0.28, c + Math.sin(a1) * R * 0.28);
    ctx.stroke();
  }

  // 60 分钟外刻度
  for (let i = 0; i < 60; i += 1) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    const r1 = R * (major ? 0.85 : 0.89);
    const r2 = R * 0.96;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.lineTo(c + Math.cos(a) * r2, c + Math.sin(a) * r2);
    ctx.lineWidth = size * (major ? 0.013 : 0.0055);
    ctx.strokeStyle = '#1e2022';
    ctx.stroke();
  }

  // 罗马数字
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1b1d1f';
  ctx.font = `bold ${Math.round(size * 0.072)}px "Times New Roman", "Songti SC", serif`;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const r = R * 0.74;
    ctx.fillText(numerals[i], c + Math.cos(a) * r, c + Math.sin(a) * r);
  }

  // 指针（定格 10:10）
  const drawHand = (angle, length, width, tail) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, tail);
    ctx.lineTo(-width / 2, 0);
    ctx.lineTo(-width * 0.28, -length);
    ctx.lineTo(0, -length * 1.05);
    ctx.lineTo(width * 0.28, -length);
    ctx.lineTo(width / 2, 0);
    ctx.closePath();
    ctx.fillStyle = '#16181a';
    ctx.fill();
    ctx.restore();
  };

  drawHand((10 / 60) * Math.PI * 2, R * 0.78, size * 0.028, size * 0.06);
  drawHand(((10 + 10 / 60) / 12) * Math.PI * 2, R * 0.52, size * 0.038, size * 0.055);

  ctx.beginPath();
  ctx.arc(c, c, size * 0.026, 0, Math.PI * 2);
  ctx.fillStyle = '#16181a';
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createInscriptionTexture(text) {
  const canvas = createSafeCanvas(1024, 256);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 184px "SimSun", "Songti SC", "STSong", serif';
  ctx.fillStyle = 'rgba(248, 244, 235, 0.72)';
  ctx.fillText(text, 512 + 4, 128 + 4);
  ctx.fillStyle = '#332e26';
  ctx.fillText(text, 512, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* -------------------------------------------------------------------------- */
/* 材质定义（暖赭灰花岗岩 + 绿铜窗间板 + 深铁栏杆 + 金色亭冠）                 */
/* -------------------------------------------------------------------------- */

const grain = createGrainTexture();

function stoneMat(color, roughness) {
  return new THREE.MeshStandardMaterial({
    color,
    map: grain,
    roughness,
    metalness: 0.02,
    flatShading: true,
  });
}

const MATERIALS = {
  /** 底层粗面花岗岩（比主楼深一档，实拍呈厚重暖褐灰） */
  graniteRough: stoneMat(0x908777, 0.94),
  /** 主楼与钟楼细琢金山花岗岩（温暖米褐灰） */
  graniteFine: stoneMat(0xb6aa95, 0.82),
  /** 檐口、柱身、山花、线脚浅色雕花石材 */
  graniteTrim: stoneMat(0xc7bca6, 0.74),
  /** 石砌凹缝与暗部衬底 */
  joint: stoneMat(0x696154, 0.95),
  /** 门廊内壁与深影壁龛 */
  interior: new THREE.MeshStandardMaterial({ color: 0x5c554a, roughness: 0.95, flatShading: true }),
  /** 屋面及钟室深影开口 */
  roof: new THREE.MeshStandardMaterial({ color: 0x45413b, roughness: 0.94, flatShading: true }),
  /** 深蓝灰钢框窗玻璃 */
  glass: new THREE.MeshStandardMaterial({ color: 0x2d3842, roughness: 0.26, metalness: 0.34, flatShading: true }),
  /** 实拍标志性的青铜灰绿装饰窗间板（3F–6F 竖向窗列层间浮雕板） */
  spandrel: new THREE.MeshStandardMaterial({ color: 0x5b6355, roughness: 0.62, metalness: 0.16, flatShading: true }),
  /** 底层铜铸大门 */
  bronze: new THREE.MeshStandardMaterial({ color: 0x6f5539, roughness: 0.52, metalness: 0.18, flatShading: true }),
  /** 屋顶与角楼黑铁艺护栏 */
  iron: new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.58, metalness: 0.26, flatShading: true }),
  /** 顶部金色琉璃/铜质亭冠（实拍呈沉稳暖金赭色） */
  gold: new THREE.MeshStandardMaterial({ color: 0xb99138, roughness: 0.42, metalness: 0.32, flatShading: true }),
  /** 旗杆金属 */
  mast: new THREE.MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.44, metalness: 0.28, flatShading: true }),
  /** 红旗 */
  flag: new THREE.MeshStandardMaterial({ color: 0xb02a2a, roughness: 0.88, side: THREE.DoubleSide }),
};

/* -------------------------------------------------------------------------- */
/* 基础几何拼装工具                                                            */
/* -------------------------------------------------------------------------- */

function placeBox(group, { x = 0, y = 0, z = 0, w, h, d, material, name }) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  group.add(mesh);
  return mesh;
}

/** 切角方柱（用于两座平顶切角角楼、钟楼上段与顶部金色方切角亭冠） */
function createChamferedBox(w, h, d, chamfer, material) {
  const hw = w / 2;
  const hd = d / 2;
  const c = Math.min(chamfer, hw * 0.4, hd * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + c, -hd);
  shape.lineTo(hw - c, -hd);
  shape.lineTo(hw, -hd + c);
  shape.lineTo(hw, hd - c);
  shape.lineTo(hw - c, hd);
  shape.lineTo(-hw + c, hd);
  shape.lineTo(-hw, hd - c);
  shape.lineTo(-hw, -hd + c);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, steps: 1 });
  geo.rotateX(-Math.PI / 2); // 挤压沿 +Y，底面 y = 0
  return new THREE.Mesh(geo, material);
}

/** 拱形窗洞（用于角楼三角山花下的拱形落地窗） */
function createArchedPanel(width, height, material) {
  const shape = new THREE.Shape();
  const radius = width / 2;
  const straight = Math.max(0.1, height - radius);
  shape.moveTo(-radius, 0);
  shape.lineTo(radius, 0);
  shape.lineTo(radius, straight);
  shape.absarc(0, straight, radius, 0, Math.PI, false);
  shape.lineTo(-radius, 0);
  return new THREE.Mesh(new THREE.ShapeGeometry(shape, 10), material);
}

/** 三角山花 */
function createPediment(width, height, depth, material) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  return new THREE.Mesh(geo, material);
}

/* -------------------------------------------------------------------------- */
/* 1. 入口踏步与底层粗面花岗岩基座 + 希腊凹槽多立克柱廊                        */
/* -------------------------------------------------------------------------- */

function createSteps() {
  const group = new THREE.Group();
  group.name = 'Steps';
  const { count, rise, run, width } = CUSTOMS_SPEC.steps;
  const frontZ = CUSTOMS_SPEC.depth / 2;

  for (let i = 0; i < count; i += 1) {
    const h = rise * (i + 1);
    const w = width - i * 0.45;
    placeBox(group, {
      x: 0,
      y: h / 2,
      z: frontZ + run * (count - i) - run / 2,
      w,
      h,
      d: run,
      material: MATERIALS.graniteRough,
      name: `Step${i}`,
    });
  }
  return group;
}

function createBaseAndPortico() {
  const group = new THREE.Group();
  group.name = 'BaseAndPortico';

  const halfW = CUSTOMS_SPEC.width / 2;
  const halfD = CUSTOMS_SPEC.depth / 2;
  const top = CUSTOMS_SPEC.baseTop;
  const p = CUSTOMS_SPEC.portico;
  const openHalf = p.openingWidth / 2;
  const recessBackZ = halfD - p.recessDepth;
  const openingTop = CUSTOMS_SPEC.platformY + p.columnHeight;

  // 主体后部实体基座
  placeBox(group, {
    x: 0,
    y: top / 2,
    z: (recessBackZ - halfD) / 2,
    w: CUSTOMS_SPEC.width,
    h: top,
    d: recessBackZ + halfD,
    material: MATERIALS.graniteRough,
  });

  // 门廊左右两侧粗面石翼墙（与正立面齐平，不再突出突兀方块墩）
  const wingWidth = halfW - openHalf;
  for (const sign of [-1, 1]) {
    const wx = sign * (openHalf + wingWidth / 2);
    placeBox(group, {
      x: wx,
      y: top / 2,
      z: (recessBackZ + halfD) / 2,
      w: wingWidth,
      h: top,
      d: p.recessDepth,
      material: MATERIALS.graniteRough,
    });
    // 两侧粗面基座上的竖长深窗（实拍可见左右两翼各开 1~2 道窄窗）
    for (const bx of [openHalf + 4.8, openHalf + 13.8]) {
      const fx = sign * bx;
      if (Math.abs(fx) > halfW - 2.6) continue;
      placeBox(group, {
        x: fx,
        y: 5.1,
        z: halfD - 0.12,
        w: 1.9,
        h: 4.8,
        d: 0.35,
        material: MATERIALS.glass,
      });
      placeBox(group, {
        x: fx,
        y: 2.6,
        z: halfD + 0.08,
        w: 2.35,
        h: 0.25,
        d: 0.26,
        material: MATERIALS.graniteTrim,
      });
    }
  }

  // 门廊上方过梁实墙
  placeBox(group, {
    x: 0,
    y: (openingTop + top) / 2,
    z: (recessBackZ + halfD) / 2,
    w: p.openingWidth,
    h: top - openingTop,
    d: p.recessDepth,
    material: MATERIALS.graniteRough,
  });

  // 门廊地面、暗色顶棚与内壁
  placeBox(group, {
    x: 0,
    y: CUSTOMS_SPEC.platformY - 0.16,
    z: (recessBackZ + halfD) / 2,
    w: p.openingWidth,
    h: 0.32,
    d: p.recessDepth + 0.2,
    material: MATERIALS.graniteTrim,
    name: 'PorticoFloor',
  });
  placeBox(group, {
    x: 0,
    y: openingTop - 0.15,
    z: (recessBackZ + halfD) / 2,
    w: p.openingWidth,
    h: 0.3,
    d: p.recessDepth,
    material: MATERIALS.roof,
  });
  for (const sign of [-1, 1]) {
    placeBox(group, {
      x: sign * (openHalf - 0.05),
      y: (CUSTOMS_SPEC.platformY + openingTop) / 2,
      z: (recessBackZ + halfD) / 2,
      w: 0.1,
      h: openingTop - CUSTOMS_SPEC.platformY,
      d: p.recessDepth,
      material: MATERIALS.interior,
    });
  }

  // 门廊后墙与 3 扇青铜大门 + 门额横格
  const doorW = 2.6;
  const doorH = 5.4;
  const doorXs = [-4.6, 0, 4.6];
  placeBox(group, {
    x: 0,
    y: (CUSTOMS_SPEC.platformY + openingTop) / 2,
    z: recessBackZ + 0.18,
    w: p.openingWidth,
    h: openingTop - CUSTOMS_SPEC.platformY,
    d: 0.36,
    material: MATERIALS.interior,
  });
  for (const dx of doorXs) {
    placeBox(group, {
      x: dx,
      y: CUSTOMS_SPEC.platformY + doorH / 2,
      z: recessBackZ + 0.42,
      w: doorW,
      h: doorH,
      d: 0.16,
      material: MATERIALS.bronze,
    });
    // 门楣石框与亮子玻璃
    placeBox(group, {
      x: dx,
      y: CUSTOMS_SPEC.platformY + doorH + 0.95,
      z: recessBackZ + 0.42,
      w: doorW,
      h: 1.4,
      d: 0.14,
      material: MATERIALS.glass,
    });
  }

  // 4 根希腊凹槽多立克巨柱（无高柱础，柱身带 10 道竖向凹槽肋 + 钟形柱头 + 方形顶板）
  const r = p.columnDiameter / 2;
  const colBaseY = CUSTOMS_SPEC.platformY;
  const colXs = [-6.15, -2.05, 2.05, 6.15];
  for (const cx of colXs) {
    const shaftH = p.columnHeight - 0.65;
    const shaftY = colBaseY + shaftH / 2;
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.84, r, shaftH, 16, 1),
      MATERIALS.graniteTrim,
    );
    shaft.position.set(cx, shaftY, p.columnZ);
    group.add(shaft);

    // 柱身细凹槽竖筋（增强阳光下的古典柱身明暗节奏）
    for (let f = 0; f < 10; f += 1) {
      const a = (f / 10) * Math.PI * 2;
      const flute = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.068, shaftH * 0.96, 5, 1),
        MATERIALS.graniteFine,
      );
      flute.position.set(cx + Math.cos(a) * r * 0.9, shaftY, p.columnZ + Math.sin(a) * r * 0.9);
      group.add(flute);
    }

    // 多立克钟形柱头（echinus）+ 方形冠板（abacus）
    const echinus = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.15, r * 0.85, 0.34, 14, 1),
      MATERIALS.graniteTrim,
    );
    echinus.position.set(cx, colBaseY + shaftH + 0.17, p.columnZ);
    group.add(echinus);

    placeBox(group, {
      x: cx,
      y: colBaseY + shaftH + 0.5,
      z: p.columnZ,
      w: p.columnDiameter + 0.42,
      h: 0.32,
      d: p.columnDiameter + 0.42,
      material: MATERIALS.graniteTrim,
    });
  }

  // 门廊两侧壁柱（anta）
  for (const sign of [-1, 1]) {
    placeBox(group, {
      x: sign * (openHalf + 0.38),
      y: colBaseY + p.columnHeight / 2,
      z: p.columnZ + 0.2,
      w: 0.85,
      h: p.columnHeight,
      d: 1.5,
      material: MATERIALS.graniteTrim,
    });
  }

  // 粗面花岗岩水平深凹槽分缝（8 道，正立面两翼与左右侧立面全通，忠实于实拍 02）
  const courses = 8;
  for (let i = 1; i < courses; i += 1) {
    const y = (top / courses) * i;
    for (const sign of [-1, 1]) {
      // 正面两翼
      placeBox(group, {
        x: sign * (openHalf + wingWidth / 2),
        y,
        z: halfD + 0.03,
        w: wingWidth - 0.1,
        h: 0.14,
        d: 0.07,
        material: MATERIALS.joint,
      });
      // 左右侧立面
      placeBox(group, {
        x: sign * (halfW + 0.03),
        y,
        z: 0,
        w: 0.07,
        h: 0.14,
        d: CUSTOMS_SPEC.depth - 0.1,
        material: MATERIALS.joint,
      });
    }
  }

  // 底层顶重檐口线脚（环绕四面）
  placeBox(group, {
    x: 0,
    y: top + 0.24,
    z: 0,
    w: CUSTOMS_SPEC.width + 1.1,
    h: 0.48,
    d: CUSTOMS_SPEC.depth + 1.1,
    material: MATERIALS.graniteTrim,
  });

  // 门楣阴刻题字「江海關」
  const textTexture = createInscriptionTexture(CUSTOMS_SPEC.inscription.text);
  const inscription = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.4),
    new THREE.MeshStandardMaterial({
      map: textTexture,
      transparent: true,
      alphaTest: 0.35,
      roughness: 0.8,
      metalness: 0.05,
    }),
  );
  inscription.position.set(0, openingTop + (top - openingTop) * 0.52, halfD + 0.12);
  inscription.name = 'Inscription';
  group.add(inscription);

  return group;
}

/* -------------------------------------------------------------------------- */
/* 2. 二层夹层（含中央窗台石栏板）+ 三至六层 7 开间主立面                       */
/* -------------------------------------------------------------------------- */

function createMainBody() {
  const group = new THREE.Group();
  group.name = 'MainBody';

  const halfW = CUSTOMS_SPEC.width / 2;
  const halfD = CUSTOMS_SPEC.depth / 2;
  const yBase = CUSTOMS_SPEC.baseTop;
  const yMezz = CUSTOMS_SPEC.mezzanineTop;
  const yTop = CUSTOMS_SPEC.bodyTop;

  // 二层 + 三至六层主建筑体块
  placeBox(group, {
    x: 0,
    y: (yBase + yTop) / 2,
    z: 0,
    w: CUSTOMS_SPEC.width,
    h: yTop - yBase,
    d: CUSTOMS_SPEC.depth,
    material: MATERIALS.graniteFine,
  });

  // 二层中央前凸基座台（实拍 02 中央五开间上方带回纹栏板的微挑台）
  placeBox(group, {
    x: 0,
    y: (yBase + yMezz) / 2,
    z: halfD + 0.22,
    w: 32.8,
    h: yMezz - yBase,
    d: 0.48,
    material: MATERIALS.graniteFine,
  });

  // 实拍 7 开间窗轴：中央 5 开间 [-11.6, -5.8, 0, 5.8, 11.6] + 两翼各 1 开间 [±22.4]
  const frontBays = [-22.4, -11.6, -5.8, 0, 5.8, 11.6, 22.4];

  // --- 二层开窗 ---
  const mezzH = yMezz - yBase;
  for (const bx of frontBays) {
    const isCenter = Math.abs(bx) < 16;
    const zFront = halfD + (isCenter ? 0.48 : 0.04);
    placeBox(group, {
      x: bx,
      y: yBase + mezzH * 0.5,
      z: zFront,
      w: 2.35,
      h: 3.4,
      d: 0.14,
      material: MATERIALS.glass,
    });
    // 窗台与窗楣
    placeBox(group, {
      x: bx,
      y: yBase + mezzH * 0.5 - 1.82,
      z: zFront + 0.08,
      w: 2.85,
      h: 0.24,
      d: 0.28,
      material: MATERIALS.graniteTrim,
    });
  }

  // 二层顶重腰线（环绕四面）+ 中央 5 开间回纹雕花石栏板
  placeBox(group, {
    x: 0,
    y: yMezz,
    z: 0,
    w: CUSTOMS_SPEC.width + 1.0,
    h: 0.62,
    d: CUSTOMS_SPEC.depth + 1.0,
    material: MATERIALS.graniteTrim,
  });
  // 中央回纹石栏板（实拍 02 二层顶显著的横向石雕女儿墙）
  placeBox(group, {
    x: 0,
    y: yMezz + 0.85,
    z: halfD + 0.42,
    w: 33.4,
    h: 1.05,
    d: 0.36,
    material: MATERIALS.graniteTrim,
  });
  for (let x = -15.6; x <= 15.6; x += 2.6) {
    placeBox(group, {
      x,
      y: yMezz + 0.85,
      z: halfD + 0.62,
      w: 1.5,
      h: 0.55,
      d: 0.1,
      material: MATERIALS.joint,
    });
  }

  // --- 三至六层：4 层竖向通高窗槽 + 青铜绿浮雕窗间板 ---
  const shaftH = yTop - yMezz;
  const floorH = shaftH / CUSTOMS_SPEC.shaftFloors;
  const winW = 2.45;
  const winH = 3.55;

  // 正立面 7 道竖向窗槽（凹入立面，夹于厚重壁柱之间）
  for (const bx of frontBays) {
    // 窗槽深色衬框
    placeBox(group, {
      x: bx,
      y: yMezz + shaftH / 2,
      z: halfD + 0.02,
      w: winW + 0.32,
      h: shaftH - 1.2,
      d: 0.08,
      material: MATERIALS.joint,
    });

    for (let f = 0; f < CUSTOMS_SPEC.shaftFloors; f += 1) {
      const cy = yMezz + floorH * (f + 0.54);
      // 深蓝灰钢框窗
      placeBox(group, {
        x: bx,
        y: cy,
        z: halfD + 0.08,
        w: winW,
        h: winH,
        d: 0.12,
        material: MATERIALS.glass,
      });
      // 竖向窗棂中梃
      placeBox(group, {
        x: bx,
        y: cy,
        z: halfD + 0.15,
        w: 0.12,
        h: winH,
        d: 0.06,
        material: MATERIALS.iron,
      });
      // 窗间青铜灰绿装饰浮雕板（3F-4F / 4F-5F / 5F-6F 层间标志性绿铜板）
      if (f < CUSTOMS_SPEC.shaftFloors - 1) {
        placeBox(group, {
          x: bx,
          y: yMezz + floorH * (f + 1) + 0.18,
          z: halfD + 0.11,
          w: winW + 0.16,
          h: floorH - winH - 0.15,
          d: 0.16,
          material: MATERIALS.spandrel,
        });
      }
    }
  }

  // 正立面竖向花岗岩巨柱/壁柱（中央 4 根窄壁柱 + 两侧宽体转角墙垛，形成实拍 01/02 的挺拔竖向构图）
  for (const px of [-8.7, -2.9, 2.9, 8.7]) {
    placeBox(group, {
      x: px,
      y: yMezz + shaftH / 2,
      z: halfD + 0.28,
      w: 1.85,
      h: shaftH,
      d: 0.58,
      material: MATERIALS.graniteFine,
    });
  }
  for (const sign of [-1, 1]) {
    // 夹在中央 5 开间与两翼 1 开间之间的厚重宽壁柱
    placeBox(group, {
      x: sign * 17.0,
      y: yMezz + shaftH / 2,
      z: halfD + 0.34,
      w: 4.9,
      h: shaftH,
      d: 0.68,
      material: MATERIALS.graniteFine,
    });
    // 最外侧转角巨墩
    placeBox(group, {
      x: sign * 26.8,
      y: yMezz + shaftH / 2,
      z: halfD + 0.34,
      w: 4.4,
      h: shaftH,
      d: 0.68,
      material: MATERIALS.graniteFine,
    });
  }

  // --- 左右侧立面（实拍 02 清晰可见 4 列竖向通高窗槽 + 青铜窗间板 + 二层窗） ---
  const sideBays = [-11.5, -3.8, 3.8, 11.5];
  for (const sign of [-1, 1]) {
    const sx = sign * (halfW + 0.06);
    for (const bz of sideBays) {
      // 二层窗
      placeBox(group, {
        x: sx,
        y: yBase + mezzH * 0.5,
        z: bz,
        w: 0.14,
        h: 3.4,
        d: 2.2,
        material: MATERIALS.glass,
      });
      // 三至六层竖向窗槽
      for (let f = 0; f < CUSTOMS_SPEC.shaftFloors; f += 1) {
        const cy = yMezz + floorH * (f + 0.54);
        placeBox(group, {
          x: sx,
          y: cy,
          z: bz,
          w: 0.14,
          h: winH,
          d: 2.3,
          material: MATERIALS.glass,
        });
        if (f < CUSTOMS_SPEC.shaftFloors - 1) {
          placeBox(group, {
            x: sx,
            y: yMezz + floorH * (f + 1) + 0.18,
            z: bz,
            w: 0.18,
            h: floorH - winH - 0.15,
            d: 2.4,
            material: MATERIALS.spandrel,
          });
        }
      }
    }
    // 侧立面竖向壁柱
    for (const pz of [-15.2, -7.65, 0, 7.65, 15.2]) {
      placeBox(group, {
        x: sign * (halfW + 0.26),
        y: yMezz + shaftH / 2,
        z: pz,
        w: 0.52,
        h: shaftH,
        d: 1.9,
        material: MATERIALS.graniteFine,
      });
    }
  }

  // --- 背立面开窗（保持古典均衡，避免背面空白） ---
  for (const bx of [-20, -12, -4, 4, 12, 20]) {
    for (let f = 0; f < CUSTOMS_SPEC.shaftFloors; f += 1) {
      const cy = yMezz + floorH * (f + 0.54);
      placeBox(group, {
        x: bx,
        y: cy,
        z: -halfD - 0.06,
        w: 2.2,
        h: 3.3,
        d: 0.12,
        material: MATERIALS.glass,
      });
    }
  }

  return group;
}

/* -------------------------------------------------------------------------- */
/* 3. 顶部双联牛腿大檐口 + 铸铁屋顶栏杆                                        */
/* -------------------------------------------------------------------------- */

function createCornice() {
  const group = new THREE.Group();
  group.name = 'Cornice';

  const y0 = CUSTOMS_SPEC.bodyTop;
  const y1 = CUSTOMS_SPEC.corniceTop;
  const halfW = CUSTOMS_SPEC.width / 2;
  const halfD = CUSTOMS_SPEC.depth / 2;

  // 檐下额枋带（Architrave）
  placeBox(group, {
    x: 0,
    y: y0 + 0.55,
    z: 0,
    w: CUSTOMS_SPEC.width + 0.8,
    h: 1.1,
    d: CUSTOMS_SPEC.depth + 0.8,
    material: MATERIALS.graniteTrim,
  });

  // 檐下托座槽带（Frieze 背景层）
  placeBox(group, {
    x: 0,
    y: y0 + 1.85,
    z: 0,
    w: CUSTOMS_SPEC.width + 1.2,
    h: 1.5,
    d: CUSTOMS_SPEC.depth + 1.2,
    material: MATERIALS.joint,
  });

  // 实拍标志性双联装饰牛腿托座（Paired Modillion Brackets，四面通长排布，统一合批零额外 Draw Call）
  const bracketY = y0 + 1.85;
  const bracketH = 1.45;
  for (let x = -halfW + 1.2; x <= halfW - 1.2; x += 2.3) {
    for (const pairOff of [-0.28, 0.28]) {
      placeBox(group, {
        x: x + pairOff,
        y: bracketY,
        z: halfD + 0.92,
        w: 0.34,
        h: bracketH,
        d: 1.15,
        material: MATERIALS.graniteTrim,
      });
      placeBox(group, {
        x: x + pairOff,
        y: bracketY,
        z: -halfD - 0.92,
        w: 0.34,
        h: bracketH,
        d: 1.15,
        material: MATERIALS.graniteTrim,
      });
    }
  }
  for (let z = -halfD + 1.2; z <= halfD - 1.2; z += 2.3) {
    for (const pairOff of [-0.28, 0.28]) {
      placeBox(group, {
        x: halfW + 0.92,
        y: bracketY,
        z: z + pairOff,
        w: 1.15,
        h: bracketH,
        d: 0.34,
        material: MATERIALS.graniteTrim,
      });
      placeBox(group, {
        x: -halfW - 0.92,
        y: bracketY,
        z: z + pairOff,
        w: 1.15,
        h: bracketH,
        d: 0.34,
        material: MATERIALS.graniteTrim,
      });
    }
  }

  // 大挑檐石板（双层阶梯出挑，突出 2.6 m，在顶光下投下强烈建筑阴影）
  placeBox(group, {
    x: 0,
    y: y0 + 2.85,
    z: 0,
    w: CUSTOMS_SPEC.width + 3.4,
    h: 0.55,
    d: CUSTOMS_SPEC.depth + 3.4,
    material: MATERIALS.graniteTrim,
  });
  placeBox(group, {
    x: 0,
    y: y1 - 0.22,
    z: 0,
    w: CUSTOMS_SPEC.width + 4.4,
    h: 0.45,
    d: CUSTOMS_SPEC.depth + 4.4,
    material: MATERIALS.graniteTrim,
  });

  // 屋面平台底板（标记 Roof 避免夜景自发光）
  placeBox(group, {
    x: 0,
    y: y1 + 0.1,
    z: 0,
    w: CUSTOMS_SPEC.width + 0.8,
    h: 0.22,
    d: CUSTOMS_SPEC.depth + 0.8,
    material: MATERIALS.roof,
    name: 'MainRoofDeck',
  });

  // 实拍 01 大檐口上缘的深色铸铁围栏（位于两座角楼之间）
  const railY = y1 + 0.72;
  placeBox(group, {
    x: 0,
    y: railY + 0.48,
    z: halfD + 0.5,
    w: 34.4,
    h: 0.12,
    d: 0.12,
    material: MATERIALS.iron,
  });
  for (let x = -16.8; x <= 16.8; x += 1.6) {
    placeBox(group, {
      x,
      y: railY,
      z: halfD + 0.5,
      w: 0.1,
      h: 1.05,
      d: 0.1,
      material: MATERIALS.iron,
    });
  }

  return group;
}

/* -------------------------------------------------------------------------- */
/* 4. 七层退台阁楼 + 两座平顶切角角楼（三角山花拱窗）                           */
/* -------------------------------------------------------------------------- */

function createAtticAndPavilions() {
  const group = new THREE.Group();
  group.name = 'AtticAndPavilions';

  const y0 = CUSTOMS_SPEC.corniceTop;
  const y1 = CUSTOMS_SPEC.atticTop;
  const atticW = 42.0;
  const atticD = 28.0;

  // 七层退台阁楼主体
  placeBox(group, {
    x: 0,
    y: (y0 + y1) / 2,
    z: -1.2,
    w: atticW,
    h: y1 - y0,
    d: atticD,
    material: MATERIALS.graniteFine,
  });
  // 七层阁楼檐口
  placeBox(group, {
    x: 0,
    y: y1 + 0.25,
    z: -1.2,
    w: atticW + 1.2,
    h: 0.5,
    d: atticD + 1.2,
    material: MATERIALS.graniteTrim,
  });
  // 七层屋面
  placeBox(group, {
    x: 0,
    y: y1 + 0.52,
    z: -1.2,
    w: atticW,
    h: 0.18,
    d: atticD,
    material: MATERIALS.roof,
    name: 'AtticRoofDeck',
  });

  // 七层正立面一排方窗
  for (const wx of [-12, -8, -4, 0, 4, 8, 12]) {
    placeBox(group, {
      x: wx,
      y: y0 + (y1 - y0) * 0.52,
      z: -1.2 + atticD / 2 + 0.06,
      w: 1.8,
      h: 2.0,
      d: 0.12,
      material: MATERIALS.glass,
    });
  }

  // 两座平顶切角角楼（实拍 01/02/03 确认：八角切角石体 + 三角山花拱窗 + 阶梯平顶檐口）
  const c = CUSTOMS_SPEC.cornerPavilion;
  const cz = c.frontZ - c.depth / 2;
  const pavH = c.wallTop - c.y0;

  for (const sign of [-1, 1]) {
    const cx = sign * c.x;

    // 切角主体
    const body = createChamferedBox(c.width, pavH, c.depth, 1.5, MATERIALS.graniteFine);
    body.position.set(cx, c.y0, cz);
    group.add(body);

    // 阶梯状两层切角平顶檐口 + 顶板
    const cornice1 = createChamferedBox(c.width + 1.1, 0.55, c.depth + 1.1, 1.7, MATERIALS.graniteTrim);
    cornice1.position.set(cx, c.wallTop, cz);
    group.add(cornice1);

    const cap = createChamferedBox(c.width - 0.6, c.capTop - c.wallTop - 0.55, c.depth - 0.6, 1.4, MATERIALS.graniteFine);
    cap.position.set(cx, c.wallTop + 0.55, cz);
    group.add(cap);

    const roofTop = createChamferedBox(c.width - 1.2, 0.16, c.depth - 1.2, 1.2, MATERIALS.roof);
    roofTop.position.set(cx, c.capTop, cz);
    roofTop.name = 'PavilionRoof';
    group.add(roofTop);

    // 角楼正面：拱形小窗 + 三角山花檐口 + 微型铁艺阳台
    const archFront = createArchedPanel(2.0, 3.0, MATERIALS.glass);
    archFront.position.set(cx, c.y0 + 1.1, c.frontZ + 0.06);
    group.add(archFront);

    const pedFront = createPediment(3.4, 1.1, 0.45, MATERIALS.graniteTrim);
    pedFront.position.set(cx, c.y0 + 4.35, c.frontZ + 0.18);
    group.add(pedFront);

    placeBox(group, {
      x: cx,
      y: c.y0 + 1.5,
      z: c.frontZ + 0.42,
      w: 2.8,
      h: 0.72,
      d: 0.12,
      material: MATERIALS.iron,
    });

    // 角楼外侧立面：同样配拱形窗 + 三角山花
    const outerX = cx + sign * (c.width / 2 + 0.06);
    const archSide = createArchedPanel(2.0, 3.0, MATERIALS.glass);
    archSide.position.set(outerX, c.y0 + 1.1, cz);
    archSide.rotation.y = (sign * Math.PI) / 2;
    group.add(archSide);

    const pedSide = createPediment(3.4, 1.1, 0.45, MATERIALS.graniteTrim);
    pedSide.position.set(outerX + sign * 0.12, c.y0 + 4.35, cz);
    pedSide.rotation.y = (sign * Math.PI) / 2;
    group.add(pedSide);
  }

  return group;
}

/* -------------------------------------------------------------------------- */
/* 5. 四面大钟楼 + 两翼方柱墩 + 金色切角方亭冠                                  */
/* -------------------------------------------------------------------------- */

function createTowerAndLantern() {
  const group = new THREE.Group();
  group.name = 'TowerAndLantern';
  const t = CUSTOMS_SPEC.tower;
  const towerZ = 2.0; // 实拍可见钟楼略偏正立面一侧（居前檐后方），比例更挺拔

  // --- 钟楼宽基座 + 正面一排方形凹饰带 + 左右两翼方柱墩 ---
  const ped = t.pedestal;
  placeBox(group, {
    x: 0,
    y: (ped.y0 + ped.y1) / 2,
    z: towerZ,
    w: ped.w,
    h: ped.y1 - ped.y0,
    d: ped.d,
    material: MATERIALS.graniteFine,
  });
  placeBox(group, {
    x: 0,
    y: ped.y1 + 0.25,
    z: towerZ,
    w: ped.w + 1.1,
    h: 0.5,
    d: ped.d + 1.1,
    material: MATERIALS.graniteTrim,
  });

  // 基座上部一排方形凹饰带（实拍 01/03 钟楼正下方清晰可见的方格浮雕带）
  for (let x = -8.4; x <= 8.4; x += 1.68) {
    placeBox(group, {
      x,
      y: ped.y1 - 0.85,
      z: towerZ + ped.d / 2 + 0.06,
      w: 0.95,
      h: 0.95,
      d: 0.12,
      material: MATERIALS.joint,
    });
  }

  // 两翼阶梯状方柱墩（实拍 01/02/03 钟楼左右两侧极有辨识度的方墩体量）
  const fp = t.flankPier;
  for (const sign of [-1, 1]) {
    const px = sign * fp.x;
    const pz = towerZ + ped.d / 2 - fp.d / 2 + 0.3;
    placeBox(group, {
      x: px,
      y: (fp.y0 + fp.y1) / 2,
      z: pz,
      w: fp.w,
      h: fp.y1 - fp.y0,
      d: fp.d,
      material: MATERIALS.graniteFine,
    });
    placeBox(group, {
      x: px,
      y: fp.y1 + 0.22,
      z: pz,
      w: fp.w + 0.75,
      h: 0.44,
      d: fp.d + 0.75,
      material: MATERIALS.graniteTrim,
    });
    placeBox(group, {
      x: px,
      y: fp.y1 + 0.62,
      z: pz,
      w: fp.w - 0.5,
      h: 0.38,
      d: fp.d - 0.5,
      material: MATERIALS.graniteTrim,
    });
  }

  // --- Stage A：钟面下方三道竖缝窗塔身 ---
  const sA = t.stageA;
  placeBox(group, {
    x: 0,
    y: (sA.y0 + sA.y1) / 2,
    z: towerZ,
    w: sA.size,
    h: sA.y1 - sA.y0,
    d: sA.size,
    material: MATERIALS.graniteFine,
  });
  // Stage A 四角壁柱 + 顶部分段挑檐
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      placeBox(group, {
        x: sx * (sA.size / 2 - 0.55),
        y: (sA.y0 + sA.y1) / 2,
        z: towerZ + sz * (sA.size / 2 - 0.55),
        w: 1.25,
        h: sA.y1 - sA.y0,
        d: 1.25,
        material: MATERIALS.graniteTrim,
      });
    }
  }
  placeBox(group, {
    x: 0,
    y: sA.y1 + 0.28,
    z: towerZ,
    w: sA.size + 1.3,
    h: 0.56,
    d: sA.size + 1.3,
    material: MATERIALS.graniteTrim,
  });

  // 四面各三道带细横格栅的窄竖缝窗
  const slitY = sA.y0 + 1.1;
  const slitH = 4.6;
  for (let face = 0; face < 4; face += 1) {
    const angle = (face * Math.PI) / 2;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const rFace = sA.size / 2 + 0.06;
    for (const off of [-2.2, 0, 2.2]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.92, slitH), MATERIALS.glass);
      panel.position.set(sinA * rFace + cosA * off, slitY + slitH / 2, towerZ + cosA * rFace - sinA * off);
      panel.rotation.y = angle;
      group.add(panel);
    }
  }

  // --- Stage B：四面大钟楼层（Ø5.4 m 放射纹毛玻璃表盘） ---
  const sB = t.stageB;
  placeBox(group, {
    x: 0,
    y: (sB.y0 + sB.y1) / 2,
    z: towerZ,
    w: sB.size,
    h: sB.y1 - sB.y0,
    d: sB.size,
    material: MATERIALS.graniteFine,
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      placeBox(group, {
        x: sx * (sB.size / 2 - 0.5),
        y: (sB.y0 + sB.y1) / 2,
        z: towerZ + sz * (sB.size / 2 - 0.5),
        w: 1.15,
        h: sB.y1 - sB.y0,
        d: 1.15,
        material: MATERIALS.graniteTrim,
      });
    }
  }
  // 钟楼层顶重挑檐
  placeBox(group, {
    x: 0,
    y: sB.y1 + 0.3,
    z: towerZ,
    w: sB.size + 1.4,
    h: 0.6,
    d: sB.size + 1.4,
    material: MATERIALS.graniteTrim,
  });

  // 四面圆形钟盘 + 石雕圆环表框（每面朝外，不镜像；命名为 ClockFaces 以便夜景发光）
  const clockTex = createClockTexture();
  const clockMat = new THREE.MeshStandardMaterial({
    map: clockTex,
    transparent: true,
    alphaTest: 0.18,
    roughness: 0.38,
    metalness: 0.05,
  });

  const rB = sB.size / 2;
  for (let face = 0; face < 4; face += 1) {
    const angle = (face * Math.PI) / 2;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    // 圆形石雕外环框
    const bezel = new THREE.Mesh(
      new THREE.TorusGeometry(t.clockDiameter / 2 + 0.18, 0.24, 8, 32),
      MATERIALS.graniteTrim,
    );
    bezel.position.set(sinA * (rB + 0.12), t.clockCenterY, towerZ + cosA * (rB + 0.12));
    bezel.rotation.y = angle;
    group.add(bezel);

    // 圆形钟面
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(t.clockDiameter / 2, 32),
      clockMat,
    );
    dial.position.set(sinA * (rB + 0.22), t.clockCenterY, towerZ + cosA * (rB + 0.22));
    dial.rotation.y = angle;
    dial.name = `ClockFace${face}`;
    group.add(dial);
  }

  // --- Stage C：切角石质钟室收分层（实拍 01/03 为单道宽横窗开口，非三连拱） ---
  const sC = t.stageC;
  const stageCMesh = createChamferedBox(sC.size, sC.y1 - sC.y0, sC.size, 1.45, MATERIALS.graniteFine);
  stageCMesh.position.set(0, sC.y0, towerZ);
  group.add(stageCMesh);

  const stageCCap = createChamferedBox(sC.size + 0.7, 0.42, sC.size + 0.7, 1.55, MATERIALS.graniteTrim);
  stageCCap.position.set(0, sC.y1 - 0.15, towerZ);
  group.add(stageCCap);

  const rC = sC.size / 2 + 0.06;
  for (let face = 0; face < 4; face += 1) {
    const angle = (face * Math.PI) / 2;
    const opening = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.55), MATERIALS.roof);
    opening.position.set(Math.sin(angle) * rC, (sC.y0 + sC.y1) / 2 + 0.1, towerZ + Math.cos(angle) * rC);
    opening.rotation.y = angle;
    group.add(opening);
  }

  // --- 顶部金色切角方亭冠 + 阶梯顶 + 旗杆与红旗 ---
  const lan = t.lantern;
  const lanMesh = createChamferedBox(lan.size, lan.y1 - lan.y0, lan.size, 0.85, MATERIALS.gold);
  lanMesh.position.set(0, lan.y0, towerZ);
  group.add(lanMesh);

  // 金亭四面竖格小窗
  const rLan = lan.size / 2 + 0.05;
  for (let face = 0; face < 4; face += 1) {
    const angle = (face * Math.PI) / 2;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    for (const off of [-0.75, 0, 0.75]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 1.75), MATERIALS.glass);
      win.position.set(sinA * rLan + cosA * off, (lan.y0 + lan.y1) / 2, towerZ + cosA * rLan - sinA * off);
      win.rotation.y = angle;
      group.add(win);
    }
  }

  // 阶梯金色亭顶
  const rf = t.roof;
  const roofStep1 = createChamferedBox(rf.size, 0.55, rf.size, 0.8, MATERIALS.gold);
  roofStep1.position.set(0, rf.y0, towerZ);
  group.add(roofStep1);

  const roofStep2 = createChamferedBox(rf.size * 0.68, rf.y1 - rf.y0 - 0.55, rf.size * 0.68, 0.55, MATERIALS.gold);
  roofStep2.position.set(0, rf.y0 + 0.55, towerZ);
  group.add(roofStep2);

  // 旗杆 + 底座斜撑 + 红旗
  const mastH = t.mastTop - rf.y1;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, mastH, 8), MATERIALS.mast);
  mast.position.set(0, rf.y1 + mastH / 2, towerZ);
  group.add(mast);

  // 旗杆底四向拉杆（实拍可见纤细金属斜撑）
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.85, 5), MATERIALS.mast);
    strut.position.set(Math.cos(a) * 0.65, rf.y1 + 0.72, towerZ + Math.sin(a) * 0.65);
    strut.rotation.z = Math.cos(a) * 0.55;
    strut.rotation.x = -Math.sin(a) * 0.55;
    group.add(strut);
  }

  const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.85), MATERIALS.flag);
  flag.position.set(1.55, t.mastTop - 1.3, towerZ);
  group.add(flag);

  return group;
}

/* -------------------------------------------------------------------------- */
/* 出口（按材质合批至 ≤ 16 mesh）                                              */
/* -------------------------------------------------------------------------- */

export function createCustomsHouse() {
  const raw = new THREE.Group();
  raw.name = 'CustomsHouse';

  raw.add(createSteps());
  raw.add(createBaseAndPortico());
  raw.add(createMainBody());
  raw.add(createCornice());
  raw.add(createAtticAndPavilions());
  raw.add(createTowerAndLantern());

  raw.userData.spec = CUSTOMS_SPEC;

  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name && mesh.name.startsWith('ClockFace')) return 'ClockFaces';
      if (mesh.name === 'Inscription') return 'Inscription';
      if (mesh.name && mesh.name.startsWith('Step')) return 'Steps';
      if (mesh.name === 'PorticoFloor') return 'PorticoFloor';
      if (mat === MATERIALS.roof) return 'Roof';
      if (mat === MATERIALS.graniteRough) return 'GraniteRough';
      if (mat === MATERIALS.graniteFine) return 'GraniteFine';
      if (mat === MATERIALS.graniteTrim) return 'GraniteTrim';
      if (mat === MATERIALS.glass) return 'Glass';
      if (mat === MATERIALS.spandrel) return 'BronzeSpandrel';
      if (mat === MATERIALS.gold) return 'GoldLantern';
      if (mat === MATERIALS.iron) return 'IronRail';
      return '';
    },
  });
}
