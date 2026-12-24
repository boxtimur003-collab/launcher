import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeCrash,saferHeapIncrease,removeRejectedJvmArg,isCrashClue,type CrashContext,type CrashSource} from '../src/shared/crashDiagnosis';
const d=(text:string,context?:CrashContext,source:CrashSource='console')=>analyzeCrash({code:1,lines:text.split('\n').map(text=>({source,text})),context});
test('Java version extracted from class format',()=>{const r=d('java.lang.UnsupportedClassVersionError: Foo compiled by a more recent Java runtime (class file version 65.0)');assert.equal(r.kind,'java-version');assert.match(r.explanation,/Java 21/);assert.equal(r.fix,undefined)});
test('heap suggestion bounded to measured memory, native memory never raised',()=>{
 assert.deepEqual(d('java.lang.OutOfMemoryError: Java heap space',{ramMb:2048,totalMb:8192,freeMb:6144}).fix,{kind:'memory',fromMb:2048,toMb:3072});
 assert.equal(saferHeapIncrease({ramMb:4096,totalMb:8192,freeMb:2800}),null);
 assert.equal(saferHeapIncrease({ramMb:2048,totalMb:8192,freeMb:6144,customHeap:true}),null);
 assert.equal(d('java.lang.OutOfMemoryError: Java heap space').fix,undefined);
 assert.equal(d('Could not reserve enough space for 4194304KB object heap',{ramMb:2048,totalMb:8192,freeMb:6144}).kind,'native-memory');
 assert.equal(d('java.lang.OutOfMemoryError: Requested array size exceeds VM limit').fix,undefined);
});
test('only actual rejected custom option can be removed; other quoting retained',()=>{
 assert.deepEqual(d("Unrecognized VM option 'UseConcMarkSweepGC'",{customJvmArgs:['-XX:+UseConcMarkSweepGC']}).fix,{kind:'remove-jvm-option',option:'-XX:+UseConcMarkSweepGC'});
 assert.equal(removeRejectedJvmArg('-Xmx4G -Dhello="two words" -XX:+UseConcMarkSweepGC','-XX:+UseConcMarkSweepGC'),'-Xmx4G -Dhello="two words"');
 assert.equal(removeRejectedJvmArg('-XX:+Other','-XX:+UseConcMarkSweepGC'),null);
 assert.equal(d("Unrecognized VM option 'UseG1GC'").fix,undefined);
});
test('missing Fabric and Forge dependency named precisely, no auto change',()=>{
 const r=d("Mod 'Sodium Extra' (sodium-extra) 0.6.1 requires any version of fabric-api, which is missing!");
 assert.equal(r.kind,'missing-dependency');assert.match(r.explanation,/Sodium Extra/);assert.match(r.explanation,/fabric-api/);assert.equal(r.fix,undefined);
 assert.match(d("Missing or unsupported mandatory dependencies:\nMod ID: 'forgeconfigapiport', Requested by:'example', Expected range:'[21,)', Actual version:'[MISSING]'").explanation,/forgeconfigapiport/);
});
test('mod version, duplicate, Mixin distinguish',()=>{
 assert.equal(d("Mod 'Better' (better) 2.0 requires version 1.21.1 of minecraft, but only 1.20.1 is present!").kind,'mod-version');
 assert.equal(d('Found duplicate mods').kind,'duplicate-mod');
 const r=d('MixinTransformerError: unexpected critical error\nMixin [example.mixins.json] from mod examplemod failed');assert.equal(r.kind,'mod-conflict');assert.equal(r.confidence,'likely');assert.match(r.explanation,/examplemod/);
});
test('graphics only actual driver signature or problematic GPU frame',()=>{
 assert.equal(d('GLFW error 65542: WGL driver does not appear to support OpenGL').kind,'graphics');
 assert.equal(d('# EXCEPTION_ACCESS_VIOLATION\n# Problematic frame:\n# C [nvoglv64.dll+0x1337]',undefined,'jvm-report').kind,'graphics');
 assert.equal(d('# EXCEPTION_ACCESS_VIOLATION\n# Problematic frame:\n# C [jvm.dll+0x1337]\nDynamic libraries:\nnvoglv64.dll',undefined,'jvm-report').kind,'native-crash');
});
test('current report takes precedence, unknown exit stays unknown, no invented diagnosis',()=>{
 assert.equal(analyzeCrash({lines:[{source:'console',text:'java.lang.OutOfMemoryError: Java heap space'},{source:'crash-report',text:'GLFW error 65542'}]}).kind,'graphics');
 assert.equal(analyzeCrash({code:-1073741819,lines:[{source:'console',text:'[INFO] Minecraft loaded'}]}).kind,'unknown');
 assert.equal(analyzeCrash({code:null,signal:'SIGKILL',lines:[]}).kind,'unknown');
 assert.equal(isCrashClue('[INFO] Saving chunks'),false);assert.equal(isCrashClue('java.lang.OutOfMemoryError: Java heap space'),true);
});
