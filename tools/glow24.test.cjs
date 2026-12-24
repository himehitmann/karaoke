// Run node --test tools/glow24.test.cjs with @napi-rs/canvas installed.
// HIME_OUTPUT=./renders adds an optional visual contact sheet.
'use strict';
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const test=require("node:test"),assert=require("node:assert/strict");
const {createCanvas,CanvasElement,Path2D,ImageData,DOMMatrix}=require("@napi-rs/canvas");
const file=process.env.HIME_STUDIO||path.join(__dirname,"..","studio.js");
const source=fs.readFileSync(file,"utf8");
function part(start,end) {
  const pos=source.indexOf(start),stop=source.indexOf(end,pos+1);
  assert.ok(pos>=0&&stop>pos,start);
  return source.slice(pos,stop)
}
const art=createCanvas(400,400),a=art.getContext("2d");
const shade=a.createLinearGradient(0,0,350,400);
shade.addColorStop(0,"#c77d71");shade.addColorStop(.4,"#553979");shade.addColorStop(1,"#112343");
a.fillStyle=shade;a.fillRect(0,0,400,400);
const ctx=vm.createContext({
  crypto:require("node:crypto").webcrypto, URL, URLSearchParams, Blob, performance,
  Path2D, ImageData, DOMMatrix, HTMLCanvasElement:CanvasElement, OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement(){return createCanvas(300,150)}},
  location:{search:""},navigator:{},console,defaultArt:art,window:{}
});
const express=part('// EXPRESS-BEGIN','// EXPRESS-END');
const code=[
  part('const $ =','function el('),
  part('const themes =','const artURL'),
  part('function getImage(id)','function makeWavDemo('),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  !express.includes('const himeFiller =') ? part('const himeFiller =','function himeMoveWords(') : '',
  express.replace(/^himeBindDetection\(\);?$/gm,''),
  '({defaults,project,files,imageCache,trackRecord,drawScene,drawLyricFx,studioLayouts,lyricFxModes,lyricWindow,karaokeReach,karaokePaint,fxBlurWord,fxNeonLine,himeCaptionPage})'
];
const api=vm.runInContext(code.join('\n;\n'),ctx);
const tr=Object.assign(api.trackRecord({name:'Test.wav'},4),{
  id:'t',artist:'Hime',title:'Halo',coverId:'cover',backId:'cover',
  cues:[{text:'Éclat de lumière',t:0,e:2},{t:2,text:'',e:3},{t:3,text:'Suite',e:4}],
  wordCues:[[{text:'Éclat',t:0,e:.6},{text:'de',t:.6,e:.96},{text:'lumière',t:1,e:2}],[],[{text:'Suite',t:3,e:4}]]
});
api.imageCache.set('cover',art);api.files.set('cover',{});api.project.tracks=[tr];
const measure={measureText:s=>({width:[...s].length*10})};
test("La couleur avance sans saut ni recul, même sur 30 ms et les accents combinés",()=>{
  const text="E\u0301lan, liberté !";
  const words=[{text:"élan",t:0,e:.25},{text:"liberté",t:.5,e:.53}];
  const edge=t=>api.karaokeReach(measure,text,words,{n:0},t);
  let prev=0;
  for(let i=0;i<4096;i++){
    const x=edge(i/4096);
    assert.ok(x>=prev&&x-prev<1,"saut à "+i/4096+" s, de "+prev+" à "+x);
    prev=x
  }
  assert.equal(edge(0),0);
  assert.equal(edge(.25),70);assert.equal(edge(.5),70);
  assert.equal(edge(.53),measure.measureText(text).width);
});
test("Un mot coupé entre deux lignes garde sa durée et ne vole pas le mot suivant",()=>{
  const words=[{text:"extraordinaire",t:0,e:1.4},{text:"jour",t:1.5,e:2}];
  for(const [t,a,b] of [[.25,25,0],[.5,50,0],[.95,50,50],[1.4,50,100],[2,50,140]]){
    const cursor={n:0};
    const x=api.karaokeReach(measure,"extra",words,cursor,t);
    const y=api.karaokeReach(measure,"ordinaire jour",words,cursor,t);
    assert.ok(Math.abs(x-a)<1e-6&&Math.abs(y-b)<1e-6,t+" s, "+x+" / "+y);
    assert.equal(cursor.n,2)
  }
});
test("Les mots chantés et les silences explicites sont conservés à la milliseconde",()=>{
  for(const [t,n] of [[1.999,0],[2,1],[2.999,1],[3,2]])assert.equal(api.lyricWindow(tr,t).i,n);
  const fast={duration:.4,cues:[{t:0,text:"a"},{t:.13,text:"b"},{t:.22,text:"c"}],
    wordCues:[[{t:0,e:.13,text:"a"}],[{t:.13,e:.22,text:"b"}],[{t:.22,e:.4,text:"c"}]]};
  assert.equal(api.lyricWindow(fast,.128).i,0);
  assert.equal(api.lyricWindow(fast,.219).i,1)
});
function countAlpha(cv,x=0,w=cv.width){
  const data=cv.getContext('2d').getImageData(x,0,w,cv.height).data;
  let n=0;
  for(let i=3;i<data.length;i+=4)n+=data[i]>1;
  return n
}
test("L’éclat dépasse le front coloré sans teinter les mots éloignés",()=>{
  for(const scale of [.5,1,2]){
    const cv=createCanvas(640*scale,180*scale),g=cv.getContext('2d');
    g.scale(scale,scale);g.font='italic 64px serif';g.textAlign='left';g.textBaseline='middle';
    g.clip=()=>assert.fail("Le halo est rogné par un masque rectangulaire");
    api.karaokePaint(g,'MMMMMM',60,90,64,126,"#ff8650");
    assert.ok(countAlpha(cv,194*scale,22*scale)>20*scale*scale,'halo coupé, échelle '+scale);
    assert.equal(countAlpha(cv,250*scale,340*scale),0);
    assert.equal(g.shadowBlur,0)
  }
});
test("Tous les modèles et animations réagissent au chant, en portrait et paysage",()=>{
  const sheet=createCanvas(4*360,Math.ceil((api.studioLayouts.length+api.lyricFxModes.length)/4)*320),sctx=sheet.getContext('2d');
  sctx.fillStyle="#171624";sctx.fillRect(0,0,sheet.width,sheet.height);
  const layouts=api.studioLayouts.map(([id])=>id);
  const modes=[...layouts,...api.lyricFxModes];
  for(const [n,id] of modes.entries()){
    const fx=n>=layouts.length,x=n%4*360,y=Math.floor(n/4)*320;
    sctx.font="bold 14px sans-serif";sctx.fillStyle="#fff";sctx.fillText((fx?"Animation · ":"Modèle · ")+id,x+10,y+20);
    for(const wide of [true,false]){
      const cv=createCanvas(wide?640:360,wide?360:640),g=cv.getContext('2d');
      const s={...api.defaults,format:wide?"wide":"tall",layout:fx?"caption-film":id,
        lyricMotion:fx?id:"fade",lyricsOn:true,karaokeOn:true,templateAccent:"#ffab37",filmTitles:false};
      api.project.settings=s;
      const draw=(t,karaokeOn=true)=>{
        g.clearRect(0,0,cv.width,cv.height);
        if(fx)api.drawLyricFx(g,cv,tr,t,s,0);
        else api.drawScene(g,cv,tr,t,{...s,karaokeOn},false,1);
        assert.equal(g.globalAlpha,1);
        return Buffer.from(cv.data())
      };
      const on=draw(1.41);
      if(fx)assert.ok(countAlpha(cv)>30,id+" invisible");
      if(wide)sctx.drawImage(cv,x+9,y+77,195,110);
      else sctx.drawImage(cv,x+210,y+30,144,256);
      if(fx){
        draw(2.93);
        assert.equal(countAlpha(cv),0,id+" déborde sur le silence")
      }else{
        const off=draw(1.41,false);
        let changed=0;
        for(let i=0;i<on.length;i+=4)changed+=Math.abs(on[i]-off[i])+Math.abs(on[i+1]-off[i+1])+Math.abs(on[i+2]-off[i+2])>14;
        assert.ok(changed>12,id+' surlignage absent, '+changed+' pixels modifiés');
      }
    }
  }
  if(process.env.HIME_OUTPUT){
    fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
    fs.writeFileSync(path.join(process.env.HIME_OUTPUT,"karaoke-glow.png"),sheet.toBuffer("image/png"))
  }
});
test("Film · deux lignes équilibrées sans mot isolé ni décalage après un saut",()=>{
  const text="a b c de f", tr={duration:5,cues:[{text,t:0,e:5}],
    wordCues:[text.split(" ").map((text,t)=>({text,t,e:t+1}))]};
  for(const t of [4.1,.4,2.1]){
    const p=api.himeCaptionPage(measure,tr,api.lyricWindow(tr,t),t,{capPlace:"high"},100,100,10);
    assert.deepEqual([...p.lines],["a b c","de f"]);
    assert.equal(p.skip,0);
    assert.ok(p.base>=29 && p.base+12<90)
  }
});
test("Film · un mot de 30 lettres traverse trois pages sans sauter le mot suivant",()=>{
  const text='a'.repeat(30);
  const tr={duration:4,cues:[{text:text+' jour',t:0,e:4}],wordCues:[[{text,t:0,e:3},{text:'jour',t:3,e:4}]]};
  const page=t=>api.himeCaptionPage(measure,tr,api.lyricWindow(tr,t),t,{subRight:6},65,100,10);
  // 55.25 px / 10 px par lettre, donc deux lignes de cinq lettres à la fois.
  for(const [t,n,part] of [[.999,0,0],[1.001,0,10],[2.001,0,20],[3.001,1,0]]){
    const p=page(t);
    assert.deepEqual([p.skip,p.part],[n,part]);
    assert.equal(p.lines[0],n?'jour':'aaaaa')
  }
});
test("Les marges des calques de flou et de néon restent transparentes",()=>{
  const tiles=[api.fxBlurWord("ÉCLAT","italic 90px serif",90,"#ffffff",5),
    api.fxNeonLine("Éclat",90,480,158,"#ffab37","glow")];
  for(const cv of tiles){
    const w=cv.width,h=cv.height,g=cv.getContext("2d");
    assert.ok(countAlpha(cv)>100);
    let border=0;
    for(const [x,y,a,b] of [[0,0,w,1],[0,0,1,h],[w-1,0,1,h],[0,h-1,w,1]]){
      const data=g.getImageData(x,y,a,b).data;
      for(let i=3;i<data.length;i+=4)border=Math.max(border,data[i]);
    }
    assert.ok(border<4,"Alpha maximum sur le bord du calque "+w+" × "+h+" = "+border)
  }
});
test("Encre · accent choisi, lecture répétable, arrêt du mouvement et formats personnalisés",()=>{
  const text="La musique éclaire la nuit";
  const line={...tr,cues:[{text,t:0,e:3}],lyricKeys:{0:{text,index:2}},
    wordCues:[text.split(" ").map((word,i)=>({text:word,t:i*.6,e:(i+1)*.6}))]};
  const sheet=createCanvas(1200,820),panel=sheet.getContext("2d");
  panel.fillStyle="#131322";panel.fillRect(0,0,1200,820);
  for(const [w,h,x,y] of [[450,800,8,10],[720,405,468,10],[390,390,468,423],[312,390,866,423]]){
    const cv=createCanvas(w,h),g=cv.getContext("2d");
    const draw=(t,beat=0,changes={})=>{
      const s={...api.defaults,lyricMotion:"ink",fxLineOn:true,fxInk:"#ffffff",fxAccent:"#ffab37",fxPlace:"center",fxSize:100,...changes};
      g.clearRect(0,0,w,h);
      api.drawLyricFx(g,cv,line,t,s,beat);
      return Buffer.from(cv.data())
    };
    const f=draw(1.47,.72);
    panel.drawImage(art,x,y,w,h);panel.drawImage(cv,x,y);
    let gold=0;
    for(let i=0;i<f.length;i+=4)if(f[i+3]>100 && f[i]>230 && f[i+2]<100)gold++;
    assert.ok(gold>20,"soulignement absent "+w+"×"+h);
    assert.ok(!f.equals(draw(1.26)));
    assert.ok(f.equals(draw(1.47,.72)),"retour au même instant");
    assert.ok(draw(1.42,0,{calmCuts:true}).equals(draw(1.42,1,{calmCuts:true})));
    for(const fxPlace of ["high","center","low"]){
      const p=draw(1.5,.9,{fxSize:170,fxPlace,subBottom:35,subRight:24});
      for(let i=3;i<p.length;i+=4)if(p[i]>20){
        const x=(i-3)/4%w,y=Math.floor(i/4/w);
        assert.ok(x>=w*.06-1 && x<w*.76+1 && y>=h*.1-1 && y<h*.65+1,fxPlace+" "+w+"×"+h+" "+x+","+y)
      }
    }
  }
  if(process.env.HIME_OUTPUT){
    fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
    fs.writeFileSync(path.join(process.env.HIME_OUTPUT,"encre.png"),sheet.toBuffer("image/png"))
  }
});
