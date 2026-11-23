import {mountInlineEditor} from './inline-editor.js'
import {tintGarment} from './color-preview.js'
import {collectionImages,featuredArtwork,roundNeckBlank} from './collection.js'
import {createHistory} from './studio-history.js'
import {ownerOverview,ownerQueue,ownerReports,ownerBoard} from './owner-tools.js'
import {palette,categories,quote} from './data.js'
import {quotePdf,zip,imageFile,csv} from './exports.js'
const main=document.querySelector('main'), modal=document.querySelector('#modal')
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const options=(values,current)=>values.map(v=>'<option'+(v===current?' selected':'')+'>'+esc(v)+'</option>').join('')
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n)
const date=s=>s?new Date(s).toLocaleDateString('en-IN'):'—'
const clone=value=>structuredClone(value)
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
const placement={x:80,y:84,w:140,h:152,cm:32}
const imageCache=new Map()
const paintVersions=new WeakMap()
const stockPhoto=p=>collectionImages(p,p.colors?.[0])?.front||(p.id?.match(/^style-(?:[1-9]|1[0-9]|2[0-5])$/)?'/images/catalogue/'+p.id+'.webp':'')
const rackPhoto=p=>['style-1','style-25','style-3','style-4','style-9','style-11'].includes(p.id)?'/images/collection/'+p.id+'/rack.webp':''
const clothingPaths={
 tee:'M98 51 L128 40 Q150 53 172 40 L202 51 L262 80 L242 135 L209 121 L211 277 Q150 289 89 277 L91 121 L58 135 L38 80 Z',
 oversized:'M89 48 L128 36 Q150 49 172 36 L211 48 L272 89 L251 147 L219 131 L221 278 Q150 290 79 278 L81 131 L49 147 L28 89 Z',
 long:'M99 51 L128 40 Q150 53 172 40 L201 51 L237 73 L271 265 L227 272 L207 138 L211 277 Q150 289 89 277 L93 138 L73 272 L29 265 L63 73 Z',
 tank:'M103 52 L128 41 Q150 58 172 41 L197 52 Q190 114 213 128 L215 277 Q150 288 85 277 L87 128 Q110 114 103 52 Z',
 crop:'M98 51 L128 40 Q150 53 172 40 L202 51 L262 80 L242 130 L208 120 L214 210 Q150 219 86 210 L92 120 L58 130 L38 80 Z',
 fitted:'M98 51 L128 40 Q150 53 172 40 L202 51 L251 80 L235 124 L202 115 Q191 169 211 277 Q150 289 89 277 Q109 169 98 115 L65 124 L49 80 Z'
}
let products=[],settings={},user=null,toastTimer,slideTimer
let draft=read('ph-draft',{id:crypto.randomUUID(),lines:[],form:{}})
let active=0,side='front',selected=-1
const path=location.pathname.split('/').filter(Boolean)
const history=createHistory()
const snapshot=()=>({lines:draft.lines,active,side,selected})
function checkpoint(){
 history.push(snapshot())
 refreshHistory()
}
function refreshHistory(){
 const undo=main.querySelector('#studio-undo'),redo=main.querySelector('#studio-redo')
 if(undo)undo.disabled=!history.canUndo
 if(redo)redo.disabled=!history.canRedo
}
function travel(direction){
 const state=history[direction](snapshot())
 if(!state)return
 draft.lines=state.lines;active=state.active;side=state.side;selected=state.selected
 persist();studio()
}
const editProduct=()=>products.find(p=>p.id===draft.lines[active]?.product)||products[0]
const current=()=>draft.lines[active]
function notice(message){
 const box=document.querySelector('#toast')
 box.textContent=message;box.classList.add('active');clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>box.classList.remove('active'),4800)
}
async function api(url,body){
 const r=await fetch('/api/'+url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const result=await r.json()
 if(!r.ok)throw new Error(result.error||'Please try again.')
 return result
}
const guard=fn=>async e=>{try{await fn(e)}catch(error){notice(error.message)}}
function persist(){if(!save('ph-draft',draft))notice('This device could not autosave the full artwork.')}
function loadImage(src){
 if(!src)return null
 if(!imageCache.has(src)){const img=new Image();img.src=src;imageCache.set(src,img)}
 return imageCache.get(src)
}
const frontSource=(product,color,which)=>product[which]||roundNeckBlank(product,color,which)||(which==='front'&&product.colors?.[0]===color?(/^style-(?:[1-9]|1[0-9]|2[0-5])$/.test(product.id)?'/images/blank/'+product.id+'.webp':''):'')
async function preparePreview(product,color,which,layers){
 const sources=[frontSource(product,color,which),...layers.filter(x=>x.kind==='image').map(x=>x.src)]
 await Promise.all(sources.filter(Boolean).map(src=>loadImage(src).decode().catch(()=>{})))
}
function paint(canvas,p,color,which='front',layers=[],selectedIndex=-1,showArea=false,showHandles=false){
 if(!canvas||!p)return
 const version=(paintVersions.get(canvas)||0)+1
 paintVersions.set(canvas,version)
 const repaint=()=>{if(paintVersions.get(canvas)===version)paint(canvas,p,color,which,layers,selectedIndex,showArea,showHandles)}
 const ctx=canvas.getContext('2d');ctx.clearRect(0,0,300,320)
 const custom=loadImage(frontSource(p,color,which))
 if(custom?.complete&&custom.naturalWidth){
  const scale=Math.min(300/custom.naturalWidth,320/custom.naturalHeight)
  const w=custom.naturalWidth*scale,h=custom.naturalHeight*scale
  ctx.drawImage(custom,(300-w)/2,(320-h)/2,w,h)
 }else{
  if(custom){custom.addEventListener('load',repaint,{once:true})}
  const kind=p.shape||'tee'
  const shape=clothingPaths[kind]||clothingPaths[/hood|zip|long/.test(kind)&&kind!=='sleevehood'?'long':kind==='sleevehood'?'tank':'tee']
  const garment=new Path2D(shape)
  const tint=palette[color]||(/^#[a-f0-9]{6}$/i.test(color)?color:'#636659')
  ctx.save()
  ctx.shadowColor='#0005';ctx.shadowBlur=15;ctx.shadowOffsetY=8;ctx.fillStyle=tint;ctx.fill(garment);ctx.restore()
  ctx.save();ctx.clip(garment)
  const gradient=ctx.createLinearGradient(40,0,269,280)
  gradient.addColorStop(0,'#ffffff48');gradient.addColorStop(.36,'#ffffff00');gradient.addColorStop(.77,'#00000010');gradient.addColorStop(1,'#00000058')
  ctx.fillStyle=gradient;ctx.fillRect(0,0,300,320)
  if(kind==='waffle'||(p.fabric||'').includes('mesh')){
   ctx.strokeStyle='#ffffff17';ctx.lineWidth=.7
   for(let x=0;x<300;x+=4){ctx.beginPath();ctx.moveTo(x,30);ctx.lineTo(x,300);ctx.stroke()}
   for(let y=35;y<295;y+=4){ctx.beginPath();ctx.moveTo(30,y);ctx.lineTo(270,y);ctx.stroke()}
  }
  ctx.strokeStyle='#0003';ctx.lineWidth=2
  ctx.beginPath();ctx.moveTo(87,268);ctx.quadraticCurveTo(150,280,213,268);ctx.stroke()
  if(kind==='jersey'||kind==='raglan'){ctx.fillStyle='#ffffff2b';ctx.fill(new Path2D('M26 68L99 49L127 41L94 127L44 154Z M274 68L201 49L173 41L206 127L256 154Z'))}
  ctx.restore()
  ctx.lineWidth=2;ctx.strokeStyle='#0005';ctx.stroke(garment)
  if(/hood/.test(kind)||kind==='zip'){
   ctx.fillStyle=tint;ctx.fill(new Path2D('M110 66 Q109 10 150 10 Q191 10 191 66 Q150 81 110 66Z'))
   ctx.stroke(new Path2D('M116 63 Q121 17 150 16 Q179 17 184 63 Q150 73 116 63Z'))
   if(which==='front'){ctx.stroke(new Path2D('M114 225L186 225L203 258L97 258Z'));ctx.stroke(new Path2D('M139 59L136 111 M160 59L165 107'))}
  }else{
   ctx.fillStyle='#1d1d1d';ctx.fill(new Path2D(which==='back'?'M124 42Q150 53 176 42Q150 61 124 42Z':kind==='vneck'?'M122 42L150 77L178 42Q150 56 122 42Z':'M121 42Q150 52 179 42Q151 75 121 42Z'))
   if(which==='front'&&/polo/.test(kind)){ctx.fillStyle=tint;ctx.fill(new Path2D('M122 42L146 59L128 77L116 54Z M178 42L154 59L172 77L184 54Z'));ctx.stroke(new Path2D('M151 60L151 112'))}
  }
  if(which==='front'&&kind==='pocket')ctx.stroke(new Path2D('M171 102L202 102L202 127L186 135L171 127Z'))
  if(which==='front'&&/zip|henley/.test(kind))ctx.stroke(new Path2D('M150 64L150 '+(kind==='zip'?277:110)))
 }
 if(showArea){
  const a=p.area||placement
  ctx.save();ctx.strokeStyle='#666c24';ctx.setLineDash([4,4]);ctx.strokeRect(a.x,a.y,a.w,a.h);ctx.restore()
 }
 for(const [i,l] of layers.entries()){
  ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.rotation*Math.PI/180)
  if(l.kind==='text'){
   ctx.fillStyle=l.fill;ctx.font='bold '+l.height+'px '+l.font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(l.text,0,0,l.width)
  }else{
   const img=loadImage(l.src)
   if(img?.complete&&img.naturalWidth)ctx.drawImage(img,-l.width/2,-l.height/2,l.width,l.height)
   else img?.addEventListener('load',repaint,{once:true})
  }
  if(i===selectedIndex){
   ctx.strokeStyle='#d0e100';ctx.lineWidth=1.5;ctx.strokeRect(-l.width/2,-l.height/2,l.width,l.height)
   if(showHandles){
    ctx.fillStyle='#fff'
    for(const x of [-l.width/2,l.width/2])for(const y of [-l.height/2,l.height/2]){
     ctx.fillRect(x-3,y-3,6,6);ctx.strokeRect(x-3,y-3,6,6)
    }
   }
  }
  ctx.restore()
 }
}
const canvas=(label='Garment preview')=>'<canvas width="300" height="320" role="img" aria-label="'+label+'"></canvas>'
function setBrand(){
 document.documentElement.dataset.theme=settings.theme||'Foundry'
 document.title=(settings.name||'PrintHub')+' — Bulk Apparel Studio'
 document.querySelectorAll('.brand').forEach(b=>b.innerHTML=(settings.logo?'<img src="'+esc(settings.logo)+'" alt="">':'<span class="mark">✳</span>')+esc(settings.name||'PrintHub'))
 document.querySelector('.announcement')?.remove()
 if(settings.announcementOn&&settings.announcement)document.querySelector('header').insertAdjacentHTML('beforebegin','<div class="announcement"><span aria-hidden="true">✦</span>'+esc(settings.announcement)+'</div>')
}
function modalOpen(title,html){
 modal.innerHTML='<div class="row"><h3>'+esc(title)+'</h3><button aria-label="Close" class="button secondary small" id="modal-close">Close</button></div>'+html
 if(!modal.open)modal.showModal()
 modal.querySelector('#modal-close').onclick=()=>modal.close()
}
function chart(p){
 const sizingNote=p.sample?'<p class="help">Confirm garment measurements in your quote before ordering.</p>':''
 return sizingNote+'<div class="table-scroll"><table><thead><tr><th>Size / age</th><th>Chest width ('+esc(p.unit)+')</th><th>Body length ('+esc(p.unit)+')</th></tr></thead><tbody>'+p.chart.map(x=>'<tr><td>'+esc(x.size)+'</td><td>'+esc(x.chest)+'</td><td>'+esc(x.length)+'</td></tr>').join('')+'</tbody></table></div>'
}
function home(){
 document.body.classList.add('storefront')
 const starterImages={
  '/images/hero.webp':'/images/collection/carousel-tees.webp',
  '/images/product-1.webp':'/images/collection/carousel-knits.webp',
  '/images/hero-waffle.webp':'/images/collection/carousel-knits.webp',
  '/images/product-3.webp':'/images/collection/carousel-teams.webp',
  '/images/hero-team.webp':'/images/collection/carousel-teams.webp'
 }
 const slides=(settings.slides||[]).map(slide=>({...slide,image:starterImages[slide.image]||slide.image}))
 main.innerHTML='<section class="hero" aria-roledescription="carousel"><div class="hero-art"></div><div class="hero-art"></div><div class="intro"><div class="eyebrow"><span></span> Custom apparel, built for bulk</div><h1></h1><p></p><div class="row"><a class="button" href="/studio">Start designing</a><a class="button secondary" href="#catalogue">Browse apparel</a></div></div><div class="hero-controls"></div></section><section class="highlights"><div class="wrap"><div class="feature"><span>◫</span>Live front & back preview</div><div class="feature"><span>▦</span>Mix sizes and colours</div><div class="feature"><span>◇</span>Quantity-based pricing</div></div></section><section class="wrap section" id="catalogue"><div class="section-head"><div><div class="eyebrow">The catalogue</div><h2>Pick your canvas.</h2><p>Explore the collection, customize your own or buy styles marked ready to order.</p></div><div class="row"><button class="button secondary" id="finder">Find a design</button><button class="button secondary" id="compare">Compare apparel</button></div></div><div class="filters"></div><div class="card-grid" id="cards"></div></section><section class="section wrap" id="process"><div class="eyebrow">How it works</div><h2>From idea to order.</h2><div class="process-grid"><div class="panel"><h3>Choose apparel</h3><p>Compare fabric, fits and sizes, including age-based kids’ charts.</p></div><div class="panel"><h3>Make it yours</h3><p>Upload artwork, customize both sides and add your size breakdown.</p></div><div class="panel"><h3>Request a quote</h3><p>Save the batch, confirm pricing on WhatsApp and approve your artwork before printing.</p></div></div></section><section class="wrap section guide"><div><div class="eyebrow">Buyer’s guide</div><h2>Plan your print.</h2></div><div><details><summary>How do fabric and GSM affect the fit?</summary><p>GSM measures fabric weight per square metre. Compare the garment measurements and fabric alongside GSM when selecting a style.</p></details><details><summary>Which printing method should I choose?</summary><p>Share your artwork, garment and quantities. The final quote can confirm a compatible method for that combination.</p></details><details><summary>Can I combine apparel styles and sizes?</summary><p>Yes. Add each style and design to one enquiry. Each style qualifies for its own volume rate across its colours and sizes.</p></details></div></section>'
 let index=0,frame=0
 const hero=main.querySelector('.hero')
 const art=hero.querySelectorAll('.hero-art')
 for(const slide of slides)if(slide.image)loadImage(slide.image)
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
 function showSlide(){
  const slide=slides[index]||{title:'Your design.\nOur craft.',text:'Custom apparel for your team.',image:'/images/hero.webp'}
  const [first,...rest]=slide.title.split('\n')
  hero.querySelector('h1').innerHTML=esc(first)+(rest.length?'\n<em>'+esc(rest.join('\n'))+'</em>':'')
  hero.querySelector('.intro p').textContent=slide.text
  const bg=art[frame++%2]
  bg.style.backgroundImage=slide.image?'url("'+slide.image+'")':'none'
  art.forEach(el=>el.classList.toggle('is-current',el===bg))
  hero.querySelectorAll('.dot').forEach((b,i)=>b.setAttribute('aria-current',i===index?'true':'false'))
 }
 hero.querySelector('.hero-controls').innerHTML=slides.length>1?slides.map((_,i)=>'<button class="dot" aria-label="Show slide '+(i+1)+'"></button>').join(''):''
 hero.querySelectorAll('.dot').forEach((b,i)=>b.onclick=()=>{index=i;showSlide()})
 clearInterval(slideTimer)
 if(slides.length>1)slideTimer=setInterval(()=>{if(!document.hidden&&!reducedMotion.matches){index=(index+1)%slides.length;showSlide()}},5200)
 showSlide()
 let filter='All styles',search=''
 const filters=main.querySelector('.filters')
 const allCats=[...new Set([...categories,...products.map(p=>p.category)])]
 filters.innerHTML=allCats.map(c=>'<button class="pill" data-category="'+esc(c)+'" aria-pressed="'+(c===filter)+'">'+esc(c)+'</button>').join('')+'<input type="search" placeholder="Search styles or fabric" aria-label="Search catalogue">'
 function renderCards(){
  const terms=search.toLowerCase().split(/\s+/).filter(Boolean)
  const list=products.filter(p=>(filter==='All styles'||p.category===filter)&&terms.every(word=>(p.name+' '+p.fabric+' '+p.category+' '+p.colors.join(' ')+' '+p.gsm).toLowerCase().includes(word)))
  const cards=main.querySelector('#cards')
  cards.innerHTML=list.length?list.map(p=>{
   const photo=p.front||stockPhoto(p)
   return '<article class="card"><a class="photo" href="/product/'+esc(p.id)+'" aria-label="View '+esc(p.name)+'">'+(photo?'<img loading="lazy" alt="'+esc(p.name)+'" src="'+esc(photo)+'">':canvas(esc(p.name)))+'</a><div class="details">'+(p.retail?.enabled?'<p class="retail-price">Ready to order · '+money(p.retail.price)+'</p>':'')+'<a href="/product/'+esc(p.id)+'"><h3>'+esc(p.name)+'</h3></a><p>'+esc(p.fabric)+' · '+esc(p.gsm)+' GSM</p><div class="row">'+p.colors.slice(0,5).map(c=>'<span class="swatch" title="'+esc(c)+'" style="background:'+safeColor(c)+'"></span>').join('')+'</div><div class="row"><a class="help" href="/product/'+esc(p.id)+'#sizes">Size chart</a><a class="button small" href="/studio?product='+esc(p.id)+'">Customize</a></div></div></article>'
  }).join(''):'<p>No styles match your search.</p>'
  cards.querySelectorAll('.card').forEach((card,i)=>paint(card.querySelector('canvas'),list[i],list[i].colors[0]))
 }
 filters.querySelectorAll('button').forEach(b=>b.onclick=()=>{filter=b.dataset.category;filters.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));renderCards()})
 filters.querySelector('input').oninput=e=>{search=e.target.value.trim();renderCards()}
 main.querySelector('#compare').onclick=compareApparel
 main.querySelector('#finder').onclick=()=>{
  modalOpen('Find a design','<form class="stack" id="find-form"><label>Describe what you need<input name="query" required placeholder="Black oversized tee for a college fest"></label><button class="button">Search catalogue</button></form><div id="find-results"></div>')
  modal.querySelector('form').onsubmit=e=>{
   e.preventDefault();const q=new FormData(e.target).get('query').toLowerCase()
   const synonyms={'काला':'black','सफेद':'cream','नीला':'navy','कपास':'cotton','टीशर्ट':'t-shirt','oversize':'oversized','kala':'black','kaala':'black','safed':'cream','neela':'navy','bachche':'kids','कॉलेज':'college','कॉटन':'cotton','बच्चों':'kids','खेल':'sports','जर्सी':'jersey'}
   const words=q.split(/[\s,]+/).map(x=>synonyms[x]||x).filter(x=>x.length>2)
   const matches=products.map(p=>({p,score:words.reduce((n,w)=>n+((p.name+' '+p.category+' '+p.fabric+' '+p.colors.join(' ')).toLowerCase().includes(w)?1:0),0)})).filter(x=>x.score).sort((a,b)=>b.score-a.score).slice(0,6)
   const layouts=/college|fest|event|school/.test(q)?['Club badge','Event back print']:/sport|team|jersey/.test(q)?['Team jersey','Club badge']:['Centered graphic','Left-chest logo']
   modal.querySelector('#find-results').innerHTML='<div class="stack" style="margin-top:14px">'+(matches.length?matches.map(x=>'<a class="button secondary" href="/studio?product='+esc(x.p.id)+'">'+esc(x.p.name)+'</a>').join(''):'<p>No catalogue match. Try a garment, fabric or colour.</p>')+'<h3>Editable layouts</h3>'+layouts.map(x=>'<a class="button secondary" href="/studio?template='+encodeURIComponent(x)+'">'+esc(x)+'</a>').join('')+'</div>'
  }
 }
 renderCards()
}
function compareApparel(){
 const key='ph-compare'
 const saved=read(key,[])
 const defaults=[...saved,...products.slice(0,2).map(p=>p.id)].filter((x,i,a)=>a.indexOf(x)===i&&products.some(p=>p.id===x)).slice(0,3)
 modalOpen('Compare apparel','<div class="stack"><div class="columns triple">'+[0,1,2].map(i=>'<label>Style '+(i+1)+'<select class="compare-select"><option value="">Choose a style</option>'+products.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===defaults[i]?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>').join('')+'</div><label>Pieces per style<input id="compare-qty" type="number" min="1" max="100000" value="100"></label><div class="table-scroll" id="comparison"></div><p class="help">Bulk base rates shown before print and delivery charges.</p></div>')
 function update(){
  const ids=[...modal.querySelectorAll('.compare-select')].map(e=>e.value)
  save(key,ids.filter(Boolean))
  const items=ids.map(id=>products.find(p=>p.id===id)).filter(Boolean)
  const qty=Math.max(1,Math.floor(Number(modal.querySelector('#compare-qty').value)||1))
  const row=(label,get)=>'<tr><th scope="row">'+label+'</th>'+items.map(p=>'<td>'+get(p)+'</td>').join('')+'</tr>'
  const table=modal.querySelector('#comparison')
  if(!items.length){table.innerHTML='<p>Select apparel to compare.</p>';return}
  table.innerHTML='<table class="compare-table"><thead>'+row('Apparel',p=>'<a href="/product/'+encodeURIComponent(p.id)+'">'+(p.front||stockPhoto(p)?'<img src="'+esc(p.front||stockPhoto(p))+'" alt="">':'')+esc(p.name)+'</a>')+'</thead><tbody>'+row('Fabric',p=>esc(p.fabric))+row('Weight',p=>esc(p.gsm)+' GSM')+row('Sizes',p=>esc(p.sizes.join(', ')))+row('Colours',p=>esc(p.colors.join(', ')))+row('Minimum',p=>p.tiers[0][0]+' pieces')+row('Rate at '+qty+' pieces',p=>{
   const match=[...p.tiers].reverse().find(([min])=>qty>=min);return match?money(match[1])+' / piece':'Minimum not met'
  })+row('',p=>'<a class="button small" href="/studio?product='+encodeURIComponent(p.id)+'">Customize</a>')+'</tbody></table>'
 }
 modal.querySelectorAll('input,select').forEach(e=>e.addEventListener('input',update))
 update()
}
function safeColor(c){return palette[c]||(/^#[a-f0-9]{6}$/i.test(c)?c:'#858579')}
const colorPhotoCache=new Map()
async function drawColorPhoto(surface,source,tint,detail){
 const key=source+':'+tint
 let asset=colorPhotoCache.get(key)
 if(!asset){
  asset=(async()=>{
   const image=loadImage(source);await image.decode()
   const sheet=document.createElement('canvas')
   sheet.width=image.naturalWidth;sheet.height=image.naturalHeight
   const ctx=sheet.getContext('2d',{willReadFrequently:true})
   ctx.drawImage(image,0,0)
   const pixels=ctx.getImageData(0,0,sheet.width,sheet.height)
   tintGarment(pixels.data,sheet.width,sheet.height,tint,detail)
   ctx.putImageData(pixels,0,0)
   return sheet.toDataURL('image/webp',.91)
  })()
  colorPhotoCache.set(key,asset)
  if(colorPhotoCache.size>48)colorPhotoCache.delete(colorPhotoCache.keys().next().value)
 }
 const url=await asset
 if(surface.isConnected)surface.src=url
}
function productPage(){
 const p=products.find(x=>x.id===path[1])
 if(!p)return missing('Product unavailable')
 main.innerHTML='<section class="wrap"><div class="page-title"><div class="eyebrow">'+esc(p.category)+'</div><h1>'+esc(p.name)+'</h1><p>'+esc(p.fabric)+' · '+esc(p.gsm)+' GSM'+'</p></div><div class="studio-layout"><div class="panel stack"><div class="stage">'+canvas()+'</div><label>Colour<select id="product-color">'+options(p.colors,p.colors[0])+'</select></label><a class="button" id="customize" href="/studio?product='+esc(p.id)+'">Customize this style</a></div><div class="stack"><div class="panel stack"><h3>Bulk pricing</h3><div class="table-scroll"><table><thead><tr><th>Minimum pieces</th><th>Base / piece</th></tr></thead><tbody>'+p.tiers.map(([n,r])=>'<tr><td>'+n+'+</td><td>'+money(r)+'</td></tr>').join('')+'</tbody></table></div><label>Quantity<input id="estimate-count" type="number" min="1" value="'+p.tiers[0][0]+'"></label><p id="product-estimate"></p><p class="help">'+'Your final quote is confirmed on WhatsApp.</p></div><div class="panel stack" id="sizes"><h3>Size chart</h3>'+chart(p)+'</div></div></div></section>'
 const color=main.querySelector('#product-color')
 const photoStage=main.querySelector('.stage')
 const gallery=document.createElement('div')
 gallery.className='collection-views row'
 photoStage.after(gallery)
 const editorRoot=document.createElement('div')
 editorRoot.className='inline-product-editor';editorRoot.id='product-inline-editor';editorRoot.hidden=true
 gallery.after(editorRoot)
 const toggle=document.createElement('button')
 toggle.type='button';toggle.className='button';toggle.textContent='Edit directly on the garment'
 toggle.setAttribute('aria-controls',editorRoot.id);toggle.setAttribute('aria-expanded','false')
 const studioLink=main.querySelector('#customize')
 studioLink.classList.add('secondary');studioLink.textContent='Open full Design Studio'
 studioLink.before(toggle)
 const lookup=c=>draft.lines.find(line=>line.product===p.id&&line.color===c)
 let editor=null
 toggle.onclick=()=>{
  const open=editorRoot.hidden
  editorRoot.hidden=!open;photoStage.hidden=open;gallery.hidden=open
  toggle.setAttribute('aria-expanded',String(open))
  toggle.textContent=open?'Back to product photos':'Edit directly on the garment'
  if(open&&!editor){
   editor=mountInlineEditor(editorRoot,{
    product:p,paint:(...args)=>paint(...args,true),getColor:()=>color.value,readArtwork,notice,
    getDraft:c=>clone(lookup(c)?.design||{front:[],back:[]}),
    saveDraft:(c,design)=>{
     let line=lookup(c)
     if(!line){line=makeLine(p,c);draft.lines.push(line)}
     line.design=clone(design)
     return save('ph-draft',draft)
    },
    openStudio:c=>{location.href='/studio?product='+encodeURIComponent(p.id)+'&color='+encodeURIComponent(c)}
   })
  }
  if(open)editorRoot.scrollIntoView({block:'nearest'})
 }
 let view='front'
 function updateGallery(){
  const images=collectionImages(p,color.value)
  const reference=collectionImages(p,p.colors[0])
  const recolor=!images&&!!reference&&!p.front&&!p.back
  const sources={
   front:p.front||images?.front||(recolor?reference.front:color.value===p.colors[0]?stockPhoto(p):''),
   back:p.back||images?.back||(recolor?reference.back:''),
   ...(p.front||p.back?{}:{fit:images?.fit,detail:images?.detail||(recolor?reference.detail:'')})
  }
  const names={front:'Front',back:'Back',fit:'On model',detail:'Fabric detail'}
  if(!sources[view])view='front'
  gallery.innerHTML=Object.keys(names).filter(key=>sources[key]).map(key=>'<button type="button" class="pill" aria-pressed="'+(view===key)+'" data-view="'+key+'">'+names[key]+'</button>').join('')
  gallery.querySelectorAll('button').forEach(button=>button.onclick=()=>{view=button.dataset.view;updateGallery()})
  if(sources[view]){
   const pic=new Image()
   pic.className='collection-photo';pic.alt=p.name+' — '+color.value+' — '+names[view]
   photoStage.replaceChildren(pic)
   if(recolor){
    pic.dataset.preview='color'
    drawColorPhoto(pic,sources[view],safeColor(color.value),view==='detail').catch(()=>{
     if(pic.isConnected)photoStage.textContent='This colour preview could not load.'
    })
   }else pic.src=sources[view]
  }else{
   photoStage.innerHTML=canvas()
   paint(photoStage.querySelector('canvas'),p,color.value)
  }
 }
 const update=()=>{
  updateGallery()
  editor?.setColor(color.value)
  const customize=main.querySelector('#customize')
  customize.href='/studio?product='+encodeURIComponent(p.id)+'&color='+encodeURIComponent(color.value)
  main.querySelector('#featured-design')?.remove()
  if(collectionImages(p,color.value)){
   const designLink=document.createElement('a')
   designLink.id='featured-design';designLink.className='button secondary';designLink.textContent='Edit featured design'
   designLink.href=customize.href+'&featured=1'
   customize.after(designLink)
  }
  const count=Math.max(0,Number(main.querySelector('#estimate-count').value)||0)
  const result=quote([{product:p.id,color:color.value,quantities:{x:count}}],products)[0]
  main.querySelector('#product-estimate').textContent=result.rate===null?'Minimum '+result.minimum+' pieces':money(result.rate)+' / piece · '+money(result.total)+' estimated'
 }
 color.onchange=update;main.querySelector('#estimate-count').oninput=update;update()
 if(p.retail?.enabled){
  const pane=document.createElement('form');pane.className='panel stack'
  pane.innerHTML='<h3>Buy this style</h3><p id="retail-rate"></p><label>Size<select name="size">'+options(p.sizes,p.sizes[0])+'</select></label>'+field('quantity','Quantity','number',1,'min="1" max="1000" required')+submit('Add to cart')
  main.querySelector('.studio-layout > .stack').prepend(pane)
  const showRate=()=>pane.querySelector('#retail-rate').textContent=money(p.retail.price+Number(p.surcharges?.[color.value]||0))+' / piece'
  color.addEventListener('change',showRate);showRate()
  pane.onsubmit=e=>{
   e.preventDefault()
   const data=new FormData(pane), cart=getCart(),size=data.get('size')
   const prior=cart.lines.find(l=>l.product===p.id&&l.color===color.value)
   if(prior)prior.quantities[size]=Math.min(1000,(prior.quantities[size]||0)+Number(data.get('quantity')))
   else cart.lines.push({product:p.id,color:color.value,quantities:{[size]:Number(data.get('quantity'))},design:{front:[],back:[]}})
   save('ph-cart',cart);notice('Added to cart.');updateCartLink()
  }
 }
}
const getCart=()=>read('ph-cart',{id:crypto.randomUUID(),lines:[]})
function updateCartLink(){
 let link=document.querySelector('#store-cart')
 if(!link){
  link=document.createElement('a');link.href='/cart';link.id='store-cart'
  document.querySelector('.nav-actions').prepend(link)
 }
 const count=getCart().lines.reduce((n,l)=>n+Object.values(l.quantities).reduce((total,q)=>total+q,0),0)
 link.textContent=count?'Cart ('+count+')':'Cart'
}
function cartPage(){
 const cart=getCart()
 const lookup=l=>products.find(p=>p.id===l.product&&p.retail?.enabled&&p.colors.includes(l.color))
 const valid=cart.lines.length>0&&cart.lines.every(lookup)
 const amount=cart.lines.reduce((sum,l)=>{
  const p=lookup(l)
  return sum+(p?Object.values(l.quantities).reduce((n,q)=>n+q,0)*(p.retail.price+Number(p.surcharges?.[l.color]||0)):0)
 },0)
 main.innerHTML='<section class="wrap narrow"><div class="page-title"><h1>Shopping cart</h1><p>Ready-to-buy apparel orders.</p></div><div class="panel stack">'+(cart.lines.length?cart.lines.map((l,i)=>'<div class="owner-action"><div><strong>'+esc(lookup(l)?.name||'Unavailable style')+' · '+esc(l.color)+'</strong><p>'+esc(qlist(l))+'</p></div><button class="button secondary small" data-remove="'+i+'">Remove</button></div>').join(''):'<p>Your cart is empty.</p>')+(valid?'<p><strong>Merchandise total '+money(amount)+'</strong></p><p>Payment and delivery are confirmed with PrintHub after the order is placed.</p><button class="button" id="cart-checkout">Checkout</button>':'')+'<a class="button secondary small" href="/#catalogue">Continue browsing</a></div></section>'
 main.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{cart.lines.splice(Number(b.dataset.remove),1);save('ph-cart',cart);updateCartLink();cartPage()})
 main.querySelector('#cart-checkout')?.addEventListener('click',()=>authThen(()=>{
  modalOpen('Delivery details','<form class="stack">'+field('phone','Phone / WhatsApp','tel','','required')+field('pin','Six-digit PIN','text','','required pattern="[0-9]{6}" inputmode="numeric"')+'<label>Full delivery address<textarea name="address" required minlength="8"></textarea></label>'+submit('Place order')+'</form>')
  modal.querySelector('form').onsubmit=guard(async e=>{
   e.preventDefault()
   const form=e.currentTarget,button=form.querySelector('button');button.disabled=true
   try{
    const {order}=await api('checkout',{...Object.fromEntries(new FormData(form)),id:cart.id,lines:cart.lines})
    save('ph-cart',{id:crypto.randomUUID(),lines:[]});location.href='/account/order/'+order.id
   }finally{button.disabled=false}
  })
 }))
}
function missing(message){
 main.innerHTML='<div class="wrap section"><h2>'+esc(message)+'</h2><p style="margin:15px 0"><a class="button secondary" href="/">Back to catalogue</a></p></div>'
}
function makeLine(p,color){
 return {product:p.id,color:p.colors.includes(color)?color:p.colors[0],quantities:Object.fromEntries(p.sizes.map((s,i)=>[s,i===Math.min(2,p.sizes.length-1)?p.tiers[0][0]:0])),design:{front:[],back:[]},people:[]}
}
function textLayer(text='YOUR DESIGN',opts={}){
 return {kind:'text',text,x:150,y:132,width:125,height:24,rotation:0,fill:'#ffffff',font:'Arial',...opts}
}
async function readArtwork(file){
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PNG, JPG or WebP image.')
 if(file.size>950000)throw new Error('Use an image under 950 KB.')
 return new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(file)})
}
async function uploadStorefrontImage(file){
 const {url}=await api('admin/media',{image:await readArtwork(file)})
 return url
}
function templateArtwork(layout,fill){
 const c=document.createElement('canvas');c.width=2048;c.height=2048
 const ctx=c.getContext('2d');ctx.scale(2,2);ctx.fillStyle=fill;ctx.strokeStyle=fill;ctx.lineWidth=22
 if(layout==='Club badge'){
  ctx.beginPath();ctx.moveTo(240,240);ctx.lineTo(512,168);ctx.lineTo(784,240);ctx.lineTo(746,540);ctx.quadraticCurveTo(708,767,512,855);ctx.quadraticCurveTo(316,767,278,540);ctx.closePath();ctx.stroke()
  ctx.beginPath();ctx.moveTo(347,473);ctx.lineTo(512,322);ctx.lineTo(677,473);ctx.lineTo(512,645);ctx.closePath();ctx.stroke()
  ctx.beginPath();ctx.arc(512,480,40,0,Math.PI*2);ctx.fill()
 }else if(layout==='Team jersey'){
  for(let i=0;i<3;i++){
   const x=220+i*120
   ctx.beginPath();ctx.moveTo(x,730);ctx.lineTo(x+335,275);ctx.lineTo(x+385,275);ctx.lineTo(x+50,730);ctx.closePath();ctx.fill()
  }
  ctx.fillRect(240,775,548,15)
 }else return null
 return {kind:'image',src:c.toDataURL('image/png'),x:150,y:142,width:105,height:105,rotation:0}
}
function templateModal(){
 modalOpen('Start with a template','<form class="stack"><label>Layout<select name="layout">'+options(['Centered graphic','Left-chest logo','Event back print','Club badge','Team jersey'],new URLSearchParams(location.search).get('template'))+'</select></label><label>Event or brand name<input name="title" required maxlength="80"></label><label>Secondary text<input name="sub" maxlength="80"></label><label>Text colour<input name="colour" type="color" value="#ffffff"></label><button class="button">Add editable layout</button></form>')
 modal.querySelector('form').onsubmit=e=>{
  e.preventDefault();const d=Object.fromEntries(new FormData(e.target)),l=current()
  checkpoint()
  const target=d.layout==='Event back print'?'back':'front'
  const small=d.layout==='Left-chest logo'
  const original=templateArtwork(d.layout,d.colour)
  if(original)l.design[target].push(original)
  l.design[target].push(textLayer(d.title,{x:small?116:150,y:small?103:original?194:125,width:small?59:130,height:small?14:original?16:28,fill:d.colour}))
  if(d.sub)l.design[target].push(textLayer(d.sub,{x:small?116:150,y:small?120:original?213:153,width:small?56:118,height:small?10:16,fill:d.colour}))
  side=target;selected=l.design[target].length-1;modal.close();persist();studio()
 }
}
function jerseyLayers(values,area){
 const x=area.x+area.w/2
 const at=(text,position,size,slot)=>textLayer(text,{x,y:area.y+area.h*position,width:area.w*.85,height:area.h*size,fill:values.colour,font:'Arial',slot})
 return {front:[at(values.team,.26,.13,'team-name')],back:[at(values.player,.25,.13,'player-name'),at(values.number,.58,.32,'player-number')]}
}
function jerseyModal(){
 const line=current(),p=editProduct(),area=p.area||placement
 const slot=key=>[...line.design.front,...line.design.back].find(layer=>layer.slot===key)
 modalOpen('Jersey name, number & logo','<form class="stack"><div class="columns"><label>Team or club<input name="team" required maxlength="50" value="'+esc(slot('team-name')?.text||'')+'"></label><label>Player name<input name="player" required maxlength="40" value="'+esc(slot('player-name')?.text||'')+'"></label></div><div class="columns"><label>Jersey number<input name="number" required pattern="[0-9]{1,3}" inputmode="numeric" value="'+esc(slot('player-number')?.text||'10')+'"></label><label>Print colour<input name="colour" type="color" value="'+esc(slot('player-name')?.fill||'#ffffff')+'"></label></div><label>Team logo (optional)<input name="teamLogo" type="file" accept="image/png,image/jpeg,image/webp"></label><div class="columns"><div class="stage">'+canvas('Front team preview')+'</div><div class="stage">'+canvas('Back jersey preview')+'</div></div><button class="button">Apply editable jersey design</button></form>')
 const form=modal.querySelector('form'),canvases=form.querySelectorAll('canvas')
 let logo=slot('team-logo')||null
 function design(){
  const l=jerseyLayers(Object.fromEntries(new FormData(form)),area)
  if(logo)l.front.push(logo)
  return l
 }
 function draw(){
  const l=design()
  paint(canvases[0],p,line.color,'front',l.front);paint(canvases[1],p,line.color,'back',l.back)
 }
 form.oninput=draw
 form.querySelector('[name=teamLogo]').onchange=guard(async event=>{
  const file=event.target.files[0]
  if(!file)return
  const src=await readArtwork(file),img=loadImage(src);await img.decode()
  const scale=Math.min(area.w*.54/img.naturalWidth,area.h*.38/img.naturalHeight)
  logo={kind:'image',slot:'team-logo',src,x:area.x+area.w/2,y:area.y+area.h*.6,width:img.naturalWidth*scale,height:img.naturalHeight*scale,rotation:0}
  draw()
 })
 form.onsubmit=e=>{
  e.preventDefault();checkpoint();const l=design()
  for(const view of ['front','back'])line.design[view]=[...line.design[view].filter(a=>!['team-name','team-logo','player-name','player-number'].includes(a.slot)),...l[view]]
  side='back';selected=line.design.back.length-1;modal.close();persist();studio()
 }
 draw()
}
function rosterPreview(line,p){
 if(!line.design.back.some(a=>a.slot==='player-name'||a.slot==='player-number')){notice('Apply the jersey names and numbers template first.');return}
 modalOpen('Preview individual jerseys','<div class="stack"><label>Player<select id="roster-preview-player">'+line.people.map((person,i)=>'<option value="'+i+'">'+esc((person.name||'Player '+(i+1))+' · '+person.size+(person.number?' · #'+person.number:''))+'</option>').join('')+'</select></label><div class="stage">'+canvas('Personalized jersey back')+'</div></div>')
 const selector=modal.querySelector('select'),surface=modal.querySelector('canvas')
 const draw=()=>{
  const person=line.people[Number(selector.value)]
  const layers=line.design.back.map(a=>a.slot==='player-name'?{...a,text:person.name}:a.slot==='player-number'?{...a,text:person.number}:a)
  paint(surface,p,line.color,'back',layers)
 }
 selector.onchange=draw;draw()
}
function editRoster(line,p){
 const rows=line.people.length?clone(line.people):[{size:p.sizes[0],name:'',number:''}]
 modalOpen('Team roster','<form class="stack"><p>Add each player’s size, name and number. Saving recalculates quantities for this item.</p><div class="table-scroll"><table><thead><tr><th>Size</th><th>Name</th><th>Number</th><th></th></tr></thead><tbody></tbody></table></div><div class="row"><button type="button" id="add-player" class="button secondary small">Add player</button><button class="button">Save roster</button></div></form>')
 const form=modal.querySelector('form'),table=form.querySelector('tbody')
 function redraw(){
  table.innerHTML=rows.map((person,i)=>'<tr><td><select aria-label="Player '+(i+1)+' size">'+options(p.sizes,person.size)+'</select></td><td><input aria-label="Player '+(i+1)+' name" maxlength="40" value="'+esc(person.name)+'"></td><td><input aria-label="Player '+(i+1)+' number" inputmode="numeric" pattern="[0-9]{0,3}" maxlength="3" value="'+esc(person.number)+'"></td><td><button type="button" class="button secondary small" aria-label="Remove player '+(i+1)+'">Remove</button></td></tr>').join('')
  Array.from(table.rows).forEach((row,i)=>{
   const [size,name,number]=row.querySelectorAll('select,input')
   size.onchange=()=>rows[i].size=size.value
   name.oninput=()=>rows[i].name=name.value
   number.oninput=()=>rows[i].number=number.value
   row.querySelector('button').onclick=()=>{rows.splice(i,1);redraw()}
  })
 }
 form.querySelector('#add-player').onclick=()=>{if(rows.length>=10000)return notice('The roster supports up to 10,000 players.');rows.push({size:p.sizes[0],name:'',number:''});redraw();table.rows[table.rows.length-1].querySelector('input').focus()}
 form.onsubmit=e=>{
  e.preventDefault()
  if(!rows.length){notice('Add at least one player.');return}
  checkpoint();attachPeople(line,p,rows);modal.close();studio()
 }
 redraw()
}
function csvRows(source){
 const rows=[];let row=[],field='',quoted=false
 for(let i=0;i<source.length;i++){
  const ch=source[i]
  if(ch==='"'&&quoted&&source[i+1]==='"'){field+='"';i++}
  else if(ch==='"')quoted=!quoted
  else if(!quoted&&(ch===','||ch==='\n')){row.push(field.trim());field='';if(ch==='\n'){rows.push(row);row=[]}}
  else if(ch!=='\r')field+=ch
 }
 if(quoted)throw new Error('The CSV has an unclosed quote.')
 if(field||row.length){row.push(field.trim());rows.push(row)}
 return rows.filter(r=>r.some(Boolean))
}
function studio(){
 document.body.classList.add('studio-page')
 if(!products.length)return missing('No apparel is available')
 if(!draft.lines.length){draft.lines=[makeLine(products[0])];active=0}
 const l=current(),p=editProduct()
 if(!products.some(x=>x.id===l.product)){draft.lines[active]=makeLine(p);return studio()}
 const layers=l.design[side],selectedLayer=layers[selected]
 main.innerHTML='<section class="wrap"><div class="page-title"><div class="eyebrow">'+esc(settings.name)+' Studio</div><h1>Make it yours.</h1><p>Design front and back, then build your bulk size mix.</p><button class="button secondary small" style="margin-top:12px" id="custom-request">Request a custom design</button></div><div class="studio-layout"><div class="panel stack"><div class="row"><button class="pill" data-side="front" aria-pressed="'+(side==='front')+'">Front</button><button class="pill" data-side="back" aria-pressed="'+(side==='back')+'">Back</button><button class="button secondary small" id="size-chart">Size chart</button></div><div class="stage">'+canvas()+'</div><div class="row studio-edit-bar"><button class="button secondary small" id="studio-undo">Undo</button><button class="button secondary small" id="studio-redo">Redo</button><button class="button secondary small" id="add-text">Add text</button><button class="button secondary small" id="upload">Upload logo</button><button class="button secondary small" id="template">Templates</button><button class="button secondary small" id="jersey-editor">Jersey names &amp; numbers</button><button class="button secondary small" id="preview-download">Download preview</button><input type="file" accept="image/png,image/jpeg,image/webp" id="art-upload" hidden></div><div id="layer-tools"></div><div id="quality" class="warn"></div></div><div class="stack"><div class="panel stack"><h3>Apparel in this enquiry</h3><div class="row" id="line-tabs">'+draft.lines.map((a,i)=>'<button class="pill" data-line="'+i+'" aria-pressed="'+(i===active)+'">'+esc(products.find(x=>x.id===a.product)?.name||'Unavailable')+' · '+esc(a.color)+'</button>').join('')+'</div><div class="columns"><label>Style<select id="style">'+products.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===p.id?' selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label><label>Colour<select id="color">'+options(p.colors,l.color)+'</select></label></div><div class="row"><button class="button secondary small" id="add-line">Add another item</button><button class="button secondary small" id="copy-line">Duplicate design</button>'+(draft.lines.length>1?'<button class="button secondary small" id="remove-line">Remove item</button>':'')+'</div></div><div class="panel stack"><h3>Bulk size mix</h3><div class="table-scroll"><table><thead><tr><th>Colour</th>'+p.sizes.map(s=>'<th>'+esc(s)+'</th>').join('')+'</tr></thead><tbody>'+draft.lines.map((a,i)=>a.product===p.id?'<tr><td>'+esc(a.color)+'</td>'+p.sizes.map(s=>'<td><input aria-label="'+esc(a.color+' '+s+' quantity')+'" type="number" min="0" max="100000" step="1" data-qty="'+i+'" data-size="'+esc(s)+'" value="'+(a.quantities[s]||0)+'"></td>').join('')+'</tr>':'').join('')+'</tbody></table></div><div class="row"><button class="button secondary small" id="roster-editor">Edit team roster</button><button class="button secondary small" id="csv">Import names / numbers</button><button class="button secondary small" id="group">Create group link</button><input type="file" accept=".csv,text/csv" id="csv-file" hidden></div><p class="help">'+(l.people.length?l.people.length+' personalisation entries attached. <button class="button secondary small" id="preview-roster">Preview jerseys</button> <button class="button secondary small" id="clear-people">Clear</button>':'Optional CSV columns: size, name, number.')+'</p></div><div class="panel stack"><h3>Live estimate</h3><div id="price"></div><p class="help">Estimate only. Final print charges, delivery and applicable tax are confirmed in your quote.</p><div class="row"><button class="button secondary small" id="save-draft">Save to account</button><button class="button" id="enquire">Request quote</button></div></div></div></div></section>'
 function status(){
  const prices=quote(draft.lines,products)
  const complete=prices.every(r=>r.count>0&&r.rate!==null)
  const sum=prices.reduce((n,r)=>n+(r.total||0),0)
  main.querySelector('#price').innerHTML=prices.map((r,i)=>'<p>'+esc(products.find(x=>x.id===draft.lines[i].product)?.name||'Style')+' · '+r.count+' pcs · '+(r.rate===null?'Min. '+r.minimum+' pcs per style':money(r.rate)+'/pc · '+money(r.total))+'</p>').join('')+'<strong class="stat">'+(complete?money(sum):'Update quantities for a full estimate')+'</strong>'
 }
 const stage=main.querySelector('canvas')
 function draw(){
  paint(stage,p,l.color,side,layers,selected,true)
  const a=p.area||placement
  const outside=layers.some(z=>{
   const angle=z.rotation*Math.PI/180
   const dx=(Math.abs(Math.cos(angle))*z.width+Math.abs(Math.sin(angle))*z.height)/2
   const dy=(Math.abs(Math.sin(angle))*z.width+Math.abs(Math.cos(angle))*z.height)/2
   return z.x-dx<a.x||z.x+dx>a.x+a.w||z.y-dy<a.y||z.y+dy>a.y+a.h
  })
  const low=layers.some(z=>{const img=z.kind==='image'&&loadImage(z.src);return img?.naturalWidth&&img.naturalWidth<(z.width/a.w*a.cm/2.54*150)})
  main.querySelector('#quality').textContent=[outside?'Artwork extends outside the print area.':'',low?'Image may look soft at this print size.':''].filter(Boolean).join(' ')
 }
 const tool=main.querySelector('#layer-tools')
 tool.innerHTML=(layers.length?'<label>Active layer<select id="layer-select"><option value="-1">Select a layer</option>'+layers.map((x,i)=>'<option value="'+i+'"'+(i===selected?' selected':'')+'>'+esc(x.kind==='text'?x.text:'Artwork '+(i+1))+'</option>').join('')+'</select></label>':'')+(selectedLayer?'<div class="columns" style="margin-top:9px">'+(selectedLayer.kind==='text'?'<label>Text<input id="layer-text" value="'+esc(selectedLayer.text)+'"></label><label>Font<select id="layer-font">'+options(['Arial','Georgia','Courier New'],selectedLayer.font)+'</select></label><label>Text colour<input type="color" id="layer-fill" value="'+esc(selectedLayer.fill)+'"></label>':'')+'<label>Width<input id="layer-width" type="range" min="15" max="200" value="'+selectedLayer.width+'"></label><label>Rotation<input id="layer-rotation" type="range" min="-180" max="180" value="'+selectedLayer.rotation+'"></label><label>Horizontal position<input id="layer-x" type="range" min="0" max="300" value="'+selectedLayer.x+'"></label><label>Vertical position<input id="layer-y" type="range" min="0" max="320" value="'+selectedLayer.y+'"></label></div><button class="button secondary small" id="delete-layer" style="margin-top:8px">Delete layer</button>':'')
 const bind=(id,event,fn)=>{const elem=main.querySelector(id);if(elem)elem[event]=fn}
 bind('#layer-select','onchange',e=>{selected=Number(e.target.value);studio()})
 bind('#studio-undo','onclick',()=>travel('undo'))
 bind('#studio-redo','onclick',()=>travel('redo'))
 refreshHistory()
 if(selectedLayer){
  const controls=document.createElement('div')
  controls.className='row layer-commands'
  controls.innerHTML='<button type="button" class="button secondary small" data-layer-command="back" '+(selected===0?'disabled':'')+'>Send backward</button><button type="button" class="button secondary small" data-layer-command="front" '+(selected===layers.length-1?'disabled':'')+'>Bring forward</button><button type="button" class="button secondary small" data-layer-command="duplicate">Duplicate layer</button><button type="button" class="button secondary small" data-layer-command="centre">Centre in print area</button>'
  tool.append(controls)
  if(selectedLayer.kind==='image'){
   const replace=document.createElement('label')
   replace.innerHTML='Replace selected logo<input type="file" accept="image/png,image/jpeg,image/webp">'
   tool.append(replace)
   replace.querySelector('input').onchange=guard(async e=>{
    const src=await readArtwork(e.target.files[0]),img=loadImage(src);await img.decode()
    if(current()!==l||!l.design[side].includes(selectedLayer))return
    checkpoint()
    const scale=Math.min(selectedLayer.width/img.naturalWidth,selectedLayer.height/img.naturalHeight)
    selectedLayer.src=src;selectedLayer.width=img.naturalWidth*scale;selectedLayer.height=img.naturalHeight*scale
    persist();studio()
   })
  }
  controls.querySelectorAll('button').forEach(b=>b.onclick=()=>{
   checkpoint()
   const command=b.dataset.layerCommand
   if(command==='centre'){const a=p.area||placement;selectedLayer.x=a.x+a.w/2;selectedLayer.y=a.y+a.h/2}
   else if(command==='duplicate'){layers.splice(selected+1,0,{...selectedLayer,x:Math.min(300,selectedLayer.x+8),y:Math.min(320,selectedLayer.y+8)});selected++}
   else{const target=selected+(command==='back'?-1:1);[layers[selected],layers[target]]=[layers[target],layers[selected]];selected=target}
   persist();studio()
  })
 }

 for(const key of ['text','font','fill','width','rotation','x','y']){
  const field=main.querySelector('#layer-'+key)
  if(!field)continue
  let recorded=false
  field.onchange=field.onblur=()=>{recorded=false}
  field.oninput=e=>{
  if(!recorded){checkpoint();recorded=true}
  if(key==='width'){selectedLayer.height=selectedLayer.height*Number(e.target.value)/selectedLayer.width;selectedLayer.width=Number(e.target.value)}
  else selectedLayer[key]=['rotation','x','y'].includes(key)?Number(e.target.value):e.target.value
  persist();draw()
  }
 }
 bind('#delete-layer','onclick',()=>{checkpoint();layers.splice(selected,1);selected=-1;persist();studio()})
 let drag=null
 const coords=e=>{const box=stage.getBoundingClientRect();return {x:(e.clientX-box.left)*300/box.width,y:(e.clientY-box.top)*320/box.height}}
 stage.onpointerdown=e=>{
  const pt=coords(e);const index=layers.findLastIndex(z=>Math.abs(pt.x-z.x)<=z.width/2+5&&Math.abs(pt.y-z.y)<=z.height/2+5)
  if(index<0)return
  selected=index;drag={moved:false,x:pt.x-layers[index].x,y:pt.y-layers[index].y}
  stage.setPointerCapture(e.pointerId);draw()
 }
 stage.onpointermove=e=>{if(!drag)return;if(!drag.moved){checkpoint();drag.moved=true}const pt=coords(e);layers[selected].x=Math.min(300,Math.max(0,pt.x-drag.x));layers[selected].y=Math.min(320,Math.max(0,pt.y-drag.y));draw()}
 stage.onpointerup=stage.onpointercancel=()=>{if(drag){drag=null;persist();studio()}}
 main.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>{side=b.dataset.side;selected=-1;studio()})
 main.querySelectorAll('[data-line]').forEach(b=>b.onclick=()=>{active=Number(b.dataset.line);selected=-1;studio()})
 main.querySelectorAll('[data-qty]').forEach(x=>x.oninput=()=>{draft.lines[Number(x.dataset.qty)].quantities[x.dataset.size]=Math.min(100000,Math.max(0,Math.floor(Number(x.value)||0)));persist();status()})
 bind('#style','onchange',e=>{checkpoint();const next=makeLine(products.find(x=>x.id===e.target.value));next.design=l.design;draft.lines[active]=next;selected=-1;persist();studio()})
 bind('#color','onchange',e=>{checkpoint();l.color=e.target.value;persist();studio()})
 bind('#add-line','onclick',()=>{checkpoint();draft.lines.push(makeLine(p));active=draft.lines.length-1;selected=-1;persist();studio()})
 bind('#copy-line','onclick',()=>{checkpoint();const next=clone(l);next.people=[];draft.lines.push(next);active=draft.lines.length-1;selected=-1;persist();studio()})
 bind('#remove-line','onclick',()=>{checkpoint();draft.lines.splice(active,1);active=Math.max(0,active-1);selected=-1;persist();studio()})
 bind('#size-chart','onclick',()=>modalOpen(p.name+' size chart',chart(p)))
 bind('#add-text','onclick',()=>{checkpoint();layers.push(textLayer());selected=layers.length-1;persist();studio();main.querySelector('#layer-text')?.select()})
 bind('#template','onclick',templateModal)
 bind('#jersey-editor','onclick',jerseyModal)
 bind('#preview-roster','onclick',()=>rosterPreview(l,p))
 bind('#roster-editor','onclick',()=>editRoster(l,p))
 bind('#custom-request','onclick',createCustom)
 bind('#upload','onclick',()=>main.querySelector('#art-upload').click())
 bind('#art-upload','onchange',guard(async e=>{
  const src=await readArtwork(e.target.files[0]);const img=loadImage(src);await img.decode()
  const scale=Math.min(115/img.naturalWidth,115/img.naturalHeight)
  if(current()!==l||l.design[side]!==layers)return notice('Artwork was not added because the active canvas changed.')
  checkpoint()
  layers.push({kind:'image',src,x:150,y:145,width:img.naturalWidth*scale,height:img.naturalHeight*scale,rotation:0})
  selected=layers.length-1;persist();studio()
 }))
 bind('#preview-download','onclick',guard(async()=>{
  const view=side,design=clone(layers),color=l.color
  await preparePreview(p,color,view,design)
  const tmp=document.createElement('canvas');tmp.width=300;tmp.height=320
  paint(tmp,p,color,view,design);download(tmp.toDataURL('image/png'),p.id+'-'+view+'.png')
 }))
 bind('#csv','onclick',()=>main.querySelector('#csv-file').click())
 bind('#csv-file','onchange',guard(async e=>{
  const file=e.target.files[0];if(!file)return
  if(file.size>500000)throw new Error('Choose a CSV under 500 KB.')
  const rows=csvRows(await file.text())
  if(rows[0]?.[0]?.toLowerCase().replace(/^\ufeff/,'')==='size')rows.shift()
  const people=rows.map(r=>({size:r[0],name:r[1]||'',number:r[2]||''}))
  if(!people.length||people.some(x=>!p.sizes.includes(x.size)))throw new Error('Each row must use a size in this product’s chart.')
  modalOpen('Review imported names','<div class="table-scroll"><table><thead><tr><th>Size</th><th>Name</th><th>Number</th></tr></thead><tbody>'+people.map(x=>'<tr><td>'+esc(x.size)+'</td><td>'+esc(x.name)+'</td><td>'+esc(x.number)+'</td></tr>').join('')+'</tbody></table></div><button class="button" id="use-roster">Use '+people.length+' entries</button>')
  modal.querySelector('#use-roster').onclick=()=>{attachPeople(l,p,people);modal.close();studio()}
 }))
 bind('#clear-people','onclick',()=>{l.people=[];persist();studio()})
 bind('#group','onclick',()=>authThen(()=>groupCreate(p,l)))
 bind('#save-draft','onclick',()=>authThen(guard(async()=>{await api('draft',{lines:draft.lines,form:draft.form});notice('Draft saved to your account.')})))
 bind('#enquire','onclick',()=>authThen(enquiry))
 draw();status()
}
function attachPeople(line,product,people){
 line.people=people;line.quantities=Object.fromEntries(product.sizes.map(s=>[s,people.filter(x=>x.size===s).length]));persist()
}
function download(url,name){const a=document.createElement('a');a.href=url;a.download=name;a.click()}
function authThen(run){if(user){run();return}authModal(run)}
function authModal(callback,owner=false){
 let register=false
 const render=()=>{
  modalOpen(owner?'Owner sign in':register?'Create your account':'Sign in','<form class="stack">'+(register?'<label>Name<input name="name" autocomplete="name" required></label>':'')+'<label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="'+(register?'new-password':'current-password')+'" minlength="8" required></label><button class="button">'+(register?'Create account':'Sign in')+'</button>'+(!owner?'<button type="button" class="button secondary" id="auth-toggle">'+(register?'I already have an account':'Create an account')+'</button>':'')+'</form>')
  modal.querySelector('#auth-toggle')?.addEventListener('click',()=>{register=!register;render()})
  modal.querySelector('form').onsubmit=guard(async e=>{
   e.preventDefault()
   const r=await api('auth/'+(register?'register':'login'),Object.fromEntries(new FormData(e.target)))
   user=r.user;modal.close();if(owner&&user.role!=='owner')throw new Error('This account does not have owner access.')
   await callback()
  })
 };render()
}
function enquiry(){
 modalOpen('Request a bulk quote','<form class="stack"><label>Delivery PIN<input name="pin" inputmode="numeric" pattern="[0-9]{6}" required value="'+esc(draft.form.pin)+'"></label><label>Required date<input name="deadline" type="date" required value="'+esc(draft.form.deadline)+'"></label><label>WhatsApp phone<input type="tel" name="phone" required value="'+esc(draft.form.phone)+'"></label><label>Notes<textarea name="notes">'+esc(draft.form.notes)+'</textarea></label><button class="button">Save enquiry</button></form>')
 const form=modal.querySelector('form')
 form.oninput=()=>{draft.form=Object.fromEntries(new FormData(form));persist()}
 form.onsubmit=guard(async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(form)),button=form.querySelector('button')
  button.disabled=true
  try{
   const {order}=await api('orders',{...data,id:draft.id,lines:draft.lines})
   draft={id:crypto.randomUUID(),lines:[],form:{}};active=0;selected=-1;history.clear();persist();studio()
   const message='Hello '+settings.name+', I would like a quote for '+order.quantity+' pieces. Enquiry '+order.ref+'. Required by '+order.deadline+'.'
   const link=settings.whatsapp?'https://wa.me/'+settings.whatsapp+'?text='+encodeURIComponent(message):''
   modalOpen('Enquiry saved','<div class="stack"><p>Reference <strong>'+esc(order.ref)+'</strong></p>'+(link?'<a class="button" href="'+esc(link)+'" target="_blank" rel="noopener">Continue to WhatsApp</a>':'<p>WhatsApp is awaiting the business number. Your enquiry is saved in your account.</p>')+'<a class="button secondary" href="/account/order/'+esc(order.id)+'">View enquiry</a></div>')
  }finally{button.disabled=false}
 })
}
function groupCreate(p,l){
 modalOpen('Create a private group link','<form class="stack"><label>Group title<input name="title" required value="'+esc(p.name)+'"></label><button class="button">Create link</button></form>')
 modal.querySelector('form').onsubmit=guard(async e=>{
  e.preventDefault();const {id}=await api('groups',{title:new FormData(e.target).get('title'),product:p.id,color:l.color,design:l.design})
  location.href='/group/'+id
 })
}
async function groupPage(){
 const g=await api('groups/'+path[1])
 const url=location.origin+'/group/'+g.id
 main.innerHTML='<div class="wrap narrow"><div class="page-title"><div class="eyebrow">Group order</div><h1>'+esc(g.title)+'</h1><p>'+esc(g.product.name)+' · '+esc(g.color)+'</p></div><div class="panel stack"><div class="columns"><div class="stage">'+canvas('Front preview')+'</div><div class="stage">'+canvas('Back preview')+'</div></div><details><summary>Size chart</summary>'+chart(g.product)+'</details>'+(g.isOwner?'<label>Share link<input readonly value="'+esc(url)+'" onclick="this.select()"></label><h3>'+g.responses.length+' responses</h3><div class="table-scroll"><table><tr><th>Name</th><th>Size</th><th>Number</th></tr>'+g.responses.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.size)+'</td><td>'+esc(x.number)+'</td></tr>').join('')+'</table></div>'+(g.locked?'<button class="button" id="import-group">Use locked size list</button>':'<button class="button secondary" id="lock-group">Lock responses</button>'):g.locked?'<p>This group is closed.</p>':'<form class="stack"><label>Name<input name="name" required maxlength="80"></label><label>Size<select name="size">'+options(g.product.sizes)+'</select></label><label>Shirt number (optional)<input name="number" maxlength="12"></label><button class="button">Save my size</button></form>')+'</div></div>'
 const previews=main.querySelectorAll('canvas')
 paint(previews[0],g.product,g.color,'front',g.design.front);paint(previews[1],g.product,g.color,'back',g.design.back)
 const form=main.querySelector('form')
 if(form)form.onsubmit=guard(async e=>{
  e.preventDefault();const key='ph-group-'+g.id
  const r=await api('groups/'+g.id,{...Object.fromEntries(new FormData(form)),responseId:read(key,null)})
  save(key,r.responseId);notice('Your size has been saved.')
 })
 main.querySelector('#lock-group')?.addEventListener('click',guard(async()=>{await api('groups/'+g.id+'/lock',{});await groupPage()}))
 main.querySelector('#import-group')?.addEventListener('click',guard(async()=>{
  const p=products.find(x=>x.id===g.product.id)
  if(!p||!g.responses.length)throw new Error('This group has no available apparel or responses.')
  if(g.responses.some(x=>!p.sizes.includes(x.size)))throw new Error('The size chart changed. Review the group list before ordering.')
  const line=makeLine(p,g.color);line.design=g.design;attachPeople(line,p,g.responses);draft.lines.push(line);persist();location.href='/studio'
 }))
}
function blobDownload(blob,name){
 const url=URL.createObjectURL(blob)
 download(url,name);setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function lineTitle(o,l){
 return (o.products.find(p=>p.id===l.product)?.name||'Apparel')+' · '+l.color
}
const qlist=l=>Object.entries(l.quantities).filter(([,n])=>n).map(([s,n])=>s+': '+n).join(', ')
function renderOrderLines(o){
 return '<div class="stack">'+o.lines.map((l,i)=>'<div class="panel stack"><h3>'+esc(lineTitle(o,l))+'</h3><p>'+esc(qlist(l))+'</p><p class="help">'+(o.estimates[i]?.rate===null?'Quote required':money(o.estimates[i]?.rate||0)+'/piece estimated')+'</p><div class="columns"><div class="stage">'+canvas('Front apparel')+'</div><div class="stage">'+canvas('Back apparel')+'</div></div></div>').join('')+'</div>'
}
function paintOrder(o,section){
 const canvases=section.querySelectorAll('canvas')
 o.lines.forEach((l,i)=>{
  const p=o.products.find(x=>x.id===l.product)
  paint(canvases[2*i],p,l.color,'front',l.design.front)
  paint(canvases[2*i+1],p,l.color,'back',l.design.back)
 })
}
function quoteDownload(o,q){
 blobDownload(quotePdf([settings.name+' | Bulk quote',o.ref+' | Version '+q.version,'Prepared for '+o.name,'Required by '+o.deadline+' | Delivery PIN '+o.pin,'Valid until '+(q.validity||'as agreed'),'',
  ...o.lines.flatMap(l=>[lineTitle(o,l),qlist(l)]),'','Total: '+money(q.amount),q.note||'','Confirm quote and payment via WhatsApp.']),o.ref+'-quote-v'+q.version+'.pdf')
}
async function productionPack(o){
 const proof=o.proofs.at(-1)
 if(!proof?.approvedAt)throw new Error('Approve the current proof first.')
 const roster=[['Style','Colour','Size','Name','Number']], quantities=[['Style','Colour','Size','Quantity']]
 const files=[['order.txt',[o.ref,'Required by: '+o.deadline,'Proof approved: '+proof.approvedAt,'Printer instructions: '+proof.note].join('\n')]]
 for(const [i,l] of o.lines.entries()){
  const p=o.products.find(x=>x.id===l.product)
  const folder='line-'+(i+1)
  const placementRows=[['Side','Layer','Width cm','Height cm','Horizontal centre cm from print area','Vertical centre cm from print area','Rotation']]
  Object.entries(l.quantities).filter(([,n])=>n).forEach(([s,n])=>quantities.push([p.name,l.color,s,n]))
  l.people.forEach(x=>roster.push([p.name,l.color,x.size,x.name,x.number]))
  for(const which of ['front','back']){
   await preparePreview(p,l.color,which,l.design[which])
   const c=document.createElement('canvas');c.width=300;c.height=320
   paint(c,p,l.color,which,l.design[which])
   files.push([folder+'/'+which+'-mockup.png',imageFile(c.toDataURL()).bytes])
   l.design[which].forEach((a,j)=>{
    const area=p.area||placement, factor=area.cm/area.w
    placementRows.push([which,j+1,(a.width*factor).toFixed(1),(a.height*factor).toFixed(1),((a.x-area.x)*factor).toFixed(1),((a.y-area.y)*factor).toFixed(1),a.rotation])
    if(a.kind==='image'&&a.src.startsWith('data:')){const img=imageFile(a.src);files.push([folder+'/'+which+'-artwork-'+(j+1)+'.'+img.type,img.bytes])}
   })
  }
  files.push([folder+'/placement.csv',csv(placementRows)])
  files.push([folder+'/design.json',JSON.stringify(l.design,null,2)])
 }
 proof.images.forEach((src,i)=>{if(src.startsWith('data:')){const f=imageFile(src);files.push(['approved-proof-'+(i+1)+'.'+f.type,f.bytes])}})
 files.push(['quantities.csv',csv(quantities)],['personalisation.csv',csv(roster)])
 blobDownload(zip(files),o.ref+'-production.zip')
}
function createCustom(){
 const p=products[0]
 if(!p)return notice('No apparel is available.')
 modalOpen('Request a custom design','<form class="stack"><label>Apparel<select name="product">'+products.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</select></label><label>Describe your idea<textarea name="brief" required maxlength="900" placeholder="Event, colours, logo placement and anything you want us to design"></textarea></label><label>Logo or reference (optional)<input type="file" name="reference" accept="image/png,image/jpeg,image/webp"></label><button class="button">Continue to enquiry</button></form>')
 modal.querySelector('form').onsubmit=guard(async e=>{
  e.preventDefault();const d=new FormData(e.target),product=products.find(x=>x.id===d.get('product')),line=makeLine(product),reference=d.get('reference')
  if(reference.size){
   const src=await readArtwork(reference),img=loadImage(src);await img.decode()
   const scale=Math.min(115/img.naturalWidth,115/img.naturalHeight)
   line.design.front.push({kind:'image',src,x:150,y:145,width:img.naturalWidth*scale,height:img.naturalHeight*scale,rotation:0})
  }
  draft.lines.push(line);active=draft.lines.length-1
  draft.form.notes='Custom design request: '+d.get('brief')
  persist();modal.close()
  if(path[0]!=='studio')location.href='/studio?line='+active
  else{studio();notice('Design brief added. Review sizes and request your quote.')}
 })
}
async function account(){
 main.innerHTML='<section class="wrap narrow"><div class="page-title"><h1>My orders.</h1><p>Enquiries, quotes, proof approval and tracking.</p></div><div class="panel stack" id="account-body"></div></section>'
 const body=main.querySelector('#account-body')
 if(!user){
  body.innerHTML='<p>Sign in to view your orders and drafts.</p><button class="button" id="sign-in">Sign in</button>'
  body.querySelector('button').onclick=()=>authModal(account);return
 }
 if(path[1]==='order'&&path[2])return customerOrder(body,path[2])
 const [{orders},{draft:cloud}]=await Promise.all([api('orders'),api('draft')])
 body.innerHTML='<div class="row"><h3>'+esc(user.name)+'</h3><button class="button secondary small" id="sign-out">Sign out</button>'+(cloud?'<button class="button secondary small" id="cloud-draft">Continue saved draft</button>':'')+'</div>'+orders.sort((a,b)=>b.date.localeCompare(a.date)).map(o=>'<a class="panel" href="/account/order/'+esc(o.id)+'"><h3>'+esc(o.ref)+'</h3><p>'+o.quantity+' pieces · '+esc(o.status)+' · '+date(o.date)+'</p></a>').join('')+(orders.length?'':'<p>Your enquiries will appear here.</p><a class="button" href="/studio">Open Design Studio</a>')
 body.querySelector('#sign-out').onclick=guard(async()=>{await api('auth/logout',{});user=null;await account()})
 body.querySelector('#cloud-draft')?.addEventListener('click',()=>{draft={id:crypto.randomUUID(),lines:cloud.lines,form:cloud.form||{}};persist();location.href='/studio'})
}
async function customerOrder(body,id){
 const {order:o}=await api('orders/'+id)
 const proof=o.proofs.at(-1)
 const wa=settings.whatsapp?'https://wa.me/'+settings.whatsapp+'?text='+encodeURIComponent('Hello '+settings.name+', I am following up on '+o.ref+'.'):''
 body.innerHTML='<div class="row"><a class="button secondary small" href="/account">All orders</a><button class="button secondary small" id="reorder">Reorder</button>'+(wa?'<a class="button secondary small" target="_blank" rel="noopener" href="'+esc(wa)+'">Open WhatsApp</a>':'')+'</div><h3>'+esc(o.ref)+' · '+esc(o.status)+'</h3><p>'+o.quantity+' pieces · Required '+date(o.deadline)+'</p><div id="customer-lines">'+renderOrderLines(o)+'</div>'+o.quotes.map(q=>'<div class="row"><span>Quote v'+q.version+' · '+money(q.amount)+'</span><button class="button secondary small" data-quote="'+q.version+'">Download PDF</button></div>').join('')+(proof?'<section class="panel stack"><h3>Latest artwork proof</h3><p>'+esc(proof.note)+'</p><div class="columns">'+proof.images.map(src=>'<img src="'+esc(src)+'" alt="Artwork proof">').join('')+'</div>'+(proof.approvedAt?'<p>Approved '+date(proof.approvedAt)+'</p>':'<button class="button" id="approve-proof">Approve artwork</button>')+'</section>':'')+'<form class="panel stack" id="change-request"><h3>Request a change</h3><label>Change type<select name="kind">'+options(['Artwork','Quantity','Delivery','Other'])+'</select></label><label>Details<textarea name="message" required></textarea></label><button class="button secondary">Send change request</button></form>'+o.changes.map(x=>'<div class="panel stack"><h3>'+esc(x.kind)+' · '+esc(x.state)+'</h3><p>'+esc(x.message)+'</p>'+(x.state==='Proposed'?'<div class="row"><button class="button small" data-accept="'+esc(x.id)+'">Accept</button><button class="button secondary small" data-decline="'+esc(x.id)+'">Decline</button></div>':'')+'</div>').join('')+o.shipments.map(x=>'<div class="panel"><h3>'+esc(x.location||'Shipment')+'</h3><p>'+esc(x.courier)+' · '+esc(x.awb)+'</p>'+(x.link?'<a href="'+esc(x.link)+'" target="_blank" rel="noopener">Track shipment</a>':'')+'</div>').join('')
 paintOrder(o,body.querySelector('#customer-lines'))
 body.querySelectorAll('[data-quote]').forEach(b=>b.onclick=()=>quoteDownload(o,o.quotes.find(q=>q.version===Number(b.dataset.quote))))
 body.querySelector('#approve-proof')?.addEventListener('click',guard(async()=>{await api('orders/'+id+'/approve',{proofId:proof.id});await customerOrder(body,id)}))
 body.querySelector('#change-request').onsubmit=guard(async e=>{e.preventDefault();await api('orders/'+id+'/change',Object.fromEntries(new FormData(e.target)));await customerOrder(body,id)})
 for(const b of body.querySelectorAll('[data-accept],[data-decline]'))b.onclick=guard(async()=>{await api('orders/'+id+'/decision',{id:b.dataset.accept||b.dataset.decline,accept:!!b.dataset.accept});await customerOrder(body,id)})
 const support=document.createElement('button')
 support.className='button secondary small';support.textContent='Order support';support.onclick=guard(()=>customerSupport(id));body.querySelector('.row').append(support)
 if(o.kind==='retail'){
  const summary=document.createElement('p')
  summary.textContent='Merchandise total: '+money(o.acceptedQuote.amount)+' · '+o.paymentMethod
  body.querySelector('#customer-lines').before(summary)
 }
 body.querySelector('#reorder').onclick=()=>{
  const lines=o.lines.filter(l=>products.some(p=>p.id===l.product&&p.colors.includes(l.color)))
  if(!lines.length)return notice('The original styles are unavailable. Open the studio to select alternatives.')
  const modified=lines.length!==o.lines.length||lines.some(l=>{const p=products.find(p=>p.id===l.product),old=o.products.find(p=>p.id===l.product);return JSON.stringify(p.chart)!==JSON.stringify(old.chart)||p.fabric!==old.fabric||p.gsm!==old.gsm})
  draft={id:crypto.randomUUID(),lines:clone(lines),form:{notes:'Reorder of '+o.ref+(modified?' — available styles or specifications have changed.':'')}}
  for(const l of draft.lines){
   const p=products.find(x=>x.id===l.product)
   l.quantities=Object.fromEntries(p.sizes.map(s=>[s,l.quantities[s]||0]));l.people=l.people.filter(x=>p.sizes.includes(x.size))
  }
  persist();location.href='/studio'+(modified?'?review=1':'')
 }
}
const field=(name,label,type='text',value='',extra='')=>'<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>'
const check=(name,label,value)=>'<label style="display:flex;align-items:center"><input type="checkbox" name="'+name+'" '+(value?'checked':'')+'>'+esc(label)+'</label>'
const submit=label=>'<button class="button">'+esc(label)+'</button>'
const ownerPanels=['Overview','Store orders','Catalogue','Settings','Finance & reports','Production board','Custom enquiries','Support','Audit log']
const ownerGroups=[['Workspace',[0,1,6,5]],['Catalogue',[2]],['Business',[4,7,8]],['Store',[3]]]
const ownerIcons=['◫','▤','▧','◉','▥','▦','◇','☷','◷']
const ownerRoutes=['overview','store-orders','catalogue','settings','reports','production','custom-enquiries','support','audit']
const ownerUrl=index=>index===0?'/admin':'/admin?section='+ownerRoutes[index]
let adminTab=Math.max(0,ownerRoutes.indexOf(new URLSearchParams(location.search).get('section')))
async function admin(){
 if(user?.role!=='owner'){
  main.innerHTML='<section class="wrap narrow"><div class="page-title"><h1>Owner sign in.</h1></div><div class="panel"><button class="button">Sign in</button></div></section>'
  main.querySelector('button').onclick=()=>authModal(admin,true)
  return
 }
 const result=await api('admin')
 document.body.classList.add('owner-page')
 main.innerHTML='<section class="owner-shell"><aside class="owner-sidebar"><a class="owner-logo" href="/admin"><span>✳</span>'+esc(settings.name)+'</a><p class="owner-sidebar-label">OWNER WORKSPACE</p><nav id="owner-nav" aria-label="Owner navigation">'+ownerGroups.map(([label,indices])=>'<div class="owner-nav-group"><p>'+label+'</p>'+indices.map(i=>'<a href="'+ownerUrl(i)+'" aria-current="'+(i===adminTab?'page':'false')+'"><span aria-hidden="true">'+ownerIcons[i]+'</span>'+ownerPanels[i]+'</a>').join('')+'</div>').join('')+'</nav><div class="owner-sidebar-bottom"><a href="/" target="_blank" rel="noopener">View storefront</a><button type="button" id="admin-logout">Sign out</button></div></aside><div class="owner-drawer-backdrop" hidden></div><div class="owner-content"><div class="owner-toolbar"><button type="button" class="owner-mobile-toggle button secondary small" aria-expanded="false" aria-controls="owner-nav">☰ Admin menu</button><span>'+esc(ownerPanels[adminTab])+'</span><span class="owner-chip">Owner access</span></div><div class="stack" id="admin-body"></div></div></section>'
 const toggle=main.querySelector('.owner-mobile-toggle')
 const shell=main.querySelector('.owner-shell')
 const backdrop=main.querySelector('.owner-drawer-backdrop')
 const drawer=open=>{
  shell.classList.toggle('drawer-open',open)
  backdrop.hidden=!open
  toggle.setAttribute('aria-expanded',String(open))
 }
 toggle.onclick=()=>drawer(!shell.classList.contains('drawer-open'))
 backdrop.onclick=()=>{drawer(false);toggle.focus()}
 shell.onkeydown=e=>{if(e.key==='Escape'&&shell.classList.contains('drawer-open')){drawer(false);toggle.focus()}}
 main.querySelector('#admin-logout').onclick=guard(async()=>{await api('auth/logout',{});user=null;document.body.classList.remove('owner-page');await admin()})
 const box=main.querySelector('#admin-body')
 if(path[1]==='order'&&path[2]&&adminTab===0)return adminOrder(box,path[2])
 if(adminTab===3)return adminSettings(box,result.settings,result.themes)
 if(adminTab===2)return adminCatalogue(box,result.products)
 const list=result.orders.sort((a,b)=>b.date.localeCompare(a.date))
 const helpers={esc,queue:()=>{location.href=ownerUrl(6)},exportRows:(name,rows)=>blobDownload(new Blob([csv(rows)],{type:'text/csv;charset=utf-8'}),name)}
 if(adminTab===1||adminTab===6)return ownerQueue(box,list.filter(o=>adminTab===1?o.kind==='retail':o.kind!=='retail'),{...helpers,title:ownerPanels[adminTab]})
 if(adminTab===7)return ownerSupport(box)
 if(adminTab===8)return ownerAudit(box)
 if(adminTab===4)return ownerReports(box,list,helpers)
 if(adminTab===5)return ownerBoard(box,list,{esc,move:async(order,status)=>{
  try{
   await api('admin/order/'+order.id,{action:'status',status,productionDate:order.productionDate,followup:order.followup})
   await admin();notice(order.ref+' moved to '+status.toLowerCase()+'.')
  }catch(error){notice(error.message)}
 }})
 ownerOverview(box,list,helpers)
}
function adminSettings(box,s,presets){
 const slides=clone(s.slides)
 box.innerHTML='<form class="panel stack"><h3>Storefront settings</h3><div class="columns">'+field('name','Website name','text',s.name,'required maxlength="40"')+'<label>Theme<select name="theme">'+options(presets,s.theme)+'</select></label></div>'+field('whatsapp','Business WhatsApp number with country code','tel',s.whatsapp)+'<label>Logo<input type="file" id="site-logo" accept="image/png,image/jpeg,image/webp"></label><div class="row" id="logo-preview"></div>'+check('announcementOn','Show announcement banner',s.announcementOn)+field('announcement','Announcement text','text',s.announcement,'maxlength="200"')+'<h3>Homepage carousel</h3><div class="stack" id="slides"></div><button type="button" class="button secondary" id="add-slide">Add slide</button>'+submit('Save website settings')+'</form>'
 const form=box.querySelector('form')
 let logo=s.logo
 const preview=()=>{box.querySelector('#logo-preview').innerHTML=logo?'<img src="'+esc(logo)+'" width="64" alt="Logo preview"><button type="button" class="button secondary small">Remove logo</button>':'';box.querySelector('#logo-preview button')?.addEventListener('click',()=>{logo='';preview()})}
 preview()
 box.querySelector('#site-logo').onchange=guard(async e=>{if(e.target.files[0]){logo=await uploadStorefrontImage(e.target.files[0]);preview()}})
 const edit=box.querySelector('#slides')
 function drawSlides(){
  edit.innerHTML=slides.map((s,i)=>'<div class="panel stack" data-slide="'+i+'"><h3>Slide '+(i+1)+'</h3><label>Headline<textarea name="slide-title" required maxlength="100">'+esc(s.title)+'</textarea></label><label>Description<textarea name="slide-text" maxlength="300">'+esc(s.text)+'</textarea></label>'+(s.image?'<img src="'+esc(s.image)+'" alt="Carousel image" width="140">':'')+'<label>Image<input type="file" accept="image/png,image/jpeg,image/webp"></label><div class="row"><button class="button secondary small" type="button" data-shift="-1" '+(i===0?'disabled':'')+'>Move up</button><button class="button secondary small" type="button" data-shift="1" '+(i===slides.length-1?'disabled':'')+'>Move down</button><button class="button secondary small" type="button" data-delete>Remove</button></div></div>').join('')
  edit.querySelectorAll('[data-slide]').forEach(el=>{
   const i=Number(el.dataset.slide)
   el.querySelector('[name=slide-title]').oninput=e=>slides[i].title=e.target.value
   el.querySelector('[name=slide-text]').oninput=e=>slides[i].text=e.target.value
   el.querySelector('input').onchange=guard(async e=>{if(e.target.files[0])slides[i].image=await uploadStorefrontImage(e.target.files[0]);drawSlides()})
   el.querySelectorAll('[data-shift]').forEach(b=>b.onclick=()=>{const next=i+Number(b.dataset.shift);[slides[i],slides[next]]=[slides[next],slides[i]];drawSlides()})
   el.querySelector('[data-delete]').onclick=()=>{slides.splice(i,1);drawSlides()}
  })
 }
 drawSlides()
 box.querySelector('#add-slide').onclick=()=>{if(slides.length>=10)return notice('You can add up to ten slides.');slides.push({title:'',text:'',image:''});drawSlides()}
 form.theme.onchange=()=>document.documentElement.dataset.theme=form.theme.value
 form.onsubmit=guard(async e=>{
  e.preventDefault()
  const data=Object.fromEntries(new FormData(form))
  const r=await api('admin/settings',{name:data.name,theme:data.theme,whatsapp:data.whatsapp,announcement:data.announcement,announcementOn:form.announcementOn.checked,logo,slides})
  settings=r.settings;setBrand();notice('Website settings saved.')
 })
}
function adminCatalogue(box,items){
 box.innerHTML='<div class="owner-heading"><div><h2>Apparel catalogue</h2><p>Manage product visibility, size charts, mockups and bulk rate tiers.</p></div><div class="row"><button class="button secondary" id="bulk-products" disabled>Bulk update</button><button class="button" id="new-product">Add apparel</button></div></div><div class="panel stack"><div class="columns triple"><label>Find a style<input id="catalogue-search" type="search" placeholder="Style, fabric or category"></label><label>Category<select id="catalogue-category">'+options(['All categories',...new Set(items.map(p=>p.category))])+'</select></label><label>Visibility<select id="catalogue-visibility">'+options(['All products','Published','Hidden'])+'</select></label></div><p id="catalogue-count" class="help"></p><div class="table-scroll" id="catalogue-table"></div></div>'
 const selected=new Set()
 const bulk=box.querySelector('#bulk-products')
 function bulkLabel(){bulk.disabled=!selected.size;bulk.textContent=selected.size?'Bulk update ('+selected.size+')':'Bulk update'}
 bulk.onclick=()=>{
  modalOpen('Update '+selected.size+' styles','<form class="stack"><label>Visibility<select name="visibility"><option value="keep">Keep current visibility</option><option value="publish">Publish selected</option><option value="hide">Hide selected</option></select></label>'+field('percentage','Rate adjustment (%)','number',0,'min="-90" max="1000" step=".01"')+'<p class="help">Applies to existing bulk tiers and ready-to-buy prices.</p>'+submit('Apply to '+selected.size+' styles')+'</form>')
  modal.querySelector('form').onsubmit=guard(async e=>{
   e.preventDefault();const r=await api('admin/products-bulk',{...Object.fromEntries(new FormData(e.currentTarget)),ids:[...selected]})
   modal.close();await admin();notice(r.count+' styles updated.')
  })
 }
 box.querySelector('#new-product').onclick=()=>editItem()
 function draw(){
  const search=box.querySelector('#catalogue-search').value.toLowerCase().trim()
  const category=box.querySelector('#catalogue-category').value
  const visibility=box.querySelector('#catalogue-visibility').value
  const list=items.filter(p=>(!search||[p.name,p.category,p.fabric].some(v=>String(v||'').toLowerCase().includes(search)))&&(category==='All categories'||p.category===category)&&(visibility==='All products'||p.published===(visibility==='Published')))
  box.querySelector('#catalogue-count').textContent=list.length+' of '+items.length+' styles'
  const table=box.querySelector('#catalogue-table')
  table.innerHTML=list.length?'<table><thead><tr><th scope="col">Select</th><th>Style</th><th>Category</th><th>Sizes</th><th>Tier entry</th><th>Visibility</th><th>Actions</th></tr></thead><tbody>'+list.map(p=>'<tr><td><input type="checkbox" data-select="'+esc(p.id)+'" aria-label="Select '+esc(p.name)+'" '+(selected.has(p.id)?'checked':'')+'></td><td><strong>'+esc(p.name)+'</strong><br><span class="help">'+esc(p.fabric)+'</span></td><td>'+esc(p.category)+'</td><td>'+p.sizes.length+'</td><td>'+p.tiers[0][0]+'+ · '+money(p.tiers[0][1])+'</td><td><span class="owner-chip">'+(p.published?'Published':'Hidden')+'</span></td><td><div class="row"><button class="button secondary small" data-edit="'+esc(p.id)+'">Edit</button><button class="button secondary small" data-copy="'+esc(p.id)+'">Duplicate</button></div></td></tr>').join('')+'</tbody></table>':'<p class="owner-empty">No apparel matches these filters.</p>'
  table.querySelectorAll('[data-select]').forEach(input=>input.onchange=()=>{
   if(input.checked)selected.add(input.dataset.select)
   else selected.delete(input.dataset.select)
   bulkLabel()
  })
  table.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editItem(items.find(p=>p.id===b.dataset.edit)))
  table.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{const source=items.find(p=>p.id===b.dataset.copy);editItem({...source,id:undefined,name:source.name+' copy',published:false})})
 }
 box.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',draw))
 draw()
 function editItem(p={name:'',category:'T-shirts',fabric:'',gsm:180,shape:'tee',colors:['black'],sizes:['S','M','L'],unit:'cm',chart:[],tiers:[[25,249],[100,189]],surcharges:{},printFee:0,published:false,area:placement}){
  let front=p.front||'',back=p.back||''
  modalOpen(p.id?'Edit apparel':'Add apparel','<form class="stack"><div class="columns">'+field('name','Name','text',p.name,'required')+field('category','Category','text',p.category,'required')+field('fabric','Fabric','text',p.fabric)+field('gsm','GSM','number',p.gsm,'min="0"')+'</div><label>Mockup silhouette<select name="shape">'+options(['tee','vneck','polo','oversized','long','raglan','tank','jersey','hoodie','zip','pocket','henley','crop','fitted','longpolo','halfzip','sleevehood','waffle'],p.shape)+'</select></label><div class="columns">'+field('front','Front image','file','', 'accept="image/png,image/jpeg,image/webp"')+field('back','Back image','file','', 'accept="image/png,image/jpeg,image/webp"')+'</div><div class="columns">'+check('clearFront','Use front silhouette',false)+check('clearBack','Use back silhouette',false)+'</div>'+field('colors','Colours, comma separated (names or hex values)','text',p.colors.join(', '),'required')+field('sizes','Sizes or age bands, comma separated','text',p.sizes.join(', '),'required')+'<label>Size chart unit<select name="unit">'+options(['cm','in'],p.unit)+'</select></label><label>Size chart (one row per line: size, chest, length)<textarea name="chart">'+esc(p.chart.map(x=>[x.size,x.chest,x.length].join(', ')).join('\n'))+'</textarea></label><label>Price tiers (one per line: minimum quantity, per-piece rate)<textarea name="tiers" required>'+esc(p.tiers.map(t=>t.join(', ')).join('\n'))+'</textarea></label><label>Colour surcharges (one per line: colour, amount)<textarea name="surcharges">'+esc(Object.entries(p.surcharges||{}).map(r=>r.join(', ')).join('\n'))+'</textarea></label>'+field('printFee','Per-piece print charge','number',p.printFee,'min="0" step=".01"')+'<h3>Printable area</h3><div class="columns triple">'+Object.entries({x:'Left',y:'Top',w:'Width',h:'Height',cm:'Actual width (cm)'}).map(([key,name])=>field('area_'+key,name,'number',(p.area||placement)[key],'min="0" required')).join('')+'</div>'+check('retailEnabled','Enable ready-to-buy checkout',p.retail?.enabled)+field('retailPrice','Ready-to-buy price per piece (INR)','number',p.retail?.price??'','min="0" step=".01"')+check('sample','Illustrative catalogue entry',p.sample)+check('published','Show on the website',p.published)+submit('Save apparel')+'</form>')
  const form=modal.querySelector('form')
  form.onsubmit=guard(async e=>{
   e.preventDefault();const d=Object.fromEntries(new FormData(form))
   if(d.front.size)front=await uploadStorefrontImage(d.front)
   if(d.back.size)back=await uploadStorefrontImage(d.back)
   const chart=csvRows(d.chart).map(([size,chest,length])=>({size,chest:Number(chest),length:Number(length)}))
   await api('admin/product',{...p,name:d.name,category:d.category,fabric:d.fabric,gsm:Number(d.gsm),shape:d.shape,front:d.clearFront?'':front,back:d.clearBack?'':back,colors:d.colors.split(',').map(x=>x.trim()).filter(Boolean),sizes:d.sizes.split(',').map(x=>x.trim()).filter(Boolean),unit:d.unit,chart,tiers:csvRows(d.tiers).map(row=>row.map(Number)),surcharges:Object.fromEntries(csvRows(d.surcharges)),area:Object.fromEntries(['x','y','w','h','cm'].map(k=>[k,Number(d['area_'+k])])),printFee:Number(d.printFee),retail:{enabled:form.retailEnabled.checked,price:Number(d.retailPrice)},sample:form.sample.checked,published:form.published.checked})
   modal.close();await admin();notice('Apparel saved.')
  })
 }
}
async function ownerSupport(box){
 const {tickets}=await api('admin/support')
 box.innerHTML='<div class="owner-heading"><div><h2>Customer support</h2><p>Manage order questions, cancellations and damage claims.</p></div></div><div class="panel stack">'+(tickets.length?tickets.map(t=>'<div class="owner-action"><div><strong>'+esc(t.kind)+' · '+esc(t.ref)+'</strong><p>'+esc(t.message)+'</p></div><button class="button secondary small" data-ticket="'+esc(t.id)+'">'+esc(t.state)+'</button></div>').join(''):'<p class="owner-empty">No support requests.</p>')+'</div>'
 box.querySelectorAll('[data-ticket]').forEach(b=>b.onclick=()=>{
  const t=tickets.find(x=>x.id===b.dataset.ticket)
  modalOpen(t.kind,'<form class="stack"><a href="/admin/order/'+esc(t.order)+'">'+esc(t.ref)+'</a><p>'+esc(t.message)+'</p>'+t.replies.map(x=>'<p>'+esc(x.message)+'</p>').join('')+'<label>Status<select name="state">'+options(['Open','In progress','Resolved'],t.state)+'</select></label><label>Reply<textarea name="message"></textarea></label>'+submit('Save')+'</form>')
  modal.querySelector('form').onsubmit=guard(async e=>{e.preventDefault();await api('admin/support/'+t.id,Object.fromEntries(new FormData(e.currentTarget)));modal.close();await ownerSupport(box)})
 })
}
async function ownerAudit(box){
 const {entries}=await api('admin/audit')
 box.innerHTML='<div class="owner-heading"><div><h2>Audit log</h2><p>Recent catalogue, order and support changes.</p></div></div><div class="panel table-scroll"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Reference</th></tr></thead><tbody>'+entries.map(x=>'<tr><td>'+esc(new Date(x.date).toLocaleString())+'</td><td>'+esc(x.actor)+'</td><td>'+esc(x.event)+'</td><td>'+esc(x.ref)+'</td></tr>').join('')+'</tbody></table>'+(entries.length?'':'<p class="owner-empty">New management activity will appear here.</p>')+'</div>'
}
async function customerSupport(id){
 const {tickets}=await api('support')
 const list=tickets.filter(t=>t.order===id)
 modalOpen('Order support','<div class="stack">'+list.map(t=>'<div class="panel stack"><strong>'+esc(t.kind)+' · '+esc(t.state)+'</strong><p>'+esc(t.message)+'</p>'+t.replies.map(x=>'<p>'+esc(x.message)+'</p>').join('')+'</div>').join('')+'<form class="stack"><label>Request type<select name="kind">'+options(['Order question','Cancellation request','Damage claim'])+'</select></label><label>Message<textarea name="message" required></textarea></label>'+submit('Send request')+'</form></div>')
 modal.querySelector('form').onsubmit=guard(async e=>{e.preventDefault();await api('support',{...Object.fromEntries(new FormData(e.currentTarget)),order:id});await customerSupport(id);notice('Support request submitted.')})
}
async function adminOrder(box,id){
 const {order:o}=await api('orders/'+id)
 const latest=o.quotes.at(-1),proof=o.proofs.at(-1)
 const totals=kind=>o.ledger.filter(x=>x.type===kind).reduce((n,x)=>n+x.amount,0)
 const received=totals('Customer payment')-totals('Refund')
 const amount=o.acceptedQuote?.amount??latest?.amount
 const due=amount===undefined?null:amount-received
 const actions=['Quote','Artwork proof','Record payment','Vendor quote','QC count','Shipment','Proposal','Update status']
 const whatsapp=o.phone.replace(/\D/g,'')
 const whats=whatsapp.length===10?'91'+whatsapp:whatsapp
 box.innerHTML='<div class="row"><a class="button secondary small" href="/admin">All orders</a><button class="button small" id="production-pack" '+(!proof?.approvedAt?'disabled':'')+'>Download Production Pack</button></div><div class="panel stack"><h3>'+esc(o.ref)+' · '+esc(o.name)+'</h3><p>'+esc(o.status)+' · '+o.quantity+' pieces · Required '+date(o.deadline)+' · PIN '+esc(o.pin)+'</p><p>'+esc(o.email)+' · '+esc(o.phone)+'</p><p>'+esc(o.notes)+'</p><div class="columns triple"><div><p>Received</p><strong>'+money(received)+'</strong></div><div><p>Balance due</p><strong>'+(due===null?'—':money(due))+'</strong></div><div><p>Recorded costs</p><strong>'+money(totals('Vendor payment')+totals('Expense'))+'</strong></div></div><div class="row">'+actions.map((a,i)=>'<button class="button secondary small" data-order-action="'+i+'">'+a+'</button>').join('')+'</div></div><div id="owner-lines">'+renderOrderLines(o)+'</div><div class="panel stack"><h3>Quote history</h3>'+o.quotes.map(q=>'<div class="row"><span>Version '+q.version+' · '+money(q.amount)+' · '+date(q.date)+'</span><button class="button secondary small" data-owner-quote="'+q.version+'">PDF</button>'+(whats?'<a class="button secondary small" href="https://wa.me/'+esc(whats)+'?text='+encodeURIComponent(settings.name+' quote '+o.ref+' v'+q.version+': '+money(q.amount)+'. '+q.note)+'" target="_blank" rel="noopener">Open WhatsApp</a>':'')+'</div>').join('')+'<h3>Proof history</h3>'+o.proofs.map(p=>'<div><p>'+date(p.date)+' · '+(p.approvedAt?'Approved':'Pending')+' · '+esc(p.note)+'</p><div class="row">'+p.images.map(img=>'<a href="'+esc(img)+'" download="proof"><img width="80" src="'+esc(img)+'" alt="Proof image"></a>').join('')+'</div></div>').join('')+'</div><div class="panel stack"><h3>Vendor and QC</h3>'+o.vendors.map(v=>'<p>'+esc(v.name)+' · '+money(v.cost)+' · '+esc(v.date)+' · '+esc(v.note)+'</p>').join('')+'<table><tr><th>Style / size</th><th>Received</th><th>Passed</th><th>Dispatched</th></tr>'+o.qc.map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+x.received+'</td><td>'+x.passed+'</td><td>'+x.dispatched+'</td></tr>').join('')+'</table></div><div class="panel stack"><h3>Changes and shipments</h3>'+o.changes.map(c=>'<p>'+esc(c.kind)+' · '+esc(c.state)+' · '+esc(c.message)+'</p>').join('')+o.shipments.map(x=>'<p>'+esc(x.location)+' · '+esc(x.courier)+' · '+esc(x.awb)+'</p>').join('')+'</div><div class="panel stack"><h3>Payment ledger</h3>'+o.ledger.map(l=>'<p>'+esc(l.type)+' · '+money(l.amount)+' · '+esc(l.ref)+' · '+date(l.date)+'</p>').join('')+'<h3>Activity</h3>'+o.timeline.slice().reverse().map(t=>'<p>'+date(t.time)+' · '+esc(t.event)+'</p>').join('')+'</div>'
 paintOrder(o,box.querySelector('#owner-lines'))
 box.querySelector('#production-pack').onclick=guard(()=>productionPack(o))
 box.querySelectorAll('[data-owner-quote]').forEach(b=>b.onclick=()=>quoteDownload(o,o.quotes.find(q=>q.version===Number(b.dataset.ownerQuote))))
 const textBox=(name,label)=>'<label>'+label+'<textarea name="'+name+'"></textarea></label>'
 const select=(name,label,list,value)=>'<label>'+label+'<select name="'+name+'">'+options(list,value)+'</select></label>'
 const forms=[
  ['quote',field('amount','Total quote in INR','number',latest?.amount??'','required min="0" step=".01"')+field('validity','Valid until','date',latest?.validity||'')+textBox('note','Quote breakdown or terms')],
  ['proof',field('front','Final front proof','file','','accept="image/png,image/jpeg,image/webp"')+field('back','Final back proof','file','','accept="image/png,image/jpeg,image/webp"')+textBox('note','Proof and print instructions')],
  ['payment',select('type','Entry type',['Customer payment','Vendor payment','Expense','Refund'])+field('amount','Amount in INR','number','','required min="0" step=".01"')+field('ref','Payment reference')],
  ['vendor',field('name','Vendor','text','','required')+field('cost','Vendor quote in INR','number','','required min="0" step=".01"')+field('date','Expected completion','date')+textBox('note','Terms and availability')],
  ['qc',field('label','Product, colour and size','text','','required')+field('received','Received','number','0','required min="0"')+field('passed','QC passed','number','0','required min="0"')+field('dispatched','Dispatched','number','0','required min="0"')],
  ['shipment',field('location','Destination')+field('courier','Courier')+field('awb','AWB / tracking number')+field('link','HTTPS tracking link','url')],
  ['proposal',select('kind','Proposal type',['Substitution','Split shipment','Artwork','Quantity','Delivery'])+textBox('message','Explain the cost, timing and quantity impact')],
  ['status',select('status','Status',['New enquiry','Quote sent','Order confirmed','In production','Dispatched','Delivered'],o.status)+field('productionDate','Production date','date',o.productionDate||'')+field('followup','Follow-up date','date',o.followup||'')]
 ]
 box.querySelectorAll('[data-order-action]').forEach(b=>b.onclick=()=>{
  const i=Number(b.dataset.orderAction),[action,html]=forms[i]
  modalOpen(actions[i],'<form class="stack">'+html+submit('Save')+'</form>')
  modal.querySelector('form').onsubmit=guard(async e=>{
   e.preventDefault();const d=Object.fromEntries(new FormData(e.target))
   if(action==='proof')for(const key of ['front','back'])d[key]=d[key].size?await readArtwork(d[key]):''
   await api('admin/order/'+id,{...d,action});modal.close();await adminOrder(box,id);notice('Order updated.')
  })
 })
}
function rack(){
 const preferred=['style-1','style-25','style-3','style-4','style-9','style-11']
 const styles=[...preferred.map(id=>products.find(p=>p.id===id)).filter(Boolean),...products.filter(p=>!preferred.includes(p.id))].slice(0,6)
 if(!styles.length)return
 const section=document.createElement('section')
 section.className='showroom';section.setAttribute('aria-labelledby','showroom-title')
 section.innerHTML='<svg class="rack-filters" width="0" height="0" aria-hidden="true"><defs><filter id="rack-edge-clean"><feMorphology in="SourceAlpha" operator="erode" radius="2.4" result="trimmed"/><feGaussianBlur in="trimmed" stdDeviation=".35" result="edge"/><feComposite in="SourceGraphic" in2="edge" operator="in"/></filter></defs></svg><div class="showroom-lights" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="showroom-sign"><h1 id="showroom-title">'+esc(settings.name)+'</h1><p>Custom apparel showroom</p></div><div class="showroom-scroll" tabindex="0" aria-label="Browse garments"><div class="showroom-track"><div class="showroom-rail" aria-hidden="true"></div>'+styles.map((p,i)=>'<button class="showroom-garment" data-garment="'+i+'" aria-pressed="false" aria-label="View '+esc(p.name)+'"><span class="showroom-hook" aria-hidden="true"></span>'+(p.front||rackPhoto(p)?'<img src="'+esc(p.front||rackPhoto(p))+'" alt="">':canvas(''))+'<span class="showroom-label">'+esc(p.name)+'</span></button>').join('')+'</div></div><div class="showroom-bar"><div class="showroom-instructions"><strong>Explore the rack</strong><span>Choose a garment to see the details.</span></div><div class="row showroom-nav"><button type="button" class="button secondary small" data-step="-1" aria-label="Previous garment">‹</button><button type="button" class="button secondary small" data-step="1" aria-label="Next garment">›</button></div><a class="button secondary small" href="#catalogue">Browse all apparel</a></div><div class="showroom-inspector" hidden></div>'
 main.prepend(section)
 const garments=[...section.querySelectorAll('[data-garment]')]
 const inspector=section.querySelector('.showroom-inspector')
 const strip=section.querySelector('.showroom-scroll')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let selected=-1
 function select(index){
  const product=styles[index],garment=garments[index]
  selected=index
  section.classList.add('has-selection')
  garments.forEach((item,i)=>item.setAttribute('aria-pressed',String(i===index)))
  const left=garment.offsetLeft-(strip.clientWidth-garment.offsetWidth)/2
  strip.scrollTo({left,behavior:reduced.matches?'instant':'smooth'})
  inspector.hidden=false
  inspector.innerHTML='<div><p class="showroom-inspector-type">'+esc(product.category)+'</p><h2>'+esc(product.name)+'</h2><p>'+esc(product.fabric)+' · '+esc(product.gsm)+' GSM</p><div class="row">'+product.colors.slice(0,5).map(c=>'<span class="swatch" title="'+esc(c)+'" style="background:'+safeColor(c)+'"></span>').join('')+'</div></div><div class="stack"><a class="button" href="/studio?product='+encodeURIComponent(product.id)+'">Customize</a><a class="button secondary" href="/product/'+encodeURIComponent(product.id)+'">Product details</a></div><button type="button" class="showroom-close" aria-label="Close garment details">×</button>'
  inspector.querySelector('button').onclick=()=>clear(true)
 }
 function clear(restore){
  const previous=selected
  selected=-1;inspector.hidden=true;section.classList.remove('has-selection')
  garments.forEach(item=>item.setAttribute('aria-pressed','false'))
  if(restore&&previous>=0)garments[previous].focus({preventScroll:true})
 }
 garments.forEach((item,i)=>{
  paint(item.querySelector('canvas'),styles[i],styles[i].colors[0])
  item.onclick=()=>selected===i?clear(false):select(i)
 })
 section.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>{
  const step=Number(button.dataset.step)
  select(selected<0?(step>0?0:styles.length-1):(selected+step+styles.length)%styles.length)
 })
 section.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&selected>=0){event.preventDefault();clear(true)}
  if((event.key==='ArrowLeft'||event.key==='ArrowRight')&&(event.target===strip||garments.includes(event.target))){
   event.preventDefault()
   const next=selected<0?0:(selected+(event.key==='ArrowLeft'?-1:1)+styles.length)%styles.length
   select(next);garments[next].focus({preventScroll:true})
  }
 })
}
function studioShortcuts(){
 const jersey=products.find(p=>p.id==='style-9')||products.find(p=>p.category==='Sportswear')
 const section=document.createElement('section')
 section.className='wrap storefront-shortcuts'
 section.setAttribute('aria-label','Shop and customize')
 section.innerHTML='<div><h2>Make it your team’s.</h2><p>Start with a logo, a jersey roster or the full apparel collection.</p></div><div class="row"><a class="button" href="/studio">Design with your logo</a>'+(jersey?'<a class="button secondary" href="/studio?product='+encodeURIComponent(jersey.id)+'&amp;edit=jersey">Customize a jersey</a>':'')+'<a class="button secondary" href="#catalogue">Shop apparel</a></div>'
 const rack=main.querySelector('.showroom')
 if(rack)rack.after(section)
 else main.prepend(section)
}
async function start(){
 const data=await api('catalogue');products=data.products;settings=data.settings;user=data.user;setBrand();updateCartLink()
 const params=new URLSearchParams(location.search)
 if(path[0]==='studio'){
  const chosen=products.find(p=>p.id===params.get('product'))
  if(chosen){
   const color=params.get('color')
   const existing=draft.lines.findIndex(l=>l.product===chosen.id&&(!color||color===l.color))
   if(existing>=0)active=existing
   else{draft.lines.push(makeLine(chosen,color));active=draft.lines.length-1;persist()}
  }else if(draft.lines[Number(params.get('line'))])active=Number(params.get('line'))
  if(chosen&&params.get('featured')==='1'){
   const design=featuredArtwork(chosen,current().color)
   if(design){
    const original=current()
    const line=makeLine(chosen,original.color)
    line.design=design
    if(original.design.front.length||original.design.back.length){draft.lines.push(line);active=draft.lines.length-1}
    else draft.lines[active]=line
    persist()
    params.delete('featured')
    window.history.replaceState(null,'',location.pathname+(params.size?'?'+params:''))
   }
  }
  studio()
  if(params.get('edit')==='jersey')jerseyModal()
  else if(params.has('template'))templateModal()
  if(params.has('review'))notice('Some catalogue specifications changed. Review your reorder before submitting.')
 }else if(path[0]==='product')productPage()
 else if(path[0]==='admin')await admin()
 else if(path[0]==='account')await account()
 else if(path[0]==='cart')cartPage()
 else if(path[0]==='group')await groupPage()
 else if(!path.length){home();rack();studioShortcuts()}
 else missing('Page unavailable')
 if(location.hash)requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView())
 if(!path.length){
  const target=main.querySelector('#catalogue .section-head')
  const custom=document.createElement('button')
  custom.className='button secondary small';custom.style.marginTop='12px';custom.textContent='Request a custom design';custom.onclick=createCustom;target.append(custom)
 }
}
start().catch(e=>missing(e.message))
