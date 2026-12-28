import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
import {video} from "../service.mjs";
import {allowed} from "../access.mjs";

// Node streaming handler. Forward only the page URL and drop any caller
// cookies or proxy headers. Never buffer the remote file in the function.
export default async function handle(req,res){
  const stop=new AbortController();
  const cancel=()=>stop.abort();
  res.once("close",cancel);
  try{
    const options={method:req.method,signal:stop.signal,headers:{}};
    for(const key of ["authorization","origin","content-type","x-hime-video","content-length"]){
      if(typeof req.headers[key]==="string")options.headers[key]=req.headers[key];
    }
    if(req.method==="POST"){
      // Vercel may have parsed a text/plain body before invoking the handler.
      if(typeof req.body==="string"||Buffer.isBuffer(req.body))options.body=req.body;
      else if(req.body===undefined){options.body=Readable.toWeb(req);options.duplex="half"}
      else options.body="";
    }
    const input=new Request("https://hime.invalid/video",options);
    const result=await video(input,{authorize:r=>allowed(r,process.env.HIME_ACCESS_SHA256)});
    res.writeHead(result.status,Object.fromEntries(result.headers));
    if(!result.body)return res.end();
    await pipeline(Readable.fromWeb(result.body),res,{signal:stop.signal});
  }catch{
    if(!res.headersSent&&!res.destroyed){res.writeHead(502,{"Cache-Control":"no-store"});res.end()}
    else res.destroy()
  }finally{res.off("close",cancel)}
}
