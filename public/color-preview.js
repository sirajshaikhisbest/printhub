// Apply the selected fabric colour to a photo while retaining its seams, folds and backdrop.
export function tintGarment(pixels,width,height,target,detail=false){
 const rgb=target.match(/[a-f\d]{2}/gi).map(value=>parseInt(value,16))
 const at=(x,y)=>(y*width+x)*4
 const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b
 const samples=[]
 for(let y=.38;y<.72;y+=.047)for(let x=.36;x<.65;x+=.043){
  const i=at(Math.floor(width*x),Math.floor(height*y))
  samples.push(luma(pixels[i],pixels[i+1],pixels[i+2]))
 }
 samples.sort((a,b)=>a-b)
 const mid=samples[Math.floor(samples.length/2)]
 const bg=[0,1,2].map(c=>Math.round((pixels[c]+pixels[(width-1)*4+c]+pixels[(height-1)*width*4+c]+pixels[(width*height-1)*4+c])/4))
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=at(x,y),r=pixels[i],g=pixels[i+1],b=pixels[i+2]
  const distance=Math.hypot(r-bg[0],g-bg[1],b-bg[2])
  const mask=detail?1:Math.min(1,Math.max(0,(distance-21)/24))
  if(!mask)continue
  const lit=luma(r,g,b)
  const shading=(lit-mid)*.78
  for(let c=0;c<3;c++)pixels[i+c]=Math.round(pixels[i+c]*(1-mask)+Math.max(0,Math.min(255,rgb[c]+shading))*mask)
 }
 return pixels
}
