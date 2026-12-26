import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
const root=new URL('.',import.meta.url).pathname;
export default defineConfig({
 root,base:'./',plugins:[react(),{
  name:'qa-no-native-bridge-or-auth',
  enforce:'pre',
  resolveId(source,importer){
   if(source==='./native'&&importer?.endsWith('/src/mobile/launcherIcon.ts'))return resolve(root,'native-icon-stub.ts');
   if(source.includes('firebase')||source.includes('/social/SocialProvider')||source.includes('/social/VoiceProvider'))throw Error('QA fixture must not load auth/backend: '+source);
  }
 }],
 build:{outDir:resolve(root,'dist'),emptyOutDir:true,rollupOptions:{input:{index:resolve(root,'index.html'),desktop:resolve(root,'desktop.html'),mobile:resolve(root,'mobile.html'),web:resolve(root,'web.html')}}}
});
