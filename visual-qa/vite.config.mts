import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
const root=new URL('.',import.meta.url).pathname;
export default defineConfig({root,base:'./',plugins:[react(),{name:'no-firebase-native-or-social',enforce:'pre',resolveId(source){if(/firebase|\/social\/|\/store$/.test(source))throw Error('QA fixture must not load backend: '+source);}}],build:{outDir:resolve(root,'dist'),emptyOutDir:true,rollupOptions:{input:resolve(root,'followup.html')}}});
