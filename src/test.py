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
 click('count r0 c0 t0 1')
 click('count r0 c0 t1 1')
 click('undo')
 wait('events.size===3 && totals(date,date).sum()===1')
 click('page 1')
 assert val('totals(date,date).sum()')==0
 click('page -1')
 for teacher in ['张老师','李老师','王老师']:
  click('note r4 c0 teacher')
  fill('.val',teacher)
  fill('input[type=time]','11:45')
  save('saveNote')
 click('more r4 c0')
 page.locator('dialog .entry').first.click()
 fill('.val','陈老师')
 save('saveNote')
 page.screenshot(path=str(Path(d)/'desktop.png'))
 assert val('totals(date,date).notes.length')==3
 click('tab 3')
 page.locator('[data-toggle]').first.click()
 wait('!book.plugins[0].on')
 click('tab 0')
 assert not page.locator('.entry').count()
 click('tab 3')
 page.locator('[data-toggle]').first.click()
 wait('book.plugins[0].on')
 click('plugin')
 fill('#title','自定义')
 page.locator('.rows').first.check()
 page.locator('#keep').check()
 fill('#formula','$1 2 *')
 save('savePlugin')
 assert val('book.plugins.length')==2
 click('tab 1')
 click('rule')
 fill('#title','一班白天')
 page.locator('.rows').first.check()
 page.locator('.types').first.check()
 save('saveRule')
 assert val('totals(date,date).rule(book.rules[0])')==1
 click('tab 2')
 click('template school')
 fill('#rows input','高一')
 fill('#types input[type=number]','5')
 save('saveTemplate')
 click('use school')
 click('count r0 c1 t0 1')
 wait('totals(date,date).sum()===9')
 page.reload()
 wait('book && totals(date,date).sum()===9')
 assert val('totals(date,date).notes[0].values[0]')=='陈老师'
 page.click('#sync')
 with page.expect_download() as download:click('backup')
 path=Path(d)/'backup.grid'
 download.value.save_as(path)
 assert '陈老师' not in path.read_text()
 with page.expect_file_chooser() as chooser:click('restore')
 chooser.value.set_files(path)
 wait('!dialog.open')
 assert val('totals(date,date).sum()')==9
 assert val('async()=>{try{await unseal(await seal({test:1}),uid());return false}catch(e){return true}}')
 assert val('async()=>{let n=events.size;try{await merge([{...deltas[0],id:uid()},{}]);return false}catch(e){return events.size===n}}')
 page.set_viewport_size({'width':360,'height':720})
 assert val('document.body.scrollWidth')<=360
 click('tab 2')
 click('new')
 save('saveTemplate')
 assert val('templates.size')==2
 assert not errors,errors
 print('PASS: counts, undo, dates, multi-entry, edit, toggle, custom plugin, rules, rename, steps, restart, backup, dedup, wrong key, invalid batch, mobile width, new template')
 b.close()



