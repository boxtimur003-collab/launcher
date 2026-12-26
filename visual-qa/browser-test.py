from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from urllib.parse import urlparse
import json,traceback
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
def snap(page):return page.evaluate('()=>window.__qaSnapshot()')
def record(name,**info):
    item=dict(scenario=name,**info);results.append(item);print(json.dumps(item,ensure_ascii=False),flush=True)
def screenshot(page,name):page.screenshot(path=str(OUT/(name+'.png')),animations='allow',scale='css')
def geometry(section):
    return section.evaluate("""e=>{const box=x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};return {section:box(e),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,actions:box(e.querySelector('.turn-relay-actions')),buttons:[...e.querySelectorAll('button')].map(b=>({label:b.textContent,mode:b.dataset.turnTransport??b.dataset.turnAction,box:box(b),scrollWidth:b.scrollWidth,clientWidth:b.clientWidth})),results:[...e.querySelectorAll('.turn-relay-results > *')].map(row=>({box:box(row),scrollWidth:row.scrollWidth,clientWidth:row.clientWidth}))}}""")
def assert_layout(section):
    g=geometry(section);assert g['scrollWidth']<=g['clientWidth']+2,g
    p=g['section']
    for i,a in enumerate(g['buttons']):
        b=a['box'];assert b['x']>=p['x']-1 and b['right']<=p['right']+1 and a['scrollWidth']<=a['clientWidth']+2 and b['h']>=44,a
        for c in g['buttons'][i+1:]:
            q=c['box'];assert min(b['right'],q['right'])-max(b['x'],q['x'])<=1 or min(b['bottom'],q['bottom'])-max(b['y'],q['y'])<=1,(a,c)
    modes={b['mode']:b['box'] for b in g['buttons']}
    all_,udp,tcp=(modes[k] for k in ('all','udp','tcp'));container=g['actions']
    assert abs(udp['w']-tcp['w'])<=1 and abs(udp['y']-tcp['y'])<=1,(modes,container)
    if p['w']>=560:
        assert abs(all_['y']-udp['y'])<=1 and all_['w']>=udp['w'] and abs(tcp['right']-container['right'])<=1,(modes,container)
    else:
        assert abs(all_['w']-container['w'])<=1 and all_['bottom']<=udp['y']-4 and abs(udp['x']-container['x'])<=1 and abs(tcp['right']-container['right'])<=1,(modes,container)
    if 'cancel' in modes:assert abs(modes['cancel']['w']-container['w'])<=1 and modes['cancel']['y']>=max(udp['bottom'],tcp['bottom'])+4,modes
    for i,row in enumerate(g['results']):
        assert row['scrollWidth']<=row['clientWidth']+2,row
        assert row['box']['x']>=p['x']-1 and row['box']['right']<=p['right']+1,row
        if i:assert g['results'][i-1]['box']['bottom']<=row['box']['y']-4,g['results']
    return g
def case(page,platform,w,h):
    page.goto(origin+'/turn.html?platform='+platform)
    sec=page.get_by_role('region',name='Проверка передачи TURN')
    expect(sec).to_be_visible();page.evaluate('async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)}')
    udp=sec.get_by_role('button',name='Проверить UDP',exact=True);tcp=sec.get_by_role('button',name='Проверить TCP',exact=True);all_=sec.get_by_role('button',name='Проверить передачу TURN',exact=True);status=sec.get_by_role('status')
    for b in (udp,tcp,all_):expect(b).to_be_enabled()
    assert snap(page)==[]
    udp.evaluate('e=>e.click()');assert snap(page)==[],'untrusted click must not start'
    udp.click();expect(status).to_contain_text('Клиент → TURN: UDP');expect(status).to_contain_text('ICE-коды: 701')
    rows=snap(page);assert len(rows)==1 and rows[0]['transport']=='udp' and rows[0]['peers']==rows[0]['closed']==2 and rows[0]['sends']==0,rows
    tcp.click();expect(status).to_contain_text('Клиент → TURN: TCP');expect(status).to_contain_text('2/2 сообщений');expect(status).to_contain_text('Клиент → TURN: UDP')
    rows=snap(page);assert len(rows)==2 and rows[1]['transport']=='tcp' and rows[1]['peers']==rows[1]['closed']==2 and rows[1]['channels']==rows[1]['channelClosed']==2 and rows[1]['sends']==2,rows
    g=assert_layout(sec);screenshot(page,f'{platform}-{w}x{h}-separate-results')
    page.get_by_role('button',name='QA: задержать').click();tcp.click();expect(sec.get_by_role('button',name='Отменить')).to_be_visible();expect(udp).to_be_disabled();expect(tcp).to_be_disabled();expect(all_).to_be_disabled()
    assert_layout(sec);screenshot(page,f'{platform}-{w}x{h}-active-cancel')
    udp.evaluate('e=>e.click()');assert len(snap(page))==3
    sec.get_by_role('button',name='Отменить').click();expect(status).to_contain_text('Проверка отменена.');expect(status).to_contain_text('Клиент → TURN: UDP')
    rows=snap(page);assert rows[2]['transport']=='tcp' and rows[2]['mode']=='hanging' and rows[2]['closed']==2 and rows[2]['channelClosed']==rows[2]['channels']==1,rows
    page.get_by_role('button',name='QA: задержать').click();udp.click();expect(sec.get_by_role('button',name='Отменить')).to_be_visible()
    page.get_by_role('button',name='QA: сменить аккаунт').click();expect(sec).to_have_count(0)
    page.wait_for_function('()=>window.__qaSnapshot()[3]?.closed===2');rows=snap(page);assert rows[3]['transport']=='udp' and rows[3]['sends']==0 and rows[3]['channelClosed']==rows[3]['channels']==1,rows
    page.get_by_role('button',name='QA: вернуть владельца').click();expect(sec).to_be_visible()
    # Production keeps an empty live region in the DOM but hides it with :empty.
    # Check the whole restored section and assert the exact no-stale-result contract.
    expect(sec).not_to_contain_text('2/2 сообщений')
    expect(sec).not_to_contain_text('Клиент → TURN: UDP')
    expect(sec).not_to_contain_text('Клиент → TURN: TCP')
    expect(status).to_have_count(0)
    empty_results=sec.locator('.turn-relay-results[role="status"]')
    expect(empty_results).to_have_count(1);expect(empty_results).to_be_empty();expect(empty_results).to_be_hidden()
    page.get_by_role('button',name='QA: только UDP').click();expect(udp).to_be_enabled();expect(tcp).to_be_disabled();tcp.evaluate('e=>e.click()');assert len(snap(page))==4
    page.get_by_role('button',name='QA: задержать').click();udp.click();expect(sec.get_by_role('button',name='Отменить')).to_be_visible()
    page.get_by_role('button',name='QA: только TCP').click();expect(udp).to_be_disabled();expect(tcp).to_be_enabled();expect(sec.get_by_role('button',name='Отменить')).to_have_count(0)
    page.wait_for_function('()=>window.__qaSnapshot()[4]?.closed===2');rows=snap(page);assert len(rows)==5 and rows[4]['transport']=='udp' and rows[4]['channelClosed']==rows[4]['channels']==1 and rows[4]['sends']==0,rows
    assert_layout(sec);screenshot(page,f'{platform}-{w}x{h}-configured-path')
    record('turn-entry',platform=platform,viewport=f'{w}x{h}',geometry=g,groups=rows,separate_results=True,explicit_only=True,owner_revoke=True,config_revoke=True,no_fallback=True,synthetic_peer_only=True)
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True);assert browser.version=='151.0.7922.34'
    for platform,w,h in [('windows',1016,548),('android',390,760),('web',360,640),('web',980,700)]:
        ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,locale='ru-RU',color_scheme='dark',reduced_motion='no-preference',service_workers='block');ctx.route('**/*',route);page=ctx.new_page();page.set_default_timeout(12000);page.on('pageerror',lambda e:errors.append(str(e)))
        try:case(page,platform,w,h)
        except Exception as e:
             item=dict(platform=platform,viewport=f'{w}x{h}',error=str(e),traceback=traceback.format_exc());failures.append(item);print(json.dumps(item,ensure_ascii=False),flush=True);screenshot(page,f'{platform}-{w}x{h}-failure')
        finally:ctx.close()
    browser.close()
 assert not failures,failures
 assert not errors,errors
 assert not blocked,blocked
 record('network-boundary',external_requests=0,page_errors=0,live_ice_requests=0)
finally:
 server.shutdown();server.server_close();thread.join(timeout=3)
 (OUT/'results.json').write_text(json.dumps(dict(results=results,failures=failures,page_errors=errors,blocked=blocked),ensure_ascii=False,indent=2)+'\n')
