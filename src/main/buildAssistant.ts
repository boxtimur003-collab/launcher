/** QA-only interface, exact runner import is type-only. No application transaction host. */
export interface LocalPlannerRunner {generate(prompt:string,signal:AbortSignal):Promise<string>;stop():void}
