import {createHistory} from './studio-history.js'

export function mountInlineEditor(root,{product,paint,getColor,readArtwork,getDraft,saveDraft,openStudio,notice}){
 const width=300,height=320
 const area=product.area||{x:80,y:84,w:140,h:152}
 const history=createHistory(24)
 let side='front',selected=null,drag=null,currentColor=getColor()
 let design=getDraft(currentColor)
 root.innerHTML=`
 <div class="inline-editor-stage"><canvas width="600" height="640" aria-label="Editable garment preview" tabindex="0"></canvas><span class="inline-canvas-side" aria-live="polite"></span></div>
 <div class="inline-toolstrip" role="group" aria-label="Scrollable design tools" tabindex="0">
  <button type="button" data-tool="text">Add text</button><button type="button" data-tool="logo">Upload logo</button><button type="button" data-tool="front">Front</button><button type="button" data-tool="back">Back</button>
  <button type="button" data-tool="undo">Undo</button><button type="button" data-tool="redo">Redo</button>
  <button type="button" data-tool="duplicate">Duplicate</button><button type="button" data-tool="forward">Bring forward</button>
  <button type="button" data-tool="center">Center</button><button type="button" data-tool="replace">Replace logo</button>
  <button type="button" data-tool="delete">Delete</button>
 </div>
 <input type="file" hidden accept="image/png,image/jpeg,image/webp">
 <div class="inline-properties">
  <label>Layer<select data-field="layer"></select></label>
  <label data-text>Text<input data-field="text" maxlength="180"></label>
  <label data-text>Font<select data-field="font"><option>Arial</option><option>Georgia</option><option>Courier New</option></select></label>
  <label data-text>Text color<input data-field="fill" type="color"></label>
  <label>Size<input data-field="size" type="range" min="12" max="200"></label>
  <label>Rotation<input data-field="rotation" type="range" min="-180" max="180"></label>
 </div>
 <p class="help" data-photo-notice hidden></p><div class="inline-editor-footer"><span role="status" class="help" data-save-state></span><button type="button" class="button" data-studio>Continue to order setup</button></div>`
 const canvas=root.querySelector('canvas')
 const file=root.querySelector('input[type=file]')
 const properties=root.querySelector('.inline-properties')
 const getField=key=>properties.querySelector('[data-field="'+key+'"]')
 const layers=()=>design[side]
 const state=()=>({design,side})
 const snapshot=()=>history.push(state())
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))
 const angle=layer=>layer.rotation*Math.PI/180
 const local=(point,layer)=>{
  const a=-angle(layer),x=point.x-layer.x,y=point.y-layer.y
  return {x:x*Math.cos(a)-y*Math.sin(a),y:x*Math.sin(a)+y*Math.cos(a)}
 }
 const pixels=event=>{
  const rect=canvas.getBoundingClientRect()
  return {x:(event.clientX-rect.left)*width/rect.width,y:(event.clientY-rect.top)*height/rect.height}
 }
 function render(){
  root.querySelector('.inline-canvas-side').textContent=side==='front'?'Front':'Back'
  const photo=paint(canvas,product,currentColor,side,layers(),layers().indexOf(selected),true)
  const photoNote=root.querySelector('[data-photo-notice]')
  photoNote.hidden=!photo?.reference
  photoNote.textContent=photo?.reference?'Reference garment photo. Selected color: '+currentColor+'.':''
  const tools=root.querySelectorAll('[data-tool]')
  for(const button of tools){
   const tool=button.dataset.tool
   if(tool==='front'||tool==='back')button.setAttribute('aria-pressed',String(tool===side))
   if(tool==='undo'||tool==='redo')button.disabled=tool==='undo'?!history.canUndo:!history.canRedo
   if(['duplicate','forward','center','replace','delete'].includes(tool))button.disabled=!selected||(tool==='replace'&&selected.kind!=='image')||(tool==='forward'&&selected===layers().at(-1))
  }
  properties.hidden=!layers().length
  const select=getField('layer')
  select.replaceChildren(new Option('Select a layer',''))
  layers().forEach((layer,index)=>select.add(new Option(layer.kind==='text'?(layer.text||'Text '+(index+1)):'Logo '+(index+1),index)))
  select.value=selected?String(layers().indexOf(selected)):''
  for(const label of properties.querySelectorAll('[data-text]'))label.hidden=selected?.kind!=='text'
  for(const key of ['size','rotation'])getField(key).disabled=!selected
  if(selected){
   getField('size').value=selected.width;getField('rotation').value=selected.rotation
   if(selected.kind==='text'){
    getField('text').value=selected.text;getField('font').value=selected.font;getField('fill').value=selected.fill
   }
  }
 }
 function commit(refresh=true){
  const saved=saveDraft(currentColor,design)
  root.querySelector('[data-save-state]').textContent=saved?'Draft saved on this device.':'Draft is open. Device storage is unavailable.'
  if(refresh)render()
 }
 function transformSize(layer,next){
  const ratio=clamp(next,12,200)/layer.width
  layer.width*=ratio;layer.height*=ratio
 }
 let fileTarget=null
 for(const button of root.querySelectorAll('[data-tool]'))button.onclick=()=>{
  const key=button.dataset.tool
  if(key==='front'||key==='back'){side=key;selected=null;render();return}
  if(key==='logo'||key==='replace'){fileTarget=key==='replace'?selected:null;file.click();return}
  if(key==='undo'||key==='redo'){
   const result=history[key](state())
   if(result){design=result.design;side=result.side;selected=null;commit()}
   return
  }
  snapshot()
  if(key==='text'){
   selected={kind:'text',text:'Your text',x:area.x+area.w/2,y:area.y+area.h*.44,width:112,height:23,rotation:0,fill:'#ffffff',font:'Arial'}
   layers().push(selected);commit();getField('text').focus();getField('text').select()
   return
  }
  const index=layers().indexOf(selected)
  if(key==='delete'){layers().splice(index,1);selected=null}
  if(key==='duplicate'){
   selected={...selected,x:clamp(selected.x+9,0,width),y:clamp(selected.y+9,0,height)}
   layers().splice(index+1,0,selected)
  }
  if(key==='forward'&&index<layers().length-1)[layers()[index],layers()[index+1]]=[layers()[index+1],layers()[index]]
  if(key==='center'){selected.x=area.x+area.w/2;selected.y=area.y+area.h/2}
  commit()
 }
 file.onchange=async()=>{
  const input=file.files[0],target=fileTarget,color=currentColor,face=side
  file.value=''
  if(!input)return
  try{
   const src=await readArtwork(input),image=new Image()
   image.src=src;await image.decode()
   if(color!==currentColor||face!==side)return notice('Select the same side and color to add your logo.')
   if(target&&!layers().includes(target))return
   snapshot()
   const scale=Math.min((target?.width||118)/image.naturalWidth,(target?.height||110)/image.naturalHeight)
   const layer={kind:'image',src,x:target?.x??area.x+area.w/2,y:target?.y??area.y+area.h*.45,width:image.naturalWidth*scale,height:image.naturalHeight*scale,rotation:target?.rotation||0,slot:target?.slot}
   if(target)layers()[layers().indexOf(target)]=layer
   else layers().push(layer)
   selected=layer;commit()
  }catch(error){notice(error.message||'Choose a valid logo image.')}
 }
 getField('layer').onchange=event=>{
  selected=event.target.value===''?null:layers()[Number(event.target.value)]
  render()
 }
 for(const key of ['text','fill','font','size','rotation']){
  const input=getField(key)
  let recording=false
  input.onchange=input.onblur=()=>{recording=false;render()}
  input.oninput=()=>{
   if(!selected)return
   if(!recording){snapshot();recording=true}
   if(key==='size')transformSize(selected,Number(input.value))
   else selected[key]=key==='rotation'?Number(input.value):input.value
   paint(canvas,product,currentColor,side,layers(),layers().indexOf(selected),true)
   commit(false)
  }
 }
 canvas.onpointerdown=event=>{
  const point=pixels(event)
  const nearCorner=layer=>{
   const relative=local(point,layer)
   return Math.abs(Math.abs(relative.x)-layer.width/2)<11&&Math.abs(Math.abs(relative.y)-layer.height/2)<11
  }
  const resize=selected&&nearCorner(selected)
  const hit=resize?selected:layers().findLast(layer=>{
   const where=local(point,layer)
   return Math.abs(where.x)<=layer.width/2+5&&Math.abs(where.y)<=layer.height/2+5
  })
  selected=hit||null;render()
  if(!hit)return
  drag={point,x:hit.x,y:hit.y,width:hit.width,radius:Math.hypot(point.x-hit.x,point.y-hit.y)||1,resize,changed:false}
  canvas.setPointerCapture(event.pointerId)
 }
 canvas.onpointermove=event=>{
  if(!drag)return
  const point=pixels(event)
  if(!drag.changed){
   if(Math.hypot(point.x-drag.point.x,point.y-drag.point.y)<2)return
   snapshot();drag.changed=true
  }
  if(drag.resize)transformSize(selected,drag.width*Math.hypot(point.x-selected.x,point.y-selected.y)/drag.radius)
  else{
   selected.x=clamp(drag.x+point.x-drag.point.x,0,width)
   selected.y=clamp(drag.y+point.y-drag.point.y,0,height)
  }
  paint(canvas,product,currentColor,side,layers(),layers().indexOf(selected),true)
 }
 canvas.onpointerup=canvas.onpointercancel=()=>{
  if(drag?.changed)commit()
  drag=null
 }
 canvas.onkeydown=event=>{
  const deltas={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
  if(!selected||!deltas[event.key])return
  event.preventDefault();snapshot()
  const [dx,dy]=deltas[event.key],step=event.shiftKey?10:1
  selected.x=clamp(selected.x+dx*step,0,width);selected.y=clamp(selected.y+dy*step,0,height)
  commit()
 }
 root.querySelector('[data-studio]').onclick=()=>{commit();openStudio(currentColor)}
 render()
 return {
  setColor(color){
   if(color===currentColor)return
   currentColor=color;design=getDraft(color);selected=null;drag=null;history.clear()
   root.querySelector('[data-save-state]').textContent=''
   render()
  }
 }
}
