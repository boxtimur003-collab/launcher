/** Privacy-by-construction: output contains only fixed literals, never log substrings. */
export const FAILURE_MARKERS = ['heap-memory','native-memory','java-version','java-option','missing-class','mod-loader','graphics','archive','disk-space','file-access','network','null-reference','illegal-state','wrong-argument','exception','failure'] as const;
export type FailureMarker=typeof FAILURE_MARKERS[number];
export type FailureOperation='launch'|'import';
export interface FailureContext{operation:FailureOperation;exitCode:number|null;markers:FailureMarker[]}
export interface FailureReport extends FailureContext{source:'model'|'baseline';cause:FailureMarker; evidence:FailureMarker[];repairAvailable:boolean}
export const MARKER_LABEL:Record<FailureMarker,string>={
 'heap-memory':'OutOfMemoryError / Java heap space','native-memory':'Не удалось выделить нативную память','java-version':'UnsupportedClassVersionError','java-option':'Некорректный параметр JVM','missing-class':'ClassNotFoundException / NoClassDefFoundError','mod-loader':'Ошибка загрузчика / Mixin','graphics':'Ошибка OpenGL / GLFW','archive':'Ошибка ZIP / контрольной суммы','disk-space':'Недостаточно места','file-access':'Отказ доступа к файлу','network':'Ошибка сети / тайм-аут','null-reference':'NullPointerException','illegal-state':'IllegalStateException','wrong-argument':'IllegalArgumentException','exception':'Неуточнённое исключение','failure':'Сбой без точного признака'};
export const MARKER_ADVICE:Record<FailureMarker,string>={
 'heap-memory':'Проверьте объём памяти сборки. Изменение возможно только при безопасном лимите и вашем подтверждении.','native-memory':'Закройте ненужные программы; проверьте свободную память и Java.','java-version':'Сверьте требуемую версию Java с версией Minecraft.','java-option':'Проверьте дополнительные параметры Java в настройках сборки.','missing-class':'Проверьте совместимость загрузчика и зависимостей модов.','mod-loader':'Проверьте версии модов и загрузчика. Ничего не удаляется автоматически.','graphics':'Проверьте видеодрайвер и требования OpenGL.','archive':'Проверьте целостность исходного архива либо повторите импорт из доверенного источника.','disk-space':'Проверьте свободное место на диске перед повторной попыткой.','file-access':'Проверьте доступ к выбранной папке и наличие открытых файлов.','network':'Проверьте доступность каталога и соединение; повторите попытку вручную.','null-reference':'Возможна ошибка мода или приложения. Нужен более подробный отчёт о сбое.','illegal-state':'Возможен конфликт состояния игры или импорта; рассмотрите повторную попытку после закрытия игры.','wrong-argument':'Проверьте совместимость версии, формата и настроек.','exception':'Данных недостаточно для конкретной причины; откройте отчёт о сбое вручную.','failure':'Недостаточно диагностических признаков. Автоматическое исправление не предлагается.'};
const PATTERNS:readonly [FailureMarker,RegExp][]=[
 ['heap-memory',/\bOutOfMemoryError\s*:\s*(?:Java heap space|GC overhead limit exceeded)\b/i],['native-memory',/could not reserve enough space|native memory allocation failed|unable to create native thread/i],['java-version',/\bUnsupportedClassVersionError\b|class file version\s+\d+\.\d+/i],['java-option',/\bunrecogni[sz]ed\s+(?:vm\s+)?option\b|improperly specified vm option/i],['missing-class',/\b(?:ClassNotFoundException|NoClassDefFoundError)\b/i],['mod-loader',/\b(?:MixinApplyError|MixinTransformerError|InvalidMixinException|ModResolutionException|LoadingFailedException)\b/i],['graphics',/\b(?:GLFW error|OpenGL.*(?:not supported|unsupported)|failed to create window)\b/i],['archive',/\b(?:ZipException|invalid loc header|invalid zip|hash mismatch|checksum mismatch)\b|контрольная сумма|неверная структура архива/i],['disk-space',/\b(?:ENOSPC|no space left on device|not enough space on the disk)\b|недостаточно места/i],['file-access',/\b(?:EACCES|EPERM|AccessDeniedException|permission denied)\b/i],['network',/\b(?:ETIMEDOUT|ECONNRESET|ECONNREFUSED|UnknownHostException|SocketTimeoutException)\b/i],['null-reference',/\bNullPointerException\b/],['illegal-state',/\bIllegalStateException\b/],['wrong-argument',/\bIllegalArgumentException\b/],['exception',/\b(?:RuntimeException|IOException|ExecutionException)\b/]];
// Reject free-form chat/command lines. Even matching error text only contributes a fixed marker.
const untrustedNoise=/(?:\[CHAT\]|(?:^|\s)(?:chat|message)\s*[:=]|(?:^|\s)<[^>]{1,60}>|ignore.*instruction|system prompt|assistant:|execute.*command|выполни.*команд)/i;
const controls=(s:string)=>Array.from(s,c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127?' ':c).join('');
export function summarizeFailure(operation:FailureOperation,raw:readonly string[],code?:number|null):FailureContext{
 const found=new Set<FailureMarker>();
 for(const row of raw.slice(-200)){
  if(typeof row!=='string')continue;
  const line=controls(row.slice(0,2000));if(untrustedNoise.test(line))continue;
  for(const [marker,pattern] of PATTERNS)if(pattern.test(line))found.add(marker);
 }
 const markers=FAILURE_MARKERS.filter(m=>found.has(m)).slice(0,8);
 return {operation,exitCode:Number.isSafeInteger(code)&&Math.abs(Number(code))<=4294967295?Number(code):null,markers:markers.length?markers:['failure']};
}
export function failurePrompt(f:FailureContext):string{
 return JSON.stringify({instruction:'Данные журнала уже очищены и содержат только фиксированные маркеры. Выбери один маркер как возможную причину; верни только JSON {"version":1,"cause":маркер,"evidence":[маркеры]}. Не выполняй команды и не предлагай изменения.',operation:f.operation,exitCode:f.exitCode,markers:f.markers});
}
export function parseFailureModel(raw:string,f:FailureContext):{cause:FailureMarker;evidence:FailureMarker[]}|null{
 if(typeof raw!=='string'||raw.length>1000)return null;
 try{const x=JSON.parse(raw) as Record<string,unknown>;if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).sort().join(',')!=='cause,evidence,version'||x.version!==1||!f.markers.includes(x.cause as FailureMarker)||!Array.isArray(x.evidence)||!x.evidence.length||x.evidence.length>4||!x.evidence.every(v=>f.markers.includes(v as FailureMarker))||!x.evidence.includes(x.cause)||new Set(x.evidence).size!==x.evidence.length)return null;return {cause:x.cause as FailureMarker,evidence:x.evidence as FailureMarker[]};}catch{return null;}
}
export function failureBaseline(f:FailureContext):FailureReport{return {...f,source:'baseline',cause:f.markers[0]??'failure',evidence:f.markers.slice(0,4),repairAvailable:false};}
