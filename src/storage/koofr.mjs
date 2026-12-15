import {md5} from 'js-md5'
import {Unzip, UnzipInflate} from 'fflate'
const base='https://app.koofr.net/dav/Koofr/zotero/'
const encode=s=>new TextEncoder().encode(s)
const max=100*1024*1024
const bad=s=>{throw Error(s)}
const crcTable=Uint32Array.from({length:256},(_,c)=>{
 for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0)
 return c
})
export function crcUpdate(crc,data){
 for(let i=0;i<data.length;i++)crc=crcTable[(crc^data[i])&255]^(crc>>>8)
 return crc
}
// One uncompressed ZIP member. Sizes and CRC are known before streaming.
function envelope(name,size,crc,mtime){
 const n=encode(name),head=new Uint8Array(30+n.length),tail=new Uint8Array(46+n.length+22)
 const h=new DataView(head.buffer),t=new DataView(tail.buffer),d=new Date(mtime)
 h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,2048,true)
 h.setUint16(10,(d.getUTCHours()<<11)|(d.getUTCMinutes()<<5)|(d.getUTCSeconds()>>1),true)
 h.setUint16(12,((d.getUTCFullYear()-1980)<<9)|((d.getUTCMonth()+1)<<5)|d.getUTCDate(),true)
 h.setUint32(14,crc,true);h.setUint32(18,size,true);h.setUint32(22,size,true);h.setUint16(26,n.length,true)
 head.set(n,30)
 t.setUint32(0,0x02014b50,true);t.setUint16(4,20,true);tail.set(head.subarray(4,30),6);tail.set(n,46)
 const e=46+n.length
 t.setUint32(e,0x06054b50,true);t.setUint16(e+8,1,true);t.setUint16(e+10,1,true)
 t.setUint32(e+12,e,true);t.setUint32(e+16,head.length+size,true)
 return {head,tail}
}
function validKey(k){if(!/^[A-Z0-9]{8}$/.test(k))bad('Invalid attachment key');return k}
async function smallText(r){
 let a='',dec=new TextDecoder()
 for await(let b of r.body){a+=dec.decode(b,{stream:true});if(a.length>16384)bad('Oversized WebDAV response')}
 return a+dec.decode()
}
async function readArchive(r,att,full){
 let size=0,count=0,done=false,entryName='',length=0,start='',end='',footer=new Uint8Array(),crc=-1
 const hash=md5.create(),dec=new TextDecoder('latin1'),chunks=[]
 let zip=new Unzip(f=>{
  if(++count>1||![0,8].includes(f.compression)||f.originalSize>max||/[\/\\\0]/.test(f.name))bad('Unsupported WebDAV ZIP member')
  entryName=f.name
  if(entryName.endsWith('%ZB64'))entryName=new TextDecoder().decode(Uint8Array.from(atob(entryName.slice(0,-5)),c=>c.charCodeAt(0)))
  if(entryName!==att.filename)bad('WebDAV filename mismatch')
  f.ondata=(err,b,last)=>{
   if(err)bad('WebDAV ZIP decompression failed')
   length+=b.length
   if(length>(full?20*1024*1024:max))bad('PDF exceeds read limit')
   hash.update(b);crc=crcUpdate(crc,b)
   if(start.length<5)start+=dec.decode(b.subarray(0,5-start.length))
   end=(end+dec.decode(b.subarray(-2048))).slice(-2048)
   if(full)chunks.push(b.slice())
   done=last
  }
  f.start()
 })
 zip.register(UnzipInflate)
 for await(let b of r.body){
  size+=b.length
  if(size>max+1048576)bad('WebDAV ZIP exceeds size limit')
  let tail=b.subarray(-4096),buf=new Uint8Array(footer.length+tail.length)
  buf.set(footer);buf.set(tail,footer.length);footer=buf.slice(-4096)
  for(let i=0;i<b.length;i+=8192)zip.push(b.subarray(i,i+8192))
 }
 zip.push(new Uint8Array(),true)
 let view=new DataView(footer.buffer),e=footer.length-22
 if(e<46||view.getUint32(e,true)!=0x06054b50||view.getUint16(e+10,true)!=1)bad('Invalid WebDAV ZIP directory')
 let c=view.getUint32(e+16,true)-size+footer.length
 if(c<0||c+46>e||view.getUint32(c,true)!=0x02014b50||view.getUint32(c+16,true)!==((~crc)>>>0)||view.getUint32(c+24,true)!=length)bad('WebDAV ZIP CRC mismatch')
 if(!done||count!=1||length<256||start!='%PDF-'||!end.includes('%%EOF')||hash.hex()!==att.md5)bad('WebDAV PDF checksum or format mismatch')
 return full?new Uint8Array(await new Blob(chunks).arrayBuffer()):{length,hash:att.md5,storage:'Koofr WebDAV'}
}
export function koofr(env){
 const username=env.KOOFR_USERNAME?.trim(),password=env.KOOFR_APP_PASSWORD
 const configured=!!(username&&password)
 async function dav(path,method='GET',body,headers={}){
  if(!configured)bad('Set KOOFR_USERNAME and KOOFR_APP_PASSWORD in Site secrets')
  if(path&&!/^[A-Z0-9]{8}\.(zip|prop)$/.test(path))bad('Invalid WebDAV path')
  const auth=btoa(Array.from(encode(username+':'+password),b=>String.fromCharCode(b)).join(''))
  const readOnly=method==='GET'||method==='HEAD'
  const uri=base+path+(readOnly?'?v='+crypto.randomUUID():'')
  let r=await fetch(uri,{method,cache:'no-store',headers:{'Cache-Control':'no-cache, no-store',Authorization:'Basic '+auth,...headers},body,redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(90000)}).catch(()=>bad('Koofr connection failed'))
  if(r.status==404&&path&&['GET','HEAD'].includes(method))return null
  if(!r.ok||method=='PUT'&&![200,201,204].includes(r.status))bad('Koofr HTTP '+r.status+({401:' Check app password',403:' Access denied',404:' Check zotero folder',412:' Existing file protected',507:' Insufficient space'}[r.status]||''))
  return r
 }
 async function check(){
  let r=await dav('','PROPFIND','<?xml version="1.0"?><propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>',{Depth:'0','Content-Type':'application/xml'})
  if(r.status!==207||!/<(?:[\w-]+:)?collection[\s/>]/i.test(await smallText(r)))bad('Koofr zotero folder not verified')
  return true
 }
 async function afterWrite(get){
  for(let delay of [0,450,1250,3000,5500]){
   if(delay)await new Promise(r=>setTimeout(r,delay))
   let result=await get()
   if(result)return result
  }
  return null
 }
 async function prop(att,unregistered=false){
  let r=await dav(validKey(att.key)+'.prop')
  if(!r)return null
  let xml=await smallText(r),mtime=Number(xml.match(/<mtime>(\d+)<\/mtime>/)?.[1]),hash=xml.match(/<hash>([a-f0-9]{32})<\/hash>/i)?.[1]
  if(!Number.isSafeInteger(mtime)||mtime<1e12||mtime>Date.now()+86400000||hash?.toLowerCase()!==att.md5){
   if(unregistered)return {conflict:true}
   bad('WebDAV hash or property mismatch. Sync Zotero before retrying.')
  }
  if(!unregistered&&att.mtime&&Math.abs(Number(att.mtime)-mtime)>1000)bad('WebDAV modification time mismatch. Sync Zotero before retrying.')
  return {mtime,hash}
 }
 async function archive(att,full,recent=false){
  const readZip=()=>dav(validKey(att.key)+'.zip')
  let r=recent?await afterWrite(readZip):await readZip()
  if(!r)bad('Koofr ZIP missing')
  return readArchive(r,att,full)
 }
 async function read(att,full){
  if(!await prop(att))return null
  return archive(att,full)
 }
 const put=(path,body,type)=>dav(path,'PUT',body,{'Content-Type':type,'If-None-Match':'*'})
 async function save(att,input,refetch){
  const k=validKey(att.key),zip=k+'.zip'
  let meta=await prop(att,true)
  if(meta?.conflict)return {conflict:true}
  if(meta)att.mtime=meta.mtime
  if(!meta){
   const existed=!!await dav(zip,'HEAD')
   if(!existed){
    let {head,tail}=envelope(att.filename,input.length,input.crc,att.mtime)
    if(input.blob)await put(zip,new Blob([head,input.blob,tail]),'application/zip')
    else{
     const stream=new FixedLengthStream(head.length+input.length+tail.length),writer=stream.writable.getWriter()
     const producer=(async()=>{
      try{
       await writer.write(head)
       let next=await refetch(writer)
       if(next.hash!==att.md5||next.length!==input.length)bad('Open PDF changed during transfer')
       await writer.write(tail);await writer.close()
      }catch(e){await writer.abort(e).catch(()=>{});throw e}
     })()
     await Promise.all([producer,put(zip,stream.readable,'application/zip')])
    }
   }
   try{await archive(att,false,true)}catch(e){
    if(existed&&/^(Invalid WebDAV ZIP directory|WebDAV ZIP CRC mismatch|WebDAV PDF checksum or format mismatch|WebDAV ZIP decompression failed|invalid zip data)$/.test(e.message))return {conflict:true}
    throw e
   }
   await put(k+'.prop','<properties version="1"><mtime>'+att.mtime+'</mtime><hash>'+att.md5+'</hash></properties>','text/xml')
   if(!await afterWrite(()=>prop(att)))bad('Koofr property verification failed')
  }else await archive(att,false,true)
  return {verified:true}
 }
 return {configured,check,save,read}
}
