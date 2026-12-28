// Reconnect the owner's browser after a deployment changes address. Only sign
// Vercel's own deployment aliases. Never sign hostnames supplied in a URL.
import {createHmac} from "node:crypto";
export default function connect(req,res) {
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  const host=req.headers.host, secret=process.env.HIME_ACCESS_SHA256;
  const aliases=[process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_URL];
  if(req.method!=="GET"||!aliases.includes(host)||!/^[-a-z0-9]{1,63}\.vercel\.app$/.test(host)
    ||!/^[a-f0-9]{64}$/.test(secret||"")){
    res.writeHead(403,{"Content-Type":"text/plain; charset=utf-8"});
    return res.end("Ouvre ton lien personnel d’activation dans Hime.")
  }
  const signed=host+".0";
  const proof=createHmac("sha256",secret).update("hime-video/"+signed).digest("base64url");
  res.writeHead(302,{Location:"https://himehitmann.github.io/karaoke/?v=33f30f61b6ee#service-video="+signed+"."+proof});
  res.end()
}
