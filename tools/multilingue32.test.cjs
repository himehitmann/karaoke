'use strict';
// Exercise the same editor callbacks as the panel with an in-memory translator.
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const core=src.slice(src.indexOf('const himeTranslationDrafts='),src.indexOf('function himeClipCredits('));
function song(){
  return {id:'one',title:'Matin',duration:10,lang:'auto',cues:[
    {t:1,e:2,text:'Aube'},{t:2,e:4,text:''},{t:4,e:6,text:'Lumière'},{t:7,e:9,text:'Aube'}
  ],wordCues:[[{t:1,e:2,text:'Aube'}]]}
}
function panel(custom={},online=()=>true){
  const tr=song(),fields={},calls=[],downloads=[];
  let current=tr,saves=0;
  const $=key=>fields[key]??={value:'',options:[],dataset:{},append(node){this.options.push(node)}};
  class Option{constructor(textContent,value){Object.assign(this,{textContent,value})}}
  $('trFrom').append(new Option('Auto','auto'));
  $('trExtra').append(new Option('Aucune',''));
  const api=Function('$','selected','dirty','previewFrame','HimeTranslate','Option','safeName','downloadBlob','onlineLyricsReachable',core+`
    himeTranslationBind();
    return {refresh:himeTranslationUI,get:himeCaptionLines,srt:himeSrt}
  `)($,()=>current,()=>saves++,()=>{},{
    local:()=>true,suggest:()=>'fr',detect:async()=>'fr',
    async translate(lines,options){
      calls.push(options);
      options.onProgress({phase:'translate',percent:25,message:'Test'});
      return lines.map(line=>options.target+' '+line)
    },...custom
  },Option,x=>x,(file,name)=>downloads.push({file,name}),online);
  function pick(track){current=track;api.refresh(track)}
  pick(tr);
  $('himeTranslationDetails').open=true;$('himeTranslationDetails').ontoggle();
  const change=(name,value)=>{$(name).value=value;$(name).onchange()};
  const write=value=>{$('himeTranslationText').value=value;$('himeTranslationText').oninput()};
  return {tr,$,api,calls,change,write,pick,downloads,saves:()=>saves,run:()=>$('trStart').onclick()}
}

test('Détection, choix de deux langues et sauvegarde des traductions sans toucher aux repères du chant',async()=>{
  const {tr,$,api,calls,change,run,saves}=panel(),before=structuredClone(tr);
  assert.equal($('trTo').options.length,26);
  assert.equal($('trTo').value,'en');
  assert.match($('trFrom').options[0].textContent,/Français/);
  change('trExtra','es');await run();
  assert.equal(saves(),1);assert.deepEqual(calls.map(c=>[c.source,c.target,c.engine]),[['fr','en','local'],['fr','es','local']]);
  assert.deepEqual(tr.cues,before.cues);assert.deepEqual(tr.wordCues,before.wordCues);
  const loaded=JSON.parse(JSON.stringify(tr));
  assert.deepEqual(api.get(loaded,0),['en Aube','es Aube']);assert.deepEqual(api.get(loaded,1),[]);
  assert.deepEqual(api.get(loaded,2),['en Lumière','es Lumière']);assert.equal($('trBadge').textContent,'EN + ES');
  $('trUndo').onclick();assert.deepEqual(tr,before)
});
test('Sous l’original · deux ou trois langues sans relancer la traduction, SRT indépendant',async()=>{
  const {tr,$,api,calls,change,run,pick}=panel();
  await run();assert.equal($('trViewRow').hidden,true);
  change('trExtra','es');await run();
  const first=tr.translation,second=tr.translation2;
  assert.equal($('trViewRow').hidden,false);
  assert.equal($('trViewBoth').textContent,'Anglais + Espagnol');
  assert.equal($('trView1').textContent,'Anglais');assert.equal($('trView2').textContent,'Espagnol');
  change('trView','translation');assert.deepEqual(api.get(tr,0),['en Aube']);
  change('trView','translation2');assert.deepEqual(api.get(tr,0),['es Aube']);
  assert.equal($('trBadge').textContent,'ES');
  assert.equal(tr.translation,first);assert.equal(tr.translation2,second);
  const loaded=JSON.parse(JSON.stringify(tr));pick(loaded);
  assert.equal($('trView').value,'translation2');assert.deepEqual(api.get(loaded,2),['es Lumière']);
  const seq={parts:[{start:0,end:10,track:loaded}],duration:10};
  assert.ok(api.srt(seq,'all').includes('Aube\r\nen Aube\r\nes Aube'));
  assert.ok(api.srt(seq,'translation').includes('en Aube'));
  $('trShow').checked=false;$('trShow').onchange();
  assert.deepEqual(api.get(loaded,0),[]);assert.equal($('trViewRow').hidden,true);
  $('trShow').checked=true;$('trShow').onchange();
  assert.deepEqual(api.get(loaded,0),['es Aube']);
  change('trView','both');assert.deepEqual(api.get(loaded,0),['en Aube','es Aube']);
  $('trUndo').onclick();assert.deepEqual(api.get(loaded,0),['es Aube']);
  change('trSlot','translation2');$('himeTranslationRemove').onclick();
  assert.deepEqual(api.get(loaded,0),['en Aube']);assert.equal($('trViewRow').hidden,true);
  $('trUndo').onclick();assert.deepEqual(api.get(loaded,0),['es Aube']);
  assert.equal(calls.length,2)
});
test('Langue choisie · respecter les blancs, masquer les doublons et ignorer une piste périmée',async()=>{
  const {tr,api,$,change,run}=panel();change('trExtra','es');await run();
  change('trView','translation2');
  tr.translation2.lines=['en Aube','','Aube'];
  assert.deepEqual(api.get(tr,0),['en Aube']);
  assert.deepEqual(api.get(tr,2),[]);assert.deepEqual(api.get(tr,3),[]);
  tr.translation2.source=['Périmé','Lumière','Aube'];api.refresh(tr);
  assert.deepEqual(api.get(tr,2),['en Lumière']);assert.equal($('trViewRow').hidden,true)
});
test('Une retouche manuelle est conservée en ajoutant puis en permutant les traductions',async()=>{
  const {tr,$,api,calls,change,write,run}=panel();await run();
  write('Morning\nLight\nDawn');$('himeTranslationApply').onclick();
  change('trExtra','ja');await run();
  assert.deepEqual(calls.map(c=>c.target),['en','ja']);
  assert.deepEqual(api.get(tr,0),['Morning','ja Aube']);
  change('trTo','ja');assert.ok($('trStart').disabled);
  change('trExtra','en');await run();
  assert.deepEqual(api.get(tr,0),['ja Aube','Morning']);assert.equal(calls.length,2);
  change('trSlot','translation2');assert.equal($('himeTranslationText').value,'Morning\nLight\nDawn');
  $('himeTranslationRemove').onclick();assert.deepEqual(api.get(tr,0),['ja Aube']);
  $('trUndo').onclick();assert.deepEqual(api.get(tr,0),['ja Aube','Morning']);
  change('trSlot','translation');$('himeTranslationRemove').onclick();assert.deepEqual(api.get(tr,0),['Morning'])
});
test('SRT de la chanson ou de la playlist, langues isolées et multilingues, vitesse et silences',async()=>{
  const {tr,$,api,change,run,downloads}=panel();change('trExtra','de');await run();
  const seq={parts:[{start:0,end:10,track:tr}],duration:10,speed:2};
  $('trShow').checked=false;$('trShow').onchange();
  assert.deepEqual(api.get(tr,0),[]);
  assert.equal(api.srt(seq).includes('en Aube'),false);
  assert.ok(api.srt(seq,'all').includes('00:00:00,500 --> 00:00:01,000\r\nAube\r\nen Aube\r\nde Aube'));
  assert.equal(api.srt(seq,'translation2').split(' --> ').length,4);
  $('trExport').value='translation';$('trSave').onclick();
  assert.equal(downloads[0].name,'Matin-en.srt');
  const text=await downloads[0].file.text();assert.ok(text.includes('00:00:01,000 --> 00:00:02,000\r\nen Aube'));
  assert.equal(text.includes('de Aube'),false);
  $('trShow').checked=true;$('trShow').onchange();assert.equal(api.get(tr,0).length,2)
});
test('Pas d’envoi implicite, choix du service réinitialisé au changement de chanson ou de texte',async()=>{
  const {tr,$,api,change,calls,run,pick}=panel({local:()=>false});
  assert.equal($('trStart').disabled,true);
  change('trEngine','mymemory');assert.match($('trNotice').textContent,/conserver/);
  assert.equal(calls.length,0);await run();
  assert.equal(calls[0].engine,'mymemory');
  assert.equal(JSON.stringify(tr).includes('mymemory'),false);
  pick(song());pick(tr);assert.equal($('trEngine').value,'local');
  change('trEngine','mymemory');
  tr.cues[0].text='Nuit';api.refresh(tr);
  assert.equal($('trEngine').value,'local');assert.deepEqual(api.get(tr,3),[]);
  assert.equal($('trBadge').textContent,'À vérifier')
});
test('Échec de la seconde langue, aucun remplacement de la première piste',async()=>{
  const {tr,$,change,run,write,saves}=panel({translate:async(rows,{target})=>{
    if(target==='ja')throw Error('Modèle absent');return rows
  }});
  write('A\nB\nC');$('himeTranslationApply').onclick();
  const saved=structuredClone(tr);
  change('trExtra','ja');await run();
  assert.equal(saves(),1);assert.deepEqual(tr,saved);
  assert.match($('trFeedback').textContent,/Modèle absent/);
  assert.equal($('trProgress').hidden,true)
});
for(const cause of ['stop','changement de morceau','édition du chant']){
  test('Une réponse tardive est ignorée après '+cause,async()=>{
    let finish,signal;
    const {tr,$,pick,api,run,saves}=panel({translate:(rows,o)=>{
      signal=o.signal;return new Promise(resolve=>finish=()=>resolve(rows))
    }});
    const pending=run();
    assert.equal($('trStop').hidden,false);
    if(cause==='stop')$('trStop').onclick();
    else if(cause==='changement de morceau')pick(song());
    else {tr.cues[0].text='Soir';api.refresh(tr)}
    assert.ok(signal.aborted);finish();await pending;
    assert.equal(saves(),0);assert.equal(tr.translation,undefined);
    assert.equal($('trStop').hidden,true)
  })
}
test('Un brouillon non appliqué ne disparaît pas quand on lance la traduction',async()=>{
  const {tr,$,run,write,calls}=panel();
  write('Texte en cours');await run();
  assert.equal(calls.length,0);assert.equal(tr.translation,undefined);
  assert.equal($('himeTranslationText').value,'Texte en cours');
  assert.equal($('trManual').open,true)
});
test('Services désactivés dans le studio hors ligne, même un clic déjà lancé ne transmet rien',async()=>{
  let online=false;
  const {change,$,run,calls,api,tr}=panel({},()=>online);
  change('trEngine','mymemory');assert.equal($('trStart').disabled,true);
  await run();assert.equal(calls.length,0);
  online=true;api.refresh(tr);assert.equal($('trStart').disabled,false);
  online=false;await run();assert.equal(calls.length,0);
  change('trEngine','local');await run();assert.equal(calls[0].engine,'local')
});
