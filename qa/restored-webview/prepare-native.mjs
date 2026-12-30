
import fs from 'node:fs';
if(process.env.GITHUB_REF!=='refs/heads/qa/android-next-restored-webview-dec30'||process.env.TIMOR_QA_RESTORED!=='1')throw Error('QA-only branch and env required');
const old='io.github.timorlauncher.app.next',id='io.github.timorlauncher.app.qastartup';
for(const file of ['android/app/build.gradle','android/app/src/main/AndroidManifest.xml','android/app/src/main/res/values/strings.xml','capacitor.config.json']){
 let s=fs.readFileSync(file,'utf8').replaceAll(old,id).replaceAll('timorlauncher-next','timorlauncher-qastartup').replaceAll('Timor Launcher Next','Timor QA synthetic startup');
 if(file.endsWith('AndroidManifest.xml')){
  if(!s.includes('xmlns:tools='))s=s.replace('<manifest ','<manifest xmlns:tools="http://schemas.android.com/tools" ');
  s=s.replace(/<uses-permission\s+android:name="android.permission.INTERNET"\s*\/\s*>/g,'');
  s=s.replace('</manifest>','<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />\n</manifest>');
 }
 fs.writeFileSync(file,s);
}
console.log('QA package '+id+'; remove merged INTERNET permission.');
