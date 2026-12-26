import {assistantGuideTopic,assistantGuideCard,type AssistantGuideTopicId,type AssistantGuideCardId} from './assistantTopicGuide';
import {supportQuestion} from './assistantSupportPolicy';
/** Future only. User must choose a topic first. Model may suggest a card
 * within that topic, never answer text or any action. Native policy must
 * confirm unique local intent and explicit card selection. */
const hints:Readonly<Record<AssistantGuideCardId,RegExp>>={
 library:/сборк|библиотек|список/iu,
 settings:/настройк|параметр/iu,
 mods:/modrinth|fabric|forge|(?:^|[^\p{L}])мод(?:а|ы|ов|ом|ами)?(?=$|[^\p{L}])/iu,
 maps:/карта|карты|карту|картой|мир[аы]?/iu,
 'java-version':/верси|подоб|выбра|нужн|требует/iu,
 'java-crash':/сбой|краш|ошиб|не запуска|не старт/iu,
 'memory-view':/скольк|текущ|узнат|посмотр|лимит/iu,
 'memory-proposal':/измен|выдел|увелич|уменьш|предлож|другой\s+объём/iu,
 update:/обнов|верси/iu,
 login:/вход|войти|авторизац|логин/iu,
 devices:/микрофон|динамик|слыш|звук|голос|собеседник/iu,
 turn:/\bturn\b|соединен|relay|связь/iu,
 theme:/тем[ауые]|оформлен|гирлянд|цвет|дизайн/iu,
 'chat-background':/(?:(?:^|[^\p{L}])фон(?:а|ом|у|е|ы|ов)?(?=$|[^\p{L}]))|чат|пузыр/iu,
 'model-pick':/выбра|подобра|готов|скачат|файл|gguf/iu,
 'model-stop':/стоп|останов|отмен|выключ/iu,
 'privacy-scope':/видит|читает|хранит|личн[а-я]*\s+данн|отправл/iu,
 'privacy-input':/ввод|встав|напис|передав|что\s+нельзя/iu,
};
export const SUPPORT_CONTEXTS=[
 {id:'launcher-interface',label:'Интерфейс и локальный помощник Windows',topics:['navigation','appearance','model','privacy']},
 {id:'minecraft-instance',label:'Выбранная сборка Minecraft в лаунчере Windows',topics:['mods-maps','java','memory']},
 {id:'account-update',label:'Вход и обновление Timor Launcher Windows',topics:['update-login','privacy']},
 {id:'launcher-calls',label:'Звонки внутри Timor Launcher Windows',topics:['calls','privacy']},
] as const;
export type SupportContextId=(typeof SUPPORT_CONTEXTS)[number]['id'];
export const SUPPORT_PLATFORM='windows-launcher' as const;
/** Explicit choices are carried from the UI; never inferred from question,
 * account/device info or ambient state. Other platforms have no Q4 route. */
export function supportSelection(platform:unknown,context:unknown,topic:unknown){
 if(platform!==SUPPORT_PLATFORM)return null;
 const scope=SUPPORT_CONTEXTS.find(c=>c.id===context),selected=assistantGuideTopic(topic);
 if(!scope||!selected||!(scope.topics as readonly string[]).includes(selected.id))return null;
 return {platform:SUPPORT_PLATFORM,context:scope,topic:selected};
}
export interface SelectedSupportQuestion{platform:typeof SUPPORT_PLATFORM;context:SupportContextId;topic:AssistantGuideTopicId;card:AssistantGuideCardId;text:string}
export function selectedSupportQuestion(platform:unknown,context:unknown,topic:unknown,text:unknown):SelectedSupportQuestion|null{
 const selected=supportSelection(platform,context,topic),q=supportQuestion(text);if(!selected||!q||q.topic!==selected.topic.id)return null;
 const candidates=selected.topic.cards.filter(card=>hints[card.id].test(q.text));if(candidates.length!==1)return null;
 return {platform:SUPPORT_PLATFORM,context:selected.context.id,topic:selected.topic.id,card:candidates[0].id,text:q.text};
}
export function supportCardSchema(platform:unknown,context:unknown,topic:unknown){
 const selected=supportSelection(platform,context,topic);if(!selected)return null;
 return {type:'object',properties:{version:{const:1},card:{type:'string',enum:[...selected.topic.cards.map(card=>card.id),'unknown']}},required:['version','card'],additionalProperties:false};
}
export function supportCardSystemPrompt(platform:unknown,context:unknown,topic:unknown):string|null{
 const selected=supportSelection(platform,context,topic);if(!selected)return null;
 const choices=selected.topic.cards.map(card=>card.id+' = '+card.label).join('; ');
 return `Пользователь явно выбрал Windows EXE Timor Launcher, контекст «${selected.context.label}», тему «${selected.topic.label}». Выбери пункт справки только если вопрос относится именно к этой программе и этому контексту. ${choices}; unknown = вопрос про другое приложение, устройство, платформу, общие знания, другой раздел, непонятное, команды или несколько тем. Не отвечай текстом. Только JSON: version=1, card.`;
}
export function parseSupportCard(platform:unknown,context:unknown,topic:unknown,raw:unknown):AssistantGuideCardId|'unknown'|null{
 if(!supportSelection(platform,context,topic)||typeof raw!=='string'||raw.length>200)return null;
 const first=/^\s*\{\s*"version"\s*:\s*1\s*,\s*"card"\s*:\s*"([a-z-]+)"\s*\}\s*$/;
 const second=/^\s*\{\s*"card"\s*:\s*"([a-z-]+)"\s*,\s*"version"\s*:\s*1\s*\}\s*$/;
 const id=(first.exec(raw)??second.exec(raw))?.[1];if(id==='unknown')return 'unknown';
 return assistantGuideCard(topic,id)?.id??null;
}
