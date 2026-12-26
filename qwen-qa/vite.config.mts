import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
// Generated QA-only seed instrumented entry. Product source remains exact and no main launcher entry.
const root=resolve(import.meta.dirname,'..');
const variant=process.env.QWEN_QA_VARIANT;
if(variant!=='raw'&&variant!=='compact')throw Error('Explicit QA fixture variant required');
export default defineConfig({
 root:resolve(root,'src/renderer'),base:'./',plugins:[react()],publicDir:false,
 resolve:{alias:{'@shared':resolve(root,'src/shared')}},
 build:{outDir:resolve(root,'dist/renderer',variant),emptyOutDir:true,target:'chrome130',
  rollupOptions:{input:{assistant:resolve(root,'src/renderer','assistant-qa-'+variant+'.html')}}}
});
