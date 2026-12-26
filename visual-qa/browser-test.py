from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from urllib.parse import urlparse
import hashlib,json
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parent.parent;DIST=ROOT/'visual-qa/dist';OUT=ROOT/'qa-results';OUT.mkdir(exist_ok=True)
assert all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h for p,h in json.loads((ROOT/'visual-qa/source-receipt.json').read_text()).items())
# Actual Android entry is retained for source receipt only; it is not bundled or
# claimed as a tested native app. The phone fixture tests unsupported host UI.
assert 'LocalAssistantDock' not in (ROOT/'src/mobile/App.tsx').read_text() and 'LocalAssistantDock' not in (ROOT/'src/mobile/main.tsx').read_text()
class SilentHandler(SimpleHTTPRequestHandler):
 def log_message(self,*_args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SilentHandler,directory=str(DIST)));port=server.server_address[1];origin=f'http://127.0.0.1:{port}';Thread(target=server.serve_forever,daemon=True).start()
blocked=[];errors=[];results=[]
URL='https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q3_k_m.gguf'
DIGEST='590d2479d401db206fe12a4562294d2de6211e06338a6e34fbad64b32f1469d0'
def route_guard(route):
 u=urlparse(route.request.url)
 if u.scheme=='http' and u.hostname=='127.0.0.1' and u.port==port:route.continue_()
 else:blocked.append(u.hostname);route.abort()
def make_context(browser,width,height):
 ctx=browser.new_context(viewport={'width':width,'height':height},locale='ru-RU',service_workers='block',color_scheme='dark');ctx.route('**/*',route_guard);return ctx
def calls(page):return page.evaluate('window.__qa.calls')
def run(browser,width,height):
 ctx=make_context(browser,width,height);page=ctx.new_page();page.on('pageerror',lambda e: errors.append(str(e)));page.goto(origin+'/?host=windows');page.get_by_role('button',name='Открыть локального помощника').click();panel=page.get_by_role('dialog',name='Локальный помощник');expect(panel).to_be_visible()
 manual=panel.locator('[aria-label="Ручной выбор Qwen"]');expect(manual).to_have_count(1);choose=manual.get_by_role('button',name='Выбрать готовый официальный Q3');copy=manual.get_by_role('button',name='Копировать официальную ссылку (не скачивает)')
 expect(choose).to_have_count(1);expect(choose).to_be_disabled();expect(manual.get_by_text('На этом устройстве ручной запуск Qwen сейчас недоступен.',exact=False)).to_be_visible();expect(panel.get_by_role('button',name='Выбрать',exact=True)).to_have_count(0);assert calls(page)==[]
 box=panel.bounding_box();assert box and box['x']>=0 and box['x']+box['width']<=width+1 and box['y']>=0 and box['y']+box['height']<=height+1
 assert panel.evaluate('(e)=>e.scrollWidth<=e.clientWidth+2');manual.scroll_into_view_if_needed();manual.screenshot(path=str(OUT/f'{width}-unsupported-q3.png'))
 copy.click();expect(panel.get_by_text('Официальная ссылка скопирована.',exact=False)).to_be_visible();assert page.evaluate('window.__qa.copied')==[URL] and calls(page)==[]
 page.evaluate('window.__qa.setClipboardOk(false)');copy.click();expect(panel.get_by_text('Не удалось скопировать ссылку.',exact=False)).to_be_visible();assert page.evaluate('window.__qa.copied')==[URL] and calls(page)==[]
 page.evaluate('window.__qa.setClipboardOk(true)');panel.get_by_text('Справка по темам (без модели)',exact=True).click();panel.get_by_role('combobox',name='Тема справки').select_option('calls');panel.get_by_role('button',name='Проверить соединение TURN').click();expect(panel.get_by_text('Локальная справка · без модели')).to_be_visible();assert calls(page)==[]
 panel.get_by_role('combobox',name='Тема справки').select_option('model');panel.get_by_role('button',name='Выбрать модель Q3',exact=True).click();expect(panel.get_by_text('Локальная справка · без модели')).to_be_visible();assert calls(page)==[];panel.get_by_text('Справка по темам (без модели)',exact=True).click()
 page.evaluate('window.__qa.setRuntimeReady(true)');expect(choose).to_be_enabled();choose.scroll_into_view_if_needed();manual.screenshot(path=str(OUT/f'{width}-ready-q3.png'));choose.click();expect(manual.get_by_text('SHA-256 проверена',exact=False)).to_be_visible();assert calls(page)==[['pick',DIGEST]]
 field=panel.get_by_placeholder('Установи ОЗУ до 4096 МБ');field.fill('Установи ОЗУ до 4096 МБ');expect(panel.get_by_role('button',name='Проверить точный запрос Qwen')).to_be_enabled();assert calls(page)==[['pick',DIGEST]];expect(panel.get_by_text('Помощник не меняет настройки ОЗУ',exact=False)).to_be_visible()
 # Explicit click reaches only mocked narrow proposal port, not a model.
 panel.get_by_role('button',name='Проверить точный запрос Qwen').click();expect(panel.get_by_text('Предлагаемое изменение',exact=True)).to_be_visible();expect(panel.get_by_role('button',name='Применить',exact=True)).to_be_disabled();assert calls(page)==[['pick',DIGEST],['proposal-stub','fixture-instance','Установи ОЗУ до 4096 МБ',True]]
 offer=panel.locator('.local-ai-offer');offer.scroll_into_view_if_needed();offer.screenshot(path=str(OUT/f'{width}-readonly-offer.png'));page.evaluate('window.__qa.setSettling(true)');expect(panel.get_by_role('button',name='Проверить точный запрос Qwen')).to_be_disabled();expect(manual.get_by_role('button',name='Отключить модель (файл остаётся)')).to_be_disabled();expect(panel.get_by_text('Ожидаем завершения остановки',exact=False)).to_be_visible()
 page.evaluate('window.__qa.setSyntheticSignedIn(false)');expect(page.locator('.local-ai-dock')).to_have_count(0);assert calls(page)==[['pick',DIGEST],['proposal-stub','fixture-instance','Установи ОЗУ до 4096 МБ',True]];ctx.close();results.append({'viewport':[width,height],'host':'synthetic Windows x64','single_Q3':True,'exact_copied_url':True,'readonly_proposal_mock_only':True,'auto_inference':False,'download':False,'apply':False,'logout_hides':True})
def phone(browser):
 ctx=make_context(browser,390,760);page=ctx.new_page();page.on('pageerror',lambda e: errors.append(str(e)));page.goto(origin+'/?host=android');expect(page.get_by_text('Проверка локального помощника')).to_be_visible();expect(page.locator('.local-ai-dock')).to_have_count(0);assert calls(page)==[];page.screenshot(path=str(OUT/'390-unsupported-host.png'));ctx.close();results.append({'viewport':[390,760],'host':'synthetic unsupported Android boundary (actual desktop App mount gate, not native Android layout)','assistant_visible':False,'native_android_entry_receipt_no_dock':True})
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,args=['--disable-background-networking']);run(browser,1240,760);run(browser,980,640);phone(browser);browser.close()
 assert not blocked and not errors,(blocked,errors)
finally:
 server.shutdown();(OUT/'q3-dock-results.json').write_text(json.dumps({'scenarios':results,'external_requests_blocked':blocked,'page_errors':errors},indent=2))
print('Q3_DOCK_VISUAL_QA_PASS',json.dumps(results))
