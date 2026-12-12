/**
 * 上海精细化建筑单体库 · 沙逊大厦（和平饭店北楼）· 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = peace）。
 */

import { createPeaceHotel } from '../models/peace-hotel.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'peace', create: createPeaceHotel });
