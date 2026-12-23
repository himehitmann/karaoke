'use strict';
// All requests, language engines and model downloads are simulated.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const script=new vm.Script(fs.readFileSync(path.join(__dirname,'..','translation.js'),'utf8')+'\nHimeTranslate');
function fixture(overrides={}){
  const traffic=[];
  const fetch=async(url,options)=>{
    const query=new URL(url);
    traffic.push({query,options});
    return {ok:true,status:200,json:async()=>({responseStatus:'200',responseData:{translatedText:query.searchParams.get('q')}})}
  };
  const engine=script.runInNewContext({fetch,TextEncoder,AbortController,URLSearchParams,setTimeout,clearTimeout,...overrides});
  return {engine,traffic}
}
const pair=p=>p.sourceLanguage+'-'+p.targetLanguage;
function mockModels(config={}){
  const opened=[],closed=[],calls=[];
  const Translator={
    availability:async p=>config.block?.includes(pair(p))?'unavailable':'downloadable',
    async create(p){
      const id=pair(p);
      if(config.failure===id)throw Object.assign(Error('no activation'),{name:'NotAllowedError'});
      opened.push(id);
      p.monitor({addEventListener:(name,cb)=>{assert.equal(name,'downloadprogress');cb({loaded:.34,total:1})}});
      return {
        async translate(text,{signal}){
          assert.equal(signal,p.signal);
          calls.push({id,text});
          return config.transform?config.transform(text):id+' '+text
        },
        destroy(){closed.push(id)}
      }
    }
  };
  return {...fixture({Translator}),opened,closed,calls}
}
test('Détection locale sans modèle, refrain répété et parole ambiguë',async()=>{
  const {engine,traffic}=fixture();
  for(const [text,code] of [
    ['Je suis avec toi dans les rues de ma ville','fr'],['I know you are the light of my night','en'],
    ['Yo soy el que quiero para mi vida','es'],['Eu não sei o que você quer da minha vida','pt'],
    ['Ich bin in der Stadt und du bist hier','de'],['Io sono con te nella notte','it'],
    ['私の心の中に','ja'],['하늘을 나는 새','ko'],['山上的花开了','zh'],['أنا أحب هذا الوقت','ar'],
    ['No no no',''],['♪ … 123',''],['A',''],['La la la la','']
  ])assert.equal(await engine.detect([text,text,'']),code,text);
  assert.equal(traffic.length,0)
});
test('Détecteur intégré prioritaire, libéré même en cas d’incertitude ou d’erreur',async()=>{
  let destroyed=0,mode='clear';
  const LanguageDetector={availability:async()=>'available',create:async()=>({
    async detect(text){
      assert.equal(text,'I know you are the light of my night');
      if(mode==='throw')throw Error('offline');
      return [{detectedLanguage:'pt-BR',confidence:mode==='clear'?.98:.32}]
    },destroy(){destroyed++}
  })};
  const {engine}=fixture({LanguageDetector});
  const sample=['I know you are the light of my night'];
  assert.equal(await engine.detect([...sample,...sample]),'pt');
  mode='unclear';assert.equal(await engine.detect(sample),'en');
  mode='throw';assert.equal(await engine.detect(sample),'en');
  assert.equal(destroyed,3)
});
test('Préserver les silences, dédupliquer les refrains et signaler la progression',async()=>{
  const events=[];
  const {engine,traffic,calls,closed}=mockModels({transform:s=>'  '+s+'\n traduit  '});
  assert.equal(engine.local(),true);
  const input=['The sun is in my eyes','','The sun is in my eyes  ','♪','Night'];
  const result=await engine.translate(input,{target:'fr',onProgress:event=>events.push(event)});
  assert.deepEqual([...result],['The sun is in my eyes traduit','','The sun is in my eyes traduit','♪','Night traduit']);
  assert.equal(input[2],'The sun is in my eyes  ');
  assert.equal(calls.length,2);
  assert.equal(events[0].phase,'detect');assert.ok(events.some(e=>e.phase==='download' && e.percent===34));
  assert.equal(events.at(-1).percent,100);assert.equal(events.at(-1).total,2);
  assert.equal(events.at(-1).source,'en');assert.equal(events.at(-1).target,'fr');
  assert.deepEqual(closed,['en-fr']);assert.equal(traffic.length,0)
});
test('Aucun repli réseau implicite, y compris si le navigateur n’a pas de modèle adapté',async()=>{
  const {engine,traffic}=fixture();
  assert.equal(engine.local(),false);
  await assert.rejects(engine.translate(['An example'],{source:'en'}),/indisponible/);
  await assert.rejects(engine.translate(['An example'],{source:'en',engine:'auto'}),/moteur/);
  await assert.rejects(engine.translate(['An example'],{engine:'mymemory'}),/incertaine/);
  await assert.rejects(engine.translate(['An example'],{engine:'mymemory',source:'fr-FR'}),/déjà/);
  await assert.rejects(engine.translate(['An example'],{engine:'mymemory',source:'en',target:'en|de'}),/langue/);
  assert.deepEqual([...(await engine.translate(['','♪','  '],{engine:'mymemory'}))],['','♪','']);
  assert.equal(traffic.length,0);
  const unavailable=mockModels({block:['ja-fr','en-fr']});
  await assert.rejects(unavailable.engine.translate(['春の花']),/indisponible/);
  assert.equal(unavailable.traffic.length,0);assert.equal(unavailable.opened.length,0)
});
test('Relais anglais annoncé seulement pour une paire non prise en charge',async()=>{
  const {engine,traffic,calls,closed}=mockModels({block:['ko-fr']});
  const events=[];
  const out=await engine.translate(['하늘을 나는 새'],{onProgress:p=>events.push(p.message)});
  assert.equal(out[0],'en-fr ko-en 하늘을 나는 새');
  assert.deepEqual(calls.map(c=>c.id),['ko-en','en-fr']);
  assert.deepEqual(closed,['ko-en','en-fr']);assert.equal(traffic.length,0);
  assert.ok(events.some(m=>m.includes('anglais')))
});
test('Si la deuxième création de modèle échoue, libérer la première',async()=>{
  const {engine,closed,traffic}=mockModels({block:['ko-fr'],failure:'en-fr'});
  await assert.rejects(engine.translate(['하늘을 나는 새']),/Relance/);
  assert.deepEqual(closed,['ko-en']);assert.equal(traffic.length,0)
});
test('Une ligne vide renvoyée par le modèle ne décale jamais la suite',async()=>{
  const {engine,closed,calls}=mockModels({transform:s=>s==='Second'?' ':s});
  await assert.rejects(engine.translate(['First','Second','Third'],{source:'en'}),/phrase/);
  assert.deepEqual(closed,['en-fr']);assert.equal(calls.length,2)
});
test('Annulation pendant le traitement ou avant le premier envoi',async()=>{
  const ctl=new AbortController();
  const {engine,calls,closed,traffic}=mockModels({transform:s=>{ctl.abort();return s}});
  const options={source:'en',signal:ctl.signal};
  await assert.rejects(engine.translate(['First','Second'],options),{name:'AbortError'});
  await assert.rejects(engine.translate(['First'],{...options,engine:'mymemory'}),{name:'AbortError'});
  await assert.rejects(engine.detect(['First'],options),{name:'AbortError'});
  assert.equal(calls.length,1);assert.deepEqual(closed,['en-fr']);assert.equal(traffic.length,0)
});
test('MyMemory sur demande, une seule requête par ligne distincte, sans autre donnée',async()=>{
  const {engine,traffic}=fixture();
  const input=['First & last? #1',' ', 'First & last? #1','Second'];
  const out=await engine.translate(input,{source:'en',target:'de',engine:'mymemory'});
  assert.deepEqual([...out],[input[0],'',input[0],input[3]]);
  assert.equal(traffic.length,2);
  for(const {query,options} of traffic){
    assert.equal(query.origin+query.pathname,'https://api.mymemory.translated.net/get');
    assert.deepEqual([...query.searchParams.keys()],['q','langpair']);
    assert.equal(query.searchParams.get('langpair'),'en|de');
    assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error')
  }
});
test('Limiter chaque segment à 500 octets UTF-8, jamais de coupure au milieu d’un caractère',async()=>{
  const {engine,traffic}=fixture();
  const lines=['日光'.repeat(160),'Été sur la côte '.repeat(60).trim()];
  const out=await engine.translate(lines,{source:'ja',target:'en',engine:'mymemory'});
  assert.equal(out.length,2);assert.equal(out[0].replaceAll(' ',''),lines[0]);assert.equal(out[1],lines[1]);
  assert.ok(traffic.length>=4);
  for(const {query} of traffic){
    const text=query.searchParams.get('q');
    assert.ok(Buffer.byteLength(text)<=500);assert.ok(text.length>0);assert.ok(!text.includes('\ufffd'))
  }
});
test('Refuser les grosses requêtes avant de commencer à consommer le quota anonyme',async()=>{
  const {engine,traffic}=fixture();
  await assert.rejects(engine.translate(['First','a'.repeat(4996)],{source:'en',engine:'mymemory'}),/5 000/);
  assert.equal(traffic.length,0)
});
test('Traiter une annulation réseau et ne jamais envoyer la ligne suivante',async()=>{
  const ctl=new AbortController();let count=0;
  const {engine}=fixture({fetch:async(url,{signal})=>{
    count++;ctl.abort();assert.ok(signal.aborted);throw Error('aborted')
  }});
  await assert.rejects(engine.translate(['One','Two'],{source:'en',engine:'mymemory',signal:ctl.signal}),{name:'AbortError'});
  assert.equal(count,1)
});
test('Les erreurs de quota et les réponses invalides ne remplacent pas les sous-titres',async()=>{
  for(const [status,responseStatus,translatedText,expected] of [
    [429,null,null,/Limite/],[200,'429','not a caption',/Limite/],[200,200,'MYMEMORY WARNING: quota',/Limite/],
    [503,null,null,/pas pu/],[200,403,'denied',/pas pu/],[200,200,null,/pas pu/],[200,200,'&nbsp;',/vide/]
  ]){
    const {engine}=fixture({fetch:async()=>({ok:status===200,status,json:async()=>({responseStatus,responseData:{translatedText}})})});
    await assert.rejects(engine.translate(['Hello'],{engine:'mymemory',source:'en'}),expected)
  }
});
test('Restituer les apostrophes et accents sans interpréter de HTML',async()=>{
  const {engine}=fixture({fetch:async()=>({ok:true,status:200,json:async()=>({
    responseData:{translatedText:'L&#39;air &amp; l&#x27;&#233;toile\n du soir'}
  })})});
  const out=await engine.translate(['Good evening'],{engine:'mymemory',source:'en'});
  assert.equal(out[0],"L'air & l'étoile du soir")
});
test('Suggestion rapide bornée, sans appel réseau ni téléchargement inutile pour MyMemory',async()=>{
  let checked=0,downloads=0;
  const LanguageDetector={availability:async()=>{checked++;return 'downloadable'},create:async()=>{downloads++;throw Error('offline')}};
  const {engine,traffic}=fixture({LanguageDetector});
  const sample=['The sun is in my eyes'];
  assert.equal(engine.suggest(['The sun is in my eyes '.repeat(120),'夜空の下'.repeat(1000)]),'en');
  assert.equal(engine.suggest(['La ville dort encore','Un trait de lumière','Et la mer se lève']),'fr');
  assert.equal(checked,0);assert.equal(downloads,0);assert.equal(traffic.length,0);
  await engine.translate(sample,{engine:'mymemory'});
  assert.equal(traffic[0].query.searchParams.get('langpair'),'en|fr');
  assert.equal(checked,0);assert.equal(downloads,0);
  assert.equal(await engine.detect(sample),'en');
  assert.equal(checked,1);assert.equal(downloads,0)
});
test('Suggestions pour les autres langues proposées dans le sélecteur',()=>{
  const {engine}=fixture();
  for(const [text,lang] of [
    ['Jeg elsker dig og vil ikke gå nu','da'],['Jag älskar dig och vill inte gå nu','sv'],
    ['Mä rakastan sua ja sä olet mun kaikki','fi'],['Ještě nejsem ale chci tě teď když jsi se mnou','cs'],
    ['Kocham cię i nie chcę już być jak ty','pl'],['Em vẫn còn nhớ anh trong đêm','vi'],
    ['Aku selalu ingin kamu dan kita bersama lagi','id'],['Vreau să îți spun că te iubesc și azi','ro'],
    ['Ik hou van je en wil met jou naar de stad','nl'],['Я хочу щоб ти мене любив і мені було добре','uk'],
    ['Я люблю тебя и мы снова вместе','ru'],['Ben seni çok seviyorum ve sen benim her şeyimsin','tr'],
    ['אני אוהב את השמש','he'],['Θέλω να είμαι εδώ','el'],['मैं तुम्हें प्यार करता हूँ','hi'],['ฉันรักคุณเสมอ','th']
  ])assert.equal(engine.suggest([text]),lang,text)
});
