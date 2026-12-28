'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const root=path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'));
const src=fs.readFileSync(path.join(root,'studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('const defaults =','const himeExample ='),
  part('function neededIds(','function releaseUnusedMedia('),
  part('function normalize(p)','function downloadBlob('),
  part('async function readProject(','// Positions use playlist time'),
  part('function signatureSettings(s)','async function signatureStore('),
  part('async function listSignaturePresets(','$("pickSignImage").onclick')
].join('\n');
function app(library=new Map()){
  return Function('library',`
    const noop=()=>{},cleanVisualSettings=noop,himeStyleDefaults=noop,particleKinds=[],particleColors={},themes={};
    const files=new Map(),dirtyBlobs=new Set(),project={tracks:[],images:[],settings:{}};
    const uid=()=>'logo-'+files.size,readMedia=noop,exporting=false;
    const dirty=noop,previewFrame=noop,updateSettings=noop,releaseUnusedMedia=noop;
    const elements={},$=id=>elements[id]??={value:'',replaceChildren(...args){this.options=args;this.value=args[0]?.value||''}};
    const Option=class {constructor(text,value){this.text=text;this.value=value}};
    let dialog,notice;
    const askDialog=(title,text,button,value,callback)=>{dialog={title,callback}},notify=s=>notice=s;
    const signatureStore=async (mode,action)=>action({
      add(record,name){if(library.has(name)) throw new DOMException('duplicate','ConstraintError');library.set(name,structuredClone(record))},
      getAllKeys:()=>[...library.keys()].sort(),get:name=>structuredClone(library.get(name)),
      put:(record,name)=>library.set(name,structuredClone(record)),delete:name=>library.delete(name)
    });
    ${core}
    Object.assign(project.settings,defaults);
    return {project,files,dirtyBlobs,normalize,readProject,projectBlob,signatureSettings,signaturePreset,loadSignaturePreset,
      listSignaturePresets,$,dialog:()=>dialog,notice:()=>notice}
  `)(library)
}
test('Anciens projets et valeurs invalides conservent le rendu initial',()=>{
  const a=app();
  for(const settings of [{},{signFont:'url(…)',signMotion:'unknown',signStyle:'?',signColor:'#fff'}]){
    const s=a.normalize({tracks:[],settings}).settings;
    assert.equal(s.signStyle,'plain');assert.equal(s.signFont,'italic');
    assert.equal(s.signMotion,'still');assert.equal(s.signColor,'#ffffff')
  }
  const clean=a.signatureSettings({signText:'x'.repeat(140),signX:-1,signY:110,signSize:500,signAlpha:0,layout:'full'});
  assert.equal(clean.signText.length,120);assert.equal(clean.signX,0);assert.equal(clean.signY,100);
  assert.equal(clean.signSize,200);assert.equal(clean.signAlpha,10);assert.ok(!('layout' in clean))
});
test('Enregistrer, rappeler, confirmer le remplacement et supprimer dans un autre projet sans changer son montage',async()=>{
  const library=new Map(),a=app(library),name='Nuit <&>';
  Object.assign(a.project.settings,{signText:'@Hime',signFont:'mono',signColor:'#ac1100',signStyle:'glow',signMotion:'beat',signPos:'free',signX:12,layout:'full'});
  a.$('saveSignPreset').onclick();await a.dialog().callback(name);
  assert.equal(library.size,1);assert.equal(a.$('signModels').hidden,false);
  const b=app(library);
  await b.listSignaturePresets();assert.equal(b.$('signPreset').value,name);
  await b.$('applySignPreset').onclick();
  assert.equal(b.project.settings.signOn,true);assert.equal(b.project.settings.layout,'sleeve-player');
  assert.deepEqual(b.signatureSettings(b.project.settings),a.signatureSettings(a.project.settings));
  b.project.settings.signFont='bold';
  b.$('saveSignPreset').onclick();await b.dialog().callback(name);
  assert.match(b.dialog().title,/Remplacer/);assert.equal(library.get(name).style.signFont,'mono');
  await b.dialog().callback();assert.equal(library.get(name).style.signFont,'bold');
  b.$('deleteSignPreset').onclick();assert.equal(library.size,1);
  await b.dialog().callback();
  assert.equal(library.size,0);assert.equal(b.$('signModels').hidden,true);
  assert.equal(b.project.settings.signText,'@Hime');assert.equal(b.project.settings.signFont,'bold')
});
test('Un modèle mixte transporte les octets du logo et reste autonome après un aller-retour .hime',async()=>{
  const a=app(),b=app();
  const file=new File(['octets-logo'],'sceau.png',{type:'image/png'});
  a.files.set('source',file);
  Object.assign(a.project.settings,{signText:'Été',signKind:'both',signImageId:'source',signMotion:'float',signFont:'sans',signStyle:'glass'});
  const model=await a.signaturePreset(a.project.settings,a.files);
  assert.ok(!('signImageId' in model.style));a.files.clear();
  await b.loadSignaturePreset(model,b.project);
  const id=b.project.settings.signImageId;
  assert.notEqual(id,'source');assert.ok(b.dirtyBlobs.has(id));
  const {p,blobs}=await b.readProject(b.projectBlob());
  assert.equal(p.settings.signImageName,'sceau.png');assert.equal(blobs.get(id).type,'image/png');
  assert.equal(await blobs.get(id).text(),'octets-logo');assert.equal(p.settings.signMotion,'float');
  assert.equal(p.settings.signStyle,'glass');assert.equal(p.settings.signFont,'sans')
});
test('Une image manquante ou un changement de projet pendant la lecture ne remplace jamais la signature active',async()=>{
  const a=app();a.project.settings.signText='Projet actuel';
  await assert.rejects(a.signaturePreset({signKind:'text',signText:'  '},a.files),/texte/);
  await assert.rejects(a.signaturePreset({signKind:'image'},a.files),/image/);
  await assert.rejects(a.loadSignaturePreset({style:{signKind:'both'}},a.project),/image/);
  await a.loadSignaturePreset({style:{signText:'Autre'}},{settings:{}});
  assert.equal(a.project.settings.signText,'Projet actuel');assert.equal(a.files.size,0)
});
let canvas;
try{canvas=require('@napi-rs/canvas')}catch{}
test('Rendu hors connexion des cinq variantes, de la couleur, du verre, du halo et des mouvements',{skip:!canvas},()=>{
  const css=fs.readFileSync(path.join(root,'studio.css'),'utf8');
  for(const [,name,data] of css.matchAll(/@font-face\{font-family:"(.+?)";.*?base64,(.*?)\)/g)){
    canvas.GlobalFonts.register(Buffer.from(data,'base64'),name)
  }
  const paint=Function('document',`
    const beatEnvelope=(track,time)=>track.bass,canDraw=()=>false;
    ${part('function signatureFont(','// The preview is drawn')}
    return drawSignature
  `)({createElement:()=>canvas.createCanvas(1,1)});
  const s=app().project.settings;
  function pixels(settings,time=0,bass=0){
    const cv=canvas.createCanvas(640,360),c=cv.getContext('2d');
    c.fillStyle='#192644';c.fillRect(0,0,640,360);
    paint(c,cv,{...s,signText:'Été 25 · Hime',signSize:160,...settings},time,{bass});
    assert.equal(c.globalAlpha,1);
    return cv.toBuffer('image/png').toString('base64')
  }
  for(const signStyle of ['plain','glass','glow']){
    const frames=['italic','serif','sans','bold','mono'].map(signFont=>pixels({signStyle,signFont}));
    assert.equal(new Set(frames).size,5);
    assert.ok(frames[0]===pixels({signStyle},1));
    for(const signMotion of ['float','breathe','beat']){
      const settings={signStyle,signMotion};
      assert.ok(pixels(settings)!==pixels(settings,1,1));
      assert.ok(pixels(settings,1,1)===pixels(settings,1,1))
    }
  }
  assert.ok(pixels({signColor:'#ac1100'})!==pixels({}));
  assert.ok(pixels({signStyle:'glow'})!==pixels({}))
})
test('Les polices de signature ne modifient ni les paroles ni la restauration des images',async()=>{
  const a=app(),s=a.project.settings;
  Object.assign(s,{lyricFace:'bodoni',enhanceMode:'detail',enhanceAmount:35});
  for(const signFont of ['manrope','bebas','bodoni','caveat','barlow']){
    const model=await a.signaturePreset({signFont,signText:'mon studio'},a.files);
    assert.ok(!('lyricFace' in model.style || 'enhanceMode' in model.style || 'enhanceAmount' in model.style));
    await a.loadSignaturePreset(model,a.project);
    assert.equal(s.signFont,signFont);
    assert.equal(s.lyricFace,'bodoni');assert.equal(s.enhanceMode,'detail');assert.equal(s.enhanceAmount,35);
    const restored=a.normalize({tracks:[],settings:s}).settings;
    assert.equal(restored.signFont,signFont);assert.equal(restored.lyricFace,'bodoni');
    assert.equal(restored.enhanceMode,'detail');assert.equal(restored.enhanceAmount,35)
  }
  const old=a.normalize({tracks:[],settings:{}}).settings;
  assert.equal(old.lyricFace,'auto');assert.equal(old.enhanceMode,'off')
});
test('Signatures animées · cadence, maintien final et modèles texte ou logo, sans dérive au retour arrière',{skip:!canvas},async()=>{
  const a=app(),logo=canvas.createCanvas(190,72),g=logo.getContext("2d");
  g.fillStyle="#fe66b3";g.fillRect(20,15,150,44);
  const draw=Function("document","logo",`
    const files=new Map([["img",logo]]),getImage=()=>logo,canDraw=x=>!!x;
    ${part("function signatureFont(","// The preview is drawn")}
    return drawSignature
  `)({createElement:()=>canvas.createCanvas(2,2)},logo);
  for(const signMotion of ["gleam","trace","cascade","echo","orbit","prism","iris","silk","comet","wings","nova","sword","inkReveal","focusStar","rimlight","holo","hearts"]){
    const params={...a.project.settings,signMotion,signPeriod:4,signOnce:true,signText:"Hime",signPos:"center"};
    const style=a.signatureSettings(params);
    assert.equal(style.signMotion,signMotion);
    assert.equal(style.signPeriod,4);assert.equal(style.signOnce,true);
    for(const signStyle of ["plain","glow","glass","clear","negative"]){
      const cv=canvas.createCanvas(540,230),ctx=cv.getContext("2d");
      function snap(t){
        ctx.fillStyle="#17355b";ctx.fillRect(0,0,540,230);
        draw(ctx,cv,{...params,signKind:signStyle==="glow"?"both":"text",signImageId:"img",signStyle},t);
        assert.equal(ctx.globalAlpha,1);assert.equal(ctx.globalCompositeOperation,'source-over');
        return require("node:crypto").createHash("sha256").update(cv.data()).digest("hex")
      }
      const early=snap(.28);
      assert.notEqual(early,snap(.72),signMotion+" "+signStyle);
      assert.equal(snap(7),snap(10),signMotion);
      assert.equal(early,snap(.28),signMotion);
      if(signMotion==="inkReveal"){
        params.signOnce=false;assert.equal(snap(3.99999),snap(4),signStyle);params.signOnce=true
      }
    }
  }
});
test('Drapeau et négatif · inversion RVB, mouvement du lettrage et retour au même instant',{skip:!canvas},()=>{
  const draw=Function("document",`
    const files=new Map(),canDraw=()=>false;
    ${part("function signatureFont(","// The preview is drawn")}
    return drawSignature
  `)({createElement:()=>canvas.createCanvas(2,2)});
  const cv=canvas.createCanvas(640,360),g=cv.getContext("2d");
  const settings={...app().project.settings,signPos:"center",signText:"Hime",signAlpha:100,
    signStyle:"negative",signKind:"text",signMotion:"still",signDrift:"flag"};
  function at(t){
    g.fillStyle="#204060";g.fillRect(0,0,640,360);
    draw(g,cv,settings,t);
    return Buffer.from(g.getImageData(0,0,640,360).data)
  }
  const start=at(.2);
  assert.ok(start.includes(Buffer.from([223,191,159,255])));
  assert.ok(!start.equals(at(.95)));
  assert.ok(start.equals(at(.2)));
  assert.equal(g.globalCompositeOperation,"source-over")
});
