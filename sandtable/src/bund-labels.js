/**
 * 总沙盘核心地标标签（精选 14 处核心精模，兼顾识别度与画面留白）
 * ===========================================================================
 * 每处地标恰一份 Sprite 标签，锚点动态取自模型真实包围盒顶面（precise = true）。
 */

import * as THREE from 'three';

const LABELS = [
  {
    id: 'shanghai-tower',
    name: '上海中心大厦',
    en: 'Shanghai Tower · 632 m',
    accent: '#6f9cb5',
    lift: 22,
  },
  {
    id: 'swfc',
    name: '上海环球金融中心',
    en: 'SWFC · 492 m',
    accent: '#7693a6',
    lift: 20,
  },
  {
    id: 'jin-mao',
    name: '金茂大厦',
    en: 'Jin Mao Tower · 421 m',
    accent: '#b6a17a',
    lift: 18,
  },
  {
    id: 'oriental-pearl',
    name: '东方明珠广播电视塔',
    en: 'Oriental Pearl Tower · 468 m',
    accent: '#c2a0a2',
    lift: 22,
  },
  {
    id: 'customs-house',
    name: '上海海关大楼',
    en: 'Customs House · 1927',
    accent: '#8b8578',
    lift: 12,
  },
  {
    id: 'hsbc-building',
    name: '汇丰银行大楼',
    en: 'HSBC Building · Bund No.12',
    accent: '#9c8c72',
    lift: 12,
  },
  {
    id: 'sassoon-house',
    name: '和平饭店（沙逊大厦）',
    en: 'Peace Hotel · Bund No.20',
    accent: '#4d7362',
    lift: 13,
  },
  {
    id: 'peoples-heroes-monument',
    name: '人民英雄纪念塔',
    en: "People's Heroes Monument · 60 m",
    accent: '#9e998c',
    lift: 8,
  },
  {
    id: 'broadway-mansions',
    name: '上海大厦',
    en: 'Broadway Mansions · 1934',
    accent: '#b68656',
    lift: 14,
  },
  {
    id: 'post-office',
    name: '上海邮政总局',
    en: 'General Post Office · 1924',
    accent: '#528271',
    lift: 13,
  },
  {
    id: 'waibaidu',
    name: '外白渡桥',
    en: 'Waibaidu Bridge · 1908',
    accent: '#8d9196',
    lift: 10,
  },
  {
    id: 'nanpu',
    name: '南浦大桥',
    en: 'Nanpu Bridge · 1991',
    accent: '#6f7c88',
    lift: 18,
  },
  {
    id: 'mercedes-benz-arena',
    name: '梅赛德斯-奔驰文化中心',
    en: 'Mercedes-Benz Arena · Expo',
    accent: '#6e7c86',
    lift: 16,
  },
  {
    id: 'china-art-palace',
    name: '中华艺术宫',
    en: 'China Art Palace · Expo',
    accent: '#b83232',
    lift: 16,
  },
];

function labelTexture(label, theme = 'light') {
  const isDark = theme === 'dark';
  const dpr = 2;
  const padX = 26;
  const w = 540;
  const h = 152;

  const canvas = document.createElement('canvas');
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const r = 18;
  const traceRoundedRect = () => {
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h);
    ctx.quadraticCurveTo(0, h, 0, h - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
  };

  traceRoundedRect();
  if (isDark) {
    // 夜间深色半透明毛玻璃风格（与顶部/左下角暗色 HUD 视觉统一）
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, 'rgba(18, 28, 48, 0.84)');
    bgGrad.addColorStop(1, 'rgba(12, 20, 36, 0.80)');
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(148, 188, 232, 0.36)';
    ctx.stroke();

    // 顶缘极细玻璃高光边
    ctx.save();
    traceRoundedRect();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, 0, w, 3);
    ctx.fillStyle = label.accent;
    ctx.fillRect(0, 0, 10, h);
    ctx.restore();

    ctx.fillStyle = '#e8f0f8';
    ctx.font = '600 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label.name, padX + 8, 66);

    ctx.fillStyle = '#96acc8';
    ctx.font = '400 23px "Segoe UI", "PingFang SC", sans-serif';
    ctx.fillText(label.en, padX + 9, 108);
  } else {
    ctx.fillStyle = 'rgba(252, 250, 246, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(44, 44, 42, 0.16)';
    ctx.stroke();

    ctx.save();
    traceRoundedRect();
    ctx.clip();
    ctx.fillStyle = label.accent;
    ctx.fillRect(0, 0, 9, h);
    ctx.restore();

    ctx.fillStyle = '#2c2c2a';
    ctx.font = '600 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label.name, padX + 8, 66);

    ctx.fillStyle = '#8a8880';
    ctx.font = '400 23px "Segoe UI", "PingFang SC", sans-serif';
    ctx.fillText(label.en, padX + 9, 108);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return { tex, aspect: w / h };
}

export function buildLabels(anchors) {
  const root = new THREE.Group();
  root.name = 'Labels';
  const stats = { count: 0, items: [] };
  const labelEntries = [];

  for (const label of LABELS) {
    const anchor = anchors[label.id];
    if (!anchor) continue;

    const light = labelTexture(label, 'light');
    const dark = labelTexture(label, 'dark');
    const hWorld = 0.021;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: light.tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: false,
        fog: false,
      }),
    );
    sprite.scale.set(hWorld * light.aspect, hWorld, 1);
    sprite.position.set(anchor.x, anchor.y + label.lift, anchor.z);
    sprite.renderOrder = 999;
    sprite.name = `Label:${label.id}`;

    // 补充细指引线：从建筑屋顶精确锚点竖直连向浮标底部，强化归属感
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(anchor.x, anchor.y + 0.8, anchor.z),
      new THREE.Vector3(anchor.x, anchor.y + label.lift - 1.5, anchor.z),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: label.accent,
      transparent: true,
      opacity: 0.72,
      fog: false,
    });
    const leaderLine = new THREE.Line(lineGeo, lineMat);
    leaderLine.name = `LabelLine:${label.id}`;
    leaderLine.renderOrder = 998;
    root.add(leaderLine);

    sprite.userData = {
      id: label.id,
      anchorY: anchor.y,
      baseLift: label.lift,
      baseHeight: hWorld,
      aspect: light.aspect,
      leaderLine,
    };
    root.add(sprite);
    labelEntries.push({ sprite, lineMat, lightTex: light.tex, darkTex: dark.tex, accent: label.accent });

    stats.count += 1;
    stats.items.push({
      id: label.id,
      name: label.name,
      at: [anchor.x, Math.round((anchor.y + label.lift) * 100) / 100, anchor.z],
    });
  }

  function setTheme(theme = 'light') {
    const isDark = theme === 'dark';
    for (let i = 0; i < labelEntries.length; i += 1) {
      const item = labelEntries[i];
      const nextMap = isDark ? item.darkTex : item.lightTex;
      if (item.sprite.material.map !== nextMap) {
        item.sprite.material.map = nextMap;
        item.sprite.material.needsUpdate = true;
      }
      // 夜间深色卡片自身低亮度不触发 Bloom，保持轻微清晰对比度即可
      item.sprite.material.color.setHex(isDark ? 0xe0eaf6 : theme === 'sunset' ? 0xe8e2d8 : 0xffffff);
      item.lineMat.opacity = isDark ? 0.62 : 0.72;
    }
  }

  function dispose() {
    for (const item of labelEntries) {
      item.lightTex.dispose();
      item.darkTex.dispose();
      item.sprite.material.dispose();
      item.lineMat.dispose();
    }
  }

  return { group: root, stats, setTheme, dispose };
}

export const LABEL_IDS = LABELS.map((l) => l.id);
