import {readFile,readdir,mkdir,writeFile,cp} from 'node:fs/promises'
import {extname,join} from 'node:path'
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp'}
const files=await readdir('public',{recursive:true,withFileTypes:true})
const assets={}
for(const file of files.filter(f=>f.isFile())){
 const key='/'+join(file.parentPath,file.name).slice(7)
 assets[key]=[types[extname(file.name)],(await readFile(join(file.parentPath,file.name))).toString('base64')]
}
const schema=await readFile('migrations/0001_records.sql','utf8')
const catalogue=(await readFile('public/data.js','utf8')).replaceAll('export ','')
const core=(await readFile('core.mjs','utf8')).replace(/^import .*\n/,'').replaceAll('export ','')
const entry=await readFile('worker.mjs','utf8')
await mkdir('dist/server',{recursive:true})
await mkdir('dist/.openai',{recursive:true})
await cp('.openai/hosting.json','dist/.openai/hosting.json')
await writeFile('dist/server/index.js',catalogue+'\n'+core+'\nconst assets='+JSON.stringify(assets)+'\nconst schema='+JSON.stringify(schema)+'\n'+entry)
