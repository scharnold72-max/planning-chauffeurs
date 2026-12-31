"""Browser regression with synthetic OJP XML; no production credentials, no PDF."""
from pathlib import Path
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from xml.sax.saxutils import escape
from playwright.sync_api import sync_playwright
import json
ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/'work' if (ROOT/'work'/'tl-tranche-route-v166.js').exists() else ROOT
zone=ZoneInfo('Europe/Zurich')
today=datetime.now(zone).date()
future=today+timedelta(days=30)
REFS={'gare':'ch:1:sloid:92050','chauderon':'ch:1:sloid:92010','blécherette':'ch:1:sloid:91994','st-roch':'ch:1:sloid:92073'}
names={'gare':'Lausanne, gare','chauderon':'Lausanne, Chauderon','blécherette':'Lausanne, Blécherette','st-roch':'Lausanne, St-Roch'}
def iso(d,clock,offset=0):
    return (datetime.fromisoformat(f'{d}T{clock}').replace(tzinfo=zone)+timedelta(minutes=offset)).astimezone(timezone.utc).isoformat().replace('+00:00','Z')
def run(d,id,calls,anchor,vehicle='veh-A',direction='H'):
    blocks=[]
    for i,(stop,clock,quai) in enumerate(calls):
        tag='PreviousCall' if i<anchor else 'ThisCall' if i==anchor else 'OnwardCall'
        delay=3 if i%2==0 else -2
        timing=f'<TimetabledTime>{iso(d,clock)}</TimetabledTime><EstimatedTime>{iso(d,clock,delay)}</EstimatedTime>'
        blocks.append(f'<{tag}><CallAtStop><siri:StopPointRef>{REFS[stop]}</siri:StopPointRef><StopPointName><Text>{names[stop]}</Text></StopPointName><PlannedQuay><Text>{quai}</Text></PlannedQuay><ServiceArrival>{timing}</ServiceArrival><ServiceDeparture>{timing}</ServiceDeparture><Order>{i+1}</Order></CallAtStop></{tag}>')
    return f'<StopEventResult><StopEvent>{"".join(blocks)}<Service><JourneyRef>{id}</JourneyRef><OperatingDayRef>{d}</OperatingDayRef><siri:LineRef>tl:20:{direction}</siri:LineRef><siri:OperatorRef>tl</siri:OperatorRef><siri:VehicleRef>{vehicle}</siri:VehicleRef><PublishedServiceName><Text>20</Text></PublishedServiceName><OriginStopPointRef>{REFS[calls[0][0]]}</OriginStopPointRef><DestinationStopPointRef>{REFS[calls[-1][0]]}</DestinationStopPointRef><OriginText><Text>{names[calls[0][0]]}</Text></OriginText><DestinationText><Text>{names[calls[-1][0]]}</Text></DestinationText></Service></StopEvent></StopEventResult>'
def payload(*runs,version=1):
    return {'routeVersion':version,'xml':'<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri"><OJPStopEventDelivery><siri:Status>true</siri:Status>'+''.join(runs)+'</OJPStopEventDelivery></OJP>'}
def fixtures(d,vehicle='veh-A'):
    first=run(d,'j1',[('gare','07:29','C'),('chauderon','07:37','A'),('st-roch','07:40','A'),('blécherette','07:48','C')],1,vehicle)
    second=run(d,'j2',[('blécherette','07:54','C'),('gare','08:12','C')],0,vehicle,'R')
    third=run(d,'j3',[('gare','08:15','C'),('chauderon','08:20','A'),('blécherette','08:32','C')],0,vehicle)
    wrong=run(d,'wrong',[('gare','07:29','C'),('chauderon','07:37','B'),('blécherette','07:48','C')],1,'veh-B')
    return [payload(first,wrong),payload(second),payload(third)]
def init(page,d,fixtures):
    page.set_content('''<html data-mode="natural"><head></head><body><div id="overlay"><div class="dialog service-detail-dialog"><div id="card" class="segment-card"><div class="segment-head"><div class="segment-title">Tranche 1</div></div><div class="as-detail-segment-body"><input id="hour" type="time" value="12:00"><p>CHM 07:37</p></div></div><textarea id="note">Texte non enregistré</textarea></div></div></body></html>''')
    page.add_script_tag(path=str(WORK/'tl-relay-v67.js'))
    page.add_script_tag(path=str(WORK/'tl-lines-v71.js'))
    page.add_script_tag(path=str(WORK/'tl-tranche-route-v166.js'))
    page.evaluate('''data=>{
      window.requests=[];window.current=true;window.replies=data;
      window.asDeplacementsAPI={session:()=>({isCurrent:()=>window.current,request:async(name,p)=>{requests.push({name,...p});if(!replies.length)throw Error('No synthetic response');return replies.shift();}})};
    }''',fixtures)
    page.evaluate('''d=>window.asTrancheRoute.attach(document.querySelector('#card'),{
       index:1,date:d,line:'20',vehicle:'20-01',from:'CHM',to:'CHM',startText:'07:37',endText:'08:20',
       startMinute:457,endMinute:500,fromLabel:'Lausanne, Chauderon · Quai A',toLabel:'Lausanne, Chauderon · Quai A',
       fromOfficial:'Lausanne, Chauderon',toOfficial:'Lausanne, Chauderon',fromQuai:'A',toQuai:'A'
    })''',str(d))
def open_route(page):
    page.get_by_role('button',name='Ouvrir la carte de route de la tranche 1').click()
    page.wait_for_function("document.querySelector('[data-refresh]') && !document.querySelector('[data-refresh]').disabled")
def validate(page):
    init(page,future,fixtures(future))
    assert page.locator('#card > .as-route-footer > button').inner_text()=='Carte de route'
    page.locator('#hour').click()
    assert not page.locator('.as-route-dialog').count()
    page.locator('#note').fill('Note modifiée, non enregistrée')
    open_route(page)
    assert page.locator('.ar-run').count()==3, page.locator('[data-body]').inner_text()
    assert '20-01 - Lausanne, gare' in page.locator('.ar-run').first.locator('summary').inner_text()
    assert 'Carte de route · Tranche 1' in page.locator('#asRouteTitle').inner_text()
    assert '/' not in page.locator('.as-route-dialog .ar-route-date').inner_text()
    duty=page.locator('.as-route-dialog .ar-route-duty').inner_text()
    assert duty.endswith('CHM 07:37 - 08:20 CHM')
    assert '\n' not in duty
    assert page.locator('.as-route-dialog .ar-route-duty').evaluate("e=>getComputedStyle(e).textAlign")=='center'
    assert page.locator('.as-route-dialog .ar-route-date').evaluate("e=>e.getBoundingClientRect().top")==page.locator('.as-route-dialog .ar-route-duty').evaluate("e=>e.getBoundingClientRect().top")
    assert page.locator('.ar-run[open]').count()==0
    page.locator('.ar-run').first.locator('summary').click()
    assert page.locator('.ar-run').first.get_attribute('open') is not None
    page.locator('.ar-run').first.locator('summary').click()
    assert page.locator('.ar-run[open]').count()==0
    page.locator('.ar-run').first.locator('summary').click()
    page.locator('.ar-run').last.locator('summary').click()
    assert page.locator('.ar-run').first.get_attribute('open') is None
    assert 'Avant la relève' in page.locator('.ar-run').first.text_content()
    assert 'Fin de tranche' in page.locator('.ar-run').last.inner_text()
    assert 'Retard' not in page.locator('[data-body]').inner_text()
    assert 'Avance' not in page.locator('[data-body]').inner_text()
    assert page.locator('.ar-turn').count()==2
    assert 'Parcours non garanti' not in page.locator('[data-body]').inner_text()
    assert page.evaluate('requests.length')==3
    assert page.evaluate("requests.every(r=>r.route===true&&r.time.length>10)") 
    assert page.evaluate("requests[0].time")[:10]==str(future)
    assert page.locator('.as-route-dialog').evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press('Escape')
    assert page.locator('.as-route-dialog').count()==0
    assert page.locator('#note').input_value()=='Note modifiée, non enregistrée'
    init(page,today,fixtures(today,''))
    open_route(page)
    page.locator('.ar-run').first.locator('summary').click()
    body=page.locator('[data-body]').inner_text()
    assert 'Retard +3 min' in body and 'Avance −2 min' in body,body
    assert 'sans lien confirmé' in body,body
    assert 'Parcours non garanti' not in body
    assert page.locator('.ar-turn').count()==0
    assert page.locator('.ar-options').count()==1
    assert page.get_by_role('button',name='Retour à la journée').count()==0
    page.get_by_role('button',name='Fermer',exact=True).click()
    assert page.locator('.as-route-dialog').count()==0
    init(page,future,[payload(version=0)])
    open_route(page)
    assert 'passerelle OJP doit être mise à jour' in page.locator('[data-body]').inner_text()
    page.get_by_role('button',name='Fermer',exact=True).click()
    assert page.locator('.as-route-dialog').count()==0
with sync_playwright() as p:
    import os
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox'])
    for w,h in [(1280,800),(390,844),(320,640)]:
        page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1)
        validate(page)
        print(f'OK UI {w}×{h}: exact route, previous calls, turns, dates, delays, no guessing, Escape/back/X, input preserved')
        page.close()
    browser.close()
