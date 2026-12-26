import json,os,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect,Error
assert os.environ.get('FIREBASE_AUTH_EMULATOR_HOST')=='127.0.0.1:9197'
assert not os.environ.get('FIRESTORE_EMULATOR_HOST') and not os.environ.get('FIREBASE_DATABASE_EMULATOR_HOST')
root=Path(__file__).resolve().parent
server=subprocess.Popen(['node',str(root/'fixture-server.cjs')],stdout=subprocess.PIPE,text=True)
try:
 assert server.stdout.readline().strip()=='READY'
 valid=['http://127.0.0.1:4197/','http://127.0.0.1:4198/','http://127.0.0.1:9197/']
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True);assert browser.version=='151.0.7922.34'
  blocked=[]
  def context():
   c=browser.new_context(service_workers='block')
   def route(r):
    if any(r.request.url.startswith(x) for x in valid):r.continue_()
    else:blocked.append(r.request.url.split(':')[0]);r.abort()
   c.route('**/*',route);return c
  def phase(page,p):expect(page.locator('#state')).to_have_attribute('data-phase',p,timeout=10000)
  c=context();login=c.new_page();login.goto(valid[0]+'login/');phase(login,'signed-out')
  help_tab=c.new_page();help_tab.goto(valid[0]+'help/');phase(help_tab,'signed-out')
  assert help_tab.locator('body').get_attribute('data-production-eligible')=='false'
  login.get_by_role('button',name='Synthetic Google sign-in').click();phase(login,'signed-in')
  expect(login.locator('#state')).to_have_attribute('data-provider','google.com')
  uid=login.locator('#state').get_attribute('data-uid');assert uid
  phase(help_tab,'signed-in');assert help_tab.locator('#state').get_attribute('data-uid')==uid
  expect(help_tab.locator('#state')).to_have_attribute('data-provider','google.com')
  help_tab.reload();phase(help_tab,'signed-in');assert help_tab.locator('#state').get_attribute('data-uid')==uid
  assert help_tab.get_by_role('button',name='Synthetic Google sign-in').count()==0
  fresh=context();fresh_page=fresh.new_page();fresh_page.goto(valid[0]+'help/');phase(fresh_page,'signed-out')
  alternate=c.new_page();alternate.goto(valid[1]+'help/');phase(alternate,'signed-out')
  login.get_by_role('button',name='Synthetic sign out').click();phase(login,'signed-out');phase(help_tab,'signed-out')
  login.get_by_role('button',name='Synthetic other Google account').click();phase(login,'signed-in');phase(help_tab,'signed-in')
  other=help_tab.locator('#state').get_attribute('data-uid');assert other and other!=uid
  assert blocked==[],blocked
  c.close();fresh.close()
  # Real browser Service Worker proof, fresh context, no auth/session reuse.
  sw=browser.new_context(service_workers='allow');page=sw.new_page();page.goto(valid[0]+'ordinary')
  page.evaluate("""async () => { const c=await caches.open('timor-web-v64'); await c.put('/help/',new Response('stale help'));await c.put('/ordinary',new Response('<p>ordinary cached</p>',{headers:{'Content-Type':'text/html'}}));await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready; }""")
  page.wait_for_function('() => !!navigator.serviceWorker.controller')
  assert page.evaluate("async () => !(await (await caches.open('timor-web-v64')).match('/help/'))")
  assert page.evaluate("async () => !!(await (await caches.open('timor-web-v64')).match('/ordinary'))")
  page.goto(valid[0]+'help/');phase(page,'signed-out')
  assert page.evaluate("async () => !(await (await caches.open('timor-web-v64')).match('/help/'))")
  assert page.evaluate("async () => !(await (await caches.open('timor-web-v64')).match('/help/fixture.js'))")
  page.goto(valid[0]+'ordinary');sw.set_offline(True)
  page.goto(valid[0]+'ordinary');expect(page.get_by_text('ordinary network page')).to_be_visible()
  failed=False
  try:page.goto(valid[0]+'help/',timeout=5000)
  except Error:failed=True
  assert failed,'help must not use stale offline cached response'
  browser.close()
  print(json.dumps({'status':'PASS','actualChromium':True,'actualAuthEmulatorGoogleProviderSynthetic':True,'sameOriginTabsAndReload':True,'separateContextAndPortDenied':True,'crossTabLogoutAndReplacement':True,'actualServiceWorkerHelpNoCacheOfflineDeniedOrdinaryPreserved':True,'productionRouteDisabled':True},indent=2))
finally:
 server.terminate()
 try:server.wait(timeout=4)
 except subprocess.TimeoutExpired:server.kill();server.wait()
