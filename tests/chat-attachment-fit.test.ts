import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attachmentBubbleClass,attachmentPreviewSize,isAttachmentSticker,parseAttachmentMarker } from '../src/shared/chatAttachment';
test('photo and video preview geometry bounds both axes, never upscales and handles tall, wide and tiny media',()=>{
 assert.deepEqual(attachmentPreviewSize(1080,1920),{width:180,height:320});
 assert.deepEqual(attachmentPreviewSize(1920,1080),{width:320,height:180});
 assert.deepEqual(attachmentPreviewSize(500,500),{width:320,height:320});
 assert.deepEqual(attachmentPreviewSize(80,45),{width:80,height:45});
 assert.deepEqual(attachmentPreviewSize(400,800,true),{width:88,height:176});
 assert.deepEqual(attachmentPreviewSize(0,NaN),{width:240,height:160});
 for(const dims of [[1,10000],[10000,1],[10,10],[1000000,1000000]]) {
   const size=attachmentPreviewSize(dims[0],dims[1]);
   assert.ok(size.width>=1&&size.width<=320&&size.height>=1&&size.height<=320);
 }
});
test('only exact regular media/file markers take attachment layout; circles, voice, sticker convention preserved',()=>{
 const photo=parseAttachmentMarker('[[file:synthetic:media:portrait.png]]'),file=parseAttachmentMarker('[[file:synthetic:file:document.pdf]]');
 assert.equal(attachmentBubbleClass(photo),' attachment-bubble attachment-media');
 assert.equal(attachmentBubbleClass(file),' attachment-bubble attachment-file');
 assert.equal(attachmentBubbleClass(parseAttachmentMarker('[[file:synthetic:circle:circle.mp4]]')),'');
 assert.equal(attachmentBubbleClass(parseAttachmentMarker('[[file:synthetic:voice:voice.webm]]')),'');
 assert.equal(attachmentBubbleClass(parseAttachmentMarker('[[file:synthetic:media:broken')),'');
 assert.ok(isAttachmentSticker(parseAttachmentMarker('[[file:synthetic:media:sticker.png]]')));
 assert.ok(isAttachmentSticker(parseAttachmentMarker('[[file:synthetic:media:sticker.webp]]')));
 assert.ok(!isAttachmentSticker(photo));
});
test('desktop and mobile/web share fit geometry after their chat CSS; media retains explicit preview/download and context actions',()=>{
 const css=fs.readFileSync('src/renderer/styles/attachment-fit.css','utf8');
 const mobile=fs.readFileSync('src/mobile/chatMenu.css','utf8');
 const media=fs.readFileSync('src/renderer/components/media.tsx','utf8');
 const row=fs.readFileSync('src/renderer/components/chatBits.tsx','utf8');
 for(const entry of ['src/mobile/main.tsx','src/renderer/main.tsx']){
  const text=fs.readFileSync(entry,'utf8');
  assert.ok(text.indexOf('attachment-fit.css')>text.indexOf('chat-composer.css'));
 }
 assert.ok(css.includes('width:fit-content'));assert.ok(css.includes('flex-direction:column'));assert.ok(css.includes('margin:0 2px 0 auto'));
 assert.ok(css.includes('text-overflow:ellipsis'));assert.ok(!mobile.includes(':has(.bubble-text img'));
 assert.match(media,/naturalWidth,e\.currentTarget\.naturalHeight/);assert.match(media,/videoWidth,e\.currentTarget\.videoHeight/);
 assert.match(media,/aria-label="Скачать видео"/);assert.match(media,/aria-label="Скачать фото"/);
 assert.match(media,/download=\{name\}/);assert.match(row,/bubble-context-trigger/);assert.match(row,/attachmentLayout/);
});
