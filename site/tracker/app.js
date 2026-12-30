import {today,dt,serial,board,flex,cents} from './model.js'
const api='https://7ohwossu43.execute-api.us-east-1.amazonaws.com/tracker'
const $=id=>document.getElementById(id),put=(id,s)=>$(id).textContent=s
const cash=n=>n==null?'—':(n<0?'−$':'$')+(Math.abs(n)/100).toLocaleString('en-CA',{minimumFractionDigits:2,maximumFractionDigits:2})
const date=n=>dt(n).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
let pass='',phone,db,data,mode='week',offset=0,selected='Groceries',result,busy=false,locked=false
const request=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
const save=async (k,v)=>request(db.transaction('keys','readwrite').objectStore('keys').put(v,k))
const read=k=>request(db.transaction('keys').objectStore('keys').get(k))
async function start(){
 if(!/iPhone/.test(navigator.userAgent)||navigator.standalone!==true)return
 const open=indexedDB.open('personal-cfo',1)
 open.onupgradeneeded=()=>open.result.createObjectStore('keys')
 db=await request(open);phone=await read('phone')
 const paired=await read('paired')
 $('login').hidden=false
 $('againLabel').hidden=$('codeLabel').hidden=!!paired
 put('welcome',paired?'Welcome back':'Pair this iPhone')
 put('instruction',paired?'Enter your tracker password.':'Paste your private setup code and choose a new tracker password with at least 12 characters. Keep this app’s website data.')
 if(!paired){$('pw').autocomplete='new-password';put('submit','Pair and unlock')}
}
async function post(body){
 const r=await fetch(api,{method:'POST',cache:'no-store',credentials:'omit',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
 if(!r.ok)throw Error(r.status===409?'Already paired or request expired. Check the phone clock and try unlocking.':r.status===403?'Check the password, pairing code and device.':'Tracker unavailable. Retry shortly.')
 return r.json()
}
async function get(){
 const stamp=Date.now(),msg=new TextEncoder().encode('yg-tracker:read:'+stamp)
 const bytes=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},phone.privateKey,msg)
 return post({op:'read',stamp,signature:btoa(String.fromCharCode(...new Uint8Array(bytes))),pw:pass})
}
$('login').onsubmit=async e=>{
 e.preventDefault();$('submit').disabled=true;put('error','')
 try{
 pass=$('pw').value
 if(!await read('paired')){
 if(!phone){phone=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);await save('phone',phone);phone=await read('phone')}
 if(pass!==$('again').value)throw Error('Passwords do not match.')
 try{await post({op:'pair',code:$('code').value.trim(),pw:pass,pub:await crypto.subtle.exportKey('jwk',phone.publicKey)})}
 catch(err){if(!err.message.includes('Already paired'))throw err}
 }
 const value=await get()
 await save('paired',true);$('login').reset();$('gate').hidden=true;$('lock').hidden=$('app').hidden=false;load(value)
 }catch(err){pass='';put('error',err.message)}
 finally{$('submit').disabled=false}
}
function lock(){locked=true;pass='';$('app').hidden=true;location.reload()}
$('lock').onclick=lock
document.addEventListener('visibilitychange',()=>{if(document.hidden&&pass)lock()})
window.addEventListener('pagehide',()=>{if(pass){$('app').hidden=true;pass='';locked=true}})
window.addEventListener('pageshow',()=>{if(locked)location.reload()})
function load(v){
 if(locked)return
 if(v.waiting){put('sync','Waiting for the first Sheet sync.');return}
 data=v.data;const stale=Date.now()-Date.parse(v.updated)>15*60000
 put('sync',(stale?'Stale · ':'Synced ')+new Date(v.updated).toLocaleString('en-CA',{timeZone:'America/Toronto',dateStyle:'short',timeStyle:'short'}))
 $('sync').className=stale?'red':''
 render()
}
async function refresh(){if(!pass||busy||$('app').hidden)return;busy=true;try{load(await get())}catch{put('sync','Refresh failed · Older data');$('sync').className='red'}finally{busy=false}}
$('refresh').onclick=refresh;setInterval(refresh,60000)
function node(parent,tag,text,cls=''){const e=document.createElement(tag);e.textContent=text;e.className=cls;parent.append(e);return e}
function figure(parent,label,v){const el=node(parent,'div','');node(el,'small',label);node(el,'b',cash(v),v<0?'red':'')}
function line(id,k,v){const el=node($(id),'div','','line');node(el,'span',k);node(el,'strong',cash(v),v<0?'red':'')}
const colors=['#157064','#e59c45','#7566b5','#d65c54','#4675a6','#809845','#b97499','#876451']
function choose(c){selected=c;$('pick').value=c;inspect();$('check').scrollIntoView({behavior:'smooth'})}
function inspect(){
 if(!result)return
 const p=result.list.find(x=>x.c===selected);if(!p){put('numbers','');put('preview','');put('hint','Choose a category with a budget or recorded activity.');return}
 for(const el of $('rows').children)el.classList.toggle('selected',el.dataset.category===selected)
 put('numbers','');const amount=$('amount'),cost=cents(Number(amount.value))
 const space=p.saved??p.monthLeft
 figure($('numbers'),'Spent',p.spent);figure($('numbers'),'Pending',p.hold);figure($('numbers'),'Saved left',p.saved)
 const out=$('preview');out.replaceChildren()
 if(!amount.validity.valid||!Number.isFinite(cost)||cost<0){put('preview','Enter a positive price with up to two decimals.');return}
 const after=n=>n==null?null:n-cost
 const values=node(out,'div','','line')
 figure(values,mode+' budget',p.plan);figure(values,cost?'After price':'Period left',after(p.left))
 figure(values,p.saved==null?'Month left':'Reserve left',after(space))
 const gap=after(space)
 const message=after(p.left)<0&&mode!=='week'&&p.saved===null?'Over the period budget by '+cash(-after(p.left))+'. Identify an offset before buying.':gap==null?'No monthly allocation for this period.':gap<0?'Short by '+cash(-gap)+'. Wait or identify a funded category to reduce.':after(p.left)<0&&mode==='week'?'Above weekly pace. Check whether this covers later weeks.':p.saved!=null&&after(p.monthLeft)<0?'Earlier reserves cover the monthly gap.':'Check upcoming bills before spending.'
 node(out,'p',message,gap<0||after(p.left)<0?'red':'')
 put('hint',(p.plan==null?'No '+mode+' allocation. ':'')+'Month and reserve balances are as of '+date(result.end)+'. Saved includes this month’s allocation. Preview only.'+(cost>5000?' Allow 48 hours for unplanned nonessentials.':''))
}
function render(){
 if(!data)return
 const now=today(),jan=serial(Date.UTC(2027,0,1)),preview=now<jan&&offset===0
 result=board(data,mode,Math.max(jan,now),offset)
 const {start,stop,net,pending,cap,used,events,list,issues,pace,monthlyCap,monthSpent}=result
 for(const id of ['week','month','year'])$(id).classList.toggle('active',id===mode)
 $('forward').disabled=offset>=0
 put('period',mode==='week'?date(start)+' – '+date(stop-1):mode==='year'?dt(start).getUTCFullYear():dt(start).toLocaleDateString('en-CA',{timeZone:'UTC',month:'long',year:'numeric'}))
 put('scope',(preview?'January plan preview · ':'')+'Net recorded spending')
 put('total',cash(net));put('stats','')
 figure($('stats'),mode==='week'?'Flexible guide':'Allocation',cap||null);figure($('stats'),'Pending',pending);figure($('stats'),mode==='week'?'Flexible left':'Plan left',cap?cap-used:null)
 put('status','Provisional · '+(events.length?'Recorded activity only.':'No purchases recorded.')+(mode==='week'?' Only five categories use weekly guides.':' Allocations include reserves.')+(monthlyCap&&!preview?' Flexible month: '+cash(monthSpent)+' of '+cash(monthlyCap)+' · '+cash(Math.abs(pace))+(pace>0?' above':' below')+' pace.':'')+(mode==='year'?' Future months are not available cash.':'')+(issues?' Review '+issues+' items.':''))
 put('pace','')
 if(monthlyCap){
 const week=mode==='week'?result:board(data,'week',result.end,0)
 const w=week.list.filter(p=>flex.includes(p.c)&&p.plan!=null)
 const spent=w.reduce((v,p)=>v+p.spent+p.hold,0)
 const guide=w.reduce((v,p)=>v+Math.max(0,Math.min(p.left,p.monthLeft)),0)
 line('pace','Week used',spent)
 line('pace','Month used',monthSpent)
 line('pace','Month left',monthlyCap-monthSpent)
 line('pace','Through Sunday',Math.max(0,Math.min(guide,week.weekly-spent,monthlyCap-monthSpent)))
 node($('pace'),'small','Five flexible categories through '+date(result.end)+', including pending charges. Monthly caps apply. '+(preview?'Plan preview.':cash(Math.abs(pace))+(pace>0?' above':' below')+' expected pace.'))
 }else put('pace','No flexible budget for this month.')
 for(const id of ['pick','rows','activity','balances','pie'])put(id,'')
 const total=list.reduce((t,p)=>t+p.gross,0)
 let a=-Math.PI/2,i=0
 for(const p of list){
 node($('pick'),'option',p.c).value=p.c
 const row=node($('rows'),'button','','row')
 row.dataset.category=p.c
 row.onclick=()=>choose(p.c)
 const name=node(row,'span',p.c)
 node(row,'span',cash(p.spent));node(row,'b',cash(p.left),p.left<0?'red':'')
 if(!p.gross)continue
 const b=a+Math.PI*2*p.gross/total,color=colors[i++%colors.length]
 const shape=document.createElementNS('http://www.w3.org/2000/svg','path')
 shape.setAttribute('d',p.gross===total?'M 0 -100 A100 100 0 1 1 0 100 A100 100 0 1 1 0 -100 Z':'M0 0 L'+100*Math.cos(a)+' '+100*Math.sin(a)+' A100 100 0 '+(b-a>Math.PI?1:0)+' 1 '+100*Math.cos(b)+' '+100*Math.sin(b)+' Z')
 shape.setAttribute('fill',color);shape.setAttribute('aria-label',p.c+' '+cash(p.gross));shape.onclick=row.onclick;$('pie').append(shape);a=b
 name.classList.add('swatch'+((i-1)%colors.length))
 }
 $('pie').toggleAttribute('hidden',!total)
 put('legend',total?'Tap a slice or category. Purchases '+cash(total)+' before refunds of '+cash(total-net)+'. Rows show net spending.':'The chart appears with the first posted purchase. Tap a category to check a price.')
 if(!list.some(p=>p.c===selected))selected=list[0]?.c||'Groceries'
 $('pick').value=selected;inspect()
 for(const [label,v] of [['Operating cash',data.cash[0]?.[0]],['After listed bills and cards',data.cash[3]?.[0]],['India trip',data.goals[0]?.[1]],['Emergency fund',data.goals[1]?.[1]],['Parents’ visit',data.goals[2]?.[1]],['Estimated net worth',data.balances[3]]])line('balances',label,Number.isFinite(v)?cents(v):null)
 for(const r of data.funds.filter(r=>r[0]===boundsForFunds(now)))line('balances',r[1],cents(r[6]))
 for(const e of events.sort((a,b)=>b.n-a.n))line('activity',date(e.n)+' · '+e.name+' · '+e.s,e.a)
 if(!events.length)put('activity','No recorded purchases or refunds.')
}
function boundsForFunds(now){return now-dt(now).getUTCDate()+1}
$('amount').oninput=inspect;$('pick').onchange=()=>{selected=$('pick').value;inspect()}
for(const id of ['week','month','year'])$(id).onclick=()=>{mode=id;offset=0;render()}
$('back').onclick=()=>{offset--;render()};$('forward').onclick=()=>{offset=Math.min(0,offset+1);render()};$('period').onclick=()=>{offset=0;render()}
start().catch(()=>put('error','Enable website storage, then reopen the Home Screen app.'))
