// Node 22+ · node --test tools/offline.test.cjs
// The worker runs unchanged except for its in-memory fixture release. No network.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const {createHash,webcrypto}=require('node:crypto');

const template=readFileSync(join(__dirname,'..','sw.js'),'utf8')
  .replace(/const RELEASE = "[^"]+";/,'const RELEASE = "__MANIFEST_SHA256__";');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const scope='https://hime.invalid/karaoke/';
const noop=()=>{};

function setup(quota={}){
  const assets={'index.html':'<p>Démo</p>','model.bin':'0123456789'};
  if (quota.extra) assets['voice-model/extra.bin']='abcdefghij';
  if (quota.workshop) {
    assets['exemples/Styles-Hime.mp4']='clip';
    assets['exemples/chant/alto.wav']='alto';
  }
  if (quota.demo) {
    assets['Hime-Lyrics-Studio.html']='studio autonome';
    assets['exemples/Les-heures-bleues.hime']='démo';
    assets['studio.js']='const a=1;'.repeat(1500);
  }
  const files=Object.entries(assets).map(([path,data])=>({
    path,bytes:Buffer.byteLength(data),sha256:sha(data),mime:path==='index.html'?'text/html':'application/octet-stream'
  }));
  const bytes=files.reduce((n,f)=>n+f.bytes,0);
  const manifest=JSON.stringify({format:1,workerTemplate:sha(template),bytes,files});
  const release=sha(manifest),script=template.replace('__MANIFEST_SHA256__',release);
  assets['sw.js']=script;assets['offline-assets.json']=manifest;
  const slots=new Map(),calls=[];
  const caches={
    keys:()=>[...slots.keys()],delete:name=>slots.delete(name),
    match:(url,{cacheName})=>slots.get(cacheName)?.get(String(url))?.clone(),
    open(name){
      if(!slots.has(name))slots.set(name,new Map());
      const rows=slots.get(name);
      return {
        put:(url,res)=>{
          if ((quota.fail && String(url).endsWith('extra.bin')) || (quota.core && String(url).endsWith('.hime')) || (quota.noRoom && String(url).endsWith('index.html'))) throw Object.assign(Error(),{name:'QuotaExceededError'});
          rows.set(String(url),res)
        },
        match:url=>rows.get(String(url))?.clone(),
        keys:()=>Array.from(rows.keys(),url=>({url}))
      }
    }
  };
  const fetch=async url=>{
    const href=new URL(url);href.search='';
    assert(href.href.startsWith(scope));
    const key=href.href.slice(scope.length);calls.push(key);
    assert(Object.hasOwn(assets,key),key);
    return new Response(typeof assets[key]==="function"?assets[key]():assets[key])
  };
  const sw=vm.runInNewContext(script+'\n;({populate,status,cached,activeSlot})',{
    self:{registration:{scope},addEventListener:noop},fetch,caches,crypto:webcrypto,
    TextDecoder,TextEncoder,URL,Response,Headers,ReadableStream,CompressionStream,DecompressionStream,setTimeout,clearTimeout,AbortController,AbortSignal
  });
  const read=(range,path='model.bin?v=123')=>{
    const url=new URL(path,scope);
    return sw.cached(new Request(url,{headers:range?{Range:range}:{}}),url)
  };
  return {sw,assets,calls,slots,release,bytes,read}
}

test('Hors ligne · installation puis vérification intégrale du lot',async()=>{
  const {sw,release,bytes,read}=setup(),progress=[];
  assert.equal((await sw.status(true,noop)).state,'missing');
  await sw.populate(p=>progress.push(p.loaded));
  assert.equal(progress.length,2);assert.equal(progress.at(-1),bytes);
  const result=await sw.status(true,noop);
  assert.deepEqual({...result},{state:'ready',release,bytes,total:2});
  assert.equal(await (await read(null,'?essai=1')).text(),'<p>Démo</p>')
});

test('Liens du studio · les packs allégés ne récupèrent que les exemples exclus, avec vérification',async()=>{
  for(const slot of ['a','compact','core']){
    const {sw,calls,read,assets}=setup({workshop:true,extra:true,fail:slot==='compact',demo:true,core:slot==='core'});
    await sw.populate(noop);
    assert.equal(await sw.activeSlot(),slot);
    calls.length=0;
    assert.equal(await (await read(null,'?essai=chant&v=123')).text(),'<p>Démo</p>');
    const voice='exemples/chant/alto.wav',video='exemples/Styles-Hime.mp4';
    assert.equal(await (await read(null,voice)).text(),'alto');
    assert.equal(await (await read(null,video+'?v=123')).text(),'clip');
    assert.deepEqual(calls,slot==='core'?[voice,video]:slot==='compact'?[video]:[]);
    assets[video]='fake';
    assert.equal((await read(null,video)).status,slot==='a'?200:503);
  }
});

test('Hors ligne · une mauvaise empreinte laisse le lot précédent intact',async t=>{
  const {sw,assets,calls,slots,read}=setup();
  await sw.populate(noop);
  const before=await sw.activeSlot(),keys=[...slots.keys()];
  calls.length=0;
  assets['model.bin']='012345678X'; // identical byte length, different contents
  await assert.rejects(sw.populate(noop),/model\.bin|empreinte/i);
  const attempts=calls.filter(path=>path==='model.bin').length;
  assert(attempts>=1 && attempts<=3);
  t.diagnostic('Téléchargements du modèle corrompu · '+attempts);
  assert.equal(await sw.activeSlot(),before);
  assert.deepEqual([...slots.keys()],keys);
  assert.equal((await sw.status(true,noop)).state,'ready');
  assert.equal(await (await read()).text(),'0123456789')
});

test('Hors ligne · plages HTTP bornées, suffixes et plages hors limites',async()=>{
  const {sw,read,calls}=setup();
  await sw.populate(noop);calls.length=0;
  for(const [range,expected,body] of [['2-5','2-5','2345'],['-3','7-9','789'],['8-99','8-9','89']]){
    const res=await read('bytes='+range);
    assert.equal(res.status,206);assert.equal(res.headers.get('Content-Range'),'bytes '+expected+'/10');
    assert.equal(Number(res.headers.get('Content-Length')),body.length);assert.equal(await res.text(),body)
  }
  const bad=await read('bytes=10-');
  assert.equal(bad.status,416);assert.equal(bad.headers.get('Content-Range'),'bytes */10');
  assert.equal(calls.length,0)
});

test('Hors ligne · une interruption ne retélécharge pas les fichiers vérifiés et un incident réseau peut être repris',async()=>{
  const {sw,assets,calls,read}=setup();
  let n=0;
  assets['model.bin']=()=>{if(++n<5)throw new TypeError('réseau');return '0123456789'};
  await assert.rejects(sw.populate(noop),/model.bin/);
  assert.equal(await sw.activeSlot(),null);
  await sw.populate(()=>{throw Error('onglet fermé')});
  assert.equal(calls.filter(k=>k==='index.html').length,1);
  assert.equal(n,5);assert.equal(await (await read()).text(),'0123456789');
});
test('Paroles · après installation locale, les appels en ligne exigent un choix dans cet onglet',()=>{
  const app=readFileSync(join(__dirname,'..','studio.js'),'utf8');
  const start=app.indexOf('function onlineLyricsReachable()');
  const nav={onLine:true,serviceWorker:{controller:{}}}, dataset={},location={protocol:'https:',hostname:'exemple.test'};
  const ready=vm.runInNewContext(app.slice(start,app.indexOf('const songVariant',start))+';onlineLyricsReachable',
    {navigator:nav,document:{documentElement:{dataset}},location});
  assert.equal(ready(),false);
  dataset.himeRemote='on';assert.equal(ready(),true);
  nav.onLine=false;assert.equal(ready(),false);
  nav.onLine=true;location.hostname='localhost';assert.equal(ready(),false);
  location.hostname='exemple.test';nav.serviceWorker.controller=null;dataset.himeRemote='off';
  assert.equal(ready(),true)
});
test('Hors ligne · après un quota atteint, espace libéré et montage léger vérifié, puis mise à niveau',async()=>{
  const quota={extra:true,fail:true}, {sw,slots,read,assets}=setup(quota);
  await sw.populate(noop);
  assert.equal(await sw.activeSlot(),'compact');
  assert.equal([...slots.keys()].some(k=>k.endsWith('|a')),false);
  assert.equal((await sw.status(true,noop)).total,2);
  assert.equal((await sw.status(true,noop)).compact,true);
  assert.equal(await (await read(null,'?essai=clip')).text(),'<p>Démo</p>');
  assert.equal(await (await read(null,'voice-model/extra.bin')).text(),'abcdefghij');
  assets['voice-model/extra.bin']='abcdefghix';
  assert.equal((await read(null,'voice-model/extra.bin')).status,503);
  assets['voice-model/extra.bin']='abcdefghij';
  await assert.rejects(sw.populate(noop),/conservée/);
  assert.equal(await sw.activeSlot(),'compact');
  quota.fail=false;await sw.populate(noop);
  assert.equal(await sw.activeSlot(),'a');
  assert.equal((await sw.status(true,noop)).total,3);
  assert.equal([...slots.keys()].some(k=>k.endsWith('|compact')),false);
});

test('Hors ligne · dernière option compacte, sources décompressées, plages, démo vérifiée et retour au pack complet',async()=>{
  const quota={demo:true,core:true}, {sw,slots,read,assets,calls}=setup(quota);
  await sw.populate(noop);
  assert.equal(await sw.activeSlot(),'core');
  assert.equal((await sw.status(true,noop)).core,true);
  assert.equal((await sw.status(true,noop)).total,3);
  assert.equal([...slots.keys()].some(k=>k.endsWith('|compact')),false);
  const stored=[...slots].find(([name])=>name.endsWith('|core'))[1].get(scope+'studio.js');
  assert.ok(+stored.headers.get('Content-Length')<15000);
  calls.length=0;
  const app=await read(null,'studio.js?v=42');
  assert.equal(app.headers.get('X-Hime-Gzip'),null);
  assert.equal(app.headers.get('Content-Length'),'15000');
  assert.equal(await app.text(),assets['studio.js']);
  const range=await read('bytes=4-10','studio.js');
  assert.equal(await range.text(),assets['studio.js'].slice(4,11));
  assert.equal(range.headers.get('Content-Range'),'bytes 4-10/15000');
  assert.equal(calls.length,0);
  assert.equal(await (await read(null,'Hime-Lyrics-Studio.html')).text(),'studio autonome');
  const path='exemples/Les-heures-bleues.hime';
  assert.equal(await (await read(null,path)).text(),'démo');
  assets[path]='faux';
  assert.equal((await read(null,path)).status,503);
  assets[path]='démo';quota.core=false;
  await sw.populate(noop);
  assert.equal((await sw.status(true,noop)).total,5);
  assert.equal([...slots.keys()].some(k=>k.endsWith('|core')),false);
});
test('Mise à jour · si même le studio seul est trop lourd, la précédente installation reste en place',async()=>{
  const {sw,slots}=setup({demo:true,noRoom:true});
  const old='hime-assets|'+encodeURIComponent(scope)+'|'+'0'.repeat(64)+'|';
  slots.set(old+'compact',new Map());
  slots.set(old+'meta',new Map([[scope+'offline-assets.json',new Response('compact')]]));
  await assert.rejects(sw.populate(noop),/studio seul/);
  assert.deepEqual([...slots.keys()],[old+'compact',old+'meta']);
  assert.equal(await sw.activeSlot(),null)
});

test('Hors ligne · coupure pendant les modèles, aucun deuxième téléchargement du studio et reprise du pack complet',async()=>{
  const {sw,assets,calls,read,slots}=setup({extra:true,demo:true,workshop:true});
  const optional='voice-model/extra.bin';
  const original=assets[optional];
  // Plus aucun fichier n’est accessible une fois le modèle demandé.
  const snapshot={...assets};
  assets[optional]=()=>{
    for (const key of Object.keys(assets)) assets[key]=()=>{throw new TypeError('hors ligne')};
    throw new TypeError('hors ligne');
  };
  await sw.populate(noop);
  assert.equal(await sw.activeSlot(),'compact');
  assert.equal((await sw.status(true,noop)).state,'ready');
  assert.equal(calls.filter(k=>k==='studio.js').length,1);
  assert.ok(calls.indexOf('studio.js')<calls.indexOf(optional));
  assert.equal([...slots.keys()].some(k=>k.endsWith('|a')),false);
  assert.equal((await read(null,optional)).status,503);
  assert.equal(await (await read(null,'studio.js')).text(),snapshot['studio.js']);
  Object.assign(assets,snapshot);
  calls.length=0;
  await sw.populate(noop);
  assert.equal(await sw.activeSlot(),'a');
  assert.equal((await sw.status(true,noop)).state,'ready');
  assert.equal(await (await read(null,optional)).text(),original);
  assert.ok(!calls.includes('studio.js'));
});

test('Hors ligne · un exemple corrompu laisse un studio autonome vérifié, jamais de fichier non conforme',async()=>{
  const {sw,assets,calls,read}=setup({demo:true,workshop:true,extra:true});
  const example='exemples/Les-heures-bleues.hime';
  assets[example]='fake';
  await sw.populate(noop);
  assert.equal((await sw.status(true,noop)).core,true);
  assert.equal((await read(null,example)).status,503);
  assert.equal(await (await read(null,'studio.js')).text(),assets['studio.js']);
  assert.ok(!calls.includes('voice-model/extra.bin'));
  assert.equal(calls.filter(f=>f==='index.html').length,1);
});

test('Mise à jour · modèle absent, la version complète de la publication précédente est préservée',async()=>{
  const {sw,assets,slots}=setup({extra:true});
  const old='hime-assets|'+encodeURIComponent(scope)+'|'+'0'.repeat(64)+'|';
  slots.set(old+'a',new Map([[scope+'index.html',new Response('ancien')]]));
  slots.set(old+'meta',new Map([[scope+'offline-assets.json',new Response('a')]]));
  assets['voice-model/extra.bin']=()=>{throw new TypeError('indisponible')};
  await assert.rejects(sw.populate(noop),/extra\.bin/);
  assert.equal(await sw.activeSlot(),null);
  assert.equal(await slots.get(old+'a').get(scope+'index.html').text(),'ancien');
  assert.equal(await slots.get(old+'meta').get(scope+'offline-assets.json').text(),'a');
});
