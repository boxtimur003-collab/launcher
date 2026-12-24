/** Proposal only. Generate a demo-only Firestore rules variant; no IAM data access needed. */
import fs from 'node:fs';
export function generateScopedFirestoreRules(ownerUid){
if(typeof ownerUid!=='string'||!(/^[A-Za-z0-9_-]{1,128}$/).test(ownerUid)||ownerUid==='timor-worker-v1')throw Error('Invalid pinned owner UID');
const base=fs.readFileSync(new URL('../../../firebase/firestore.rules',import.meta.url),'utf8');
let rules=base.replace("    function gateOwner()",()=>`    function serviceWorker() {
      return request.auth != null && request.auth.uid == 'timor-worker-v1'
        && request.auth.token.get('timorWorker', false) == true
        && request.auth.token.get('workerOwnerUid', '') is string
        && request.auth.token.get('workerOwnerUid', '').matches('^[A-Za-z0-9_-]{1,128}$')
        && request.auth.token.workerOwnerUid == '${ownerUid}'
        && request.auth.token.workerOwnerUid != request.auth.uid
        && request.auth.token.firebase.sign_in_provider == 'password'
        && !exists(/databases/$(database)/documents/deletedAccounts/$(request.auth.uid));
    }
    function normalApp() {
      return request.auth == null || (request.auth.uid != 'timor-worker-v1'
        && request.auth.token.get('timorWorker', false) != true);
    }
    function workerTarget(uid) {
      return serviceWorker() && uid != request.auth.uid && uid != request.auth.token.workerOwnerUid;
    }
    function workerTombstone(uid) {
      return workerTarget(uid) && exists(/databases/$(database)/documents/deletedAccounts/$(uid));
    }
    function gateOwner()`);
rules=rules.replace('return request.auth.token.email ==','return normalApp() && request.auth.token.email ==');
rules=rules.replace('return request.auth == null || (!exists','return request.auth == null || (normalApp() && !exists');
rules=rules.replace('return request.auth != null;','return request.auth != null && normalApp();');
rules=rules.replace('allow write: if request.auth != null && request.auth.uid == uid','allow write: if request.auth != null && normalApp() && request.auth.uid == uid');
rules=rules.replace("    match /gateOk/{uid} {","    match /gateOk/{uid} {\n      allow delete: if workerTombstone(uid);");
rules=rules.replace("allow get: if request.auth != null && request.auth.uid == uid;","allow get: if request.auth != null && normalApp() && request.auth.uid == uid;");
rules=rules.replace("      allow list, write: if false;","      allow create, update: if workerTarget(uid) && request.resource.data.keys().hasOnly(['at', 'by'])\n        && request.resource.data.keys().hasAll(['at', 'by']) && request.resource.data.at == request.time\n        && request.resource.data.by == request.auth.token.workerOwnerUid;\n      allow list, delete: if false;",1);
rules=rules.replace("    match /users/{uid} {","    match /users/{uid} {\n      allow get: if serviceWorker();\n      allow delete: if workerTombstone(uid);");
rules=rules.replace("    match /usernames/{name} {","    match /usernames/{name} {\n      allow get: if serviceWorker();\n      allow delete: if resource.data.uid is string && workerTombstone(resource.data.uid);");
if(rules===base)throw Error('No rule changes');
return rules;
}
export const proofRules=generateScopedFirestoreRules('synthetic-owner');
if(process.argv[2]==='--emit-demo-only')fs.writeFileSync(new URL('./worker-firestore-scope.generated.rules',import.meta.url),proofRules);
