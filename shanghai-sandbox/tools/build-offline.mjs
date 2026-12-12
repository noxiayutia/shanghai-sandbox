#!/usr/bin/env node
/**
 * 打「可以直接分享」的离线版：每个预览页各自打成一个独立 HTML，
 * three.js、场景代码、样式全部内联，双击就能在浏览器打开，
 * 不需要本地服务器、不需要联网、不需要装任何东西。
 *
 *   node tools/build-offline.mjs                # 输出到 dist-offline/
 *   node tools/build-offline.mjs --out 某目录     # 输出到指定目录
 *
 * 只有总览页的卡片封面会去读同目录下的 references/，所以分享时
 * 把 references/ 一起带上即可；不带也能打开，只是卡片没有照片。
 */

import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 输出文件名与开发页保持一致，页内链接（含 ?view= 深链）才能原样生效
const PAGES = [
  ['index.html', 'src/index-main.js'],
  ['customs.html', 'src/customs-main.js'],
  ['hsbc.html', 'src/hsbc-main.js'],
  ['peace.html', 'src/peace-main.js'],
  ['broadway.html', 'src/broadway-main.js'],
  ['monument.html', 'src/monument-main.js'],
  ['waibaidu.html', 'src/waibaidu-main.js'],
  ['oriental-pearl.html', 'src/oriental-pearl-main.js'],
  ['jin-mao.html', 'src/jin-mao-main.js'],
  ['swfc.html', 'src/swfc-main.js'],
  ['shanghai-tower.html', 'src/shanghai-tower-main.js'],
  ['art-palace.html', 'src/art-palace-main.js'],
  ['arena.html', 'src/arena-main.js'],
];

const outFlag = process.argv.indexOf('--out');
const outDir = resolve(root, outFlag > -1 ? process.argv[outFlag + 1] : 'dist-offline');
await mkdir(outDir, { recursive: true });

for (const [htmlName, entry] of PAGES) {
  const bundled = await build({
    entryPoints: [join(root, entry)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    write: false,
    charset: 'utf8',
    legalComments: 'none',
    // 页面里有 import './xxx.css'，esbuild 需要一个输出目录才会把 CSS 单独吐出来
    outdir: outDir,
    loader: { '.css': 'css', '.json': 'json' },
  });

  const outputs = bundled.outputFiles || [];
  const js = outputs.find((f) => f.path.endsWith('.js'));
  const css = outputs.find((f) => f.path.endsWith('.css'));
  if (!js) throw new Error(`${entry} 没有产出 JS`);

  // 代码里若出现 </script> 会提前闭合标签，转义一下
  const code = js.text.replace(/<\/script/gi, '<\\/script');

  let html = await readFile(join(root, htmlName), 'utf8');
  const tag = `<script type="module" src="/${entry}"></script>`;
  if (!html.includes(tag)) throw new Error(`${htmlName} 里找不到入口标签：${tag}`);

  // 必须用函数形式替换：压缩代码里有 `$&` 这类序列，字符串替换会被当成替换模式
  html = html.replace(
    tag,
    () =>
      `${css ? `<style>\n${css.text}\n</style>\n` : ''}<script>\n${code}\n</script>`
  );

  await writeFile(join(outDir, htmlName), html, 'utf8');
  const mb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
  console.log(`✓ ${htmlName.padEnd(20)} ${mb} MB`);
}

// 参考图是总览页的封面来源，一起带过去（没有也能跑）
if (existsSync(join(root, 'references'))) {
  await cp(join(root, 'references'), join(outDir, 'references'), { recursive: true });
  console.log('✓ references/ 已随包复制');
}

await writeFile(
  join(outDir, 'HOW-TO-OPEN.txt'),
  [
    '上海精细化建筑单体库 · 离线分享版',
    'Shanghai Refined Building Library — offline edition',
    '',
    '1. 解压整个文件夹（不要只解压单个 html，否则总览页的封面照片会丢）。',
    '2. 双击 index.html，用 Chrome / Edge 打开。',
    '3. 总览页点「3D 预览」进入单栋页；单栋页左上四个按钮切换正视 / 侧视 / 斜俯视 / 顶视。',
    '',
    '操作：左键拖拽旋转 · 滚轮缩放 · 右键平移 · 键盘 1 2 3 4 切视角。',
    '',
    '说明：',
    '· 全部为单文件 HTML，three.js 与几何代码已内联，离线可用，不需要安装任何东西。',
    '· references/ 是建模参考图，总览页卡片封面读的就是它；删掉不影响 3D 页。',
    '· 若浏览器提示「本地文件受限」，改用 Chrome/Edge 打开即可，不要用 IE。',
    '',
  ].join('\n'),
  'utf8'
);

console.log(`\n输出目录：${outDir}`);
