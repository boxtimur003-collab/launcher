/** Deterministic local diagnosis after a game process has failed. No log text is executed. */
import {extractModConflicts,modConflictAdvice,modReferenceLabel,type ModConflict} from './modConflict';
export type CrashSource='preflight'|'console'|'minecraft-log'|'crash-report'|'jvm-report';
export interface CrashLine { source:CrashSource; text:string }
export type CrashKind='java-start'|'java-version'|'jvm-option'|'heap-memory'|'native-memory'|'missing-dependency'|'mod-version'|'duplicate-mod'|'mod-conflict'|'graphics'|'native-crash'|'disk-space'|'damaged-file'|'file-access'|'unknown';
export type CrashFix={kind:'memory';fromMb:number;toMb:number}|{kind:'remove-jvm-option';option:string};
export interface CrashDiagnosis {kind:CrashKind;confidence:'clear'|'likely'|'unknown';title:string;explanation:string;steps:string[];evidence:CrashLine[];fix?:CrashFix;modIssues?:ModConflict[]}
export interface CrashContext {ramMb?:number;totalMb?:number;freeMb?:number;customHeap?:boolean;customJvmArgs?:string[]}
export interface CrashInput {lines:CrashLine[];code?:number|null;signal?:string|null;context?:CrashContext}
const SPARK=/unsupportedclassversion|class file version|java (?:version|runtime environment)|\bmod\s+['"][^'"]{1,100}['"].{0,180}\b(?:requires|is incompatible with)\b|requires? (?:.*(?:java|minecraft|forge|fabric loader|neoforge|quilt loader)|.*(?:missing|not installed))|missing (?:mandatory |required )?dependenc|missing or unsupported mandatory dependencies|some of your mods are incompatible|incompatible mod|mod resolution|duplicate mod|duplicate mandatory mod ids|duplicatemodsfound|mixin(?:apply|transform|injection|target)|invalidmixin|injectionerror|nosuchmethoderror|noclassdeffounderror|classnotfoundexception|outofmemoryerror|heap space|gc overhead|could not reserve|native memory allocation|insufficient memory|unable to create native thread|unrecognized vm option|unrecognised vm option|invalid (?:maximum|initial) heap size|multiple garbage collectors|improperly specified vm option|could not create the java virtual machine|не удалось запустить java|glfw error|does not appear to support opengl|opengl.*(?:not supported|unsupported)|failed to create window|exception_access_violation|segmentation fault|problematic frame|no space left on device|not enough space on the disk|недостаточно места|zip(?:exception| end)|invalid loc header|could not find or load main class|unable to access jarfile|error opening zip file or jar manifest missing|accessdeniedexception|permission denied|actual version|expected range|requested by|mod id:|failure message:\s*mod\b|currently,\s*[a-z0-9_.-]+\s+is\b|found multiple versions of mod|is incompatible with|only wrong versions are present|\bversion\s+[a-z0-9._+~:-]+\s+(?:provided by|from)\b|\bbreaks\b.*which is present/i;
export function isCrashClue(line:string):boolean{return SPARK.test(line.slice(0,2500))}
function tidy(raw:string,limit=500):string {
  // Remove ANSI escape/control bytes from plain-text rendering.
  // eslint-disable-next-line no-control-regex
  return raw.replace(/\x1b\[[0-9;]*m/g,'').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,' ').trim().slice(0,limit);
}
function pick(lines:CrashLine[],pattern:RegExp):CrashLine|undefined {
 for(const source of ['crash-report','jvm-report','console','minecraft-log'] as const) {
  for(let i=lines.length-1;i>=0;i--){const row=lines[i];if(row.source===source&&pattern.test(row.text))return row;}
 }
 return undefined;
}
function evidence(...rows:(CrashLine|undefined)[]):CrashLine[]{return rows.filter((x):x is CrashLine=>Boolean(x)).filter((x,i,a)=>a.findIndex(y=>y.text===x.text)===i).slice(0,4)}
function quotedMod(line:string):string|null {return (/\bmod\s+['"]([^'"]{1,100})['"]/i.exec(line)??/\bfrom mod\s+([a-z0-9_][a-z0-9_.-]{1,60})\b/i.exec(line))?.[1]??null}
function namedDependency(line:string):string|null {
 const m=/mod id:\s*['"]([^'"]{1,100})['"]/i.exec(line)??/\brequires?\s+(?:any version of\s+|version\s+[^,]{1,75}?\s+of\s+)?(?:mod\s+)?(?:['"]([^'"]{1,100})['"]|([a-z0-9_.-]{2,80}))(?:\s*\([^)]*\))?\s*,?\s+(?:which|but)\b/i.exec(line);
 return m?.[1]??m?.[2]??null;
}
function needJava(line:string):string|null {
 const major=/class file version\s+(\d{2})\./i.exec(line)?.[1];
 if(major&&Number(major)>=45&&Number(major)<=80)return String(Number(major)-44);
 const v=/requires?\s+(?:at least\s+)?(?:java(?:\s+version)?\s+|version\s+)(\d{1,2})(?:\+|\b)/i.exec(line)?.[1];
 return v&&Number(v)>=8&&Number(v)<=36?v:null;
}
export function removeRejectedJvmArg(args:string,option:string):string|null {
 if(!/^-[A-Za-z0-9:+_.=-]{1,150}$/.test(option))return null;
 const tokens=args.match(/(?:[^\s"]+|"[^"]*")+/g)??[];
 const remaining=tokens.filter(t=>t.replace(/"/g,'')!==option);
 return remaining.length<tokens.length?remaining.join(' '):null;
}
export function saferHeapIncrease(ctx:CrashContext|undefined):number|null{
 if(!ctx||ctx.customHeap||!Number.isFinite(ctx.ramMb)||!Number.isFinite(ctx.totalMb)||!Number.isFinite(ctx.freeMb))return null;
 const {ramMb=0,totalMb=0,freeMb=0}=ctx;
 if(ramMb<512||totalMb<4096||freeMb<2048)return null;
 const cap=Math.floor(Math.min(totalMb*.67,totalMb-2048,freeMb-1024)/512)*512;
 const target=Math.min(cap,Math.ceil((ramMb+Math.max(512,Math.min(2048,ramMb*.33)))/512)*512);
 return target>=ramMb+512?target:null;
}
function knownBadCustomOption(ctx:CrashContext|undefined,row:CrashLine):string|null {
 const raw=/unrecogni[sz]ed\s+(?:vm\s+)?option\s*[:=]?\s*['"]?([+-]?[A-Za-z][A-Za-z0-9_:+.=-]{1,100})/i.exec(row.text)?.[1]??/improperly specified vm option\s*['"]([^'"]{1,100})['"]/i.exec(row.text)?.[1];
 if(!raw)return null;const key=(s:string)=>s.replace(/^-XX:/,'').replace(/^[-+]/,'').split('=')[0];
 const arg=ctx?.customJvmArgs?.find(a=>key(a)===key(raw));
 return arg&&/^-[A-Za-z0-9:+_.=-]{1,150}$/.test(arg)?arg:null;
}
function analyzeCrashEvidence(input:CrashInput):CrashDiagnosis {
 const lines=input.lines.slice(-4000).map(row=>({source:row.source,text:tidy(row.text)})).filter(row=>row.text);
 const modIssues=extractModConflicts(input.lines.slice(-4000).map(row=>({source:row.source,text:tidy(row.text,2500)})).filter(row=>row.text));
 const find=(pattern:RegExp)=>pick(lines,pattern);
 const result=(kind:CrashKind,confidence:CrashDiagnosis['confidence'],title:string,explanation:string,steps:string[],rows:(CrashLine|undefined)[],fix?:CrashFix):CrashDiagnosis=>({kind,confidence,title,explanation,steps,evidence:evidence(...rows),...(fix?{fix}:{})});
 const javaStart=find(/не удалось запустить java:|spawn .*java.*(?:ENOENT|EACCES)|createprocess error[=: ]+(?:2|5|193)\b/i);
 if(javaStart)return result('java-start','clear','Java не смогла запуститься','Лаунчер попытался запустить Java, но операционная система не смогла открыть её файл.',
 ['В общих настройках Java проверьте java.exe. Если путь больше не существует, очистите его для автоподбора.','Если Windows блокирует Java, проверьте права пользователя и источник установки.'],[javaStart]);
 const javaVersion=find(/UnsupportedClassVersionError|class file version\s+\d+\.\d+.*(?:recogniz|runtime)|(?:requires|needs)\s+(?:at least\s+)?java(?:\s+version)?\s+\d+|requires?\s+version\s+\d+.*\bjava\b/i);
 if(javaVersion){const v=needJava(javaVersion.text),javaIssue=modIssues.find(issue=>issue.dependency?.id?.toLowerCase()==='java'&&issue.kind==='version');return result('java-version','clear','Несовместимая версия Java',javaIssue?`Мод «${modReferenceLabel(javaIssue.mod)}» требует Java: ${javaIssue.required}. Сейчас: ${javaIssue.installed??'версия не указана'}.`:v?`Один из загружаемых компонентов требует Java ${v} или совместимую версию, которой нет у текущей Java.`:'Один из компонентов сборки не поддерживается запущенной версией Java.',
 ['Проверьте Java в общих настройках: начните с автоподбора для этой версии Minecraft.','Если ошибка относится к конкретному моду, проверьте, подходит ли он для вашей версии игры и Java.'],[javaVersion]);}
 const reserve=find(/could not reserve enough space|insufficient memory for the java runtime environment|native memory allocation.*failed|unable to create (?:new )?native thread|outofmemoryerror: (?:unable to create|direct buffer memory)|os::commit_memory.*failed/i);
 if(reserve)return result('native-memory','clear','Системе не хватило свободной памяти','Java не смогла выделить системную память. Увеличение лимита игры может ухудшить положение.',
 ['Закройте тяжёлые программы и повторите запуск.','Проверьте 64-битную Java и запас памяти для Windows. При необходимости уменьшите лимит в настройках сборки.'],[reserve]);
 const badOption=find(/unrecogni[sz]ed\s+(?:vm\s+)?option|improperly specified vm option|invalid (?:maximum|initial) heap size|multiple garbage collectors selected|conflicting collector combinations|initial heap size set to a larger value than the maximum heap size/i);
 if(badOption){const option=knownBadCustomOption(input.context,badOption);return result('jvm-option','clear','Java не приняла параметры запуска',option?`В дополнительных аргументах этой сборки найден параметр «${option}», который Java отвергла.`:'Java сообщила о недопустимом параметре, размере памяти или сочетании параметров сборщика мусора.',
 ['Проверьте дополнительные аргументы Java в настройках этой сборки.','Уберите ошибочный аргумент или временно вернитесь к стандартным аргументам.'],[badOption],option?{kind:'remove-jvm-option',option}:undefined);}
 const heap=find(/outofmemoryerror:\s*(?:java heap space|gc overhead limit exceeded)/i);
 if(heap){const target=saferHeapIncrease(input.context);return result('heap-memory','clear','Игре не хватило выделенной оперативной памяти','Java сообщила о переполнении памяти Minecraft. Это бывает в тяжёлых сборках, при больших текстурах или утечке памяти в моде.',
 [target?`Для этой сборки можно осторожно поднять лимит памяти до ${target} МБ. Windows останется запас памяти.`:'Проверьте выделенную сборке память и освободите оперативную память. Без подтверждённого запаса автоматически увеличивать лимит не стоит.','Если ошибка повторяется, уменьшите дальность прорисовки, размер текстур или проверьте последние добавленные моды.'],[heap],target&&input.context?.ramMb?{kind:'memory',fromMb:input.context.ramMb,toMb:target}:undefined);}
 // Explicit loader statements outrank generic missing/dependency headings. Keep
 // each request paired to its own required and detected versions; never join arbitrary nearby lines.
 if(modIssues.length){
  const first=modIssues[0]!,kinds=new Set(modIssues.map(issue=>issue.kind));
  const kind:CrashKind=first.kind==='missing'?'missing-dependency':first.kind==='version'?'mod-version':first.kind==='duplicate'?'duplicate-mod':'mod-conflict';
  const single=kinds.size===1&&modIssues.length===1;
  const title=single?(first.kind==='missing'?'Не хватает обязательного мода или библиотеки':first.kind==='version'?'Версия мода не подходит к сборке':first.kind==='duplicate'?'Один мод установлен дважды':'Обнаружена несовместимость модов'):'Найдены проблемы совместимости модов';
  const name=modReferenceLabel(first.mod),dep=first.dependency&&modReferenceLabel(first.dependency);
  const explanation=single?(first.kind==='missing'?'Мод «'+name+'» требует «'+dep+'», но зависимость не установлена.':first.kind==='version'?'Мод «'+name+'» требует другую версию «'+dep+'».':first.kind==='duplicate'?'Загрузчик указал дубли мода «'+name+'».':'«'+name+'» несовместим с указанной версией «'+dep+'».'):'Загрузчик указал конкретные моды и требования. Сверьте каждую карточку ниже.';
  const proof=modIssues.flatMap(issue=>issue.evidence).map(row=>({...row,text:tidy(row.text)}));
  // Evidence lives only in the collapsed local diagnostics, not the safe report.
  return {...result(kind,'clear',title,explanation,[...new Set(modIssues.map(modConflictAdvice)),'После исправлений попробуйте повторный запуск. Лаунчер сам не меняет моды и миры.'],proof),modIssues:modIssues.map(issue=>({...issue,evidence:issue.evidence.map(row=>({...row,text:tidy(row.text)}))}))};
 }
 const missing=find(/requires?\b.{0,220}(?:which (?:is|was) missing|not installed|which (?:is|was) not present)|missing (?:mandatory|required|essential) dependenc|missing dependency|actual version:\s*['"]?\[?missing\]?|missing mods?\s*[:!]|currently,\s*.{1,140}\s+is not installed/i);
 if(missing){const extra=find(/mod id:\s*['"]|requested by:\s*['"]|expected range:\s*['"]|requires?\b.{0,120}which is missing/i);
 const mod=quotedMod(missing.text)??/requested by:\s*['"]([^'"]{1,100})['"]/i.exec(extra?.text??missing.text)?.[1];
 const dep=namedDependency(missing.text)??(extra&&namedDependency(extra.text));
 return result('missing-dependency','clear','Не хватает обязательного мода или библиотеки',dep?`${mod?`Мод «${mod}»`:'Сборка'} требует «${dep}», но нужной версии зависимости нет.`:mod?`Мод «${mod}» не может загрузиться без зависимости, указанной в журнале.`:'Загрузчик остановил игру: обязательная зависимость мода отсутствует или установлена в неподходящей версии.',
 [dep?`В Modrinth найдите «${dep}» и выберите выпуск для вашей версии Minecraft и загрузчика.`:'В строках ниже найдите название отсутствующей зависимости и нужную версию.','Установите именно совместимую зависимость; не удаляйте миры или другие файлы.'],[missing,extra]);}
 const version=find(/\brequires?\b.{0,200}\b(?:minecraft|fabric loader|forge|neoforge|quilt loader)\b.{0,180}(?:\bbut\b|\bonly\b|incompatible|wrong version)|mod .{1,120} requires .{1,140} version .{1,110} (?:but|however)|requires?\b.{0,120}\b(?:minecraft|fabric loader|forge|neoforge|quilt loader)\b.{0,60}(?:version|or newer|or later)/i);
 if(version){const mod=quotedMod(version.text);const req=/requires?\s+(?:version\s+)?([^,]{1,65}?)\s+of\s+(minecraft|fabric loader|forge|neoforge|quilt loader)\b/i.exec(version.text);
 return result('mod-version','clear','Версия мода не подходит к сборке',req?`${mod?`Мод «${mod}»`:'Один из модов'} требует ${req[2]} ${req[1]}, но в сборке установлена несовместимая версия.`:mod?`Мод «${mod}» требует другую версию игры или загрузчика.`:'Загрузчик сообщил о несовместимых версиях мода, игры или загрузчика.',
 ['Найдите указанный мод и версию в строке ошибки.','Установите выпуск для текущих Minecraft и загрузчика. Не меняйте версию существующего мира без резервной копии.'],[version]);}
 const duplicate=find(/duplicate\s+mod(?:s|\s+id|\s+file)?\b|duplicatemodsfoundexception|found multiple versions of mod/i);
 if(duplicate)return result('duplicate-mod','clear','Один мод установлен дважды','Загрузчик обнаружил две или больше копии одного мода.',
 ['Откройте список модов и сравните файлы, упомянутые в журнале.','Отключите только лишнюю копию после проверки версии. Лаунчер не удаляет моды автоматически.'],[duplicate]);
 const driver=find(/GLFW error\s+(?:65542|65543)|WGL:.*does not appear to support OpenGL|driver does not appear to support OpenGL|OpenGL version.*(?:not supported|unsupported)|(?:OpenGL|GLX|WGL).*version.*(?:not available|not supported)/i);
 const frameIndex=lines.findIndex(row=>row.source==='jvm-report'&&/problematic frame/i.test(row.text));
 const frameRows=frameIndex<0?[]:lines.slice(frameIndex+1,frameIndex+5).filter(row=>row.source==='jvm-report');
 const frame=frameRows.find(row=>/^#?\s*[CVJjv]\s+\[/.test(row.text));
 const gpu=frame&&/\b(?:nvoglv64|nvwgf2umx|atio6axx|atioglxx|igxelpicd64|ig9icd64|ig4icd64|opengl32)\.dll\b/i.test(frame.text)?frame:undefined;
 if(driver||gpu)return result('graphics',driver?'clear':'likely','Проблема с графикой или драйвером',driver?'Minecraft не смог создать необходимый графический контекст OpenGL.':'В отчёте JVM проблемный кадр относится к графической библиотеке; возможна ошибка видеодрайвера.',
 ['Проверьте актуальный драйвер видеокарты с официального сайта производителя и перезагрузите компьютер.','Попробуйте запуск без шейдеров и тяжёлых графических модов. Не скачивайте случайные DLL.'],[driver,gpu]);
 const disk=find(/no space left on device|there is not enough space on the disk|not enough disk space|недостаточно места на диске|device full/i);
 if(disk)return result('disk-space','clear','На диске закончилось место','Minecraft или Java не смогли записать нужный файл из-за нехватки места.',['Проверьте свободное место на диске сборки и лаунчера.','Освободите место безопасным способом; сохранения не удаляются автоматически.'],[disk]);
 const zip=find(/ZipException:.*(?:zip END header not found|invalid LOC header|error in opening zip file|invalid entry|invalid CEN header)|zip END header not found|invalid LOC header|error opening zip file or jar manifest missing/i);
 if(zip)return result('damaged-file','likely','Похоже, повреждён архив мода или библиотеки','Java не смогла открыть ZIP/JAR-файл. Возможно, он был загружен не полностью.',['Найдите имя файла рядом со строкой ошибки в полном журнале.','Перекачайте именно этот файл из проверенного источника, сохранив резервную копию. Не удаляйте всю сборку.'],[zip]);
 const mixin=find(/MixinApplyError|MixinTransformerError|InvalidMixinException|InjectionError|Mixin (?:apply|transformation).*failed|Mixin .{0,180} from mod .*failed|NoSuchMethodError|AbstractMethodError/i);
 if(mixin){const named=find(/from mod\s+[a-z0-9_.-]+|\b[a-z0-9_.-]+\.mixins?\.json/i);const mod=quotedMod(mixin.text)??(named&&quotedMod(named.text));
 return result('mod-conflict','likely','Похоже, конфликтуют моды',mod?`Строки ошибки указывают на мод «${mod}». Он может конфликтовать с другим модом или версией игры.`:'В журнале есть ошибка изменения кода игры (Mixin) или вызова отсутствующего метода. Часто это несовместимость модов, но виновника нельзя гарантировать.',
 ['Проверьте совместимость последних обновлённых или добавленных модов; начните с тех, которые названы в журнале.','Отключайте подозрительные моды по одному через настройки сборки и проверяйте повторный запуск.'],[mixin,named]);}
 const entrypoint=find(/Could not find or load main class|Unable to access jarfile/i);
 if(entrypoint)return result('missing-dependency','likely','Java не нашла точку запуска игры','Java не смогла прочитать основной класс или архив запуска. Возможна потеря библиотеки или неверная версия загрузчика.',['Проверьте клиентский JAR и библиотеки точной версии Minecraft и загрузчика.','Если файлы не удаётся восстановить, подготовьте новую копию сборки, не удаляя оригинальную.'],[entrypoint]);
 const missingClass=find(/(?:NoClassDefFoundError|ClassNotFoundException):\s*[^\s]+/i);
 if(missingClass)return result('mod-conflict','likely','Не удалось загрузить часть кода игры или мода','Java не нашла нужный класс. Это может быть недостающая библиотека, несовместимость модов или повреждённый файл.',['Найдите мод или библиотеку, связанную с указанным классом.','Проверьте обязательные зависимости и версии модов.'],[missingClass]);
 const permission=find(/(?:AccessDeniedException|FileSystemException):.*(?:access is denied|permission denied)|(?:AccessDeniedException):\s*[^\s]+|java\.io\.FileNotFoundException:.*(?:access is denied|permission denied)/i);
 if(permission)return result('file-access','likely','Нет доступа к необходимому файлу','Java сообщила об отказе в доступе. Файл может быть занят другой программой, или у папки недостаточно прав.',['Проверьте папку и файл из журнала; закройте программы, которые могут удерживать этот файл.','Выберите доступную пользователю папку для сборок. Не отключайте антивирус как универсальное решение.'],[permission]);
 const native=find(/EXCEPTION_ACCESS_VIOLATION|SIGSEGV|SIGBUS|segmentation fault|a fatal error has been detected by the java runtime environment/i);
 if(native)return result('native-crash','likely','Авария Java или нативной библиотеки','Процесс Java завершился внутри нативного кода. Причиной может быть драйвер, нативная библиотека мода или Java; одной строки недостаточно.',['Откройте отчёт JVM и найдите блок Problematic frame.','Проверьте Java и последние графические/нативные моды, затем повторите запуск.'],[native,frame]);
 const loader=find(/incompatible mod set|some of your mods are incompatible|mod resolution encountered|mod loading has failed|error loading mods|modloadingexception|loading errors encountered|missing or unsupported mandatory dependencies/i);
 if(loader)return result('mod-conflict','likely','Загрузчик модов остановил игру','Загрузчик сообщил об ошибке модов, но конкретной несовместимости в собранных строках нет.',['Откройте полный журнал игры и найдите причину перед этой ошибкой.','Проверьте недавно установленные моды и их зависимости.'],[loader]);
 const error=find(/\b(?:ERROR|FATAL)\b.{0,220}(?:exception|failed|error)|\bCaused by:|Exception in thread|could not create the java virtual machine|failed to create window/i);
 return result('unknown','unknown',input.signal?'Игра завершилась аварийным сигналом':'Точную причину определить не удалось','В полученном журнале нет достаточно конкретного признака причины. Лаунчер не будет угадывать по одному коду выхода.',['Откройте журнал игры или отчёт о сбое, если он сохранился.','Перед изменениями сохраните журнал. Не удаляйте миры, моды или всю сборку наугад.'],[error]);
}
export function analyzeCrash(input:CrashInput):CrashDiagnosis{
 const reports=input.lines.filter(x=>x.source==='crash-report'||x.source==='jvm-report');
 if(reports.length){const d=analyzeCrashEvidence({...input,lines:reports});if(d.kind!=='unknown'){
  // A generic loader heading in a report should not hide explicit details from the same failed process.
  if(d.kind==='mod-conflict'&&d.confidence==='likely'&&!d.modIssues?.length&&d.evidence.some(row=>/incompatible mod set|some of your mods are incompatible|mod resolution encountered|mod loading has failed|error loading mods|modloadingexception|loading errors encountered|missing or unsupported mandatory dependencies/i.test(row.text))){
   const combined=analyzeCrashEvidence(input);if(combined.modIssues?.length)return combined;
  }
  return d;
 }}
 return analyzeCrashEvidence(input);
}

/** Copy only static labels and counts; arbitrary Java output, filenames, custom
 * JVM arguments, user IDs, addresses, tokens and chat text NEVER leave the local log. */
export function safeCrashReport(d: CrashDiagnosis, phase: 'preflight'|'runtime', code: number|null):string{
 const labels:Record<CrashKind,string>={
 'java-start':'Java не запускается','java-version':'Несовместимая версия Java','jvm-option':'Недопустимый параметр Java',
 'heap-memory':'Не хватает выделенной памяти','native-memory':'Не хватает системной памяти','missing-dependency':'Отсутствует обязательный файл или зависимость',
 'mod-version':'Несовместимая версия мода/загрузчика','duplicate-mod':'Повторяющийся мод','mod-conflict':'Возможный конфликт модов',
 graphics:'Графика / драйвер','native-crash':'Авария Java / нативной библиотеки','disk-space':'Недостаточно места',
 'damaged-file':'Повреждённый или изменённый файл','file-access':'Отказ в доступе',unknown:'Точная причина неизвестна'};
 return ['Timor Launcher — диагностика Minecraft',`Этап: ${phase==='preflight'?'Подготовка до запуска':'Работа Minecraft'}`,
  `Причина: ${labels[d.kind]??labels.unknown}`,`Уверенность: ${d.confidence==='clear'?'Явный признак':d.confidence==='likely'?'Вероятная причина':'Недостаточно данных'}`,
  `Код выхода: ${typeof code==='number'&&Number.isSafeInteger(code)?code:'не получен'}`,'Подробности доступны локально в окне диагностики. Личные данные и строки журнала не включены.'].join('\n');
}
