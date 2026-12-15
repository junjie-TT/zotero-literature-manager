import app from '../dist/server/index.js'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {md5} from 'js-md5'
const db=new DatabaseSync(':memory:'),env={DB:{prepare(q){let stmt=db.prepare(q),a=[];return {bind(...b){a=b;return this},run:()=>stmt.run(...a),first:()=>stmt.get(...a),all:()=>({results:stmt.all(...a)})}}}},headers={'oai-authenticated-user-id':'me','x-desk':'1'}
let post=(body,path='/api')=>app.fetch(new Request('https://desk'+path,{method:'POST',headers,body:JSON.stringify(body)}),env).then(r=>r.json())
let call=async(name,args={})=>{let r=await post({name,args});if(r.error)throw Error(r.error);return r.data}
assert.equal((await app.fetch(new Request('https://desk/mcp'),env)).status,401)
console.log('Tools:',(await post({id:1,method:'tools/list'},'/mcp')).result.tools.length)
assert.equal((await call('get_connection_status')).connected,false)
assert.equal((await call('settings')).active,0)
assert.deepEqual(JSON.parse((await post({id:3,method:'tools/call',params:{name:'get_connection_status',arguments:{}}},'/mcp')).result.content[0].text),{connected:false,reason:'ZOTERO_API_KEY'})
env['Automatic Zotero Client Key ']='mock_secret'
const remote=new Map(),apiFetch=global.fetch
let puts=0,breakProp=false,delayed=new Set()
let items=[],perms={library:true,notes:true,write:true},body='%PDF-1.6\n'+'a'.repeat(300)+'\n%%EOF',hash=md5(body)
global.fetch=async(url,o)=>{
let u=new URL(url),p=u.pathname.replace('/users/123',''),j=v=>Response.json(v)
if(u.hostname=='api.crossref.org')return j({message:{title:['Example article'],DOI:'10.1234/abc'}})
if(u.hostname=='api.openalex.org')return j({locations:[]})
if(p=='/keys/current')return j({userID:123,key:env.ZOTERO_API_KEY,access:{user:perms}})
if(u.hostname=='app.koofr.net'){
 assert.equal(o.redirect,'manual')
 assert(!o.headers['Zotero-API-Key'])
 assert.equal(o.headers.Authorization,'Basic '+btoa(env.KOOFR_USERNAME+':'+env.KOOFR_APP_PASSWORD))
 assert(u.pathname.startsWith('/dav/Koofr/zotero/'))
 let filename=u.pathname.split('/').pop()
 if(o.method=='PUT'){
  puts++;assert.equal(o.headers['If-None-Match'],'*')
  if(breakProp&&filename.endsWith('.prop'))return new Response(null,{status:507})
 }
 if(process.env.TEST_DAV){
  let r=await apiFetch('http://127.0.0.1:19843/'+filename,{...o,duplex:'half'})
  return r
 }
 if(o.method=='GET'&&remote.has(filename)&&!delayed.has(filename)&&delayed.size<2){delayed.add(filename);return new Response(null,{status:404})}
 if(o.method=='PROPFIND')return new Response('<D:collection/>',{status:207})
 if(o.method=='PUT'){
  assert(!remote.has(filename));remote.set(filename,await new Response(o.body).arrayBuffer());return new Response(null,{status:201})}
 return remote.has(filename)?new Response(remote.get(filename)):new Response(null,{status:404})
}
assert.equal(o.headers['Zotero-API-Key'],'mock_secret')
if(p=='/collections/COLLECT1')return j({data:{key:'COLLECT1',name:'Lab'}})
if(p=='/collections')return j([{data:{key:'COLLECT1',name:'Lab'}}])
if(p=='/items/top')return j(items.filter(x=>!x.parentItem).map(data=>({data})))
if(p=='/items'&&o.method=='POST'){let key=JSON.parse(o.body)[0].key||String(10000000+items.length);items.push({...JSON.parse(o.body)[0],key,version:1});return j({successful:{0:{key}}})}
let [,kind,k,end]=p.split('/'),x=items.find(v=>v.key==k)
if(end=='children')return j(items.filter(v=>v.parentItem==k).map(data=>({data})))
if(end=='file'){assert(!o.method);return new Response(body)}
if(o.method=='PATCH'){assert.equal(o.headers['If-Unmodified-Since-Version'],String(x.version));Object.assign(x,JSON.parse(o.body));x.version++;return new Response(null,{status:204})}
return j({data:x})}
let query='10.1234/abc',key='10000000',collection='COLLECT1'
assert.equal((await call('list_collections')).length,1)
assert.equal((await call('resolve_metadata',{query}))[0].DOI,query)
assert.equal((await call('add_paper',{query})).action,'Added')
assert.equal((await call('search_papers',{query})).length,1)
assert.equal((await call('check_duplicates',{query})).length,1)
assert.equal((await call('add_paper',{query,collection})).action,'Reused')
assert.deepEqual(items[0].collections,[collection])
assert.equal((await call('tag_papers_batch',{keys:[key,'invalid'],tags:['A']})).failed,1)
assert.equal(items[0].tags[0].tag,'A')
assert.equal((await call('add_note',{key,text:'**hello**'})).parentItem,key)
assert.equal((await call('get_notes',{key})).length,1)
let input={key,confirmed:true,base64:btoa(body)}
assert.equal((await call('attach_user_provided_pdf',input)).status,'USER_ACTION_REQUIRED')
assert.equal(items.length,2)
env.KOOFR_USERNAME='mock@example.invalid';env.KOOFR_APP_PASSWORD=crypto.randomUUID()
assert.equal((await call('check_webdav_connection')).storage.folderVerified,true)
assert.equal((await call('attach_user_provided_pdf',{...input,base64:'bad'})).status,'UPLOAD_FAILED')
breakProp=true
assert.match((await call('attach_user_provided_pdf',input)).reason,/507/)
assert.equal(items.length,2)
breakProp=false
let uploaded=await call('attach_user_provided_pdf',input)
assert.equal(uploaded.verified,true,JSON.stringify(uploaded))
assert.equal(puts,3)
assert.equal((await call('attach_user_provided_pdf',input)).verified,true)
assert.equal(puts,3)
assert.equal((await call('verify_attachments',{key})).webdavVerified,true)
if(!process.env.TEST_DAV){
 let name=uploaded.attachment+'.zip',b=new Uint8Array(remote.get(name));b[90]^=2
 assert.equal((await call('verify_attachments',{key})).status,'DOWNLOAD_FAILED');b[90]^=2
}
assert.equal((await call('verify_institutional_pdf',{key})).verified,true)
perms.write=false;await assert.rejects(call('add_tags',{key,tags:['B']}),/Write/);perms.write=true
// Batch tag regression: preview is read-only, delta preserves unrelated tags and
// collections, each item is version-checked, legacy replacement accepts tag records.
const second='20000000';
items.push({key:second,version:1,itemType:'journalArticle',title:'Second',tags:[{tag:'Old'},{tag:'Keep',type:1}],collections:[collection]})
const changes=[{key,tags:['Rating: 5'],remove:['A']},{key:second,tags:['Check: Metadata'],remove:['Old']}]
let tagPreview=await call('update_tags_batch',{changes})
assert.equal(tagPreview.confirmationRequired,true)
assert.deepEqual(items[0].tags,[{tag:'A'}])
assert.equal(tagPreview.before.length,2)
let savedTags=await call('confirm_changes',{id:tagPreview.id})
assert.equal(savedTags.failed,0,JSON.stringify(savedTags))
assert.deepEqual(items[0].tags,[{tag:'Rating: 5'}])
assert.deepEqual(items.find(v=>v.key==second).tags,[{tag:'Keep',type:1},{tag:'Check: Metadata'}])
assert.deepEqual(items[0].collections,[collection])
await assert.rejects(call('confirm_changes',{id:tagPreview.id}),/Expired/)
await assert.rejects(call('update_tags_batch',{changes:[{key,remove:['x']},{key,tags:['y']}]}),/Duplicate item key/)
await assert.rejects(call('update_tags_batch',{changes:[{key,tags:['x'],remove:['x']}]}),/same tag/)
let legacy=await call('update_metadata_batch',{changes:[{key,fields:{tags:[{tag:'A'}]}}]})
assert.equal((await call('confirm_changes',{id:legacy.id})).failed,0)
assert.deepEqual(items[0].tags,[{tag:'A'}])
let invalid=await call('update_metadata_batch',{changes:[{key,fields:{tags:['invalid']}}]})
assert.equal((await call('confirm_changes',{id:invalid.id})).failed,1)
let stale=await call('update_tags_batch',{changes:[{key,remove:['A']},{key:second,remove:['Check: Metadata']}]})
items[0].version++
let partial=await call('confirm_changes',{id:stale.id})
assert.equal(partial.failed,1)
assert.match(partial.results[0].error,/Version conflict/)
assert.deepEqual(items[0].tags,[{tag:'A'}])
assert.deepEqual(items.find(v=>v.key==second).tags,[{tag:'Keep',type:1}])
items.splice(items.findIndex(v=>v.key==second),1)
console.log('Batch tag preview, confirmation, validation and conflict tests passed')
let args={key,collection},preview=await call('remove_from_collection',args)
assert.equal(items[0].collections.length,1);items[0].version++
await assert.rejects(call('confirm_changes',{id:preview.id}),/conflict/)
let {id}=await call('remove_from_collection',args)
await call('confirm_changes',{id});await assert.rejects(call('confirm_changes',{id}),/Expired/)
assert.equal(items[0].collections.length,0)
assert.equal(items.length,3)
console.log('PASS')
let appPass=env.KOOFR_APP_PASSWORD
delete env.KOOFR_APP_PASSWORD
const mock=global.fetch
let host='bucket.s3.us-east-1.amazonaws.com',tamper=false
global.fetch=async (url,o)=>{
 if(url.endsWith('/file'))return Response.redirect('https://'+host+'/download',302)
 if(url.endsWith('/download')){assert(!o.headers);return new Response(tamper?body.replace('a','b'):body)}
 return mock(url,o)}
assert.equal((await call('verify_attachments',{key})).verified,true)
tamper=true
assert.equal((await call('verify_attachments',{key})).reason,'Checksum mismatch')
host='s3.amazonaws.com.invalid'
assert.match((await call('verify_attachments',{key})).reason,/Unrecognized/)
env.KOOFR_APP_PASSWORD=appPass;let testPaper={key:'ABCD1234',title:'Correct Example Paper',creators:[{lastName:'Smith',creatorType:'author'}],url:'https://arxiv.org/abs/2401.12345'}
items.push(testPaper)
global.fetch=async(url,o)=>url.includes('arxiv.org/abs/')?new Response('<meta name="citation_title" content="Correct Example Paper"><meta name="citation_author" content="Smith, A"><meta name="citation_pdf_url" content="https://arxiv.org/pdf/2401.12345">'):url.includes('arxiv.org/pdf/')?new Response(body):mock(url,o)
const find=()=>call('find_pdf',{key:testPaper.key})
assert.equal((await find()).verification.md5,hash)
testPaper.title='Wrong Example Paper'
assert.match((await find()).reason,/title mismatch/)
testPaper.title='Correct Example Paper'
testPaper.creators[0].lastName='Jones'
assert.match((await find()).reason,/author match/)
console.log('PDF regression tests passed')
global.FixedLengthStream=class extends TransformStream{constructor(n){super({transform(c,ctrl){n-=c.length;ctrl.enqueue(c)},flush(){assert.equal(n,0)}})}}
testPaper.creators[0].lastName='Smith'
body='%PDF-1.6\n'+'a'.repeat(21*1024*1024)+'%%EOF'
hash=md5(body)
let source=global.fetch,reads=0
global.fetch=async (url,o)=>url.includes('arxiv.org/pdf/')&&++reads==2?new Response(body.replace('a','c')):source(url,o)
const large=()=>call('download_pdf',{key:testPaper.key})
if(!process.env.TEST_DAV){let mismatch=await large();assert.match(mismatch.reason,/changed during transfer/);assert.equal(items.length,4)}else reads=3

let saved=await large()
assert.equal(saved.verified,true,saved.reason)
assert.equal(saved.verification.md5,hash)
assert.equal((await call('verify_attachments',{key:testPaper.key})).webdavVerified,true)
if(process.env.TEST_DAV){
 const {readFileSync,writeFileSync}=await import('node:fs')
 let content=readFileSync(process.env.TEST_DAV),record={key:'EFGH2345',itemType:'journalArticle',title:'Fixture'}
 items.push(record)
 let v=await post({id:42,method:'tools/call',params:{name:'attach_user_provided_pdf',arguments:{key:record.key,confirmed:true,base64:content.toString('base64')}}},'/mcp')
 assert.equal(v.result.isError,false,JSON.stringify(v))
 let result=JSON.parse(v.result.content[0].text)
 assert.equal(result.verified,true)
 writeFileSync(process.env.TEST_DAV+'.json',JSON.stringify(items.find(t=>t.key==result.attachment)))
}
console.log('Stream, mismatch and retry passed')
if(!process.env.TEST_DAV){
 const {zipSync}=await import('fflate')
 const f=items.find(v=>v.key==uploaded.attachment)
 let actual=new TextEncoder().encode('%PDF-1.6\n'+'a'.repeat(300)+'\n%%EOF')
 remote.set(f.key+'.zip',zipSync({[f.filename]:actual}).buffer)
 assert.equal((await call('verify_attachments',{key})).webdavVerified,true)
 let previous=global.fetch
 global.fetch=(url,o)=>url.includes('app.koofr.net')?new Response(null,{status:401}):previous(url,o)
 let status=await call('check_webdav_connection')
 assert.equal(status.storage.folderVerified,false)
 assert(!JSON.stringify(status).includes(appPass))
 assert.equal((await call('verify_attachments',{key})).status,'DOWNLOAD_FAILED')
 console.log('Desktop-style deflate ZIP and invalid credential checks passed')
}
if(!process.env.TEST_DAV){
 const {koofr}=await import('../src/storage/koofr.mjs')
 const f=items.find(v=>v.key==uploaded.attachment),dav=koofr(env)
 global.fetch=mock
 let plan={...f,mtime:f.mtime-9000}
 assert.equal((await dav.save(plan,{})).verified,true)
 assert.equal(plan.mtime,f.mtime)
 await assert.rejects(dav.read({...f,mtime:f.mtime-9000},false),/modification time/)
 const before=puts
 assert.equal((await dav.save({...f,md5:'0'.repeat(32)},{})).conflict,true)
 assert.equal(puts,before)
 console.log('Pending timestamp recovery and no-overwrite checks passed')
}
if(!process.env.TEST_DAV){
 const {koofr}=await import('../src/storage/koofr.mjs')
 const f=items.find(v=>v.key==uploaded.attachment),dav=koofr(env)
 const truncated=remote.get(f.key+'.zip').slice(0,-22)
 remote.set('PARTIAL2.zip',truncated)
 const before=puts
 assert.equal((await dav.save({...f,key:'PARTIAL2'},{})).conflict,true)
 assert.equal(remote.get('PARTIAL2.zip'),truncated)
 assert.equal(puts,before)
 console.log('Truncated unregistered ZIP preserved')
}
