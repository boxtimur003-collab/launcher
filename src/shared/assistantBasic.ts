import {LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY,LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY} from './assistantModelCatalog';
/** Tiny built-in deterministic text helper. No trained weights, inference or external request. */
export function basicAssistantReply(input:string):string{
 const text=input.trim().toLowerCase().slice(0,200);
 if(!text)return 'Напишите приветствие или спросите, как выбрать модель.';
 // The UI's own example is “Привет, как выбрать модель?”. A salutation must not
 // swallow the actual question after it, and words such as “приветствие” are not greetings.
 const greeting=/^(привет|здравствуй(?:те)?|добрый (?:день|вечер)|доброе утро|hi|hello)(?=$|[^\p{L}\p{N}_])/u;
 const greeted=greeting.test(text);
 const s=text.replace(greeting,'').replace(/^[\s,.!?;:—–-]+/u,'').trim();
 if(/^(?:пока|до свидания|до встречи|bye|goodbye)[\s,.!?]*$/u.test(s))return 'До встречи! Выбор локальной модели можно продолжить позже.';
 if(/(?:отмен|верн|undo|rollback)/i.test(s))return !LOCAL_RAM_MUTATION_RELEASE_READY?'Применение помощником отключено. Настройки не изменяются; при необходимости откройте обычные параметры сборки.':'Нажмите «Отмена», чтобы не применять предложение. После сохранения ОЗУ можно вручную подтвердить отмену последнего изменения, если настройки больше не менялись.';
 if(/(?:останов|стоп|stop)/i.test(s))return 'Нажмите «Стоп», чтобы остановить анализ или проверку. При скрытии окна вычисления прекращаются. Следующий запрос доступен только после подтверждённого завершения работы и закрытия ресурсов предыдущей модели.';
 if(/ошиб|сбой|краш|crash/.test(s))return 'После сбоя используйте «Разобрать сбой локально». Сначала выполняется разбор по правилам; выбранную модель можно запустить отдельной кнопкой. Неизвестную ошибку автоматически не исправляем.';
 if(/модел|подбор|скачат|загруз|qwen|gguf|model/.test(s))return !LOCAL_MODEL_RUNTIME_RELEASE_READY||!LOCAL_ASSISTANT_MANUAL_READONLY_READY?'Локальная Qwen пока проходит проверку Windows. После проверки ручной выбор только после вашего подтверждения; автоматическая загрузка отключена.':LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY&&LOCAL_ASSISTANT_NATIVE_CLEANUP_READY?'Запустите проверку устройства. Загрузка начнётся только после вашего подтверждения.':'В карточке «Локальная Qwen · Q3» можно скопировать официальную ссылку, вручную получить файл и нажать «Выбрать готовый официальный Q3». Он подключится после вашего подтверждения; автоматическая загрузка отключена.';
 if(/памят|озу|ram|memory/.test(s))return LOCAL_RAM_MUTATION_RELEASE_READY?'Выберите сборку и нажмите «Быстрый анализ ОЗУ». Любое изменение сначала будет показано для подтверждения.':'Выберите сборку и нажмите «Быстрый анализ ОЗУ». Помощник только покажет предложение; изменение ОЗУ выполняется вручную в обычных параметрах выбранной сборки.';
 if(greeted&&!s)return 'Привет! Я встроенный помощник без модели. Помогу подобрать локальную модель и безопасно проверить память.';
 return LOCAL_MODEL_RUNTIME_RELEASE_READY&&LOCAL_ASSISTANT_MANUAL_READONLY_READY?'Я отвечаю только по простым правилам. Выберите тему справки, проверку ОЗУ или локальный разбор сбоя. Qwen предназначена только для точного запроса об ОЗУ и ограниченных признаков сбоя, а не для свободного чата.':'Пока я отвечаю только по простым правилам. Воспользуйтесь проверкой памяти и сбоев; реальная модель пока проходит проверку Windows.';
}
