import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
const root=new URL('.',import.meta.url).pathname;
export default defineConfig({root,base:'./',plugins:[react(),{name:'fixture-only-unrelated-shell-ports',enforce:'pre',resolveId(source,importer){
 if(importer?.endsWith('/src/renderer/App.tsx')&&source.startsWith('./')&&!['./components/LocalAssistantDock','./social/localAssistantAccountBoundary'].includes(source))return resolve(root,'shell-stubs.tsx');
 if(importer?.endsWith('/src/renderer/components/LocalAssistantDock.tsx')&&source==='../store')return resolve(root,'shell-stubs.tsx');
 if(source.includes('firebase')||source.includes('/social/SocialProvider')||source.includes('/social/VoiceProvider'))throw Error('QA fixture cannot load auth or backend');
}}],build:{outDir:resolve(root,'dist'),emptyOutDir:true}});
