import {seedProducts,quote} from './public/data.js'
const encoder=new TextEncoder()
const storefrontBrand={name:'Printhub',logo:'/images/prinhub-logo.webp',brandingRevision:2}
export const defaults={...storefrontBrand,theme:'Foundry',announcement:'Bulk custom apparel for teams, events & brands',announcementOn:true,whatsapp:'',slides:[
 {title:'Your design.\nOur craft.',text:'Design custom tees, hoodies and jerseys for your team. Preview every detail, mix sizes and colours, and get one quote for the whole order.',image:'/images/hero.webp'},
 {title:'Built for\nyour team.',text:'Collect sizes, names and numbers in one place and see the finished look before you order.',image:'/images/hero-waffle.webp'},
 {title:'Make it\nyour own.',text:'Upload a logo, start with a template and create a design that looks like your team.',image:'/images/hero-team.webp'}
]}
export const themes=['Foundry','Light','Midnight','Ocean','Forest','Lavender','Cherry','Sand','Electric','Monochrome']
const statuses=['New enquiry','Quote sent','Order confirmed','In production','Dispatched','Delivered']
const uid=()=>crypto.randomUUID()
const hex=bytes=>[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('')
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)))
async function passwordHash(password,salt){
 const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits'])
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:300000,hash:'SHA-256'},key,256))
}
const text=(s,max=1000)=>String(s??'').trim().slice(0,max)
const now=()=>new Date().toISOString()
const positive=n=>Number.isFinite(Number(n))&&Number(n)>=0
const validImage=s=>typeof s==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=1800000
const image=s=>validImage(s)||/^\/images\/[a-z\d.-]+$/i.test(s||'')?s:''
const mediaPath=/^\/api\/media\/([a-f0-9]{64})$/
function publicImage(value){
 return image(value)||(typeof value==='string'&&mediaPath.test(value)?value:'')
}
async function storePublicImage(db,value){
 if(!validImage(value))return publicImage(value)
 const id=await digest(value)
 await db.insert('media:'+id,value)
 return '/api/media/'+id
}
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})}
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}})
const total=lines=>lines.reduce((n,l)=>n+Object.values(l.quantities).reduce((a,b)=>a+b,0),0)
const orderPublic=o=>{const {email,internal,ledger,qc,vendors,...visible}=o;return visible}
function checkedLines(input,products,{draft=false}={}){
 if(!Array.isArray(input)||!input.length||input.length>30)fail('Add between 1 and 30 order lines.')
 let artworkBytes=0
 return input.map(l=>{
  const p=products.find(x=>x.id===l.product&&x.published)
  if(!p||!p.colors.includes(l.color))fail('A selected product or colour is unavailable.')
  const quantities=Object.fromEntries(p.sizes.map(s=>[s,Number(l.quantities?.[s]??0)]))
  if(Object.values(quantities).some(n=>!Number.isInteger(n)||n<0||n>100000)||(!draft&&!Object.values(quantities).some(Boolean)))fail('Enter valid quantities and add at least one item to each order line.')
  const sides={}
  for(const side of ['front','back']){
   const layers=l.design?.[side]||[]
   if(!Array.isArray(layers)||layers.length>20)fail('Use up to 20 layers per side.')
   sides[side]=layers.map(a=>{
    if(!a||!['image','text'].includes(a.kind))fail('Invalid design layer.')
    const src=a.kind==='image'?image(a.src):''
    if(a.kind==='image'&&!src)fail('Invalid artwork file.')
    artworkBytes+=src.length
    if(artworkBytes>1250000)fail('Combined artwork is too large. Use smaller image files.')
    const bounded=(v,lo,hi,def)=>Number.isFinite(Number(v))?Math.max(lo,Math.min(hi,Number(v))):def
    return {kind:a.kind,src,text:text(a.text,180),slot:['player-name','player-number','team-name','team-logo'].includes(a.slot)?a.slot:undefined,x:bounded(a.x,0,300,150),y:bounded(a.y,0,320,140),width:bounded(a.width,10,300,90),height:bounded(a.height,8,300,40),rotation:bounded(a.rotation,-180,180,0),fill:/^#[\da-f]{6}$/i.test(a.fill)?a.fill:'#ffffff',font:['Arial','Georgia','Courier New'].includes(a.font)?a.font:'Arial'}
   })
  }
  const people=(Array.isArray(l.people)?l.people:[]).slice(0,10000).map(x=>({size:text(x.size,30),name:text(x.name,80),number:text(x.number,12)}))
  if(people.some(x=>!p.sizes.includes(x.size)))fail('The personalisation list contains an invalid size.')
  if(!draft&&people.length&&p.sizes.some(s=>people.filter(x=>x.size===s).length!==quantities[s]))fail('Match the personalisation list to the quantity of each size.')
  return {product:p.id,color:l.color,quantities,design:sides,people}
 })
}
function productInput(d){
 const sizes=[...new Set((d.sizes||[]).map(x=>text(x,30)).filter(Boolean))].slice(0,25)
 const colors=[...new Set((d.colors||[]).map(x=>text(x,30)).filter(Boolean))].slice(0,25)
 const tiers=(d.tiers||[]).map(x=>[Number(x[0]),Number(x[1])]).sort((a,b)=>a[0]-b[0])
 if(!text(d.name,100)||!sizes.length||!colors.length||!tiers.length||tiers.some((x,i)=>!Number.isSafeInteger(x[0])||x[0]<1||!positive(x[1])||(i&&x[0]===tiers[i-1][0])))fail('Provide a name, sizes, colours and unique valid pricing tiers.')
 return {...d,id:/^[a-z0-9-]{1,80}$/i.test(d.id)?d.id:uid(),name:text(d.name,100),category:text(d.category,60)||'T-shirts',fabric:text(d.fabric,80),sizes,colors,tiers,chart:(d.chart||[]).filter(x=>sizes.includes(x.size)&&positive(x.chest)&&positive(x.length)).slice(0,25),unit:d.unit==='in'?'in':'cm',front:publicImage(d.front),back:publicImage(d.back),surcharges:Object.fromEntries(colors.map(c=>[c,positive(d.surcharges?.[c])?Number(d.surcharges[c]):0])),printFee:positive(d.printFee)?Number(d.printFee):0,published:!!d.published,retail:d.retail?.enabled&&Number(d.retail.price)>0&&Number.isFinite(Number(d.retail.price))?{enabled:true,price:Number(d.retail.price)}:{enabled:false}}
}
export async function api(req,db,env={}){
 try{
  const url=new URL(req.url)
  const route=url.pathname.slice(5).split('/').filter(Boolean)
  const method=req.method
  if(route[0]==='media'&&method==='GET'){
   const id=url.pathname.match(mediaPath)?.[1]
   const data=id?await db.get('media:'+id):null
   if(!validImage(data))return new Response('Not found',{status:404})
   const [kind, encoded]=data.split(',')
   return new Response(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{headers:{'Content-Type':kind.slice(5,-7),'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=31536000, immutable'}})
  }
  if(!['GET','POST'].includes(method))fail('Method not allowed.',405)
  if(method==='POST'&&(req.headers.get('origin')&&req.headers.get('origin')!==url.origin||!req.headers.get('content-type')?.startsWith('application/json')))fail('Invalid request.',403)
  let d={}
  if(method==='POST'){const raw=await req.text();if(raw.length>3900000)fail('Upload is too large.',413);try{d=JSON.parse(raw)}catch{fail('Invalid request.')}if(!d||typeof d!=='object'||Array.isArray(d))fail('Invalid request.')}
  const products=await db.get('products')||seedProducts
  const savedSettings=await db.get('settings')
  const settings=savedSettings?.brandingRevision===storefrontBrand.brandingRevision
   ?savedSettings:savedSettings?.brandingRevision===1
    ?{...savedSettings,name:savedSettings.name==='Prinhub'?storefrontBrand.name:savedSettings.name}
    :{...defaults,...savedSettings,...storefrontBrand}
  const token=req.headers.get('cookie')?.match(/(?:^|; )ph_session=([a-f0-9-]+)/)?.[1]
  const sessionKey=token?'session:'+await digest(token):null
  const session=sessionKey?await db.get(sessionKey):null
  const user=session&&session.expires>Date.now()?session.user:null
  const needUser=()=>{if(!user)fail('Sign in to continue.',401)}
  const needOwner=()=>{needUser();if(user.role!=='owner')fail('Owner access is required.',403)}
  const cookie=(value,age)=>'ph_session='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(url.protocol==='https:'?'; Secure':'')
  if(route[0]==='catalogue'&&method==='GET')return json({products:products.filter(p=>p.published),settings,user})
  if(route[0]==='auth'&&method==='POST'){
   if(route[1]==='logout'){if(sessionKey)await db.del(sessionKey);return json({ok:true},200,{'Set-Cookie':cookie('',0)})}
   const email=text(d.email,160).toLowerCase(), password=String(d.password??'')
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||password.length>128)fail('Enter a valid email and a password of 8–128 characters.')
   const key='user:'+email
   let account=await db.get(key)
   const owner=email===String(env.PRINTHUB_ADMIN_EMAIL||'').toLowerCase()&&!!env.PRINTHUB_ADMIN_PASSWORD
   const ip=req.headers.get('cf-connecting-ip')||'local'
   const rateKey='auth-rate:'+await digest(ip+':'+email)
   const attempts=await db.get(rateKey)
   if(attempts?.until>Date.now()&&attempts.count>=12)fail('Too many attempts. Try again in 15 minutes.',429)
   await db.put(rateKey,{until:attempts?.until>Date.now()?attempts.until:Date.now()+900000,count:attempts?.until>Date.now()?attempts.count+1:1})
   if(route[1]==='register'){
    if(owner||account)fail('This email is already registered.',409)
    const salt=uid()
    account={email,name:text(d.name,80)||email.split('@')[0],role:'customer',salt,hash:await passwordHash(password,salt)}
    if(!await db.insert(key,account))fail('This email is already registered.',409)
   }else if(route[1]==='login'){
    if(owner){
     if(await digest(password)!==await digest(env.PRINTHUB_ADMIN_PASSWORD))fail('Email or password is incorrect.',401)
     account={email,name:'Owner',role:'owner'}
    }else if(!account||await passwordHash(password,account.salt)!==account.hash)fail('Email or password is incorrect.',401)
   }else fail('Page unavailable.',404)
   await db.del(rateKey)
   const signed={email,name:account.name,role:account.role}
   const next=uid()
   await db.put('session:'+await digest(next),{user:signed,expires:Date.now()+604800000})
   if(sessionKey)await db.del(sessionKey)
   return json({user:signed},200,{'Set-Cookie':cookie(next,604800)})
  }
  if(route[0]==='draft'){
   needUser()
   const key='draft:'+user.email
   if(method==='GET')return json({draft:await db.get(key)})
   await db.put(key,{lines:checkedLines(d.lines,products,{draft:true}),form:{pin:text(d.form?.pin,6),deadline:text(d.form?.deadline,10),phone:text(d.form?.phone,24),notes:text(d.form?.notes)}})
   return json({ok:true})
  }
  if(route[0]==='groups'){
   if(!route[1]&&method==='POST'){
    needUser()
    const product=products.find(p=>p.id===d.product&&p.published)
    if(!product||!product.colors.includes(d.color))fail('Select a product first.')
    const design=checkedLines([{product:product.id,color:d.color,quantities:{[product.sizes[0]]:1},design:d.design}],products)[0].design
    const g={id:uid(),owner:user.email,title:text(d.title,100)||product.name,product:{id:product.id,name:product.name,shape:product.shape,sizes:product.sizes,chart:product.chart,unit:product.unit,front:product.front,back:product.back},color:d.color,design,locked:false}
    await db.put('group:'+g.id,g)
    return json({id:g.id})
   }
   const g=await db.get('group:'+route[1])
   if(!g)fail('This group link is unavailable.',404)
   const isOwner=user?.email===g.owner
   if(method==='GET'){
    const {owner,...visible}=g
    return json({...visible,isOwner,responses:isOwner?await db.list('response:'+g.id+':'):undefined})
   }
   if(route[2]==='lock'){
    if(!isOwner)fail('Only the organizer can lock this list.',403)
    g.locked=true;await db.put('group:'+g.id,g);return json({ok:true})
   }
   if(g.locked)fail('This group is closed.',409)
   if(!g.product.sizes.includes(d.size)||!text(d.name,80))fail('Enter your name and a valid size.')
   const responseId=/^[a-f0-9-]{36}$/.test(d.responseId)?d.responseId:uid()
   await db.put('response:'+g.id+':'+responseId,{name:text(d.name,80),size:d.size,number:text(d.number,12)})
   return json({ok:true,responseId})
  }
  async function audit(event,ref){
   await db.put('audit:'+now()+':'+uid(),{date:now(),actor:user.email,event,ref:text(ref,100)})
  }
  if(route[0]==='checkout'&&method==='POST'){
   needUser()
   if(!/^[a-f0-9-]{36}$/.test(d.id||''))fail('Invalid cart reference.')
   const key='order:'+d.id,prior=await db.get(key)
   if(prior){if(prior.email!==user.email||prior.kind!=='retail')fail('Order unavailable.',404);return json({order:orderPublic(prior)})}
   const address=text(d.address,300),phone=text(d.phone,24)
   if(!/^\d{6}$/.test(d.pin||'')||address.length<8||phone.replace(/\D/g,'').length<10)fail('Provide your delivery address, six-digit PIN and phone number.')
   const lines=checkedLines(d.lines,products).map(line=>({...line,design:{front:[],back:[]},people:[]}))
   const estimates=lines.map(line=>{
    const p=products.find(x=>x.id===line.product)
    if(!p.retail?.enabled)fail(p.name+' is available by bulk enquiry only.',409)
    const count=Object.values(line.quantities).reduce((n,q)=>n+q,0), rate=p.retail.price+Number(p.surcharges?.[line.color]||0)
    return {count,rate,total:Math.round(count*rate*100)/100}
   })
   const o={id:d.id,ref:'PH-'+d.id.slice(0,8).toUpperCase(),kind:'retail',email:user.email,name:user.name,pin:d.pin,address,phone,deadline:'',lines,products:products.filter(p=>lines.some(l=>l.product===p.id)),estimates,quantity:total(lines),date:now(),status:'Order confirmed',quotes:[],acceptedQuote:{amount:Math.round(estimates.reduce((n,x)=>n+x.total,0)*100)/100},paymentMethod:'Manual confirmation',proofs:[],changes:[],ledger:[],vendors:[],qc:[],shipments:[],timeline:[{time:now(),event:'Checkout order received'}]}
   if(await db.insert(key,o))return json({order:orderPublic(o)},201)
   const existing=await db.get(key)
   if(existing?.email!==user.email||existing.kind!=='retail')fail('Order unavailable.',404)
   return json({order:orderPublic(existing)})
  }
  if(route[0]==='support'){
   needUser()
   if(method==='GET')return json({tickets:(await db.list('support:')).filter(ticket=>ticket.email===user.email)})
   const message=text(d.message),kind=['Order question','Cancellation request','Damage claim'].includes(d.kind)?d.kind:'Order question'
   const order=await db.get('order:'+text(d.order,40))
   if(!order||order.email!==user.email)fail('Order unavailable.',404)
   if(!message)fail('Describe the issue.')
   const ticket={id:uid(),email:user.email,order:order.id,ref:order.ref,kind,message,date:now(),state:'Open',replies:[]}
   await db.put('support:'+ticket.id,ticket)
   return json({ticket},201)
  }
  if(route[0]==='orders'){
   needUser()
   if(!route[1]&&method==='GET'){
    const orders=(await db.list('order:')).filter(o=>o.email===user.email)
    return json({orders:orders.map(orderPublic)})
   }
   if(!route[1]&&method==='POST'){
    if(!/^[a-f0-9-]{36}$/.test(d.id||''))fail('Invalid enquiry reference.')
    const key='order:'+d.id
    const prior=await db.get(key)
    if(prior){if(prior.email!==user.email)fail('Enquiry unavailable.',404);return json({order:orderPublic(prior)})}
    if(!/^\d{6}$/.test(d.pin||'')||!/^\d{4}-\d{2}-\d{2}$/.test(d.deadline||''))fail('Enter a delivery PIN and required date.')
    const lines=checkedLines(d.lines,products), estimates=quote(lines,products)
    if(estimates.some(x=>x.rate===null))fail('Meet the minimum quantity for each style.')
    const o={id:d.id,ref:'PH-'+d.id.slice(0,8).toUpperCase(),email:user.email,name:user.name,pin:d.pin,deadline:d.deadline,phone:text(d.phone,24),notes:text(d.notes),lines,products:products.filter(p=>lines.some(l=>l.product===p.id)),estimates,quantity:total(lines),date:now(),status:statuses[0],quotes:[],proofs:[],changes:[],ledger:[],vendors:[],qc:[],shipments:[],timeline:[{time:now(),event:'Enquiry saved'}]}
    const created=await db.insert(key,o)
    if(created)return json({order:orderPublic(o)},201)
    const existing=await db.get(key)
    if(existing?.email!==user.email)fail('Enquiry unavailable.',404)
    return json({order:orderPublic(existing)})
   }
   const key='order:'+route[1], o=await db.get(key)
   if(!o||o.email!==user.email&&user.role!=='owner')fail('Order unavailable.',404)
   if(method==='GET')return json({order:user.role==='owner'?o:orderPublic(o)})
   if(route[2]==='approve'){
    if(o.email!==user.email)fail('The customer must approve this proof.',403)
    const proof=o.proofs.at(-1)
    if(!proof||proof.id!==d.proofId)fail('A newer proof is available.',409)
    proof.approvedAt=now()
   }else if(route[2]==='change'){
    if(o.email!==user.email)fail('The customer must request this change.',403)
    const message=text(d.message)
    if(!message)fail('Describe the requested change.')
    o.changes.push({id:uid(),kind:text(d.kind,50),message,date:now(),state:'Pending'})
   }else if(route[2]==='decision'){
    if(o.email!==user.email)fail('Only the customer can review the proposal.',403)
    const proposal=o.changes.find(p=>p.id===d.id&&p.state==='Proposed')
    if(!proposal)fail('Proposal unavailable.',404)
    proposal.state=d.accept?'Accepted':'Declined'
   }else fail('Page unavailable.',404)
   o.timeline.push({time:now(),event:route[2]==='approve'?'Proof approved':route[2]==='decision'?'Proposal reviewed':'Change requested'})
   await db.put(key,o);return json({order:orderPublic(o)})
  }
  if(route[0]==='admin'){
   needOwner()
   if(method==='GET'){
    if(route[1]==='audit')return json({entries:(await db.list('audit:')).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,100)})
    if(route[1]==='support')return json({tickets:await db.list('support:')})
    return json({products,settings,themes,orders:await db.list('order:')})
   }
   if(route[1]==='support'){
    const key='support:'+route[2],ticket=await db.get(key)
    if(!ticket)fail('Support request unavailable.',404)
    if(!['Open','In progress','Resolved'].includes(d.state))fail('Choose a valid support status.')
    const message=text(d.message)
    if(message)ticket.replies.push({message,date:now()})
    ticket.state=d.state
    await db.put(key,ticket);await audit('Updated support request',ticket.ref)
    return json({ticket})
   }
   if(route[1]==='media'){
    if(!validImage(d.image))fail('Choose a valid PNG, JPG or WebP image.')
    return json({url:await storePublicImage(db,d.image)})
   }
   if(route[1]==='settings'){
    const slides=(d.slides||[]).slice(0,10).map(s=>({title:text(s.title,100),text:text(s.text,300),image:publicImage(s.image)})).filter(s=>s.title)
    const next={brandingRevision:storefrontBrand.brandingRevision,name:text(d.name,40)||defaults.name,logo:publicImage(d.logo),theme:themes.includes(d.theme)?d.theme:'Foundry',announcement:text(d.announcement,200),announcementOn:!!d.announcementOn,whatsapp:text(d.whatsapp,25).replace(/\D/g,''),slides:slides.length?slides:defaults.slides}
    next.logo=await storePublicImage(db,next.logo)
    next.slides=await Promise.all(next.slides.map(async slide=>({...slide,image:await storePublicImage(db,slide.image)})))
    await db.put('settings',next);await audit('Updated store settings','');return json({settings:next})
   }
   if(route[1]==='products-bulk'){
    const ids=new Set(Array.isArray(d.ids)?d.ids.slice(0,100):[])
    if(!ids.size||[...ids].some(id=>!products.some(p=>p.id===id)))fail('Select valid catalogue products.')
    if(!['keep','publish','hide'].includes(d.visibility))fail('Choose a visibility option.')
    const percentage=Number(d.percentage||0)
    if(!Number.isFinite(percentage)||percentage< -90||percentage>1000)fail('Price adjustment must be between -90% and 1000%.')
    if(!percentage&&d.visibility==='keep')fail('Enter a change to apply.')
    const adjust=price=>Math.round(price*(1+percentage/100)*100)/100
    const updated=products.map(p=>ids.has(p.id)?{...p,published:d.visibility==='keep'?p.published:d.visibility==='publish',tiers:p.tiers.map(([n,price])=>[n,adjust(price)]),retail:p.retail?.enabled?{...p.retail,price:adjust(p.retail.price)}:p.retail}:p)
    await db.put('products',updated)
    await audit('Bulk catalogue update',ids.size+' styles')
    return json({count:ids.size})
   }
   if(route[1]==='product'){
    const p=productInput(d)
    p.front=await storePublicImage(db,p.front)
    p.back=await storePublicImage(db,p.back)
    const updated=products.some(x=>x.id===p.id)?products.map(x=>x.id===p.id?p:x):[...products,p]
    await db.put('products',updated)
    await audit('Saved apparel',p.name)
    return json({product:p})
   }
   if(route[1]==='order'){
    const key='order:'+route[2],o=await db.get(key)
    if(!o)fail('Order unavailable.',404)
    if(d.action==='quote'){
     if(d.amount===''||!positive(d.amount))fail('Enter a valid total.')
     o.quotes.push({version:o.quotes.length+1,amount:Number(d.amount),date:now(),validity:text(d.validity,30),note:text(d.note)})
     if(o.status===statuses[0])o.status=statuses[1]
    }else if(d.action==='proof'){
     const images=[d.front,d.back].map(image).filter(Boolean)
     o.proofs.push({id:uid(),date:now(),note:text(d.note),images,approvedAt:null})
    }else if(d.action==='payment'){
     if(d.amount===''||!positive(d.amount))fail('Enter a valid amount.')
     o.ledger.push({type:['Customer payment','Vendor payment','Expense','Refund'].includes(d.type)?d.type:'Expense',amount:Number(d.amount),ref:text(d.ref,100),date:now()})
    }else if(d.action==='vendor'){
     if(!text(d.name,100)||!positive(d.cost))fail('Enter vendor and cost.')
     o.vendors.push({name:text(d.name,100),cost:Number(d.cost),date:text(d.date,20),note:text(d.note)})
    }else if(d.action==='qc'){
     const fields=[d.received,d.passed,d.dispatched].map(Number)
     if(fields.some(n=>!Number.isSafeInteger(n)||n<0)||fields[1]>fields[0]||fields[2]>fields[1])fail('Dispatched must not exceed QC passed or received.')
     const label=text(d.label,100)
     if(!label)fail('Enter a SKU or size.')
     o.qc=[...o.qc.filter(x=>x.label!==label),{label,received:fields[0],passed:fields[1],dispatched:fields[2]}]
    }else if(d.action==='shipment'){
     const link=text(d.link,300)
     if(link&&!/^https:\/\//i.test(link))fail('Tracking links must use HTTPS.')
     o.shipments.push({location:text(d.location,100),courier:text(d.courier,80),awb:text(d.awb,80),link})
    }else if(d.action==='proposal'){
     if(!text(d.message))fail('Describe the proposal.')
     o.changes.push({id:uid(),kind:text(d.kind,50),message:text(d.message),date:now(),state:'Proposed'})
    }else if(d.action==='status'){
     if(!statuses.includes(d.status))fail('Choose a valid status.')
     if(o.kind!=='retail'&&statuses.indexOf(d.status)>=2&&!o.quotes.length)fail('Record a quote before confirming the order.')
     if(o.kind!=='retail'&&statuses.indexOf(d.status)>=3&&!o.proofs.at(-1)?.approvedAt)fail('The current proof requires approval before production.')
     o.status=d.status
     if(statuses.indexOf(o.status)>=2&&!o.acceptedQuote)o.acceptedQuote={...o.quotes.at(-1)}
     o.productionDate=text(d.productionDate,20)
     o.followup=text(d.followup,20)
    }else fail('Unknown action.')
    o.timeline.push({time:now(),event:d.action+' updated'})
    await db.put(key,o);await audit('Order '+d.action+' updated',o.ref);return json({order:o})
   }
  }
  fail('Page unavailable.',404)
 }catch(e){if(!e.status)console.error(e);return json({error:e.status?e.message:'Something went wrong. Please try again.'},e.status||500)}
}
