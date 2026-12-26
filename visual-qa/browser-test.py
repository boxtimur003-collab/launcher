"""Exact selected dense Glass variant 3 plus baseline, synthetic backdrops only."""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from urllib.parse import urlparse
import json,traceback,struct,zlib,math
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'qa-results';OUT.mkdir(exist_ok=True)
class Silent(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Silent,directory=str(ROOT/'visual-qa/dist')))
port=server.server_address[1];origin=f'http://127.0.0.1:{port}';thread=Thread(target=server.serve_forever,daemon=True);thread.start()
errors=[];blocked=[];failures=[];results=[]
def route(r):
    p=urlparse(r.request.url)
    if p.scheme=='http' and p.hostname=='127.0.0.1' and p.port==port:r.continue_()
    else:blocked.append(dict(scheme=p.scheme,host=p.hostname));r.abort()
def record(name,**info):
    item=dict(scenario=name,**info);results.append(item);print(json.dumps(item,ensure_ascii=False),flush=True)
def screenshot(page,name):
    return page.screenshot(path=str(OUT/(name+'.png')),animations='allow',scale='css')
def settle(page,selector):
    page.evaluate("""async(s)=>{await document.fonts.ready;const el=document.querySelector(s);if(el)await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)}""",selector)
def colors(locator):
    return locator.evaluate("""e=>{const style=getComputedStyle(e),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=canvas.height=1;
    const rgba=value=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=value;ctx.fillRect(0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data);};const r=e.getBoundingClientRect();
    return {fill:rgba(style.backgroundColor),ink:rgba(style.color),filter:style.backdropFilter||style.webkitBackdropFilter||'none',opacity:style.opacity,rect:{x:r.x,y:r.y,w:r.width,h:r.height}};}""")
def assert_viewbox(info,w,h):
    r=info['rect'];assert r['x']>=-1 and r['y']>=-1 and r['x']+r['w']<=w+1 and r['y']+r['h']<=h+1,info
def scroll_check(page,locator,must_overflow=False):
    expect(locator).to_be_visible()
    locator.evaluate("e=>{e.scrollTop=0}")
    info=locator.evaluate("e=>({height:e.clientHeight,content:e.scrollHeight,width:e.clientWidth,scrollWidth:e.scrollWidth})")
    assert info['height']>0 and info['scrollWidth']<=info['width']+1,info
    if must_overflow:assert info['content']>info['height']+1,info
    if info['content']>info['height']+1:
        locator.hover();page.mouse.wheel(0,800)
        page.wait_for_function("e=>e.scrollTop>0",arg=locator.element_handle())
        info['scrollTop']=locator.evaluate("e=>e.scrollTop")
        assert info['scrollTop']>0,info
    else:info['scrollTop']=0
    return info
def png_rows(data):
    # Playwright produces non-interlaced, 8-bit RGB/RGBA PNGs. Decode only
    # those exact formats so screenshot contrast is from actual rendered pixels.
    assert data[:8]==b'\x89PNG\r\n\x1a\n';offset=8;pieces=[]
    while offset<len(data):
        n=struct.unpack('>I',data[offset:offset+4])[0];tag=data[offset+4:offset+8];body=data[offset+8:offset+8+n];offset+=12+n
        if tag==b'IHDR':width,height,bits,color,_,_,interlace=struct.unpack('>IIBBBBB',body)
        if tag==b'IDAT':pieces.append(body)
        if tag==b'IEND':break
    assert bits==8 and color in (2,6) and interlace==0,(bits,color,interlace)
    bpp=3 if color==2 else 4;stride=width*bpp;raw=zlib.decompress(b''.join(pieces));assert len(raw)==height*(stride+1)
    rows=[];prev=bytearray(stride);idx=0
    def paeth(a,b,c):
        p=a+b-c;da,db,dc=abs(p-a),abs(p-b),abs(p-c)
        return a if da<=db and da<=dc else b if db<=dc else c
    for _ in range(height):
        mode=raw[idx];row=bytearray(raw[idx+1:idx+1+stride]);idx+=stride+1
        if mode:
            for i in range(stride):
                a=row[i-bpp] if i>=bpp else 0;b=prev[i];c=prev[i-bpp] if i>=bpp else 0
                row[i]=(row[i]+(a if mode==1 else b if mode==2 else (a+b)//2 if mode==3 else paeth(a,b,c) if mode==4 else 0))&255
        rows.append(row);prev=row
    return width,height,bpp,rows
def pixel(data,x,y):
    width,height,bpp,rows=data
    assert 0<=x<width and 0<=y<height
    return list(rows[y][x*bpp:x*bpp+3])
def contrast(a,b):
    def lum(rgb):
        sr=[c/255 for c in rgb[:3]]
        lin=[c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in sr]
        return .2126*lin[0]+.7152*lin[1]+.0722*lin[2]
    x,y=sorted((lum(a),lum(b)));return (y+.05)/(x+.05)
def desktop_theme(page,mode):
    page.get_by_role('button',name='Оформление',exact=True).click()
    page.get_by_role('button',name='Стеклянный',exact=True).click()
    page.get_by_role('button',name='Тёмная' if mode=='dark' else 'Светлая',exact=True).click()
    expect(page.locator('html')).to_have_attribute('data-style','glass');expect(page.locator('html')).to_have_attribute('data-theme',mode)
def desktop_overlay(page,w,h,mode,baseline):
    page.goto(origin+'/desktop.html?variant='+('baseline' if baseline else 'candidate'))
    desktop_theme(page,mode)
    page.get_by_role('button',name='QA: окно',exact=True).click();modal=page.get_by_role('dialog',name='QA: стеклянное окно');expect(modal).to_be_visible();settle(page,'.modal');m=colors(modal);assert_viewbox(m,w,h);assert 217<=m['fill'][3]<=223 and 'blur(18px)' in m['filter'],m
    page.get_by_role('button',name='Закрыть QA',exact=True).click();expect(modal).to_have_count(0)
    dd=page.get_by_role('combobox',name='Фон чата');dd.click();listbox=page.get_by_role('listbox',name='Фон чата');expect(listbox).to_be_visible();settle(page,'.themed-select-list');s=colors(listbox);assert_viewbox(s,w,h)
    screenshot(page,f'desktop-{w}x{h}-{mode}-'+('baseline' if baseline else 'consistent')+'-dropdown')
    page.get_by_role('option',name='Сетка',exact=True).click();expect(dd).to_contain_text('Сетка')
    page.get_by_role('button',name='Modrinth',exact=True).click();page.get_by_role('button',name='Выбрать категории',exact=True).click();menu=page.get_by_role('dialog',name='Категории Modrinth');expect(menu).to_be_visible();settle(page,'.catalog-category-panel');c=colors(menu);assert_viewbox(c,w,h)
    screenshot(page,f'desktop-{w}x{h}-{mode}-'+('baseline' if baseline else 'consistent')+'-categories')
    if baseline:
        assert s['filter']=='none' and c['filter']=='none',(s,c)
        if mode=='light':assert s['fill'][3]>=240 and c['fill'][3]>=240,(s,c)
    else:
        for a in (s,c):assert all(abs(x-y)<=1 for x,y in zip(a['fill'],m['fill'])) and a['ink']==m['ink'] and a['filter']==m['filter'] and a['opacity']=='1',(a,m)
    sc=scroll_check(page,menu.locator('.catalog-category-scroll'),must_overflow=w==980)
    for name in ('Сбросить','Применить'):
      button=menu.get_by_role('button',name=name,exact=True);expect(button).to_be_visible();assert_viewbox(colors(button),w,h)
      br=button.bounding_box();assert br['y']>=c['rect']['y'] and br['y']+br['height']<=c['rect']['y']+c['rect']['h']+1,br
    if not baseline:screenshot(page,f'desktop-{w}x{h}-{mode}-variant3-scroll')
    page.keyboard.press('Escape');expect(menu).to_have_count(0)
    page.get_by_role('button',name='Оформление',exact=True).click();expect(page.get_by_role('combobox',name='Фон чата')).to_contain_text('Сетка')
    page.get_by_role('button',name='Матрица',exact=True).click();expect(page.get_by_role('combobox',name='Фон чата')).to_contain_text('Сетка')
    page.get_by_role('button',name='Стеклянный',exact=True).click();expect(page.get_by_role('combobox',name='Фон чата')).to_contain_text('Сетка')
    record('desktop-overlay',viewport=f'{w}x{h}',mode=mode,variant='baseline' if baseline else 'consistent',modal=m,background_dropdown=s,categories=c,category_scroll=sc,independent_wall=True)
def visual_contrast(page,w,h,mode):
    page.goto(origin+'/desktop.html?variant=candidate');desktop_theme(page,mode)
    dd=page.get_by_role('combobox',name='Фон чата');dd.click();listbox=page.get_by_role('listbox',name='Фон чата');settle(page,'.themed-select-list')
    option=page.get_by_role('option',name='Точки',exact=True);expect(option).to_be_visible()
    # Actual popup remains unchanged. A fixture-only swatch immediately behind
    # its portal samples bright, dark and patterned backgrounds. It is pointer-
    # inert and never present in app code.
    for variant in ('consistent',):
      for backdrop in ('bright','dark','pattern'):
        page.evaluate("""({variant,backdrop,mode})=>{
          document.getElementById('qa-swatch')?.remove();document.getElementById('qa-readable-rows')?.remove();
          const root=document.documentElement;
          if(variant==='consistent')root.style.removeProperty('--overlay-fill');
          else root.style.setProperty('--overlay-fill',mode==='dark'?'rgb(38 43 70 / 20%)':'rgb(245 243 252 / 20%)');
          if(variant==='shell-20-readable-rows'){const style=document.createElement('style');style.id='qa-readable-rows';style.textContent='.themed-select-list .themed-select-option { background:var(--overlay-solid); }';document.head.append(style);}
          const popup=document.querySelector('.themed-select-list'),r=popup.getBoundingClientRect(),swatch=document.createElement('div');swatch.id='qa-swatch';
          Object.assign(swatch.style,{position:'fixed',left:(r.left-30)+'px',top:(r.top-30)+'px',width:(r.width+60)+'px',height:(r.height+60)+'px',zIndex:'1099',pointerEvents:'none',background:backdrop==='bright'?'#f5f5f5':backdrop==='dark'?'#101010':'repeating-linear-gradient(90deg,#f5f5f5 0 42px,#101010 42px 84px)'});
          document.body.append(swatch);
        }""",dict(variant=variant,backdrop=backdrop,mode=mode))
        settle(page,'.themed-select-list');info=colors(listbox);opt=colors(option);r=opt['rect'];sample=(round(r['x']+r['w']-12),round(r['y']+r['h']/2));image=png_rows(screenshot(page,f'contrast-{mode}-{variant}-{backdrop}'));background=pixel(image,*sample);ratio=contrast(opt['ink'],background)
        if variant=='consistent':assert 217<=info['fill'][3]<=223 and ratio>=4.5,(variant,mode,backdrop,ratio,info,background)
        else:
            assert 49<=info['fill'][3]<=53 and 'blur(18px)' in info['filter'],info
            if variant=='shell-20-readable-rows':assert ratio>=4.5,(variant,mode,backdrop,ratio)
        record('glass-readability-sample',mode=mode,variant=variant,background=backdrop,fill_alpha=info['fill'][3],blur=info['filter'],text_rgba=opt['ink'],rendered_row_pixel=background,contrast=round(ratio,2),passes_4_5=ratio>=4.5,fixture_only=True)
    page.evaluate("()=>{document.getElementById('qa-swatch')?.remove();document.getElementById('qa-readable-rows')?.remove();document.documentElement.style.removeProperty('--overlay-fill')}")
    page.keyboard.press('Escape');expect(listbox).to_have_count(0)
    page.emulate_media(forced_colors='active');dd.click();expect(listbox).to_be_visible();settle(page,'.themed-select-list');f=colors(listbox);assert f['filter']=='none' and f['fill'][3]==255,f
    record('forced-colors',mode=mode,fill=f['fill'],filter=f['filter'])
def mobile(page,w,h):
    page.goto(origin+'/mobile.html');page.get_by_role('radio',name='Стеклянный',exact=False).click();expect(page.locator('html')).to_have_attribute('data-style','glass')
    for mode in ('dark','light'):
      page.get_by_role('radio',name='Тёмная' if mode=='dark' else 'Светлая',exact=True).click()
      wall=page.get_by_label('Фон чата',exact=True);wall.select_option('grid');page.get_by_role('radio',name='Матрица',exact=False).click();expect(wall).to_have_value('grid');page.get_by_role('radio',name='Стеклянный',exact=False).click();expect(wall).to_have_value('grid')
      page.get_by_role('button',name='QA: меню',exact=True).click();menu=page.get_by_role('menu',name='Действия с чатами');expect(menu).to_be_visible();settle(page,'.chat-actions-panel');m=colors(menu);assert_viewbox(m,w,h);assert 222<=m['fill'][3]<=227 and 'blur(14px)' in m['filter'],m;screenshot(page,f'android-{w}x{h}-{mode}-glass-menu');page.keyboard.press('Escape');expect(menu).to_have_count(0)
      sc=scroll_check(page,page.locator('.scroll.settings-hub'),must_overflow=w==360)
      record('mobile-glass',viewport=f'{w}x{h}',mode=mode,menu=m,settings_scroll=sc,independent_wall=True)
    page.get_by_role('button',name='Тестовый чат',exact=True).click();expect(page.locator('.chat-wrap')).to_have_attribute('data-chat-wall','grid');expect(page.locator('canvas.style-fx-chat')).to_have_count(0)
def web(page,w,h):
    page.goto(origin+'/web.html');page.locator('.tc-theme[data-t="glass"]').click();expect(page.locator('html')).to_have_attribute('data-theme','glass');settings=page.locator('.tc-settings');settle(page,'.tc-settings');m=colors(settings);assert_viewbox(m,w,h);assert 217<=m['fill'][3]<=223 and 'blur(18px)' in m['filter'],m
    wall=page.locator('.tc-walls').get_by_role('button',name='Сетка',exact=True);wall.click()
    page.locator('.tc-theme[data-t="matrix"]').click();expect(wall).to_have_class('tc-wall on');page.locator('.tc-theme[data-t="glass"]').click();expect(wall).to_have_class('tc-wall on')
    live=page.get_by_role('switch',name='Живые обои темы',exact=True)
    if live.is_checked():live.click()
    screenshot(page,f'web-{w}x{h}-glass-settings')
    sc=scroll_check(page,page.locator('.tc-scroll'),must_overflow=w==360)
    screenshot(page,f'web-{w}x{h}-glass-settings-scroll')
    page.get_by_role('button',name='Тестовый чат',exact=True).click();expect(page.locator('html')).to_have_attribute('data-wall','grid');expect(page.locator('#tc-fx-chat')).to_have_count(0)
    record('web-glass',viewport=f'{w}x{h}',settings=m,settings_scroll=sc,independent_wall=True)
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True);assert browser.version=='151.0.7922.34'
    cases=[]
    for w,h in [(980,640),(1240,760)]:
      for mode in ['dark','light']:
       for baseline in [True,False]:cases.append((f'desktop-{w}-{mode}-{baseline}',w,h,desktop_overlay,(w,h,mode,baseline)))
    for mode in ['dark','light']:cases.append((f'contrast-{mode}',1240,760,visual_contrast,(1240,760,mode)))
    for w,h in [(360,640),(390,760)]:cases.append((f'mobile-{w}',w,h,mobile,(w,h)))
    for w,h in [(360,640),(980,700)]:cases.append((f'web-{w}',w,h,web,(w,h)))
    for name,w,h,fn,args in cases:
      ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,locale='ru-RU',color_scheme='dark',reduced_motion='no-preference',service_workers='block');ctx.route('**/*',route);page=ctx.new_page();page.set_default_timeout(12000);page.on('pageerror',lambda e:errors.append(str(e)))
      try:fn(page,*args)
      except Exception as e:
       item=dict(case=name,error=str(e),traceback=traceback.format_exc());failures.append(item);print(json.dumps(item,ensure_ascii=False),flush=True);screenshot(page,name+'-failure')
      finally:ctx.close()
    browser.close()
 assert not failures,failures
 assert not errors,errors
 assert not blocked,blocked
 record('network-boundary',external_requests=0,page_errors=0,synthetic_only=True)
finally:
 server.shutdown();server.server_close();thread.join(timeout=3)
 (OUT/'glass-results.json').write_text(json.dumps(dict(results=results,failures=failures,page_errors=errors,blocked=blocked),ensure_ascii=False,indent=2)+'\n')
