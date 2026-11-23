const money=amount=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(amount)
const shortDate=value=>value?new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short'}):'—'
const flow=['New enquiry','Quote sent','Order confirmed','In production','Dispatched','Delivered']
const past=day=>new Date().toISOString().slice(0,10)>=day
const sum=(rows,get)=>rows.reduce((value,row)=>value+get(row),0)
const quoteValue=o=>o.acceptedQuote?.amount??o.quotes?.at(-1)?.amount??0
const paid=o=>sum(o.ledger||[],x=>x.type==='Customer payment'?x.amount:x.type==='Refund'?-x.amount:0)
const costs=o=>sum(o.ledger||[],x=>['Vendor payment','Expense'].includes(x.type)?x.amount:0)
const confirmed=o=>flow.indexOf(o.status)>=2
const due=o=>confirmed(o)?Math.max(0,quoteValue(o)-paid(o)):0
const next=o=>{
 if(o.status==='Delivered')return ''
 if(o.changes.some(x=>x.state==='Pending'))return 'Review requested change'
 if(o.status==='New enquiry')return 'Prepare quote'
 if(o.proofs.length&&!o.proofs.at(-1).approvedAt)return 'Awaiting artwork approval'
 if(o.productionDate&&past(o.productionDate)&&o.status==='In production')return 'Check production milestone'
 if(o.followup&&past(o.followup))return 'Follow up with customer'
 return ''
}
export function ownerOverview(box,orders,helpers){
 const {esc}=helpers
 const ordersInProduction=orders.filter(o=>o.status==='In production').length
 const allAttention=orders.filter(next)
 const schedule=orders.filter(o=>o.productionDate).sort((a,b)=>a.productionDate.localeCompare(b.productionDate))
 const stats=[['Open enquiries',orders.filter(o=>!confirmed(o)).length,'New and quoted'],['In production',ordersInProduction,'Confirmed jobs on the floor'],['Confirmed value',money(sum(orders.filter(confirmed),quoteValue)),'Accepted order totals'],['Balance due',money(sum(orders,due)),'Across confirmed orders']]
 box.innerHTML='<div class="owner-heading"><div><h2>Operations overview</h2><p>Follow enquiries, production and payments in one place.</p></div><button class="button" id="open-queue">Open order queue</button></div><div class="owner-metrics">'+stats.map(([label,value,caption])=>'<div class="panel metric"><span>'+label+'</span><strong>'+value+'</strong><small>'+caption+'</small></div>').join('')+'</div><div class="owner-overview"><section class="panel stack"><h3>Needs attention</h3>'+(allAttention.length?allAttention.slice(0,8).map(o=>'<a class="owner-action" href="/admin/order/'+esc(o.id)+'"><div><strong>'+esc(o.ref)+'</strong><p>'+esc(o.name)+'</p></div><span class="owner-chip">'+esc(next(o))+'</span></a>').join(''):'<p class="owner-empty">No orders need immediate action.</p>')+'</section><section class="panel stack"><h3>Production calendar</h3>'+(schedule.length?schedule.slice(0,8).map(o=>'<a class="owner-action" href="/admin/order/'+esc(o.id)+'"><div><strong>'+shortDate(o.productionDate)+'</strong><p>'+esc(o.ref)+'</p></div><span>'+esc(o.vendors.at(-1)?.name||'Vendor pending')+'</span></a>').join(''):'<p class="owner-empty">Production dates appear here once scheduled on an order.</p>')+'</section></div><section class="panel stack"><h3>Order pipeline</h3><div class="owner-pipeline">'+flow.map(status=>{const n=orders.filter(o=>o.status===status).length;return '<div><span>'+status+'</span><strong>'+n+'</strong></div>'}).join('')+'</div></section>'
 box.querySelector('#open-queue').onclick=helpers.queue
}
export function ownerQueue(box,orders,helpers){
 const {esc,exportRows}=helpers
 box.innerHTML='<div class="owner-heading"><div><h2>'+esc(helpers.title||'Order queue')+'</h2><p>Search and triage enquiries, quotes and active jobs.</p></div><button id="export-orders" class="button secondary">Export filtered orders</button></div><div class="panel stack"><div class="columns"><label>Search<input id="order-search" type="search" placeholder="Reference, customer, phone or PIN"></label><label>Status<select id="order-filter"><option>All statuses</option>'+flow.map(status=>'<option>'+status+'</option>').join('')+'</select></label></div><div class="row"><label class="owner-inline"><input type="checkbox" id="needs-attention"> Needs attention</label><label class="owner-inline"><input type="checkbox" id="balance-due"> Balance due</label></div><p id="order-count" class="help"></p><div id="order-list" class="table-scroll"></div></div>'
 let filtered=[]
 function draw(){
  const value=id=>box.querySelector('#'+id).value
  const query=value('order-search').toLowerCase().trim(),status=value('order-filter')
  filtered=orders.filter(o=>(!query||[o.ref,o.name,o.email,o.phone,o.pin].some(v=>String(v??'').toLowerCase().includes(query)))&&(status==='All statuses'||o.status===status)&&(!box.querySelector('#needs-attention').checked||next(o))&&(!box.querySelector('#balance-due').checked||due(o)>0))
  box.querySelector('#order-count').textContent=filtered.length+' of '+orders.length+' orders'
  box.querySelector('#order-list').innerHTML=filtered.length?'<table><thead><tr><th>Reference</th><th>Customer</th><th>Status</th><th>Pieces</th><th>Deadline</th><th>Quote</th><th>Balance</th></tr></thead><tbody>'+filtered.map(o=>'<tr><td><a href="/admin/order/'+esc(o.id)+'"><strong>'+esc(o.ref)+'</strong></a></td><td>'+esc(o.name)+'</td><td><span class="owner-chip">'+esc(o.status)+'</span></td><td>'+o.quantity+'</td><td>'+shortDate(o.deadline)+'</td><td>'+(quoteValue(o)?money(quoteValue(o)):'—')+'</td><td>'+(due(o)?money(due(o)):'—')+'</td></tr>').join('')+'</tbody></table>':'<p class="owner-empty">No orders match these filters.</p>'
 }
 box.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',draw))
 box.querySelector('#export-orders').onclick=()=>exportRows('printhub-orders.csv',[['Reference','Customer','Status','Quantity','Deadline','Quote INR','Paid INR','Due INR'],...filtered.map(o=>[o.ref,o.name,o.status,o.quantity,o.deadline,quoteValue(o),paid(o),due(o)])])
 draw()
}
export function ownerReports(box,orders,helpers){
 const {esc,exportRows}=helpers
 const active=orders.filter(confirmed)
 const vendors=new Map()
 for(const order of orders)for(const entry of order.vendors){
  const name=entry.name.trim(),list=vendors.get(name)||[]
  list.push(entry);vendors.set(name,list)
 }
 const entries=[...vendors.entries()].map(([name,list])=>[name,list.length,sum(list,x=>x.cost)])
 const totals=[['Confirmed order value',sum(active,quoteValue)],['Payments received',sum(orders,paid)],['Outstanding on confirmed',sum(orders,due)],['Recorded costs',sum(orders,costs)]]
 box.innerHTML='<div class="owner-heading"><div><h2>Finance & reporting</h2><p>Compare confirmed value, receipts, balances and vendor quotes.</p></div><button class="button secondary" id="export-ledger">Export ledger</button></div><div class="owner-metrics">'+totals.map(([name,n])=>'<div class="panel metric"><span>'+name+'</span><strong>'+money(n)+'</strong></div>').join('')+'</div><section class="panel stack"><h3>Receivables</h3><div class="table-scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Confirmed value</th><th>Received</th><th>Balance</th><th>Recorded costs</th></tr></thead><tbody>'+active.map(o=>'<tr><td><a href="/admin/order/'+esc(o.id)+'">'+esc(o.ref)+'</a></td><td>'+esc(o.name)+'</td><td>'+money(quoteValue(o))+'</td><td>'+money(paid(o))+'</td><td>'+money(due(o))+'</td><td>'+money(costs(o))+'</td></tr>').join('')+'</tbody></table></div>'+(active.length?'':'<p class="owner-empty">Confirmed orders and their balances will appear here.</p>')+'</section><section class="panel stack"><h3>Vendor quote history</h3>'+(entries.length?'<div class="table-scroll"><table><thead><tr><th>Vendor</th><th>Quotes</th><th>Total quoted</th></tr></thead><tbody>'+entries.map(([name,count,total])=>'<tr><td>'+esc(name)+'</td><td>'+count+'</td><td>'+money(total)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="owner-empty">Record vendor quotes on an order to compare them here.</p>')+'</section>'
 box.querySelector('#export-ledger').onclick=()=>exportRows('printhub-ledger.csv',[['Reference','Date','Type','Amount INR','Payment reference'],...orders.flatMap(o=>o.ledger.map(x=>[o.ref,x.date,x.type,x.amount,x.ref]))])
}

export function ownerBoard(box,orders,{esc,move}){
 const now=new Date().toISOString().slice(0,10)
 const visible=orders.filter(o=>o.status!=='Delivered')
 const ready=visible.filter(o=>o.status==='Order confirmed'&&o.proofs.at(-1)?.approvedAt).length
 const overdue=visible.filter(o=>o.deadline&&o.deadline<now).length
 box.innerHTML='<div class="owner-heading"><div><h2>Production board</h2><p>Review readiness and move jobs through production.</p></div></div><div class="owner-metrics"><div class="panel metric"><span>Active jobs</span><strong>'+visible.length+'</strong></div><div class="panel metric"><span>Ready to print</span><strong>'+ready+'</strong></div><div class="panel metric"><span>Past deadline</span><strong>'+overdue+'</strong></div><div class="panel metric"><span>Awaiting artwork</span><strong>'+visible.filter(o=>confirmed(o)&&!o.proofs.at(-1)?.approvedAt).length+'</strong></div></div><div class="production-board" aria-label="Order stages"></div>'
 const board=box.querySelector('.production-board')
 function card(o){
  const proof=o.proofs.at(-1)
  const notes=[o.quotes.length?'Quote ready':'Quote needed',proof?.approvedAt?'Proof approved':proof?'Proof pending':'No proof',o.shipments.length?'Tracking added':'No tracking']
  return '<article class="production-card" draggable="true" data-job="'+esc(o.id)+'"><a href="/admin/order/'+esc(o.id)+'"><strong>'+esc(o.ref)+'</strong><span>'+esc(o.name)+'</span></a><div class="production-card-meta"><span>'+o.quantity+' pieces</span><span'+(o.deadline&&o.deadline<now&&o.status!=='Delivered'?' class="production-late"':'')+'>'+shortDate(o.deadline)+'</span></div><div class="production-checks">'+notes.map(x=>'<span>'+x+'</span>').join('')+'</div><label>Move to<select data-move="'+esc(o.id)+'">'+flow.map(x=>'<option'+(x===o.status?' selected':'')+'>'+x+'</option>').join('')+'</select></label></article>'
 }
 board.innerHTML=flow.map(status=>{const items=orders.filter(o=>o.status===status);return '<section class="production-lane" data-lane="'+esc(status)+'"><h3>'+status+' <span>'+items.length+'</span></h3>'+(items.length?items.map(card).join(''):'<p class="owner-empty">No jobs in this stage.</p>')+'</section>'}).join('')
 let moving=false
 async function request(id,status,control){
  const order=orders.find(o=>o.id===id)
  if(!order||order.status===status||moving)return
  moving=true
  if(control)control.disabled=true
  try{await move(order,status)}finally{if(control){control.value=order.status;control.disabled=false}moving=false}
 }
 for(const el of board.querySelectorAll('[data-job]'))el.ondragstart=e=>e.dataTransfer.setData('text/plain',el.dataset.job)
 for(const lane of board.querySelectorAll('[data-lane]')){
  lane.ondragover=e=>{e.preventDefault();lane.classList.add('is-drop-target')}
  lane.ondragleave=e=>{if(!lane.contains(e.relatedTarget))lane.classList.remove('is-drop-target')}
  lane.ondrop=e=>{e.preventDefault();lane.classList.remove('is-drop-target');request(e.dataTransfer.getData('text/plain'),lane.dataset.lane)}
 }
 for(const control of board.querySelectorAll('[data-move]'))control.onchange=()=>request(control.dataset.move,control.value,control)
}
