import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
const root=new URL('.',import.meta.url).pathname;
export default defineConfig({root,base:'./',plugins:[react(),{name:'synthetic-owner-only',enforce:'pre',resolveId(source,importer){if(importer?.endsWith('/src/renderer/components/TurnRelayCheck.tsx')&&(source==='../social/TurnProvider'||source==='../social/firebase'))return resolve(root,'synthetic.ts');if(/firebase|\/social\/|\/store$/.test(source))throw Error('QA fixture must not load backend: '+source);}}],build:{outDir:resolve(root,'dist'),emptyOutDir:true,rollupOptions:{input:resolve(root,'turn.html')}}});
