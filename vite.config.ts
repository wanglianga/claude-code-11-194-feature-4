import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 相对基址：构建产物可放到任意静态目录 / 子路径下托管。
// 多页面：校样台主页 index.html + 送样标签底图 export/index.html
// （相对路径由 Vite 的 process.cwd() 解析，构建时工作目录即项目根）。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'esnext',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        main: 'index.html',
        export: 'export/index.html',
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
