import {generateKeyPairSync,randomUUID,randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {generateXrayXhttpOutboundDraft} from '../src/main/vpn/xrayXhttpDraft';

const dir=process.argv[2];if(process.argv.length!==3||!dir)throw Error('owned fixture directory required');
const {publicKey}=generateKeyPairSync('x25519');
const material=publicKey.export({format:'jwk'}).x;
if(typeof material!=='string')throw Error('fixture key generation failed');
const id=randomUUID(),shortId=randomBytes(8).toString('hex');
const modes=['auto','packet-up','stream-up','stream-one'] as const;
for(const mode of modes){
  const supplied=JSON.stringify({protocol:'vless',settings:{vnext:[{address:'endpoint.example.com',port:443,users:[{id,encryption:'none'}]}]},
    streamSettings:{network:'xhttp',security:'reality',xhttpSettings:{host:'host.example.org',path:'/fixture/',mode},realitySettings:{serverName:'identity.example.net',fingerprint:'chrome',password:material,shortId}}});
  const result=generateXrayXhttpOutboundDraft(supplied);
  if(result.status!=='offline-only-disabled')throw Error('draft unexpectedly active');
  // Test-only wrapper; never a launcher-generated runtime configuration.
  const fixture={log:{loglevel:'none'},inbounds:[],outbounds:[result.outbound]};
  writeFileSync(join(dir,mode+'.json'),JSON.stringify(fixture),{flag:'wx',mode:0o600});
  if(mode==='auto'){
    const bad={...fixture,outbounds:[{...result.outbound,streamSettings:{...result.outbound.streamSettings,xhttpSettings:{...result.outbound.streamSettings.xhttpSettings,mode:'not-a-mode'}}}]};
    writeFileSync(join(dir,'negative.json'),JSON.stringify(bad),{flag:'wx',mode:0o600});
  }
}
