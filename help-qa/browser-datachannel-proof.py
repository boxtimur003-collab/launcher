"""Source-only CI runner. Requires installed official Playwright Chromium.
Runs two separate browser contexts on one runner, no STUN/TURN or external HTTP.
The broker receipt and accepted request are explicit local fixture data; this
is not an integrated Firebase/WebRTC transport or native consent proof.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import time
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split('?', 1)[0]
        if path not in ('/', '/browser-fixture.js'):
            self.send_error(404); return
        payload=(ROOT/('browser-fixture.html' if path=='/' else 'browser-fixture.js')).read_bytes()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8' if path=='/' else 'text/javascript; charset=utf-8')
        self.send_header('Content-Length',str(len(payload)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers(); self.wfile.write(payload)
    def log_message(self,*args): pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
thread=Thread(target=server.serve_forever,daemon=True);thread.start()
origin=f'http://127.0.0.1:{server.server_port}'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,args=['--disable-background-networking','--disable-component-update','--no-first-run'])
        contexts=[browser.new_context(),browser.new_context()]
        blocked=[]
        def guard(route):
            if route.request.url.startswith(origin+'/'): route.continue_()
            else: blocked.append(route.request.url.split('?')[0]);route.abort()
        for ctx in contexts: ctx.route('**/*',guard)
        host,helper=[ctx.new_page() for ctx in contexts]
        host.goto(origin+'/?role=host');helper.goto(origin+'/?role=helper')
        for page in [host,helper]: page.wait_for_function('() => window.fixture !== undefined')
        public_host=host.evaluate('() => fixture.publicKey()');public_helper=helper.evaluate('() => fixture.publicKey()')
        assert public_host['x']!=public_helper['x']
        host.evaluate('(key)=>fixture.trustFixturePeer(key)',public_helper)
        offer=helper.evaluate('() => fixture.offer()');answer=host.evaluate('(offer)=>fixture.answer(offer)',offer);helper.evaluate('(answer)=>fixture.finish(answer)',answer)
        for page in [host,helper]: page.wait_for_function('() => fixture.open()',timeout=15000)
        pairs=host.evaluate('() => fixture.hostCandidateTypes()');assert pairs and all(pair==['host','host'] for pair in pairs),pairs
        scope=host.evaluate('() => fixture.scope')
        def action(seq,tile='java',operation='highlight',age=0):
            at=int(time()*1000)-age
            return {'scope':scope,'sequence':seq,'tile':tile,'operation':operation,'at':at,'expiresAt':at+1000}
        def wait_rejected(n): host.wait_for_function('(n)=>fixture.state().rejected >= n',arg=n,timeout=5000)
        # Peer traffic before consent must not open the local gate.
        helper.evaluate('(a)=>fixture.sendFixtureAction(a)',action(1));wait_rejected(1);assert host.evaluate('() => fixture.state().applied')==0
        helper.get_by_role('button',name='Принять запрос').click();host.evaluate('() => fixture.acceptFixtureNotice()')
        host.bring_to_front();host.get_by_role('button',name='Разрешить помощь в окне').click();helper.evaluate('() => fixture.activateHelperFixture()')
        first=action(2);host.evaluate('(a)=>fixture.expectFixtureBrokerReceipt(a)',first);raw=helper.evaluate('(a)=>fixture.sendFixtureAction(a)',first)
        host.wait_for_function('() => fixture.state().applied===1');assert host.evaluate('() => fixture.state().surface')=={'selected':None,'marker':'java'}
        helper.evaluate('(raw)=>fixture.resendFixturePacket(raw)',raw);wait_rejected(2)
        second=action(3,'connection','choose');host.evaluate('(a)=>fixture.expectFixtureBrokerReceipt(a)',second)
        helper.evaluate('(a)=>fixture.sendFixtureAction(a,true)',second);wait_rejected(3);assert host.evaluate('() => fixture.state().applied')==1
        helper.evaluate('(a)=>fixture.sendFixtureAction(a)',second);host.wait_for_function('() => fixture.state().applied===2');assert host.evaluate('() => fixture.state().surface')=={'selected':'connection','marker':None}
        # A signed expired command and a signed foreign generation must still fail.
        helper.evaluate('(a)=>fixture.sendFixtureAction(a)',action(4,age=1200));wait_rejected(4)
        foreign=action(5);foreign['scope']={**scope,'generation':'foreign-generation'}
        helper.evaluate('(a)=>fixture.sendFixtureAction(a)',foreign);wait_rejected(5)
        late=action(6,'launcher','highlight');host.evaluate('(a)=>fixture.expectFixtureBrokerReceipt(a)',late)
        host.get_by_role('button',name='Завершить помощь').click();helper.evaluate('(a)=>fixture.sendFixtureAction(a)',late);wait_rejected(6);assert host.evaluate('() => fixture.state().local')=='ended';assert host.evaluate('() => fixture.state().applied')==2
        assert not blocked,blocked
        for page in [host,helper]: page.evaluate('() => fixture.close()')
        for ctx in contexts: ctx.close()
        browser.close()
        print('Actual isolated browser contexts, host-only ICE DataChannel, signed exact fixture receipt, local button consent, replay/tamper/pre-consent/stale generation/expiry/STOP denied PASS; no actual Firebase or native consent UI')
finally:
    server.shutdown();server.server_close();thread.join()
