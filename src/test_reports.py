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
 val("""async()=>{
 let t=clone(book);t.types[1].begin='19:00'
 await add({kind:'template',data:t})
 date='2026-12-01'
 for(const [r,c,value] of [['r0','c0',2],['r0','c1',10],['r1','c0',20],['r1','c1',3]])await add({kind:'count',r,c,value,type:'t0'})
 for(const [name,time,category] of [['A','19:30','t1'],['B','20:30','t0']])
 await add({kind:'note',r:'r4',c:'c0',values:[name,time,'memo'],category,item:uid(),plugin:'teacher'})
 }""")
 click('tab 2')
 click('ruleList school')
 click('rule')
 fill('#title','Diagonal')
 page.locator('#exact').check()
 for pair in ['r0/c0','r1/c1']:page.locator('.cellPick[value="'+pair+'"]').check()
 save('saveRule')
 assert val('totals(date,date).rule(book.rules[0])')==5
 click('use school')
 for manual in [False,True]:
  click('note r4 c1 teacher')
  fill('#teacherName','C')
  fill('input[type=time]','19:30')
  if manual:page.locator('#autoTime').uncheck()
  save('saveNote')
 click('tab 2')
 click('template school')
 page.locator('#types input[type=time]').last.fill('23:00')
 save('saveTemplate')
 assert val('totals(date,date).notes.map(n=>n.type)')==['t0','t0','t0','t1']
 click('tab 1')
 click('review')
 assert '19:30' in page.locator('dialog').inner_text()
 click('close')
 click('month')
 click('report daily')
 assert page.locator('.report tbody tr').count()==31
 assert page.locator('.report tbody tr').first.locator('td').last.inner_text()=='5'
 assert page.locator('.report tbody tr').nth(1).locator('td').last.inner_text()=='0'
 click('dayDetail 2026-12-01')
 assert 'Diagonal' in page.locator('dialog').inner_text()
 click('close')
 click('report ledger')
 assert page.locator('.report th').all_inner_texts()==['日期','时间','求助老师','求助题目']
 page.locator('#filterName').select_option('C')
 assert page.locator('.report tbody tr').count()==2
 click('columns')
 page.locator('.visibleCol[value=f2]').check()
 page.locator('.visibleCol[value=qty]').check()
 save('saveColumns')
 assert page.locator('.report th').all_inner_texts()==['日期','时间','求助老师','求助题目','备注','计入合计']
 for cmd,count in [('ledgerCSV',3),('dayCSV',32)]:
  if cmd=='dayCSV':click('report daily')
  with page.expect_download() as d1:click(cmd)
  with open(d1.value.path(),encoding='utf-8-sig',newline='') as f:assert len(list(csv.reader(f)))==count
 page.set_viewport_size({'width':360,'height':720})
 for mode in ['ledger','daily','summary']:
  click('report '+mode)
  assert val('document.body.scrollWidth')<=360
 click('tab 2')
 click('template school')
 page.locator('#freezeOld').check()
 save('saveTemplate')
 assert val('totals(date,date).notes.map(n=>n.type)')==['t1','t0','t0','t1']
 device=b.new_page()
 device.goto(page.url)
 device.wait_for_selector('.sheet')
 ops=val('[...events.values()].reverse()')
 device.evaluate("async ops=>{await merge(ops);await merge(ops)}",ops)
 assert device.evaluate("totals('2026-12-01','2026-12-01').rule(book.rules[0])")==5
 assert device.evaluate("book.plugins[0].displayCols.length")==6
 assert device.evaluate("totals('2026-12-01','2026-12-01').notes.map(n=>n.type)")==['t1','t0','t0','t1']
 device.close()
 page.reload()
 wait('book && book.freezeOld')
 assert val('book.plugins[0].displayCols.length')==6
 click('tab 2')
 click('new')
 save('saveTemplate')
 click('tab 0')
 assert all(x not in page.locator('main').inner_text().split('当页合计')[-1] for x in ['答疑','提问','物理','白天','晚上','班级'])
 page.locator(".chip button").last.click()
 wait("totals(date,date).sum()===1")
 page.reload()
 wait("book && book.id===tid && totals(date,date).sum()===1 && !totals(date,date).hidden.length")
 assert not errors,errors
 print('PASS exact cells, daily, ledger, filters, exports, mobile, legacy/new timing, retention, neutral template')
 # Exercise actual UI, exported bytes, and peer updates in a fresh profile.
 page=b.new_page(viewport={'width':360,'height':720})
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto((Path(__file__).parent/'web/index.html').resolve().as_uri())
 wait('!!book')
 val("""async()=>{
 const t=clone(book)
 t.plugins.push({...clone(t.plugins[0]),id:'extra',name:'Extra'})
 await add({kind:'template',data:t})
 for(const [name,day,plugin] of [['甲','01','teacher'],['乙','02','teacher'],['丙','02','extra']])
  await add({kind:'note',r:'r4',c:'c0',day:'2027-01-'+day,plugin,item:uid(),values:[name,'10:00','']})
 date='2027-01-02'
 }""")
 click('tab 1')
 fill('#start','2027-01-01')
 click('report ledger')
 def verify(name,n):
  assert page.input_value('#filterName')==name
  assert str(n)+' 条' in page.locator('[data-a=ledgerCSV]').inner_text()
  with page.expect_download() as dl:click('ledgerCSV')
  with open(dl.value.path(),encoding='utf-8-sig',newline='') as f:rows=list(csv.reader(f))
  assert len(rows)==n+1
  assert rows[0]==page.locator('.report th').all_inner_texts()
  assert rows[1:101]==val("all('.report tbody tr').map(tr=>Array.from(tr.cells,c=>c.textContent))")
  if name:assert all(r[rows[0].index('求助老师' if '求助老师' in rows[0] else '老师姓名')]==name for r in rows[1:])
 page.select_option('#filterName','甲')
 verify('甲',1)
 fill('#start','2027-01-02')
 verify('甲',0)
 page.select_option('#ledgerPlugin','extra')
 page.select_option('#filterName','丙')
 verify('丙',1)
 page.select_option('#ledgerPlugin','teacher')
 verify('甲',0)
 fill('#start','2027-01-01')
 verify('甲',1)
 val("""async()=>{
 let t=clone(book);t.plugins[0].on=false;await add({kind:'template',data:t})
 }""")
 assert not page.locator('[data-a=ledgerCSV]').count()
 val("async()=>{let t=clone(book);t.plugins[0].on=true;t.plugins[0].displayCols=['f99'];await add({kind:'template',data:t})}")
 assert not page.locator('[data-a=ledgerCSV]').count()
 val("add({kind:'template',data:clone(seed)})")
 verify('甲',1)
 val("""async()=>{
 let e=[...entries.values()].find(e=>e.values[0]==='甲')
 await merge([{...e,n:clock+1,id:uid(),deleted:true}])
 }""")
 verify('甲',0)
 click('clearFilter')
 verify('',1)
 val("""async()=>{
 let ops=Array.from({length:101},(_,i)=>({id:uid(),book:tid,at:Date.now(),n:clock+i+1,kind:'note',plugin:'teacher',item:uid(),day:'2027-01-01',r:'r4',c:'c0',values:['甲','12:00','']}))
 await merge(ops)
 }""")
 page.select_option('#filterName','甲')
 verify('甲',101)
 val("add({kind:'template',book:'other',data:{...clone(seed),id:'other',name:'Other'}})")
 page.select_option('#book','other')
 assert page.input_value('#filterName')=='' and not page.locator('.report td').count()
 page.select_option('#book','school')
 assert page.input_value('#filterName')=='甲' and page.locator('.report tbody tr').count()==100
 click('entries 1')
 assert page.locator('.report tbody tr').count()==1
 val("async()=>{const t=clone(book);t.rules=[{id:'missing',name:'Missing row',rows:['absent'],cols:[],types:[]}];await add({kind:'template',data:t})}")
 assert val('reportRange().rule(book.rules[0])')==0
 click('report summary')
 click('rule missing')
 assert not page.locator('[data-a=saveRule]').count()
 click('close')
 assert not errors,errors
 print('PASS filter, CSV headers, narrowing, widening, plugin and template isolation, disabled plugin, unavailable columns, sync deletion, pagination')

 b.close()
