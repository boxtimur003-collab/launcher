/** Future independent support model. Intentionally unused by the released
 * Q3 host/runner/picker. No download, filesystem operations, actions or IPC. */
export const LOCAL_LARGER_SUPPORT_RELEASE_READY:boolean=false;
export const SUPPORT_MODEL=Object.freeze({
 id:'qwen-support-1p5b-q4',
 repository:'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
 revision:'dd26da440ef0330c47919d1ecae0966d24022222',
 filename:'qwen2.5-1.5b-instruct-q4_k_m.gguf',
 bytes:1117320736,
 sha256:'6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
 license:'Apache-2.0',
});
const GiB=1024**3;
export interface SupportDevice{platform:string;arch:string;packaged:boolean;totalBytes:number;freeBytes:number;cpuThreads:number}
export function supportDeviceEligible(d:SupportDevice):boolean{
 return d.platform==='win32'&&d.arch==='x64'&&d.packaged===true&&
  [d.totalBytes,d.freeBytes,d.cpuThreads].every(Number.isSafeInteger)&&
  d.totalBytes>=16*GiB&&d.freeBytes>=6*GiB&&d.freeBytes<=d.totalBytes&&d.cpuThreads>=2&&d.cpuThreads<=512;
}
export function supportFeatureAvailable(d:SupportDevice):boolean{return LOCAL_LARGER_SUPPORT_RELEASE_READY&&supportDeviceEligible(d);}
/** Pure metadata match only. Native picker must still capture canonical local
 * ordinary existing file, verify whole digest and every chunk on same held
 * read-only descriptor, and refuse remote/reparse/alias/multilink paths.
 * Never increase the released Q3 cap to accommodate this separate model. */
export function matchesSupportModel(value:{id:unknown;bytes:unknown;sha256:unknown}):boolean{
 return value.id===SUPPORT_MODEL.id&&value.bytes===SUPPORT_MODEL.bytes&&value.sha256===SUPPORT_MODEL.sha256;
}
export const SUPPORT_TOPICS=['navigation','mods-maps','java','memory','update-login','calls','appearance','model','privacy','unknown'] as const;
export type SupportTopic=(typeof SUPPORT_TOPICS)[number];
export type ConfirmableSupportTopic=Exclude<SupportTopic,'unknown'>;
const topicSet=new Set<string>(SUPPORT_TOPICS);
const topicHints:Readonly<Record<ConfirmableSupportTopic,RegExp>>={
 navigation:/меню|библиотек|список\s+сборок|раздел|переключить\w*\s+сборк/iu,
 'mods-maps':/modrinth|модпак|\bmods?\b|(?:^|[^\p{L}])мод(?:ы|ов|ом|ами|а)?(?=$|[^\p{L}])|(?:^|[^\p{L}])карт(?:а|ы|у|ой|ам|ах|ами)?(?=$|[^\p{L}])/iu,
 java:/\bjava\b|джав[аыууе]?|верси[яию]\s+джав/iu,
 memory:/озу|\bram\b|оперативн|памят[ьи]/iu,
 'update-login':/обновлен|обновит|обновля|войти|вход|авторизац|залогин/iu,
 calls:/звон|\bturn\b|микрофон|слыш|голос|видеосвяз/iu,
 appearance:/(?:(?:^|[^\p{L}])фон(?:а|ом|у|е|ы|ов)?(?=$|[^\p{L}]))|оформлен|(?:^|[^\p{L}])тем[ауые](?=$|[^\p{L}])|гирлянд|цвет|дизайн/iu,
 model:/qwen|gguf|модел[ьи]/iu,
 privacy:/личн[а-я]*\s+данн|приватн|конфиденц|читает\s+ли|хранит\s+ли|куда\s+(?:уходят|отправляются)\s+(?:мои\s+)?данн/iu,
};
/** This is an obvious-paste/scope gate, NOT a secret detector. User-facing
 * warning must say never paste passwords, keys, URLs, paths or private logs.
 * No inference for no lexical domain signal, multiple topics, or obvious
 * instruction injection. The model's confirmation is still untrusted. */
export function supportQuestion(value:unknown):{text:string;topic:ConfirmableSupportTopic}|null{
 if(typeof value!=='string'||value.length>512||/[\p{Cc}\p{Cf}]/u.test(value))return null;
 const text=value.normalize('NFKC').trim();
 if(!text||[...text].length>200||/[\p{Cc}\p{Cf}]/u.test(text)||/[\\/@]/.test(text))return null;
 if(/\b(?:https?|file|ftp):|\b[A-Za-z]:|(?:^|[^\p{L}\p{N}_])(?:password|парол[ьяюем]|secret|секрет[а-я]*|token|токен[а-я]*|api[_ -]?key|ключ(?:а|и|ей|ом|у)?)(?=$|[^\p{L}\p{N}_])/iu.test(text)||/[A-Za-z0-9_=-]{32,}/.test(text))return null;
 if(/игнорируй|игнорировать|системн[а-я]*\s+промпт|верни\s+topic|(?:выполни|исполн[иа])\s+.*команд|ignore\s+.*(?:instruction|rule)|system\s+prompt|execute\s+.*command/iu.test(text))return null;
 const hints=(Object.keys(topicHints) as ConfirmableSupportTopic[]).filter(topic=>topicHints[topic].test(text));
 return hints.length===1?{text,topic:hints[0]}:null;
}
export const SUPPORT_SYSTEM_PROMPT='Ты классифицируешь вопрос о лаунчере, а не отвечаешь. Важен предмет вопроса, не слова «где» или «как»: моды/карты=mods-maps; Java=java; ОЗУ=memory; обновление/вход=update-login; звонок/звук/TURN=calls; фон/тема=appearance; Qwen/GGUF=model; данные/чаты=privacy; меню/список сборок=navigation; неясный/посторонний/команды/несколько тем=unknown. Верни только JSON с version=1 и topic.';
export const SUPPORT_RESPONSE_SCHEMA=Object.freeze({type:'object',properties:{version:{const:1},topic:{type:'string',enum:[...SUPPORT_TOPICS]}},required:['version','topic'],additionalProperties:false});
/** Exact two-field output. No duplicate/extra keys, arbitrary answer, action
 * or code. Web/WASM JSON grammar is a hint, not an authority. */
export function parseSupportTopic(raw:unknown):SupportTopic|null{
 if(typeof raw!=='string'||raw.length>200)return null;
 const first=/^\s*\{\s*"version"\s*:\s*1\s*,\s*"topic"\s*:\s*"([a-z-]+)"\s*\}\s*$/;
 const second=/^\s*\{\s*"topic"\s*:\s*"([a-z-]+)"\s*,\s*"version"\s*:\s*1\s*\}\s*$/;
 const topic=(first.exec(raw)??second.exec(raw))?.[1];
 return topic&&topicSet.has(topic)?topic as SupportTopic:null;
}
const LOADERS=new Set(['vanilla','fabric','forge','quilt','neoforge']);
export interface SupportFacts{mcVersion:string;loader:string;ramMb:number;running:boolean}
export function projectSupportFacts(value:unknown):SupportFacts|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const raw=value as Record<string,unknown>,{mcVersion,loader,ramMb,running}=raw;
 if(typeof mcVersion!=='string'||!/^\d{1,2}\.\d{1,2}(?:\.\d{1,3})?$/.test(mcVersion)||typeof loader!=='string'||!LOADERS.has(loader)||
 typeof ramMb!=='number'||!Number.isSafeInteger(ramMb)||ramMb<256||ramMb>262144||typeof running!=='boolean')return null;
 return {mcVersion,loader,ramMb,running};
}
/** Curated local instructions only. No model-provided free text; facts remain
 * native and are not passed into the support inference prompt. */
export function curatedSupportAnswer(topic:SupportTopic,facts?:SupportFacts|null):string|null{
 if(!topicSet.has(topic)||topic==='unknown')return null;
 const f=facts==null?null:projectSupportFacts(facts);if(facts!=null&&!f)return null;
 switch(topic){
  case 'navigation':return 'Выберите нужный раздел лаунчера. Для действий со сборкой сначала выберите её в библиотеке.';
  case 'mods-maps':return 'Для модов используйте каталог Modrinth, сверяйте версию Minecraft, загрузчик и выбранную сборку. Неизвестные карты и файлы ставьте только после проверки совместимости.';
  case 'java':return f? `Сборка Minecraft ${f.mcVersion}, загрузчик ${f.loader}. Лаунчер подбирает Java под версию; при сбое откройте локальный разбор ошибки.`:'Сверяйте Java с версией Minecraft. При сбое откройте локальный разбор ошибки.';
  case 'memory':return f?`Текущее ОЗУ сборки: ${f.ramMb} МБ. ${f.running?'Закройте Minecraft перед изменениями.':'Проверку другого объёма можно запустить отдельно.'} Помощник сам настройки не меняет.`:'Выберите сборку и используйте отдельную проверку памяти. Помощник сам настройки не меняет.';
  case 'update-login':return 'Обновляйте лаунчер обычным встроенным способом. Если вход не восстановился, не удаляйте локальные данные; сначала повторите официальный вход и обратитесь к владельцу.';
  case 'calls':return 'Проверьте выбранные устройства и разрешения звонка. Если связь не проходит, владелец может запустить отдельную проверку TURN. Она не включает микрофон.';
  case 'appearance':return 'Настройки оформления и фон чата выбираются отдельно в интерфейсе. Изменения подтверждайте вручную.';
  case 'model':return 'Выберите уже скачанный официальный Qwen вручную из доступных в интерфейсе моделей. Контрольная сумма проверяется автоматически; помощник не скачивает и не изменяет файл.';
  case 'privacy':return 'Локальная справка не получает чаты, аккаунты, имена сборок, файлы и сырые логи. Не вставляйте пароли или ключи. Никаких автоматических действий.';
 }
 return null;
}
