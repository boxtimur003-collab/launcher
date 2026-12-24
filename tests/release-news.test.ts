import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeNews,majorNews,normalizeReleaseNews,parseReleaseNewsCache,releaseNewsUrl,releaseNoteSnippets } from '../src/shared/releaseNews';
import { HISTORY_COMPLETE,HISTORY_REPO,PUBLISHED_HISTORY } from '../src/shared/releaseNewsHistory';
const date='2026-12-24T12:08:01Z',now=Date.parse('2026-12-24T13:00:00Z');
const raw=(tag:string,body='Merge pull request #1')=>({tag_name:tag,name:'<img onerror=alert(1)>',draft:false,prerelease:false,published_at:date,body,assets:[{name:'Timor.exe',state:'uploaded'}]});
test('news accepts only published known tag/channel and never uses external release URLs or raw HTML',()=>{
 const rows=normalizeReleaseNews([
  raw('v1.17.75'),{...raw('v1.17.76'),draft:true},{...raw('v1.17.77'),prerelease:true},raw('https://bad.invalid'),
  {...raw('android-next-v1.18.4'),prerelease:true,assets:[{name:'app.apk',state:'uploaded'}]},
  {...raw('android-next-v1.18.5'),prerelease:true,assets:[{name:'app.zip',state:'uploaded'}]},
  {...raw('v1.17.78'),published_at:'invalid'},raw('v1.17.79'),
 ],now);
 assert.equal(rows.length,3);
 assert.equal(rows.find(r=>r.version==='1.18.4')?.channel,'android');
 assert.equal(majorNews(rows)?.version,'1.17.75');
 assert.deepEqual(rows.find(r=>r.version==='1.17.79')?.notes,['Описание не сохранилось']);
 assert.equal(releaseNewsUrl(HISTORY_REPO,'v1.17.75'),'https://github.com/boxtimur003-collab/launcher/releases/tag/v1.17.75');
 assert.equal(releaseNewsUrl('https://bad.invalid','v1.17.75'),'');
 assert.equal(releaseNewsUrl(HISTORY_REPO,'javascript:bad'),'');
 assert.equal(releaseNoteSnippets('![x](https://bad.invalid/image)\n[Описание](https://bad.invalid)')[0],'Описание');
});
test('bundled archive is all 59 distinct published versions in verified public pages 1–6, including Android Next',()=>{
 assert.ok(HISTORY_COMPLETE);
 assert.equal(PUBLISHED_HISTORY.length,59);assert.equal(new Set(PUBLISHED_HISTORY.map(r=>r.tag)).size,59);
 const entries=dedupeNews([...PUBLISHED_HISTORY,...PUBLISHED_HISTORY]);
 assert.equal(entries.length,59);assert.equal(entries.at(-1)?.tag,'v1.4.1');
 assert.equal(entries[0]?.tag,'android-next-v1.18.4');
 assert.equal(majorNews(entries)?.tag,'v1.17.75');
 assert.ok(entries.every(r=>!r.notes.join(' ').includes('Merge pull request')));
 const cached=parseReleaseNewsCache({repo:HISTORY_REPO,checkedAt:now,entries,complete:true},HISTORY_REPO,now);
 assert.equal(cached?.entries.length,59);assert.equal(cached?.complete,true);
 assert.equal(parseReleaseNewsCache({repo:'other/repo',checkedAt:now,entries},HISTORY_REPO,now),null);
 assert.equal(parseReleaseNewsCache({repo:HISTORY_REPO,checkedAt:now+120000,entries},HISTORY_REPO,now),null);
});
