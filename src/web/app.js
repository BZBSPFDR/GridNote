'use strict';
const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s)), dialog=$('dialog'),mobile=window.Mobile,pc=window.chrome?.webview
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
const day=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const shift=(s,n)=>{let d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return day(d)}
let date=day(),tab=0,tid=localStorage.book||'school',db,events=new Map(),clock=0,templates,book,entries,deltas,undo=[],custom=[],start=date,end=date,toastTimer
const seed={id:'school',name:'班级答疑',step:1,rows:['一班','二班','三班','四班','老师答疑'].map((name,i)=>({name,id:'r'+i})),cols:['数学','物理','化学'].map((name,i)=>({name,id:'c'+i})),types:[{name:'白天',id:'t0',step:1},{name:'晚上',id:'t1',step:1}],plugins:[{id:'teacher',name:'老师答疑',on:true,rows:['r4'],cols:[],fields:[{name:'老师姓名',type:'文本',required:true},{name:'时间',type:'时间',required:true},{name:'备注',type:'多行'}]}],rules:[]}
const colors=[['#096d59','#e4f6ee'],['#5650aa','#efedff'],['#ac5b10','#fff1de'],['#146498','#e4f4ff'],['#ac416b','#fbe9f2']]
const color=i=>'--fg:'+colors[i%5][0]+';--bg:'+colors[i%5][1]
const btn=(a,t,c='')=>'<button type="button" class="'+c+'" data-a="'+esc(a)+'">'+esc(t)+'</button>'
const opt=(v,t,on)=>'<option value="'+esc(v)+'" '+(on?'selected':'')+'>'+esc(t)+'</option>'
const by=(a,id)=>a.find(x=>x.id===id), nameOf=(a,id)=>by(a,id)?.name||'已移除'
function toast(s){clearTimeout(toastTimer);$('aside').textContent=s;toastTimer=setTimeout(()=>$('aside').textContent='',3500)}
function panel(title,html,save,label='保存'){
 cancelQR()
 dialog.innerHTML='<div class="spread"><h2>'+esc(title)+'</h2>'+btn('close','✕')+'</div>'+html+'<div class="error"></div>'+(save?'<div class="foot row">'+btn(save,label,'primary')+btn('close','取消')+'</div>':'')
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0
}
function closePanel(){if(!dialog.open)return false;cancelQR();dialog.close();dialog.innerHTML='';return true}
function check(ok,msg='数据格式不正确'){if(!ok)throw Error(msg)}
function error(e){let v=e.message||String(e);if(dialog.open&&$('.error'))$('.error').textContent=v;else toast(v)}
const idOK=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v)
const named=x=>typeof x?.name==='string'&&x.name.trim().length&&x.name.length<=100
const list=a=>Array.isArray(a)&&a.every(idOK)
const fields=['文本','时间','数字','多行','选择','勾选','日期']
function pluginOK(p){
 check(named(p)&&list(p.rows)&&list(p.cols)&&typeof p.on==='boolean'&&Array.isArray(p.fields)&&p.fields.length&&p.fields.every(f=>named(f)&&fields.includes(f.type)&&(f.type!=='选择'||(typeof f.options==='string'&&f.options.trim()))),'请检查插件名、作用范围和字段类型')
 check(new Set(p.fields.map(f=>f.name)).size===p.fields.length,'字段名不能重复')
 if(p.formula)calc(p.formula,p.fields.map(()=>1))
}
// Keep lifecycle operations independent of template snapshots.
let bin=new Map(),recycled=new Map(),purged=new Set()
const isRecord=e=>e.kind==='count'||e.kind==='note'
const lifecycle=e=>['trash','untrash','wipe','purge'].includes(e.kind)
function barriers(ops){
 const gone=new Set(),removed=new Map()
 for(const e of ops){
  if(e.kind==='purge')gone.add(e.book)
  if(e.kind==='wipe'){
   if(!removed.has(e.book))removed.set(e.book,new Set())
   for(const id of e.targets)removed.get(e.book).add(id)
  }
 }
 return e=>e.kind!=='purge'&&(gone.has(e.book)||isRecord(e)&&removed.get(e.book)?.has(e.id))
}
function recordSummary(id){
 const counts=deltas.filter(e=>e.book===id).length
 const notes=[...entries.values()].filter(e=>e.book===id&&!e.deleted).length
 return counts+' 笔计数操作 · '+notes+' 条多条目记录（含隐藏项）'
}
function showBin(){
 panel('回收站','<p>可恢复模板、全部日期记录、插件和求和设置。回收站不会自动清空。</p>'+
 ([...bin.values()].map(t=>'<section><h3>'+esc(t.name)+'</h3><p>'+recordSummary(t.id)+'</p><small>'+new Date(recycled.get(t.id).at).toLocaleString()+' 移入</small><div class="row">'+btn('untrash '+t.id,'恢复模板','primary')+btn('purge '+t.id,'彻底删除','danger')+'</div></section>').join('')||'<p class="space">回收站为空</p>'))
}
let pendingRemoval,revision=0
function removal(kind,id){
 const t=(kind==='purge'?bin:templates).get(id)
 check(t,'模板状态已改变，请重新打开')
 const labels={trash:'移入回收站',wipe:'清空数据',purge:'彻底删除'}
 const help={
  trash:'模板和记录将从两端列表隐藏。可随时在回收站恢复。',
  wipe:'清空本模板所有日期的计数、条目及填写历史，保留行列、插件和求和配置。未同步的新记录会保留。此操作不经过回收站。',
  purge:'永久移除本模板、配置历史和所有记录。另一台设备重连后，该模板未同步的记录也会删除。此操作无法撤销。'}
 const risky=kind!=='trash'
 pendingRemoval={kind,id,t,version:revision}
 panel(labels[kind],'<h3>'+esc(t.name)+'</h3><p>'+recordSummary(id)+'</p><p class="space">'+help[kind]+'</p><p>操作会同步到配对设备。</p>'+
 (risky?'<p class="danger">外部备份文件不会删除。合并旧备份无法撤销此操作。</p>'+input('输入完整模板名确认','confirmTitle',''):''),
 'saveRemoval',labels[kind])
}
async function removeConfirmed(){
 const {kind,id,t,version}=pendingRemoval
 check((kind==='purge'?bin:templates).get(id)===t&&version===revision,'数据已变化，请重新确认')
 if(kind!=='trash')check($('#confirmTitle').value.trim()===t.name.trim(),'请输入完整模板名称')
 const op={kind,book:id}
 if(kind==='wipe'){
  op.targets=[...events.values()].filter(e=>e.book===id&&isRecord(e)).map(e=>e.id)
  check(op.targets.length,'没有需要清空的数据')
 }
 await add(op,version)
 pendingRemoval=null
 closePanel()
 if(kind==='purge')showBin()
 else toast(kind==='trash'?'已移入回收站':'数据已清空，配置已保留')
}


function valid(e){
 check(idOK(e.id)&&Number.isSafeInteger(e.n)&&e.n>0&&e.n<1e15&&Number.isSafeInteger(e.at)&&idOK(e.book))
 if(lifecycle(e)){
  if(e.kind==='wipe')check(list(e.targets)&&e.targets.length)
  if(e.kind==='untrash')check(list(e.targets)&&e.targets.length)
  return
 }
 if(e.kind==='note'){
 check(e.qty==null||Number.isInteger(e.qty)&&e.qty>=1&&e.qty<=1000000)
 check(e.category==null||e.category===''||idOK(e.category))
 }
 if(e.kind==='template'){
 let t=e.data;check(t.id===e.book&&named(t)&&[1,7,14,30].includes(t.step))
 for(let a of [t.rows,t.cols,t.types,t.rules,t.plugins])check(Array.isArray(a)&&a.every(v=>idOK(v.id)&&named(v))&&new Set(a.map(v=>v.id)).size===a.length)
 check(t.rows.length&&t.cols.length&&t.types.length&&t.types.every(x=>Number.isInteger(x.step)&&x.step>0&&x.step<=1000000),'请保留行、列和计数类型，步长为 1 至 1000000 的整数')
 check(t.types.every(x=>!x.begin||typeof x.begin==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x.begin)))
 t.plugins.forEach(pluginOK);for(let r of t.rules)check(list(r.rows)&&list(r.cols)&&list(r.types)&&(r.cells==null||Array.isArray(r.cells)&&r.cells.every(v=>typeof v==='string'&&v.split('/').length===2&&v.split('/').every(idOK))))
 for(let p of t.plugins)check(!p.displayCols||list(p.displayCols))
 }else{
 check(/^\d{4}-\d\d-\d\d$/.test(e.day)&&idOK(e.r)&&idOK(e.c))
 if(e.kind==='count')check(idOK(e.type)&&Number.isInteger(e.value)&&Math.abs(e.value)<=1000000)
 else check(e.kind==='note'&&idOK(e.item)&&idOK(e.plugin)&&Array.isArray(e.values)&&e.values.every(x=>typeof x==='string'))
 }}
const originalTypes=new WeakMap()
function rebuild(){
 templates=new Map([[seed.id,seed]]);entries=new Map();deltas=[]
 const ordered=[...events.values()].sort((a,b)=>a.n-b.n||(a.id<b.id?-1:1))
 bin=new Map();recycled=new Map();purged=new Set()
 const reverted=new Map()
 for(const e of ordered){
  if(e.kind==='untrash'){
   if(!reverted.has(e.book))reverted.set(e.book,new Set())
   for(const id of e.targets)reverted.get(e.book).add(id)
  }
  if(e.kind==='purge')purged.add(e.book)
 }
 for(let e of ordered){
 if(e.kind==='trash'&&!reverted.get(e.book)?.has(e.id))recycled.set(e.book,e)
 if(e.kind==='template')templates.set(e.book,e.data)
 if(e.kind==='note'){originalTypes.set(e,templates.get(e.book)?.types);entries.set(e.item,e)}
 if(e.kind==='count')deltas.push(e)}
 for(const id of purged)templates.delete(id)
 for(const id of recycled.keys())if(templates.has(id)){
  bin.set(id,templates.get(id));templates.delete(id)
 }
 book=templates.get(tid)||templates.values().next().value||null
 tid=book?.id||''
 localStorage.book=tid
 undo=undo.filter(e=>templates.has(e.book))
}
let queue=Promise.resolve()
function merge(batch,expected){
 const work=queue.then(async()=>{
 if(expected!=null)check(expected===revision,'操作期间记录已变化，请重新确认')
 check(Array.isArray(batch))
 const fresh=new Map()
 for(let e of batch){valid(e);let old=events.get(e.id)||fresh.get(e.id);if(old)check(JSON.stringify(e)===JSON.stringify(old),'发现冲突的记录编号，已停止合并');else fresh.set(e.id,e)}
 if(!fresh.size)return 0
 // Suppress replay from older backups and offline peers before committing.
 const discard=barriers([...fresh.values()].some(lifecycle)?[...events.values(),...fresh.values()]:[...events.values()].filter(lifecycle))
 const deletes=[]
 for(const e of fresh.values())if(discard(e))fresh.delete(e.id)
 if(!fresh.size)return 0
 if([...fresh.values()].some(e=>e.kind==='wipe'||e.kind==='purge')){
  for(const e of events.values())if(discard(e))deletes.push(e.id)
 }
 await new Promise((resolve,reject)=>{
 let tx=db.transaction('ops','readwrite'),st=tx.objectStore('ops')
 tx.oncomplete=resolve;tx.onabort=()=>reject(Error('本机保存失败，请检查存储空间'))
 try{
  for(const id of deletes)st.delete(id)
  for(let e of fresh.values())st.add(e)
 }catch(err){tx.abort();reject(err)}
 })
 revision++
 for(const id of deletes)events.delete(id)
 for(const e of fresh.values())if(lifecycle(e)){
  undo=undo.filter(u=>u.book!==e.book)
  if(dialog.open&&e.book===tid&&!$('#status')&&!$('#camera')&&!$('#confirmTitle'))closePanel()
 }
 for(let e of fresh.values()){events.set(e.id,e);clock=Math.max(clock,e.n)}
 if(fresh.size===1&&fresh.values().next().value.kind==='count')deltas.push(fresh.values().next().value)
 else rebuild()
 render();return fresh.size})
 queue=work.catch(()=>{});return work
}
async function add(obj,expected){
 let e={book:tid,day:date,...obj,id:uid(),n:++clock,at:Date.now()}
 await merge([e],expected);return e
}
function boot(){
 let req=indexedDB.open('GridNote',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('ops',{keyPath:'id'})
 req.onerror=()=>$('main').textContent='无法读取本机数据库，请重启应用，勿清除数据。'
 req.onsuccess=()=>{db=req.result;let q=db.transaction('ops').objectStore('ops').getAll()
 q.onerror=req.onerror;q.onsuccess=()=>{for(let e of q.result){events.set(e.id,e);clock=Math.max(clock,e.n)}rebuild();render();initSync()}}
}
const matches=(a,x)=>!a.length||a.includes(x)

// Project immutable events onto the selected template. Never rewrite legacy notes.
const teacher=p=>p.id==='teacher'
const mode=p=>p.mode??(teacher(p)?'qty':'none')
const begins=x=>x.begin??({t0:'06:00',t1:'18:00'}[x.id]||'')
function classify(time,types=book.types){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return ''
 const ordered=types.filter(begins).sort((a,b)=>begins(a).localeCompare(begins(b)))
 return (ordered.filter(x=>begins(x)<=time).pop()||ordered.pop())?.id||''
}
function timing(e,p,time){
 const original=originalTypes.get(e)||book.types
 const autoThen=classify(time,original)
 const previous=e.category??(p.auto===false?'':autoThen)
 const suggested=classify(time)
 const legacy=e.timing==null
 const inferred=legacy&&!!autoThen&&autoThen===previous
 const automatic=p.auto!==false&&(e.timing==='auto'||inferred&&!book.freezeOld)
 const missing=previous&&!by(book.types,previous)
 const legacyDiff=!!(p.auto!==false&&inferred&&!missing&&suggested&&suggested!==previous&&p.categorize!==false)
 const type=p.categorize===false?'':(automatic&&!missing&&suggested?suggested:previous)
 return {type,automatic,legacyDiff,previous,suggested}
}
function project(e,p){
 const m=mode(p),values=e.values
 const time=values[p.fields.findIndex(f=>f.type==='时间')]
 const classification=timing(e,p,time)
 let value=0
 if(m==='qty')value=e.qty??1
 if(m==='one')value=1
 if(m==='field')value=Number(values[p.index])||0
 if(m==='formula'&&p.formula)value=calc(p.formula,values)
 return {...e,...classification,value:Number.isFinite(value)?value:0,active:m!=='none',group:p.categorize!==false,ruleOn:p.includeRules!==false}
}
function totals(from,to){
 const items=[],notes=[],hidden=[]
 const inRange=e=>e.book===tid&&e.day>=from&&e.day<=to
 const rowIds=new Set(book.rows.map(x=>x.id)),colIds=new Set(book.cols.map(x=>x.id)),types=new Set(book.types.map(x=>x.id))
 const reason=e=>!rowIds.has(e.r)?'行已隐藏':!colIds.has(e.c)?'列已隐藏':e.type&&!types.has(e.type)?'类型已隐藏':''
 for(const e of deltas)if(inRange(e)){
  const why=reason(e)
  if(why)hidden.push({...e,why});else items.push(e)
 }
 for(const e of entries.values())if(inRange(e)&&!e.deleted){
  const p=by(book.plugins,e.plugin)
  const n=p?project(e,p):e
  const why=reason(n)||(!p?'插件已隐藏':!p.on?'插件已关闭':!applies(p,e.r,e.c)?'超出插件范围':'')
  if(why)hidden.push({...n,why})
  else{notes.push(n);if(n.active)items.push(n)}
 }
 return summarize(items,notes,hidden)
}
function summarize(items,notes,hidden){
 const sums=new Map()
 for(let e of items)for(let k of ['',e.r+'/', '/'+e.c,e.r+'/'+e.c,'#'+e.type,e.r+'/'+e.c+'#'+e.type])sums.set(k,(sums.get(k)||0)+e.value)
 const sum=(k='')=>sums.get(k)||0
 const rule=r=>items.reduce((s,e)=>s+(e.ruleOn!==false&&(r.cells?.length?r.cells.includes(e.r+'/'+e.c):matches(r.rows,e.r)&&matches(r.cols,e.c))&&matches(r.types,e.type)?e.value:0),0)
 return {sum,notes,items,rule,hidden}
}
function card(label,num,i){return '<div class="card"'+(label==='区间合计'||label==='当页合计'?' data-a="detail" role="button" tabindex="0"':'')+'><small>'+(i==null?'':'<span class="dot" style="'+color(i)+'"></span>')+esc(label)+'</small><b>'+esc(num)+'</b></div>'}

function cards(t){
 return '<div class="cards">'+card(tab?'区间合计':'当页合计',t.sum())+book.types.map((x,i)=>card(x.name,t.sum('#'+x.id),i)).join('')+
 (t.items.some(e=>!e.type)?card('未分类',t.sum('#')):'')+
 card('记录条数',t.notes.filter(e=>by(book.plugins,e.plugin).showCount!==false).length)+book.rules.map(r=>card(r.name,t.rule(r))).join('')+'</div>'+
 (t.hidden.length?btn('hidden',t.hidden.length+' 条历史数据未参与统计 · 查看与恢复','link'):'')
}
function labelNote(n){
 return n.values.filter(Boolean).join(' · ')+(n.active?' · '+(n.type?nameOf(book.types,n.type):'未分类')+' ×'+n.value:'')
}
function historyName(key,id){
 const current=by(book[key],id)
 if(current)return current.name
 for(const e of [...events.values()].reverse())if(e.book===tid&&e.kind==='template'){
  let v=by(e.data[key],id);if(v)return v.name
 }
 return by(seed[key],id)?.name||id
}
function describe(e){
 return [e.day,historyName('rows',e.r),historyName('cols',e.c),e.type?historyName('types',e.type):'未分类',e.values?.join(' · '),e.value??e.qty].filter(v=>v!=null).join(' / ')
}
document.addEventListener('keydown',e=>{if(e.target.matches('.card[data-a]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}})
function breakdown(r,c,hidden=false){
 let t=tab?totals(start,end):totals(date,date)
 let data=hidden?t.hidden:t.items.filter(e=>(!r||r===e.r)&&(!c||c===e.c))
 panel(hidden?'隐藏数据':'合计明细',(hidden?'<p>恢复包含对应行、列、类型或插件的模板版本，或在插件页重新开启插件。恢复前请先备份。</p>'+btn('versions '+tid,'查看模板历史','outline'):'')+
 (data.map(e=>'<div class="line">'+esc((e.why?e.why+' · ':'')+describe(e))+'</div>').join('')||'<p>没有记录</p>'))
}
function people(t){
 const groups=new Map()
 for(const n of t.notes.filter(n=>n.plugin==='teacher')){
  const person=n.values[0]?.trim()||'未填写姓名'
  if(!groups.has(person))groups.set(person,[])
  groups.get(person).push(n)
 }
 return groups.size?'<section><h2>老师个人统计</h2>'+[...groups].map(([name,ns])=>{
  const sum=a=>a.reduce((v,n)=>v+n.value,0)
  return '<div class="line"><div class="spread"><b>'+esc(name)+'</b>'+ns.length+' 条 · '+sum(ns)+' 题</div><small>'+[...book.types,{id:'',name:'未分类'}].map(x=>esc(x.name)+' '+sum(ns.filter(n=>n.type===x.id))).join(' · ')+'</small></div>'
 }).join('')+'</section>':''
}
const applies=(p,r,c)=>matches(p.rows,r)&&matches(p.cols,c)
function cell(t,r,c){
 let ps=book.plugins.filter(p=>p.on&&applies(p,r,c)),notes=t.notes.filter(e=>e.r===r&&e.c===c&&ps.some(p=>p.id===e.plugin))
 let html=ps.length&&!ps.every(p=>p.keep)&&!t.items.some(e=>e.kind==='count'&&e.r===r&&e.c===c)?'':'<div class="counts">'+book.types.map((x,i)=>{
 let a='count '+r+' '+c+' '+x.id+' '
 return '<div class="chip" style="'+color(i)+'" title="'+esc(x.name)+'">'+btn(a+'-1','−')+'<button data-a="'+a+'1"><b>'+t.sum(r+'/'+c+'#'+x.id)+'</b><span>+'+x.step+'</span></button></div>'}).join('')+'</div>'
 if(ps.length)html+='<div class="entries">'+notes.slice(0,2).map(e=>btn('edit '+e.item,labelNote(e),'entry')).join('')+(notes.length>2?btn('more '+r+' '+c,'查看全部 '+notes.length+' 条','link'):'')+ps.map(p=>btn('note '+r+' '+c+' '+p.id,'＋ '+(ps.length===1?'添加':p.name),'link')).join('')+'</div>'
 return html
}
function table(t){
 return '<div class="sheet"><table><thead><tr><th>项目</th>'+book.cols.map(c=>'<th>'+esc(c.name)+'</th>').join('')+'<th>合计</th></tr></thead><tbody>'+book.rows.map(r=>'<tr><th>'+esc(r.name)+'</th>'+book.cols.map(c=>'<td>'+(tab?t.sum(r.id+'/'+c.id):cell(t,r.id,c.id))+'</td>').join('')+'<td>'+btn('detail '+r.id,t.sum(r.id+'/'),'link')+'</td></tr>').join('')+'</tbody><tfoot><tr><th>合计</th>'+book.cols.map(c=>'<th>'+btn('detail - '+c.id,t.sum('/'+c.id),'link')+'</th>').join('')+'<th>'+btn('detail',t.sum(),'link')+'</th></tr></tfoot></table></div>'
}
let report='summary',ledgerView,oldest=false,dayPage=0,entryPage=0
const reportRange=()=>totals(start,end)
const groupByDay=rows=>{
 const grouped=new Map()
 for(const e of rows){if(!grouped.has(e.day))grouped.set(e.day,[]);grouped.get(e.day).push(e)}
 return grouped
}
function dailyRows(t,offset=0,limit=36600){
 const groups=groupByDay(t.items),rows=[]
 let d=shift(start,offset)
 for(let i=0;d<=end&&i<limit;i++){
  const sub=summarize(groups.get(d)||[],[],[])
  rows.push([d,sub.sum(),...book.types.map(x=>sub.sum('#'+x.id)),sub.sum('#'),...book.rules.map(r=>sub.rule(r))])
  if(d===end)break
  d=shift(d,1)
 }
 return rows
}
const dailyTitles=()=>['日期','合计',...book.types.map(x=>x.name),'未分类',...book.rules.map(x=>x.name)]
function grid(headers,rows,cell=esc){
 return '<div class="sheet report"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>'<td>'+cell(v,i)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function pager(a,n,more){
 return '<div class="row">'+(n?btn(a+' -1','上一页','outline'):'')+(more?btn(a+' 1','下一页','outline'):'')+'</div>'
}
function daily(t){
 let rows=dailyRows(t,dayPage*62,63)
 if(!rows.length&&dayPage){dayPage=0;rows=dailyRows(t,0,63)}
 return '<div class="spread space"><p>点击日期查看当天表格 · 未记录的日期显示 0</p>'+btn('dayCSV','导出逐日汇总','outline')+'</div>'+grid(dailyTitles(),rows.slice(0,62),(v,i)=>i?esc(v):btn('dayDetail '+v,v,'link'))+pager('days',dayPage,rows.length>62)
}
function dayDetail(d){
 const t=totals(d,d)
 const headers=['项目',...book.cols.map(c=>c.name),'合计']
 const rows=book.rows.map(r=>[r.name,...book.cols.map(c=>t.sum(r.id+'/'+c.id)),t.sum(r.id+'/')])
 rows.push(['合计',...book.cols.map(c=>t.sum('/'+c.id)),t.sum()])
 panel(d+' · 当日表格','<p>'+book.types.map(x=>esc(x.name)+' '+t.sum('#'+x.id)).join('　')+'</p>'+grid(headers,rows)+book.rules.map(r=>'<p>'+esc(r.name)+'　'+t.rule(r)+'</p>').join('')+'<div class="row space">'+btn('dayDetail '+shift(d,-1),'前一天','outline')+btn('dayDetail '+shift(d,1),'后一天','outline')+btn('openDay '+d,'打开记录','primary')+'</div>')
}
// Session-only choices. Missing results never change a user's selection.
const pluginChoices=new Map(),filters=new Map()
const scope=p=>tid+'/'+p.id
function activePlugin(){
 if(!pluginChoices.has(tid)){
  const first=book.plugins.find(p=>p.on&&teacher(p))||book.plugins.find(p=>p.on)
  if(first)pluginChoices.set(tid,first.id)
 }
 return book.plugins.find(p=>p.id===pluginChoices.get(tid)&&p.on)
}
function ledgerCols(p){
 const ti=p.fields.findIndex(f=>f.type==='时间')
 const initial=teacher(p)?['date','f'+ti,'f0','col']:['date','row','col',...p.fields.map((f,i)=>'f'+i)]
 const options=[['date','日期',e=>e.day],...[...p.fields.keys()].sort((a,b)=>Number(b===ti)-Number(a===ti)).map(i=>['f'+i,teacher(p)&&i===0?'求助老师':p.fields[i].name,e=>e.values[i]||'']),['col',teacher(p)?'求助题目':'列',e=>nameOf(book.cols,e.c)],['row','行',e=>nameOf(book.rows,e.r)],['type','时段',e=>e.type?nameOf(book.types,e.type):'未分类'],['qty','计入合计',e=>e.value]]
 const ids=p.displayCols??initial
 const visible=ids.map(k=>options.find(x=>x[0]===k)).filter(Boolean)
 return {options,visible,ti}
}
function ledgerData(t,p){
 const {visible,ti}=ledgerCols(p)
 const lines=t.notes.filter(n=>n.plugin===p.id)
 const ledgerFilter=filters.get(scope(p))||''
 const names=[...new Set([ledgerFilter,...lines.map(n=>n.values[0])].filter(Boolean))]
 const list=lines.filter(n=>!ledgerFilter||n.values[0]===ledgerFilter)
 const key=n=>n.day+' '+(n.values[ti]||'')
 list.sort((a,b)=>(oldest?1:-1)*(key(a).localeCompare(key(b))||a.at-b.at||a.id.localeCompare(b.id)))
 return {names,ledgerFilter,headers:visible.map(c=>c[1]),rows:list.map(n=>visible.map(c=>c[2](n)))}
}
function ledger(t){
 const p=activePlugin()
 const chooser='<select aria-label="明细插件" id="ledgerPlugin">'+(p?'':opt('','原插件不可用，请选择',true))+book.plugins.filter(x=>x.on).map(x=>opt(x.id,x.name,x===p)).join('')+'</select>'
 if(!p)return '<section>'+chooser+'<p>请开启原插件或选择其他插件后再导出。</p></section>'
 const {headers,rows,names,ledgerFilter}=ledgerView=ledgerData(t,p)
 const columns=btn('columns','选择显示列','outline')
 if(!headers.length)return '<section>'+chooser+columns+'<p>原显示列不可用，请重新选择。</p></section>'
 if(entryPage*100>=rows.length)entryPage=0
 const allLabel=teacher(p)?'全部老师':'全部记录'
 const filter='<select aria-label="筛选记录" id="filterName">'+opt('',allLabel,!ledgerFilter)+names.map(n=>opt(n,n,n===ledgerFilter)).join('')+'</select>'
 return '<div class="row space">'+chooser+filter+(ledgerFilter?btn('clearFilter','清除筛选','link'):'')+
 btn('order',oldest?'最早在前':'最新在前','outline')+columns+btn('ledgerCSV','导出当前明细（'+rows.length+' 条）','primary')+'</div>'+
 '<p class="wrap">当前筛选　'+esc(ledgerFilter||allLabel)+' · 共 '+rows.length+' 条'+(rows.length>100?' · 导出包含所有匹配页':'')+'</p>'+
 grid(headers,rows.slice(entryPage*100,entryPage*100+100))+
 (rows.length?pager('entries',entryPage,rows.length>100*(entryPage+1)):'<p>当前日期范围内暂无匹配记录，导出仅含表头。</p>')
}
function configureColumns(){
 openEditor()
 const p=activePlugin(),{options,visible}=ledgerCols(p)
 editId=p.id
 panel('选择显示列','<p>只影响当前模板的明细表和导出，取消勾选不会删除记录。</p>'+options.map(([id,name])=>'<label><input class="visibleCol" type="checkbox" value="'+id+'" '+(visible.some(x=>x[0]===id)?'checked':'')+'> '+esc(name)+'</label>').join(''),'saveColumns')
}
function legacyChanges(t){
 return t.notes.filter(n=>n.legacyDiff)
}
function legacyPanel(){
 const changes=legacyChanges(reportRange())
 panel('旧记录时段复核','<p>旧版没有标记手选操作。下表显示按填写时规则推断为自动、且时段会变化的记录。点击条目可手动固定，或在模板编辑中保留旧时段。</p>'+changes.map(n=>btn('edit '+n.item,n.day+' '+n.values.join(' ')+' · '+nameOf(book.types,n.previous)+' → '+nameOf(book.types,n.suggested),'entry')).join(''))
}
function sectionNav(t){
 const changes=legacyChanges(t)
 return '<div class="row space">'+[['summary','区间汇总'],['daily','逐日汇总'],['ledger','记录明细']].map(([k,v])=>btn('report '+k,v,k===report?'primary':'outline')).join('')+(changes.length?btn('review','复核 '+changes.length+' 条旧时段','link'):'')+'</div>'
}
function selectCells(r){
 return '<label><input type="checkbox" id="exact" '+(r.cells?.length?'checked':'')+'> 指定单元格求和</label><div id="matrix" '+(r.cells?.length?'':'hidden')+'><p>只加选中的格子。横向滚动可查看其他列。</p>'+grid(['项目',...book.cols.map(c=>c.name)],book.rows.map(row=>[row.name,...book.cols.map(c=>row.id+'/'+c.id)]),(v,i)=>i?'<input class="cellPick" type="checkbox" value="'+v+'" '+(r.cells?.includes(v)?'checked':'')+'>':esc(v))+'</div>'
}
function ruleList(){
 panel('模板求和 · '+book.name,btn('rule','＋ 自定义求和','primary')+book.rules.map(r=>'<div class="line spread">'+esc(r.name)+btn('rule '+r.id,'编辑','link')+'</div>').join(''))
}


function render(){
 ledgerView=null
 let old=$('.sheet'),sx=old?.scrollLeft||0,sy=old?.scrollTop||0
 $('nav').innerHTML=['记录','统计','模板','插件'].map((x,i)=>btn('tab '+i,x,i===tab?'on':'')).join('')
 let html='<div class="spread"><select class="big" id="book">'+[...templates.values()].map(b=>opt(b.id,b.name,b.id===tid)).join('')+'</select>'
 if(!tab)html+='<div class="row date">'+btn('page -1','‹')+'<input type="date" id="day" value="'+date+'">'+btn('page 1','›')+btn('today','今天','link')+'</div>'
 if(tab===1)html+='<div class="row">'+btn('month','当月','link')+btn('week','近七天','link')+'<input id="start" type="date" value="'+start+'"> 至 <input type="date" id="end" value="'+end+'"></div>'
 if(tab===2||!book)html+='<div class="row">'+btn('bin','回收站（'+bin.size+'）','outline')+btn('new','＋ 新建模板','primary')+'</div>'
 if(tab===3)html+='<div class="row">'+btn('importPlugin','导入插件','outline')+btn('plugin','＋ 创建插件','primary')+'</div>'
 html+='</div>'
 if(!book){
  $('main').innerHTML='<div class="row">'+btn('bin','回收站（'+bin.size+'）','outline')+btn('new','＋ 新建模板','primary')+'</div><section><h2>暂无模板</h2><p>可以新建模板，或从回收站恢复。</p></section>'
  return
 }
 if(tab<2){
 let t=tab?totals(start,end):totals(date,date)
 if(tab)html+=sectionNav(t)
 if(tab&&report!=='summary')html+=report==='daily'?daily(t):ledger(t)
 else{
 html+=cards(t)+table(t)
 html+='<div class="spread space"><p>点击行列合计查看明细'+(tab?'':' · 点击彩色数字增加，点击 − 扣减')+'</p><div class="row">'+(tab?btn('rule','＋ 自定义求和','outline')+btn('csv','导出 CSV','primary'):btn('undo','↶ 撤销计数','outline')+btn('log','操作记录','outline'))+'</div></div>'
 if(tab)html+=people(t)+stats(t)
 }
 }else if(tab===2)html+=[...templates.values()].map(t=>'<section class="spread"><div><h3>'+esc(t.name)+'</h3><p>'+t.rows.length+' 行 · '+t.cols.length+' 列 · 每页 '+t.step+' 天</p></div><div class="row">'+btn('use '+t.id,'打开','link')+btn('copy '+t.id,'复制')+btn('ruleList '+t.id,'自定义求和','link')+btn('versions '+t.id,'历史')+btn('template '+t.id,'编辑','outline')+btn('wipe '+t.id,'清空数据','danger')+btn('trash '+t.id,'删除模板','danger')+'</div></section>').join('')
 else html+='<section><h2>多条目插件</h2><p>仅作用于当前模板。关闭后保留数据，重新开启即可查看。</p>'+book.plugins.map(p=>'<div class="line"><div class="spread"><b>'+esc(p.name)+'</b><label><input type="checkbox" data-toggle="'+p.id+'" '+(p.on?'checked':'')+'> '+(p.on?'已开启':'已关闭')+'</label></div><p>'+esc(p.fields.map(x=>x.name).join(' · '))+'</p><div class="row">'+btn('plugin '+p.id,'配置','link')+btn('code '+p.id,'插件代码')+btn('export '+p.id,'导出')+'</div></div>').join('')+'</section>'
 $('main').innerHTML=html
 if($('.sheet')){$('.sheet').scrollLeft=sx;$('.sheet').scrollTop=sy}
}
function stats(t){
 return '<section><h2>项目分布</h2>'+book.rows.map(r=>'<div class="line"><div class="spread">'+esc(r.name)+'<b>'+t.sum(r.id+'/')+'</b></div><progress value="'+Math.max(0,t.sum(r.id+'/'))+'" max="'+Math.max(1,t.sum())+'"></progress></div>').join('')+'</section><section><h2>自定义求和</h2>'+ (book.rules.map(r=>'<div class="spread line">'+esc(r.name)+'<b>'+t.rule(r)+'</b>'+btn('rule '+r.id,'编辑','link')+'</div>').join('')||'<p>选择要相加的行、列和计数类型，结果会显示在顶部。</p>')+'</section><section><h2>多条目统计</h2>'+book.plugins.filter(p=>p.on).map(p=>{let n=t.notes.filter(e=>e.plugin===p.id);return '<div class="spread line">'+esc(p.name)+'<b>'+(p.showCount===false?'':n.length+' 条')+(p.formula?' · 计算合计 '+n.reduce((s,e)=>s+calc(p.formula,e.values),0):'')+'</b></div>'}).join('')+'</section>'
}
let draft,editId,current,base
const clone=o=>JSON.parse(JSON.stringify(o))
function openEditor(){base=book;draft=clone(book)}
function checkBase(){check(base?templates.get(base.id)===base:!book,'同步期间模板发生变化，请重新打开编辑')}
async function saveTemplate(t){checkBase();await add({book:t.id,kind:'template',data:t});tid=t.id;localStorage.book=tid;rebuild();closePanel();render();toast('模板已保存')}
const input=(label,id,value,type='text')=>'<label>'+esc(label)+'<input type="'+type+'" id="'+id+'" value="'+esc(value)+'"></label>'
const keys=['rows','cols','types'],labels=['行','列','计数类型']
function checks(x,types=false){return keys.slice(0,types?3:2).map((k,i)=>'<h3>'+labels[i]+' · 不选表示全部</h3><div class="row checks">'+book[k].map(v=>'<label><input type="checkbox" class="'+k+'" value="'+v.id+'" '+(x[k]?.includes(v.id)?'checked':'')+'>'+esc(v.name)+'</label>').join('')+'</div>').join('')}
const chosen=k=>all('.'+k+':checked').map(x=>x.value)
function editRow(k,v){
 return '<div class="edit" data-id="'+v.id+'"><input placeholder="名称" value="'+esc(v.name)+'">'+(k==='types'?'<input title="步长" type="number" value="'+v.step+'"><input type="time" title="时段起点" value="'+esc(begins(v))+'">':'')+btn('remove','×','danger')+'</div>'
}
function template(id,copy){
 base=templates.get(id)||book;draft=clone(base||seed)
 if(copy||!id){draft.id=uid();draft.name=copy?base.name+' 副本':'新模板'}
 if(!copy&&!id){draft.rows=[{name:'项目一',id:uid()}];draft.cols=[{name:'分类一',id:uid()}];draft.plugins=[];draft.rules=[];draft.types=[{id:uid(),name:'数量',step:1,begin:''}];draft.step=1;draft.freezeOld=false}
 panel('编辑模板',input('模板名称','title',draft.name)+'<label><input id="freezeOld" type="checkbox" '+(draft.freezeOld?'checked':'')+'> 保留旧版记录原时段</label><p>默认按新时间重新分类旧版中与当时自动结果一致的记录。手动指定的新版记录保持不变。</p><label>每次翻页<select id="step">'+[1,7,14,30].map(n=>opt(n,n+' 天',draft.step===n)).join('')+'</select><p>改名沿用原数据。已有记录、插件或公式引用的项目不能直接移除。</p>'+keys.map((k,i)=>'<h3>'+labels[i]+(i===2?' · 步长 · 开始时间（至下一时段，可跨夜）':'')+'</h3><div id="'+k+'">'+draft[k].map(v=>editRow(k,v)).join('')+'</div>'+btn('append '+k,'＋ 添加'+labels[i],'link')).join(''),'saveTemplate')
}
function readTemplate(){
 draft.freezeOld=$('#freezeOld').checked;draft.name=$('#title').value.trim();draft.step=+$('#step').value
 for(let k of keys){
 let arr=all('#'+k+' .edit').map(el=>({id:el.dataset.id,name:el.children[0].value.trim(),...(k==='types'?{step:+el.children[1].value,begin:el.children[2].value}:{})}))
 check(arr.length&&arr.every(named)&&new Set(arr.map(x=>x.name)).size===arr.length,'请检查空白或重名项目')
 for(let v of draft[k])if(!by(arr,v.id)){
 let key={rows:'r',cols:'c',types:'type'}[k]
 check(![...events.values()].some(e=>e.book===draft.id&&e[key]===v.id)&&![...draft.plugins,...draft.rules].some(p=>p[k]?.includes(v.id)||p.cells?.some(pair=>pair.split('/').includes(v.id))),v.name+' 已有记录或被引用，请保留或复制模板后再编辑')}
 if(k==='types'){const times=arr.map(begins).filter(Boolean);check(new Set(times).size===times.length,'开始时间不能重复')}
 draft[k]=arr}
 return saveTemplate(draft)
}
function rule(id){
 openEditor();editId=id;let r=by(book.rules,id)||{}
 if(id&&(keys.some(k=>r[k].some(v=>!by(book[k],v)))||r.cells?.some(pair=>pair.split('/').some((v,i)=>!by(book[keys[i]],v))))){
  panel('求和条件已失效','<p>原条件包含当前模板没有的行、列或类型。请先恢复原配置，或删除后重新建立规则。</p>'+btn('dropRule','删除统计','danger'));return
 }
 panel('自定义求和',input('统计名称','title',r.name)+selectCells(r)+'<div id="broad" '+(r.cells?.length?'hidden':'')+'>'+checks(r)+'</div><h3>计数类型 · 不选表示全部</h3><div class="row checks">'+book.types.map(v=>'<label><input type="checkbox" class="types" value="'+v.id+'" '+(r.types?.includes(v.id)?'checked':'')+'>'+esc(v.name)+'</label>').join('')+'</div>'+(id?btn('dropRule','删除统计','danger'):''),'saveRule')
}
function upsert(a,v){let i=a.findIndex(x=>x.id===v.id);if(i<0)a.push(v);else a[i]=v}
function field(f){return '<div class="line field"><div class="edit"><input placeholder="字段名称" value="'+esc(f.name)+'"><select>'+fields.map(t=>opt(t,t,t===f.type)).join('')+'</select>'+btn('remove','×','danger')+'</div><div class="row"><span><input type="checkbox" '+(f.required?'checked':'')+'>必填</span><input class="grow" placeholder="选择项，用逗号分隔" value="'+esc(f.options)+'"></div></div>'}

function pluginSettings(p){
 const flags=[['categorize','参与分类统计'],['auto','根据第一个时间字段自动分类'],['includeRules','参与自定义求和'],['showCount','计入记录条数']]
 return '<h3>统计设置</h3><label>参与表格合计的方式<select id="mode">'+
 Object.entries({none:'不参与合计',qty:'每次填写数量（默认 1）',one:'每条固定 1',field:'取指定数字字段',formula:'取下方计算公式结果'}).map(([k,v])=>opt(k,v,mode(p)===k)).join('')+
 '</select></label>'+input('指定数字字段序号（选择取字段时填写，从 1 开始）','index',(p.index??0)+1,'number')+
 flags.map(([k,v])=>'<label><input type="checkbox" id="'+k+'" '+(p[k]===false?'':'checked')+'> '+v+'</label>').join('')
}
function plugin(id){
 openEditor();editId=id
 let p=by(book.plugins,id)||{fields:[{name:'内容',type:'文本',required:true},{name:'时间',type:'时间'}]}
 panel('配置多条目插件',input('插件名称','title',p.name)+checks(p)+pluginSettings(p)+'<label><input id="keep" type="checkbox" '+(p.keep?'checked':'')+'> 同时保留计数按钮</label><h3>记录字段</h3><div id="fields">'+p.fields.map(field).join('')+'</div>'+btn('field','＋ 增加字段','link')+input('可选计算代码 · 如 $1 $2 + 表示前两项相加','formula',p.formula),'savePlugin')
}
function calc(code,values){
 check(typeof code==='string'&&code.length<512,'计算代码过长')
 let s=[]
 for(let token of code.trim().split(/\s+/)){
 if(/^\$[1-9]\d*$/.test(token))s.push(Number(values[+token.slice(1)-1])||0)
 else if(/^-?\d+(\.\d+)?$/.test(token))s.push(+token)
 else{check(s.length>=2&&['+','-','*','/','min','max'].includes(token),'计算代码支持字段 $1、数字和 + - * / min max，使用后缀写法')
 let b=s.pop(),a=s.pop();s.push(({'+':a+b,'-':a-b,'*':a*b,'/':b?a/b:0,min:Math.min(a,b),max:Math.max(a,b)})[token])}}
 check(s.length===1,'计算代码须得到一个结果');return Number.isFinite(s[0])?s[0]:0
}
function setPlugin(p){
 if(p.mode==='formula')check(p.formula,'请填写计算公式')
 if(p.mode==='field')check(p.fields?.[p.index]?.type==='数字','指定序号必须对应数字字段')

 pluginOK(p)
 let old=by(book.plugins,editId)
 if(old&&[...entries.values()].some(e=>e.book===tid&&e.plugin===editId))check(old.fields.every((f,i)=>p.fields[i]?.name===f.name&&p.fields[i]?.type===f.type),'已有记录，只能在原字段后追加新字段')
 check(p.rows.every(i=>by(book.rows,i))&&p.cols.every(i=>by(book.cols,i)),'插件使用了其他模板的行列编号，请修改 rows 和 cols，空数组表示全部')
 p.id=editId||uid()
 if(old?.displayCols&&!p.displayCols)p.displayCols=old.displayCols;upsert(draft.plugins,p);return saveTemplate(draft)
}
function code(id,p){
 openEditor();editId=id
 panel('插件代码 · JSON','<p class="space">声明字段、适用范围和计算逻辑。formula 按字段序号取值，例如 $1 2 *。不执行外部脚本。</p><label><textarea id="json" style="height:46vh">'+esc(JSON.stringify(p||by(book.plugins,id),null,2))+'</textarea></label>','saveCode')
}
function note(r,c,pid,e){
 openEditor();let p=by(book.plugins,pid);check(p?.on,'请先开启对应插件')
 current={r,c,p,e,day:e?.day||date}
 let html='<p>'+esc(nameOf(book.rows,r)+' / '+nameOf(book.cols,c)+' · '+current.day)+'</p>'
 html+=p.fields.map((f,i)=>{
 let t=f.type,v=e?.values[i]??(t==='时间'?new Date().toTimeString().slice(0,5):t==='日期'?date:'')
 if(t==='文本'&&i===0&&(teacher(p)||f.name==='老师姓名')){
  return '<label>'+esc(f.name)+(f.required?' *':'')+'<input id="teacherName" class="val" autocomplete="off" value="'+esc(v)+'"></label><div id="recentNames" aria-label="最近使用的老师姓名"></div>'
 }
 let hints=[...new Set([...entries.values()].filter(n=>!n.deleted&&n.book===tid&&n.plugin===pid).map(n=>n.values[i]).filter(Boolean))].slice(-40)
 return '<label>'+esc(f.name)+(f.required?' *':'')+(t==='多行'?'<textarea class="val">'+esc(v)+'</textarea>':t==='选择'?'<select class="val">'+opt('','请选择',!v)+[...new Set([...(v?[v]:[]),...f.options.split(/[,，]/)])].map(x=>opt(x,x,x===v)).join('')+'</select>':'<input class="val" type="'+({时间:'time',数字:'number',日期:'date',勾选:'checkbox'}[t]||'text')+'" '+(t==='勾选'&&v==='是'?'checked':'')+' value="'+esc(v)+'" list="hint'+i+'">'+(t==='文本'?'<datalist id="hint'+i+'">'+hints.map(x=>opt(x,x)).join('')+'</datalist>':''))+'</label>'
 }).join('')

 if(mode(p)==='qty')html+=input(teacher(p)?'答疑题数':'数量','qty',e?.qty??1,'number')
 if(mode(p)!=='none'&&p.categorize!==false){
  const selected=e?project(e,p).type:''
  html+='<label>计数类型<select id="category">'+opt('','未分类',!selected)+book.types.map(x=>opt(x.id,x.name,x.id===selected)).join('')+'</select></label>'
 }
 if(mode(p)!=='none'&&p.categorize!==false&&p.auto!==false&&p.fields.some(f=>f.type==='时间'))html+='<label><input id="autoTime" type="checkbox" '+(!e||project(e,p).automatic?'checked':'')+'> 自动跟随模板时段（手动选择后固定）</label>'
 if(!e&&teacher(p))html+='<label><input type="checkbox" id="again"> 保存后继续添加同一老师</label>'
 panel((e?'编辑':'添加')+' · '+p.name,html+(e?btn('deleteNote','删除记录','danger'):''),'saveNote')
 const nameBox=$('#teacherName')
 if(nameBox){
  const row=$('#recentNames')
  const names=[...new Set([...entries.values()].reverse().filter(n=>!n.deleted&&n.book===tid&&n.plugin===pid).map(n=>n.values[0]?.trim()).filter(Boolean))].slice(0,40)
  function suggest(){
   const q=nameBox.value.trim().toLowerCase()
   row.textContent=''
   for(const name of names.filter(v=>v.toLowerCase().includes(q))){
    const b=document.createElement('button')
    b.type='button';b.textContent=name
    b.onmousedown=ev=>ev.preventDefault()
    b.onclick=()=>{nameBox.value=name;suggest();nameBox.blur()}
    row.appendChild(b)
   }
   row.scrollLeft=0
  }
  nameBox.oninput=suggest
  suggest()
 }
 const time=all('.val')[p.fields.findIndex(f=>f.type==='时间')]
 if(time&&$('#category')&&p.auto!==false){
  const auto=$('#autoTime')
  time.oninput=()=>{if(auto?.checked)$('#category').value=classify(time.value)}
  if(auto){auto.onchange=time.oninput;$('#category').onchange=()=>{auto.checked=false}}
  if(!e)time.oninput()
 }
}
async function saveNote(del){
 checkBase();let {r,c,p,e,day}=current
 if(e)check(entries.get(e.item)===e,'这条记录已更新，请重新打开')
 let values=all('.val').map(x=>x.type==='checkbox'?(x.checked?'是':'否'):x.value.trim())
 if(!del&&mode(p)==='field')check(values[p.index]!==''&&Number.isFinite(Number(values[p.index])),'请填写计入合计的数字字段')
 if(!del)check(values.some(Boolean)&&p.fields.every((f,i)=>!f.required||values[i]),'请填写内容及必填项')
 if(del&&!confirm('确定删除这条记录？'))return

 if(e&&values.length<e.values.length)values.push(...e.values.slice(values.length))
 const qty=$('#qty')?Number($('#qty').value):e?.qty
 if(!del&&$('#qty'))check(Number.isSafeInteger(qty)&&qty>0&&qty<=1000000,'请填写 1 至 1000000 的整数')
 const category=$('#category')?.value??e?.category
 const again=$('#again')?.checked
 await add({kind:'note',day,r,c,plugin:p.id,item:e?.item||uid(),values,deleted:del,qty,category,timing:$('#category')?($('#autoTime')?.checked?'auto':'manual'):e?.timing})
 closePanel()
 if(again){note(r,c,p.id);$('.val').value=values[0];$('.val').dispatchEvent(new Event('input'));$('#again').checked=true}

}
function download(name,str){
 if(mobile)return mobile.save(name,str)
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([str],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function csv(includeHidden=false){
 let t=totals(start,end),rows=[['日期','行','列','类型','计入合计','记录内容','状态','原始数值','插件']]
 for(let e of [...t.items.filter(v=>v.kind==='count'),...t.notes,...(includeHidden?t.hidden:[])])
  rows.push([e.day,historyName('rows',e.r),historyName('cols',e.c),e.type?historyName('types',e.type):'未分类',e.why?0:e.value,e.values?.join(' / ')||'',e.why||'当前',e.value??e.qty??'',e.plugin?historyName('plugins',e.plugin):''])
 writeCSV(rows,'记录')
}
function writeCSV(rows,label){
 download('GridNote-'+label+'-'+start+'.csv','\ufeff'+rows.map(row=>row.map(v=>'"'+(typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'))
}
function pick(fn){
 let f=document.createElement('input');f.type='file';f.onchange=async()=>{try{if(f.files[0])await fn(await f.files[0].text())}catch(e){error(e)}};f.click()
}
let secret=localStorage.secret||(localStorage.secret=uid()),host=localStorage.host||'',enabled=false,addresses='',busy=false,requestId='',state='仅本机',sentKey
function status(s){
 if($('#eventCount'))$('#eventCount').textContent=events.size
 state=s;$('#sync').textContent=enabled?(s.startsWith('已同步')?'● 已同步':'● 同步设置'):'设备同步'
 if($('#status'))$('#status').textContent=s+'  '+addresses
}
const encoder=new TextEncoder()
async function key(secret){
 check(/^[a-f0-9]{32}$/.test(secret),'配对码应为 32 位十六进制字符')
 return crypto.subtle.importKey('raw',Uint8Array.from(secret.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])
}
async function seal(obj,k=secret){
 let iv=crypto.getRandomValues(new Uint8Array(12)),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(k),encoder.encode(JSON.stringify(obj))))
 let s=String.fromCharCode(...iv);for(let i=0;i<ct.length;i+=16384)s+=String.fromCharCode(...ct.subarray(i,i+16384))
 return btoa(s)
}
async function unseal(s,k=secret){
 try{let raw=Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},await key(k),raw.slice(12))))}
 catch{throw Error('配对码不一致或文件已损坏')}
}
let known=new Set(),lastToken='',outgoing=[]
let ticket=null,request=null,stream=null,scanTimer,expiry
const localIP=ip=>{
 if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))return false
 const [a,b,...tail]=ip.split('.').map(Number)
 return ip.split('.').every(x=>String(Number(x))===x&&+x<=255)&&(a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===100&&b>=64&&b<=127)
}
function stopCamera(){
 clearTimeout(scanTimer)
 stream?.getTracks().forEach(track=>track.stop())
 stream=null
}
function cancelQR(){
 stopCamera();clearTimeout(expiry);ticket=null;request=null
}
dialog.addEventListener('cancel',cancelQR)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&stream){stopCamera();if($('#scanMsg'))$('#scanMsg').textContent='相机已暂停，点重新扫描继续。'}
})
function drawQR(){
 const box=$('#qrbox')
 if(!box||!enabled||!pc)return
 cancelQR()
 const ips=[...new Set(addresses.split(' / ').filter(localIP))]
 if(!ips.length){box.textContent='未发现局域网地址，请检查网络或手动配对。';return}
 box.innerHTML='<h3>用手机格记扫码</h3><p>仅向自己的手机展示。二维码两分钟内有效，扫描成功后失效。</p><select id="network">'+ips.map(ip=>opt(ip,ip,false)).join('')+'</select><canvas id="qr"></canvas><p>多个地址时请选择电脑连接热点或 Wi-Fi 的地址。</p>'
 const select=$('#network')
 function renderCode(){
  clearTimeout(expiry)
  ticket={key:uid(),until:Date.now()+120000}
  const code=qrcode(0,'M')
  code.addData('GridNote/1/'+select.value+'/'+ticket.key);code.make()
  const c=$('#qr'),n=code.getModuleCount(),g=c.getContext('2d')
  c.width=c.height=(n+8)*8
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#000'
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))g.fillRect((x+4)*8,(y+4)*8,8,8)
  expiry=setTimeout(()=>{ticket=null;box.innerHTML=btn('qr','已过期 · 重新生成','outline')},120000)
 }
 select.onchange=renderCode;renderCode()
}
async function acceptQR(id,data){
 const active=ticket
 if(!active||Date.now()>=active.until)return false
 const req=await unseal(data,active.key)
 check(ticket===active&&Date.now()<active.until&&enabled&&req.kind==='hello'&&idOK(req.nonce),'二维码已失效')
 ticket=null;clearTimeout(expiry)
 if($('#qrbox'))$('#qrbox').innerHTML='<p>已验证扫码请求，等待手机确认。</p>'+btn('qr','重新生成','outline')
 pc.postMessage(id+'|'+await seal({kind:'welcome',nonce:req.nonce,code:secret},active.key))
 return true
}
function scanner(){
 panel('扫描电脑配对码','<p id="scanMsg">请对准电脑格记中显示的二维码。</p><video muted playsinline id="camera"></video><div class="row">'+btn('scan','重新扫描','outline')+btn('imageQR','从图片识别','outline')+btn('manual','返回同步设置','link')+'</div>')
 mobile.scan()
}
function decodeFrame(source,w,h){
 const c=document.createElement('canvas'),scale=Math.min(1,1024/Math.max(w,h))
 c.width=Math.round(w*scale);c.height=Math.round(h*scale)
 const g=c.getContext('2d',{willReadFrequently:true})
 g.drawImage(source,0,0,c.width,c.height)
 return jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'})?.data
}
async function cameraReady(ok){
 const video=$('#camera')
 if(!video)return
 try{
 check(ok,'未允许相机访问。可从图片识别或手动配对。')
 const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false})
 if(video!==$('#camera')||document.hidden){media.getTracks().forEach(t=>t.stop());return}
 stream=media;video.srcObject=media;await video.play()
 function tick(){
  if(stream!==media)return
  try{
   const data=video.readyState>=2&&decodeFrame(video,video.videoWidth,video.videoHeight)
   if(data){scanText(data);return}
   scanTimer=setTimeout(tick,260)
  }catch(e){stopCamera();error(e)}
 }
 tick()
 }catch(e){if(video===$('#camera')){stopCamera();error(Error(ok?'相机无法启动，请检查权限或从图片识别。':e.message))}}
}
function imageQR(){
 stopCamera()
 const f=document.createElement('input');f.type='file';f.accept='image/*'
 f.onchange=async()=>{
  if(!f.files.length)return
  try{
   const image=await createImageBitmap(f.files[0])
   const result=decodeFrame(image,image.width,image.height);image.close()
   check(result,'图片中未找到二维码，请截取二维码区域后再试')
   await scanText(result)
  }catch(e){error(e)}
 }
 f.click()
}
async function scanText(data){
 stopCamera()
 try{
  const match=/^GridNote\/1\/([0-9.]+)\/([a-f0-9]{32})$/.exec(data)
  check(match&&localIP(match[1]),'请扫描格记电脑端的局域网配对二维码')
  panel('正在验证电脑','<p>正在连接 '+esc(match[1])+'，尚未发送记录。</p>'+btn('manual','取消','outline'))
  const req=request={host:match[1],key:match[2],nonce:uid()}
  const packet=await seal({kind:'hello',nonce:req.nonce},req.key)
  if(request===req)mobile.pair(req.host,packet)
 }catch(e){error(e)}
}
async function pairReply(data){
 const req=request
 if(!req)return
 try{
  check(data&&data!=='denied','无法验证电脑，请检查热点、地址、防火墙或重新生成二维码。')
  const reply=await unseal(data,req.key)
  check(reply.kind==='welcome'&&reply.nonce===req.nonce&&/^[a-f0-9]{32}$/.test(reply.code))
  if(req!==request)return
  panel('确认合并两端记录','<p>已验证电脑 '+esc(req.host)+'。请确认二维码来自你自己的电脑。两端的模板和记录将合并，删除操作也会同步。</p><p>请单独保存旧配对码。扫码更换配对码后，本机也会保留原码供导入旧备份。</p><div class="row space">'+btn('join','确认并同步','primary')+btn('manual','取消','outline')+'</div>')
  request={host:req.host,code:reply.code}
 }catch(e){request=null;error(e)}
}
function join(){
 check(request?.code,'请重新扫码')
 if(busy){error(Error('正在结束上次同步，请稍后再点确认'));return}
 const next=request
 if(next.code!==secret)localStorage.oldCodes=JSON.stringify([...new Set([...JSON.parse(localStorage.oldCodes||'[]'),secret])])
 stopSync();localStorage.host=host=next.host;localStorage.secret=secret=next.code
 localStorage.auto='yes';startSync();syncPanel()
}
async function readBackup(data,k){
 for(const code of [k,...JSON.parse(localStorage.oldCodes||'[]')]){
  try{return await unseal(data,code)}catch{}
 }
 throw Error('配对码不一致或文件已损坏')
}

function initSync(){
 if(pc)pc.addEventListener('message',async e=>{
 let [id,s]=e.data.split('|')
 if(!enabled)return
 if(id==='ip'){addresses=s;status('等待连接');if($('#qrbox')?.dataset.wait)drawQR();return}
 if(id==='fail'){enabled=false;status('端口 43861 无法使用');return}
 try{
 let k=secret,req
 try{req=await unseal(s,k)}catch(err){if(await acceptQR(id,s))return;throw err}
 check(enabled&&secret===k&&req.kind==='push'&&idOK(req.nonce))
 if(req.base&&req.base!==lastToken){
 pc.postMessage(id+'|'+await seal({kind:'reset',nonce:req.nonce},k));return
 }
 const previous=req.base?known:new Set()
 await merge(req.ops)
 const snapshot=[...events.values()]
 const delta=snapshot.filter(op=>!previous.has(op.id))
 let answer=await seal({kind:'pull',nonce:req.nonce,ops:delta},k)
 known=new Set(snapshot.map(op=>op.id));lastToken=req.nonce
 check(enabled&&secret===k&&answer.length<=16777216,'同步包过大，请使用文件合并')
 pc.postMessage(id+'|'+answer);status('已同步 '+new Date().toLocaleTimeString())
 }catch(e){pc.postMessage(id+'|');status('连接失败 · '+e.message)}
 })
 if(mobile)setInterval(()=>{if(enabled&&!request&&!$('#camera')&&!document.hidden)send()},12000)
 if(localStorage.auto==='yes')startSync()
}
async function send(){
 if(busy||!enabled)return
 busy=true;requestId=uid();sentKey=secret
 try{
 outgoing=[...events.values()].filter(e=>!known.has(e.id))
 let data=await seal({kind:'push',nonce:requestId,base:lastToken,ops:outgoing})
 check(data.length<=16777216,'同步包过大，请使用文件合并')
 if(!enabled||sentKey!==secret){busy=false;return}
 mobile.send(host,data)
 }catch(e){busy=false;status(e.message)}
}
async function received(s){
 try{if(!enabled||sentKey!==secret)return
 check(s,'电脑未连接，记录已保存在本机')
 check(s!=='denied','配对失败，请核对配对码')
 let res=await unseal(s);check(res.nonce===requestId)
 if(res.kind==='reset'){known.clear();lastToken='';setTimeout(send,150);return}
 check(res.kind==='pull')
 await merge(res.ops);for(const op of [...outgoing,...res.ops])known.add(op.id);lastToken=requestId;status('已同步 '+new Date().toLocaleTimeString())
 }catch(e){status(e.message)}finally{busy=false}
}
function startSync(){
 if(!mobile&&!pc)return
 enabled=true;status('正在连接')
 if(pc)pc.postMessage('start');else send()
}
function syncPanel(){
 panel('设备同步与备份','<p id="status" class="space wrap">'+esc(state+'  '+addresses)+'</p><p class="space">两端连接同一 Wi-Fi，或电脑连接手机热点。电脑显示二维码后，在手机格记中扫码确认。请勿分享二维码和配对码。</p>'+
 (pc?'<div class="space">'+btn('qr',enabled?'显示配对二维码':'开启同步并显示二维码','primary')+'</div><div id="qrbox"></div>':mobile?'<div class="space">'+btn('scan','扫一扫配对电脑','primary')+'</div>':'')+
 (mobile?input('电脑地址','host',host):'')+input('本机配对码 · 请单独保存，恢复备份需要它','secret',secret,'password')+'<div class="row">'+btn('reveal','显示 / 隐藏','outline')+btn('apply','保存配对码','outline')+'</div>'+
 (pc||mobile?'<div class="row space">'+(enabled?btn('stop','关闭同步','outline')+(mobile?btn('send','立即同步','primary'):''):btn('connect','保存并开启同步','primary'))+'</div>':'')+
 '<h3>加密备份</h3><p>用已保存的配对码加密。导入按记录编号合并，不会重复计数。更改配对码前请保留旧码。</p><div class="row space">'+btn('backup','导出备份','outline')+btn('restore','导入合并','outline')+'</div><p class="space">格记 0.5.1 · 本机共 <span id="eventCount">'+events.size+'</span> 笔操作</p>')
}
$('#sync').onclick=syncPanel
function stopSync(){
 cancelQR()
 if(enabled&&pc)pc.postMessage('stop')
 enabled=false;known.clear();lastToken='';addresses='';localStorage.auto='no';status('仅本机')
}
async function act(a,args,el){
 let [x,y,z,d]=args
 switch(a){
 case 'close':closePanel();break
 case 'scan':scanner();break
 case 'imageQR':imageQR();break
 case 'manual':syncPanel();break
 case 'join':join();break
 case 'qr':{
 if(!enabled){localStorage.auto='yes';startSync();syncPanel()}
 if(addresses)drawQR()
 else if($('#qrbox')){$('#qrbox').dataset.wait='1';$('#qrbox').textContent='正在读取电脑地址…'}
 break}
 case 'ruleList':localStorage.book=tid=x;rebuild();render();ruleList();break
 case 'month':start=date.slice(0,7)+'-01';end=day(new Date(+date.slice(0,4),+date.slice(5,7),0,12));dayPage=entryPage=0;render();break
 case 'report':report=x;dayPage=entryPage=0;render();break
 case 'days':dayPage=Math.max(0,dayPage+(+x));render();break
 case 'entries':entryPage=Math.max(0,entryPage+(+x));render();break
 case 'order':oldest=!oldest;entryPage=0;render();break
 case 'dayDetail':dayDetail(x);break
 case 'openDay':closePanel();date=x;tab=0;render();break
 case 'review':legacyPanel();break
 case 'columns':configureColumns();break
 case 'saveColumns':{
 checkBase();const selected=chosen('visibleCol');const prev=ledgerCols(activePlugin()).visible.map(c=>c[0]);const cols=[...prev.filter(c=>selected.includes(c)),...selected.filter(c=>!prev.includes(c))];check(cols.length,'请至少选择一列')
 by(draft.plugins,editId).displayCols=cols;await saveTemplate(draft);break}
 case 'clearFilter':filters.delete(scope(activePlugin()));entryPage=0;render();break
 case 'ledgerCSV':{
 check(ledgerView?.headers.length,'请重新选择明细和显示列')
 writeCSV([ledgerView.headers,...ledgerView.rows],'明细');break}
 case 'dayCSV':check((Date.parse(end)-Date.parse(start))/86400000<36600,'请将导出范围缩小到 100 年以内');writeCSV([dailyTitles(),...dailyRows(reportRange())],'逐日');break
 case 'tab':report='summary';dayPage=entryPage=0;tab=+x;start=end=date;render();break
 case 'page':date=shift(date,+x*book.step);render();break
 case 'today':date=day();render();break
 case 'week':dayPage=entryPage=0;end=day();start=shift(end,-6);render();break
 case 'count':{
 let v=+d*by(book.types,z).step
 let obj={kind:'count',r:x,c:y,type:z,value:v}
 let e=await add(obj);undo.push({...obj,book:e.book,day:e.day,value:-v});break}
 case 'undo':{
 let i=undo.map(e=>e.book===tid&&e.day===date&&by(book.rows,e.r)&&by(book.cols,e.c)&&!!by(book.types,e.type)).lastIndexOf(true)
 if(i<0)return toast('本页没有本次打开后可撤销的计数')
 let [op]=undo.splice(i,1);await add(op);toast('已撤销上一笔计数');break}
 case 'log':panel('当页操作记录', [...events.values()].filter(e=>e.day===date&&e.book===tid&&isRecord(e)).sort((a,b)=>b.at-a.at).map(e=>'<div class="line"><small>'+new Date(e.at).toLocaleTimeString()+' · '+esc(nameOf(book.rows,e.r)+' / '+nameOf(book.cols,e.c))+'</small><div>'+esc(e.kind==='count'?nameOf(book.types,e.type)+' '+(e.value>0?'+':'')+e.value:(e.deleted?'删除 · ':'记录 · ')+e.values.join(' ')+(e.qty?' ×'+e.qty:''))+'</div></div>').join('')||'<p>暂无操作</p>');break
 case 'more':panel('全部记录',totals(date,date).notes.filter(e=>e.r===x&&e.c===y&&by(book.plugins,e.plugin)?.on).map(e=>btn('edit '+e.item,labelNote(e),'entry')).join(''));break
 case 'note':note(x,y,z);break
 case 'edit':{let e=entries.get(x);note(e.r,e.c,e.plugin,e);break}
 case 'deleteNote':case 'saveNote':await saveNote(a==='deleteNote');break
 case 'versions':{
 let versions=[...events.values()].filter(e=>e.book===x&&e.kind==='template').sort((a,b)=>b.n-a.n)
 if(x===seed.id)versions.push({id:'initial',data:seed})
 panel('模板历史',versions.map(e=>'<div class="line"><b>'+esc(e.data.name)+'</b><p>'+(e.at?new Date(e.at).toLocaleString():'初始模板')+' · '+e.data.rows.length+' 行 · '+e.data.plugins.length+' 个插件</p>'+btn('recover '+e.id,'恢复此配置','link')+'</div>').join('')||'<p>暂无编辑记录</p>');break}
 case 'recover':{
 let t=x==='initial'?seed:events.get(x).data;base=templates.get(t.id)
 if(confirm('仅恢复模板配置，后来新增的行列及条目可能暂时隐藏，原始数据会保留。确定继续？'))await saveTemplate(clone(t));break}
 case 'bin':showBin();break
 case 'trash':case 'wipe':case 'purge':removal(a,x);break
 case 'saveRemoval':await removeConfirmed();break
 case 'untrash':{
  check(bin.has(x),'模板状态已改变')
  const targets=[...events.values()].filter(e=>e.kind==='trash'&&e.book===x).map(e=>e.id)
  await add({book:x,kind:'untrash',targets})
  closePanel();tab=2;render();toast('模板已恢复');break}
 case 'new':case 'copy':case 'template':template(x,a==='copy');break
 case 'append':$('#'+x).insertAdjacentHTML('beforeend',editRow(x,{id:uid(),step:1}));break
 case 'remove':(el.closest('.field')||el.parentElement).remove();break
 case 'saveTemplate':await readTemplate();break
 case 'use':localStorage.book=tid=x;tab=0;rebuild();render();break
 case 'rule':rule(x);break
 case 'dropRule':draft.rules=draft.rules.filter(r=>r.id!==editId);await saveTemplate(draft);break
 case 'saveRule':check($('#title').value.trim(),'请输入统计名称');check(!$('#exact').checked||chosen('cellPick').length,'请至少选择一个格子');upsert(draft.rules,{id:editId||uid(),name:$('#title').value.trim(),rows:$('#exact').checked?[]:chosen('rows'),cols:$('#exact').checked?[]:chosen('cols'),cells:$('#exact').checked?chosen('cellPick'):[],types:chosen('types')});await saveTemplate(draft);break
 case 'csv':panel('导出 CSV','<p>按所选日期范围导出，含隐藏项的明细会标明原因。</p>'+btn('exportCsv','当前模板（默认）','primary')+btn('exportCsv all','包含隐藏数据','outline'));break
 case 'exportCsv':csv(x==='all');closePanel();break
 case 'detail':breakdown(x==='-'?'':x,y);break
 case 'hidden':breakdown(null,null,true);break
 case 'plugin':plugin(x);break
 case 'field':$('#fields').insertAdjacentHTML('beforeend',field({}));break
 case 'savePlugin':await setPlugin({mode:$('#mode').value,index:+$('#index').value-1,auto:$('#auto').checked,showCount:$('#showCount').checked,categorize:$('#categorize').checked,includeRules:$('#includeRules').checked,name:$('#title').value.trim(),rows:chosen('rows'),cols:chosen('cols'),on:by(book.plugins,editId)?.on??true,keep:$('#keep').checked,formula:$('#formula').value.trim(),fields:all('.field').map(f=>({name:f.querySelector('input').value.trim(),type:f.querySelector('select').value,required:f.querySelector('[type=checkbox]').checked,options:f.querySelector('.grow').value.trim()}))});break
 case 'code':code(x);break
 case 'saveCode':await setPlugin(JSON.parse($('#json').value));break
 case 'export':download('GridNote-plugin.json',JSON.stringify(by(book.plugins,x),null,2));break
 case 'importPlugin':pick(s=>code(null,JSON.parse(s)));break
 case 'reveal':$('#secret').type=$('#secret').type==='text'?'password':'text';break
 case 'connect':case 'apply':{
 let k=$('#secret').value.trim().toLowerCase();await key(k)
 let h=$('#host')?.value.trim()||''
 if(mobile&&a==='connect')check(/^[a-zA-Z0-9.-]{1,200}$/.test(h),'请填写电脑地址')
 if(k!==secret&&events.size&&!confirm('更换后旧备份仍需原配对码，已保存旧码？'))return
 stopSync();localStorage.secret=secret=k;localStorage.host=host=h
 if(a==='connect'){localStorage.auto='yes';startSync()}
 syncPanel();break}
 case 'stop':stopSync();syncPanel();break
 case 'send':await send();break
 case 'backup':check($('#secret').value.trim()===secret,'请先保存配对码');download('GridNote-'+day()+'.grid',await seal({kind:'backup',ops:[...events.values()]}));break
 case 'restore':{let k=$('#secret').value.trim().toLowerCase();pick(async s=>{let obj=await readBackup(s.trim(),k);check(obj.kind==='backup');const warning=obj.ops.some(e=>lifecycle(e)&&!events.has(e.id))?'备份含删除、恢复或清空操作，可能永久移除本机数据。':'';if(confirm(warning+'合并备份中的 '+obj.ops.length+' 笔操作？')){let n=await merge(obj.ops);closePanel();toast('新增 '+n+' 笔操作')}});break}
 }}
document.addEventListener('click',e=>{
 let el=e.target.closest('[data-a]');if(!el)return
 let [a,...args]=el.dataset.a.split(' ')
 if(dialog.open&&(a.startsWith('save')||a==='deleteNote'))el.disabled=true
 act(a,args,el).catch(error).finally(()=>el.disabled=false)
})
document.addEventListener('change',async e=>{
 let x=e.target
 try{
 if(x.id==='exact'){$('#matrix').hidden=!x.checked;$('#broad').hidden=x.checked}
 if(x.id==='ledgerPlugin'){if(!x.value){render();return}pluginChoices.set(tid,x.value);entryPage=0;render()}
 if(x.id==='filterName'){filters.set(scope(activePlugin()),x.value);entryPage=0;render()}
 if(['book','start','end'].includes(x.id))dayPage=entryPage=0
 if(x.dataset.toggle){openEditor();by(draft.plugins,x.dataset.toggle).on=x.checked;await saveTemplate(draft)}
 if(x.id==='book'){localStorage.book=tid=x.value;rebuild();render()}
 if(['day','start','end'].includes(x.id)){
 if(!x.value){render();return}
 if(x.id==='day')date=x.value
 if(x.id==='start'){start=x.value;if(start>end)end=start}
 if(x.id==='end'){end=x.value;if(start>end)start=end}
 render()}
 }catch(ex){error(ex);render()}
})
boot()





