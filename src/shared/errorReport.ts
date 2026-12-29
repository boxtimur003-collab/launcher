import {MARKER_ADVICE,MARKER_LABEL,summarizeFailure} from './assistantCrash';

/** Only the operation and fixed diagnostic literals are exported. No error substrings. */
export type ErrorOperation='launcher'|'create'|'import'|'launch'|'modrinth'|'connection'|'assistant';
export interface SafeErrorReport {text:string;advice:string}
function operationLabel(value:unknown):string{
  switch(value){
    case 'create':return 'Создание сборки / список версий';
    case 'import':return 'Импорт / установка сборки';
    case 'launch':return 'Запуск Minecraft';
    case 'modrinth':return 'Каталог / загрузка модов и модпаков';
    case 'connection':return 'Связь или медиаустройство';
    case 'assistant':return 'Локальный помощник';
    default:return 'Операция лаунчера';
  }
}
function httpStatus(text:string):number|null{
  const match=/(?:\bHTTP(?:\/\d(?:\.\d)?)?|\bstatus(?:\s+code)?)\s*[:=]?\s*(401|403|404|407|429|500|502|503|504)\b/i.exec(text);
  return match?Number(match[1]):null;
}
export function makeErrorReport(operation:ErrorOperation,message:unknown):SafeErrorReport{
  const bounded=typeof message==='string'?message.slice(0,2000):'';
  // This helper returns only enumerated markers, not log or error text.
  const markers=summarizeFailure(operation==='launch'?'launch':'import',[bounded]).markers;
  const status=httpStatus(bounded);
  const connectivity=/(?:(?:нет связи|нет соединения|не удалось подключиться|ошибка сети|network request failed|network error|fetch failed)|\bERR_(?:CONNECTION_RESET|CONNECTION_REFUSED|INTERNET_DISCONNECTED|TIMED_OUT)\b)/i.test(bounded);
  const clue=markers[0]!=='failure'?MARKER_LABEL[markers[0]!]:connectivity?'Признак ошибки соединения':'Причина пока не определена';
  const advice=status!==null
    ? 'Проверьте доступность источника и подключение. Не вводите пароль на стороннем сайте; код HTTP сам по себе не доказывает проблему входа.'
    :markers[0]!=='failure'?MARKER_ADVICE[markers[0]!]
      :connectivity?'Проверьте сеть и повторите действие вручную.':'Повторите действие вручную. Если сбой повторится, передайте короткий отчёт администратору.';
  return {text:['Timor Launcher — краткий отчёт об ошибке', 'Этап: '+operationLabel(operation), 'Возможный признак: '+clue,
    ...(status!==null?['HTTP: '+status]:[]),'Без журналов, имён, путей, ссылок, токенов и данных аккаунта.'].join('\n'),advice};
}
