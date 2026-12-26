import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
const root=new URL('.',import.meta.url).pathname;
export default defineConfig({root,base:'./',plugins:[react(),{name:'fixture-only-store',enforce:'pre',resolveId(source,importer){if(source==='../store'&&importer?.endsWith('/src/renderer/pages/Modrinth.tsx'))return resolve(root,'store.ts');if(source.includes('firebase')||source.includes('/social/'))throw Error('QA fixture cannot load auth or backend');}}],build:{outDir:resolve(root,'dist'),emptyOutDir:true}});
