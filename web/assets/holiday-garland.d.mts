export function holidaySeason(date?:Date):number|null;
export function holidayVariant(date?:Date):'classic'|'warm'|'frost'|'jewel'|'candy'|null;
export function holidayRefreshDelay(date?:Date):number;
export function holidayGarlandEnabled():boolean;
export function mountHolidayGarland(platform?:'web'|'desktop'|'mobile'):()=>void;
