import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { buildDefine } from './scripts/build-info.mjs';

/** Общие провайдеры импортируют '../store' лаунчера — на телефоне подменяем его. */
const mobileStore: Plugin = {
  name: 'mobile-store',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source === '../store' && importer?.replace(/\\/g, '/').includes('/renderer/social/')) {
      return resolve(__dirname, 'src/mobile/store.ts');
    }
    return null;
  },
};

export default defineConfig({
  root: resolve(__dirname, 'src/mobile'),
  base: './',
  define: buildDefine,
  plugins: [mobileStore, react()],
  build: { outDir: resolve(__dirname, 'dist/mobile'), emptyOutDir: true },
});
