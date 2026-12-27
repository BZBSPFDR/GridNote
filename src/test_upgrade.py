from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile
with sync_playwright() as p, tempfile.TemporaryDirectory() as d:
 b=p.chromium.launch()
 c=b.new_context(viewport={'width':1250,'height':820})
 page=c.new_page()
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept())
 page.goto((Path(__file__).parent/'web/index.html').resolve().as_uri())
 page.set_default_timeout(3200)
 def click(a):
  page.locator('[data-a="'+a+'"]').first.click()
 def wait(s):
  for i in range(60):
   if page.evaluate('Boolean('+s+')'):return
   page.wait_for_timeout(50)
  raise Exception((s,errors,page.locator('body').inner_text()[-250:]))
 def val(s):return page.evaluate(s)
 def fill(s,x):page.locator(s).first.fill(x)
 def save(a):
  click(a)
  wait('!dialog.open')
 wait('book!==undefined')
 import csv
 click('tab 2')
 click('template school')
 click('append rows')
 page.locator('#rows .edit input').last.fill('新增行')
 save('saveTemplate')
 row=val('book.rows.at(-1).id')
 new=val('[...events.keys()][0]')
 click('use school')
 click('count r0 c0 t0 1')
 click('count '+row+' c0 t0 1')
 wait('totals(date,date).sum()===2')
 click('tab 2')
 click('versions school')
 save('recover initial')
 click('tab 1')
 assert val('totals(date,date).sum()')==1
 assert page.locator('tfoot button').last.inner_text()=='1'
 assert val('totals(date,date).hidden.length')==1
 for cmd,n in [('exportCsv',1),('exportCsv all',2)]:
  click('csv')
  with page.expect_download() as download:click(cmd)
  with open(download.value.path(),encoding='utf-8-sig',newline='') as f: rows=list(csv.reader(f))[1:]
  assert len(rows)==n and sum(int(r[4]) for r in rows)==1
 click('hidden')
 click('versions school')
 save('recover '+new)
 assert val('totals(date,date).sum()')==2
 click('tab 0')
 click('note r4 c0 teacher')
 fill('.val','Chen')
 fill('input[type=time]','18:00')
 assert val("$('#category').value")=='t1'
 fill('#qty','3')
 page.locator('#again').check()
 click('saveNote')
 wait("totals(date,date).sum()===5 && $('#qty')?.value==='1'")
 assert val("$('.val').value")=='Chen'
 fill('input[type=time]','06:00')
 assert val("$('#category').value")=='t0'
 page.locator('#category').select_option('t1')
 page.locator('#again').uncheck()
 save('saveNote')
 assert val("totals(date,date).sum('#t1')")==4
 click('tab 1')
 assert 'Chen' in page.locator('main').inner_text()
 click('detail')
 assert 'Chen' in page.locator('dialog').inner_text()
 click('close')
 click('tab 0')
 page.locator('.entry').first.click()
 fill('#qty','5')
 save('saveNote')
 assert val("totals(date,date).sum('#t1')")==6
 page.locator('.entry').first.click()
 save('deleteNote')
 assert val("totals(date,date).sum('#t1')")==1
 val("""async()=>{
 for(const time of ['11:45','21:00',''])await add({kind:'note',r:'r4',c:'c0',plugin:'teacher',item:uid(),values:['Old',time,'']})
 await merge([...events.values()].reverse())
 }""")
 assert val("[totals(date,date).sum(),totals(date,date).sum('#t0'),totals(date,date).sum('#t1'),totals(date,date).sum('#')]")==[6,3,2,1]
 assert val("totals(date,date).rule({rows:['r4'],cols:[],types:['t1']})")==2
 val("""async()=>{
 let t=clone(book); t.plugins[0].on=false;await add({kind:'template',data:t})
 }""")
 assert val('totals(date,date).sum()')==2
 val("""async()=>{
 let t=clone(book);t.plugins[0].on=true;t.types.pop()
 await add({kind:'template',data:t})
 }""")
 assert val('totals(date,date).sum()')==4
 val("""async()=>{
 let t=clone(book);t.cols.shift();await add({kind:'template',data:t})
 }""")
 assert val('totals(date,date).sum()')==0
 page.reload()
 wait('book && totals(date,date).hidden.length===6')
 assert not errors,errors
 print('PASS: history, both CSV modes, row/column/type filters, details, repeat, quantity, auto/manual time, legacy, edit/delete, rules, disable, replay, reload')
 b.close()
