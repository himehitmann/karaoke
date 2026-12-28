// Cuts, open panels and previews never advance a private clock. The same
// frame can be reconstructed from any playhead position, including excerpts.
const HimePhotos=(()=>{
  "use strict";
  const styles={
    orbit:"Portraits en cercle, puis passage en plein écran sur le rythme.",
    pulse:"Coupes courtes, zoom à l’impact et volets obliques.",
    echo:"Le même enchaînement revient à chaque refrain repéré.",
    slow:"Plans longs, mouvement léger et fondus entre tes photos.",
    portrait:"Gros plans, ralentis et volets sur les temps forts. Clique sur une photo pour viser les yeux."
  };
  const cache=new WeakMap(),limit=32;
  const enabled=tr=>tr?.photoEdit?.enabled&&tr.photoEdit.slots.some(Boolean);
  const defaultAim=mode=>({x:.5,y:mode==="portrait" ? .38 : .5,zoom:1});
  // Look for a compact band of fine dark strokes in an upright picture.
  // This is a composition hint, not a face detector. Do not follow the
  // moving camera or an animated thumbnail. Manual anchors always win.
  const metered=new WeakMap();
  function salientPoint(img){
    const iw=img?.naturalWidth,ih=img?.naturalHeight;
    if(!(iw>=96&&ih>iw*1.12)||img.complete===false)return;
    const prev=metered.get(img);
    if(prev&&prev.src===img.src&&prev.w===iw&&prev.h===ih)return prev.point;
    let point;
    try{
      const w=104,h=Math.round(w*Math.min(2.1,ih/iw));
      const c=document.createElement("canvas");c.width=w;c.height=h;
      const g=c.getContext("2d",{willReadFrequently:true});
      g.imageSmoothingQuality="high";
      g.drawImage(img,0,0,w,h);
      const bytes=g.getImageData(0,0,w,h).data;
      const luma=new Float32Array(w*h),score=new Float32Array(w*h);
      for(let i=0;i<luma.length;i++){
        const k=i*4;
        luma[i]=(.21*bytes[k]+.72*bytes[k+1]+.07*bytes[k+2])*bytes[k+3]/255
      }
      for(let r=3;r<h-3;r++)for(let x=3;x<w-3;x++){
        const i=r*w+x;
        const dy=Math.min(luma[i-2*w],luma[i+2*w])-luma[i];
        const dx=Math.min(luma[i-2],luma[i+2])-luma[i];
        score[i]=clamp(dy/64,0,1)**1.4+.22*clamp(dx/64,0,1)**1.4
      }
      // A separable tent filter suppresses isolated lines and tiny logos.
      const band=new Float32Array(w*h);
      for(let r=4;r<h*.68+12;r++)for(let x=22;x<w-22;x+=2){
        let n=0;
        for(let j=-20;j<=20;j++)n+=score[r*w+x+j]*(1-Math.abs(j)/21);
        band[r*w+x]=n
      }
      let best=9;
      for(let r=16;r<h*.68;r+=2)for(let x=22;x<w-22;x+=2){
        let n=0;
        for(let i=-12;i<=12;i++)n+=band[(r+i)*w+x]*(1-Math.abs(i)/13);
        const weight=Math.exp(-.5*(((x/w-.5)/.18)**2+((r/h-.355)/.147)**2));
        if(n*weight>best){
          best=n*weight;point={x:x/w,y:r/h,zoom:1}
        }
      }
    }catch{/* An unreadable source keeps its standard framing. */}
    metered.set(img,{src:img.src,w:iw,h:ih,point});
    return point
  }
  function framing(edit,id,img){
    const manual=edit.focus?.[id];
    if(manual||!edit.autoFrame||files.get(id)?.type==="image/gif")return manual;
    return salientPoint(img||getImage(id))
  }
  function clean(raw,ids){
    if(!Array.isArray(raw?.slots)||!Object.hasOwn(styles,raw.mode))return;
    const slots=raw.slots.slice(0,limit).map(id=>ids.has(id)?id:null);
    const focus=Object.fromEntries(slots.filter(id=>id&&Object.hasOwn(raw.focus||{},id)&&raw.focus[id]&&typeof raw.focus[id]==="object").map(id=>{
      const f=raw.focus[id];
      const light=clamp(finite(f.light,0),-100,100),balance=clamp(finite(f.balance,0),-100,100);
      return [id,{x:clamp(finite(f.x,.5),0,1),y:clamp(finite(f.y,defaultAim(raw.mode).y),0,1),
        zoom:clamp(finite(f.zoom,1),1,2.5),...(light?{light}:{}),...(balance?{balance}:{})}]
    }));
    const cadence=[.67,1.5].includes(raw.cadence)?raw.cadence:1;
    const allowed=["dry","soft"].includes(raw.transition)||(raw.mode==="portrait"&&raw.transition==="noir");
    const transition=allowed?raw.transition:"auto";
    const cuts=HimePhotoPlan.referenceCuts(raw.cuts);
    const timing=cuts?{cuts,intro:clamp(finite(raw.intro),0,30),outro:clamp(finite(raw.outro),0,30)}:{};
    return {slots,mode:raw.mode,cadence,focus,transition,...timing,...(raw.autoFrame===true?{autoFrame:true}:{}),...(raw.waitForLight===true?{waitForLight:true}:{}),enabled:raw.enabled===true&&slots.some(Boolean),
      power:clamp(finite(raw.power,75),0,100)}
  }
  // Cue editors can change a time without replacing the array. Compare only
  // on a lyric edit, never while rendering or seeking through the project.
  const signature=tr=>JSON.stringify(tr.cues?.map(c=>[c.t,c.e,c.text,c.estimated]));
  function checkCues(tr){
    const old=cache.get(tr);
    if(!old||old.signature===signature(tr)&&old.kind===tr.cueKind)return;
    cache.delete(tr);
    if(selected()===tr)refresh()
  }
  function plan(tr,s){
    const edit=tr.photoEdit,entry=rhythmFor(tr),map=himeGrid(tr,entry?.map),curve=entry?.curve;
    const key=[edit.cadence,edit.mode,edit.slots,edit.cuts,edit.intro,edit.outro,tr.duration,tr.cues,tr.cueKind,map,curve,s.playbackSpeed];
    const current=cache.get(tr);
    if(current&&key.every((v,i)=>current.key[i]===v))return current;
    const positions=edit.slots.flatMap((id,i)=>id?[i]:[]);
    const ids=positions.map(i=>edit.slots[i]);
    for(const id of ids)getImage(id);
    const data=HimePhotoPlan.build({...tr,beatMap:map,curve,playbackSpeed:s.playbackSpeed},edit.mode,ids.length);
    data.cuts.forEach((cut,index)=>cut.index=index);
    if(data.source==="reference"){
      data.cuts[0].intro=Math.min(edit.intro||0,data.cuts[0].duration*.78);
      data.cuts.at(-1).outro=Math.min(edit.outro||0,data.cuts.at(-1).duration*.82)
    }
    const value={...data,ids,positions,key,map,signature:signature(tr),kind:tr.cueKind};
    cache.set(tr,value);
    return value
  }
  const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
  function paint(c,w,h,tr,t,s){
    const data=plan(tr,s),{mode,power}=tr.photoEdit, {cuts}=data;
    // Imported edit lists use microsecond precision, e.g. 95/60 rounds up.
    const cut=himeFindCut(cuts,t+(data.source==="reference"?5e-7:0));
    if(!cut)return;
    t=Math.max(t,cut.t);
    const accent=mode==="pulse"&&cut.index>0&&cut.index%2===0;
    const auto=accent?"raster":"none";
    const useModel=!tr.photoEdit.transition||tr.photoEdit.transition==="auto";
    const cutFx=!useModel?"none":s.cutFx==="none"||s.cutFx==="adaptive"?auto:s.cutFx;
    const cutPower=cutFx===auto?Math.min(power,s.cutPower):s.cutPower;
    himeCutDraw(c,w,h,tr,t,{...s,cutFx,cutPower,photoCut:cut},()=>picture(c,w,h,tr,t,s,cut,data))
  }
  // Coordinates follow the image in source space across formats and repeats.
  // Never pan past an edge, even during a bass hit or a circular reveal.
  function crop(iw,ih,w,h,f,zoom=1){
    const p=imagePlacement(iw,ih,w,h,defaultFrame,zoom*f.zoom);
    const anchor=(size,screen,point)=>size<=screen?.5:clamp((size*point-screen/2)/(size-screen),0,1);
    return {pan:anchor(p.width,w,f.x),tilt:anchor(p.height,h,f.y),width:w/p.width,height:h/p.height}
  }

  // Phase, magnification, screen travel (fractions of the frame), roll in
  // degrees. Velocity is continuous inside each shot. The leftward motion
  // at the end of 8 continues into 9 before the camera settles back.
  const paths=[
    [[0,1.48,-.04,-.092,-4],[.23,1.10,-.01,.024,-.7],[.55,1.14,0,.01,0],[1,1.26,.058,.025,1.2]],
    [[0,1.33,-.148,-.025,5],[.4,1.40,.018,.01,1.4],[1,1.53,.1,.036,-1.7]],
    [[0,1.43,-.124,.045,5.6],[.26,1.26,.014,0,-1.5],[1,1.13,.002,-.016,0]],
    [[0,1.085,-.023,-.01,2.7],[.24,1.19,-.005,0,.55],[.75,1.30,.007,.015,-.4],[1,1.46,.024,.027,-3.3]],
    [[0,1.40,.02,.043,0],[.24,1.26,0,.014,0],[.7,1.18,.002,-.005,0],[1,1.085,0,-.025,0]],
    [[0,1.45,-.166,.01,-3],[.29,1.35,.025,.005,.9],[1,1.31,0,0,-.4]],
    [[0,1.40,0,0,.5],[.72,1.19,.018,-.015,-1.3],[1,1.11,.03,-.02,-1]],
    [[0,1.20,.055,-.02,-2],[.33,1.28,.074,0,.55],[.6,1.35,.038,.012,1.1],[.84,1.44,-.06,.02,1.8],[1,1.54,-.22,.026,2.8]],
    [[0,1.54,.21,-.032,5],[.12,1.42,-.036,-.006,.6],[.23,1.37,-.087,.006,0],[.62,1.4,-.014,.016,-2],[1,1.49,.082,.038,-6]],
    [[0,1.40,-.12,.025,-6],[.24,1.29,.012,-.01,.3],[.55,1.26,.018,-.017,2.5],[1,1.14,0,0,2]]
  ];
  // Match the gaze through the shutter and the dissolve. The lateral
  // move has a second kick before the next shot catches it at speed.
  const noirPaths={
    1:[[0,...paths[0].at(-1).slice(1)],[.42,1.30,.065,.028,1.6],[1,1.52,.012,.02,-2]],
    5:[[0,1.45,-.166,.01,-3],[.29,1.35,.025,.005,.9],[1,1.31,0,0,-4.8]],
    6:[[0,1.12,-.004,.003,9.3],[.20,1.16,.012,.008,8.4],[.59,1.25,.102,.069,2.4],[1,1.14,.097,.046,-1]],
    7:[[0,1.20,.045,-.02,-2],[.29,1.23,.052,-.014,-.4],[.44,1.38,.03,.008,1.1],
       [.72,1.41,.016,.02,1.6],[.88,1.45,-.047,.023,2],[1,1.58,-.26,.026,3.8]],
    9:[[0,1.4,.001,.043,-4],[.27,1.29,.032,.006,.2],[.55,1.26,.014,-.017,2.5],[1,1.14,0,0,2]]
  };
  // Shape-preserving Hermite interpolation. Zero velocity at a reversal
  // prevents overshoot, but a push or whip can cross a key at full speed.
  function pathValue(keys,x,k=1){
    const last=keys.length-1;
    let i=0;
    while(i<last-1&&keys[i+1][0]<x)i++;
    const slope=j=>(keys[j+1][k]-keys[j][k])/(keys[j+1][0]-keys[j][0]);
    const tangent=j=>{
      if(!j||j===last)return slope(j?last-1:0);
      const a=slope(j-1),b=slope(j);
      return a*b>0?2*a*b/(a+b):0
    };
    const [u,v]=[keys[i],keys[i+1]],d=v[0]-u[0],q=clamp((x-u[0])/d,0,1);
    return u[k]+(v[k]-u[k])*ease(q)+d*q*(1-q)*((1-q)*tangent(i)-q*tangent(i+1))
  }
  // Blur in motion space. Each pass doubles the sample count without
  // turning a face into a strip of 18 pixels. Work on a bounded surface.
  function streak(ctx,w,h,horizontal,amount,native=false){
    if(amount<.025)return;
    const strip=streak.strip??=document.createElement("canvas");
    const scale=native?Math.min(ctx.canvas.width/w,ctx.canvas.height/h,1440/Math.max(w,h)):Math.min(1,448/Math.max(w,h));
    const W=Math.max(2,Math.round(w*scale)),H=Math.max(2,Math.round(h*scale));
    if(strip.width!==W||strip.height!==H){strip.width=W;strip.height=H}
    const p=strip.getContext("2d");
    p.drawImage(ctx.canvas,0,0,W,H);
    p.globalAlpha=.5;
    const length=amount*(horizontal?W:H)*.126;
    for(let i=1;i<32;i*=2){
      const offset=length*i/31;
      p.drawImage(strip,horizontal?offset:0,horizontal?0:offset)
    }
    p.globalAlpha=1;
    const dx=horizontal?length/2:0,dy=horizontal?0:length/2;
    ctx.save();ctx.globalAlpha*=Math.min(1,amount*1.35);
    ctx.drawImage(strip,2*dx,2*dy,W-2*dx,H-2*dy,0,0,w,h);
    ctx.restore()
  }

  const closing=[[0,9,1.035],[.26,18,1],[.53,34,.85],[.73,52,.63],[.87,73,.39],[.94,90,.23],[1,90,.21]];
  const opening=[[0,-69,.38],[.13,-45,.62],[.32,-27,.82],[.54,-13,.94],[.82,-2,1],[1,0,1.01]];
  const aperture=[[0,.34],[.02,.58],[.06,.77],[.16,1.01],[.32,1.235],[.57,1.41],[.62,1.49]];
  const border=[[0,0,255],[.06,0,255],[.20,.06,255],[.32,.083,255],[.5,.1,187],[.62,.094,145],[.8,.069,95],[.96,.032,40],[1,0,28]];
  // The lens catches a light just outside the frame as the camera settles.
  // Phase and centre in screen coordinates. Animate from
  // the shot clock so seeking and exporting give the same reflection.
  const reflection=[[0,-.08,.54],[.15,.016,.525],[.24,.06,.519],
    [.42,.089,.496],[.59,.102,.467],[.78,.116,.455],[1,.09,.459]];
  function sideLight(c,w,h,x){
    const level=ease((x-.08)/.31)*(1-ease((x-.39)/.56));
    if(level<=0)return;
    const u=Math.min(w,h)*(.66+.34*level);
    c.save();
    c.translate(w*pathValue(reflection,x),h*pathValue(reflection,x,2));
    c.rotate(-.083+.103*ease(x/.72));
    c.globalCompositeOperation="screen";
    // Soft, concentric falloffs leave neither a flat bar across the face
    // nor a hard edge where the iris opens. Keep the lamp round in 9:16.
    const glow=c.createRadialGradient(0,0,0,0,0,1);
    glow.addColorStop(0,"#fffff8");glow.addColorStop(.14,"#eaffffda");
    glow.addColorStop(.34,"#c0ebff82");glow.addColorStop(.62,"#a4ccff25");
    glow.addColorStop(1,"#a4ccff00");
    c.fillStyle=glow;
    function lens(rx,ry,alpha){
      c.save();c.scale(u*rx,u*ry);c.globalAlpha*=alpha;
      c.fillRect(-1,-1,2,2);c.restore()
    }
    lens(.165,.144,.38*level);
    lens(.326,.035,.43*level);
    lens(.225,.009,.42*level);
    lens(.051,.047,.95*level);
    c.restore()
  }
  // A single matte above the photos, below titles and lyrics. In a soft
  // handoff, the closing slit becomes the opening slit without a second X.
  function matte(c,w,h,stage,x,amount,noir){
    c.save();c.globalAlpha*=amount;
    if(stage===1||stage===2){
      const keys=stage===1?closing:opening;
      let angle=pathValue(keys,x),gap=pathValue(keys,x,2);
      if(!noir){
        if(stage===1)gap+=.13*ease((x-.9)/.1);
        else{
          angle-=21*(1-ease(x/.15));
          gap-=.04*(1-ease(x/.15))
        }
      }
      c.translate(w/2,h/2);c.scale(w/2,h/2);c.rotate(angle*Math.PI/180);
      c.fillStyle="#000";c.fillRect(-2,gap,4,2);c.fillRect(-2,-gap-2,4,2)
    }else if(stage===4){
      const edge=w*pathValue(border,x),gray=Math.round(pathValue(border,x,2));
      c.fillStyle="rgb("+gray+","+gray+","+gray+")";
      c.fillRect(0,0,edge,h);c.fillRect(w-edge,0,edge,h)
    }else if(stage===9){
      const r=pathValue(aperture,x);
      sideLight(c,w,h,x);
      c.translate(w/2,h/2);c.scale(w/2,h/2);
      if(r<1.46){
        const iris=c.createRadialGradient(0,0,0,0,0,r+.022);
        iris.addColorStop((r-.022)/(r+.022),"#0000");iris.addColorStop(1,"#000");
        c.fillStyle=iris;c.fillRect(-1,-1,2,2)
      }
    }
    c.restore()
  }
  // Light follows the eye line. A cut is not an exposure reset: only the
  // opening and the ending can fade the entire shot to black.
  function chiaroscuro(c,w,h,stage,x,amount){
    const wide=stage===8||stage===9;
    const portrait=stage===0||stage===3;
    const sweep=stage===0?.37+.20*ease(x/.72):stage===1?.57-.16*ease(x):.61-.20*ease(x/.69);
    const falloff=portrait||stage===1 ? .51 : wide ? .27 : .36;
    const end=[.16,.06,.12,.27,.25,.06,.12,.08,.23,.18][stage];
    const peak=stage===0?.20:.30;
    const gain=1-(stage===5||stage===6?0:.16)*(1-ease(x/peak))-end*ease((x-peak)/(1-peak));
    c.save();
    // Bell-shaped travelling key with soft shoulder and stable black levels.
    c.globalAlpha*=amount;
    const key=c.createLinearGradient(w*(sweep-.57),h*.17,w*(sweep+.57),h*.55);
    for(const [p,v] of [[0,1],[.22,.72],[.39,.12],[.50,0],[.64,.12],[.84,.77],[1,1]]){
      key.addColorStop(p,"rgba(0,0,0,"+(1-gain*(1-v*falloff))+")")
    }
    c.fillStyle=key;c.fillRect(0,0,w,h);
    // Keep detail in the eyes even as a pale sky crosses the frame.
    const shade=c.createRadialGradient(w*.49,h*.4,.16*Math.min(w,h),w*.49,h*.4,.68*Math.max(w,h));
    shade.addColorStop(0,"#05071500");shade.addColorStop(.68,"#02061525");
    shade.addColorStop(1,"#00030bc0");
    c.fillStyle=shade;c.fillRect(0,0,w,h);
    if(stage===8 && x>.79){
      // Prepare the iris from the edges in. Keep its centre lit across
      // the cut instead of flashing from a bright sky to a tiny circle.
      const q=ease((x-.79)/.21);
      c.save();c.translate(w/2,h/2);c.scale(w/2,h/2);
      const r=1.48-1.22*q;
      const iris=c.createRadialGradient(0,0,r*.65,0,0,r+.18);
      iris.addColorStop(0,"#0000");iris.addColorStop(1,"#000");
      c.fillStyle=iris;c.fillRect(-1,-1,2,2);
      c.restore()
    }
    if(stage===4){
      c.globalCompositeOperation="saturation";
      c.globalAlpha*=.25+.48*ease(x);
      c.fillStyle="#aaa";c.fillRect(0,0,w,h)
    }
    c.restore()
  }

  // A caption can span the whole shutter, or leave with it. Never delay
  // the song clock or replay a word that ended under the mask.
  function lyricVisibility(tr,t,s){
    const edit=tr?.photoEdit;
    if(!edit?.enabled||!edit.waitForLight||!edit.power||edit.transition!=="noir"||s.calmCuts)return 1;
    const data=plan(tr,s),cuts=data.cuts,shot=himeFindCut(cuts,t+(data.source==="reference"?5e-7:0));
    if(!shot)return 1;
    const age=t-shot.t-(shot.intro||0);
    const span=Math.max(.001,shot.duration-(shot.intro||0)-(shot.outro||0));
    const x=clamp(age/span,0,1);
    const fade=Math.min(shot.intro?ease(age/.14):1,shot.outro?ease((span-age)/.18):1);
    switch(shot.index%10){
      case 1:return fade*(1-ease((x-.10)/.36));
      case 2:return fade*ease((x-.50)/.35);
      case 8:return fade*ease((.97-x)/.16);
      case 9:return fade*ease((x-.35)/.23);
      default:return fade
    }
  }

  function portraitShots(c,w,h,tr,t,s,cut,cuts,photo,pick,strength){
    const {transition}=tr.photoEdit;
    const soft=transition==="soft"||s.calmCuts;
    const effects=!soft&&transition!=="dry"&&strength>0;
    const noir=effects&&transition==="noir",opacity=ease(strength/.8);
    const intro=cuts[0].intro||0,outro=cuts.at(-1).outro||0;
    const fade=Math.min(intro?ease((t-intro+(noir?0:.016))/(noir?.115:.158)):1,
      outro?ease((tr.duration-outro-t)/.18):1);
    if(!fade){c.save();c.fillStyle="#000";c.fillRect(0,0,w,h);c.restore();return}
    const shake=backgroundShake(tr,t,s,w,h),margin=shake?.margin||0;
    const W=w+2*margin,H=h+2*margin;
    const start=shot=>shot.index===0?intro:shot.t;
    const stop=shot=>shot.t+shot.duration-(shot===cuts.at(-1)?outro:0);
    const duration=shot=>Math.max(.001,stop(shot)-start(shot));
    function mix(a,b){
      if(!a||!b||transition==="dry")return 0;
      const limit=Math.min(duration(a),duration(b));
      if(soft)return Math.min(limit*.36,.27);
      // Overlap only the high-speed part of the pan, never the iris.
      if(noir&&b.index%10===8)return Math.min(limit*.12,.034);
      if(b.index%10===6)return Math.min(limit*.44,noir?.098:.175);
      return noir?0:Math.min(limit*.18,.052)
    }
    function expose(ctx,shot){
      const id=pick(shot.slot),img=photo(id);
      ctx.save();
      ctx.fillStyle="#10111d";ctx.fillRect(0,0,w,h);
      if(!canDraw(img)){ctx.restore();return}
      const f=framing(tr.photoEdit,id)||defaultAim("portrait");
      const age=t-start(shot),span=duration(shot),stage=shot.index%10;
      const x=clamp(age/span,0,1);
      // Keep moving on both sides of a dissolve, including random seeks.
      const lead=mix(cuts[shot.index-1],shot),tail=mix(shot,cuts[shot.index+1]);
      // Do not move the fastest part of the pan away from its cut.
      const phase=noir&&stage!==5&&stage!==6?x:clamp((age+lead)/(span+lead+tail),0,1);
      const path=(noir&&noirPaths[stage])||paths[stage];
      // Explicit shot times already encode the beats. Keep identical
      // movement when the same phrase returns on a different signal peak.
      const hit=cuts[0].intro!=null?0:shot.impact*(1-ease(x/.27));
      const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
      // Constrain the resting aim before applying motion. Reserve room in
      // both directions even when the eye line is close to an image edge.
      const shared=stage===5||stage===6;
      const align=(size,screen,point,target,delta)=>{
        const travel=size-screen;
        if(travel<.001)return .5;
        const center=(size*point-screen*target)/travel;
        const room=strength*(shared?.06:.16);
        const base=clamp(center,room,1-room);
        const available=delta>0?base:1-base;
        return base-available*Math.tanh(delta/(travel*available||1))
      };
      const eyeLine=.5-strength*(shared?.247:.15);
      // Integrate the camera trajectory at native resolution. Fast pans
      // need more samples than a held close-up. The taps are symmetric,
      // so motion blur never shifts the timing or pushes the face aside.
      function draw(q,alpha){
        const scale=1+strength*(pathValue(path,q)-1+.045*hit);
        const drift=strength*pathValue(path,q,2);
        const lift=noir&&stage===9&&cuts[shot.index+1] ? .09*ease((q-.875)/.125) : 0;
        const rise=strength*(pathValue(path,q,3)+lift);
        const angle=strength*pathValue(path,q,4)*Math.PI/180;
        const cos=Math.cos(angle),sin=Math.abs(Math.sin(angle));
        const dw=W*cos+H*sin,dh=H*cos+W*sin;
        const zoom=f.zoom*Math.max(1,scale*Math.max(W/iw,H/ih)/Math.max(dw/iw,dh/ih));
        const p=imagePlacement(iw,ih,dw,dh,defaultFrame,zoom);
        const pan=align(p.width,dw,f.x,.5,w*drift),tilt=align(p.height,dh,f.y,eyeLine,h*rise);
        ctx.save();
        ctx.globalAlpha*=alpha;
        ctx.translate(w/2+(shake?.x||0),h/2+(shake?.y||0));ctx.rotate(angle);
        coverDraw(ctx,img,-dw/2,-dh/2,dw,dh,defaultFrame,pan,tilt,zoom,img,undefined,maxZoom,f.balance);
        ctx.restore()
      }
      const maxZoom=f.zoom*Math.max(...path.map(k=>k[1]));
      const shutter=Math.min(.09,.009/(span+lead+tail));
      const delta=k=>Math.abs(pathValue(path,phase+shutter,k)-pathValue(path,phase-shutter,k));
      const travel=noir?strength*(.5*delta(1)+delta(2)+delta(3)+.009*delta(4)):0;
      const taps=travel<.014?1:Math.min(11,Math.ceil(travel*120));
      if(taps===1)draw(phase,1);
      else for(let j=0;j<taps;j++)draw(clamp(phase+shutter*(2*j/(taps-1)-1),0,1),1/(j+1));
      ctx.restore();
      // Compensate a particularly dark or bright photo before the transition.
      // Screen and multiply retain highlight and shadow detail at the limits.
      if(f.light){
        ctx.save();
        ctx.globalCompositeOperation=f.light>0?"screen":"multiply";
        ctx.globalAlpha*=Math.abs(f.light)/100;
        ctx.drawImage(ctx.canvas,0,0,w,h);
        ctx.restore()
      }
      if(noir){
        // The last and first shots share a short directional movement
        // through a repeat. A clean frame boundary keeps both gazes distinct.
        if((stage===9&&cuts[shot.index+1])||(stage===0&&shot.index>0)){
          const d=stage===9?span-age:age;
          const amount=(1-ease(d/Math.min(.105,span*.22)))*strength;
          streak(ctx,w,h,false,amount,true);
          ctx.save();ctx.globalAlpha*=.57*amount;ctx.fillStyle="#040510";
          ctx.fillRect(0,0,w,h);ctx.restore()
        }
        // Open the shutter in motion. A short ramp on either side of a cut
        // keeps the exposure continuous without mixing two sets of eyes.
        const seam=(k,d)=>{
          const [fall,blur,seconds]=k===5?[.38,1.62,.105]:k===7?[.58,.44,.085]:[.34,.46,.085];
          const energy=(1-ease(d/Math.min(seconds,span*.29)))*strength;
          if(energy<=0)return;
          streak(ctx,w,h,k===5,blur*energy,true);
          ctx.save();ctx.globalAlpha*=fall*energy;ctx.fillStyle="#030510";
          ctx.fillRect(0,0,w,h);ctx.restore()
        };
        if([3,4,5,7].includes(stage))seam(stage,age);
        if([2,3,4,6].includes(stage)&&cuts[shot.index+1])seam(stage+1,span-age);
        if(shared&&((stage===5&&tail)||(stage===6&&lead))){
          const d=Math.abs(stage===5?span-age:age);
          streak(ctx,w,h,false,.54*(1-ease(d/Math.min(.073,span*.24)))*strength,true)
        }
        if(stage===7||stage===8){
          const d=stage===7?span-age:age;
          streak(ctx,w,h,true,(1-ease(d/Math.min(.128,span*.25)))*strength,true)
        }
        if(s.enhanceMode==="vivid"&&s.enhanceAmount>0&&(typeof compareSource==="undefined"||!compareSource||exporting)){
          // A broad soft-light key only affects the source photograph.
          // Motion follows the slow camera drift, before the matte and text.
          ctx.save();
          ctx.globalCompositeOperation="soft-light";
          ctx.globalAlpha*=opacity*s.enhanceAmount/100;
          const cold=stage===3||stage===6||stage===8||stage===4;
          const x0=stage===7||stage===0||stage===1?.60:.41;
          const key=ctx.createRadialGradient(0,0,.03,0,0,.72);
          key.addColorStop(0,cold?"#e6faff9c":"#ffe9d68c");
          key.addColorStop(.31,cold?"#e1f3ff54":"#ffeadd4d");
          key.addColorStop(.6,"#65738816");
          key.addColorStop(1,"#081329a0");
          ctx.translate(w*(x0+.118*(ease(x)-.5)),h*(stage===3?.36:.39));
          ctx.scale(w,.75*h);ctx.fillStyle=key;ctx.fillRect(-1,-1,2,2);
          ctx.restore()
        }
        chiaroscuro(ctx,w,h,stage,x,opacity)
      }
      else if(effects){
        const head=1-ease(age/Math.min(.174,span*.4)),end=1-ease((span-age)/Math.min(.145,span*.35));
        const blur=Math.max(stage===6?0:head,stage===7||stage===0?end:0);
        streak(ctx,w,h,[1,2,5,7,8,9].includes(stage),blur*strength);
      }
    }
    let from=cut,to=cut,blend=1;
    const next=cuts[cut.index+1],previous=cuts[cut.index-1];
    if(next&&mix(cut,next)>next.t-t)to=next;
    else if(previous&&mix(previous,cut)>t-cut.t)from=previous;
    if(from!==to)blend=ease(.5+.5*(t-to.t)/mix(from,to));
    expose(c,blend>=1?to:from);
    if(blend>0&&blend<1){
      const layer=portraitShots.layer??=document.createElement("canvas");
      const W=c.canvas.width,H=c.canvas.height;
      if(layer.width!==W||layer.height!==H){layer.width=W;layer.height=H}
      const pen=layer.getContext("2d");
      pen.setTransform(W/w,0,0,H/h,0,0);
      expose(pen,to);
      if(noir){
        // A feathered travelling dissolve passes the eye line on the beat.
        // The chin and the hand are never doubled for the entire fade.
        const edge=-.25+1.5*blend**1.43;
        // Bring the new face in from the right as the first travels left.
        const sweep=1.28-1.56*blend;
        const feather=to.index%10===8?
          pen.createLinearGradient(w*(sweep+.26),0,w*(sweep-.26),0):
          pen.createLinearGradient(w*.5,h*(edge-.10),w*.5,h*(edge+.10));
        feather.addColorStop(0,"#000");feather.addColorStop(1,"#0000");
        pen.save();pen.globalCompositeOperation="destination-in";
        pen.fillStyle=feather;pen.fillRect(0,0,w,h);pen.restore()
      }
      c.save();if(!noir)c.globalAlpha*=blend;
      c.drawImage(layer,0,0,w,h);c.restore()
    }
    if(effects){
      const stage=cut.index%10,age=t-start(cut);
      const x=clamp(age/duration(cut),0,1);
      const edge=!noir&&(stage===9||stage===1)?ease(age/.055):1;
      matte(c,w,h,stage,x,opacity*edge,noir)
    }
    if(fade<1){c.save();c.globalAlpha*=1-fade;c.fillStyle="#000";c.fillRect(0,0,w,h);c.restore()}
  }
  function picture(c,w,h,tr,t,s,cut,{ids,map,cuts}){
    const {mode,power,transition}=tr.photoEdit;
    const soft=transition==="soft",dry=transition==="dry";
    const u=Math.min(w,h),age=Math.max(0,t-cut.t),x=clamp(age/cut.duration,0,1);
    const index=cut.index,side=index%2?1:-1;
    const strength=power/100*(s.calmCuts?.16:1);
    const pick=i=>ids[(i+ids.length)%ids.length];
    const backup=()=>ids.map(getImage).find(canDraw);
    function photo(id){
      const image=getImage(id);
      return canDraw(image)?portraitImage(image,tr,id,t,s):backup()
    }
    if(mode==="portrait")return portraitShots(c,w,h,tr,t,s,cut,cuts,photo,pick,strength);
    const pulse=himePulse(map,t,true)||0;
    const now=photo(pick(cut.slot));
    const orbit=mode==="orbit"&&index<Math.min(ids.length,4),willOpen=orbit&&index===Math.min(ids.length,4)-1&&cuts[index+1];
    const intro=orbit&&!dry?ease(age/Math.min(.32,cut.duration*.46)):1;
    const open=willOpen?ease(1-(cut.duration-age)/Math.min(.42,cut.duration*.5)):0;
    const blend=index&&!dry?ease(age/Math.min(cut.duration*.42,soft?.62:s.calmCuts?.43:mode==="slow"?.72:mode==="echo"?.26:.15)):1;
    const hit=(1-ease(age/Math.min(.4,cut.duration*.6)))*(.06+.16*cut.impact);
    const shake=backgroundShake(tr,t,s,w,h),margin=shake?.margin||0;
    c.save();
    if(shake)c.translate(shake.x,shake.y);
    function place(img,id,x,y,width,height,z,pan){
      if(!canDraw(img))return;
      const f=framing(tr.photoEdit,id);
      let tilt=.5;
      if(f?.zoom){
        ({pan,tilt}=crop(img.naturalWidth||img.width,img.naturalHeight||img.height,width,height,f,z));
        z*=f.zoom
      }
      // Resolve the whole crop once at the largest zoom of this style.
      // A stable target prevents resolution changes in the middle of a move.
      // The carousel reuses its resized photo for the matte and circles.
      const peak=mode==="slow"?.07:mode==="echo"?.56:.41;
      const zoom=(f?.zoom||1)*(1+strength*peak);
      coverDraw(c,img,x,y,width,height,defaultFrame,pan,tilt,z,img,undefined,zoom,f?.balance)
    }
    const draw=(img,z=1,pan=.5,slot=cut.slot)=>place(img,pick(slot),-margin,-margin,w+2*margin,h+2*margin,z,pan);
    const matte="#10111d";
    c.fillStyle=matte;c.fillRect(-margin,-margin,w+2*margin,h+2*margin);
    if(orbit){
      const hues=["#f673cb","#767fff","#ffd181","#ff676d"];
      const prior=cuts[index-1],hue=prior?mixHex(hues[prior.slot%4],hues[cut.slot%4],intro):hues[0];
      const bg=c.createRadialGradient(w*.5,h*.39,0,w*.5,h*.4,Math.max(w,h)*.69);
      bg.addColorStop(0,hue);bg.addColorStop(.64,"#1b1529");bg.addColorStop(1,"#07070f");
      c.fillStyle=bg;c.fillRect(-margin,-margin,w+2*margin,h+2*margin);
      if(prior&&intro<1){
        c.save();c.globalAlpha*=.16*(1-intro);draw(photo(pick(prior.slot)),1.12,.5,prior.slot);c.restore()
      }
      c.save();c.globalAlpha*=.16*(prior?intro:1);draw(now,1.12);c.restore();
      const distance=u*.67,slide=index&&!s.calmCuts&&!soft&&strength;
      const offset=slide?(1-intro)*distance:0;
      const radius=u*(.285+strength*(.032*pulse+.028*Math.sin(Math.PI*x)));
      for(const delta of ids.length===1?[0]:[-1,1,0]){
        const cx=w/2+offset+delta*distance,cy=h*(.47+.03*open);
        const weight=!offset ? (delta?0:1) : delta===-1?1-intro:delta===0?intro:0;
        const r=radius*(.63+.37*weight)*(1-(index?0:.32*(1-intro)))+(delta?0:open*Math.hypot(w,h)*.52);
        if(cx+r<0||cx-r>w)continue;
        c.save();c.globalAlpha*=(.52+.48*weight)*(delta?1-open:1);
        c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);
        c.shadowBlur=u*.047;c.shadowColor=hue;c.fillStyle=open?mixHex(hue,matte,open):hue;c.fill();
        c.shadowBlur=0;c.clip();
        const img=delta?photo(pick(cut.slot+delta)):now;
        if(!slide&&prior&&intro<1){
          const last=pick(prior.slot+delta);
          c.save();c.globalAlpha*=1-ease((intro-.84)/.16);
          place(photo(last),last,cx-r,cy-r,r*2,r*2,1.04+strength*.06,.5);
          c.restore();c.globalAlpha*=intro
        }
        // The circular mask grows beyond the frame. Stop enlarging each
        // image axis at the screen edge so the next shot starts at this crop.
        const reveal=!delta&&open>0;
        const dw=reveal?Math.min(r*2,w+2*margin):r*2;
        const dh=reveal?Math.min(r*2,h+2*margin):r*2;
        const z=1+(.04+strength*.06*x)*(1-open);
        place(img,pick(cut.slot+delta),cx-dw/2,Math.min(cy-dh/2,h+margin-dh),dw,dh,z,.5);
        c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);
        c.strokeStyle="#ffffff99";c.lineWidth=u*.006;c.stroke();
        c.restore()
      }
    }else{
      const slow=mode==="slow",out=cuts[index-1];
      const echo=mode==="echo",push=slow?.035:echo?(cut.chorus?.13:.06):.105;
      const wipe=mode==="pulse"&&!soft&&!s.calmCuts;
      const z=1+strength*((side===1?ease(x):1-ease(x))*push+(slow?.013:.055)*pulse+(slow?0:hit));
      // Start the dissolve at the actual end pose of the outgoing shot.
      if(blend<1){
        const prevPush=slow?.035:echo?(out.chorus?.13:.06):.105;
        const endZoom=side===-1?prevPush:0;
        const drift=echo||mode==="pulse"&&!s.calmCuts?0:-side*.09*strength;
        const fromOrbit=mode==="orbit"&&index===Math.min(ids.length,4);
        const zoom=fromOrbit?.018*blend:endZoom+(slow?.013:.055)*pulse+.018*blend;
        // Release the outgoing layer through transparent parts of a PNG
        // before the dissolve finishes, rather than dropping it in one frame.
        c.save();if(!wipe)c.globalAlpha*=1-ease((blend-.84)/.16);
        draw(photo(pick(out.slot)),1+strength*zoom,fromOrbit?.5:.5+drift,out.slot);
        c.restore()
      }
      c.save();
      if(blend<1&&wipe){
        const edge=(w+h*.19)*blend;
        c.beginPath();c.moveTo(0,0);c.lineTo(edge,0);c.lineTo(edge-h*.19,h);c.lineTo(0,h);c.clip();
        c.fillStyle=matte;c.fillRect(-margin,-margin,w+2*margin,h+2*margin);
        draw(now,z,.5+side*.12*strength*(1-x));
        // The falloff is attached to the moving edge and fades at both
        // ends of the wipe. No one-frame white stroke on dark pictures.
        const fall=u*.16;
        const shade=c.createLinearGradient(edge-fall,0,edge,.19*fall);
        shade.addColorStop(0,"#070b1a00");
        shade.addColorStop(.58,"#070b1a14");
        shade.addColorStop(1,"#070b1a70");
        c.globalAlpha*=Math.sin(Math.PI*blend)*strength;
        c.fillStyle=shade;c.fillRect(-margin,-margin,w+2*margin,h+2*margin)
      }else{
        c.globalAlpha*=blend;
        draw(now,z,echo?.5:.5+side*strength*(mode==="pulse"&&!s.calmCuts?.12*(1-x):.18*(x-.5)));
        // A pair of delayed, expanding crops echoes the first photo on each
        // hook. Key both masks to the song clock so an export can seek freely.
        if(echo&&cut.chorus&&cut.slot===0&&!s.calmCuts&&strength){
          for(const delay of [0,.16]){
            const a=(x-delay)/.84;
            if(a<=0||a>=1)continue;
            const reveal=ease(a),opacity=Math.sin(Math.PI*a)*strength;
            const inset=.18*(1-reveal);
            c.save();
            c.beginPath();c.rect(w*inset,h*inset,w*(1-2*inset),h*(1-2*inset));
            c.clip();c.globalAlpha*=opacity;
            draw(now,z+.175*(1-reveal)*strength);
            c.strokeStyle="#fff9";c.lineWidth=u*.004;
            c.strokeRect(w*inset,h*inset,w*(1-2*inset),h*(1-2*inset));c.restore()
          }
        }
      }
      c.restore()
    }
    c.restore();
  }

  // Only edits are snapshotted. The media stay in the shared library.
  const history=new WeakMap(),waiting=new WeakMap();
  let owner=null,listKey="",pending,slotDrag,index=-1,rail=null;
  function stack(tr){
    if(!history.has(tr))history.set(tr,{past:[],future:[]});
    return history.get(tr)
  }
  function actions(tr){
    const {past,future}=stack(tr);
    $("photoActions").hidden=!tr.photoEdit?.slots.some(Boolean)&&!past.length&&!future.length;
    $("photoUndo").disabled=!past.length;
    $("photoRedo").disabled=!future.length
  }
  function remember(tr){
    const {past,future}=stack(tr);
    past.push(tr.photoEdit);
    if(past.length>25)past.shift();
    future.length=0;actions(tr)
  }
  function finish(tr){
    index=-1;slotDrag=null;
    pauseMotion();dirty();updateSettings();previewFrame()
  }
  function restore(from,to){
    const tr=selected();
    if(!tr||exporting)return;
    const h=stack(tr);if(!h[from].length)return;
    h[to].push(tr.photoEdit);
    tr.photoEdit=clean(h[from].pop(),new Set(project.images.map(item=>item.id)));
    finish(tr)
  }
  function change(tr,patch){
    if(!tr||tr!==selected()||exporting)return;
    const next={power:75,mode:"orbit",autoFrame:!tr.photoEdit,slots:[],cadence:1,transition:"auto",...tr.photoEdit,...patch};
    if(next.mode!=="portrait"&&next.transition==="noir")next.transition="auto";
    next.enabled=!!next.enabled&&next.slots.some(Boolean);
    if(patch.slots&&next.focus){
      next.focus=Object.fromEntries(Object.entries(next.focus).filter(([id])=>next.slots.includes(id)))
    }
    if(JSON.stringify(next)===JSON.stringify(tr.photoEdit))return;
    remember(tr);tr.photoEdit=next;finish(tr)
  }
  // Apply a complete portrait sequence as one undoable edit. Missing timings
  // use the track's beat grid. Explicit starts remain in source seconds.
  function portrait(tr,options={}){
    if(!tr||tr!==selected()||exporting)return;
    const ids=new Set(project.images.map(item=>item.id));
    const edit=clean({slots:[...ids],power:85,...options,mode:"portrait",enabled:true},ids);
    if(!edit?.enabled)return;
    change(tr,{cuts:undefined,...edit});
    return plan(tr,project.settings)
  }
  // With a batch, replace only the chosen slot. Fill holes before appending
  // so importing after a removal never wipes out the neighbouring photos.
  function destinations(slots,at){
    const order=at==null?[]:[at];
    for(let i=0;i<limit;i++)if(i!==at&&!slots[i])order.push(i);
    return order
  }
  function put(tr,at,ids){
    if(!ids.length||tr!==selected())return;
    const slots=[...tr.photoEdit?.slots||[]],order=destinations(slots,at);
    for(let i=0;i<Math.min(ids.length,order.length);i++)slots[order[i]]=ids[i];
    change(tr,{enabled:true,slots:Array.from(slots,x=>x||null)})
  }
  async function load(tr,at,files){
    if(!tr||tr!==selected()||importing||exporting)return;
    const list=[...files].filter(f=>acceptsFile(f,"image"));
    if(!list.length){notify("Choisis un fichier image.");return}
    const room=destinations(tr.photoEdit?.slots||[],at).length;
    const added=[];
    if(room)await importBatch(list.slice(0,room),"image","cover",null,id=>added.push(id),true);
    if(tr===selected())put(tr,at,added);
    if(list.length>room)notify("Le montage accepte jusqu’à 32 photos.")
  }
  function choose(i){
    pending={tr:selected(),i};
    $("photoFiles").value="";$("photoFiles").click()
  }
  function thumb(id){
    const img=new Image();img.alt="";img.draggable=false;
    if(id&&files.has(id))img.src=assetURL(id);
    return img
  }

  // At most five thumbnails are mounted, even for an hour-long track.
  function jump(cut){
    if(!rail||!cut||exporting||rail.tr!==selected())return;
    const {mode,transition}=rail.tr.photoEdit;
    const lead=cut.intro||0,visible=cut.duration-lead-(cut.outro||0);
    const offset=playing?0:lead+Math.min(visible*.45,mode==="slow"||transition==="soft"?.73:.44);
    seekTo(rail.part.start+cut.t+offset,false)
  }
  function follow(){
    if(!rail||$("panel-clips").hidden||!$("photoBoard").open||rail.tr!==selected()||!enabled(rail.tr))return;
    const {part,data}=rail,{cuts,ids,positions}=data;
    const cut=himeFindCut(cuts,position-part.start+(data.source==="reference"?5e-7:0));
    if(!cut||rail.cut===cut)return;
    rail.cut=cut;
    const i=cut.index,at=positions[cut.slot],n=cuts.length;
    const time=t=>timeLabel(t/rail.speed)+","+Math.floor(t/rail.speed*10)%10;
    $("photoNow").textContent="Plan "+(i+1)+" / "+n+" · "+time(cut.t)+(cut.chorus?" · Refrain":"");
    $("photoPrev").disabled=i===0;$("photoNext").disabled=i===n-1;
    const slots=$("photoSlots");
    slots.querySelector("[aria-current]")?.removeAttribute("aria-current");
    slots.querySelector('[data-slot="'+at+'"]')?.setAttribute("aria-current","true");
    const start=Math.min(Math.max(0,n-5),Math.floor(i/5)*5);
    const list=$("photoShots");
    if(start!==rail.start){
      rail.start=start;
      list.replaceChildren();
      for(const item of cuts.slice(start,start+5)){
        const button=el("button");button.type="button";
        button.title="Plan "+(item.index+1)+" à "+time(item.t)+" · Photo "+(positions[item.slot]+1);
        button.setAttribute("aria-label",button.title);
        button.append(thumb(ids[item.slot]),el("span","",String(item.index+1)));
        button.onclick=()=>jump(item);
        list.append(button)
      }
    }
    for(const [j,node] of Array.from(list.children).entries())node.setAttribute("aria-pressed",String(j+start===i))
  }
  function sequence(tr){
    const active=enabled(tr),part=active&&lineup.parts.find(p=>p.track===tr);
    const data=part&&plan(tr,project.settings),status=$("photoTiming");
    const running=!!data?.cuts?.length;
    $("photoSequence").hidden=!running;
    if(!running){
      if(rail){
        rail=null;scheduleEnergy();
        $("photoSlots").querySelector("[aria-current]")?.removeAttribute("aria-current");
        $("photoShots").replaceChildren();$("photoReturns").replaceChildren()
      }
      status.textContent=tr?.photoEdit?.slots.some(Boolean)?"Montage en pause. Tes photos sont conservées.":"";
      return
    }
    const {source,choruses}=data,entry=rhythmFor(tr);
    if(entry&&!entry.curve&&!entry.error){
      status.textContent="Analyse du rythme…";
      if(entry.ready&&waiting.get(tr)!==entry){
        waiting.set(tr,entry);entry.ready.then(()=>{if(tr===selected())refresh()})
      }
    }else{
      status.textContent={reference:"Coupes de la référence · choisis une cadence pour revenir au rythme",lyrics:"Refrains repérés dans les paroles",audio:"Refrains probables d’après le son",beats:"Coupes sur le rythme",lines:"Coupes sur les paroles",regular:"Tempo non détecté, cadence régulière"}[source]
    }
    if(rail?.data!==data||rail.part!==part||rail.speed!==lineup.speed){
      rail={data,part,tr,speed:lineup.speed||1};
      const nav=$("photoReturns");nav.replaceChildren();
      for(const section of choruses.slice(0,8)){
        const stamp=el("button","textbtn","Refrain "+timeLabel(section.t/rail.speed));
        stamp.type="button";stamp.onclick=()=>seekTo(part.start+section.t,false);nav.append(stamp)
      }
      scheduleEnergy()
    }
    follow()
  }

  function currentPhoto(){return owner?.photoEdit?.slots[index]}
  function updateCrop(){
    const img=$("photoSource"),id=currentPhoto(),f=owner?.photoEdit?.focus?.[id];
    $("photoReset").disabled=!f;
    $("photoZoom").value=Math.round((f?.zoom||1)*100);
    $("photoZoomOut").value=$("photoZoom").value+" %";
    $("photoLightRow").hidden=owner?.photoEdit?.mode!=="portrait";
    $("photoBalanceRow").hidden=!["vivid","auto"].includes(project.settings.enhanceMode);
    $("photoBalance").value=f?.balance||0;
    const balance=$("photoBalance").valueAsNumber;
    $("photoBalanceOut").value=balance?(balance>0?"Rose ":"Vert ")+Math.abs(balance):"Neutre";
    $("photoLight").value=f?.light||0;
    $("photoLightOut").value=(f?.light>0?"+":"")+$("photoLight").value+" %";
    if(!img.naturalWidth||!id)return;
    const [w,h]=dimensions(project.settings),area=$("photoAim");
    const mode=owner.photoEdit.mode,point=framing(owner.photoEdit,id,img)||defaultAim(mode);
    // The base crop may fill the source or stop at its edge. Keep the
    // subject marker in source coordinates, independent of the crop.
    if(mode==="portrait"){
      area.dataset.aim=f?"manual":"auto";
      area.style.setProperty("--aim-x",100*point.x+"%");
      area.style.setProperty("--aim-y",100*point.y+"%");
      area.setAttribute("aria-label","Visée à "+Math.round(point.x*100)+" % depuis la gauche et "+Math.round(point.y*100)+" % depuis le haut")
    }else if(area.dataset.aim){
      delete area.dataset.aim;
      area.setAttribute("aria-label","Centrer la photo sur ce point")
    }
    const {pan,tilt,width,height}=crop(img.naturalWidth,img.naturalHeight,w,h,point);
    Object.assign(area.lastElementChild.style,{
      left:100*(1-width)*pan+"%",top:100*(1-height)*tilt+"%",width:100*width+"%",height:100*height+"%"
    })
  }
  function inspect(i){
    const tr=owner;
    index=i===index?-1:i;
    inspector(tr);
    if(index===-1)return;
    if(!playing&&rail?.tr===tr&&rail.cut){
      const {cut}=rail,t=position-rail.part.start;
      const black=cut.intro&&t<cut.t+cut.intro||cut.outro&&t>=cut.t+cut.duration-cut.outro;
      if(rail.data.positions[cut.slot]!==i||black){
        const target=rail.data.positions[cut.slot]===i?cut:rail.data.cuts.find(c=>rail.data.positions[c.slot]===i);
        if(target)jump(target)
      }
    }
    $("photoInspector").scrollIntoView({block:"nearest"})
  }
  function inspector(tr){
    const box=$("photoInspector");
    box.hidden=index<0||!tr;
    for(const b of $("photoSlots").querySelectorAll("[data-slot]")){
      b.setAttribute("aria-expanded",String(+b.dataset.slot===index))
    }
    if(box.hidden){$("photoChoices").replaceChildren();$("photoSource").removeAttribute("src");return}
    const id=currentPhoto(),img=$("photoSource");
    $("photoWhich").textContent="Photo "+(index+1);
    $("photoCropHelp").textContent=tr.photoEdit?.mode==="portrait"?
      "Place le repère sur les yeux ou le détail à garder dans le cadre.":"Place le cadre sur le sujet à garder à l’écran.";
    $("photoReplace").textContent=id?"Remplacer":"Choisir une image";
    $("photoCrop").hidden=!id||!files.has(id);
    if(id&&files.has(id)&&img.src!==assetURL(id))img.src=assetURL(id);
    updateCrop();
    const list=$("photoChoices");list.replaceChildren();
    for(const item of project.images){
      if(item.id===id||!files.has(item.id))continue;
      const button=el("button");button.type="button";button.title=item.name;
      button.setAttribute("aria-label",item.name);
      const pic=thumb(item.id);pic.loading="lazy";button.append(pic);
      button.onclick=()=>put(tr,index,[item.id]);
      list.append(button)
    }
  }
  function focus(patch,first){
    const tr=owner,id=currentPhoto();
    if(!id||exporting||tr!==selected())return;
    if(first)remember(tr);
    const focus={...tr.photoEdit.focus};
    if(patch)focus[id]={...(framing(tr.photoEdit,id)||defaultAim(tr.photoEdit.mode)),...patch};
    else delete focus[id];
    tr.photoEdit={...tr.photoEdit,focus};
    updateCrop();dirty();previewFrame()
  }
  function bindCrop(){
    const area=$("photoAim"),zoom=$("photoZoom");
    $("photoSource").onload=updateCrop;
    $("photoClose").onclick=()=>{
      const i=index;index=-1;inspector(owner);
      $("photoSlots").querySelector('[data-slot="'+i+'"]')?.focus({preventScroll:true})
    };
    $("photoInspector").onkeydown=e=>{
      if(e.key==="Escape"){e.stopPropagation();$("photoClose").click()}
    };
    $("photoImport").onclick=()=>choose(index);
    $("photoReset").onclick=()=>focus(null,true);
    let moving=false;
    zoom.oninput=()=>{focus({zoom:zoom.valueAsNumber/100},!moving);moving=true};
    const light=$("photoLight");
    light.oninput=()=>{focus({light:light.valueAsNumber},!moving);moving=true};
    const balance=$("photoBalance");
    balance.oninput=()=>{focus({balance:balance.valueAsNumber},!moving);moving=true};
    balance.onchange=balance.onblur=light.onchange=light.onblur=zoom.onchange=zoom.onblur=()=>{moving=false};
    function aim(e,first){
      const box=$("photoSource").getBoundingClientRect();
      if(!box.width||!box.height)return;
      focus({x:clamp((e.clientX-box.left)/box.width,0,1),y:clamp((e.clientY-box.top)/box.height,0,1)},first)
    }
    area.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      area.setPointerCapture(e.pointerId);aim(e,true)
    };
    area.onpointermove=e=>{if(area.hasPointerCapture(e.pointerId))aim(e,false)};
    area.onkeydown=e=>{
      const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(!d)return;
      e.stopPropagation();e.preventDefault();
      const f=framing(owner.photoEdit,currentPhoto())||defaultAim(owner.photoEdit.mode),step=e.shiftKey?.1:.025;
      focus({x:clamp(f.x+step*d[0],0,1),y:clamp(f.y+step*d[1],0,1)},!e.repeat)
    }
  }
  function refresh(){
    if($("panel-clips").hidden)return;
    const tr=selected(),edit=tr?.photoEdit,active=enabled(tr);
    if(owner!==tr){
      const justAdded=!owner&&tr&&$("photoBoard").open;
      owner=tr;index=-1;listKey="";slotDrag=null;
      $("photoBoard").open=!!edit?.enabled||!!(tr&&project.images.length&&!tr.clips?.length)||!!justAdded
    }
    const slots=edit?.slots||[],mode=edit?.mode||"orbit",filled=slots.filter(Boolean).length;
    $("photoSetup").hidden=!tr;$("photoNeedSong").hidden=!!tr;
    $("photoState").textContent=active?filled+(filled===1?" image":" images"):filled?"En pause":Object.keys(styles).length+" modèles";
    if(!tr){sequence(tr);inspector(tr);$("photoSlots").replaceChildren();return}
    actions(tr);
    $("photoOn").checked=!!active;
    $("photoOn").disabled=!filled;
    $("photoInfo").textContent=edit?.transition==="noir"?
      project.settings.calmCuts?"Coupes douces remplace les volets et l’iris par des fondus.":
        "Place le repère sur les yeux. La lumière suit le regard pendant les zooms.":
      styles[mode];
    $("photoHint").textContent=filled?"Clique pour cadrer ou remplacer. Glisse pour échanger.":"Glisse tes photos ici ou clique sur une case.";
    $("photoPower").value=edit?.power??75;
    $("photoPace").hidden=$("photoTransitionRow").hidden=$("photoPower").closest("label").hidden=!active;
    $("photoNoir").hidden=mode!=="portrait";
    $("photoTransition").value=edit?.transition||"auto";
    $("photoLyricRow").hidden=!active||edit.transition!=="noir"||project.settings.calmCuts;
    $("photoKeepLyrics").checked=!edit?.waitForLight;
    $("photoAutoFrameRow").hidden=!active;
    $("photoAutoFrame").checked=!!edit?.autoFrame;
    $("photoVivid").hidden=!active;
    $("photoVivid").textContent=project.settings.enhanceMode==="auto"?"Qualité auto · Ajuster":project.settings.enhanceMode==="vivid"?"Éclat · Régler les couleurs":"Régler les couleurs et la netteté";
    $("photoPower").disabled=!active;
    $("photoPowerOut").value=$("photoPower").value+" %";
    for(const node of document.querySelectorAll("[data-photo-mode]"))node.setAttribute("aria-pressed",String(node.dataset.photoMode===mode));
    for(const node of $("photoPace").querySelectorAll("[data-pace]")){
      node.setAttribute("aria-pressed",String(!(mode==="portrait"&&edit?.cuts)&&+node.dataset.pace===(edit?.cadence||1)));
      node.disabled=!active
    }
    $("photoFill").textContent=filled?"Compléter":"Utiliser mes images";
    $("photoFill").hidden=filled===limit||!project.images.some(item=>!slots.includes(item.id));
    $("photoAdd").hidden=filled===limit;
    $("photoAdd").parentNode.hidden=filled===limit;
    const key=JSON.stringify([tr.id,slots,slots.map(id=>files.has(id))]);
    if(key!==listKey){
      listKey=key;index=-1;
      if(rail){rail.cut=null;rail.start=null}
      const grid=$("photoSlots");grid.replaceChildren();
      const n=Math.min(limit,Math.max(4,slots.length));
      for(let i=0;i<n;i++){
        const id=slots[i],cell=el("div","photo-cell"),button=el("button","",id?"":"+");
        button.type="button";button.dataset.slot=i;button.draggable=!!id;
        button.setAttribute("aria-label","Photo "+(i+1)+(id?" · cadrer ou remplacer":" · ajouter"));
        if(id&&files.has(id)){
          button.append(thumb(id))
        }
        button.append(el("small","",String(i+1)));
        button.setAttribute("aria-controls","photoInspector");
        button.onclick=()=>id||project.images.length?inspect(i):choose(i);
        function exchange(start,end){
          if(start===end||end<0||end>=n||!slots[start])return;
          const copy=[...slots];[copy[start],copy[end]]=[copy[end],copy[start]];
          change(tr,{slots:Array.from(copy,x=>x||null),enabled:true})
        }
        button.onkeydown=e=>{
          if(!id||!e.altKey||!["ArrowLeft","ArrowRight"].includes(e.key))return;
          e.preventDefault();const next=i+(e.key==="ArrowLeft"?-1:1);
          exchange(i,next);grid.querySelector('[data-slot="'+next+'"]')?.focus()
        };
        // Native HTML drag is inconsistent for touch. Capture only an
        // occupied slot, leaving the rest of the panel scrollable.
        if(id){
          let start;
          button.onpointerdown=e=>{
            if(e.pointerType==="mouse")return;
            start={x:e.clientX,y:e.clientY};button.setPointerCapture(e.pointerId)
          };
          button.onpointercancel=()=>{start=null};
          button.onpointerup=e=>{
            if(!start)return;
            const distance=Math.hypot(e.clientX-start.x,e.clientY-start.y);start=null;
            if(distance<10)return;
            const target=document.elementFromPoint(e.clientX,e.clientY)?.closest(".photo-cell")?.querySelector("[data-slot]");
            if(target&&target!==button)exchange(i,Number(target.dataset.slot))
          }
        }
        button.ondragstart=e=>{if(!id){e.preventDefault();return}slotDrag=i;e.dataTransfer.setData("application/x-hime-photo",String(i));e.dataTransfer.effectAllowed="move"};
        button.ondragend=()=>{slotDrag=null};
        button.ondragover=e=>{
          if(slotDrag==null&&!himeFileDrop(e.dataTransfer)&&dragged?.kind!=="image")return;
          e.preventDefault();e.stopPropagation();button.classList.add("over")
        };
        button.ondragleave=()=>button.classList.remove("over");
        button.ondrop=e=>{
          e.preventDefault();e.stopPropagation();button.classList.remove("over");
          if(slotDrag!=null){
            exchange(slotDrag,i);slotDrag=null
          }else if(dragged?.kind==="image"){put(tr,i,[dragged.id]);dragged=null}
          else load(tr,i,e.dataTransfer.files)
        };
        cell.append(button);
        if(id){
          const remove=el("button","photo-remove","×");remove.type="button";
          remove.setAttribute("aria-label","Retirer la photo "+(i+1));
          remove.onclick=()=>{const copy=[...slots];copy[i]=null;change(tr,{slots:copy})};
          cell.append(remove)
        }
        grid.append(cell)
      }
    }

    inspector(tr);sequence(tr)
  }
  function bind(){
    for(const b of document.querySelectorAll("[data-photo-mode]"))b.onclick=()=>{
      const tr=selected(),old=tr?.photoEdit?.slots;
      const slots=old?.some(Boolean)?old:project.images.slice(0,limit).map(v=>v.id);
      change(tr,{enabled:true,mode:b.dataset.photoMode,slots})
    };
    for(const b of $("photoPace").querySelectorAll("[data-pace]"))b.onclick=()=>change(selected(),{cadence:+b.dataset.pace,cuts:undefined});
    $("photoSong").onclick=()=>$("audioFiles").click();
    $("photoTransition").onchange=e=>change(selected(),{transition:e.target.value});
    $("photoVivid").onclick=()=>{
      panel("framing");
      const button=$("qualityBox").querySelector('[data-repair][aria-pressed="true"]')||$("qualityBox").querySelector('[data-repair="auto"]');
      button.focus({preventScroll:true});
      button.scrollIntoView({block:"center"})
    };
    $("photoAutoFrame").onchange=e=>change(selected(),{autoFrame:e.target.checked});
    $("photoKeepLyrics").onchange=e=>change(selected(),{waitForLight:!e.target.checked});
    $("photoAdd").onclick=()=>choose(null);
    $("photoFiles").onchange=e=>{if(pending)load(pending.tr,pending.i,e.target.files)};
    $("photoFill").onclick=()=>{
      const tr=selected(),slots=tr?.photoEdit?.slots||[];
      const ids=project.images.map(v=>v.id).filter(id=>!slots.includes(id));
      put(tr,null,ids)
    };
    $("photoOn").onchange=e=>change(selected(),{enabled:e.target.checked});
    $("photoUndo").onclick=()=>restore("past","future");
    $("photoRedo").onclick=()=>restore("future","past");
    $("photoPrev").onclick=()=>jump(rail?.data.cuts[rail.cut.index-1]);
    $("photoNext").onclick=()=>jump(rail?.data.cuts[rail.cut.index+1]);
    let adjusting=false;
    $("photoPower").oninput=e=>{
      const tr=selected();if(!enabled(tr)||exporting)return;
      if(!adjusting)remember(tr);
      adjusting=true;
      tr.photoEdit={...tr.photoEdit,power:e.target.valueAsNumber};
      $("photoPowerOut").value=e.target.value+" %";dirty();previewFrame()
    };
    $("photoPower").onchange=$("photoPower").onblur=()=>{adjusting=false};
    $("photoBoard").ontoggle=()=>{if($("photoBoard").open)refresh()};
    bindCrop()
  }
  function markers(){
    if(rail&&rail.tr===selected()&&enabled(rail.tr))return {tr:rail.tr,part:rail.part,cuts:rail.data.cuts}
  }
  return {bind,refresh,clean,plan,paint,lyricVisibility,enabled,follow,checkCues,markers,portrait}
})();
