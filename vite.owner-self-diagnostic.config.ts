import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
// Standalone output, no current website, hosting config or SW changes.
export default defineConfig({
  root: resolve(__dirname, 'src/owner-self-diagnostic'),
  base: '/owner-self-diagnostic/',
  plugins: [react()],
  build: { outDir: resolve(__dirname, 'dist/owner-self-diagnostic'), emptyOutDir: true },
});
