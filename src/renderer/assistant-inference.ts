import { FAILURE_MARKERS } from '../shared/assistantCrash';
import { RAM_MODEL_SYSTEM_PROMPT } from '../shared/buildAssistant';
// Separate, network-denied sandbox renderer. No launcher preload, Firebase, or app APIs.
import { Wllama } from '@wllama/wllama';
import wasm from '@wllama/wllama/esm/wasm/wllama.wasm?url';

const noop = () => undefined;
let running = false;
Object.defineProperty(window, 'runLocalAssistant', { value: async (prompt: string,mode:'ram'|'diagnosis'='ram'): Promise<string> => {
  if (running || typeof prompt !== 'string' || prompt.length > 8000 || !['ram','diagnosis'].includes(mode)) throw new Error('Invalid inference request');
  running = true;
  const engine = new Wllama({ default: wasm }, { suppressNativeLog: true, logger: {debug:noop,log:noop,warn:noop,error:noop} });
  // The library defaults to CDN-hosted compatibility assets on old engines.
  // This is an offline-only renderer: never attempt external fallback.
  engine.setCompat(null);
  try {
    const response = await fetch('/model', {cache:'no-store',redirect:'error'});
    if (!response.ok) throw new Error('Model unavailable');
    const blob = await response.blob();
    if (blob.size < 8 || blob.size > 700 * 1024 * 1024) throw new Error('Model size invalid');
    await engine.loadModel([blob], {n_ctx:1024,n_threads:2,n_gpu_layers:0,n_batch:64});
    const marker={type:'string',enum:[...FAILURE_MARKERS]};
    const schema=mode==='diagnosis'?{type:'object',properties:{version:{const:1},cause:marker,evidence:{type:'array',items:marker,minItems:1,maxItems:4}},required:['version','cause','evidence'],additionalProperties:false}:{type:'object',properties:{version:{const:1},actions:{type:'array',minItems:0,maxItems:1,items:{type:'object',properties:{kind:{const:'ram'},mb:{type:'integer',minimum:1024,maximum:65536}},required:['kind','mb'],additionalProperties:false}}},required:['version','actions'],additionalProperties:false};
    const result = await engine.createChatCompletion({messages:[{role:'system',content:mode==='diagnosis'?'Ответь только JSON: возможная причина и маркеры. Никаких команд или изменений.':RAM_MODEL_SYSTEM_PROMPT},{role:'user',content:prompt}],max_tokens:100,temperature:0.1,
      response_format:{type:'json_schema',json_schema:{name:mode==='diagnosis'?'timor_failure_diagnosis':'timor_ram_plan',strict:true,schema}}});
    const out=result.choices[0]?.message.content;
    return typeof out==='string' && out.length<=8000 ? out : '';
  } finally { await engine.exit().catch(noop); running=false; }
}, configurable:false, writable:false });
