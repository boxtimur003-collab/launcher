"""Actual Chromium QA of isolated production visual controllers and CSS.
No account, auth, userData, install requests, remote endpoints, or deployment.
"""
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from urllib.parse import urlparse
import json,re,math,os,traceback
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parent.parent
DIST=ROOT/'visual-qa/dist'
OUT=ROOT/'qa-results'
OUT.mkdir(exist_ok=True)
results=[]
errors=[]
blocked=[]
scenario_errors=[]
class SilentHandler(SimpleHTTPRequestHandler):
    def log_message(self,*_args):pass

def record(name,**info):
    results.append({'scenario':name,**info})
    print(json.dumps(results[-1],ensure_ascii=False),flush=True)

# The entire browser surface runs under a local loopback origin. Browser setup
# occurs before this test; any request outside this fixture is a test failure.
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SilentHandler,directory=str(DIST)))
port=server.server_address[1]
origin=f'http://127.0.0.1:{port}'
thread=Thread(target=server.serve_forever,daemon=True);thread.start()
def route_guard(route):
    parsed=urlparse(route.request.url)
    if parsed.scheme=='http' and parsed.hostname=='127.0.0.1' and parsed.port==port:route.continue_()
    else:
        blocked.append({'scheme':parsed.scheme,'host':parsed.hostname,'path':parsed.path})
        route.abort()

# Synthetic hardware capacity gives a deterministic manual economy comparison;
# it does not claim measured physical device performance.
INIT_JS="""(()=>{Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>8});Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>8});
window.__qaFrames=[];window.__qaPops=[];window.__qaLatest=null;const current=new WeakMap(),clear=CanvasRenderingContext2D.prototype.clearRect,draw=CanvasRenderingContext2D.prototype.drawImage,arc=CanvasRenderingContext2D.prototype.arc;
const tracked=ctx=>ctx.canvas.classList.contains('style-fx-chat')||ctx.canvas.id==='tc-fx-chat';
CanvasRenderingContext2D.prototype.clearRect=function(...args){if(tracked(this)){const prior=current.get(this);if(prior?.positions.length){window.__qaFrames.push(prior);if(window.__qaFrames.length>90)window.__qaFrames.shift();}current.set(this,{time:performance.now(),positions:[],radii:[]});}return clear.apply(this,args);};
CanvasRenderingContext2D.prototype.drawImage=function(...args){if(tracked(this)){const row=current.get(this),r=this.canvas.getBoundingClientRect();if(row&&r.width>0&&r.height>0&&row.positions.length<80){const t=this.getTransform();row.positions.push([t.e*r.width/this.canvas.width,t.f*r.height/this.canvas.height]);row.radii.push(args.length===5?args[3]/2:0);window.__qaLatest=row;}}return draw.apply(this,args);};
CanvasRenderingContext2D.prototype.arc=function(...args){if(tracked(this)){const t=this.getTransform(),r=this.canvas.getBoundingClientRect();if(r.width&&r.height&&window.__qaPops.length<1000)window.__qaPops.push({time:performance.now(),x:t.e*r.width/this.canvas.width,y:t.f*r.height/this.canvas.height,r:args[2]});}return arc.apply(this,args);};
})()"""
def context(browser,width,height,scale=3,touch=False):
    ctx=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=scale,locale='ru-RU',color_scheme='dark',reduced_motion='no-preference',service_workers='block',has_touch=touch)
    ctx.route('**/*',route_guard);ctx.add_init_script(INIT_JS)
    page=ctx.new_page();page.set_default_timeout(12000)
    page.on('pageerror',lambda error:errors.append(str(error)))
    return ctx,page

def screenshot(page,name):
    page.screenshot(path=str(OUT/(name+'.png')),animations='allow',scale='css')
def rect(locator):
    box=locator.bounding_box()
    assert box is not None,locator
    return box
def inside(box,w,h,tolerance=1):
    return box['x']>=-tolerance and box['y']>=-tolerance and box['x']+box['width']<=w+tolerance and box['y']+box['height']<=h+tolerance
def overlaps(a,b):
    return min(a['x']+a['width'],b['x']+b['width'])-max(a['x'],b['x'])>.8 and min(a['y']+a['height'],b['y']+b['height'])-max(a['y'],b['y'])>.8
def controls(page):
    return [rect(page.locator(s)) for s in ['.catalog-category-trigger','.catalog-sort','.catalog-hide-installed']]
def bounded_controls(page,w,h):
    cs=controls(page)
    assert all(inside(c,w,h) for c in cs),cs
    assert not any(overlaps(a,b) for i,a in enumerate(cs) for b in cs[i+1:]),cs
    return cs
def settle_controls(page):
    # The real production page remains animated, with reduced-motion disabled.
    # A visible locator can still be moving through its 280ms entrance. Wait
    # for font layout, page animation completion, and stable frame geometry.
    page.evaluate("""async()=>{await document.fonts.ready;
      const target=document.querySelector('.modrinth-page');
      const animations=target?.getAnimations()??[];
      await Promise.all(animations.map(a=>a.finished.catch(()=>{})));
      const selectors=['.catalog-category-trigger','.catalog-sort','.catalog-hide-installed'];
      const read=()=>selectors.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height];}).flat();
      let previous=read(),same=0,frames=0;
      while(same<4 && frames++<120){await new Promise(requestAnimationFrame);const current=read();
        same=current.every((n,i)=>Math.abs(n-previous[i])<.1)?same+1:0;previous=current;}
      if(same<4)throw Error('toolbar never settled: '+JSON.stringify(previous));
    }""")
def no_horizontal_scroll(page):
    assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2')
def check_switch(page,name,enabled):
    switch=page.get_by_role('switch',name=name,exact=True)
    expect(switch).to_be_visible()
    if switch.is_checked()!=enabled:switch.click()
    if enabled:expect(switch).to_be_checked()
    else:expect(switch).not_to_be_checked()
    return switch
def set_speed(page,value):
    range_=page.get_by_role('slider',name='Скорость эффекта',exact=True)
    expect(range_).to_be_visible()
    range_.focus();range_.press('Home')
    for _ in range(round((value-.5)*10)):range_.press('ArrowRight')
    expect(range_).to_have_value(str(value))
def default_speed(page):
    expect(page.get_by_role('slider',name='Скорость эффекта',exact=True)).to_have_value('1')
def desktop_wall(page,option):
    dd=page.get_by_role('combobox',name='Фон чата',exact=True)
    dd.click()
    expect(page.get_by_role('listbox',name='Фон чата',exact=True)).to_be_visible()
    page.get_by_role('option',name=option,exact=True).click()
    expect(dd).to_contain_text(option)
def choose_theme(page,platform,theme):
    if platform=='windows':page.get_by_role('button',name={'autumn':'Осенний','matrix':'Матрица'}[theme],exact=True).click()
    elif platform=='android':page.get_by_role('radio',name=re.compile('^'+{'autumn':'Осенний','matrix':'Матрица'}[theme])).click()
    else:page.locator('.tc-theme[data-t="'+theme+'"]').click()
    attribute='data-theme' if platform=='web' else 'data-style'
    expect(page.locator('html')).to_have_attribute(attribute,theme)
def web_setting_geometry(page,w,h):
    # The scroll pane is allowed to scroll. Measure content containment and
    # row separation regardless of which part is currently in the viewport.
    data=page.evaluate("""()=>{
      const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right}};
      const pane=document.querySelector('.tc-settings-grouped .tc-scroll');
      const switches=[...pane.querySelectorAll(':scope > label.setting-switch')].map(e=>({
        label:e.querySelector('.setting-switch-label').textContent,row:box(e),
        title:box(e.querySelector('.setting-switch-label')),
        hint:e.querySelector('small')?box(e.querySelector('small')):null,
        detail:box(e.querySelector('.setting-switch-detail')),
        toggle:box(e.querySelector('input')),shrink:getComputedStyle(e).flexShrink
      }));
      const speed=pane.querySelector(':scope > label.tc-fx-speed');
      return {pane:box(pane),scrollHeight:pane.scrollHeight,clientHeight:pane.clientHeight,switches,
        speed:{row:box(speed),title:box(speed.querySelector('span')),slider:box(speed.querySelector('input')),
        hint:box(speed.querySelector('small')),shrink:getComputedStyle(speed).flexShrink}};
    }""")
    record('web-setting-row-geometry',viewport=f'{w}x{h}',**data)
    def contained(parent,child):
        return child['y']>=parent['y']-1 and child['bottom']<=parent['bottom']+1 and child['x']>=parent['x']-1 and child['right']<=parent['right']+1
    for item in data['switches']:
        assert all(contained(item['row'],b) for b in [item['title'],item['detail'],item['toggle'],item['hint']] if b is not None),item
        assert item['shrink']=='0',item
    econ=next(x for x in data['switches'] if x['label']=='Экономия эффектов')
    fast=next(x for x in data['switches'] if x['label']=='Быстрые пузыри')
    speed=data['speed']
    assert fast['row']['bottom']<=econ['row']['y']-4,(fast,econ)
    assert econ['row']['bottom']<=speed['row']['y']-4,(econ,speed)
    assert econ['hint']['bottom']<=speed['title']['y']-4,(econ,speed)
    assert speed['shrink']=='0' and all(contained(speed['row'],speed[k]) for k in ['title','slider','hint']),speed
    assert speed['title']['bottom']<=speed['slider']['y']+1 and speed['slider']['bottom']<=speed['hint']['y']+1,speed

def select_wall(page,platform,option):
    names={'bubbles':'Пузыри','grid':'Сетка','none':'Без фона'}
    if platform=='windows':desktop_wall(page,names[option])
    elif platform=='android':
        select=page.get_by_label('Фон чата',exact=True);select.select_option(option);expect(select).to_have_value(option)
    else:
        btn=page.locator('.tc-walls').get_by_role('button',name=names[option],exact=True);btn.click();expect(btn).to_have_class(re.compile(r'\bon\b'))
def assert_wall_setting(page,platform,wall):
    names={'bubbles':'Пузыри','grid':'Сетка','none':'Без фона'}
    if platform=='windows':expect(page.get_by_role('combobox',name='Фон чата',exact=True)).to_contain_text(names[wall])
    elif platform=='android':expect(page.get_by_label('Фон чата',exact=True)).to_have_value(wall)
    else:expect(page.locator('.tc-walls').get_by_role('button',name=names[wall],exact=True)).to_have_class(re.compile(r'\bon\b'))
def chat_view(page,platform):
    page.get_by_role('button',name='Тестовый чат',exact=True).click()
    if platform=='web':expect(page.locator('.chat .msgs')).to_be_visible()
    else:expect(page.locator('.chat-wrap')).to_be_visible()
def appearance_view(page,platform):
    page.get_by_role('button',name='Оформление',exact=True).click()
    if platform=='web':expect(page.locator('.tc-walls')).to_be_visible()
    else:expect(page.get_by_role('switch',name='Экономия эффектов',exact=True)).to_be_visible()
def canvas_selector(platform):
    return '#tc-fx-chat' if platform=='web' else 'canvas.style-fx-chat'
def backing(page,platform):
    selector=canvas_selector(platform)
    canvas=page.locator(selector)
    expect(canvas).to_have_count(1)
    expect(canvas).to_be_visible()
    page.wait_for_function('(s)=>{const c=document.querySelector(s);return c&&c.width>1&&c.height>1}',arg=selector)
    return canvas.evaluate('(c)=>({w:c.width,h:c.height,pixels:c.width*c.height,cssW:c.clientWidth,cssH:c.clientHeight})')
def assert_chat_wall(page,platform,wall):
    if platform=='web':expect(page.locator('html')).to_have_attribute('data-wall',wall)
    else:expect(page.locator('.chat-wrap')).to_have_attribute('data-chat-wall',wall)

def desktop_catalog(browser,w,h):
    ctx,page=context(browser,w,h,1)
    try:
        page.goto(origin+'/desktop.html',wait_until='load')
        expect(page.get_by_role('button',name='Выбрать категории')).to_be_visible()
        initial=controls(page)
        settle_controls(page)
        before=bounded_controls(page,w,h);no_horizontal_scroll(page)
        category=page.get_by_role('button',name='Выбрать категории',exact=True)
        category.click()
        panel=page.get_by_role('dialog',name='Категории Modrinth',exact=True)
        expect(panel).to_be_visible()
        assert inside(rect(panel),w,h),rect(panel)
        settle_controls(page)
        after=bounded_controls(page,w,h)
        record('category-layout-diagnostic',viewport=f'{w}x{h}',initial=initial,before=before,after=after,panel=rect(panel),scroll=page.evaluate("({window:scrollY,main:document.querySelector('main').scrollTop})"))
        assert not any(abs(a[key]-b[key])>1 for a,b in zip(before,after) for key in ('x','y','width','height')),{'message':'popup changed settled toolbar layout','before':before,'after':after}
        expect(panel.get_by_role('button',name='Применить',exact=True)).to_be_visible()
        expect(panel.get_by_role('button',name='Сбросить',exact=True)).to_be_visible()
        screenshot(page,f'windows-{w}x{h}-category-menu')
        panel.get_by_role('checkbox',name='Оптимизация',exact=True).check()
        panel.get_by_role('button',name='Применить',exact=True).click()
        expect(panel).to_have_count(0)
        expect(page.get_by_role('button',name='Убрать категорию Оптимизация')).to_be_visible()
        sort=page.get_by_role('combobox',name='Сортировка результатов Modrinth',exact=True)
        sort.focus();sort.press('ArrowDown')
        listbox=page.get_by_role('listbox',name='Сортировка результатов Modrinth',exact=True)
        expect(listbox).to_be_visible()
        assert inside(rect(listbox),w,h)
        screenshot(page,f'windows-{w}x{h}-sort-menu')
        sort.press('End');sort.press('Enter')
        expect(listbox).to_have_count(0);expect(sort).to_contain_text('Недавно обновлены')
        expect(page.get_by_role('status').filter(has_text='"sort":"updated"')).to_be_visible()
        sort.press('ArrowDown');expect(listbox).to_be_visible();sort.press('Escape');expect(listbox).to_have_count(0)
        expect(sort).to_be_focused()
        page.get_by_role('switch',name='Скрыть установленные',exact=True).check()
        expect(page.get_by_text('Установленный QA-проект',exact=True)).to_have_count(0)
        expect(page.get_by_text('QA-проект ресурсов',exact=True)).to_be_visible()
        bounded_controls(page,w,h);no_horizontal_scroll(page)
        screenshot(page,f'windows-{w}x{h}-filtered')
        # Simulate the real metadata race with a visible draft, no Modrinth calls.
        page.get_by_role('button',name='QA: убрать категорию через 3 с',exact=True).click()
        category.click();expect(panel).to_be_visible()
        expect(panel.get_by_role('checkbox',name='Оптимизация',exact=True)).to_be_checked(timeout=2000)
        expect(panel.get_by_role('checkbox',name='Оптимизация',exact=True)).to_have_count(0,timeout=6000)
        panel.get_by_role('checkbox',name='Утилиты',exact=True).check()
        panel.get_by_role('button',name='Применить',exact=True).click()
        expect(page.get_by_role('button',name='Убрать категорию Оптимизация')).to_have_count(0)
        expect(page.get_by_role('button',name='Убрать категорию Утилиты')).to_be_visible()
        expect(page.get_by_role('status').filter(has_text='categories:utility')).to_be_visible()
        expect(page.get_by_role('status').filter(has_text='categories:optimization')).to_have_count(0)
        record('windows-catalog',viewport=f'{w}x{h}',toolbar=before,popup_layout='bounded',sort='updated',hideInstalled=True,metadataRace='stale category removed',keyboard='ArrowDown/End/Enter/Escape')
    except Exception:
        screenshot(page,f'windows-{w}x{h}-catalog-failed')
        raise
    finally:ctx.close()

def pointer_smoke(page,platform):
    """Observe actual paint after real pointer input; not a physical FPS benchmark."""
    selector=canvas_selector(platform);canvas=page.locator(selector)
    cb=canvas.bounding_box();assert cb
    page.evaluate('window.__qaFrames.length=0')
    page.wait_for_function('()=>window.__qaFrames.length>=2')
    frames=page.evaluate('window.__qaFrames.slice(-1)')
    points=frames[-1]['positions']
    candidates=[]
    for i,(x,y) in enumerate(points):
        if 85<x<cb['width']-85 and 45<y<cb['height']-45:
            distance=min((math.hypot(x-a,y-b) for j,(a,b) in enumerate(points) if j!=i),default=1000)
            candidates.append((distance,i,x,y))
    assert candidates,'fixture has no interior bubble'
    distance,i,x,y=max(candidates)
    marker=page.evaluate('performance.now()')
    page.evaluate("document.dispatchEvent(new Event('pointerleave'))")
    page.mouse.move(cb['x']+x-62,cb['y']+y)
    page.wait_for_function('(t)=>window.__qaFrames.filter(f=>f.time>t).length>=3',arg=marker)
    later=page.evaluate('(t)=>window.__qaFrames.filter(f=>f.time>t).slice(0,3)',marker)
    # Use the nearest same-height candidate to guard possible offscreen index
    # changes, rather than assuming a canvas draw index never shifts.
    shifts=[]
    for frame in later:
        nearby=[(a,b) for a,b in frame['positions'] if abs(b-y)<45 and abs(a-x)<115]
        if nearby:
            a,b=min(nearby,key=lambda point:math.hypot(point[0]-x,point[1]-y));shifts.append(a-x)
    assert shifts and max(shifts)>4,{"shifts":shifts,"isolation":distance,"position":[x,y],"frames":later}
    return {'fast_pointer_dx_px':round(max(shifts),2),'initial_neighbor_distance':round(distance,2),'frames_observed':len(later)}

def pop_smoke(page,platform,touch=False):
    selector=canvas_selector(platform);canvas=page.locator(selector);expect(canvas).to_be_visible()
    # Use the actual browser's most recent paint and actual hit coordinate.
    # No fixture injects a hit or calls the app's pointer/pop handlers directly.
    page.evaluate("""()=>{window.__qaPops.length=0;window.__qaLatest=null;document.dispatchEvent(new Event('pointerleave'))}""")
    page.wait_for_function("()=>Boolean(window.__qaLatest?.positions?.length)")
    target=page.evaluate("""(selector)=>{const canvas=document.querySelector(selector),r=canvas.getBoundingClientRect(),row=window.__qaLatest;if(!row)return null;
      const candidates=row.positions.map(([x,y],i)=>{const radius=row.radii[i]||0;const at=document.elementFromPoint(r.left+x,r.top+y);const neighbor=Math.min(...row.positions.map(([a,b],j)=>j===i?Infinity:Math.hypot(x-a,y-b)));
        return {x,y,radius,neighbor,screenX:r.left+x,screenY:r.top+y,allowed:at&&!at.closest('input,textarea,select,button,a,[contenteditable],.bubble,.msg,.composer,.modal,.modal-bg,.tc-settings,.incoming,.toast')};})
        .filter(p=>p.allowed&&p.radius>=10&&p.x>p.radius+4&&p.y>p.radius+4&&p.x<r.width-p.radius-4&&p.y<r.height-p.radius-4)
        .sort((a,b)=>b.neighbor-a.neighbor);
      return candidates[0]??null;
    }""",selector)
    assert target,{'reason':'no visible free interior bubble','platform':platform}
    marker=page.evaluate('()=>performance.now()')
    if touch:page.touchscreen.tap(target['screenX'],target['screenY'])
    else:page.mouse.click(target['screenX'],target['screenY'])
    page.wait_for_function("""({time,x,y,r})=>window.__qaPops.some(p=>p.time>=time&&Math.hypot(p.x-x,p.y-y)<r+18&&p.r>3)""",arg=dict(time=marker,x=target['x'],y=target['y'],r=target['radius']),timeout=3000)
    rings=page.evaluate("""({time,x,y,r})=>window.__qaPops.filter(p=>p.time>=time&&Math.hypot(p.x-x,p.y-y)<r+18&&p.r>3)""",dict(time=marker,x=target['x'],y=target['y'],r=target['radius']))
    assert rings, target
    return {'event':'touch tap' if touch else 'mouse click','radius':round(target['radius'],2),'painted_pop_arcs':len(rings),'first_pop_latency_ms':round(rings[0]['time']-marker,2),'bubble_position':[round(target['x'],2),round(target['y'],2)]}

def appearance(browser,platform,w,h,do_pointer=False):
    touch=platform=='android' or platform=='web' and w<500
    ctx,page=context(browser,w,h,3,touch=touch)
    try:
        entry={'windows':'desktop','android':'mobile','web':'web'}[platform]
        page.goto(origin+'/'+entry+'.html',wait_until='load');page.bring_to_front()
        if platform=='windows':appearance_view(page,platform)
        else:
            if platform=='web':expect(page.locator('.tc-walls')).to_be_visible()
            else:expect(page.get_by_role('switch',name='Экономия эффектов',exact=True)).to_be_visible()
        choose_theme(page,platform,'autumn')
        select_wall(page,platform,'bubbles')
        check_switch(page,'Быстрые пузыри',True)
        check_switch(page,'Экономия эффектов',True)
        check_switch(page,'Живые обои темы',True)
        set_speed(page,1.4)
        if platform=='web':web_setting_geometry(page,w,h)
        screenshot(page,f'{platform}-{w}x{h}-appearance')
        choose_theme(page,platform,'matrix')
        assert_wall_setting(page,platform,'bubbles')
        expect(page.get_by_role('switch',name='Быстрые пузыри',exact=True)).to_be_checked()
        expect(page.get_by_role('switch',name='Экономия эффектов',exact=True)).to_be_checked()
        default_speed(page)
        check_switch(page,'Живые обои темы',False)
        choose_theme(page,platform,'autumn')
        expect(page.get_by_role('switch',name='Живые обои темы',exact=True)).to_be_checked()
        expect(page.get_by_role('slider',name='Скорость эффекта',exact=True)).to_have_value('1.4')
        choose_theme(page,platform,'matrix')
        expect(page.get_by_role('switch',name='Живые обои темы',exact=True)).not_to_be_checked()
        # Persist only within isolated fixture namespace on the true browser reload.
        page.reload(wait_until='load')
        if platform=='windows':appearance_view(page,platform)
        expect(page.get_by_role('switch',name='Экономия эффектов',exact=True)).to_be_checked()
        expect(page.get_by_role('switch',name='Быстрые пузыри',exact=True)).to_be_checked()
        assert_wall_setting(page,platform,'bubbles')
        expect(page.get_by_role('switch',name='Живые обои темы',exact=True)).not_to_be_checked()
        default_speed(page);no_horizontal_scroll(page)
        # With native theme effects off, static grid does not mount a bubble canvas.
        select_wall(page,platform,'grid')
        chat_view(page,platform);assert_chat_wall(page,platform,'grid')
        expect(page.locator(canvas_selector(platform))).to_have_count(0)
        screenshot(page,f'{platform}-{w}x{h}-grid-chat')
        appearance_view(page,platform)
        select_wall(page,platform,'bubbles')
        expect(page.get_by_role('switch',name='Быстрые пузыри',exact=True)).to_be_checked()
        page.evaluate("(()=>{let n=17;Math.random=()=>{n=(n*1664525+1013904223)>>>0;return n/2**32;};})()")
        chat_view(page,platform);assert_chat_wall(page,platform,'bubbles')
        if platform=='windows':
            # Real Friends.tsx has page tg-page > tg-layout > tg-main > chat.
            # Capture ancestor dimensions as evidence rather than masking the
            # old fixture's percentage-height collapse with an artificial height.
            page.evaluate("async()=>{await Promise.all(document.querySelector('.tg-page').getAnimations().map(a=>a.finished.catch(()=>{})));await Promise.all(document.querySelector('.tg-chat-panel').getAnimations().map(a=>a.finished.catch(()=>{})));}")
            record('windows-chat-layout-diagnostic',viewport=f'{w}x{h}',heights=page.evaluate("Object.fromEntries(['.main','.tg-page','.tg-layout','.tg-main','.tg-chat-panel','.chat-wrap','canvas.style-fx-chat'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return [s,{width:r.width,height:r.height,clientHeight:e.clientHeight,display:getComputedStyle(e).display}]}))"))
        economy=backing(page,platform)
        assert economy['pixels']<=500000,economy
        assert economy['cssW']>100 and economy['cssH']>100,economy
        screenshot(page,f'{platform}-{w}x{h}-fast-economy-chat')
        pointer=pointer_smoke(page,platform) if do_pointer else None
        appearance_view(page,platform)
        expect(page.locator(canvas_selector(platform))).to_have_count(0)
        check_switch(page,'Экономия эффектов',False);chat_view(page,platform)
        normal=backing(page,platform)
        assert normal['pixels']<=900000 and normal['pixels']>economy['pixels']*1.05,(normal,economy)
        screenshot(page,f'{platform}-{w}x{h}-normal-canvas')
        pop=pop_smoke(page,platform,touch)
        screenshot(page,f'{platform}-{w}x{h}-actual-pop')
        record('appearance',platform=platform,viewport=f'{w}x{h}',theme_independence=True,reload_persistence=True,fast_toggle=True,per_theme_speed=True,static_grid_canvas='absent',economy=economy,normal=normal,pointer=pointer,pop=pop)
    except Exception:
        screenshot(page,f'{platform}-{w}x{h}-appearance-failed')
        raise
    finally:ctx.close()

def run_scenario(name,fn,*args,**kwargs):
    try:
        fn(*args,**kwargs)
    except Exception as error:
        row={'scenario':name,'error':str(error),'traceback':traceback.format_exc()}
        scenario_errors.append(row)
        print(json.dumps(row,ensure_ascii=False),flush=True)

try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        assert browser.version=='151.0.7922.34',browser.version
        record('browser-version', chromium=browser.version, playwright='1.62.0', revision='1234')
        run_scenario('windows-catalog-980x640',desktop_catalog,browser,980,640)
        run_scenario('windows-catalog-1240x760',desktop_catalog,browser,1240,760)
        run_scenario('windows-appearance-1240x760',appearance,browser,'windows',1240,760,do_pointer=True)
        run_scenario('android-appearance-390x760',appearance,browser,'android',390,760)
        run_scenario('android-appearance-360x640',appearance,browser,'android',360,640)
        run_scenario('web-appearance-980x700',appearance,browser,'web',980,700)
        run_scenario('web-appearance-360x640',appearance,browser,'web',360,640)
        browser.close()
    assert not scenario_errors, [x['scenario'] for x in scenario_errors]
    assert not errors,errors
    assert not blocked,blocked
    record('network-boundary',blocked_external_requests=0,uncaught_page_errors=0,fixture_origin='loopback only')
except BaseException as error:
    results.append({'scenario':'failure','error':str(error),'traceback':traceback.format_exc()})
    raise
finally:
    server.shutdown();server.server_close();thread.join(timeout=3)
    (OUT/'visual-browser-results.json').write_text(json.dumps({'status':'PASS' if results and results[-1].get('scenario')=='network-boundary' else 'FAIL','scenarios':results,'scenario_errors':scenario_errors,'page_errors':errors,'blocked_external_requests':blocked,'synthetic_hardware':'8 cores / 8 GiB, DPR 3 for economy sizing; not actual device performance','scope':'headless official Chromium; isolated production visual components, no Firebase, accounts, APK/EXE install or release'},ensure_ascii=False,indent=2)+'\n')
