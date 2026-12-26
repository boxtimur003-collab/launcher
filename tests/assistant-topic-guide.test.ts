import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ASSISTANT_GUIDE_TOPICS,assistantGuideTopic,assistantGuideCard} from '../src/shared/assistantTopicGuide';
test('explicit topic then exact card; unknown/mismatched IDs never return answer',()=>{
 const ids=new Set<string>(),cards=new Set<string>();
 for(const topic of ASSISTANT_GUIDE_TOPICS){assert(!ids.has(topic.id));ids.add(topic.id);assert.equal(assistantGuideTopic(topic.id),topic);
  for(const card of topic.cards){assert(!cards.has(card.id));cards.add(card.id);assert.equal(assistantGuideCard(topic.id,card.id),card);assert(card.answer.length>20);
   for(const other of ASSISTANT_GUIDE_TOPICS)if(other.id!==topic.id)assert.equal(assistantGuideCard(other.id,card.id),null);
  }
 }
 assert.equal(ids.size,9);assert.equal(cards.size,18);
 for(const id of [null,undefined,'','__proto__','constructor','execute','https://invalid']){assert.equal(assistantGuideTopic(id),null);assert.equal(assistantGuideCard(id,'library'),null);assert.equal(assistantGuideCard('navigation',id),null);}
});
test('static guide is read-only and contains no generated model action or private context',()=>{
 const guide=JSON.stringify(ASSISTANT_GUIDE_TOPICS);assert(!guide.includes('http://'));assert(!guide.includes('https://'));assert(!guide.includes('credential'));assert(!guide.includes('token'));
 assert.match(assistantGuideCard('memory','memory-proposal')!.answer,/Автоматическое применение отключено/);
 assert.match(assistantGuideCard('model','model-pick')!.answer,/официальный Qwen Q3/);
 assert.match(assistantGuideCard('calls','turn')!.answer,/без звонка и микрофона/);
});
