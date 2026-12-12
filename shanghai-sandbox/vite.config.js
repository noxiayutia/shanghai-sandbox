import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

const resolvePath = (p) => fileURLToPath(new URL(p, import.meta.url));

// 多页应用：一栋建筑一个 html 入口，构建后各自产出独立页面（可以单独甩给别人看）。
// base 用相对路径，方便后续并进主沙盘或部署到任意子目录。
export default defineConfig({
  base: './',
  server: {
    port: 5174,
    open: false,
    host: '127.0.0.1',
  },
  preview: {
    port: 4174,
    host: '127.0.0.1',
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input: {
        index: resolvePath('./index.html'),
        // 浦西 · 外滩
        customs: resolvePath('./customs.html'),
        hsbc: resolvePath('./hsbc.html'),
        peace: resolvePath('./peace.html'),
        // 浦西 · 苏州河北岸
        broadway: resolvePath('./broadway.html'),
        monument: resolvePath('./monument.html'),
        waibaidu: resolvePath('./waibaidu.html'),
        // 浦东 · 陆家嘴
        orientalPearl: resolvePath('./oriental-pearl.html'),
        jinMao: resolvePath('./jin-mao.html'),
        swfc: resolvePath('./swfc.html'),
        shanghaiTower: resolvePath('./shanghai-tower.html'),
        // 浦东 · 世博
        artPalace: resolvePath('./art-palace.html'),
        arena: resolvePath('./arena.html'),
      },
    },
  },
});
