export const DAY=86400000,serial=d=>d/DAY+25569,dt=n=>new Date((n-25569)*DAY)
export const today=()=>serial(Date.parse(new Date().toLocaleDateString('sv-SE',{timeZone:'America/Toronto'})+'T00:00:00Z'))
export const monday=n=>n-(n+5)%7
export const flex=['Groceries','Cafeteria','Fuel','Presto','Dining']
export const cents=v=>Math.round(v*100)
export function bounds(mode,now,offset){
 const d=dt(now),y=d.getUTCFullYear(),m=d.getUTCMonth(),start=(y,m)=>serial(Date.UTC(y,m,1))
 if(mode==='week'){const a=monday(now)+7*offset;return [a,a+7]}
 if(mode==='month')return [start(y,m+offset),start(y,m+offset+1)]
 return [start(y+offset,0),start(y+offset+1,0)]
}
export function board(data,mode,now,offset){
 const [start,stop]=bounds(mode,now,offset),end=Math.min(stop-1,now)
 const first=bounds('month',end,0)[0],year=dt(end).getUTCFullYear(),rows=new Map(),events=[]
 const row=c=>{if(!rows.has(c))rows.set(c,{c,spent:0,hold:0,gross:0,plan:null,saved:null,month:null,monthUse:0});return rows.get(c)}
 const [yr]=bounds('year',end,0)
 const [ms,me]=bounds('month',end,0)
 let issues=0,weekly=0,used=0,cap=0,net=0,pending=0,expected=0,monthSpent=0,monthlyCap=0
 for(const [n,c,v] of data.budgets){
 if(!Number.isFinite(v))continue
 const p=row(c)
 if(n===first)p.month=cents(v)
 if(mode==='year'&&n>=start&&n<stop)p.plan=(p.plan??0)+cents(v)
 if(mode==='month'&&n===first)p.plan=cents(v)
 if(mode==='week'&&n===first&&flex.includes(c))p.plan=Math.round(v*1200/52)
 }
 for(const [n,c,,, , ,close] of data.funds)if(n===first&&Number.isFinite(close))row(c).saved=cents(close)
 for(const [n,name,t,c,v,s] of data.rows){
 if(s==='Duplicate')continue
 if(!Number.isFinite(n)){issues++;continue}
 if(n<Math.min(start,first)||n>=end+1)continue
 if(!Number.isFinite(v)||!['Posted','Pending'].includes(s)||s==='Review'||t==='Unknown'){issues++;continue}
 if(!['Expense','Refund'].includes(t))continue
 const p=row(c||'Unclassified'),a=-cents(v),hold=s==='Pending',charge=hold?Math.max(0,a):a
 if(!c||c==='Unclassified')issues++
 if(n>=first){p.monthUse+=charge;if(hold&&p.saved!==null)p.saved-=charge}
 if(n<start)continue
 events.push({n,name:name||p.c,c:p.c,a,s})
 if(hold){p.hold+=charge;pending+=charge}else{p.spent+=a;p.gross+=Math.max(a,0);net+=a}
 }
 for(const p of rows.values()){
 p.left=p.plan===null?null:p.plan-p.spent-p.hold
 p.monthLeft=p.month===null?null:p.month-p.monthUse
 if(p.plan!==null){cap+=p.plan;used+=p.spent+p.hold}
 if(flex.includes(p.c)&&p.month!==null){weekly+=Math.round(p.month*12/52);monthlyCap+=p.month;monthSpent+=p.monthUse;expected+=p.month*(end-ms+1)/(me-ms)}
 }
 const preview=!offset&&year===2026&&now>=serial(Date.UTC(2026,11,28))
 const list=[...rows.values()].sort((a,b)=>(flex.includes(b.c)-flex.includes(a.c))||b.gross-a.gross)
 return {start,stop,end,net,pending,list,events,cap,used,issues,preview,weekly,monthlyCap,monthSpent,pace:monthSpent-Math.round(expected)}
}
