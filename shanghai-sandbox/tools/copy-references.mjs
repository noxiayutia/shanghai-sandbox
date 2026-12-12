/**
 * 构建后把 references/ 原样搬进 dist/references/
 * ---------------------------------------------------------------------------
 * 参考图是「交付物的一部分」而不是构建输入：总览页的卡片封面直接读
 * references/manifest.json 指向的原图，所以 dist 里必须带着它们。
 * manifest.json 本身也一起搬，页面才能数出每栋楼有几张参考图。
 */

import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = `${root}references`;
const to = `${root}dist/references`;

if (!existsSync(from)) {
  console.warn('[copy-references] 没有 references/，跳过');
  process.exit(0);
}

mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log('[copy-references] references/ → dist/references/ 完成');
