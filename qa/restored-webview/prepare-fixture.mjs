
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const root=process.cwd();
if(process.env.GITHUB_REF!=='refs/heads/qa/android-next-restored-webview-dec30'||process.env.TIMOR_QA_RESTORED!=='1')throw Error('QA-only branch and env required');
const collect=new Set();
for(const dir of ['src','web/assets']){
 const walk=(folder)=>{for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
  const file=path.join(folder,entry.name);if(entry.isDirectory())walk(file);
  else if(/\.(tsx?|[mc]?js)$/.test(file)){
   const tree=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
   const visit=node=>{if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)&&node.moduleSpecifier.text.startsWith('firebase/')){
     const named=node.importClause?.namedBindings;
     if(named&&ts.isNamedImports(named))for(const e of named.elements)if(!e.isTypeOnly&&!node.importClause?.isTypeOnly)collect.add((e.propertyName??e.name).text);
   }ts.forEachChild(node,visit);};visit(tree);
  }
 }};walk(dir)
}
for(const symbol of ['get','ref','query','limitToLast','onValue','onChildAdded','onChildChanged','onChildRemoved','set','remove','update','push','serverTimestamp','onDisconnect','getDatabase','onAuthStateChanged','onIdTokenChanged','getDoc','getDocFromServer','onSnapshot','doc','collection','getIdToken','deleteDoc'])collect.add(symbol);
const backend=path.resolve('qa/restored-webview/backend.mjs'), native=path.resolve('qa/restored-webview/native.mjs');
const virtual='\0qa-local-fixture-sdk';
const content='import * as local from '+JSON.stringify(backend)+';\n'+[...collect].filter(x=>/^[A-Za-z_$][\w$]*$/.test(x)).map(name=>'export const '+name+'=local.'+name+'??(()=>{throw Error("QA fixture blocks '+name+'")});').join('\n');
const config=`import original from './vite.mobile.config';import path from 'node:path';
const backend=${JSON.stringify(backend)},native=${JSON.stringify(native)},virtual=${JSON.stringify(virtual)},content=${JSON.stringify(content)};
const qa={name:'isolated-local-fixture',enforce:'pre',resolveId(source,importer){
 if(source.startsWith('firebase/'))return virtual;
 if(importer&&source.startsWith('.')){
  const resolved=path.resolve(path.dirname(importer.split('?')[0]),source).replace(/\\.[tm]?[jt]sx?$/,'');
  if(resolved===path.resolve('src/renderer/social/firebase'))return backend;
  if(resolved===path.resolve('src/mobile/native'))return native;
 }
 return null;
},load(id){if(id===virtual)return content;}};
export default {...original,plugins:[qa,...original.plugins],build:{...original.build,emptyOutDir:true}};
`;
fs.writeFileSync('vite.qa-restored.config.ts',config);
const html='src/mobile/index.html';
let h=fs.readFileSync(html,'utf8');
if(!h.includes('src="./main.tsx"'))throw Error('Unexpected mobile entry');
h=h.replace('</head>','<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'"></head>').replace('src="./main.tsx"','src="./qa-restored-entry.ts"');
fs.writeFileSync(html,h);
fs.writeFileSync('src/mobile/qa-restored-entry.ts',`
const key='timor.qa.synthetic-profile-v1',value='synthetic-profile-only';
const previous=localStorage.getItem(key);
if(previous===null){localStorage.setItem(key,value);console.log('QA_LOCAL_PROFILE_SEEDED')}else if(previous===value){console.log('QA_LOCAL_PROFILE_RESTORED')}else{throw new Error('Unexpected QA fixture profile')}
localStorage.setItem('timor.permissions.explained.v1','1');
window.addEventListener('error',e=>console.error('QA_JS_ERROR',e.message));
window.addEventListener('unhandledrejection',()=>console.error('QA_JS_ERROR unhandled rejection'));
void import('./main');
`);
console.log('QA temporary Vite config generated; exact source components untouched.');
