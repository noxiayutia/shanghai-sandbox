import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

const resolvePath = (p) => fileURLToPath(new URL(p, import.meta.url));

// 沙盘最终会并到更大的场景里，base 用相对路径，方便后续部署到子目录。
// 多页应用：每个地标一个 html 入口，构建后各自产出独立页面。
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false,
    host: '127.0.0.1',
  },
  preview: {
    port: 4173,
    host: '127.0.0.1',
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input: {
        // 东方明珠
        main: resolvePath('./index.html'),
        // 上海海关大楼
        customs: resolvePath('./customs.html'),
        // 外滩全景骨架
        bund: resolvePath('./bund.html'),
        // 外白渡桥河口
        waibaidu: resolvePath('./waibaidu-bridge.html'),
      },
    },
  },
});
