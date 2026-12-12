/**
 * 上海精细化建筑单体库 · 上海海关大楼 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = customs），此处只做工厂挂载。
 */

import { createCustomsHouse } from '../models/customs-house.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'customs', create: createCustomsHouse });
