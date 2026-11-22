import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFile,mkdir} from 'node:fs/promises'
import {resolve,extname} from 'node:path'
import {api} from './core.mjs'
const state=process.env.PRINTHUB_DB||'.data/printhub.sqlite'
if(state!==':memory:')await mkdir(resolve(state,'..'),{recursive:true})
const sqlite=new DatabaseSync(state)
sqlite.exec(await readFile(new URL('./migrations/0001_records.sql',import.meta.url),'utf8'))
const db={
 get:key=>JSON.parse(sqlite.prepare('SELECT value FROM records WHERE key=?').get(key)?.value||'null'),
 list:prefix=>sqlite.prepare('SELECT value FROM records WHERE substr(key,1,?)=?').all(prefix.length,prefix).map(row=>JSON.parse(row.value)),
 put:(key,value)=>sqlite.prepare('INSERT INTO records VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value)),
 insert:(key,value)=>!!sqlite.prepare('INSERT OR IGNORE INTO records VALUES (?,?)').run(key,JSON.stringify(value)).changes,
 del:key=>sqlite.prepare('DELETE FROM records WHERE key=?').run(key)
}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp'}
const port=Number(process.env.PORT||3000)
createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://'+req.headers.host)
  let response
  if(url.pathname.startsWith('/api/')){
   const body=req.method==='GET'||req.method==='HEAD'?undefined:req
   response=await api(new Request(url,{method:req.method,headers:req.headers,body,duplex:body?'half':undefined}),db,process.env)
  }else{
   const path=url.pathname
   const file=extname(path)?resolve('public','.'+path):resolve('public/index.html')
   if(!file.startsWith(resolve('public')+'/'))throw new Error('Unknown path')
   const data=await readFile(file)
   response=new Response(data,{headers:{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'}})
  }
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))
 }catch{res.writeHead(404);res.end('Not found')}
}).listen(port,'0.0.0.0',()=>console.log('PrintHub listening on '+port))
