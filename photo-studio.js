// Cuts, open panels and previews never advance a private clock. The same
// frame can be reconstructed from any playhead position, including excerpts.
const HimePhotos=(()=>{
  "use strict";
  const styles={
    orbit:"Portraits en cercle, puis passage en plein écran sur le rythme.",
    pulse:"Coupes courtes, zoom à l’impact et volets obliques.",
    echo:"Le même enchaînement revient à chaque refrain repéré.",
    slow:"Plans longs, mouvement léger et fondus entre tes photos."
  };
  const cache=new WeakMap(),limit=32;
  const enabled=tr=>tr?.photoEdit?.enabled&&tr.photoEdit.slots.some(Boolean);
  function clean(raw,ids){
    if(!Array.isArray(raw?.slots)||!Object.hasOwn(styles,raw.mode))return;
    const slots=raw.slots.slice(0,limit).map(id=>ids.has(id)?id:null);
    const focus=Object.fromEntries(slots.filter(id=>id&&Object.hasOwn(raw.focus||{},id)&&raw.focus[id]?.zoom).map(id=>{
      const f=raw.focus[id];
      return [id,{x:clamp(finite(f.x,.5),0,1),y:clamp(finite(f.y,.5),0,1),zoom:clamp(finite(f.zoom,1),1,2.5)}]
    }));
    const cadence=[.67,1.5].includes(raw.cadence)?raw.cadence:1;
    const transition=["dry","soft"].includes(raw.transition)?raw.transition:"auto";
    return {slots,mode:raw.mode,cadence,focus,transition,enabled:raw.enabled===true&&slots.some(Boolean),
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
    const key=[edit.cadence,edit.mode,edit.slots,tr.duration,tr.cues,tr.cueKind,map,curve,s.playbackSpeed];
    const current=cache.get(tr);
    if(current&&key.every((v,i)=>current.key[i]===v))return current;
    const positions=edit.slots.flatMap((id,i)=>id?[i]:[]);
    const ids=positions.map(i=>edit.slots[i]);
    for(const id of ids)getImage(id);
    const data=HimePhotoPlan.build({...tr,beatMap:map,curve,playbackSpeed:s.playbackSpeed},edit.mode,ids.length);
    data.cuts.forEach((cut,index)=>cut.index=index);
    const value={...data,ids,positions,key,map,signature:signature(tr),kind:tr.cueKind};
    cache.set(tr,value);
    return value
  }
  const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
  function paint(c,w,h,tr,t,s){
    const data=plan(tr,s),{mode,power}=tr.photoEdit, {cuts}=data;
    const cut=himeFindCut(cuts,t);
    if(!cut)return;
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
  function picture(c,w,h,tr,t,s,cut,{ids,map,cuts}){
    const {mode,power,transition}=tr.photoEdit;
    const soft=transition==="soft",dry=transition==="dry";
    const u=Math.min(w,h),age=Math.max(0,t-cut.t),x=clamp(age/cut.duration,0,1);
    const index=cut.index,side=index%2?1:-1;
    const strength=power/100*(s.calmCuts?.16:1);
    const pulse=himePulse(map,t,true)||0;
    const pick=i=>ids[(i+ids.length)%ids.length];
    const backup=()=>ids.map(getImage).find(canDraw);
    function photo(id){
      const image=getImage(id);
      return canDraw(image)?portraitImage(image,tr,id,t,s):backup()
    }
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
      const f=tr.photoEdit.focus?.[id];
      let tilt=.5;
      if(f?.zoom){
        ({pan,tilt}=crop(img.naturalWidth||img.width,img.naturalHeight||img.height,width,height,f,z));
        z*=f.zoom
      }
      coverDraw(c,img,x,y,width,height,defaultFrame,pan,tilt,z,img)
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
        c.beginPath();c.moveTo(edge,0);c.lineTo(edge-h*.19,h);
        c.strokeStyle="#d3e4ff99";c.lineWidth=u*.005;c.stroke()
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
    const next={power:75,mode:"orbit",slots:[],cadence:1,transition:"auto",...tr.photoEdit,...patch};
    next.enabled=!!next.enabled&&next.slots.some(Boolean);
    if(patch.slots&&next.focus){
      next.focus=Object.fromEntries(Object.entries(next.focus).filter(([id])=>next.slots.includes(id)))
    }
    if(JSON.stringify(next)===JSON.stringify(tr.photoEdit))return;
    remember(tr);tr.photoEdit=next;finish(tr)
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
    const offset=playing?0:Math.min(cut.duration*.45,mode==="slow"||transition==="soft"?.73:.44);
    seekTo(rail.part.start+cut.t+offset,false)
  }
  function follow(){
    if(!rail||$("panel-clips").hidden||!$("photoBoard").open||rail.tr!==selected()||!enabled(rail.tr))return;
    const {part,data}=rail,{cuts,ids,positions}=data;
    const cut=himeFindCut(cuts,position-part.start);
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
      status.textContent={lyrics:"Refrains repérés dans les paroles",audio:"Refrains probables d’après le son",beats:"Coupes sur le rythme",lines:"Coupes sur les paroles",regular:"Tempo non détecté, cadence régulière"}[source]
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
    if(!img.naturalWidth||!id)return;
    const [w,h]=dimensions(project.settings);
    const {pan,tilt,width,height}=crop(img.naturalWidth,img.naturalHeight,w,h,f||{x:.5,y:.5,zoom:1});
    Object.assign($("photoAim").lastElementChild.style,{
      left:100*(1-width)*pan+"%",top:100*(1-height)*tilt+"%",width:100*width+"%",height:100*height+"%"
    })
  }
  function inspect(i){
    const tr=owner;
    index=i===index?-1:i;
    inspector(tr);
    if(index===-1)return;
    if(!playing&&rail?.tr===tr&&rail.cut&&rail.data.positions[rail.cut.slot]!==i){
      const cut=rail.data.cuts.find(c=>rail.data.positions[c.slot]===i);
      if(cut)jump(cut)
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
    if(patch)focus[id]={x:.5,y:.5,zoom:1,...focus[id],...patch};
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
    zoom.onchange=zoom.onblur=()=>{moving=false};
    function aim(e,first){
      const box=area.getBoundingClientRect();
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
      const f=owner.photoEdit?.focus?.[currentPhoto()],step=e.shiftKey?.1:.025;
      focus({x:clamp((f?.x??.5)+step*d[0],0,1),y:clamp((f?.y??.5)+step*d[1],0,1)},!e.repeat)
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
    $("photoState").textContent=active?filled+(filled===1?" image":" images"):filled?"En pause":"4 modèles";
    if(!tr){sequence(tr);inspector(tr);$("photoSlots").replaceChildren();return}
    actions(tr);
    $("photoOn").checked=!!active;
    $("photoOn").disabled=!filled;
    $("photoInfo").textContent=styles[mode];
    $("photoHint").textContent=filled?"Clique pour cadrer ou remplacer. Glisse pour échanger.":"Glisse tes photos ici ou clique sur une case.";
    $("photoPower").value=edit?.power??75;
    $("photoPace").hidden=$("photoTransitionRow").hidden=$("photoPower").closest("label").hidden=!active;
    $("photoTransition").value=edit?.transition||"auto";
    $("photoPower").disabled=!active;
    $("photoPowerOut").value=$("photoPower").value+" %";
    for(const node of document.querySelectorAll("[data-photo-mode]"))node.setAttribute("aria-pressed",String(node.dataset.photoMode===mode));
    for(const node of $("photoPace").querySelectorAll("[data-pace]")){
      node.setAttribute("aria-pressed",String(+node.dataset.pace===(edit?.cadence||1)));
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
    for(const b of $("photoPace").querySelectorAll("[data-pace]"))b.onclick=()=>change(selected(),{cadence:+b.dataset.pace});
    $("photoSong").onclick=()=>$("audioFiles").click();
    $("photoTransition").onchange=e=>change(selected(),{transition:e.target.value});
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
  return {bind,refresh,clean,plan,paint,enabled,follow,checkCues,markers}
})();
