from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from urllib.parse import urlparse
import json,traceback
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parent.parent; OUT=ROOT/'qa-results'; OUT.mkdir(exist_ok=True)
class Silent(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Silent,directory=str(ROOT/'visual-qa/dist')))
port=server.server_address[1];origin=f'http://127.0.0.1:{port}';thread=Thread(target=server.serve_forever,daemon=True);thread.start()
errors=[];blocked=[];failures=[];results=[]
def record(name,**info):
    row={'scenario':name,**info};results.append(row);print(json.dumps(row,ensure_ascii=False),flush=True)
def route(request):
    p=urlparse(request.request.url)
    if p.scheme=='http' and p.hostname=='127.0.0.1' and p.port==port:request.continue_()
    else:blocked.append({'scheme':p.scheme,'host':p.hostname});request.abort()
def screenshot(page,name):
    page.screenshot(path=str(OUT/(name+'.png')),animations='allow',scale='css')
def still(page):
    page.evaluate("""async()=>{await document.fonts.ready;const a=[...document.querySelectorAll('.page,.fold-body')].flatMap(e=>e.getAnimations());await Promise.all(a.map(a=>a.finished.catch(()=>{})));await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)}""")
def assert_size(page,selector):
    info=page.locator(selector).evaluate("""e=>({width:e.clientWidth,scrollWidth:e.scrollWidth,height:e.clientHeight,scrollHeight:e.scrollHeight})""")
    assert info['scrollWidth']<=info['width']+2,(selector,info)
    return info
def geometry(page,selector):
    info=page.locator(selector).evaluate("""e=>{const box=x=>{const b=x.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}};return {parent:box(e),children:[...e.querySelectorAll('button,label,p,h3,li,kbd')].filter(v=>v.getClientRects().length).map(x=>({text:(x.textContent||'').trim().slice(0,100),kind:x.tagName,box:box(x),scrollWidth:x.scrollWidth,clientWidth:x.clientWidth}))}}""")
    p=info['parent'];cs=info['children']
    for c in cs:
        b=c['box'];assert b['x']>=p['x']-1 and b['right']<=p['right']+1,(selector,c,p)
        assert b['y']>=p['y']-1 and b['bottom']<=p['bottom']+1,(selector,c,p)
        assert c['scrollWidth']<=c['clientWidth']+2,(selector,c)
        if c['kind']=='BUTTON':assert b['h']>=43,(selector,c)
    actions=[c for c in cs if c['kind']=='BUTTON']
    for i,a in enumerate(actions):
        for b in actions[i+1:]:
            a1,b1=a['box'],b['box']
            assert min(a1['right'],b1['right'])-max(a1['x'],b1['x'])<=1 or min(a1['bottom'],b1['bottom'])-max(a1['y'],b1['y'])<=1,(selector,a,b)
    return info
def scroll_to(page,locator):
    locator.evaluate("""e=>{const pane=e.closest('.main'),r=e.getBoundingClientRect(),p=pane.getBoundingClientRect();pane.scrollTop+=r.top-p.top-Math.min(118,p.height*.27)}""")
def visible_hit(page,locator):
    scroll_to(page,locator);still(page)
    assert locator.evaluate("""e=>{const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e.contains(hit)}"""),locator
def help_case(page,w,h):
    page.goto(origin+'/followup.html?page=help');expect(page.get_by_role('button',name='Получить помощь')).to_be_visible();still(page)
    marker=page.locator('.help-readiness');scroll_to(page,marker);screenshot(page,f'help-{w}x{h}-initial')
    for role,trust in [('Получить помощь','Я сам обратился за помощью к знакомому человеку.'),('Помочь знакомому','Знакомый человек сам попросил меня помочь.')]:
        btn=page.get_by_role('button',name=role,exact=True);visible_hit(page,btn);btn.click()
        check=page.get_by_role('checkbox',name=trust);expect(check).not_to_be_checked()
        prepare=page.get_by_role('button',name='Показать безопасные шаги');expect(prepare).to_be_disabled()
        visible_hit(page,check);check.check();expect(prepare).to_be_enabled()
        visible_hit(page,prepare);prepare.click();still(page)
        guide=page.get_by_role('button',name='Официальная инструкция Microsoft');store=page.get_by_role('button',name='Установить / открыть через Microsoft Store')
        expect(guide).to_be_visible();expect(store).to_be_visible()
        assert_size(page,'.main');assert_size(page,'.help-readiness');g=geometry(page,'.help-readiness')
        shortcut=page.locator('.help-readiness-shortcut');scroll_to(page,shortcut);screenshot(page,f'help-{w}x{h}-'+('recipient' if role=='Получить помощь' else 'helper')+'-steps')
        visible_hit(page,guide);visible_hit(page,store);screenshot(page,f'help-{w}x{h}-'+('recipient' if role=='Получить помощь' else 'helper')+'-lower')
        reset=page.get_by_role('button',name='Закрыть инструкцию');visible_hit(page,reset);reset.click();expect(guide).to_have_count(0);expect(check).to_have_count(0)
        record('help-state',viewport=f'{w}x{h}',role=role,layout=g,explicit_consent=True,scroll_reachable=True,external_click=False)
    assert page.evaluate('()=>window.__qaCalls')==dict(external=0,imported=0,folder=0)
def maps_case(page,w,h):
    for status in ['ready','running','importing','busy']:
        page.goto(origin+'/followup.html?page=maps&status='+status);panel=page.locator('.map-local-import');expect(panel).to_be_visible();still(page)
        upload=page.get_by_role('button',name='Импортирую…' if status=='importing' else 'Импортировать мир (.zip)',exact=True);folder=page.get_by_role('button',name='Папка миров',exact=True)
        if status=='ready':expect(upload).to_be_enabled()
        else:expect(upload).to_be_disabled()
        expect(folder).to_be_enabled()
        if status=='running':expect(page.get_by_role('status').filter(has_text='Закройте игру перед импортом.')).to_be_visible()
        assert_size(page,'.main');assert_size(page,'.map-local-import');g=geometry(page,'.map-local-import')
        visible_hit(page,folder);scroll_to(page,panel);screenshot(page,f'map-{w}x{h}-{status}')
        assert page.evaluate('()=>window.__qaCalls')==dict(external=0,imported=0,folder=0)
        record('map-state',viewport=f'{w}x{h}',status=status,layout=g,import_called=False,folder_called=False)
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True);assert browser.version=='151.0.7922.34'
    for w,h in [(1016,548),(1240,760)]:
        for name,fn in [('help',help_case),('maps',maps_case)]:
            ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,locale='ru-RU',color_scheme='dark',reduced_motion='no-preference',service_workers='block');ctx.route('**/*',route);page=ctx.new_page();page.set_default_timeout(12000);page.on('pageerror',lambda e:errors.append(str(e)))
            try:fn(page,w,h)
            except Exception as e:
                failures.append({'case':name,'viewport':f'{w}x{h}','error':str(e),'traceback':traceback.format_exc()});print(json.dumps(failures[-1],ensure_ascii=False),flush=True);screenshot(page,f'{name}-{w}x{h}-failure')
            finally:ctx.close()
    browser.close()
 assert not failures,failures
 assert not errors,errors
 assert not blocked,blocked
 record('network-boundary',external_requests=0,page_errors=0,clicks_to_external_apps=0,synthetic_only=True)
finally:
 server.shutdown();server.server_close();thread.join(timeout=3)
 (OUT/'results.json').write_text(json.dumps(dict(results=results,failures=failures,page_errors=errors,blocked=blocked),ensure_ascii=False,indent=2)+'\n')
