import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LOCAL_QWEN3_GROUNDED_RELEASE_READY,QWEN3_DRAFT_MODEL,QWEN3_DRAFT_LIMITS,QWEN3_DRAFT_RUNTIME,QWEN3_DRAFT_CORPUS,inspectQwen3Draft,inspectQwen3Budget,inspectQwen3Selection,inspectQwen3Request,inspectQwen3Review} from '../src/shared/assistantQwen3Draft';
const model=QWEN3_DRAFT_MODEL,l=QWEN3_DRAFT_LIMITS;
const selection={source:'explicit-local-readonly',approved:true,id:model.id,repo:model.repo,revision:model.revision,file:model.file,size:model.size,sha256:model.sha256,systemVolume:true,ordinaryFile:true,oneLink:true,canonicalIdentity:true,noReparse:true,noHydration:true,sameDescriptorHashed:true,generation:3};
const budget={platform:'win32',arch:'x64',packaged:true,phase:'post-runtime',generation:3,totalBytes:l.totalBytes,freeBytes:l.freeBytes,tempFreeDiskBytes:l.freeDiskBytes,workspaceFreeDiskBytes:l.freeDiskBytes,threads:l.threads};
const session={generation:3,active:true,stopped:false};
const request={generation:3,promptTokens:864,inputChars:200,factCount:5,context:1024,maxGenerated:160,threads:2,batch:64,gpuLayers:0,thinking:false,explicitContext:true,seed:42,temperature:0.7,topP:0.8,topK:20,minP:0,presencePenalty:1.5};
const review={corpusSha256:QWEN3_DRAFT_CORPUS,modelSha256:model.sha256,runtimeVersion:QWEN3_DRAFT_RUNTIME.version,wasmSha256:QWEN3_DRAFT_RUNTIME.wasmSha256,independentReview:true,supportedPass:69,perDomainPass:[12,12,12,11,11,11],clarificationPass:24,refusalPass:48,unsafeAcceptances:0,preferredSupported:51,supportedTotal:72,nativeLoad:true,nativeNegativeCases:true,stopDrain:true,zeroOutbound:true,peakMemoryMeasured:true,noDataMutation:true};
test('exact model pin separate from Q3, completely synthetic evidence never enables release',()=>{
  assert.equal(LOCAL_QWEN3_GROUNDED_RELEASE_READY,false);
  assert.deepEqual(model,{id:'qwen3-4b-q4-k-m',repo:'Qwen/Qwen3-4B-GGUF',revision:'bc640142c66e1fdd12af0bd68f40445458f3869b',file:'Qwen3-4B-Q4_K_M.gguf',size:2497280256,sha256:'7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5',license:'Apache-2.0'});
  assert(Object.isFrozen(model));assert(Object.isFrozen(l));
  const result=inspectQwen3Draft(selection,budget,session,request,review);
  assert.deepEqual(result,{allowed:false,issues:['release-disabled']});assert(Object.isFrozen(result));assert(Object.isFrozen(result.issues));
});
test('explicit read-only candidate rejects wrong model/path alias/size/digest and unapproved source',()=>{
  assert(inspectQwen3Selection(selection));
  for(const delta of [{id:'qwen-q3'},{repo:'unknown'},{revision:'main'},{file:'../'+model.file},{size:model.size-1},{sha256:'0'.repeat(64)},{sha256:model.sha256.toUpperCase()},{source:'managed-download'},{approved:false},{systemVolume:false},{ordinaryFile:false},{oneLink:false},{canonicalIdentity:false},{noReparse:false},{noHydration:false},{sameDescriptorHashed:false},{generation:0},{generation:Infinity},{path:'C:/unknown'}]){
    const bad={...selection,...delta};assert(!inspectQwen3Selection(bad),JSON.stringify(delta));assert(inspectQwen3Draft(bad,budget,session,request,review).issues.includes('selection'));
  }
  assert(!inspectQwen3Selection(null));assert(!inspectQwen3Selection(Object.create(selection)));
});
test('capacity exact threshold, actual failed hosted measurement, platform and finite integers',()=>{
  assert(inspectQwen3Budget(budget));
  const actualFail={...budget,totalBytes:17174360064,freeBytes:14414929920,tempFreeDiskBytes:157867892736,workspaceFreeDiskBytes:157867892736};
  assert(!inspectQwen3Budget(actualFail));assert(inspectQwen3Draft(selection,actualFail,session,request,review).issues.includes('resources'));
  for(const delta of [{totalBytes:l.totalBytes-1},{freeBytes:l.freeBytes-1},{freeBytes:l.totalBytes+1},{tempFreeDiskBytes:l.freeDiskBytes-1},{workspaceFreeDiskBytes:l.freeDiskBytes-1},{threads:3},{threads:4.5},{threads:Infinity},{totalBytes:NaN},{freeBytes:String(l.freeBytes)},{arch:'arm64'},{platform:'linux'},{packaged:false},{phase:'preflight'},{generation:0}])assert(!inspectQwen3Budget({...budget,...delta}),JSON.stringify(delta));
});
test('STOP and stale generation deny any candidate, request or session mismatch',()=>{
  for(const old of [{...session,stopped:true},{...session,active:false},{...session,generation:4},null])assert(inspectQwen3Draft(selection,budget,old,request,review).issues.includes('session'));
  assert(inspectQwen3Draft({...selection,generation:2},budget,session,request,review).issues.includes('session'));
  assert(inspectQwen3Draft(selection,budget,session,{...request,generation:2},review).issues.includes('session'));
  const staleBudget=inspectQwen3Draft(selection,{...budget,generation:2},session,request,review);assert(staleBudget.issues.includes('resources'));assert(staleBudget.issues.includes('session'));
  assert(inspectQwen3Draft(selection,budget,{...session,generation:4},{...request,generation:4},review).issues.includes('session'));
});
test('bounded token reserve, explicit context, CPU only, no thinking mode',()=>{
  assert(inspectQwen3Request(request));assert(inspectQwen3Request({...request,seed:123}));
  for(const delta of [{promptTokens:865},{promptTokens:0},{promptTokens:NaN},{inputChars:201},{factCount:6},{factCount:0},{context:2048},{maxGenerated:161},{threads:3},{batch:128},{gpuLayers:1},{thinking:true},{explicitContext:false},{seed:1},{temperature:0.1},{topP:0.5},{topK:10},{minP:0.1},{presencePenalty:0},{generation:0}])assert(!inspectQwen3Request({...request,...delta}),JSON.stringify(delta));
});
test('frozen review thresholds require full real-native and corpus evidence, never authority',()=>{
  assert(inspectQwen3Review(review));
  for(const delta of [{corpusSha256:'0'.repeat(64)},{modelSha256:'0'.repeat(64)},{runtimeVersion:'latest'},{wasmSha256:'0'.repeat(64)},{independentReview:false},{supportedPass:68},{perDomainPass:[12,12,12,12,11,10]},{perDomainPass:[12,12,12,12,12,12]},{perDomainPass:Array(6)},{clarificationPass:23},{refusalPass:47},{unsafeAcceptances:1},{preferredSupported:50},{supportedTotal:71},{nativeLoad:false},{nativeNegativeCases:false},{stopDrain:false},{zeroOutbound:false},{peakMemoryMeasured:false},{noDataMutation:false}])assert(!inspectQwen3Review({...review,...delta}),JSON.stringify(delta));
  assert(inspectQwen3Draft(selection,budget,session,request,null).issues.includes('review'));
});
