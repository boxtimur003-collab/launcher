"""Actual SettingsPage, Fold and ordinary preferences. Account/media/native services are synthetic stubs."""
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
errors=[];blocked=[];failures=[];results=[];console_events=[];screenshot_failures=[]
def route(r):
    p=urlparse(r.request.url)
    if p.scheme=='http' and p.hostname=='127.0.0.1' and p.port==port:r.continue_()
    else:blocked.append(dict(scheme=p.scheme,host=p.hostname));r.abort()
def record(name,**info):
    item=dict(scenario=name,**info);results.append(item);print(json.dumps(item,ensure_ascii=False),flush=True)
def screenshot(page,name):page.screenshot(path=str(OUT/(name+'.png')),animations='allow',scale='css',timeout=8000)
def failure_screenshot(page,name):
    try:screenshot(page,name)
    except Exception as e:
      item=dict(case=name,error=str(e)[:1200]);screenshot_failures.append(item);print(json.dumps(item,ensure_ascii=False),flush=True)
def observe(page,case):
    page.set_default_timeout(12000);page.set_default_navigation_timeout(15000)
    page.add_init_script("window.addEventListener('unhandledrejection', e => console.error('QA unhandled rejection:', String(e.reason?.message ?? e.reason).slice(0,1000)))")
    def page_error(e):
      item=dict(case=case,error=str(e)[:2000]);errors.append(item);print(json.dumps(dict(page_error=item),ensure_ascii=False),flush=True)
    page.on('pageerror',page_error)
    def log(msg):
      if msg.type in ('error','warning') and len(console_events)<100:
        item=dict(case=case,type=msg.type,text=msg.text[:1000]);console_events.append(item);print(json.dumps(dict(browser_console=item),ensure_ascii=False),flush=True)
    page.on('console',log)
def close_case(ctx,case):
    try:ctx.close()
    except Exception as e:failures.append(dict(case=case,error='context close: '+str(e)[:1200]))

def settle(page):page.evaluate("""async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);await Promise.all([...document.querySelectorAll('.settings,.local-ai-panel,.tc-settings,.settings-hub')].flatMap(e=>e.getAnimations({subtree:true})).filter(a=>a.playState!=='finished'&&a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))}""")
def nav(page,name):
    btn=page.get_by_role('navigation',name='Разделы настроек').get_by_role('button',name=name,exact=True)
    btn.focus();btn.press('Enter');expect(btn).to_have_attribute('aria-pressed','true');settle(page)
def fold(page,name):return page.locator('.settings-group > .fold > .fold-head').filter(has_text=name)
def info(page):
    return page.locator('.settings').evaluate("""e=>{const nav=e.querySelector('.settings-nav'),main=e.closest('.main'),group=e.querySelector('.settings-group');const rect=x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};return {nav:rect(nav),group:rect(group),main:rect(main),scrollWidth:main.scrollWidth,clientWidth:main.clientWidth,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,controls:group.querySelectorAll('.fold-content :is(button,input,select,textarea)').length,openFolds:group.querySelectorAll('.fold.open').length,buttons:[...nav.querySelectorAll('button')].map(x=>({...rect(x),cssMinHeight:parseFloat(getComputedStyle(x).minHeight),cssHeight:parseFloat(getComputedStyle(x).height)}))};}""")
def assert_layout(m,w,h,candidate):
    assert m['scrollWidth']<=m['clientWidth']+1,m
    for r in (m['nav'],m['group'],*m['buttons']):assert r['x']>=-1 and r['x']+r['w']<=w+1 and r['w']>0,m
    if candidate:
      assert all(r['cssMinHeight']>=44 and r['cssHeight']>=44 and r['h']>=44-0.0005 for r in m['buttons']),m
      if m['group']['x']>m['nav']['x']+1:assert m['group']['x']>=m['nav']['x']+m['nav']['w']+10,m
      else:assert m['group']['y']>=m['nav']['y']+m['nav']['h']+8,m
    assert m['nav']['y']>=0,m
    assert m['nav']['y']<h,m

def baseline(page,w,h):
    page.goto(origin+'/?variant=baseline');nav(page,'Minecraft');m=info(page);screenshot(page,f'baseline-{w}x{h}-minecraft');record('baseline',viewport=f'{w}x{h}',game=m)
    nav(page,'Оформление');screenshot(page,f'baseline-{w}x{h}-appearance');return m

def candidate(page,w,h,old):
    page.goto(origin+'/?variant=candidate');nav(page,'Minecraft');m=info(page);assert_layout(m,w,h,True);assert m['controls']<old['controls'],(m,old)
    assert m['openFolds']==2,m
    for name in ['Java','Папка сборок','Перенос управления']:expect(fold(page,name)).to_have_attribute('aria-expanded','false')
    expect(page.get_by_placeholder('Автоматически (подбор и загрузка нужной версии)')).to_have_count(0)
    screenshot(page,f'candidate-{w}x{h}-minecraft')
    slider=page.get_by_role('slider');slider.focus();slider.press('ArrowRight');page.wait_for_function("()=>window.__qa.patches.some(p=>p.ramMb===4608)")
    page.get_by_role('switch',name='Устанавливать моды лаунчера при запуске игры').click();page.wait_for_function("()=>window.__qa.patches.some(p=>p.autoMods===false)")
    fold(page,'Java').click();settle(page);path=page.get_by_placeholder('Автоматически (подбор и загрузка нужной версии)');expect(path).to_be_visible();path.fill('C:\\QA\\Manual\\java.exe');page.get_by_role('button',name='Сохранить',exact=True).click();page.wait_for_function("()=>window.__qa.patches.some(p=>p.javaPath==='C:\\\\QA\\\\Manual\\\\java.exe')")
    page.get_by_role('button',name='Найти Java',exact=True).click();page.wait_for_function("()=>window.__qa.counts.javaDetect===1");expect(page.get_by_role('button',name='Java 21',exact=False)).to_be_visible()
    fold(page,'Папка сборок').click();settle(page);page.get_by_role('button',name='Изменить',exact=True).click();page.wait_for_function("()=>window.__qa.counts.pickFolder===1&&window.__qa.patches.some(p=>p.instancesDir==='C:\\\\QA\\\\NewInstances')")
    fold(page,'Перенос управления').click();settle(page);base=page.get_by_label('Базовая сборка (из неё берётся управление)');expect(base).to_be_visible();base.select_option('qa-build');page.wait_for_function("()=>window.__qa.patches.some(p=>p.baseInstanceId==='qa-build')");page.get_by_role('switch',name='Переносить в новые сборки автоматически').click();page.wait_for_function("()=>window.__qa.patches.some(p=>p.autoTransfer===true)")
    # The true scrolling main host retains access to expanded sections in short windows.
    page.locator('.main').evaluate('e=>e.scrollTop=0');page.locator('.main').hover();page.mouse.wheel(0,800);page.wait_for_function("()=>document.querySelector('.main').scrollTop>0");record('game-controls',viewport=f'{w}x{h}',before=old['controls'],after=m['controls'],layout=m,scrollTop=page.locator('.main').evaluate('e=>e.scrollTop'),synthetic_callbacks=True)
    nav(page,'Оформление');assert_layout(info(page),w,h,True);expect(fold(page,'Тема и стиль')).to_have_attribute('aria-expanded','true');expect(fold(page,'Фон и эффекты')).to_have_attribute('aria-expanded','true');expect(fold(page,'Имя в чатах')).to_have_attribute('aria-expanded','false');screenshot(page,f'candidate-{w}x{h}-appearance-dark')
    wall=page.get_by_role('combobox',name='Фон чата');wall.click();page.get_by_role('option',name='Сетка',exact=True).click();expect(wall).to_contain_text('Сетка')
    economy=page.get_by_role('switch',name='Экономия эффектов');economy.click();expect(economy).to_be_checked();page.get_by_role('radio',name='Матрица',exact=True).click();expect(wall).to_contain_text('Сетка');expect(economy).to_be_checked();page.get_by_role('radio',name='Стеклянный',exact=True).click();expect(wall).to_contain_text('Сетка');expect(economy).to_be_checked();page.get_by_role('radio',name='Светлая',exact=True).click();expect(page.locator('html')).to_have_attribute('data-theme','light');screenshot(page,f'candidate-{w}x{h}-appearance-light')
    record('appearance',viewport=f'{w}x{h}',wall='grid',economy=True,theme='glass',independent=True)
    nav(page,'Общение');expect(fold(page,'Устройства и звук')).to_have_attribute('aria-expanded','false');assert page.evaluate('window.__qa.audioCalls.length')==0;fold(page,'Устройства и звук').click();settle(page);page.wait_for_function('()=>window.__qa.audioCalls.length===1');assert page.evaluate('window.__qa.audioCalls')==[[False,False]]
    mic=page.get_by_role('button',name='Уточнить названия микрофонов');expect(mic).not_to_be_visible();page.locator('.settings-advanced summary').focus();page.locator('.settings-advanced summary').press('Enter');expect(mic).to_be_visible();mic.click();page.wait_for_function('()=>window.__qa.audioCalls.some(x=>x[0]===true&&x[1]===false)');assert page.evaluate('window.__qa.audioCalls')==[[False,False],[True,False]];record('audio-disclosure',viewport=f'{w}x{h}',permission_only_after_explicit_click=True)
    nav(page,'Система');expect(fold(page,'Сеть звонков (TURN)')).to_have_count(0);page.evaluate("window.__qa.role('verify')");expect(fold(page,'Сеть звонков (TURN)')).to_have_attribute('aria-expanded','true');expect(page.get_by_text('QA: подтверждение почты',exact=True)).to_be_visible();page.evaluate("window.__qa.role('ordinary')");expect(fold(page,'Сеть звонков (TURN)')).to_have_count(0)
    page.evaluate("window.__qa.role('admin')");expect(fold(page,'Сеть звонков (TURN)')).to_have_attribute('aria-expanded','false');nav(page,'Админ');assert page.evaluate('window.__qa.counts.accountMount')==0;fold(page,'Управление аккаунтами').click();page.wait_for_function('()=>window.__qa.counts.accountMount===1');page.evaluate("window.__qa.role('ordinary')");expect(page.get_by_role('navigation',name='Разделы настроек').get_by_role('button',name='Админ',exact=True)).to_have_count(0);expect(page.get_by_text('QA: управление аккаунтами (без доступа к аккаунтам)',exact=True)).to_have_count(0);record('privileged-visibility',viewport=f'{w}x{h}',ordinary_hidden=True,verify_prompt=True,admin_lazy=True,revoke_hidden=True)
def rendered_controls(locator):
    return locator.evaluate("""e=>[...e.querySelectorAll('button,input,select,textarea,summary')].filter(x=>x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden').length""")
def qwen_exposed_controls(locator):
    # Chromium may assign a non-empty DOMRect to a descendant of a closed
    # native details element even though it is not exposed to the user.
    # Count controls reachable without expanding a disclosure, not layout boxes.
    return locator.evaluate("""e=>{
      const controls=[...e.querySelectorAll('button,input,select,textarea,summary')];
      const rects=controls.filter(x=>x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden');
      const exposed=x=>{
        for(let d=x.closest('details:not([open])');d;d=d.parentElement?.closest('details:not([open])')){
          const summary=d.querySelector(':scope > summary');
          if(!summary?.contains(x))return false;
        }
        return true;
      };
      const visible=rects.filter(exposed);
      return {rawRectCount:rects.length,exposedCount:visible.length,closedDetailCount:rects.length-visible.length,
        labels:visible.map(x=>(x.getAttribute('aria-label')||x.textContent||x.getAttribute('placeholder')||x.title||x.tagName).trim().slice(0,100))};
    }""")
def box_fit(locator,w,h):
    r=locator.bounding_box();assert r and r['x']>=-1 and r['x']+r['width']<=w+1 and r['y']>=-1 and r['y']+r['height']<=h+1,r
def qwen(page,w,h,variant,old=None):
    page.goto(origin+f'/?surface=qwen&variant={variant}');page.get_by_role('button',name='Открыть локального помощника').click()
    panel=page.get_by_role('dialog',name='Локальный помощник');expect(panel).to_be_visible();expect(panel.get_by_text('QA Fabric',exact=True)).to_be_visible();settle(page);box_fit(panel,w,h);assert panel.evaluate('e=>Number(getComputedStyle(e).opacity)')>=0.999;assert page.evaluate('window.__qwenMetrics.facts')==1
    metrics=qwen_exposed_controls(panel);assert metrics['exposedCount']>0 and metrics['rawRectCount']>=metrics['exposedCount'];screenshot(page,f'qwen-{variant}-{w}x{h}')
    assert panel.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    if variant=='candidate':
        assert old is not None and metrics['exposedCount']<old['exposedCount'],(metrics,old)
        expect(page.get_by_text('Не подключена',exact=True)).to_be_visible()
        copy=page.get_by_role('button',name='Копировать официальную ссылку');expect(copy).to_be_visible();copy.scroll_into_view_if_needed();cr=copy.bounding_box();sr=panel.locator('.local-ai-content').bounding_box();assert cr and sr and cr['y']>=sr['y']-1 and cr['y']+cr['height']<=sr['y']+sr['height']+1,(cr,sr)
        expect(page.get_by_label('Поддерживаемый запрос Qwen')).to_have_count(0)
        expect(page.locator('.local-ai-model-details')).not_to_have_attribute('open','')
        page.locator('.local-ai-model-details summary').click()
        expect(page.locator('.local-ai-model-details')).to_have_attribute('open','')
        assert qwen_exposed_controls(panel)['exposedCount']>metrics['exposedCount']
        page.locator('.local-ai-model-details summary').click()
        expect(page.locator('.local-ai-model-details')).not_to_have_attribute('open','')
        assert qwen_exposed_controls(panel)['exposedCount']==metrics['exposedCount']
        assert page.evaluate('window.__qwenCalls.length')==0
        page.get_by_role('button',name='Выбрать готовый официальный Q3').click()
        expect(page.get_by_text('Файл выбран',exact=True)).to_be_visible()
        expect(page.get_by_label('Точный запрос об ОЗУ')).to_be_visible()
        page.get_by_label('Точный запрос об ОЗУ').fill('Установи ОЗУ до 4096 МБ')
        page.get_by_role('button',name='Проверить точный запрос Qwen').click()
        page.wait_for_function("()=>window.__qwenCalls.join(',')==='pick,model'")
        screenshot(page,f'qwen-selected-{w}x{h}')
        page.get_by_text('Файл и проверка устройства',exact=True).click()
        page.get_by_role('button',name='Отключить модель (файл остаётся)').click()
        expect(page.get_by_label('Поддерживаемый запрос Qwen')).to_have_count(0)
        assert page.evaluate("window.__qwenCalls.join(',')")== 'pick,model,clear';assert page.evaluate('window.__qwenMetrics.facts')==1
    record('qwen',viewport=f'{w}x{h}',variant=variant,controls=metrics,before=old,synthetic_native_calls=True);return metrics
def mobile(page,w,h,variant,old=None):
    page.goto(origin+f'/?surface=mobile&variant={variant}')
    page.get_by_role('button',name='Оформление',exact=False).click()
    expect(page.get_by_role('radiogroup',name='Тема приложения')).to_be_visible()
    layout=page.locator('.settings-appearance');count=rendered_controls(layout)
    assert page.locator('.settings-hub').evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    screenshot(page,f'mobile-{variant}-{w}x{h}')
    if variant=='candidate':
        assert old is not None and count<old,(count,old)
        expect(page.locator('.settings-disclosure')).to_have_count(2)
        assert page.locator('.settings-disclosure[open]').count()==0
        page.locator('.settings-disclosure summary').filter(has_text='Значок и заставка').click()
        expect(page.get_by_role('radiogroup',name='Значок приложения')).to_be_visible()
        page.locator('.settings-disclosure summary').filter(has_text='Фон чата и эффекты').click()
        expect(page.get_by_label('Фон чата')).to_be_visible()
        page.get_by_label('Фон чата').select_option('grid')
        expect(page.get_by_label('Фон чата')).to_have_value('grid')
        page.get_by_role('button',name='Назад к настройкам').click()
        expect(page.get_by_role('button',name='Оформление',exact=False)).to_be_focused()
        assert page.locator('[data-settings-page="admin"]').count()==0
    record('mobile',viewport=f'{w}x{h}',variant=variant,controls=count,before=old,synthetic_native_calls=True);return count
def web(page,w,h,variant,old=None):
    page.goto(origin+f'/?surface=web&variant={variant}')
    page.wait_for_function("()=>document.querySelector('[data-qa-bootstrap-error]')||document.querySelector('.tc-settings[role=dialog]')");err=page.locator('[data-qa-bootstrap-error]');assert err.count()==0,err.all_text_contents()
    panel=page.get_by_role('dialog',name='Настройки');expect(panel).to_be_visible();settle(page);box_fit(panel,w,h)
    content=page.locator('.tc-scroll');count=rendered_controls(content)
    assert content.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    screenshot(page,f'web-{variant}-{w}x{h}')
    if variant=='candidate':
        assert old is not None and count<old,(count,old)
        assert page.locator('.tc-settings-disclosure').count()==3
        assert page.locator('.tc-settings-disclosure[open]').count()==0
        page.get_by_role('button',name='Пузыри',exact=True).click()
        page.get_by_text('Движение и эффекты',exact=True).click()
        expect(page.get_by_role('switch',name='Быстрые пузыри')).to_be_visible()
        page.get_by_role('switch',name='Быстрые пузыри').click()
        expect(page.get_by_role('switch',name='Быстрые пузыри')).to_be_checked()
        page.get_by_role('button',name='Сетка',exact=True).click()
        expect(page.get_by_role('button',name='Сетка',exact=True)).to_have_class('tc-wall on')
        page.get_by_text('Тематические стили',exact=True).click()
        expect(page.get_by_role('button',name='Стекло',exact=False)).to_be_visible()
        page.get_by_text('Текст и сообщения',exact=True).click()
        expect(page.get_by_role('button',name='Крупный',exact=True)).to_be_visible()
        assert page.locator('.tc-settings-owner-heading').count()==0
        screenshot(page,f'web-expanded-{w}x{h}')
    record('web',viewport=f'{w}x{h}',variant=variant,controls=count,before=old,actual_extracted_presentation=True,synthetic_external_boundaries=True);return count
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True);assert browser.version=='151.0.7922.34'
    for w,h in [(1016,548),(1240,760),(760,640)]:
      old=None
      for variant in ['baseline','candidate']:
        ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,locale='ru-RU',color_scheme='dark',reduced_motion='no-preference',service_workers='block');ctx.route('**/*',route);page=ctx.new_page();case=f'desktop-{variant}-{w}x{h}';observe(page,case)
        try:
          if variant=='baseline':old=baseline(page,w,h)
          else:assert old is not None;candidate(page,w,h,old)
        except Exception as e:
          item=dict(case=f'{variant}-{w}x{h}',error=str(e),traceback=traceback.format_exc());failures.append(item);print(json.dumps(item,ensure_ascii=False),flush=True);failure_screenshot(page,f'{variant}-{w}x{h}-failure')
        finally:close_case(ctx,case)
    for surface,cases in [(qwen,[(1016,548),(760,640)]),(mobile,[(390,844),(320,640)]),(web,[(1016,548),(390,844)])]:
      for w,h in cases:
        old=None
        for variant in ['baseline','candidate']:
          ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,locale='ru-RU',color_scheme='dark',reduced_motion='no-preference',service_workers='block');ctx.route('**/*',route);page=ctx.new_page();case=f'{surface.__name__}-{variant}-{w}x{h}';observe(page,case)
          try:
            if variant=='baseline':old=surface(page,w,h,variant)
            else:surface(page,w,h,variant,old)
          except Exception as e:
            item=dict(case=f'{surface.__name__}-{variant}-{w}x{h}',error=str(e),traceback=traceback.format_exc());failures.append(item);print(json.dumps(item,ensure_ascii=False),flush=True);failure_screenshot(page,f'{surface.__name__}-{variant}-{w}x{h}-failure')
          finally:close_case(ctx,case)
    browser.close()
 assert not failures,failures
 assert not errors,errors
 assert not blocked,blocked
 record('network-boundary',external_requests=0,page_errors=0,synthetic_only=True)
finally:
 server.shutdown();server.server_close();thread.join(timeout=3)
 (OUT/'settings-results.json').write_text(json.dumps(dict(results=results,failures=failures,page_errors=errors,console_events=console_events,screenshot_failures=screenshot_failures,blocked=blocked),ensure_ascii=False,indent=2)+'\n')
