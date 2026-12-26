import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
// Exact product renderer input, target, base, React transform and build output layout.
// No main launcher entrypoint, no public assets, no auth, no product release build-info.
const root=resolve(import.meta.dirname,'..');
export default defineConfig({
 root:resolve(root,'src/renderer'),
 base:'./',
 plugins:[react()],
 publicDir:false,
 resolve:{alias:{'@shared':resolve(root,'src/shared')}},
 build:{outDir:resolve(root,'dist/renderer'),emptyOutDir:true,target:'chrome130',
  rollupOptions:{input:{assistant:resolve(root,'src/renderer/assistant-inference.html')}}}
});
