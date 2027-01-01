"""Exercise the actual QR encoder, image decoder and pairing protocol with local bridges."""
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch()
 pc=b.new_page()
 m=b.new_page(viewport={'width':360,'height':650},is_mobile=True,has_touch=True)
 pc.add_init_script("""window.chrome=window.chrome||{};window.responses=[];window.chrome.webview={addEventListener:(n,f)=>window.inbox=f,postMessage:x=>responses.push(x)}""")
 m.add_init_script("""window.Mobile={scan(){},pair(h,x){window.hello=x},send(h,x){window.packet=x}}""")
 for page in [pc,m]:
  page.goto((Path(__file__).parent/'web/index.html').resolve().as_uri())
  page.wait_for_selector('.sheet')
  page.click('#sync')
  page.set_default_timeout(3500)
 pc.click('[data-a=qr]')
 pc.evaluate("inbox({data:'ip|10.0.2.2 / 192.168.43.10'})")
 def read():
  url=pc.evaluate("$('#qr').toDataURL()")
  return m.evaluate("""async u=>{let i=new Image();i.src=u;await i.decode();return decodeFrame(i,i.width,i.height)}""",url)
 def deliver(s):
  return pc.evaluate("""async s=>{await inbox({data:'msg|'+s});return responses.pop().split('|')[1]}""",s)
 old=m.evaluate('secret')
 backup=m.evaluate("seal({kind:'backup',ops:[]})")
 pc.evaluate("add({kind:'count',r:'r0',c:'c0',type:'t0',value:3})")
 m.evaluate("add({kind:'note',r:'r4',c:'c0',item:uid(),plugin:'teacher',values:['Demo','19:20',''],qty:4,category:'t1'})")
 m.evaluate("scanText('https://example.org')")
 assert m.evaluate("!window.hello && !request")
 code=read()
 # Send the QR pixels through the same video scan loop as the Android WebView.
 m.click('[data-a=scan]')
 m.evaluate('''async u=>{
 const img=new Image();img.src=u;await img.decode()
 const frame=document.createElement('canvas');frame.width=frame.height=512
 const g=frame.getContext('2d')
 const draw=()=>{g.fillStyle='#eee';g.fillRect(0,0,512,512);g.drawImage(img,68,68,376,376)}
 draw();const feed=frame.captureStream(12)
 Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>feed}})
 const timer=setInterval(()=>{if(feed.active)draw();else clearInterval(timer)},70)
 await cameraReady(true)
 }''',pc.evaluate("$('#qr').toDataURL()"))
 m.wait_for_selector('[data-a=manual]')
 m.wait_for_timeout(800)
 assert m.evaluate("typeof hello==='string'&&!stream")
 m.click('[data-a=manual]')

 assert pc.evaluate('secret') not in code
 m.evaluate("code=>scanText(code)",code)
 pc.evaluate('ticket.until=0')
 assert not deliver(m.evaluate('hello'))
 m.evaluate("pairReply('denied')")
 assert m.evaluate('secret')==old
 for cancel in [True,False]:
  pc.click('[data-a=qr]')
  m.evaluate("code=>scanText(code)",read())
  h=m.evaluate('hello')
  response=deliver(h)
  assert response and not deliver(h)
  m.evaluate("s=>pairReply(s)",response)
  if cancel:
   m.click('[data-a=manual]')
   assert m.evaluate('secret')==old and not m.evaluate('enabled')
 m.click('[data-a=join]')
 m.wait_for_timeout(150)
 assert m.evaluate('secret')==pc.evaluate('secret')
 assert m.evaluate("async s=>(await readBackup(s,secret)).kind",backup)=='backup'
 for i in range(2):
  if i:m.evaluate('send()')
  m.evaluate("s=>received(s)",deliver(m.evaluate('packet')))
  for page in [pc,m]:assert page.evaluate('totals(date,date).sum()')==7
 m.click('dialog [data-a=close]')
 m.click('[data-a="note r4 c0 teacher"]')
 assert m.locator('#teacherName').get_attribute('list') is None
 m.locator('#recentNames button').tap()
 assert m.input_value('#teacherName')=='Demo'
 m.click('dialog [data-a=close]')
 pc.click('dialog [data-a=close]')
 def sync():
  m.evaluate('send()')
  m.evaluate("s=>received(s)",deliver(m.evaluate('packet')))
 pc.evaluate("add({kind:'trash'})")
 sync()
 assert m.evaluate('!book && bin.size===1')
 m.evaluate("act('untrash',['school'])")
 sync()
 assert pc.evaluate('book && totals(date,date).sum()===7')
 m.evaluate("add({kind:'wipe',targets:[...events.values()].filter(isRecord).map(e=>e.id)})")
 sync()
 assert pc.evaluate('!deltas.length && !entries.size')
 pc.evaluate("add({kind:'trash'})")
 pc.evaluate("add({kind:'purge',book:'school'})")
 sync()
 assert m.evaluate("!book&&!bin.size&&purged.has('school')")
 print('PASS paired deletion lifecycle')
 print('PASS QR roundtrip, invalid, expiration, replay, cancel, old backup, merge, repeat, teacher chips')
 b.close()

