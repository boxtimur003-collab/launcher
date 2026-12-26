import json,os,subprocess,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect,Error
base='http://127.0.0.1:4197/'
diag=base+'owner-self-diagnostic/'
root=Path(__file__).resolve().parent
assert not any(k.startswith('FIREBASE_') for k in os.environ)
server=subprocess.Popen(['node',str(root/'server.cjs')],stdout=subprocess.PIPE,text=True)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def state(mode):
    with opener.open(urllib.request.Request(base+'control?mode='+mode,method='POST'),timeout=3) as r:assert r.read()==b'ok'
def count():
    with opener.open(base+'count',timeout=3) as r:return json.load(r)['requests']
try:
    assert server.stdout.readline().strip()=='READY'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        assert browser.version=='151.0.7922.34'
        context=browser.new_context(service_workers='allow')
        page=context.new_page()
        page.goto(base+'ordinary')
        page.evaluate("async () => {await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;}")
        page.wait_for_function('() => !!navigator.serviceWorker.controller')
        # Actual old SW stores no-store GETs; ordinary and prefix sibling must survive update.
        assert page.evaluate("""async () => {for(const p of ['/ordinary','/owner-self-diagnostic/','/owner-self-diagnostic/permit.json','/owner-self-diagnostic/synthetic.js','/owner-self-diagnostic-sibling']){const r=await fetch(p);if(!r.ok)return false;}return true;}""")
        assert page.evaluate("""async () => {const c=await caches.open('timor-web-v67');return !!await c.match('/owner-self-diagnostic/')&&!!await c.match('/owner-self-diagnostic/permit.json')&&!!await c.match('/owner-self-diagnostic/synthetic.js')&&!!await c.match('/ordinary')&&!!await c.match('/owner-self-diagnostic-sibling');}""")
        state('failure')
        assert page.evaluate("""async () => (await (await fetch('/owner-self-diagnostic/')).text()).includes('Temporary synthetic placeholder')""")
        state('disabled')
        page.goto(diag)
        def click_denied():
            page.bring_to_front() # ordinary test tab selection, not simulated focus override
            assert page.evaluate('() => document.hasFocus() && !document.hidden')
            page.locator('output').evaluate("(o) => o.dataset.result='idle'")
            page.get_by_role('button',name='Check fixture permit').click()
            expect(page.locator('output')).to_have_attribute('data-result','denied',timeout=5000)
            expect(page.locator('output')).to_have_attribute('data-fake-auth-calls','0')
        n=count();click_denied();assert count()==n,'old worker must deny before permit GET'
        def snapshot():
            return page.evaluate("""async () => {const c=await caches.open('timor-web-v67');const paths=['/owner-self-diagnostic/','/owner-self-diagnostic/permit.json','/owner-self-diagnostic/synthetic.js','/ordinary','/owner-self-diagnostic-sibling'];const presence={};for(const p of paths)presence[p]=!!await c.match(p);return {state:navigator.serviceWorker.controller?.state,keys:(await c.keys()).map(x=>new URL(x.url).pathname),presence};}""")
        expected={'/owner-self-diagnostic/':False,'/owner-self-diagnostic/permit.json':False,'/owner-self-diagnostic/synthetic.js':False,'/ordinary':True,'/owner-self-diagnostic-sibling':True}
        before=snapshot()
        print('SW_BEFORE_UPDATE '+json.dumps(before),flush=True)
        assert before['presence']=={p:True for p in expected}
        state('new')
        page.evaluate("""async () => {const r=await navigator.serviceWorker.getRegistration();window.oldController=navigator.serviceWorker.controller;await r.update();}""")
        page.wait_for_function('() => navigator.serviceWorker.controller && navigator.serviceWorker.controller!==window.oldController')
        immediate=snapshot()
        print('SW_ON_CONTROLLERCHANGE '+json.dumps(immediate),flush=True)
        # Controller identity alone is not activation readiness. Test the actual
        # protocol ACK at earliest observation; it must not acknowledge before
        # the exact stale subtree is purged, even while activation is pending.
        ack=page.evaluate("""async () => {const c=navigator.serviceWorker.controller;return await new Promise(resolve=>{const ch=new MessageChannel();const timer=setTimeout(()=>{ch.port1.close();resolve(null)},2000);ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data)};c.postMessage({protocol:'timor-owner-self-diag-v2'},[ch.port2]);})}""")
        after_ack=snapshot()
        print('SW_AFTER_EARLY_ACK '+json.dumps({'ack':ack,**after_ack}),flush=True)
        if ack is not None:
            assert after_ack['state']=='activated'
            assert ack=={'protocol':'timor-owner-self-diag-v2'} and after_ack['presence']==expected,'worker acknowledged before strict purge or lost ordinary cache'
        page.wait_for_function("() => navigator.serviceWorker.controller?.state === 'activated'",timeout=5000)
        settled=snapshot()
        print('SW_AFTER_ACTIVATION '+json.dumps(settled),flush=True)
        assert settled['presence']==expected,'activated worker must purge all temporary entries and retain ordinary/sibling'
        # Explicit incompatible old protocol must not be positively acknowledged.
        old_ack=page.evaluate("""async () => await new Promise(resolve=>{const ch=new MessageChannel();const timer=setTimeout(()=>{ch.port1.close();resolve(null)},500);ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data)};navigator.serviceWorker.controller.postMessage({protocol:'timor-owner-self-diag-v1'},[ch.port2]);})""")
        assert old_ack is None
        # Simulate a stale write after activation; the actual current worker
        # must re-purge before acknowledging the fixture permit.
        page.evaluate("async () => {const c=await caches.open('timor-web-v67');await c.put('/owner-self-diagnostic/permit.json',new Response('stale late marker'));}")

        n=count();click_denied();assert count()==n+1,'new ack must reach exact disabled marker'
        assert snapshot()['presence']==expected,'re-ACK must purge late stale marker'
        state('missing');n=count();click_denied();assert count()==n+1
        page.evaluate("() => window.setFixtureMode('expired')")
        n=count();click_denied();assert count()==n,'expired fixture deadline must deny before GET'
        page.evaluate("() => window.setFixtureMode('fresh')")
        # No stale content/permit while offline; actual existing tab remains rendered but denies.
        context.set_offline(True)
        click_denied()
        assert page.evaluate("""async () => {try{await fetch('/owner-self-diagnostic/');return false;}catch{return (await (await fetch('/ordinary')).text()).includes('Ordinary original');}}""")
        context.set_offline(False)
        state('removed');n=count();click_denied();assert count()==n+1
        assert page.evaluate("""async () => {const r=await fetch('/owner-self-diagnostic/');return r.status===404&&(await r.text())==='withdrawn';}""")
        assert page.evaluate("""async () => {const c=await caches.open('timor-web-v67');return !await c.match('/owner-self-diagnostic/')&&!await c.match('/owner-self-diagnostic/permit.json')&&!!await c.match('/ordinary')&&!!await c.match('/owner-self-diagnostic-sibling');}""")
        browser.close()
        print(json.dumps({'status':'PASS','actualChromium':True,'exactOldNetworkFailureCachedNoStore':True,'oldNoAckNoMarkerFetch':True,'actualWorkerUpdateExactPurge':True,'disabledMissingExpiredOfflineAndRemovedDeniedBeforeFakeAuth':True,'ordinaryAndPrefixSiblingPreserved':True,'withdrawnRoute404':True,'fakeAuthCalls':0,'productionGateFalse':True}))
finally:
    server.terminate()
    try:server.wait(timeout=4)
    except subprocess.TimeoutExpired:server.kill();server.wait()
