export type SettingsGroup='account'|'game'|'appearance'|'communication'|'system'|'admin';
export interface Group {id:SettingsGroup;label:string;description:string}
const groups:Group[]=[
{id:'account',label:'Профиль',description:'Профиль лаунчера и независимый игровой ник Minecraft.'},
{id:'game',label:'Minecraft',description:'Java, память, папка сборок, перенос управления и моды.'},
{id:'appearance',label:'Оформление',description:'Цветовые темы, эффекты и оформление имени в чатах.'},
{id:'communication',label:'Общение',description:'Устройства, звонки, сообщения и кэш.'},
{id:'system',label:'Система',description:'Запуск, фоновый режим, статус игры и подключение.'},
];
const admin:Group={id:'admin',label:'Админ',description:'Управление аккаунтами, доступом и эффектами.'};
export function settingsGroups(isAdmin:boolean):Group[]{return isAdmin?[...groups,admin]:[...groups]}
