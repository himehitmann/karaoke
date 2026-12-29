// Hime's browser already has a short-lived, signed download. Forward only
// the matching attachment, so the editor can read it without storing it.
const site="https://himehitmann.github.io";
const storage="https://0f81db1ab9990111730cf92d2bf8e174.r2.cloudflarestorage.com";
const maxPayload=4608,maxMedia=1024**3;
const contentTypes=/^(?:video\/(?:mp4|webm|quicktime|x-matroska)|application\/octet-stream)$/i;

async function readPayload(request){
  const reader=request.body?.getReader();
  if(!reader)return null;
  const bytes=new Uint8Array(maxPayload);
  let length=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(value.length>maxPayload-length){
        reader.cancel().catch(()=>{});
        return null
      }
      bytes.set(value,length);length+=value.length
    }
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,length)))
  }catch{return null}
  finally{reader.releaseLock()}
}

function attachment(data,now){
  if(!data||Object.keys(data).length!==2)return null;
  const {url,name}=data;
  if(typeof name!=="string"||typeof url!=="string"||url.length>4096||
     !url.startsWith(storage+"/downvideo/dl/")||/[\s\\#]/.test(url))return null;
  let u;
  try{u=new URL(url)}catch{return null}
  if(u.href!==url||u.origin!==storage||u.username||u.password)return null;
  const path=/^\/downvideo\/dl\/(\d{10})\/[a-f0-9]{32}\/([a-zA-Z0-9_-][a-zA-Z0-9._-]{0,139}\.(?:mp4|webm|mkv|mov))$/i.exec(u.pathname);
  if(!path||name!==path[2])return null;
  const q=u.searchParams,disposition='attachment; filename="'+name+'"';
  // Reject duplicates and unsigned extras. Only the storage provider
  // verifies the actual signature. Never log, re-sign or rewrite the URL.
  if([...q].length!==7||q.get("response-content-disposition")!==disposition||
     q.get("X-Amz-Algorithm")!=="AWS4-HMAC-SHA256"||q.get("X-Amz-SignedHeaders")!=="host"||
     !/^[a-f0-9]{64}$/.test(q.get("X-Amz-Signature")||""))return null;
  const date=q.get("X-Amz-Date"),ttl=q.get("X-Amz-Expires");
  const parts=/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(date);
  const scope=/^[a-f0-9]{32}\/(\d{8})\/auto\/s3\/aws4_request$/.exec(q.get("X-Amz-Credential"));
  if(!parts||scope?.[1]!==date.slice(0,8)||!/^[1-9]\d{0,3}$/.test(ttl)||Number(ttl)>1800)return null;
  const issued=Date.UTC(+parts[1],parts[2]-1,+parts[3],+parts[4],+parts[5],+parts[6]);
  const expires=Number(path[1])*1000;
  if(new Date(issued).toISOString().replace(/[-:]|\.000/g,"")!==date||
     issued>now+60000||expires>now+1860000||expires<=issued)return null;
  return {url,disposition,expired:Math.min(expires,issued+ttl*1000)<=now}
}

function exactLength(body,length){
  // Workers natively enforce Content-Length without buffering a full video
  // in the isolate. The Web Streams fallback provides the same checks in tests.
  if(typeof FixedLengthStream==="function"){
    const {readable,writable}=new FixedLengthStream(length);
    body.pipeTo(writable).catch(()=>{});
    return readable
  }
  let remaining=length;
  return body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      remaining-=chunk.byteLength;
      if(remaining<0)throw Error("Invalid media length");
      controller.enqueue(chunk)
    },
    flush(){if(remaining)throw Error("Incomplete media")}
  }))
}

export default {
  async fetch(request,env){
    const target=new URL(request.url);
    if(target.pathname!=="/api/import")return env.ASSETS.fetch(request);
    const origin=request.headers.get("Origin");
    const headers=new Headers({
      "Cache-Control":"private, no-store, no-transform",
      "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Vary":"Origin"
    });
    const empty=status=>new Response(null,{status,headers});
    if(target.protocol!=="https:"||!origin||(origin!==site&&origin!==target.origin))return empty(403);
    headers.set("Access-Control-Allow-Origin",origin);
    if(target.search)return empty(400);
    if(request.method==="OPTIONS"){
      if(request.headers.get("Access-Control-Request-Method")!=="POST")return empty(405);
      headers.set("Access-Control-Allow-Methods","POST");
      headers.set("Access-Control-Allow-Headers","Content-Type");
      return empty(204)
    }
    if(request.method!=="POST")return empty(405);
    if(!/^text\/plain(?:;\s*charset=utf-8)?$/i.test(request.headers.get("Content-Type")||"")||
       request.headers.has("Content-Encoding"))return empty(415);
    if(Number(request.headers.get("Content-Length"))>maxPayload)return empty(413);
    try{
      const data=await readPayload(request);
      if(!data)return empty(400);
      const source=attachment(data,Date.now());
      if(!source)return empty(400);
      if(source.expired)return empty(410);
      const media=await fetch(source.url,{
        method:"GET",redirect:"manual",credentials:"omit",referrerPolicy:"no-referrer",
        cache:"no-store",headers:{"Accept-Encoding":"identity"},signal:request.signal
      });
      const reject=status=>{
        media.body?.cancel().catch(()=>{});
        return empty(status)
      };
      if(media.status!==200||!media.body){
        return reject([403,404,410,429].includes(media.status)?media.status:502)
      }
      const raw=media.headers.get("Content-Length"),length=Number(raw);
      if(!/^[1-9]\d{0,9}$/.test(raw))return reject(502);
      if(length>maxMedia)return reject(413);
      if(!contentTypes.test(media.headers.get("Content-Type")||"")||
         media.headers.get("Content-Disposition")!==source.disposition||
         !/^identity$/i.test(media.headers.get("Content-Encoding")||"identity")||
         media.headers.has("Content-Range"))return reject(502);
      headers.set("Content-Type","application/octet-stream");
      headers.set("Content-Length",raw);
      headers.set("X-Hime-Total",raw);
      headers.set("Access-Control-Expose-Headers","Content-Length, X-Hime-Total");
      return new Response(exactLength(media.body,length),{headers})
    }catch{return empty(502)}
  }
}
