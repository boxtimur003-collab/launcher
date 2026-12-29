import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { analyzeCrash, type CrashDiagnosis } from '../shared/crashDiagnosis';

export type LaunchStage = 'install' | 'version' | 'java' | 'files' | 'prepare';
export interface LaunchFile { file: string; size?: number; sha1?: string; archive?: boolean }
/** A concrete pre-spawn diagnosis, not an instruction to repair or delete anything. */
export class LaunchBlocked extends Error {
  constructor(public readonly diagnosis: CrashDiagnosis) { super(diagnosis.title); }
}
function blocked(kind: CrashDiagnosis['kind'], title: string, explanation: string, steps: string[], file?: string): never {
  throw new LaunchBlocked({kind, confidence:'clear', title, explanation, steps,
    evidence:file?[{source:'preflight',text:path.basename(file).slice(0,180)}]:[]});
}
const fileSteps = ['Проверьте указанный файл и его версию. Если это мод, сверяйте точный выпуск с исходной сборкой друга.', 'Восстановите только нужный файл из доверенного источника или подготовьте новую копию сборки. Миры и моды не удаляются автоматически.'];
const MAX_FILES=2048, HASH_BYTES=256*1024*1024, MAX_MS=5000;
const eocd=Buffer.from([0x50,0x4b,0x05,0x06]);
/** Check only the known launch artifacts and active JARs. No executing scripts, broad
 * directory crawling, unpacking or writing. Hash work is bounded and cached in-memory
 * by size, mtime and ctime; a skipped hash is not a verified hash. */
const verified=new Map<string,string>();
export async function inspectLaunchFiles(files: LaunchFile[], limits={maxFiles:MAX_FILES,hashBytes:HASH_BYTES,ms:MAX_MS}):Promise<void>{
  const start=Date.now();
  let remaining=limits.hashBytes;
  const seen=new Set<string>();
  for(const entry of files){
    if(seen.has(entry.file))continue;
    if(seen.size>=limits.maxFiles||Date.now()-start>limits.ms)break;
    seen.add(entry.file);
    try{
      const stat=await fs.stat(entry.file);
      if(!stat.isFile()||stat.size===0)blocked('damaged-file','Нужный файл повреждён','Обязательный файл игры пуст или не является обычным файлом.',fileSteps,entry.file);
      if(entry.size&&entry.size!==stat.size)blocked('damaged-file','Размер файла не совпадает','Размер обязательного файла отличается от размера в манифесте версии.',fileSteps,entry.file);
      if(entry.archive){
        const fd=await fs.open(entry.file,'r');
        try{
          const n=Math.min(stat.size,65557),tail=Buffer.alloc(n);
          const {bytesRead}=await fd.read(tail,0,n,stat.size-n);
          let found=false;
          for(let offset=bytesRead-22;offset>=0;offset--){
            if(tail.subarray(offset,offset+4).equals(eocd)&&offset+22+tail.readUInt16LE(offset+20)<=bytesRead){found=true;break;}
          }
          if(!found)blocked('damaged-file','Архив JAR повреждён','В архиве отсутствует корректная завершающая запись ZIP. Java не сможет прочитать этот файл.',fileSteps,entry.file);
        }finally{await fd.close();}
      }
      if(entry.sha1&&/^[a-f0-9]{40}$/i.test(entry.sha1)&&stat.size<=remaining){
        const stamp=[entry.sha1,stat.size,stat.mtimeMs,stat.ctimeMs,stat.ino,stat.dev].join(':');
        if(verified.get(entry.file)===stamp)continue;
        // Don't read an arbitrarily large file into memory. Stop after the budget.
        const fd=await fs.open(entry.file,'r');
        try{
          const hash=createHash('sha1'),buf=Buffer.alloc(1024*1024);
          let read=0;
          while(read<stat.size&&Date.now()-start<=limits.ms){
            const {bytesRead}=await fd.read(buf,0,Math.min(buf.length,stat.size-read),read);
            if(!bytesRead)break;
            read+=bytesRead;remaining-=bytesRead;hash.update(buf.subarray(0,bytesRead));
          }
          if(read===stat.size){
            const now=await fd.stat();
            if(now.size===stat.size&&now.mtimeMs===stat.mtimeMs&&now.ctimeMs===stat.ctimeMs){
              if(hash.digest('hex')!==entry.sha1.toLowerCase())blocked('damaged-file','Контрольная сумма файла не совпадает','Содержимое обязательного файла отличается от проверенного манифеста версии.',fileSteps,entry.file);
              if(verified.size>=MAX_FILES)verified.clear();
              verified.set(entry.file,stamp);
            }
          }
        }finally{await fd.close();}
      }
    }catch(e){
      if(e instanceof LaunchBlocked)throw e;
      const code=(e as NodeJS.ErrnoException).code;
      if(code==='ENOENT'||code==='ENOTDIR')blocked('missing-dependency','Не найден обязательный файл','При подготовке запуска не найден файл, указанный в манифесте игры или загрузчика.',fileSteps,entry.file);
      if(code==='EACCES'||code==='EPERM')blocked('file-access','Нет доступа к файлу','Операционная система отказала в чтении файла, нужного для запуска.', ['Проверьте права на папку игры и доступность файла. Не отключайте защиту компьютера.'],entry.file);
      throw e;
    }
  }
}
export async function activeModArchives(dir:string):Promise<LaunchFile[]>{
  let handle;
  try{handle=await fs.opendir(path.join(dir,'mods'));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return[];throw e;}
  const files:LaunchFile[]=[];
  let scanned=0;
  for await(const entry of handle){
    if(++scanned>MAX_FILES||files.length>=400)break;
    if(entry.isFile()&&/\.jar$/i.test(entry.name))files.push({file:path.join(dir,'mods',entry.name),archive:true});
  }
  return files;
}

/** Preparation failures have no JVM crash report. Use confirmed errno/manifest
 * failures first and otherwise report the stage, not a fictional root cause. */
export function explainPreparation(error:unknown,stage:LaunchStage):CrashDiagnosis{
 if(error instanceof LaunchBlocked)return error.diagnosis;
 const e=error as Error & {code?:string};
 const msg=String(e?.message??'').slice(0,1000);
 const code=e?.code;
 const steps=['Повторите подготовку сборки. Проверьте подключение и свободное место, если требуется загрузка.', 'Если ошибка повторяется, откройте журнал лаунчера. Не удаляйте миры и моды наугад.'];
 const out=(kind:CrashDiagnosis['kind'],confidence:CrashDiagnosis['confidence'],title:string,explanation:string,actions=steps):CrashDiagnosis=>({kind,confidence,title,explanation,steps:actions,evidence:[]});
 if(code==='ENOSPC'||/no space left on device|not enough space on (?:the )?disk|недостаточно места/i.test(msg))return out('disk-space','clear','Недостаточно места на диске','Не удалось записать файл при подготовке запуска.',['Освободите место на диске сборки или лаунчера безопасным способом.']);
 if(code==='EACCES'||code==='EPERM')return out('file-access','clear','Нет доступа к файлу','Операционная система отказала в доступе при подготовке игры.',['Проверьте права на папки игры и лаунчера. Не отключайте защиту компьютера.']);
 if(stage==='java'){
  if(/Выбранная Java \d+ слишком новая/i.test(msg))return out('java-version','clear','Выбранная Java слишком новая','Настроенная для этой сборки Java новее версии, необходимой Minecraft и модам.',['Выберите совместимую Java в настройках сборки или очистите путь для автоподбора.']);
  if(/Выбранная Java \d+ слишком старая/i.test(msg))return out('java-version','clear','Выбранная Java слишком старая','Настроенная вручную Java ниже версии, необходимой Minecraft.',['Выберите совместимую Java в настройках сборки или очистите путь для автоподбора.']);
  if(/Java не найдена по пути|не похож на Java|скачанная Java не запускается/i.test(msg))return out('java-start','clear','Не найдена рабочая Java','Лаунчер не смог найти или проверить выбранный исполняемый файл Java.',['Проверьте Java в настройках сборки и общих настройках. Очистите неверный путь для автоподбора.']);
  return out('unknown','unknown','Не удалось подготовить Java','Проверка или загрузка Java не завершилась. Точную причину смотрите в локальном журнале.', ['Проверьте подключение к интернету и настройку Java, затем повторите запуск.']);
 }
 const loaderAccess=/^(Fabric|Quilt): не удалось получить общедоступные файлы или список версий \(HTTP (401|403|407), (?:meta\.fabricmc\.net|maven\.fabricmc\.net|meta\.quiltmc\.org|maven\.quiltmc\.org)\):/.exec(msg);
 if(stage==='install'&&loaderAccess)return out('unknown','likely',`Не удалось загрузить ${loaderAccess[1]} (HTTP ${loaderAccess[2]})`,'Сервер загрузчика или сетевой посредник отказал в доступе к общедоступным файлам; это не подтверждает ошибку входа в аккаунт.',['Проверьте интернет и настройки сетевого прокси, затем повторите установку. Не сбрасывайте игровой аккаунт и не удаляйте сборку.']);
 if(/SHA(?:1|512)|контрольн[а-я]+ сумм[а-я]+|размер не совпадает/i.test(msg))return out('damaged-file','clear','Проверка загруженного файла не прошла','Ожидаемая контрольная сумма или размер файла не совпали с полученным файлом.');
 if(/не найден client\.jar|Библиотека .{1,160} отсутствует и не имеет URL/i.test(msg))return out('missing-dependency','clear','Не найден обязательный компонент','Отсутствует указанный в версии игры файл, который лаунчер не смог восстановить.');
 const detected=analyzeCrash({lines:[{source:'console',text:msg}]});
 if(detected.kind!=='unknown')return {...detected,fix:undefined};
 const label:Record<LaunchStage,string>={install:'установить игру или загрузчик',version:'прочитать версию игры',java:'подготовить Java',files:'проверить локальные файлы',prepare:'подготовить параметры запуска'};
 return out('unknown','unknown','Не удалось '+label[stage],'Minecraft ещё не был запущен. Для точного вывода недостаточно данных.');
}
