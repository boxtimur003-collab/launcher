"""Two independent official Chromium launches, actual product React buttons,
actual WebCrypto clients, loopback-only broker on synthetic identities."""
from pathlib import Path
from contextlib import contextmanager
import json
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parent
screens=ROOT/'proof-screenshots'
screens.mkdir(exist_ok=True)
results=[]
def proof(origin):
    with urllib.request.urlopen(origin+'/fixture-proof',timeout=2) as r:
        return json.load(r)
def until(label,fn,timeout=8):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if fn():
            return
        time.sleep(.06)
    raise AssertionError(label)
@contextmanager
def pair(pw,mode):
    server=subprocess.Popen(['node',str(ROOT/'fixture-server.cjs'),mode],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    bs=[]
    try:
        boot=json.loads(server.stdout.readline())
        origin='http://127.0.0.1:'+str(boot['port'])
        # Separate browser launches, not shared browser profiles or tabs.
        bs=[pw.chromium.launch(headless=True),pw.chromium.launch(headless=True)]
        assert all(b.version=='151.0.7922.34' for b in bs)
        pages=[]; blocked=[]; errors=[]
        for browser,role in zip(bs,['owner','host']):
            context=browser.new_context(viewport={'width':1000,'height':760},device_scale_factor=1,locale='ru-RU',service_workers='block')
            def route(r):
                if r.request.url.startswith(origin+'/'):
                    r.continue_()
                else:
                    blocked.append(r.request.url.split(':')[0]);r.abort()
            context.route('**/*',route)
            page=context.new_page()
            page.on('pageerror',lambda error: errors.append(str(error)))
            page.goto(origin+'/'+role,wait_until='domcontentloaded')
            page.wait_for_function('() => !!window.fixtureView && window.fixtureView().verified')
            assert page.evaluate('() => document.hasFocus() && !document.hidden'), 'ACTUAL_BROWSER_FOCUS_UNAVAILABLE'
            pages.append(page)
        until('owner availability',lambda:proof(origin)['counts'].get('owner:current',0)>0)
        yield origin,pages[0],pages[1]
        assert blocked==[],blocked
        assert errors==[],errors
        assert proof(origin)['independentKeys']==2
    finally:
        for browser in bs:
            browser.close()
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill();server.wait()
def request(owner,host):
    assert owner.get_by_role('button',name='Попросить помощи').count()==0
    host.get_by_role('button',name='Попросить помощи').click()
    expect(owner.get_by_role('button',name='Принять запрос')).to_be_visible(timeout=7000)
    expect(owner.get_by_role('button',name='Отказаться от помощи')).to_be_visible()
    assert owner.get_by_role('button',name='Подсветить').count()==0
    assert host.get_by_role('button',name='Разрешить общую схему подсказок').count()==0
def grant(origin,owner,host):
    request(owner,host)
    owner.get_by_role('button',name='Принять запрос').click()
    consent=host.get_by_role('button',name='Разрешить общую схему подсказок')
    expect(consent).to_be_visible(timeout=7000)
    assert owner.get_by_role('button',name='Подсветить').count()==0
    # Deliberately untrusted DOM click is a NEGATIVE test, not authority.
    consent.evaluate('(button) => button.click()')
    time.sleep(.2)
    assert proof(origin)['counts'].get('host:consent',0)==0
    assert host.evaluate('() => window.fixtureView().phase')=='helper-accepted'
    consent.click()
    expect(host.get_by_role('button',name='Пауза')).to_be_visible(timeout=7000)
    expect(owner.get_by_label('Java',exact=True).get_by_role('button',name='Подсветить')).to_be_visible(timeout=7000)
    assert host.evaluate('() => window.fixtureView().local')=='active'
    assert proof(origin)['counts'].get('host:consent')==1
def marker(page,tile,text):
    expect(page.get_by_label(tile,exact=True).get_by_text(text,exact=True)).to_be_visible(timeout=7000)
def ended(origin,owner,host):
    expect(host.get_by_label('Совместные подсказки',exact=True)).to_have_count(0,timeout=7000)
    expect(owner.get_by_label('Совместные подсказки',exact=True)).to_have_count(0,timeout=7000)
    until('broker terminal stop',lambda:proof(origin)['sessions'] and proof(origin)['sessions'][0]['phase']=='ended')
with sync_playwright() as pw:
    with pair(pw,'normal') as (origin,owner,host):
        grant(origin,owner,host)
        owner.get_by_label('Java',exact=True).get_by_role('button',name='Подсветить').click()
        marker(host,'Java','Подсвечено');marker(owner,'Java','Подсвечено')
        # Screenshot only of synthetic browser QA, not product screen capture.
        host.screenshot(path=str(screens/'host-guidance.png'))
        owner.screenshot(path=str(screens/'owner-guidance.png'))
        host.get_by_role('button',name='Локальное действие').click()
        expect(host.get_by_label('Локальные действия')).to_have_text('1')
        expect(host.get_by_role('button',name='Продолжить подсказки')).to_be_visible(timeout=5000)
        expect(owner.get_by_role('button',name='Подсветить')).to_have_count(0,timeout=7000)
        assert host.evaluate('() => window.fixtureView().local')=='paused'
        assert host.evaluate('() => window.fixtureView().surface.marker') is None
        host.get_by_role('button',name='Продолжить подсказки').click()
        expect(owner.get_by_label('Подключение',exact=True).get_by_role('button',name='Отметить')).to_be_visible(timeout=7000)
        owner.get_by_label('Подключение',exact=True).get_by_role('button',name='Отметить').click()
        marker(host,'Подключение','Отмечено')
        # A real user-like key gesture inside test browser, not OS/system input.
        host.keyboard.press('Shift+Escape')
        ended(origin,owner,host)
        results.append({'scenario':'own real request/accept + untrusted-consent denied + actual click + signed highlight/choose + actual local action pauses + explicit resume + Shift+Esc STOP','broker':proof(origin)})
    with pair(pw,'reject') as (origin,owner,host):
        request(owner,host)
        owner.get_by_role('button',name='Отказаться от помощи').click()
        ended(origin,owner,host)
        assert proof(origin)['counts'].get('host:consent',0)==0
        results.append({'scenario':'actual rejection before local consent','broker':proof(origin)})
    with pair(pw,'hold') as (origin,owner,host):
        grant(origin,owner,host)
        owner.get_by_label('Minecraft',exact=True).get_by_role('button',name='Подсветить').click()
        until('signed broker response held',lambda:proof(origin)['held'])
        host.get_by_role('button',name='Закрыть помощь').click()
        expect(host.get_by_label('Совместные подсказки',exact=True)).to_have_count(0,timeout=2000)
        assert host.evaluate('() => window.fixtureView().surface.marker') is None
        with urllib.request.urlopen(urllib.request.Request(origin+'/fixture-release',data=b'',method='POST'),timeout=2) as response:
            assert json.load(response)['ok']
        ended(origin,owner,host)
        time.sleep(.3)
        assert host.evaluate('() => window.fixtureView().phase') is None
        assert host.evaluate('() => window.fixtureView().surface.marker') is None
        results.append({'scenario':'actual local close during held broker response; no revival','broker':proof(origin)})
print(json.dumps({'status':'PASS','twoIndependentBrowserLaunchesEachScenario':True,'actualProductUI':True,'fixtureAuthOnly':True,'results':results},ensure_ascii=False,indent=2))
