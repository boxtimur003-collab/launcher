import { Bot } from 'lucide-react';
/** ID is an opaque main-process record, not log text or a file path. */
export const FAILURE_ASSISTANT_OPEN='timor:local-assistant-failure';
export function FailureAssistantButton({id,onOpen}:{id?:string;onOpen?:()=>void}):JSX.Element|null{
 if(!id||typeof window==='undefined'||!window.timor?.assistant)return null;
 return <button type="button" className="btn" onClick={()=>{onOpen?.();window.dispatchEvent(new CustomEvent(FAILURE_ASSISTANT_OPEN,{detail:id}));}}><Bot size={16}/> Локальный разбор / Qwen</button>;
}
