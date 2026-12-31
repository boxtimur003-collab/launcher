import {MARKER_ADVICE,MARKER_LABEL,summarizeFailure} from './assistantCrash';

/** Only the operation and fixed diagnostic literals are exported. No error substrings. */
export type ErrorOperation='launcher'|'create'|'import'|'launch'|'modrinth'|'connection'|'assistant';
export interface SafeErrorReport {text:string;clue:string;advice:string}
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
// These are descriptions of the HTTP response, not a diagnosis of a player's account.
const HTTP_DETAILS = {
  401: ['Источник требует авторизацию', 'Проверьте доступность выбранного источника. Код HTTP сам по себе не доказывает ошибку входа в аккаунт лаунчера. Не вводите пароль на стороннем сайте.'],
  403: ['Источник отказал в доступе', 'Проверьте, доступен ли файл или версия в официальном каталоге. Если отказ повторяется, передайте короткий отчёт разработчику.'],
  404: ['Источник не нашёл запрошенный файл или страницу', 'Проверьте наличие выбранной версии в официальном каталоге; если её больше нет, выберите другую совместимую версию.'],
  407: ['Прокси-сервер требует авторизацию', 'Если вы используете корпоративную или личную сеть с прокси, обратитесь к её администратору. Не вводите пароль на неизвестной странице.'],
  429: ['Источник ограничил число запросов', 'Подождите и повторите действие позже. Не запускайте несколько повторных загрузок подряд.'],
  500: ['На стороне источника возникла внутренняя ошибка', 'Повторите действие позже. Если сбой сохраняется, проверьте состояние официального источника.'],
  502: ['Промежуточный сервер получил неверный ответ', 'Повторите действие позже; если ошибка сохраняется, проверьте состояние официального источника.'],
  503: ['Источник временно недоступен', 'Подождите, затем повторите действие вручную.'],
  504: ['Промежуточный сервер не дождался ответа', 'Проверьте подключение и повторите действие позже.'],
} as const;
type HttpStatus=keyof typeof HTTP_DETAILS;
function httpStatus(text:string):HttpStatus|null{
  const match=/(?:\bHTTP(?:\/\d(?:\.\d)?)?|\bstatus(?:\s+code)?)\s*[:=]?\s*(401|403|404|407|429|500|502|503|504)\b/i.exec(text);
  return match?Number(match[1]) as HttpStatus:null;
}
export function makeErrorReport(operation:ErrorOperation,message:unknown):SafeErrorReport{
  const bounded=typeof message==='string'?message.slice(0,2000):'';
  // This helper returns only enumerated markers, not log or error text.
  const markers=summarizeFailure(operation==='launch'?'launch':'import',[bounded]).markers;
  const status=httpStatus(bounded);
  const connectivity=/(?:(?:нет связи|нет соединения|не удалось подключиться|ошибка сети|network request failed|network error|fetch failed)|\bERR_(?:CONNECTION_RESET|CONNECTION_REFUSED|INTERNET_DISCONNECTED|TIMED_OUT)\b)/i.test(bounded);
  const marker=markers[0]!;
  const http=status===null?null:HTTP_DETAILS[status];
  const clue=http?http[0]:marker!=='failure'?MARKER_LABEL[marker]:connectivity?'Признак ошибки соединения':'Причина пока не определена';
  const advice=http?http[1]:marker!=='failure'?MARKER_ADVICE[marker]
      :connectivity?'Проверьте сеть и повторите действие вручную.':'Повторите действие вручную. Если сбой повторится, передайте короткий отчёт администратору.';
  return {text:['Timor Launcher — краткий отчёт об ошибке', 'Этап: '+operationLabel(operation), 'Возможный признак: '+clue,
    ...(status!==null?['HTTP: '+status]:[]),
    ...(http&&marker!=='failure'?['Дополнительный признак: '+MARKER_LABEL[marker]]:[]),'Без журналов, имён, путей, ссылок, токенов и данных аккаунта.'].join('\n'),clue,advice};
}
