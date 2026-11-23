import {palette,seedProducts} from './data.js'

const styles=[
 ['peaks','#e7d9bd'],['crest','#693b44'],['crest','#f2e8d6'],['waves','#c8cfb1'],['sweep','#ece3ca'],
 ['crest','#723e45'],['sweep','#eee2ce'],['waves','#d3e4fa'],['jersey','#fff3e0'],['crest','#283e65'],
 ['peaks','#eee3ca'],['crest','#d8d2c6'],['diamond','#dedfc0'],['crest','#584a3e'],['sweep','#f5e3d1'],
 ['orbit','#eae4d6'],['orbit','#f7db99'],['crest','#e1e3eb'],['jersey','#edf5fd'],['waves','#f1e3c6'],
 ['jersey','#f7e3cd'],['crest','#68574b'],['diamond','#e5dfcb'],['peaks','#d2dbbb'],['diamond','#56614b']
]
const roundNeckVariants=new Set(['olive','cream','navy','red'])
const authoredEditorFronts=new Set(['style-2','style-4'])
const matchingFlatLays=new Set(['style-5','style-6','style-10','style-11','style-12','style-14','style-19','style-25'])
const seededStyles=new Map(seedProducts.map(product=>[product.id,product.colors[0]]))

export function collectionImages(product,color){
 const baseColor=seededStyles.get(product.id)
 if(!baseColor||!Object.hasOwn(palette,color))return null
 const folder='/images/collection/'+product.id+'/'
 const path=folder+'colors/'+color+'/'
 const hasVariantFit=(product.id==='style-1'&&roundNeckVariants.has(color))||
  (['style-6','style-25'].includes(product.id)&&color!==baseColor)
 const fit=product.id==='style-19'?null:color===baseColor?folder+'fit.webp':hasVariantFit?path+'fit.webp':null
 const revision=matchingFlatLays.has(product.id)?'?v=2':''
 return {front:path+'front.webp'+revision,back:path+'back.webp'+revision,detail:path+'detail.webp'+revision,...(fit?{fit}:{})}
}

export function garmentPhoto(product,color,side,{editable=false}={}){
 const baseColor=seededStyles.get(product.id)
 const upload=product[side]
 const images=collectionImages(product,color)
 if(upload&&(color===product.colors?.[0]||!baseColor))return {source:upload,reference:color!==product.colors?.[0]}
 if(!images)return {source:'',reference:false}
 if(!editable||side==='back')return {source:images[side],reference:false}
 if(product.id==='style-1'){
  return {source:'/images/collection/style-1/blank-'+color+'.webp',reference:false}
 }
 if(matchingFlatLays.has(product.id)||(authoredEditorFronts.has(product.id)&&color!==baseColor))return {source:images.front,reference:false}
 return {source:images.front.replace(/front\.webp$/,'editor.webp'),reference:false}
}

export function featuredArtwork(product,color){
 if(!collectionImages(product,color))return null
 const area=product.area||{x:80,y:84,w:140,h:152}
 const center=area.x+area.w/2
 const text=(value,slot,y,height,fill)=>({kind:'text',text:value,slot,x:center,y,width:area.w*.82,height,rotation:0,fill,font:'Arial'})
 const [pattern,tint]=styles[Number(product.id.slice(6))-1]
 if(pattern==='jersey')return {front:[text('12','',area.y+area.h*.55,area.h*.32,'#fff3e0')],back:[text('PLAYER','player-name',area.y+area.h*.24,area.h*.12,'#fff3e0'),text('12','player-number',area.y+area.h*.56,area.h*.34,'#fff3e0')]}
 const c=document.createElement('canvas');c.width=1600;c.height=720
 const ctx=c.getContext('2d')
 const mark=pattern==='diamond'||pattern==='crest'
 ctx.strokeStyle=ctx.fillStyle=color==='cream'&&product.id==='style-1'?'#615544':tint
 ctx.lineWidth=mark?28:20;ctx.lineJoin='round';ctx.lineCap='round'
 if(mark){
  ctx.beginPath();ctx.moveTo(800,84);ctx.lineTo(1080,350);ctx.lineTo(800,636);ctx.lineTo(520,350);ctx.closePath();ctx.stroke()
  if(pattern==='crest'){ctx.beginPath();ctx.moveTo(653,429);ctx.lineTo(800,244);ctx.lineTo(953,429);ctx.stroke()}
  else{ctx.beginPath();ctx.arc(800,350,50,0,2*Math.PI);ctx.fill()}
 }else if(pattern==='orbit'){
  ctx.beginPath();ctx.arc(800,360,175,0,2*Math.PI);ctx.stroke()
  ctx.beginPath();ctx.ellipse(800,360,370,94,-.33,0,2*Math.PI);ctx.stroke()
  ctx.beginPath();ctx.arc(1060,236,32,0,2*Math.PI);ctx.fill()
 }else if(pattern==='sweep'||pattern==='waves'){
  for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(170,470+i*45);ctx.bezierCurveTo(580,520+i*45,830,100+i*45,1420,235+i*45);ctx.stroke()}
 }else{
  for(let i=0;i<4;i++){
   const y=55*i
   ctx.beginPath();ctx.moveTo(130,566+y/3);ctx.lineTo(550,181+y);ctx.lineTo(746,339+y);ctx.lineTo(1025,127+y);ctx.lineTo(1460,565+y/3);ctx.stroke()
  }
 }
 const width=area.w*(mark ? .38 : .82)
 return {front:[{kind:'image',src:c.toDataURL(),x:mark?area.x+area.w*.72:center,y:area.y+area.h*(mark ? .25 : .44),width,height:width*.45,rotation:0}],back:[]}
}
