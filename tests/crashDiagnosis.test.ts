import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeCrash,saferHeapIncrease,removeRejectedJvmArg,isCrashClue,safeCrashReport,type CrashContext,type CrashSource} from '../src/shared/crashDiagnosis';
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

test('structured Fabric cards keep each name, ID, exact installed and required versions distinct',()=>{
 const r=d("[13:02:24] [main/ERROR]: Mod 'Sodium Extra' (sodium-extra) 0.6.1 requires version 0.108.0 or later of mod 'Fabric API' (fabric-api), which is missing!\n - Mod 'Example' (example) 2.0 requires version 1.21.1 of 'Minecraft' (minecraft), but only the wrong version is present: 1.20.1!\n - Mod 'Second' (second) 1.0 requires version 2.0 of libfoo, but only 1.0 is present!");
 assert.equal(r.modIssues?.length,3); assert.equal(r.confidence,'clear');
 assert.deepEqual(r.modIssues?.[0]?.mod,{name:'Sodium Extra',id:'sodium-extra',version:'0.6.1'});
 assert.deepEqual(r.modIssues?.[0]?.dependency,{name:'Fabric API',id:'fabric-api'});
 assert.equal(r.modIssues?.[0]?.required,'0.108.0 или новее');
 assert.equal(r.modIssues?.[0]?.kind,'missing');assert.equal(r.modIssues?.[0]?.installed,undefined);
 assert.equal(r.modIssues?.[1]?.required,'1.21.1');assert.equal(r.modIssues?.[1]?.installed,'1.20.1');
 assert.equal(r.modIssues?.[2]?.installed,'1.0');assert.equal(r.modIssues?.[2]?.dependency?.id,'libfoo');
 assert.equal(r.fix,undefined);
 assert.doesNotMatch(safeCrashReport(r,'runtime',1),/Sodium|fabric-api|Example|Second|libfoo|1\.20\.1/);
});
test('Forge/NeoForge tuple distinguishes installed version from absence despite generic heading',()=>{
 const r=d("Missing or unsupported mandatory dependencies:\nMod ID: 'forgeconfigapiport', Requested by:'example', Expected range:'[21,)', Actual version:'20.4.0'\nMod ID: 'jade', Requested by:'addon', Expected range:'[14,15)', Actual version:'[MISSING]'");
 assert.equal(r.modIssues?.length,2);
 assert.equal(r.modIssues?.[0]?.kind,'version');assert.equal(r.modIssues?.[0]?.mod.id,'example');
 assert.equal(r.modIssues?.[0]?.required,'[21,)');assert.equal(r.modIssues?.[0]?.installed,'20.4.0');
 assert.equal(r.modIssues?.[1]?.kind,'missing');assert.equal(r.modIssues?.[1]?.mod.id,'addon');
 assert.equal(r.modIssues?.[1]?.dependency?.id,'jade');
 assert.equal(d("Missing or unsupported mandatory dependencies:").modIssues,undefined);
 assert.notEqual(d("Missing or unsupported mandatory dependencies:").kind,'missing-dependency');
});
test('paired Forge crash report lines require the same dependency and source; no guessed cards',()=>{
 const r=d("Failure message: Mod demo requires forge 47.2.0 or above\nCurrently, forge is 47.1.0",undefined,'crash-report');
 assert.equal(r.modIssues?.[0]?.mod.id,'demo');assert.equal(r.modIssues?.[0]?.required,'47.2.0 или новее');assert.equal(r.modIssues?.[0]?.installed,'47.1.0');
 const r2=d("Failure message: Mod example requires libfoo >=2.0\nCurrently, libfoo is not installed",undefined,'crash-report');
 assert.equal(r2.modIssues?.[0]?.kind,'missing');assert.equal(r2.modIssues?.[0]?.required,'>=2.0');
 assert.equal(d("Failure message: Mod demo requires forge 47.2.0 or above\nCurrently, minecraft is 1.20.1").modIssues,undefined);
 assert.equal(d("Failure message: Mod demo requires forge 47.2.0 or above\nFailure message: Mod other requires minecraft 1.21\nCurrently, forge is 47.1.0").modIssues,undefined);
 assert.equal(analyzeCrash({lines:[{source:'console',text:'Failure message: Mod demo requires xyz 2.0'},{source:'minecraft-log',text:'Currently, xyz is 1.0'}]}).modIssues,undefined);
});
test('explicit conflict and named duplicate, generic headings never become IDs',()=>{
 const r=d("Mod 'First' (first) 1.2 is incompatible with version 3.0 of mod 'Second' (second), but a matching version is present: 3.0!\nDuplicate mod ID: 'extra'");
 assert.equal(r.modIssues?.[0]?.kind,'incompatible');assert.equal(r.modIssues?.[0]?.dependency?.id,'second');
 assert.equal(r.modIssues?.[0]?.required,'3.0');assert.equal(r.modIssues?.[0]?.installed,'3.0');
 assert.equal(r.modIssues?.[1]?.kind,'duplicate');assert.equal(r.modIssues?.[1]?.mod.id,'extra');
 assert.equal(d('Found duplicate mods').modIssues,undefined);
 assert.equal(d('Duplicate mod ID:').modIssues,undefined);
 assert.equal(d("Mod 'Example' (example) 1.0 requires version 2.0 of libfoo, but maybe it is installed!").modIssues,undefined);
});
test('structured details survive a long valid logger prefix, deduplicate and stay bounded',()=>{
 const line="Mod 'Example' (example) 1.0 requires any version of fabric-api, which is missing!";
 const prefix=('['+'x'.repeat(91)+'] ').repeat(5);
 const r=d(prefix+line+'\n'+line);
 assert.equal(r.modIssues?.length,1);assert.equal(r.modIssues?.[0]?.required,'Любая версия');
 assert.equal(r.modIssues?.[0]?.evidence[0]?.text.length,500);
 assert.ok(isCrashClue("Mod 'Example' (example) 1.0 requires version 2.0 of library, but only 1.0 is present!"));
 assert.ok(isCrashClue('Currently, library is 1.0'));
 assert.equal(d(Array.from({length:14},(_,i)=>'Duplicate mod ID: item'+i).join('\n')).modIssues?.length,8);
});
test('explicit console detail can refine only generic mod report; graphics priority and unknown fallback retained',()=>{
 const line="Mod 'Example' (example) 1.0 requires any version of xyz, which is missing!";
 assert.equal(analyzeCrash({lines:[{source:'console',text:line},{source:'crash-report',text:'Incompatible mod set'}]}).modIssues?.[0]?.dependency?.id,'xyz');
 assert.equal(analyzeCrash({lines:[{source:'console',text:line},{source:'crash-report',text:'GLFW error 65542'}]}).kind,'graphics');
 assert.equal(d('Incompatible mod set').modIssues,undefined);
 assert.equal(d('Incompatible mod set').confidence,'likely');
});

test('current Fabric range and real Forge duplicate report format show exact names and local jar names',()=>{
 const r=d("Mod 'Kilt: Example' (kilt) 1.0.0 requires any version between 1.21.5- (inclusive) and 1.21.6- (exclusive) of 'Minecraft' (minecraft), but only the wrong version is present: 1.21.4!\nMod ID: 'viewmod' from mod files: viewmod-1.0.jar, compatible-view-2.0.jar");
 assert.equal(r.modIssues?.[0]?.required,'любая версия между 1.21.5- (включительно) и 1.21.6- (не включая)');
 assert.equal(r.modIssues?.[0]?.mod.name,'Kilt: Example');assert.equal(r.modIssues?.[0]?.installed,'1.21.4');
 assert.deepEqual(r.modIssues?.[1]?.files,['viewmod-1.0.jar','compatible-view-2.0.jar']);
 assert.doesNotMatch(safeCrashReport(r,'runtime',1),/viewmod|compatible-view/);
});
test('Quilt native English report from SolverErrorHelper: missing, wrong versions, breakage and unknown requester ID',()=>{
 const r=d("Example Quilt Mod requires version >=2.0 of group.mod:libxyz, which is missing!\nSecond Example requires version [2.0,3.0) of libxyz, but only wrong versions are present:\n\n- version 1.0 from <mods>/libxyz-1.jar\n- version 4.0 provided by Other mod from <mods>/other-4.jar\nThird Example breaks all versions of conflicting, which is present!\nDuplicate mandatory mod ids [someid]",undefined,'crash-report');
 assert.equal(r.modIssues?.length,4);
 assert.equal(r.modIssues?.[0]?.mod.name,'Example Quilt Mod');
 assert.equal(r.modIssues?.[0]?.mod.id,undefined);
 assert.equal(r.modIssues?.[0]?.dependency?.id,'libxyz');
 assert.equal(r.modIssues?.[1]?.installed,'1.0, 4.0');
 assert.equal(r.modIssues?.[2]?.kind,'incompatible');
 assert.equal(r.modIssues?.[2]?.required,'Все версии');
 assert.equal(r.modIssues?.[3]?.mod.id,'someid');
 assert.equal(d("2 mods requires any version of xyz, which is missing!",undefined,'crash-report').modIssues,undefined);
});

test('core dependency guidance never suggests installing the game or loader as an ordinary mod',()=>{
 const r=d("Mod ID: 'minecraft', Requested by:'example', Expected range:'[1.21,)', Actual version:'[MISSING]'");
 assert.equal(r.modIssues?.[0]?.kind,'missing');assert.match(r.steps[0]!,/настройках сборки/);assert.doesNotMatch(r.steps[0]!,/Установите/);
 const j=d("Mod 'Example' (example) 1.0 requires version 21 or later of 'OpenJDK 64-Bit Server VM' (java), but only the wrong version is present: 17!");
 assert.equal(j.kind,'java-version');assert.match(j.explanation,/Example.*21.*17/);
});
