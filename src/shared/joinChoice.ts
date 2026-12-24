import type { PlayInfo } from './activity';
import type { Instance } from './types';

export type JoinCompatibility = 'same-pack' | 'same-version' | 'server-version' | null;
type ChoiceInstance = Pick<Instance,'id'|'mcVersion'|'loader'|'loaderVersion'|'packProject'>;

/** LAN keeps exact loader/version compatibility; public servers may accept other client loaders. */
export function joinCompatibility(inst:ChoiceInstance,p:PlayInfo):JoinCompatibility{
  if(!p.mc||inst.mcVersion!==p.mc)return null;
  if(inst.loader===(p.loader??'vanilla')&&(p.lv===undefined||inst.loaderVersion===p.lv))
    return p.pack&&inst.packProject===p.pack?'same-pack':'same-version';
  return p.where==='server'?'server-version':null;
}

/** Pure recommendation only; no launch, import or networking. */
export function recommendJoinBuild(instances:ChoiceInstance[], p:PlayInfo, running:ReadonlySet<string>, exact:ReadonlySet<string>):string|null{
  const rank=(i:ChoiceInstance)=>{
    const kind=joinCompatibility(i,p);
    return !kind||running.has(i.id)?0:exact.has(i.id)?4:kind==='same-pack'?3:kind==='same-version'?2:1;
  };
  return instances.reduce<ChoiceInstance|null>((best,i)=>rank(i)>(best?rank(best):0)?i:best,null)?.id??null;
}
