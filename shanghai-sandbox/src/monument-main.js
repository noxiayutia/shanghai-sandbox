/**
 * 上海精细化建筑单体库 · 上海市人民英雄纪念塔 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = monument）。
 */

import { createPeoplesHeroesMonument } from '../models/peoples-heroes-monument.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'monument', create: createPeoplesHeroesMonument });
