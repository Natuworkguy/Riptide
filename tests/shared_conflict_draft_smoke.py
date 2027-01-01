"""Real editor preserves a stale conflicting local draft without touching the room."""
import os
from shared_session_smoke import setup, ready, api, URL, TOKEN
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ['RIPTIDE_CHROMIUM'],args=['--disable-gpu','--disable-dev-shm-usage','--disable-background-timer-throttling'])
    try:
        a=setup(b.new_context(http_credentials={'username':'test','password':TOKEN},viewport={'width':900,'height':600}),'Draft check')
        a.on('pageerror',lambda e: print('PAGE ERROR',e,flush=True))
        a.goto(URL,wait_until='domcontentloaded',timeout=120000);ready(a)
        a.evaluate("S.w=320; S.h=180; refresh()")
        a.evaluate("Together.open()")
        a.locator('[data-a=start]').dispatch_event('click')
        a.wait_for_function("Together.room()",polling=100,timeout=30000)
        r=a.evaluate("Together.room()")
        code, bb=api('/api/room/'+r['id']+'/join',{'key':r['key'],'name':'Verifier'})
        assert code==200
        result=a.evaluate("""async () => {
          document.querySelector('#top .tools [data-add=text]').click();
          await Together.sent();
          return Together.room().version;
        }""")
        print('First accepted revision',result,flush=True)
        assert result>0
        result=a.evaluate("""async () => {
          Together.room().version -= 1;
          document.querySelector('#top .tools [data-add=rect]').click();
          await Together.sent();
          return {detached: !Together.room(), kept: S.layers.some(L=>L.type==='rect'),
                  name:projectName, draft:[...document.querySelectorAll('.modal-wrap')].some(e=>e.textContent.includes('local draft')),
                  saveAs:fileHandle===null};
        }""")
        print(result,flush=True)
        assert result['detached'] and result['kept'] and 'local draft' in result['name'] and result['draft'] and result['saveAs']
        code, state=api('/api/room/'+r['id']+'/pull?k='+r['key']+'&client='+str(bb['client'])+'&after=0&wait=0')
        assert code==404 # member credential is mandatory even with invite key
        import urllib.request,json
        req=urllib.request.Request(URL+'/api/room/'+r['id']+'/pull?client='+str(bb['client'])+'&after=0&wait=0',headers={'Authorization':'Bearer '+TOKEN,'X-Riptide-Room-Key':r['key'],'X-Riptide-Room-Member':bb['member']})
        with urllib.request.urlopen(req) as resp: state=json.loads(resp.read())
        assert len(state['changes'])==1 and all(x is None or x.get('type')!='rect' for ch in state['changes'] for pc in ch['change'].get('pages',{}).values() for x in pc.get('layers',{}).values())
        print('PASS: conflicting local layer preserved as named Save-As draft; shared server contains only accepted revision.',flush=True)
    finally:b.close()
