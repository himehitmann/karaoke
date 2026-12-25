'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require('@napi-rs/canvas');
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=source.indexOf(first),b=source.indexOf(last,a+first.length);
  assert(a>=0&&b>a,first);return source.slice(a,b)
}
const context=vm.createContext({
  crypto:require('node:crypto').webcrypto, URL,URLSearchParams,Blob,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement:()=>createCanvas(300,150)},
  location:{search:''},navigator:{},window:{},defaultArt:createCanvas(8,8)
});
const api=vm.runInContext([
  part('const $ =','const paths ='),
  part('const themes =','const artURL'),
  part('function getImage(id)','function makeWavDemo('),
  part('function normalize(p)','const magic ='),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  part('const himeFiller =','function himeMoveWords('),
  part('// EXPRESS-BEGIN','// EXPRESS-END').replace(/^himeBindDetection\(\);?$/gm,''),
  part('const motionNames=','function updateSettings()'),
  '({motionSample,ownMotionSample,drawMotionSample,motionNames,bindMotionPicker,lyricFxModes,normalize})'
].join('\n;\n'),context);
const example={
  title:'Étoiles',
  duration:77,cues:[{text:'Avant',t:0},{text:'Ces étoiles brillent',t:12,e:21}],
  wordCues:[null,[{text:'Ces',t:13,e:13.6},{text:'étoiles',t:14,e:17.2},{text:'brillent',t:17.4,e:18}]],
  lyricKeys:[null,{text:'Ces étoiles brillent',index:1}]
};
const modes=Object.keys(api.motionNames);
test('La liste HTML, les noms de la galerie et les effets plein écran correspondent',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const select=html.match(/<select id="lyricMotion"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select,'Sélecteur des animations');
  const options=Array.from(select[1].matchAll(/<option value="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(options,modes);
  assert.deepEqual(options,['scroll','fade','still',...api.lyricFxModes]);
  assert.equal(new Set(Object.values(api.motionNames)).size,modes.length);
  const reopen=lyricMotion=>api.normalize({settings:{lyricMotion},tracks:[]}).settings.lyricMotion;
  for(const mode of modes)assert.equal(reopen(mode),mode,'Réouverture de '+mode);
  assert.equal(reopen('inconnu'),'scroll')
});
test('Mon texte · la phrase retenue conserve ses proportions, ses pauses et son mot accentué',()=>{
  const before=JSON.stringify(example);
  const own=api.ownMotionSample(example,1);
  assert.equal(own.cues[0].text,example.cues[1].text);
  assert.equal(own.lyricKeys[0].index,1);
  assert.equal(own.cues[0].t,0);
  assert.equal(own.cues[0].e,own.duration);
  const times=own.wordCues[0];
  assert.equal(times[0].t,0);assert.equal(times.at(-1).e,own.duration);
  assert.ok(Math.abs(times[1].t/own.duration-.20)<1e-6);
  assert.ok(Math.abs(times[0].e/own.duration-.12)<1e-6);
  assert.ok(Math.abs(times[1].e/own.duration-.84)<1e-6);
  times[1].t=11;own.lyricKeys[0].index=2;
  assert.equal(JSON.stringify(example),before);
  for(const tr of [null,{}, {cues:[{t:0,text:'  '}]}, {cues:[{t:1,text:'...'}]}])assert.equal(api.ownMotionSample(tr,0),null);
  assert.equal(api.ownMotionSample(example,-1),null)
});
test('Mon texte · les '+modes.length+' vignettes bouclent sans recadrage forcé ni substitution du témoin Lyrics',()=>{
  const tile=createCanvas(288,144),c=tile.getContext('2d');
  const sheet=createCanvas(864,144*Math.ceil(modes.length/3)),out=sheet.getContext('2d');
  const draw=c.drawImage;
  let crops=0;
  c.drawImage=function(src,...args){
    if(src===tile)crops++;
    return draw.call(this,src,...args)
  };
  const make=(mode,t,s)=>{
    api.drawMotionSample(tile,mode,t,s);
    return tile.toBuffer('image/png')
  };
  const tr={cues:[{text:'Toutes les étoiles illuminent le vent, la lune et le ciel demain',t:10,e:15}]};
  const sampled=api.ownMotionSample(tr,0),snapshot=JSON.stringify(tr);
  for(const [i,mode] of modes.entries()){
    const demo=make(mode,.68);
    crops=0;
    const one=make(mode,.68,sampled);
    out.drawImage(tile,(i%3)*288,Math.floor(i/3)*144);
    assert.ok(!demo.equals(one),mode+' diffère de la démo');
    const loop=make(mode,.68+sampled.duration,sampled);
    assert.ok(one.equals(loop),mode+' boucle sans dérive');
    assert.equal(crops,0,mode);
    assert.ok(make(mode,.68).equals(demo),mode+' retour à la démo')
  }
  assert.equal(JSON.stringify(tr),snapshot);
  if(process.env.HIME_OUTPUT){
    fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
    fs.writeFileSync(path.join(process.env.HIME_OUTPUT,'galerie25.png'),sheet.toBuffer('image/png'))
  }
});
test('Mon texte · pause, bascule, fermeture, changement de titre et retour à Lyrics',()=>{
  const els={},canvases=[];
  const element=tag=>{
    const e=tag==='canvas'?createCanvas(288,144):{};
    if(tag==='canvas')canvases.push(e);
    const attrs={},listeners={};
    return Object.assign(e,{dataset:{},children:[],
      append(...args){this.children.push(...args);this.firstChild=this.children[0]},
      setAttribute(k,v){attrs[k]=v},getAttribute(k){return attrs[k]},
      addEventListener(k,f){listeners[k]=f},
      showModal(){this.open=true},close(){this.open=false;listeners.close()},
      focus(){},scrollIntoView(){},getBoundingClientRect(){return {top:this.top||0,bottom:this.bottom||0}}
    })
  };
  const get=id=>els[id]??=element('div');
  Object.assign(get('inspectorScroll'),{top:124,clientHeight:765,scrollTop:703});
  get('lyricNav').offsetHeight=44;
  get('lyricsLookPanel').top=367;
  Object.assign(get('motionPicker'),{top:518,bottom:889});
  get('lyricMotion').options=modes.map(value=>({value,textContent:value}));
  let tr=example,count=0,frame;
  Object.assign(context,{
    Event,document:{getElementById:get,createElement:element},
    window:{matchMedia:()=>({matches:true})},
    selected:()=>tr,wordPreviewRow:s=>{count++;assert.equal(s,tr);return 1},
    cancelAnimationFrame:()=>{frame=null},requestAnimationFrame:f=>{frame=f;return 6}
  });
  const image=()=>canvases.filter(c=>c.dataset.mode).map(c=>c.toBuffer('image/png'));
  api.bindMotionPicker();
  get('openMotions').onclick();
  assert.equal(get('inspectorScroll').scrollTop,894,'Le titre Animation reste au-dessus de la galerie');
  const own=get('motionOwn'),pause=get('motionPause'),close=get('motionClose');
  const demo=image();
  assert.equal(demo.length,modes.length);assert.equal(count,1);
  assert.equal(own.hidden,false);assert.equal(own.getAttribute('aria-pressed'),'false');
  assert.equal(pause.getAttribute('aria-pressed'),'true');
  own.onclick();
  assert.equal(own.getAttribute('aria-pressed'),'true');assert.equal(frame,null);
  assert.ok(image().every((b,i)=>!demo[i].equals(b)));
  pause.onclick();frame(performance.now()+600);
  pause.onclick();assert.equal(frame,null);
  own.onclick();assert.equal(own.getAttribute('aria-pressed'),'false');
  assert.ok(image().every((b,i)=>demo[i].equals(b)));
  own.onclick();close.onclick();tr=null;
  get('openMotions').onclick();
  assert.equal(own.hidden,true);
  assert.ok(image().every((b,i)=>demo[i].equals(b)));
  assert.equal(image().length,modes.length);
  const filters=get('motionFilters'),tiles=get('motionList').children;
  for(const family of ['all','clean','beat','light']){
    const b=element('button');b.dataset.family=family;filters.append(b)
  }
  const sets=[];
  const expected={clean:['whisper','duet','quill'],beat:['match','stack','halftone','medallion','salvo'],light:['poster','caustic']};
  for(const filter of filters.children.slice(1)){
    filters.onclick({target:{closest:()=>filter}});
    assert.equal(filter.getAttribute('aria-pressed'),'true');
    const chosen=tiles.filter(b=>!b.hidden);
    for(const mode of expected[filter.dataset.family])assert.ok(chosen.some(b=>b.dataset.motion===mode),mode);
    assert.ok(chosen.length>=5);sets.push(...chosen)
  }
  assert.equal(new Set(sets).size,modes.length);assert.equal(sets.length,modes.length);
  const changes=[];
  get('lyricsOn').dispatchEvent=()=>changes.push('visible');
  get('lyricMotion').dispatchEvent=()=>changes.push(get('lyricMotion').value);
  for(const mode of ['prism','echo']){
    const b=tiles.find(b=>b.dataset.motion===mode);
    b.onclick();
    assert.equal(b.getAttribute('aria-pressed'),'true');
    assert.equal(get('motionPicker').hidden,false);
    assert.equal(get('openMotions').getAttribute('aria-expanded'),'true');
    assert.equal(tiles.filter(b=>b.getAttribute('aria-pressed')==='true').length,1)
  }
  assert.deepEqual(changes,['visible','prism','echo']);
  close.onclick();
  assert.equal(get('motionPicker').hidden,true);
  assert.equal(get('openMotions').getAttribute('aria-expanded'),'false')
});
test('Mon texte · Rebond attend le troisième mot jusqu’à 88 % du vers et les longues lignes restent lisibles',()=>{
  const tile=createCanvas(288,144),c=tile.getContext('2d'),fill=c.fillText;
  const painted=[];
  c.fillText=function(text,x,y,...args){painted.push({text,x,y});return fill.call(this,text,x,y,...args)};
  const own=api.ownMotionSample(example,1);
  function frame(mode,t,sample){
    painted.length=0;api.drawMotionSample(tile,mode,t*sample.duration,sample);
    return painted.map(item=>item.text)
  }
  assert.ok(!frame('pop',.87,own).includes('BRILLENT'));
  assert.ok(frame('pop',.89,own).includes('BRILLENT'));
  const long=api.ownMotionSample({cues:[{t:0,text:'Départ '+('世界のきらきら星 horizon et montagne ').repeat(8)+'arrivée'}]},0);
  for(const mode of ['scroll','fade','still']){
    assert.match(frame(mode,.02,long).join(' '),/Départ/);
    assert.match(frame(mode,.99,long).join(' '),/arrivée/);
    for(const {x,y} of painted)assert.ok(x===144&&y>=10&&y<=134,mode+' '+y)
  }
});
