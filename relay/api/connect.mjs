// Reconnect the owner's browser after a deployment changes address. Only sign
// Vercel's own deployment aliases. Never sign hostnames supplied in a URL.
import {createHmac} from "node:crypto";
export default function connect(req,res) {
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  const host=req.headers.host, secret=process.env.HIME_ACCESS_SHA256;
  const aliases=[process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_URL];
  res.setHeader("X-Content-Type-Options","nosniff");
  if(req.method!=="GET"||!aliases.includes(host)||!/^[-a-z0-9]{1,63}\.vercel\.app$/.test(host)){
    res.writeHead(403,{"Content-Type":"text/plain; charset=utf-8"});
    return res.end("Ouvre la page de production de ton service vidéo Vercel, puis clique sur « Connecter à Hime ».")
  }
  if(!/^[a-f0-9]{64}$/.test(secret||"")){
    res.writeHead(503,{
      "Content-Type":"text/html; charset=utf-8",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "X-Robots-Tag":"noindex, nofollow"
    });
    return res.end(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Configurer le service vidéo Hime</title>
<style>
body{font:1rem/1.55 system-ui,sans-serif;max-width:30rem;margin:10vh auto;padding:0 24px;color:#172447;background:#f4f7ff}
h1{font-size:1.7rem;line-height:1.2;letter-spacing:-.035em}li{margin-bottom:12px}ol{padding-left:22px}
code{overflow-wrap:anywhere}a{display:inline-block;background:#3251d4;color:white;font-weight:650;text-decoration:none;padding:12px 18px;border-radius:12px}
</style></head>
<body><main><h1>Le service vidéo reste à configurer</h1>
<p>La variable <code>HIME_ACCESS_SHA256</code> manque ou sa valeur est incorrecte sur ce déploiement.</p>
<ol>
<li>Dans ton dépôt GitHub privé, ouvre <strong>Releases → Hime · Activer les liens vidéo</strong>. Copie uniquement la valeur de cette variable dans les instructions de configuration.</li>
<li>Dans ton projet Vercel, ouvre <strong>Settings → Environment Variables</strong>. Enregistre la valeur pour <strong>Production</strong>.</li>
<li>Relance le déploiement avec <strong>Redeploy</strong>, puis ouvre la nouvelle page de production et clique sur <strong>Connecter à Hime</strong>.</li>
</ol>
<a href="https://vercel.com/dashboard" rel="noreferrer">Ouvrir Vercel</a></main></body></html>`)
  }
  const signed=host+".0";
  const proof=createHmac("sha256",secret).update("hime-video/"+signed).digest("base64url");
  res.writeHead(302,{Location:"https://himehitmann.github.io/karaoke/?v=60ab7cf131d6#service-video="+signed+"."+proof});
  res.end()
}
