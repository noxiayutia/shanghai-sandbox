/**
 * 「日昼」暖色主题 + 共享基础材质暖化色板
 * ===========================================================================
 * 本文件是「日昼（Warm & Soft Daylight / 温润建筑沙盘质感）」的唯一调参入口。
 * 与「黄金日落」保持明确区分：日昼 = 明亮、通透、柔和的上午晴天（米白 / 暖灰 / 淡奶油），
 * 不向橙红 / 琥珀色黄昏偏移。
 *
 * 使用方：
 *   - src/environment.js    ：启动时的天空 / PMREM 环境图 / 雾 / 半球光 / 平行光 / 远景地坪
 *   - src/lightingPresets.js：PRESETS.day（三态切换中的日昼预设）+ 精模玻璃基色
 *   - src/bund-main.js      ：渲染器初始 toneMapping / toneMappingExposure / 水面初始高光
 *   - src/cityContext.js    ：地面 / 沥青 / 广场石 / 立面纹理 / 背景配楼色板 / 灌木
 *   - src/bund-terrain.js   ：底座 / 路缘 / 切面 / 草坪步道
 *   - src/bund-trees.js     ：行道树树冠绿色
 *
 * ── WARM_DAY 字段速查（后续微调只改这里） ──────────────────────────────────
 *   label / useNightDome      模式名、是否使用深蓝夜空穹顶
 *   sky.elevationDeg          太阳高度角（°）       34 = 上午晴天侧光
 *   sky.azimuthDeg            太阳方位角（°）       -36 = 南偏西
 *   sky.turbidity             大气浑浊度（暖雾感）   越大越暖白、地平线越奶油
 *   sky.rayleigh              瑞利散射（蓝天浓度）   越小越不蓝、越低饱和
 *   sky.mieCoefficient        米氏散射强度           越大高光雾越柔
 *   sky.mieDirectionalG       米氏方向性（0~1）      越小太阳周围光晕越散
 *   fog.color / near / far    雾色 / 近端 / 远端     远景色必须与地平线同色，避免硬接缝
 *   sun.color / intensity     暖主光颜色 / 强度      强度过高 = 立面惨白、高光溢出
 *   hemi.sky / ground / intensity
 *                             半球光天光 / 地面反射光 / 强度
 *                             提高 intensity 可整体抬高阴影部（降对比、去死黑）
 *   envIntensity              scene.environmentIntensity（PMREM 环境反射总强度）
 *   exposure                  renderer.toneMappingExposure
 *   toneMapping               'ACESFilmic' | 'Neutral'（见 lightingPresets.js 映射表）
 *   water.*                   日昼江面底色 / 高光色 / 波纹尺度
 *   distantGround.*           沙盘外围远景地坪与接缝色（必须比雾色略暗、同一色相）
 *   bgRoof.roof / pent        背景配楼屋顶 / 屋顶机房（俯视时的大面积色块）
 *   lawn.*                    陆家嘴中心绿地 / 其他草坪 / 明珠环绿岛 / 灌木
 *   bloom.*                   日昼不启用 Bloom（保持通透直出）
 *
 * ── WARM_PALETTE 字段速查（三模式共享的基础材质色） ─────────────────────────
 *   ground.*                  城市地坪基色（fBM 噪点叠加，最终色比此值略明）
 *   asphalt.*                 沥青路面 / 无标线路面 / 路缘石 / 标线 / 颗粒
 *   stone.*                   广场石材 / 滨江步道 / 底座 / 路缘 / 建筑垫层
 *   facade.*                  程序化立面瓷砖（象牙白 / 暖石材 / 配楼玻璃）
 *   cityBuilding.*            背景配楼 InstancedMesh 色板（俯视主色）
 *   lawn.*                    草坪纹理与灌木色（比草坪 tint 更饱和）
 *   trees.*                   行道树树冠色（暖橄榄 / 日光绿）
 *   glazing.*                 陆家嘴精模玻璃幕墙基色（阴影里的玻璃不再发钢青）
 *   water.*                   河道 / 江面材质基色（供未走 Water 着色器的水面）
 * ===========================================================================
 */

/* -------------------------------------------------------------------------- */
/* 1. 日昼主题预设                                                             */
/* -------------------------------------------------------------------------- */

export const WARM_DAY = {
  label: '白昼',
  useNightDome: false,

  // 物理天空：低饱和暖天蓝 → 暖米白地平线（保持轻微蓝天梯度，避免整片天发白）
  sky: {
    elevationDeg: 34,
    azimuthDeg: -36,
    turbidity: 2.0,
    rayleigh: 2.05,
    mieCoefficient: 0.0028,
    mieDirectionalG: 0.78,
  },

  // 环境反射总强度：略低于原 0.5，避免暖白 IBL 把灰部整体抬白发闷
  envIntensity: 0.46,

  /**
   * 仅用于 PMREM 环境图烘焙的暖调天空参数（不影响可见天空）。
   * 可见天空保持「低饱和暖天蓝」，而玻璃幕墙 / 金属材质吃到的反射更偏暖奶油，
   * 避免高层反射继续呈现冷钢青。想加强/减弱玻璃暖感时优先调这里。
   */
  envSky: {
    turbidity: 3.8,
    rayleigh: 1.35,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.7,
  },

  // 暖米灰雾：与地平线同色，空气透视更软
  fog: { color: 0xe5dccd, near: 8200, far: 40000 },

  // 柔和暖主光（比原 3.1 略降，配合暖白半球光避免立面惨白 / 高光溢出）
  sun: { color: 0xfff1da, intensity: 3.0 },

  // 温润天光 + 暖米灰地面反射：把阴影从「蓝灰」拉回「暖灰」，整体降对比
  hemi: { sky: 0xfff6e9, ground: 0xd8c9b7, intensity: 0.6 },

  exposure: 1.0,
  // 见 lightingPresets.js 的 TONE_MAPPING_BY_ID；ACES 的高光压缩更适合暖白立面
  toneMapping: 'ACESFilmic',

  // 温润低饱和青灰水面（原 0x255b72 偏冷钢蓝；保持自然水色、略去绿偏）
  water: {
    waterColor: 0x35595c,
    sunColor: 0xfff1d8,
    distortionScale: 2.6,
    nightReflectBoost: 0.0,
    shoreGlowStrength: 0.0,
  },

  // 远景地坪：暖石灰，比雾色略暗，接缝同色相
  distantGround: { color: 0xc9c0b1, seamColor: 0xd8cebe, nightCityGlow: 0.0 },

  // 背景配楼屋顶 / 机房：去掉原来的冷蓝灰，改为暖浅灰（俯视不再一片冷灰）
  bgRoof: { roof: 0xcfc8bb, pent: 0xc8c1b4 },

  // 草坪与灌木：低饱和暖橄榄绿，避免翠绿塑料感
  lawn: {
    lujiazui: 0xe8e4d0,
    other: 0xeae7d6,
    island: 0x7f8a60,
    shrubs: 0xf4efe3,
  },

  // 日昼直出，不开 Bloom（保持通透、高光不溢出）
  bloom: { enabled: false, threshold: 0.9, strength: 0.0, radius: 0.4 },
  nightFactor: 0,
};

/* -------------------------------------------------------------------------- */
/* 2. 共享基础材质暖化色板（三模式共用，夜景由自发光/夜景贴图主导）              */
/* -------------------------------------------------------------------------- */

export const WARM_PALETTE = {
  // 城市地坪：中暖石灰（原 154/148/138 偏冷，提亮并加暖 ≈ #B0A89A）
  ground: {
    puxi: [176, 168, 154],
    pudong: [172, 167, 157],
    pudongTint: 0xf7f3ea,
  },

  // 沥青：冷蓝灰 → 暖炭灰
  asphalt: {
    road: '#52504b',
    plain: '#53514c',
    curb: '#938d84',
    wear: 'rgba(35,33,30,0.16)',
    speckLight: 'rgba(180,176,168,0.09)',
    speckDark: 'rgba(24,23,21,0.14)',
    edgeLine: 'rgba(242,238,229,0.88)',
    breakLine: 'rgba(240,236,227,0.85)',
    centerLine: 'rgba(224,184,78,0.92)',
  },

  // 石材：广场 / 滨江步道 / 底座 / 建筑垫层
  stone: {
    plaza: '#d6cec0',
    plazaTile: [212, 204, 190],
    plazaGrout: 'rgba(120,112,100,0.22)',
    promenade: '#d9d2c6',
    promenadeTile: [214, 207, 196],
    promenadeBand: '#78746c',
    slab: 0xa39a89,
    rim: 0x867d6d,
    fascia: 0x968f7f,
    pad: 0xb8b1a1,
    footpath: 0xdbd3c4,
  },

  // 程序化立面瓷砖：冷白 → 温和象牙白 / 浅石灰岩
  facade: {
    glassBase: '#e8e9e5',
    glassBand: '#f0eee8',
    glassBottom: '#5d6468',
    glassWin: [8, 12],
    warmBase: '#ece6dc',
    warmBeam: '#f4efe7',
    warmDarkBand: '#686259',
    darkGridBase: '#cfcfc9',
    darkGridFrame: '#85857f',
    darkGridWin: [7, 12],
    darkGridHighlight: 'rgba(232,232,220,0.18)',
    puxiBase: '#f0ede7',
    puxiCornice: '#ded9cf',
    slabBase: '#f2f1ed',
    slabEdge: '#e0dfd9',
    slabBalcony: '#dcdbd5',

    // 浦西腹地新肌理：老城厢粉墙 / 石库门砖墙 / 世博工业展馆
    oldTownPlaster: '#ece5d7',
    oldTownTimber: '#4a4038',
    oldTownStone: '#d6cbb8',
    // 石库门墙体：暖灰 / 旧米白石砖（原 #b9886f 偏鲑粉，玩具感强）
    oldTownBrick: '#b3a698',
    oldTownMortar: '#d9cab8',
    oldTownBrickWindow: '#3f3630',
    expoBase: '#dcded9',
    expoGlass: '#4d5658',
    expoRib: '#c3c7c2',
    expoAccent: '#a34a3c',
  },

  // 背景配楼色板（俯视时的大面积色块，冷蓝 → 暖中性）
  cityBuilding: {
    pudongGlass: [0xcfd2cd, 0xdcddd6, 0xbcc0bf, 0xacb2b3, 0xc9ccc6],
    pudongWarm: [0xdad2c4, 0xcec5b6, 0xd6cfc2, 0xc3bbb0, 0xe0d9cc],
    pudongDark: [0xa8a6a0, 0x9a9892, 0xb6b3ac, 0xa19f99],
    puxi: [0xd8d2c6, 0xcac3b5, 0xc2b3a4, 0xd3d4d0, 0xb9b4aa, 0xcfc4b2],
    slab: [0xdad8d0, 0xcbcac3, 0xcdcfcb, 0xd2cbc0, 0xc4c4c0],

    // 浦西腹地四分区（cityContext 分区重建通道使用）
    puxiFinanceWarm: [0xddd4c4, 0xd2c9b9, 0xe5dbcb, 0xc9c0b0],
    puxiFinanceGlass: [0xc9d0d2, 0xd6dcda, 0xb9c2c3, 0xacb7ba],
    puxiResidence: [0xd9d3c7, 0xcec7ba, 0xe2dbce, 0xc6c0b4],
    // 老城厢里弄墙体：暖灰 / 旧米白石砖（低饱和，不再出现粉色小独栋）
    puxiOldTownWall: [0xdfd6c5, 0xd6ccb8, 0xcec3af, 0xe6dece],
    puxiOldTownBrick: [0xd5cab9, 0xc9bda9, 0xded3c2, 0xc1b5a3],
    expoPavilion: [0xe4e4df, 0xd8dad5, 0xccd0cb, 0xeeece6],
  },

  // 浦西屋顶色板：深青灰 / 砖红陶土 / 暖深灰 / 浅冷灰，拉开与地面的明度与色相差
  puxiRoofs: {
    finance: [0x3f4a4a, 0x5a554c, 0x9fa7a6, 0x8a5a44],
    dongjiadu: [0x555049, 0x7d4f3e, 0x9aa09c, 0x44504c],
    expo: [0xb9bdb8, 0xa89f92, 0x4b4f4d, 0x8b4d3c],
    legacy: [0x4a4f4e, 0x6b5a4b, 0x8d4a3a, 0x9aa09c],
    // 里弄屋面：约 65% 深青灰 / 瓦灰 + 35% 暗陶土 / 铁锈砖红（低饱和历史质感）
    oldTownTeal: [0x4a5258, 0x5c6368, 0x515a5e, 0x464e53],
    oldTownBrick: [0x8b4a3c, 0x7a4338, 0x82483b],
  },

  // 草坪纹理 / 灌木实例色
  lawn: {
    base: '#899063',
    patchLight: 'rgba(166,170,116,0.14)',
    patchDark: 'rgba(74,88,50,0.14)',
    grainLight: 'rgba(214,214,166,0.12)',
    grainDark: 'rgba(48,58,34,0.12)',
    shrubColors: [0x50603a, 0x5f7142, 0x6f8149, 0x839052],
  },

  // 行道树：降饱和、向暖橄榄 / 日光绿靠
  trees: {
    natural: [0x53613a, 0x64733f, 0x748447, 0x84924f],
    ginkgo: [0x77883f, 0x8b9748, 0x9ca24f, 0xadb056],
  },

  // 陆家嘴精模玻璃幕墙基色：去掉生硬冷钢青，改温和日光灰
  glazing: {
    curtain: 0xe3e2da,
    curtainPale: 0xdee0d9,
  },

  // 河道 / 江面材质基色（Water 着色器之外的水面）
  water: {
    riverSurface: 0x54706c,
    creekSurface: 0x5b766f,
  },
};
