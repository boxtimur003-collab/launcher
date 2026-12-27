import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url)),renderer=resolve(root,'../src/renderer');
const stubs=new Set(['store','social/TurnProvider','social/SocialProvider','social/profiles','social/OwnerProvider','social/audioDevices','social/model','social/ringtone','social/Gate','social/firebase','components/GlobalVisualSettings','components/AccountManager','components/media','components/ConnectionSection','components/Avatar','components/ProfileModal','components/SoundCheck','components/TurnSection','components/OwnerSection'].map(x=>resolve(renderer,x)));
for(const f of ['native','update','ProfileEdit'])stubs.add(resolve(root,'../src/mobile',f));
export default defineConfig({root,base:'./',plugins:[{name:'synthetic-provider-only',enforce:'pre',resolveId(source,importer){if(importer&&source.startsWith('.')&&stubs.has(resolve(dirname(importer),source).replace(/\.tsx?$/,'')))return resolve(root,'stubs.tsx');}},react()],build:{outDir:resolve(root,'dist'),emptyOutDir:true},resolve:{alias:[]}});
