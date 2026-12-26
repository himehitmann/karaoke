'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const start=src.indexOf('function compareSungLyrics('),end=src.indexOf('function himeLoudPart(',start);
assert.ok(start>=0&&end>start,'La comparaison locale doit être disponible.');
const compare=Function(src.slice(start,end)+'\nreturn compareSungLyrics')();
const words=(s,offset=1)=>s.split(' ').map((word,i)=>[word,offset+i/2,offset+i/2+.4]);
const exact={lines:['La marée se reflète','Des étoiles dorées sur le fleuve','J’écoute l’écho des vagues']};
const wrong={lines:['Une autre lumière','Je vois des reflets','La marée reviendra']};
test('Reconnaissance locale · accents, apostrophes, ponctuation, extrait et temps du premier mot reconnu',()=>{
  const text=words("Des etoiles, dorées sur le fleuve. J'ECOUTE l’echo des vagues",4.1);
  assert.deepEqual(compare(text,[wrong,exact]),{index:1,count:10,line:1,time:4.1});
  assert.equal(text[6][0],"J'ECOUTE")
});
test('Les ajouts, omissions et erreurs de transcription laissent une ancre au début de la ligne suivante',()=>{
  const choices=[{lines:['Moonlight follows silver clouds across the valley','Amber birds return to broken windows']}];
  const heard=words('silver clouds over the valley amber birds always return broken windows',2);
  assert.deepEqual(compare(heard,choices),{index:0,count:9,line:1,time:4.5})
});
test('Un refrain répété sans couplet identifiable ou commun à deux titres reste ambigu',()=>{
  const chorus='Under silver raindrops we dance by the window';
  const a={lines:['Winter sparkles across frozen hills',chorus]};
  const b={lines:['Spring blossoms beside the waterfall',chorus]};
  assert.equal(compare(words(chorus),[a,b]),null);
  assert.equal(compare(words(chorus),[{lines:[chorus,...a.lines]}]),null);
  assert.equal(compare(words(chorus+' '+chorus),[{lines:[chorus,chorus]}]),null);
  assert.equal(compare(words(a.lines.join(' ')),[a,b]).index,0);
  assert.equal(compare(words(chorus),[a,{lines:[chorus.replace('raindrops','sunbeams')]}]),null)
});
test('Quelques mots, amorces passe-partout, répétitions ou rapprochements très lointains ne suffisent pas',()=>{
  for(const s of ['silver fields under stars','oh na na na la la la hey hey','i love you baby i want you back tonight',
    'thank you for watching please subscribe to my channel']){
    assert.equal(compare(words(s),[{lines:[s]}]),null,s)
  }
  const sparse=words('purple train river mountain rainbow flowers');
  assert.equal(compare(sparse,[{lines:['purple beneath a bridge train near the dusk river then a bright mountain rainbow flowers']}]),null);
  sparse.slice(3).forEach(w=>{w[1]+=12;w[2]+=12});
  assert.equal(compare(sparse,[{lines:['purple train river mountain rainbow flowers']}]),null)
});
test('Écriture sans espaces, entrée incomplète et limites explicites du travail local',()=>{
  assert.equal(compare([['明るい',.5,1],['星空の',1,2],['彼方へ',2,3],['飛び立つ',3,4]],
    [{lines:['明るい星空の彼方へ飛び立つ']}]).index,0);
  const clip=words(exact.lines.join(' '));
  assert.equal(compare([],[]),null);
  assert.equal(compare([null,['hey',NaN],['ah',-1]], [exact]),null);
  assert.equal(compare(clip.reverse(),[exact]),null);
  assert.equal(compare(Array(513).fill(['hey',0,.1]),[exact]),null);
  assert.equal(compare(clip.reverse(),[exact,{lines:['planet '.repeat(19000)]}]),null)
});
test('Les mêmes paroles peuvent être accélérées ou coupées, les départs entendus les distinguent',()=>{
  const measured=Function(src.slice(start,end)+'\nreturn measuredLyrics')();
  const base={duration:195,canScale:true,retime:offset=>offset===null?'speed':offset,
    lines:['Eau','Nuages','Soleil'],original:()=>({cues:[{text:'Eau',t:55},{text:'Nuages',t:60},{text:'Soleil',t:70}]})};
  const at=(...times)=>times.map((time,line)=>({time,line}));
  assert.equal(measured(base,156,at(44,48,56)),'speed');
  assert.equal(measured(base,68,at(5,10,20)),50);
  assert.equal(measured(base,68,at(5,19,21)),null);
  assert.equal(measured(base,68,at(5)),null);
  const hits=[];
  compare(words('Des étoiles dorées sur le fleuve J’écoute l’écho des vagues'),[exact],hits);
  assert.deepEqual(hits,[{line:1,time:1},{line:2,time:4}])
});
