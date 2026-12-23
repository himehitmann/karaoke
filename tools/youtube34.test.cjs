'use strict';
// All requests, credentials and Google callbacks below are test doubles.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','youtube-upload.js'),'utf8');
const clientId='12345-test.apps.googleusercontent.com';
const scope='https://www.googleapis.com/auth/youtube.upload';
const options={clientId,title:'Soir de pluie',description:'Premier couplet',privacy:'private'};
const uploadUrl='https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=demo';
const file=(size=8)=>new Blob([new Uint8Array(size)],{type:'video/mp4'});
const response=(status,headers={},data)=>({status,headers:new Headers(headers),json:async()=>data});
const session=response(200,{Location:uploadUrl});
const success=response(201,{}, {id:'test_ABC-12',status:{privacyStatus:'private'}});
const pause=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({responses=[],authorize,lazy=false}={}){
  const events=[],requests=[],auth=[],scripts=[],globals={};
  const document={head:{append(s){scripts.push(s)}},createElement(tag){
    if(tag!=='script')throw Error('Élément imprévu');
    return {remove(){this.removed=true}}
  }};
  const install=()=>globals.google={accounts:{oauth2:{
    initTokenClient(opts){auth.push(opts);return {
      requestAccessToken(){
        events.push('login');
        if(authorize)return authorize(opts);
        opts.callback({access_token:'ephemeral',scope})
      }
    }}
  }}};
  if(!lazy)install();
  const fetch=async(url,params)=>{
    events.push(params.method);requests.push({url,...params});
    const result=responses.shift();
    return typeof result==='function'?result(params):result
  };
  const timer=(fn,ms)=>setTimeout(fn,ms>=20000?ms:1);
  const api=Function('globalThis','document','fetch','setTimeout',src+'\nreturn HimeYouTube')(globals,document,fetch,timer);
  return {api,auth,requests,events,scripts,install}
}
test('Chargement Google volontaire, sans connexion ni requête au chargement du studio',async()=>{
  const {api,scripts,events,install}=fixture({lazy:true});
  assert.equal(scripts.length,0);
  await assert.rejects(api.prepare({clientId:'pas-un-client'}),/OAuth/);
  assert.equal(scripts.length,0);
  const ready=api.prepare({clientId});
  assert.equal(scripts[0].src,'https://accounts.google.com/gsi/client');
  install();scripts[0].onload();assert.equal(await ready,true);
  await api.prepare({clientId});
  assert.equal(scripts.length,1);assert.deepEqual(events,[])
});
test('Un chargement interrompu ou en échec autorise un nouvel essai',async()=>{
  const {api,scripts,events,install}=fixture({lazy:true}),ctrl=new AbortController();
  const a=api.prepare({clientId,signal:ctrl.signal});ctrl.abort();
  await assert.rejects(a,{name:'AbortError'});assert.equal(scripts[0].removed,true);
  const b=api.prepare({clientId});scripts[1].onerror();
  await assert.rejects(b,/Google ne répond pas/);
  const c=api.prepare({clientId});install();scripts[2].onload();await c;
  assert.deepEqual(events,[])
});
test('Client Web et limites UTF-8 vérifiés avant la fenêtre Google',async()=>{
  const {api,events}=fixture();
  assert.ok(api.validClientId(' '+clientId+' '));
  for(const id of ['','secret','my.apps.googleusercontent.com.attacker.test',clientId+'.test','123-abc@google.com'])
    assert.ok(!api.validClientId(id));
  assert.equal(api.validate({...options,description:'é'.repeat(2500)}),'');
  await assert.rejects(api.upload(file(),options),/Active/);
  await api.prepare({clientId});
  for(const change of [{title:' '},{title:'a'.repeat(101)},{title:'<texte>'},{description:'x>'},{description:'é'.repeat(2501)},
    {privacy:'par défaut'},{privacy:undefined},{madeForKids:'false'},{synthetic:null}]){
    assert.ok(api.validate({...options,...change}));
    await assert.rejects(api.upload(file(),{...options,...change}))
  }
  await assert.rejects(api.upload(new Blob([]),options));
  await assert.rejects(api.upload(new Blob(['x'],{type:'text/plain'}),options));
  await assert.rejects(api.upload(file(),{...options,clientId:'1234-other.apps.googleusercontent.com'}));
  assert.deepEqual(events,[])
});
test('Un clic déclenche le choix du compte et envoie uniquement les champs validés',async()=>{
  const {api,requests,auth,events}=fixture({responses:[session,success]}),progress=[];
  await api.prepare({clientId});
  const result=api.upload(file(),{...options,madeForKids:false,synthetic:true,privacy:'unlisted',unused:'no',
    onProgress:f=>progress.push(f)});
  assert.deepEqual(events,['login']);
  assert.deepEqual(await result,{id:'test_ABC-12',url:'https://www.youtube.com/watch?v=test_ABC-12',privacy:'private'});
  assert.equal(auth[0].scope,scope);assert.equal(auth[0].include_granted_scopes,false);
  assert.equal(auth[0].client_id,clientId);assert.equal(auth[0].prompt,'select_account');
  const [post,put]=requests,u=new URL(post.url);
  assert.equal(u.origin,'https://youtube.googleapis.com');assert.equal(u.pathname,'/upload/youtube/v3/videos');
  assert.equal(u.searchParams.get('notifySubscribers'),'false');assert.equal(u.searchParams.get('uploadType'),'resumable');
  assert.equal(post.headers['X-Upload-Content-Length'],'8');
  assert.deepEqual(JSON.parse(post.body),{snippet:{title:options.title,description:options.description},
    status:{privacyStatus:'unlisted',selfDeclaredMadeForKids:false,containsSyntheticMedia:true}});
  for(const req of requests){
    assert.equal(req.credentials,'omit');assert.equal(req.redirect,'error');assert.equal(req.mode,'cors');
    assert.equal(req.headers.Authorization,'Bearer ephemeral');assert.ok(!req.url.includes('ephemeral'))
  }
  assert.equal(put.url,uploadUrl);assert.equal(put.headers['Content-Range'],'bytes 0-7/8');
  assert.equal(put.body.size,8);assert.equal(put.body.type,'video/mp4');assert.equal(progress.at(-1),1)
});
test('Le choix du public et le signalement du contenu synthétique restent facultatifs',async()=>{
  for(const privacy of ['private','unlisted','public']){
    const {api,requests}=fixture({responses:[session,success]});
    await api.prepare({clientId});
    await api.upload(new File(['webm'],'demo.webm'),{...options,privacy});
    assert.deepEqual(JSON.parse(requests[0].body).status,{privacyStatus:privacy});
    assert.equal(requests[1].body.type,'video/webm')
  }
});
test('Consentement refusé, fenêtre bloquée ou périmètre absent, aucun média transmis',async()=>{
  for(const authorize of [
    o=>o.callback({error:'access_denied',error_description:'SECRET'}),
    o=>o.callback({scope:'email',access_token:'SECRET'}),
    o=>o.error_callback({type:'popup_failed_to_open'}),
    o=>o.error_callback({type:'popup_closed'}),
    ()=>{throw Error('SECRET')}
  ]){
    const {api,requests}=fixture({authorize});
    await api.prepare({clientId});
    await assert.rejects(api.upload(file(),options),e=>!e.message.includes('SECRET'));
    assert.equal(requests.length,0)
  }
});
test('Annulation du consentement et rejet du double clic, le retour tardif ne démarre rien',async()=>{
  const {api,auth,requests}=fixture({authorize:()=>{}}),ctrl=new AbortController();
  await api.prepare({clientId});
  const task=api.upload(file(),{...options,signal:ctrl.signal});
  await assert.rejects(api.upload(file(),options),/déjà en cours/);
  assert.equal(auth.length,1);
  ctrl.abort();await assert.rejects(task,{name:'AbortError'});
  auth[0].callback({access_token:'late',scope});await pause();assert.deepEqual(requests,[])
});
test('Aucune transmission à une destination externe, non chiffrée, redirigée ou altérée',async()=>{
  for(const target of ['','/upload',uploadUrl.replace('https','http'),uploadUrl.replace('.com/','.com.example/'),
    uploadUrl.replace('www.','evil@www.'),uploadUrl.replace('www.','other.'),uploadUrl.replace('videos','captions'),
    uploadUrl.replace('upload_id','something'),uploadUrl+'#test']){
    const {api,requests}=fixture({responses:[response(200,{Location:target})]});
    await api.prepare({clientId});await assert.rejects(api.upload(file(),options),/Adresse/);
    assert.equal(requests.length,1)
  }
});
test('Découpe régulière et reprise par plage après un incident, avec un seul démarrage',async()=>{
  const n=4*1024*1024,size=2*n+40,progress=[];
  const {api,requests}=fixture({responses:[
    session,response(200,{'X-Http-Status-Code-Override':'308',Range:'bytes=0-'+(n-1)}),response(503),
    response(308,{Range:'bytes=0-'+(n+9)}),response(308,{Range:'bytes=0-'+(n*2+9)}),success
  ]});
  await api.prepare({clientId});await api.upload(file(size),{...options,onProgress:n=>progress.push(n)});
  assert.deepEqual(requests.map(r=>r.method),['POST','PUT','PUT','PUT','PUT','PUT']);
  assert.deepEqual(requests.slice(1).map(r=>r.body.size),[n,n,0,n,30]);
  assert.equal(requests[3].headers['Content-Range'],'bytes */'+size);
  assert.equal(requests[4].headers['Content-Range'],'bytes '+(n+10)+'-'+(2*n+9)+'/'+size);
  assert.equal(progress.at(-1),1);assert.deepEqual(progress,[...progress].sort((a,b)=>a-b))
});
test('Réponse finale perdue, vérification de la même session sans double publication',async()=>{
  const {api,requests}=fixture({responses:[session,()=>{throw Error('Perdu')},success]});
  await api.prepare({clientId});const result=await api.upload(file(),options);
  assert.equal(result.id,'test_ABC-12');assert.deepEqual(requests.map(r=>r.method),['POST','PUT','PUT']);
  assert.equal(requests[2].headers['Content-Range'],'bytes */8')
});
test('Un abandon pendant un transfert annule la requête active et la reprise',async()=>{
  const ctrl=new AbortController();
  const {api,requests}=fixture({responses:[session,({signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(Error('Arrêt')));ctrl.abort()
  })]});
  await api.prepare({clientId});await assert.rejects(api.upload(file(),{...options,signal:ctrl.signal}),{name:'AbortError'});
  assert.equal(requests.length,2);assert.equal(requests[1].signal.aborted,true)
});
test('Pas de boucle infinie sur une plage incohérente, un quota ou une autorisation expirée',async()=>{
  for(const res of [response(401),response(403),response(429),response(404),response(308,{Range:'bytes=0-1000'}),
    response(308,{Range:'invalid'}),response(503,{'Retry-After':'600'}),response(201,{},{id:'invalid&url='})]){
    const {api,requests}=fixture({responses:[session,res]});
    await api.prepare({clientId});await assert.rejects(api.upload(file(),options));
    assert.equal(requests.length,2)
  }
});
test('Le nombre de tentatives de reprise est borné même sans en-tête Range',async()=>{
  const {api,requests}=fixture({responses:[session,...Array(6).fill(response(308))]});
  await api.prepare({clientId});await assert.rejects(api.upload(file(),options),/non confirmé/);
  assert.equal(requests.length,5)
});
test('Reprise CORS sans en-tête facultatif quand le contrôle préalable échoue',async()=>{
  const n=4*1024*1024;
  const {api,requests}=fixture({responses:[session,()=>{throw TypeError('CORS')},
    response(308),response(308,{Range:'bytes=0-'+(n-1)}),success]});
  await api.prepare({clientId});await api.upload(file(n+8),options);
  assert.equal(requests[1].headers['X-GUploader-No-308'],'yes');
  assert.equal(requests[2].body.size,0);
  assert.ok(requests.slice(2).every(r=>!r.headers['X-GUploader-No-308']));
  assert.equal(requests[3].body.size,n);assert.equal(requests[4].body.size,8)
});
test('Une plage reçue avec réponse vide permet la reprise quand le navigateur masque le code de substitution',async()=>{
  const n=4*1024*1024;
  const {api,requests}=fixture({responses:[session,new Response(null,{status:200,headers:{Range:'bytes=0-'+(n-1)}}),success]});
  await api.prepare({clientId});await api.upload(file(n+12),options);
  assert.equal(requests[2].body.size,12);assert.ok(!requests[2].headers['X-GUploader-No-308'])
});
test('Arrêt dès la préparation ou pendant la reprise, aucun nouvel envoi',async()=>{
  const ctrl=new AbortController();
  const {api,requests}=fixture({responses:[session,response(503)]});
  await api.prepare({clientId});
  await assert.rejects(api.upload(file(),{...options,signal:ctrl.signal,onProgress:(_,message)=>{
    if(message.includes('reprise'))ctrl.abort()
  }}),{name:'AbortError'});
  assert.equal(requests.length,2);
  await assert.rejects(api.prepare({clientId,signal:ctrl.signal}),{name:'AbortError'})
});
