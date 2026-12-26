const instance={id:'fixture-instance',name:'Synthetic fixture'};
const launcher={selectedId:instance.id,instances:[instance],refresh:async()=>undefined};
export function useLauncher(){return launcher;}
