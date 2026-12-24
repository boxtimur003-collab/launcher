import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { buildDefine } from './scripts/build-info.mjs';

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  define: buildDefine,
  plugins: [react()],
  resolve: { alias: { '@shared': resolve(__dirname, 'src/shared') } },
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome130',
    rollupOptions: { input: { main: resolve(__dirname, 'src/renderer/index.html'), assistant: resolve(__dirname, 'src/renderer/assistant-inference.html') } },
  },
  server: { port: 5173, strictPort: true },
});
