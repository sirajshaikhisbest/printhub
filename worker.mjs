let ready
async function storage(env){
 if(!env.DB)throw new Error('The PrintHub database binding is missing.')
 if(!ready)ready=env.DB.prepare(schema.trim()).run().catch(error=>{ready=null;throw error})
 await ready
 const bind=(sql,...values)=>env.DB.prepare(sql).bind(...values)
 return {
  async get(key){return JSON.parse((await bind('SELECT value FROM records WHERE key=?',key).first())?.value||'null')},
  async list(prefix){return (await bind('SELECT value FROM records WHERE substr(key,1,?)=?',prefix.length,prefix).all()).results.map(row=>JSON.parse(row.value))},
  async put(key,value){await bind('INSERT INTO records VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value)).run()},
  async insert(key,value){return !!(await bind('INSERT OR IGNORE INTO records VALUES (?,?)',key,JSON.stringify(value)).run()).meta.changes},
  async del(key){await bind('DELETE FROM records WHERE key=?',key).run()}
 }
}
export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(url.pathname.startsWith('/api/')){
   try{return await api(req,await storage(env),env)}
   catch(error){console.error(error);return Response.json({error:'Server storage is temporarily unavailable.'},{status:503})}
  }
  if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405})
  const a=assets[url.pathname]||(!/\.[\w]+$/.test(url.pathname)?assets['/index.html']:null)
  if(!a)return new Response('Not found',{status:404})
  const headers={'Content-Type':a[0],'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Cache-Control':url.pathname.startsWith('/images/')?'public, max-age=86400':'no-cache'}
  return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(a[1]),c=>c.charCodeAt(0)),{headers})
 }
}
