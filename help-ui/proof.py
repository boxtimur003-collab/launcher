"""Actual product React panel and GuidanceClient; two isolated synthetic browser processes.
No remote access, arbitrary input forwarding, real accounts, external page requests or deployment."""
from pathlib import Path
import json,re,subprocess,urllib.request
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).parent
SERVER=subprocess.Popen(['node',str(ROOT/'server.cjs')],cwd=ROOT,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
try:
    line=SERVER.stdout.readline().strip()
    assert re.fullmatch(r'FIXTURE_PORT=[0-9]+',line),line
    ORIGIN='http://127.0.0.1:'+line.split('=')[1]
    def report():
        with urllib.request.urlopen(ORIGIN+'/report',timeout=3) as r:
            return json.load(r)
    results=[]
    def visible(obj): expect(obj).to_be_visible(timeout=12000)
    def gone(obj): expect(obj).not_to_be_visible(timeout=12000)
    with sync_playwright() as p:
        args=['--disable-background-networking','--disable-component-update','--no-first-run','--disable-default-apps','--disable-sync','--disable-features=OptimizationHints,MediaRouter']
        # Two actual, independent browser processes model separate local devices
        # rather than changing focus within a single browser.
        hbrowser=p.chromium.launch(headless=True,args=args)
        obrowser=p.chromium.launch(headless=True,args=args)
        contexts=[hbrowser.new_context(viewport={'width':1000,'height':800}),obrowser.new_context(viewport={'width':1000,'height':800})]
        blocked=[]
        def guard(route):
            if route.request.url in [ORIGIN+x for x in ['/host','/owner','/fixture.js','/fixture.css','/rpc','/fixture-revoke','/favicon.ico']]:
                route.continue_()
            else:
                blocked.append(route.request.url.split('?')[0]);route.abort()
        for ctx in contexts: ctx.route('**/*',guard)
        host,owner=[ctx.new_page() for ctx in contexts]
        host.goto(ORIGIN+'/host');owner.goto(ORIGIN+'/owner')
        for page in [host,owner]:
            visible(page.locator('#fixture-ready'))
            page.wait_for_function("() => document.hasFocus() && document.visibilityState==='visible'",timeout=5000)
        def request(): host.get_by_role('button',name='Попросить помощи').click()
        def hpanel(): return host.get_by_label('Помощь внутри Timor Launcher',exact=True)
        def opanel(): return owner.get_by_label('Помощь внутри Timor Launcher',exact=True)
        def scheme(page): return page.get_by_label('Общая схема',exact=True)
        def tile(page,name): return scheme(page).locator('div[aria-label]').filter(has=page.get_by_text(name,exact=True))
        def offered():
            visible(hpanel().get_by_text('Запрос отправлен владельцу. Доступ не разрешён.',exact=True))
            visible(opanel().get_by_text('Друг попросил помощи. Доступ не разрешён.',exact=True))
            gone(scheme(host));gone(scheme(owner))
        def activate():
            owner.get_by_role('button',name='Принять запрос').click()
            visible(host.get_by_role('button',name='Разрешить общую схему подсказок'))
            visible(hpanel().get_by_text('Владелец принял запрос. Разрешение на этом устройстве ещё не выдано.',exact=True))
            gone(scheme(host));gone(scheme(owner))
            host.get_by_role('button',name='Разрешить общую схему подсказок').click()
            visible(scheme(host));visible(scheme(owner))
            for page in (host,owner):
                visible(page.get_by_text('Активна только схема отдельного окна подсказок. Доступа к компьютеру нет.',exact=True))
                assert scheme(page).locator('div[aria-label]').count()==4
                for label in ('Лаунчер','Minecraft','Java','Подключение'):
                    visible(scheme(page).get_by_text(label,exact=True))
            assert host.get_by_role('button',name='Подсветить').count()==0
            assert host.get_by_role('button',name='Отметить').count()==0
        request();offered()
        owner.get_by_role('button',name='Отказаться от помощи').click()
        gone(hpanel());gone(opanel());visible(host.get_by_role('button',name='Попросить помощи'))
        results.append('Actual request then helper decline; both real panels close; no schema or access before consent')
        print(results[-1],flush=True)
        # Respect exact unchanged broker's accepted-request rate limit (30s).
        # Never bypass or accelerate the real clock, destroy/re-register devices, or mutate fixture rows.
        host.wait_for_timeout(31000)
        visible(host.get_by_text('QA · synthetic only · готов',exact=True))
        visible(owner.get_by_text('QA · synthetic only · готов',exact=True))
        request();offered();activate()
        results.append('Actual accept then separate local consent; exactly four labelled semantic tiles and no host remote controls')
        tile(owner,'Java').get_by_role('button',name='Подсветить').click()
        visible(tile(host,'Java').get_by_text('Подсвечено',exact=True))
        visible(tile(owner,'Java').get_by_text('Подсвечено',exact=True))
        results.append('Actual fixed Java marker visible on both separate React panels')
        # Trusted local STOP shortcut must close immediately; owner then observes terminal broker state.
        host.keyboard.press('Shift+Escape')
        gone(hpanel());gone(opanel());visible(host.get_by_role('button',name='Попросить помощи'))
        results.append('Trusted Shift+Escape local STOP and peer terminal closure')
        print(results[-1],flush=True)
        # Same real per-account 30-second request cooldown applies after explicit STOP.
        host.wait_for_timeout(31000)
        visible(host.get_by_text('QA · synthetic only · готов',exact=True))
        visible(owner.get_by_text('QA · synthetic only · готов',exact=True))
        request();offered();activate()
        tile(owner,'Подключение').get_by_role('button',name='Отметить').click()
        visible(tile(host,'Подключение').get_by_text('Отмечено',exact=True))
        owner.get_by_role('button',name='Отозвать тестовый аккаунт').click()
        gone(opanel());gone(hpanel());assert 'аккаунт закрыт' in owner.locator('#fixture-ready').inner_text()
        gone(scheme(owner));gone(scheme(host))
        results.append('Synthetic account revocation clears marked tile and both panels')
        stop=report()
        assert stop['revoked'] is True
        assert stop['counts']['request']==3 and stop['counts']['accept']==2 and stop['counts']['consent']==2
        assert stop['counts']['action']==2
        assert len(stop['sessions'])==3 and all(x['phase']=='ended' for x in stop['sessions']),stop
        assert sorted(x['actionCount'] for x in stop['sessions'])==[0,1,1]
        assert not blocked,blocked
        results.append('Real local broker: 3 terminal sessions, two exactly bounded actions, zero other page origins')
        print(json.dumps({'result':'PASS','checks':results,'report':stop},ensure_ascii=False))
        for ctx in contexts: ctx.close()
        hbrowser.close();obrowser.close()
finally:
    SERVER.terminate()
    try: SERVER.wait(timeout=5)
    except subprocess.TimeoutExpired: SERVER.kill();SERVER.wait()
