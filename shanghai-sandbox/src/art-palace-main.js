/**
 * 上海精细化建筑单体库 · 中华艺术宫（原世博会中国馆）· 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = art-palace）。
 */

import { createChinaArtPalace } from '../models/china-art-palace.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'art-palace', create: createChinaArtPalace });
