import test from 'node:test'
import assert from 'node:assert/strict'
import {api,themes} from '../core.mjs'
import {seedProducts,quote} from '../public/data.js'
import {quotePdf,zip} from '../public/exports.js'
const env={PRINTHUB_ADMIN_EMAIL:'owner@example.com',PRINTHUB_ADMIN_PASSWORD:'local-test-owner'}
function fixture(){
 const records=new Map()
 const db={
  get:key=>structuredClone(records.get(key)),
  put:(key,value)=>records.set(key,structuredClone(value)),
  del:key=>records.delete(key),
  insert(key,value){if(records.has(key))return false;this.put(key,value);return true},
  list(prefix){return [...records.keys()].filter(key=>key.startsWith(prefix)).map(key=>this.get(key))}
 }
 return async (path,body,cookie='')=>{
  const headers={'Content-Type':'application/json',Cookie:cookie}
  const r=await api(new Request('https://printhub.test/api/'+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined}),db,env)
  return {status:r.status,session:r.headers.get('set-cookie')?.split(';')[0],...await r.json()}
 }
}
test('25 apparel styles with waffle-knit and independently applied bulk tiers',()=>{
 assert.equal(seedProducts.length,25)
 assert.ok(seedProducts.some(p=>p.shape==='waffle'))
 const [first,,polo]=seedProducts
 const lines=[{product:first.id,color:'black',quantities:{M:60}},{product:first.id,color:'cream',quantities:{S:39}},{product:polo.id,color:'navy',quantities:{M:30}}]
 assert.equal(quote(lines,seedProducts)[0].rate,219)
 lines[1].quantities.S++
 const rates=quote(lines,seedProducts)
 assert.deepEqual(rates.map(x=>x.rate),[189,189,polo.tiers[0][1]])
 assert.equal(rates[0].total+rates[1].total,18900)
})
test('owner catalogue and themes, quote revisions, proof approval, tracking and snapshot isolation',async()=>{
 const call=fixture()
 const owner=await call('auth/login',{email:env.PRINTHUB_ADMIN_EMAIL,password:env.PRINTHUB_ADMIN_PASSWORD})
 const buyer=await call('auth/register',{email:'buyer@example.com',name:'Buyer',password:'local-test-user'})
 const other=await call('auth/register',{email:'other@example.com',name:'Other',password:'local-test-user'})
 assert.equal(owner.user.role,'owner')
 assert.equal((await call('admin',undefined,buyer.session)).status,403)
 assert.equal((await call('admin',undefined,owner.session)).themes.length,10)
 const saved=await call('admin/settings',{name:'PrintHub',theme:themes.at(-1),announcement:'Custom teamwear',announcementOn:true,whatsapp:'+91 99999 99999',slides:[{title:'New collection'}]},owner.session)
 assert.equal(saved.settings.announcement,'Custom teamwear')
 assert.equal(saved.settings.whatsapp,'919999999999')
 const p=seedProducts[0]
 const newProduct=await call('admin/product',{...p,id:'new-style',name:'New apparel'},owner.session)
 assert.equal(newProduct.status,200)
 assert.equal((await call('catalogue')).products.length,26)
 const line={product:p.id,color:'black',quantities:{M:100},design:{front:[],back:[]}}
 await call('draft',{lines:[line]},buyer.session)
 assert.equal((await call('draft',undefined,buyer.session)).draft.lines[0].quantities.M,100)
 const id=crypto.randomUUID(),body={id,lines:[line],pin:'560001',deadline:'2027-02-01',phone:'9999999999'}
 const enquiry=await call('orders',body,buyer.session)
 assert.equal(enquiry.status,201)
 assert.equal((await call('orders',body,buyer.session)).order.ref,enquiry.order.ref)
 assert.equal((await call('orders/'+id,undefined,other.session)).status,404)
 const endpoint='admin/order/'+id
 await call(endpoint,{action:'quote',amount:19000},owner.session)
 const q=await call(endpoint,{action:'quote',amount:19500},owner.session)
 assert.equal(q.order.quotes.length,2)
 await call(endpoint,{action:'payment',amount:1000,type:'Customer payment'},owner.session)
 await call(endpoint,{action:'status',status:'Order confirmed'},owner.session)
 assert.equal((await call(endpoint,{action:'status',status:'In production'},owner.session)).status,400)
 const proof=await call(endpoint,{action:'proof',note:'Front print'},owner.session)
 assert.equal((await call('orders/'+id+'/approve',{proofId:proof.order.proofs[0].id},buyer.session)).status,200)
 const production=await call(endpoint,{action:'status',status:'In production'},owner.session)
 assert.equal(production.order.acceptedQuote.amount,19500)
 await call(endpoint,{action:'shipment',courier:'Courier',awb:'TRACK',link:'https://example.com/track'},owner.session)
 await call('admin/product',{...p,tiers:[[25,999]],chart:[{size:'M',chest:44,length:50}]},owner.session)
 const customer=(await call('orders/'+id,undefined,buyer.session)).order
 assert.equal(customer.shipments[0].awb,'TRACK')
 assert.equal(customer.estimates[0].rate,189)
 assert.deepEqual(customer.products[0].chart,p.chart)
 assert.equal(customer.ledger,undefined)
})
test('group response privacy and organizer lock',async()=>{
 const call=fixture()
 const buyer=await call('auth/register',{email:'group@example.com',password:'local-test-user'})
 const g=await call('groups',{product:'style-1',color:'black'},buyer.session)
 const path='groups/'+g.id
 assert.equal((await call(path,{size:'M',name:'Player',number:'5'})).status,200)
 assert.equal((await call(path)).responses,undefined)
 assert.equal((await call(path,undefined,buyer.session)).responses.length,1)
 await call(path+'/lock',{},buyer.session)
 assert.equal((await call(path,{size:'S',name:'Late'})).status,409)
})
test('quote PDF and production ZIP have correct file signatures',async()=>{
 assert.match(await quotePdf(['PrintHub','₹189']).text(),/^%PDF-1.4/)
 const bytes=new Uint8Array(await zip([['quantity.csv','size,pieces\nM,100']]).arrayBuffer())
 assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4])
})

test('owner uploads storefront images separately and preserves edited product order',async()=>{
 const call=fixture()
 const guest=await call('admin/media',{image:'data:image/png;base64,aGVsbG8='})
 assert.equal(guest.status,401)
 const owner=await call('auth/login',{email:env.PRINTHUB_ADMIN_EMAIL,password:env.PRINTHUB_ADMIN_PASSWORD})
 const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jzgAAAABJRU5ErkJggg=='
 const uploaded=await call('admin/media',{image:src},owner.session)
 assert.match(uploaded.url,/^\/api\/media\/[a-f0-9]{64}$/)
 const product=await call('admin/product',{...seedProducts[0],name:'Updated shirt',front:uploaded.url,back:src},owner.session)
 assert.equal(product.product.front,uploaded.url)
 assert.equal(product.product.back,uploaded.url)
 const catalogue=await call('catalogue')
 assert.equal(catalogue.products[0].name,'Updated shirt')
 assert.equal(catalogue.products[0].front,uploaded.url)
})

test('an unfinished draft preserves quote form fields but is not a valid enquiry',async()=>{
 const call=fixture()
 const buyer=await call('auth/register',{email:'draft@example.com',password:'local-test-draft'})
 const lines=[{product:'style-1',color:'black',quantities:{M:0},design:{front:[],back:[]}}]
 const form={pin:'560001',deadline:'2027-02-01',phone:'9999999999',notes:'Test draft'}
 assert.equal((await call('draft',{lines,form},buyer.session)).status,200)
 assert.deepEqual((await call('draft',undefined,buyer.session)).draft.form,form)
 assert.equal((await call('orders',{id:crypto.randomUUID(),lines,...form},buyer.session)).status,400)
})

test('studio history restores independent snapshots, supports redo and resets a changed branch',async()=>{
 const {createHistory}=await import('../public/studio-history.js')
 const history=createHistory(2)
 const design={text:'first'}
 history.push(design)
 design.text='second'
 assert.deepEqual(history.undo(design),{text:'first'})
 assert.equal(history.canRedo,true)
 assert.deepEqual(history.redo({text:'first'}),{text:'second'})
 history.undo(design)
 history.push({text:'third'})
 assert.equal(history.canRedo,false)
 history.clear()
 assert.equal(history.undo(design),null)
})

test('retail checkout uses server prices and support activity stays role scoped',async()=>{
 const call=fixture()
 const owner=await call('auth/login',{email:env.PRINTHUB_ADMIN_EMAIL,password:env.PRINTHUB_ADMIN_PASSWORD})
 const customer=await call('auth/register',{email:'retail@example.com',password:'customer-password'})
 const item=seedProducts[0]
 const lines=[{product:item.id,color:'black',quantities:{M:2},design:{front:[],back:[]},price:1}]
 const body={id:crypto.randomUUID(),lines,address:'Building 5, Main Road',phone:'9888888888',pin:'560001'}
 assert.equal((await call('checkout',body,customer.session)).status,409)
 await call('admin/product',{...item,retail:{enabled:true,price:250},surcharges:{black:10}},owner.session)
 const result=await call('checkout',body,customer.session)
 assert.equal(result.status,201)
 assert.equal(result.order.acceptedQuote.amount,520)
 assert.equal(result.order.kind,'retail')
 assert.equal((await call('checkout',body,customer.session)).status,200)
 const ticket=await call('support',{order:body.id,kind:'Damage claim',message:'Please review'},customer.session)
 assert.equal(ticket.status,201)
 assert.equal((await call('admin/support',undefined,customer.session)).status,403)
 assert.equal((await call('admin/support/'+ticket.ticket.id,{state:'Resolved',message:'Reviewed'},owner.session)).status,200)
 assert.equal((await call('support',undefined,customer.session)).tickets[0].replies[0].message,'Reviewed')
 assert.ok((await call('admin/audit',undefined,owner.session)).entries.some(x=>x.event==='Updated support request'))
})

test('bulk catalogue edits adjust only selected styles and preserve unrelated listings',async()=>{
 const call=fixture()
 const owner=await call('auth/login',{email:env.PRINTHUB_ADMIN_EMAIL,password:env.PRINTHUB_ADMIN_PASSWORD})
 const id=seedProducts[0].id
 assert.equal((await call('admin/products-bulk',{ids:[id],visibility:'hide',percentage:10})).status,401)
 const changed=await call('admin/products-bulk',{ids:[id],visibility:'hide',percentage:10},owner.session)
 assert.equal(changed.count,1)
 const catalogue=await call('catalogue')
 assert.equal(catalogue.products.length,seedProducts.length-1)
 assert.deepEqual(catalogue.products[0].tiers,seedProducts[1].tiers)
 const all=await call('admin',undefined,owner.session)
 assert.equal(all.products[0].tiers[0][1],273.9)
})

test('all listed colors have front and back image sources across product and editor',async()=>{
 const {garmentPhoto,collectionImages}=await import('../public/collection.js')
 const {access}=await import('node:fs/promises')
 for(const product of seedProducts){
  for(const color of product.colors){
   for(const side of ['front','back']){
    for(const editable of [false,true]){
     const preview=garmentPhoto(product,color,side,{editable})
     assert.match(preview.source,/^\/images\//,product.name+' '+color+' '+side)
     assert.equal(preview.reference,false,product.name+' '+color+' '+side)
     assert.ok(preview.source.includes('/'+color+'/')||preview.source.endsWith('/blank-'+color+'.webp'))
     await access(new URL('../public'+preview.source,import.meta.url))
    }
   }
   const photos=collectionImages(product,color)
   if(photos)for(const path of Object.values(photos))await access(new URL('../public'+path,import.meta.url))
  }
 }
 for(const id of ['style-5','style-6','style-10','style-11','style-12','style-14','style-19','style-25']){
  const product=seedProducts.find(p=>p.id===id)
  for(const color of product.colors){
   const front=garmentPhoto(product,color,'front',{editable:true}).source
   assert.equal(front,collectionImages(product,color).front)
   assert.match(front,/\?v=2$/)
  }
 }
 const redVneck=garmentPhoto(seedProducts[1],'red','back',{editable:true})
 assert.equal(redVneck.reference,false)
 assert.match(redVneck.source,/style-2\/colors\/red\/back.webp$/)
 const creamOversized=garmentPhoto(seedProducts[3],'cream','back',{editable:true})
 assert.equal(creamOversized.reference,false)
 assert.match(creamOversized.source,/style-4\/colors\/cream\/back.webp$/)
})
