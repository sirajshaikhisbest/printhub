const encoder=new TextEncoder()
export function quotePdf(lines){
 const safe=s=>String(s).replace(/₹/g,'INR ').replace(/[^\x20-\x7e]/g,' ').replace(/[()\\]/g,'\\$&')
 const stream='BT /F1 12 Tf 45 790 Td 18 TL '+lines.slice(0,40).map((s,i)=>(i?'T* ':'')+'('+safe(s).slice(0,250)+') Tj').join('\n')+' ET'
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream']
 let pdf='%PDF-1.4\n'
 const positions=objects.map((o,i)=>{const start=pdf.length;pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';return start})
 const xref=pdf.length
 pdf+='xref\n0 6\n0000000000 65535 f \n'+positions.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF'
 return new Blob([pdf],{type:'application/pdf'})
}
const table=Array.from({length:256},(_,i)=>{
 let c=i
 for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xedb88320:c>>>1
 return c
})
function crc(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^table[(c^b)&255];return (c^0xffffffff)>>>0}
export function zip(files){
 const local=[],central=[];let offset=0,centralLength=0
 for(const [name,value] of files){
  const filename=encoder.encode(name),data=typeof value==='string'?encoder.encode(value):value
  const sum=crc(data),part=new Uint8Array(30),a=new DataView(part.buffer)
  a.setUint32(0,0x04034b50,true);a.setUint16(4,20,true);a.setUint16(6,0x800,true);a.setUint32(14,sum,true);a.setUint32(18,data.length,true);a.setUint32(22,data.length,true);a.setUint16(26,filename.length,true)
  const entry=new Uint8Array(46),b=new DataView(entry.buffer)
  b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);b.setUint16(6,20,true);b.setUint16(8,0x800,true);b.setUint32(16,sum,true);b.setUint32(20,data.length,true);b.setUint32(24,data.length,true);b.setUint16(28,filename.length,true);b.setUint32(42,offset,true)
  local.push(part,filename,data);central.push(entry,filename)
  offset+=part.length+filename.length+data.length;centralLength+=entry.length+filename.length
 }
 const end=new Uint8Array(22),d=new DataView(end.buffer)
 d.setUint32(0,0x06054b50,true);d.setUint16(8,files.length,true);d.setUint16(10,files.length,true);d.setUint32(12,centralLength,true);d.setUint32(16,offset,true)
 return new Blob([...local,...central,end],{type:'application/zip'})
}
export function imageFile(source){
 const [header,content]=source.split(',')
 const type=header.match(/image\/(png|jpeg|webp)/)?.[1]||'png'
 return {type,bytes:Uint8Array.from(atob(content),c=>c.charCodeAt(0))}
}
export const csv=rows=>rows.map(row=>row.map(v=>{
 const s=String(v??'')
 return '"'+(/^[=+@\-\r\n\t]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'
}).join(',')).join('\r\n')
