from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from urllib.parse import urlparse
import hashlib,json
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parent.parent
DIST=ROOT/'visual-qa/dist'; OUT=ROOT/'qa-results'; OUT.mkdir(exist_ok=True)
assert all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h for p,h in json.loads((ROOT/'visual-qa/source-receipt.json').read_text()).items())
class SilentHandler(SimpleHTTPRequestHandler):
 def log_message(self,*_args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SilentHandler,directory=str(DIST)));port=server.server_address[1];origin=f'http://127.0.0.1:{port}';Thread(target=server.serve_forever,daemon=True).start()
blocked=[];errors=[];results=[]
def route_guard(route):
 u=urlparse(route.request.url)
 if u.scheme=='http' and u.hostname=='127.0.0.1' and u.port==port:route.continue_()
 else:blocked.append(u.hostname);route.abort()
def check(page,names):
 expect(page.locator('.map-catalog-copy strong')).to_have_text(names)
def run(browser,width,height):
 ctx=browser.new_context(viewport={'width':width,'height':height},locale='ru-RU',service_workers='block');ctx.route('**/*',route_guard)
 page=ctx.new_page();page.on('pageerror',lambda e: errors.append(str(e)));page.goto(origin)
 page.get_by_role('tab',name='Карты и миры').click();expect(page.locator('.map-catalog-item')).to_have_count(9)
 expect(page.get_by_role('button',name='Импортировать мир (.zip)')).to_be_visible()
 # Curated cards retain author-only status, before synthetic metadata search.
 assert page.locator('.map-catalog-status[data-map-status="full-pack"]').count()==9
 page.get_by_role('textbox',name='Поиск карт').fill('qa');page.get_by_role('button',name='Найти на Modrinth').click()
 check(page,['Z 10','A','Z 2','B']);sort=page.get_by_role('combobox',name='Сортировка карт')
 sort.select_option('title');check(page,['A','B','Z 2','Z 10'])
 sort.select_option('size-asc');check(page,['A','Z 2','B','Z 10'])
 sort.select_option('size-desc');check(page,['Z 10','Z 2','B','A'])
 sort.select_option('compatible');check(page,['Z 10','Z 2','A','B']);
 page.screenshot(path=str(OUT/f'{width}-sort.png'),full_page=False)
 toggle=page.get_by_role('switch',name='Только эта версия и загрузчик');toggle.check();check(page,['Z 10','Z 2'])
 page.get_by_role('button',name='Подробнее: Z 10 · QA000011').click();dialog=page.get_by_role('dialog');expect(dialog).to_be_visible();expect(dialog.get_by_text('QA Fabric',exact=True)).to_be_visible();expect(dialog.get_by_role('button',name='Скачать и проверить')).to_be_enabled();page.keyboard.press('Escape')
 page.get_by_role('button',name='Подробнее: Z 2 · QA000013').click();expect(dialog.get_by_role('button',name='Открыть выпуск автора')).to_be_visible();expect(dialog.get_by_role('button',name='Скачать и проверить')).to_have_count(0);page.keyboard.press('Escape')
 target=page.get_by_role('combobox',name='Инстанс для установки');target.select_option('forge1201');expect(page.locator('.map-catalog-item')).to_have_count(9);expect(sort).to_have_value('listed');expect(toggle).not_to_be_checked()
 page.get_by_role('textbox',name='Поиск карт').fill('qa');page.get_by_role('button',name='Найти на Modrinth').click();check(page,['Z 10','A','Z 2','B']);toggle.check();check(page,['B'])
 toggle.uncheck();page.get_by_role('button',name='Подробнее: Z 10 · QA000011').click();expect(dialog.get_by_role('button',name='Скачать и проверить')).to_be_disabled();page.keyboard.press('Escape')
 target.select_option('neo1211');page.get_by_role('textbox',name='Поиск карт').fill('qa');page.get_by_role('button',name='Найти на Modrinth').click();check(page,['Z 10','A','Z 2','B']);toggle.check();check(page,['A'])
 assert page.evaluate('window.__qaCalls')==[['fabric1201','qa'],['forge1201','qa'],['neo1211','qa']]
 # Control must be visible and contained at both sizes; app uses scrollable panel.
 box=sort.bounding_box();assert box and box['x']>=0 and box['x']+box['width']<=width+1 and box['height']>=44
 page.screenshot(path=str(OUT/f'{width}-filter.png'),full_page=False);ctx.close();results.append({'viewport':[width,height],'sort_modes':5,'curated_count':9,'targets':3,'preview_guards':3,'install_calls':0})
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,args=['--disable-background-networking']);run(browser,1240,760);run(browser,670,700);browser.close()
 assert not blocked and not errors,(blocked,errors)
finally:
 server.shutdown();(OUT/'map-sort-results.json').write_text(json.dumps({'scenarios':results,'external_requests_blocked':blocked,'page_errors':errors},indent=2))
print('MAP_SORT_UI_QA_PASS',json.dumps(results))
