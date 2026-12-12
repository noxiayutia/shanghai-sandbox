#!/usr/bin/env node
/**
 * 把四个页面分别打成「单个 HTML 文件」——three.js 与场景代码全部内联，
 * 双击就能用浏览器打开，不需要本地服务器、不需要联网、不需要装任何东西。
 *
 *   node tools/build-offline.mjs                  # 输出到 dist-offline/
 *   node tools/build-offline.mjs --out ../预览     # 输出到指定目录
 *
 * esbuild 是 vite 自带的依赖，不用额外安装；但需要先 npm install。
 * 注意：这个脚本只负责「打包成可分享的单文件」，日常开发请用 npm run dev。
 */

import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const PAGES = [
  { html: 'index.html', entry: 'src/main.js', out: '01-东方明珠.html' },
  { html: 'customs.html', entry: 'src/customs-main.js', out: '02-海关大楼.html' },
  { html: 'bund.html', entry: 'src/bund-main.js', out: '03-上海外滩总沙盘.html' },
  { html: 'waibaidu-bridge.html', entry: 'src/waibaidu-main.js', out: '04-外白渡桥河口（历史对照）.html' },
];

const outFlag = process.argv.indexOf('--out');
const outDir = resolve(root, outFlag > -1 ? process.argv[outFlag + 1] : 'dist-offline');
await mkdir(outDir, { recursive: true });

for (const page of PAGES) {
  const bundled = await build({
    entryPoints: [join(root, page.entry)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    write: false,
    charset: 'utf8',
    legalComments: 'none',
  });

  // 代码里若出现 </script> 会提前闭合标签，转义一下
  const code = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

  let html = await readFile(join(root, page.html), 'utf8');
  const tag = `<script type="module" src="/${page.entry}"></script>`;
  if (!html.includes(tag)) {
    throw new Error(`${page.html} 里找不到入口标签：${tag}`);
  }
  // 必须用函数形式替换：压缩后的代码里有 `$`` `$&` 这类序列，
  // 直接传字符串会被 String.replace 当成替换模式，把 HTML 片段插进 JS 里
  html = html.replace(tag, () => `<script>\n${code}\n</script>`);

  // 页面里剩下的内联 module 脚本没有 import，降级成普通脚本，file:// 下更稳
  html = html.replaceAll('<script type="module">', '<script>');

  await writeFile(join(outDir, page.out), html, 'utf8');
  const mb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
  console.log(`✓ ${page.out}  ${mb} MB`);
}

console.log(`\n输出目录：${outDir}`);
