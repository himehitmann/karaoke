'use strict';
// In-memory model and service. No song data or credentials leave the tests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const script=new vm.Script(fs.readFileSync(path.join(__dirname,'..','translation.js'),'utf8')+'\nHimeTranslate');
const id=p=>p.sourceLanguage+'-'+p.targetLanguage;
const french={source:'en',target:'fr'};
function fixture(config={}){
  const created=[],destroyed=[],translated=[],sent=[],checked=[];
  const Translator={
    async availability(p){
      checked.push(id(p));
      return config.unsupported?.includes(id(p))?'unavailable':'downloadable'
    },
    async create(opts){
      const key=id(opts);
      await config.beforeCreate?.(key,opts);
      created.push(key);
      return {
        async translate(text,{signal}){
          translated.push([key,text]);
          await config.beforeLine?.(key,text,signal);
          return key+' '+text
        },
        destroy(){destroyed.push(key)}
      }
    }
  };
  async function fetch(url,{signal}){
    const query=new URL(url).searchParams,line=query.get('q');
    sent.push([query.get('langpair'),line]);
    const status=await config.send?.(line,signal)??200;
    return {ok:status===200,status,json:async()=>({responseData:{translatedText:'Web '+line}})}
  }
  const api=script.runInNewContext({Translator,fetch,AbortController,URLSearchParams,TextEncoder,setTimeout,clearTimeout});
  return {api,created,destroyed,translated,sent,checked}
}

test('Préparer pendant le clic, réutiliser modèles et refrains sans ajouter de travail à la seconde demande',async()=>{
  const {api,created,translated,destroyed,sent,checked}=fixture();
  const s=api.session(),events=[];
  const first=s.prepare({...french,onProgress:p=>events.push(p)});
  const lyrics=s.translate(['Morning','Moon','Morning',''],french);
  assert.equal(await first,true);
  assert.deepEqual([...await lyrics],['en-fr Morning','en-fr Moon','en-fr Morning','']);
  assert.ok(events.every(p=>Number.isFinite(p.percent)));assert.equal(events.at(-1).percent,100);
  await s.translate(['Moon','Sea'],french);
  assert.deepEqual(created,['en-fr']);assert.deepEqual(checked,['en-fr']);
  assert.deepEqual(translated.map(([,text])=>text),['Morning','Moon','Sea']);
  await s.translate(['Moon','Sea'],{...french,onProgress:p=>events.push(p)});
  assert.equal(events.at(-1).percent,100);assert.equal(translated.length,3);
  assert.equal(sent.length,0);assert.deepEqual(destroyed,[]);
  s.close();s.close();assert.deepEqual(destroyed,created);
  await assert.rejects(s.translate(['Moon'],french),{name:'AbortError'});
  const next=api.session();
  await next.translate(['Moon'],french);next.close();
  assert.equal(created.length,2);assert.equal(translated.length,4)
});
test('Aucun préchargement spéculatif de langue source ou de service externe',async()=>{
  const {api,created,sent,checked}=fixture();
  const s=api.session();
  for(const opts of [{},{source:'auto',target:'fr'},{source:'en',target:'en'},{...french,engine:'mymemory'}])
    assert.equal(await s.prepare(opts),false);
  assert.deepEqual(checked,[]);assert.deepEqual(created,[]);assert.deepEqual(sent,[]);
  s.close()
});
test('Le même texte dans trois paires et deux moteurs reste isolé par destination et par source',async()=>{
  const {api,translated,sent,created,destroyed}=fixture();
  const s=api.session();
  const online={...french,engine:'mymemory'};
  const calls=[french,online,{source:'en',target:'es'},{source:'de',target:'fr'},online,french];
  const answers=await Promise.all(calls.map(pair=>s.translate(['Hello'],pair)));
  assert.deepEqual(answers.map(a=>a[0]),['en-fr Hello','Web Hello','en-es Hello','de-fr Hello','Web Hello','en-fr Hello']);
  assert.equal(translated.length,3);assert.deepEqual(sent,[['en|fr','Hello']]);
  s.close();assert.equal(created.length,3);assert.equal(destroyed.length,3)
});
test('Relais anglais · un second clic reprend le téléchargement refusé et conserve le premier modèle',async()=>{
  let blocked=true;
  const {api,created,destroyed,translated}=fixture({
    unsupported:['ko-fr'],
    beforeCreate(key){if(blocked && key==='en-fr')throw Object.assign(Error(),{name:'NotAllowedError'})}
  });
  const s=api.session(),pair={source:'ko',target:'fr'};
  await assert.rejects(s.prepare(pair),{code:'ACTIVATION_REQUIRED'});
  assert.deepEqual(created,['ko-en']);assert.deepEqual(destroyed,[]);
  blocked=false;
  await s.translate(['봄날'],pair);
  assert.deepEqual(created,['ko-en','en-fr']);
  assert.deepEqual(translated.map(([key])=>key),created);
  s.close();assert.deepEqual(destroyed,created)
});
test('Les paires les moins utilisées et les premières phrases sortent du cache borné',async()=>{
  const {api,created,destroyed,translated}=fixture(),s=api.session();
  await s.translate(Array.from({length:257},(_,i)=>'Verse '+i),french);
  await s.translate(['Verse 1','Verse 0'],french);
  assert.equal(translated.length,258);
  await s.prepare({source:'en',target:'es'});
  await s.prepare({source:'en',target:'it'});
  await s.prepare(french);
  await s.prepare({source:'fr',target:'ja'});
  assert.deepEqual(destroyed,['en-es']);
  await s.translate(['Verse 1'],french);assert.equal(translated.length,258);
  await s.translate(['x'.repeat(2200)],french);await s.translate(['x'.repeat(2200)],french);
  assert.equal(translated.length,260);
  s.close();assert.deepEqual(destroyed.sort(),created.sort())
});
test('Annulation du lot pendant un modèle en cours, titres en file et nouvel appel rejetés',async()=>{
  const ctl=new AbortController();
  const {api,created,destroyed,translated}=fixture({beforeLine(){ctl.abort()}});
  const s=api.session({signal:ctl.signal});
  const first=s.translate(['One','Two'],french),second=s.translate(['Three'],french);
  await Promise.all([first,second].map(task=>assert.rejects(task,{name:'AbortError'})));
  await assert.rejects(s.prepare(french),{name:'AbortError'});
  assert.deepEqual(destroyed,created);assert.equal(translated.length,1);
  const closed=api.session({signal:ctl.signal});
  await assert.rejects(closed.translate(['Four'],french),{name:'AbortError'})
});
test('Un échec retire un modèle défectueux et la traduction suivante peut repartir',async()=>{
  let fail=true;
  const {api,created,destroyed,translated}=fixture({beforeLine(_,text){if(fail&&text==='Moon')throw Error('Modèle inactif')}});
  const s=api.session();
  await assert.rejects(s.translate(['Day','Moon'],french),/inactif/);
  assert.equal(destroyed.length,1);fail=false;
  assert.deepEqual([...await s.translate(['Day','Moon'],french)],['en-fr Day','en-fr Moon']);
  assert.equal(created.length,2);assert.equal(translated.length,3);
  s.close();assert.deepEqual(destroyed,created)
});
test('Une annulation de morceau ne bloque pas la suite et les données de la piste interrompue sont écartées',async()=>{
  const ctl=new AbortController();
  const {api,created,destroyed,translated}=fixture({beforeLine(_,text){if(text==='Moon')ctl.abort()}});
  const s=api.session();
  await assert.rejects(s.translate(['Day','Moon'],{...french,signal:ctl.signal}),{name:'AbortError'});
  await s.translate(['Day'],french);
  assert.equal(translated.length,3);assert.equal(created.length,2);
  s.close();assert.deepEqual(destroyed,created)
});
test('MyMemory · budget partagé dans le lot entre les titres et les langues, après retrait des refrains',async()=>{
  const {api,sent}=fixture(),s=api.session(),opts={...french,engine:'mymemory'};
  const a='x'.repeat(500);
  await s.translate(Array.from({length:9},(_,i)=>a.slice(1)+i),opts);
  await s.translate([a.slice(1)+'0',a,a],opts);
  assert.equal(sent.length,10);
  await assert.rejects(s.translate(['Next'],{...opts,target:'it'}),{code:'QUOTA'});
  await s.translate([a],opts);assert.equal(sent.length,10);
  await s.translate(['Next'],french);assert.equal(sent.length,10);
  s.close()
});
test('Une limitation du service évite des requêtes supplémentaires, sans repli sur le moteur local',async()=>{
  const {api,sent,created}=fixture({send:()=>429}),s=api.session(),opts={...french,engine:'mymemory'};
  await assert.rejects(s.translate(['One'],opts),{code:'QUOTA'});
  await assert.rejects(s.translate(['Two'],opts),{code:'QUOTA'});
  assert.equal(sent.length,1);assert.deepEqual(created,[]);
  s.close()
});
test('Prévoir les deux langues avant tout envoi, refuser un titre trop long et continuer avec un titre court',async()=>{
  const {api,sent,created}=fixture(),s=api.session();
  const options={source:'en',targets:['fr','es'],engine:'mymemory'};
  const long=['a'.repeat(2600)];
  assert.throws(()=>s.checkBudget(long,options),{code:'QUOTA'});
  s.checkBudget(long,{...options,engine:'local'});
  assert.deepEqual(sent,[]);assert.deepEqual(created,[]);
  const short=['a'.repeat(2500)];
  s.checkBudget(short,options);s.checkBudget(short,options);
  for(const target of options.targets)await s.translate(short,{...options,target});
  assert.equal(sent.length,10);
  assert.throws(()=>s.checkBudget(['New'],options),{code:'QUOTA'});
  s.close();assert.throws(()=>s.checkBudget(short,options),{name:'AbortError'})
});
test('Le budget tient compte des refrains, du cache par moteur et par paire et des caractères Unicode',async()=>{
  const {api,sent}=fixture(),s=api.session();
  const opts={source:'en',targets:['fr','es'],engine:'mymemory'};
  const known='é'.repeat(500);
  await s.translate([known],{...opts,target:'fr'});
  const song=['e\u0301'.repeat(500),known,' '.repeat(5),'123','a'.repeat(2000)];
  await s.translate([known],{source:'en',target:'es'});
  s.checkBudget(song,opts);
  assert.throws(()=>s.checkBudget(song,{...opts,source:'de'}),{code:'QUOTA'});
  assert.throws(()=>s.checkBudget([...song,'New'],opts),{code:'QUOTA'});
  for(const target of opts.targets)await s.translate(song,{...opts,target});
  assert.equal(sent.filter(([,text])=>text.includes('é')).length,4);
  s.checkBudget([known],opts);
  assert.throws(()=>s.checkBudget(['New'],opts),{code:'QUOTA'});
  s.close()
});
test('Le budget anticipe les évictions entre les deux langues sans modifier le cache réel',async()=>{
  const {api,sent}=fixture(),s=api.session(),opts={source:'en',engine:'mymemory',target:'es'};
  const song=Array.from({length:256},(_,i)=>'A'+i);
  const total=song.join('').length*2;
  await s.translate(['p'.repeat(5000-total),song[0]],opts);
  assert.throws(()=>s.checkBudget(song,{...opts,targets:['fr','es']}),{code:'QUOTA'});
  s.checkBudget(song,{...opts,targets:['es','fr']});
  const before=sent.length;
  await s.translate([song[0]],opts);
  assert.equal(sent.length,before);
  s.close()
});
test('MyMemory · ne pas envoyer le segment suivant si le morceau a changé pendant une requête',async()=>{
  let valid=true;
  const {api,sent}=fixture({send(line){if(line.startsWith('x'))valid=false}}),s=api.session();
  const opts={...french,engine:'mymemory',valid:()=>valid};
  await assert.rejects(s.translate(['x'.repeat(510),'Next'],opts),/Morceau modifié/);
  await assert.rejects(s.translate(['Unrelated'],opts),/Morceau modifié/);
  assert.equal(sent.length,1);assert.equal(sent[0][1].length,500);
  s.checkBudget(['y'.repeat(4500)],{...opts,targets:['fr']});
  valid=true;
  await s.translate(['Next'],opts);
  assert.equal(sent.length,2);
  s.close()
});
test('Fermeture immédiate malgré un téléchargement tardif, modèle retardataire libéré',async()=>{
  let begin,complete;
  const started=new Promise(resolve=>{begin=resolve});
  const slow=new Promise(resolve=>{complete=resolve});
  const {api,created,destroyed,translated}=fixture({
    async beforeCreate(){begin();await slow}
  });
  const s=api.session(),first=s.prepare(french),next=s.translate(['After'],french);
  await started;s.close();
  await Promise.all([first,next].map(task=>assert.rejects(task,{name:'AbortError'})));
  assert.equal(created.length,0);complete();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(destroyed,['en-fr']);assert.deepEqual(translated,[])
});
test('Une requête réseau interrompue ne peut ni alimenter le cache ni continuer vers la ligne suivante',async()=>{
  let begin,complete;
  const started=new Promise(resolve=>{begin=resolve}),slow=new Promise(resolve=>{complete=resolve});
  const {api,sent}=fixture({async send(){begin();await slow}});
  const s=api.session(),first=s.translate(['Hello','Good evening'],{...french,engine:'mymemory'});
  await started;s.close();
  await assert.rejects(first,{name:'AbortError'});complete();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sent.length,1)
});
