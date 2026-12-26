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
 dialog.innerHTML='<div class="spread"><h2>'+esc(title)+'</h2>'+btn('close','✕')+'</div>'+html+'<div class="error"></div>'+(save?'<div class="foot row">'+btn(save,label,'primary')+btn('close','取消')+'</div>':'')
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0
}
function closePanel(){if(!dialog.open)return false;dialog.close();dialog.innerHTML='';return true}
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
function valid(e){
 check(idOK(e.id)&&Number.isSafeInteger(e.n)&&e.n>0&&e.n<1e15&&Number.isSafeInteger(e.at)&&idOK(e.book))
 if(e.kind==='template'){
 let t=e.data;check(t.id===e.book&&named(t)&&[1,7,14,30].includes(t.step))
 for(let a of [t.rows,t.cols,t.types,t.rules,t.plugins])check(Array.isArray(a)&&a.every(v=>idOK(v.id)&&named(v))&&new Set(a.map(v=>v.id)).size===a.length)
 check(t.rows.length&&t.cols.length&&t.types.length&&t.types.every(x=>Number.isInteger(x.step)&&x.step>0&&x.step<=1000000),'请保留行、列和计数类型，步长为 1 至 1000000 的整数')
 t.plugins.forEach(pluginOK);for(let r of t.rules)check(list(r.rows)&&list(r.cols)&&list(r.types))
 }else{
 check(/^\d{4}-\d\d-\d\d$/.test(e.day)&&idOK(e.r)&&idOK(e.c))
 if(e.kind==='count')check(idOK(e.type)&&Number.isInteger(e.value)&&Math.abs(e.value)<=1000000)
 else check(e.kind==='note'&&idOK(e.item)&&idOK(e.plugin)&&Array.isArray(e.values)&&e.values.every(x=>typeof x==='string'))
 }}
function rebuild(){
 templates=new Map([[seed.id,seed]]);entries=new Map();deltas=[]
 const ordered=[...events.values()].sort((a,b)=>a.n-b.n||(a.id<b.id?-1:1))
 for(let e of ordered){
 if(e.kind==='template')templates.set(e.book,e.data)
 if(e.kind==='note')entries.set(e.item,e)
 if(e.kind==='count')deltas.push(e)}
 book=templates.get(tid)||seed;tid=book.id
}
let queue=Promise.resolve()
function merge(batch){
 const work=queue.then(async()=>{
 check(Array.isArray(batch))
 const fresh=new Map()
 for(let e of batch){valid(e);let old=events.get(e.id)||fresh.get(e.id);if(old)check(JSON.stringify(e)===JSON.stringify(old),'发现冲突的记录编号，已停止合并');else fresh.set(e.id,e)}
 if(!fresh.size)return 0
 await new Promise((resolve,reject)=>{
 let tx=db.transaction('ops','readwrite'),st=tx.objectStore('ops')
 tx.oncomplete=resolve;tx.onabort=()=>reject(Error('本机保存失败，请检查存储空间'))
 for(let e of fresh.values())st.add(e)
 })
 for(let e of fresh.values()){events.set(e.id,e);clock=Math.max(clock,e.n)}
 if(fresh.size===1&&fresh.values().next().value.kind==='count')deltas.push(fresh.values().next().value)
 else rebuild()
 render();return fresh.size})
 queue=work.catch(()=>{});return work
}
async function add(obj){
 let e={book:tid,day:date,...obj,id:uid(),n:++clock,at:Date.now()}
 await merge([e]);return e
}
function boot(){
 let req=indexedDB.open('GridNote',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('ops',{keyPath:'id'})
 req.onerror=()=>$('main').textContent='无法读取本机数据库，请重启应用，勿清除数据。'
 req.onsuccess=()=>{db=req.result;let q=db.transaction('ops').objectStore('ops').getAll()
 q.onerror=req.onerror;q.onsuccess=()=>{for(let e of q.result){events.set(e.id,e);clock=Math.max(clock,e.n)}rebuild();render();initSync()}}
}
const matches=(a,x)=>!a.length||a.includes(x)
function totals(from,to){
 const items=deltas.filter(e=>e.book===tid&&e.day>=from&&e.day<=to)
 const notes=[...entries.values()].filter(e=>e.book===tid&&e.day>=from&&e.day<=to&&!e.deleted)
 const sums=new Map()
 for(let e of items)for(let k of ['',e.r+'/', '/'+e.c,e.r+'/'+e.c,'#'+e.type,e.r+'/'+e.c+'#'+e.type])sums.set(k,(sums.get(k)||0)+e.value)
 const sum=(k='')=>sums.get(k)||0
 const rule=r=>items.reduce((s,e)=>s+(matches(r.rows,e.r)&&matches(r.cols,e.c)&&matches(r.types,e.type)?e.value:0),0)
 return {sum,notes,items,rule}
}
function card(label,num,i){return '<div class="card"><small>'+(i==null?'':'<span class="dot" style="'+color(i)+'"></span>')+esc(label)+'</small><b>'+esc(num)+'</b></div>'}
function cards(t){return '<div class="cards">'+card(tab?'区间提问':'当页提问',t.sum())+book.types.map((x,i)=>card(x.name,t.sum('#'+x.id),i)).join('')+card('记录条数',t.notes.length)+book.rules.map(r=>card(r.name,t.rule(r))).join('')+'</div>'}
const applies=(p,r,c)=>matches(p.rows,r)&&matches(p.cols,c)
function cell(t,r,c){
 let ps=book.plugins.filter(p=>p.on&&applies(p,r,c)),notes=t.notes.filter(e=>e.r===r&&e.c===c&&ps.some(p=>p.id===e.plugin))
 let html=ps.length&&!ps.every(p=>p.keep)?'':'<div class="counts">'+book.types.map((x,i)=>{
 let a='count '+r+' '+c+' '+x.id+' '
 return '<div class="chip" style="'+color(i)+'" title="'+esc(x.name)+'">'+btn(a+'-1','−')+'<button data-a="'+a+'1"><b>'+t.sum(r+'/'+c+'#'+x.id)+'</b><span>+'+x.step+'</span></button></div>'}).join('')+'</div>'
 if(ps.length)html+='<div class="entries">'+notes.slice(0,2).map(e=>btn('edit '+e.item,e.values.filter(Boolean).join(' · '),'entry')).join('')+(notes.length>2?btn('more '+r+' '+c,'查看全部 '+notes.length+' 条','link'):'')+ps.map(p=>btn('note '+r+' '+c+' '+p.id,'＋ '+(ps.length===1?'添加':p.name),'link')).join('')+'</div>'
 return html
}
function table(t){
 return '<div class="sheet"><table><thead><tr><th>项目</th>'+book.cols.map(c=>'<th>'+esc(c.name)+'</th>').join('')+'<th>合计</th></tr></thead><tbody>'+book.rows.map(r=>'<tr><th>'+esc(r.name)+'</th>'+book.cols.map(c=>'<td>'+(tab?t.sum(r.id+'/'+c.id):cell(t,r.id,c.id))+'</td>').join('')+'<td>'+t.sum(r.id+'/')+'</td></tr>').join('')+'</tbody><tfoot><tr><th>合计</th>'+book.cols.map(c=>'<th>'+t.sum('/'+c.id)+'</th>').join('')+'<th>'+t.sum()+'</th></tr></tfoot></table></div>'
}
function render(){
 let old=$('.sheet'),sx=old?.scrollLeft||0,sy=old?.scrollTop||0
 $('nav').innerHTML=['记录','统计','模板','插件'].map((x,i)=>btn('tab '+i,x,i===tab?'on':'')).join('')
 let html='<div class="spread"><select class="big" id="book">'+[...templates.values()].map(b=>opt(b.id,b.name,b.id===tid)).join('')+'</select>'
 if(!tab)html+='<div class="row date">'+btn('page -1','‹')+'<input type="date" id="day" value="'+date+'">'+btn('page 1','›')+btn('today','今天','link')+'</div>'
 if(tab===1)html+='<div class="row">'+btn('week','近七天','link')+'<input id="start" type="date" value="'+start+'"> 至 <input type="date" id="end" value="'+end+'"></div>'
 if(tab===2)html+=btn('new','＋ 新建模板','primary')
 if(tab===3)html+='<div class="row">'+btn('importPlugin','导入插件','outline')+btn('plugin','＋ 创建插件','primary')+'</div>'
 html+='</div>'
 if(tab<2){
 let t=tab?totals(start,end):totals(date,date)
 html+=cards(t)+table(t)
 html+='<div class="spread space"><p>数字合计不含文字记录'+(tab?'':' · 点击彩色数字增加，点击 − 扣减')+'</p><div class="row">'+(tab?btn('rule','＋ 自定义求和','outline')+btn('csv','导出 CSV','primary'):btn('undo','↶ 撤销计数','outline')+btn('log','操作记录','outline'))+'</div></div>'
 if(tab)html+=stats(t)
 }else if(tab===2)html+=[...templates.values()].map(t=>'<section class="spread"><div><h3>'+esc(t.name)+'</h3><p>'+t.rows.length+' 行 · '+t.cols.length+' 列 · 每页 '+t.step+' 天</p></div><div>'+btn('use '+t.id,'打开','link')+btn('copy '+t.id,'复制')+btn('versions '+t.id,'历史')+btn('template '+t.id,'编辑','outline')+'</div></section>').join('')
 else html+='<section><h2>多条目插件</h2><p>仅作用于当前模板。关闭后保留数据，重新开启即可查看。</p>'+book.plugins.map(p=>'<div class="line"><div class="spread"><b>'+esc(p.name)+'</b><label><input type="checkbox" data-toggle="'+p.id+'" '+(p.on?'checked':'')+'> '+(p.on?'已开启':'已关闭')+'</label></div><p>'+esc(p.fields.map(x=>x.name).join(' · '))+'</p><div class="row">'+btn('plugin '+p.id,'配置','link')+btn('code '+p.id,'插件代码')+btn('export '+p.id,'导出')+'</div></div>').join('')+'</section>'
 $('main').innerHTML=html
 if($('.sheet')){$('.sheet').scrollLeft=sx;$('.sheet').scrollTop=sy}
}
function stats(t){
 return '<section><h2>班级与项目分布</h2>'+book.rows.map(r=>'<div class="line"><div class="spread">'+esc(r.name)+'<b>'+t.sum(r.id+'/')+'</b></div><progress value="'+Math.max(0,t.sum(r.id+'/'))+'" max="'+Math.max(1,t.sum())+'"></progress></div>').join('')+'</section><section><h2>自定义求和</h2>'+ (book.rules.map(r=>'<div class="spread line">'+esc(r.name)+'<b>'+t.rule(r)+'</b>'+btn('rule '+r.id,'编辑','link')+'</div>').join('')||'<p>选择要相加的行、列和计数类型，结果会显示在顶部。</p>')+'</section><section><h2>多条目统计</h2>'+book.plugins.map(p=>{let n=t.notes.filter(e=>e.plugin===p.id);return '<div class="spread line">'+esc(p.name)+'<b>'+n.length+' 条'+(p.formula?' · 计算合计 '+n.reduce((s,e)=>s+calc(p.formula,e.values),0):'')+'</b></div>'}).join('')+'</section>'
}
let draft,editId,current,base
const clone=o=>JSON.parse(JSON.stringify(o))
function openEditor(){base=book;draft=clone(book)}
function checkBase(){check(templates.get(base.id)===base,'同步期间模板发生变化，请重新打开编辑')}
async function saveTemplate(t){checkBase();await add({book:t.id,kind:'template',data:t});tid=t.id;localStorage.book=tid;closePanel();render();toast('模板已保存')}
const input=(label,id,value,type='text')=>'<label>'+esc(label)+'<input type="'+type+'" id="'+id+'" value="'+esc(value)+'"></label>'
const keys=['rows','cols','types'],labels=['行','列','计数类型']
function checks(x,types=false){return keys.slice(0,types?3:2).map((k,i)=>'<h3>'+labels[i]+' · 不选表示全部</h3><div class="row checks">'+book[k].map(v=>'<label><input type="checkbox" class="'+k+'" value="'+v.id+'" '+(x[k]?.includes(v.id)?'checked':'')+'>'+esc(v.name)+'</label>').join('')+'</div>').join('')}
const chosen=k=>all('.'+k+':checked').map(x=>x.value)
function editRow(k,v){
 return '<div class="edit" data-id="'+v.id+'"><input placeholder="名称" value="'+esc(v.name)+'">'+(k==='types'?'<input title="步长" type="number" value="'+v.step+'">':'')+btn('remove','×','danger')+'</div>'
}
function template(id,copy){
 base=templates.get(id)||book;draft=clone(base)
 if(copy||!id){draft.id=uid();draft.name=copy?base.name+' 副本':'新模板'}
 if(!copy&&!id){draft.rows=[{name:'项目一',id:uid()}];draft.cols=[{name:'分类一',id:uid()}];draft.plugins=[];draft.rules=[]}
 panel('编辑模板',input('模板名称','title',draft.name)+'<label>每次翻页<select id="step">'+[1,7,14,30].map(n=>opt(n,n+' 天',draft.step===n)).join('')+'</select><p>改名沿用原数据。已有记录、插件或公式引用的项目不能直接移除。</p>'+keys.map((k,i)=>'<h3>'+labels[i]+(i===2?' 与按钮步长':'')+'</h3><div id="'+k+'">'+draft[k].map(v=>editRow(k,v)).join('')+'</div>'+btn('append '+k,'＋ 添加'+labels[i],'link')).join(''),'saveTemplate')
}
function readTemplate(){
 draft.name=$('#title').value.trim();draft.step=+$('#step').value
 for(let k of keys){
 let arr=all('#'+k+' .edit').map(el=>({id:el.dataset.id,name:el.children[0].value.trim(),...(k==='types'?{step:+el.children[1].value}:{})}))
 check(arr.length&&arr.every(named)&&new Set(arr.map(x=>x.name)).size===arr.length,'请检查空白或重名项目')
 for(let v of draft[k])if(!by(arr,v.id)){
 let key={rows:'r',cols:'c',types:'type'}[k]
 check(![...events.values()].some(e=>e.book===draft.id&&e[key]===v.id)&&![...draft.plugins,...draft.rules].some(p=>p[k]?.includes(v.id)),v.name+' 已有记录或被引用，请保留或复制模板后再编辑')}
 draft[k]=arr}
 return saveTemplate(draft)
}
function rule(id){
 openEditor();editId=id;let r=by(book.rules,id)||{}
 panel('自定义求和',input('统计名称','title',r.name)+checks(r,true)+(id?btn('dropRule','删除统计','danger'):''),'saveRule')
}
function upsert(a,v){let i=a.findIndex(x=>x.id===v.id);if(i<0)a.push(v);else a[i]=v}
function field(f){return '<div class="line field"><div class="edit"><input placeholder="字段名称" value="'+esc(f.name)+'"><select>'+fields.map(t=>opt(t,t,t===f.type)).join('')+'</select>'+btn('remove','×','danger')+'</div><div class="row"><span><input type="checkbox" '+(f.required?'checked':'')+'>必填</span><input class="grow" placeholder="选择项，用逗号分隔" value="'+esc(f.options)+'"></div></div>'}
function plugin(id){
 openEditor();editId=id
 let p=by(book.plugins,id)||{fields:[{name:'内容',type:'文本',required:true},{name:'时间',type:'时间'}]}
 panel('配置多条目插件',input('插件名称','title',p.name)+checks(p)+'<label><input id="keep" type="checkbox" '+(p.keep?'checked':'')+'> 同时保留计数按钮</label><h3>记录字段</h3><div id="fields">'+p.fields.map(field).join('')+'</div>'+btn('field','＋ 增加字段','link')+input('可选计算代码 · 如 $1 $2 + 表示前两项相加','formula',p.formula),'savePlugin')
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
 pluginOK(p)
 let old=by(book.plugins,editId)
 if(old&&[...entries.values()].some(e=>e.book===tid&&e.plugin===editId))check(old.fields.every((f,i)=>p.fields[i]?.name===f.name&&p.fields[i]?.type===f.type),'已有记录，只能在原字段后追加新字段')
 check(p.rows.every(i=>by(book.rows,i))&&p.cols.every(i=>by(book.cols,i)),'插件使用了其他模板的行列编号，请修改 rows 和 cols，空数组表示全部')
 p.id=editId||uid()
 upsert(draft.plugins,p);return saveTemplate(draft)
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
 let hints=[...new Set([...entries.values()].filter(n=>!n.deleted&&n.book===tid&&n.plugin===pid).map(n=>n.values[i]).filter(Boolean))].slice(-40)
 return '<label>'+esc(f.name)+(f.required?' *':'')+(t==='多行'?'<textarea class="val">'+esc(v)+'</textarea>':t==='选择'?'<select class="val">'+opt('','请选择',!v)+[...new Set([...(v?[v]:[]),...f.options.split(/[,，]/)])].map(x=>opt(x,x,x===v)).join('')+'</select>':'<input class="val" type="'+({时间:'time',数字:'number',日期:'date',勾选:'checkbox'}[t]||'text')+'" '+(t==='勾选'&&v==='是'?'checked':'')+' value="'+esc(v)+'" list="hint'+i+'">'+(t==='文本'?'<datalist id="hint'+i+'">'+hints.map(x=>opt(x,x)).join('')+'</datalist>':''))+'</label>'
 }).join('')
 panel((e?'编辑':'添加')+' · '+p.name,html+(e?btn('deleteNote','删除记录','danger'):''),'saveNote')
}
async function saveNote(del){
 checkBase();let {r,c,p,e,day}=current
 if(e)check(entries.get(e.item)===e,'这条记录已更新，请重新打开')
 let values=all('.val').map(x=>x.type==='checkbox'?(x.checked?'是':'否'):x.value.trim())
 if(!del)check(values.some(Boolean)&&p.fields.every((f,i)=>!f.required||values[i]),'请填写内容及必填项')
 if(del&&!confirm('确定删除这条记录？'))return
 await add({kind:'note',day,r,c,plugin:p.id,item:e?.item||uid(),values,deleted:del});closePanel()
}
function download(name,str){
 if(mobile)return mobile.save(name,str)
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([str],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function csv(){
 let t=totals(start,end),rows=[['日期','行','列','类型','增减','记录内容']]
 for(let e of [...t.items,...t.notes])rows.push([e.day,nameOf(book.rows,e.r),nameOf(book.cols,e.c),e.kind==='count'?nameOf(book.types,e.type):nameOf(book.plugins,e.plugin),e.value??'',e.values?.join(' / ')||''])
 download('GridNote-'+start+'.csv','\ufeff'+rows.map(row=>row.map(v=>'"'+(typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'))
}
function pick(fn){
 let f=document.createElement('input');f.type='file';f.onchange=async()=>{try{if(f.files[0])await fn(await f.files[0].text())}catch(e){error(e)}};f.click()
}
let secret=localStorage.secret||(localStorage.secret=uid()),host=localStorage.host||'',enabled=false,addresses='',busy=false,requestId='',state='仅本机',sentKey
function status(s){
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
function initSync(){
 if(pc)pc.addEventListener('message',async e=>{
 let [id,s]=e.data.split('|')
 if(!enabled)return
 if(id==='ip'){addresses=s;status('等待连接');return}
 if(id==='fail'){enabled=false;status('端口 43861 无法使用');return}
 try{
 let k=secret,req=await unseal(s,k)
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
 if(mobile)setInterval(()=>{if(enabled&&!document.hidden)send()},12000)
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
 panel('设备同步与备份','<p id="status" class="space wrap">'+esc(state+'  '+addresses)+'</p><p class="space">电脑开启同步后，在手机输入电脑的局域网或虚拟专网 IPv4 地址与配对码。两端打开时自动合并。请勿公开配对码或转发公网端口。</p>'+
 (mobile?input('电脑地址','host',host):'')+input('本机配对码 · 请单独保存，恢复备份需要它','secret',secret,'password')+'<div class="row">'+btn('reveal','显示 / 隐藏','outline')+btn('apply','保存配对码','outline')+'</div>'+
 (pc||mobile?'<div class="row space">'+(enabled?btn('stop','关闭同步','outline')+(mobile?btn('send','立即同步','primary'):''):btn('connect','保存并开启同步','primary'))+'</div>':'')+
 '<h3>加密备份</h3><p>用已保存的配对码加密。导入按记录编号合并，不会重复计数。更改配对码前请保留旧码。</p><div class="row space">'+btn('backup','导出备份','outline')+btn('restore','导入合并','outline')+'</div><p class="space">格记 0.1.0 · 本机共 '+events.size+' 笔操作</p>')
}
$('#sync').onclick=syncPanel
function stopSync(){
 if(enabled&&pc)pc.postMessage('stop')
 enabled=false;known.clear();lastToken='';addresses='';localStorage.auto='no';status('仅本机')
}
async function act(a,args,el){
 let [x,y,z,d]=args
 switch(a){
 case 'close':closePanel();break
 case 'tab':tab=+x;start=end=date;render();break
 case 'page':date=shift(date,+x*book.step);render();break
 case 'today':date=day();render();break
 case 'week':end=day();start=shift(end,-6);render();break
 case 'count':{
 let v=+d*by(book.types,z).step
 let obj={kind:'count',r:x,c:y,type:z,value:v}
 let e=await add(obj);undo.push({...obj,book:e.book,day:e.day,value:-v});break}
 case 'undo':{
 let i=undo.map(e=>e.book===tid&&e.day===date).lastIndexOf(true)
 if(i<0)return toast('本页没有本次打开后可撤销的计数')
 let [op]=undo.splice(i,1);await add(op);toast('已撤销上一笔计数');break}
 case 'log':panel('当页操作记录', [...events.values()].filter(e=>e.day===date&&e.book===tid&&e.kind!=='template').sort((a,b)=>b.at-a.at).map(e=>'<div class="line"><small>'+new Date(e.at).toLocaleTimeString()+' · '+esc(nameOf(book.rows,e.r)+' / '+nameOf(book.cols,e.c))+'</small><div>'+esc(e.kind==='count'?nameOf(book.types,e.type)+' '+(e.value>0?'+':'')+e.value:(e.deleted?'删除 · ':'记录 · ')+e.values.join(' '))+'</div></div>').join('')||'<p>暂无操作</p>');break
 case 'more':panel('全部记录',totals(date,date).notes.filter(e=>e.r===x&&e.c===y&&by(book.plugins,e.plugin)?.on).map(e=>btn('edit '+e.item,e.values.join(' · '),'entry')).join(''));break
 case 'note':note(x,y,z);break
 case 'edit':{let e=entries.get(x);note(e.r,e.c,e.plugin,e);break}
 case 'deleteNote':case 'saveNote':await saveNote(a==='deleteNote');break
 case 'versions':{
 let versions=[...events.values()].filter(e=>e.book===x&&e.kind==='template').sort((a,b)=>b.n-a.n)
 panel('模板历史',versions.map(e=>'<div class="line"><b>'+esc(e.data.name)+'</b><p>'+new Date(e.at).toLocaleString()+' · '+e.data.rows.length+' 行 · '+e.data.plugins.length+' 个插件</p>'+btn('recover '+e.id,'恢复此配置','link')+'</div>').join('')||'<p>暂无编辑记录</p>');break}
 case 'recover':{
 let t=events.get(x).data;base=templates.get(t.id)
 if(confirm('仅恢复模板配置，后来新增的行列及条目可能暂时隐藏，原始数据会保留。确定继续？'))await saveTemplate(clone(t));break}
 case 'new':case 'copy':case 'template':template(x,a==='copy');break
 case 'append':$('#'+x).insertAdjacentHTML('beforeend',editRow(x,{id:uid(),step:1}));break
 case 'remove':(el.closest('.field')||el.parentElement).remove();break
 case 'saveTemplate':await readTemplate();break
 case 'use':localStorage.book=tid=x;tab=0;rebuild();render();break
 case 'rule':rule(x);break
 case 'dropRule':draft.rules=draft.rules.filter(r=>r.id!==editId);await saveTemplate(draft);break
 case 'saveRule':check($('#title').value.trim(),'请输入统计名称');upsert(draft.rules,{id:editId||uid(),name:$('#title').value.trim(),rows:chosen('rows'),cols:chosen('cols'),types:chosen('types')});await saveTemplate(draft);break
 case 'csv':csv();break
 case 'plugin':plugin(x);break
 case 'field':$('#fields').insertAdjacentHTML('beforeend',field({}));break
 case 'savePlugin':await setPlugin({name:$('#title').value.trim(),rows:chosen('rows'),cols:chosen('cols'),on:by(book.plugins,editId)?.on??true,keep:$('#keep').checked,formula:$('#formula').value.trim(),fields:all('.field').map(f=>({name:f.querySelector('input').value.trim(),type:f.querySelector('select').value,required:f.querySelector('[type=checkbox]').checked,options:f.querySelector('.grow').value.trim()}))});break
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
 case 'restore':{let k=$('#secret').value.trim().toLowerCase();pick(async s=>{let obj=await unseal(s.trim(),k);check(obj.kind==='backup');if(confirm('合并备份中的 '+obj.ops.length+' 笔操作？')){let n=await merge(obj.ops);closePanel();toast('新增 '+n+' 笔操作')}});break}
 }}
document.addEventListener('click',e=>{
 let el=e.target.closest('[data-a]');if(!el)return
 let [a,...args]=el.dataset.a.split(' ')
 if(dialog.open&&a.startsWith('save'))el.disabled=true
 act(a,args,el).catch(error).finally(()=>el.disabled=false)
})
document.addEventListener('change',async e=>{
 let x=e.target
 try{
 if(x.dataset.toggle){openEditor();by(draft.plugins,x.dataset.toggle).on=x.checked;await saveTemplate(draft)}
 if(x.id==='book'){localStorage.book=tid=x.value;rebuild();render()}
 if(['day','start','end'].includes(x.id)&&x.value){
 if(x.id==='day')date=x.value
 if(x.id==='start'){start=x.value;if(start>end)end=start}
 if(x.id==='end'){end=x.value;if(start>end)start=end}
 render()}
 }catch(ex){error(ex);render()}
})
boot()

