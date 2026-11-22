const types = [
 ['Round-neck T-shirt','T-shirts','Cotton',180,'tee','black'],
 ['V-neck T-shirt','T-shirts','Cotton',180,'vneck','cream'],
 ['Polo T-shirt','T-shirts','Polycotton',220,'polo','navy'],
 ['Oversized T-shirt','T-shirts','Cotton',240,'oversized','olive'],
 ['Long-sleeve T-shirt','T-shirts','Cotton',200,'long','black'],
 ['Raglan-sleeve T-shirt','T-shirts','Cotton',190,'raglan','cream'],
 ['Sleeveless / Tank Top','T-shirts','Cotton',180,'tank','olive'],
 ['Dri-fit Sports T-shirt','Sportswear','Polyester',150,'tee','navy'],
 ['Sports Jersey','Sportswear','Polyester',160,'jersey','red'],
 ['Crew-neck Sweatshirt','Hoodies & Layers','Cotton blend',300,'long','cream'],
 ['Pullover Hoodie','Hoodies & Layers','Cotton blend',320,'hoodie','black'],
 ['Zip-up Hoodie','Hoodies & Layers','Cotton blend',320,'zip','navy'],
 ['Pocket Tee','T-shirts','Cotton',190,'pocket','olive'],
 ['Henley Tee','T-shirts','Cotton',190,'henley','cream'],
 ['Cropped Tee','T-shirts','Cotton',180,'crop','red'],
 ['Fitted Tee','T-shirts','Cotton',180,'fitted','black'],
 ['Kids’ Round-neck Tee','Kids','Cotton',170,'tee','red'],
 ['Long-sleeve Polo','T-shirts','Polycotton',220,'longpolo','navy'],
 ['Reversible Team Jersey','Sportswear','Polyester',165,'jersey','navy'],
 ['Mesh Training Bib','Sportswear','Polyester mesh',120,'tank','olive'],
 ['Basketball Jersey','Sportswear','Polyester mesh',170,'tank','red'],
 ['Half-zip Sweatshirt','Hoodies & Layers','Cotton blend',300,'halfzip','cream'],
 ['Sleeveless Hoodie','Hoodies & Layers','Cotton blend',260,'sleevehood','black'],
 ['Oversized Hoodie','Hoodies & Layers','Cotton blend',350,'hoodie','olive'],
 ['Waffle-knit T-shirt','T-shirts','Waffle-knit cotton blend',220,'waffle','cream']
]
export const palette = {black:'#262827',cream:'#ded8c5',navy:'#273752',olive:'#687258',red:'#963d38'}
export const categories = ['All styles', 'T-shirts','Sportswear','Hoodies & Layers','Kids']
export const seedProducts = types.map(([name,category,fabric,gsm,shape,color],i) => {
 const kids=category==='Kids'
 const sizes=kids?['4–5 yrs','6–7 yrs','8–9 yrs','10–11 yrs','12–13 yrs']:['XS','S','M','L','XL','2XL','3XL']
 const base=gsm>=260?549:gsm>=200?329:249
 return {id:'style-'+(i+1),name,category,fabric,gsm,shape,colors:[color,...Object.keys(palette).filter(x=>x!==color)],sizes,chart:sizes.map((size,i)=>({size,chest:(kids?31:45)+i*2,length:(kids?44:65)+i*2})),unit:'cm',tiers:[[25,base],[50,base-30],[100,base-60],[250,base-80]],surcharges:{},printFee:0,area:{x:80,y:84,w:140,h:152,cm:32},published:true,sample:true,front:'',back:''}
})
export function quote(lines,products) {
 const counts = Object.create(null)
 for(const line of lines) counts[line.product]=(counts[line.product]||0)+Object.values(line.quantities).reduce((n,q)=>n+Number(q),0)
 return lines.map(line=>{
  const p=products.find(p=>p.id===line.product)
  if(!p) return {count:0,rate:null,total:null}
  const count=Object.values(line.quantities).reduce((n,q)=>n+Number(q),0)
  const tier=[...p.tiers].sort((a,b)=>b[0]-a[0]).find(([minimum])=>minimum<=counts[p.id])
  const rate=tier?Number(tier[1])+Number(p.surcharges?.[line.color]||0)+Number(p.printFee||0):null
  return {count,rate,total:rate===null?null:count*rate,base:tier?.[1],minimum:Math.min(...p.tiers.map(x=>x[0]))}
 })
}
