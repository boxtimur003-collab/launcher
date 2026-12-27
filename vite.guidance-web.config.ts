import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
// Standalone output is deliberately outside web/; no hosting deploy or SW mutation.
export default defineConfig({
  root: resolve(__dirname, 'src/guidance-web'),
  base: '/help/',
  plugins: [
    {
      name: 'guidance-auth-only',
      enforce: 'pre',
      resolveId(source, importer) {
        if (
          source === './firebase' &&
          importer?.replace(/\\/g, '/').endsWith('/renderer/social/helpGuidanceBoundary.ts')
        )
          return resolve(__dirname, 'src/guidance-web/auth.ts');
        return null;
      },
    },
    react(),
  ],
  build: { outDir: resolve(__dirname, 'dist/guidance-web'), emptyOutDir: true },
});
