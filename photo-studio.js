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
    return {slots,mode:raw.mode,enabled:raw.enabled===true&&slots.some(Boolean),
      power:clamp(finite(raw.power,75),0,100)}
  }
  function plan(tr,s){
    const edit=tr.photoEdit,entry=rhythmFor(tr),map=himeGrid(tr,entry?.map),curve=entry?.curve;
    const key=[edit,edit.mode,edit.slots,tr.duration,tr.cues,tr.cueKind,map,curve,s.playbackSpeed];
    const current=cache.get(tr);
    if(current&&key.every((v,i)=>current.key[i]===v))return current;
    const ids=edit.slots.filter(Boolean);
    for(const id of ids)getImage(id);
    const data=HimePhotoPlan.build({...tr,beatMap:map,curve,playbackSpeed:s.playbackSpeed},edit.mode,ids.length);
    data.cuts.forEach((cut,index)=>cut.index=index);
    const value={...data,ids,key,map};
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
    const cutFx=s.cutFx==="none"||s.cutFx==="adaptive"?auto:s.cutFx;
    const cutPower=cutFx===auto?Math.min(power,s.cutPower):s.cutPower;
    himeCutDraw(c,w,h,tr,t,{...s,cutFx,cutPower,photoCut:cut},()=>picture(c,w,h,tr,t,s,cut,data))
  }
  function picture(c,w,h,tr,t,s,cut,{ids,map,cuts}){
    const {mode,power}=tr.photoEdit;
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
    const intro=orbit?ease(age/Math.min(.32,cut.duration*.46)):1;
    const open=willOpen?ease(1-(cut.duration-age)/Math.min(.42,cut.duration*.5)):0;
    const blend=index?ease(age/Math.min(cut.duration*.42,s.calmCuts?.43:mode==="slow"?.72:mode==="echo"?.26:.15)):1;
    const hit=(1-ease(age/Math.min(.4,cut.duration*.6)))*(.06+.16*cut.impact);
    const shake=backgroundShake(tr,t,s,w,h),margin=shake?.margin||0;
    c.save();
    if(shake)c.translate(shake.x,shake.y);
    const draw=(img,z=1,pan=.5)=>coverDraw(c,img,-margin,-margin,w+2*margin,h+2*margin,defaultFrame,pan,.5,z,img);
    c.fillStyle="#10111d";c.fillRect(-margin,-margin,w+2*margin,h+2*margin);
    if(orbit){
      const hues=["#f673cb","#767fff","#ffd181","#ff676d"];
      const prior=cuts[index-1],hue=prior?mixHex(hues[prior.slot%4],hues[cut.slot%4],intro):hues[0];
      const bg=c.createRadialGradient(w*.5,h*.39,0,w*.5,h*.4,Math.max(w,h)*.69);
      bg.addColorStop(0,hue);bg.addColorStop(.64,"#1b1529");bg.addColorStop(1,"#07070f");
      c.fillStyle=bg;c.fillRect(-margin,-margin,w+2*margin,h+2*margin);
      if(prior&&intro<1){
        c.save();c.globalAlpha*=.16*(1-intro);draw(photo(pick(prior.slot)),1.12);c.restore()
      }
      c.save();c.globalAlpha*=.16*(prior?intro:1);draw(now,1.12);c.restore();
      const distance=u*.67,offset=index&&!s.calmCuts&&strength?(1-intro)*distance:0;
      const radius=u*(.285+strength*(.032*pulse+.028*Math.sin(Math.PI*x)));
      for(const delta of ids.length===1?[0]:[-1,1,0]){
        const cx=w/2+offset+delta*distance,cy=h*.47;
        const weight=!offset ? (delta?0:1) : delta===-1?1-intro:delta===0?intro:0;
        const r=radius*(.63+.37*weight)*(1-(index?0:.32*(1-intro)))+(delta?0:open*Math.hypot(w,h)*.52);
        if(cx+r<0||cx-r>w)continue;
        c.save();c.globalAlpha*=(.52+.48*weight)*(delta?1-open:1);
        c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);
        c.shadowBlur=u*.047;c.shadowColor=hue;c.fillStyle=hue;c.fill();
        c.shadowBlur=0;c.clip();
        const img=delta?photo(pick(cut.slot+delta)):now;
        coverDraw(c,img,cx-r,cy-r,r*2,r*2,defaultFrame,.5,.5,1.04+strength*.06*x,img);
        c.strokeStyle="#ffffff99";c.lineWidth=u*.006;c.stroke();
        c.restore()
      }
    }else{
      const slow=mode==="slow",out=cuts[index-1],prev=out?photo(pick(out.slot)):null;
      const push=slow?.035:cut.chorus?.16:.105;
      const z=1+strength*((side===1?ease(x):1-ease(x))*push+(slow?.013:.055)*pulse+(slow?0:hit));
      if(blend<1)draw(prev,1+strength*(.04+blend*.085));
      c.save();
      if(blend<1&&mode==="pulse"&&!s.calmCuts){
        const edge=(w+h*.19)*blend;
        c.beginPath();c.moveTo(0,0);c.lineTo(edge,0);c.lineTo(edge-h*.19,h);c.lineTo(0,h);c.clip();
        draw(now,z,.5+side*.12*(1-x));
        c.strokeStyle="#d3e4ff99";c.lineWidth=u*.005;c.stroke()
      }else{
        c.globalAlpha*=blend;
        draw(now,z,.5+side*.18*(x-.5))
      }
      c.restore()
    }
    c.restore();
  }

  let focusSlot=0,owner=null,listKey="",pending,slotDrag;
  function change(tr,patch){
    if(tr!==selected()||!tr||exporting)return;
    tr.photoEdit={power:75,mode:"orbit",slots:[],...tr.photoEdit,...patch};
    if(!tr.photoEdit.slots.some(Boolean))tr.photoEdit.enabled=false;
    cache.delete(tr);pauseMotion();dirty();updateSettings();previewFrame()
  }
  function put(tr,at,ids){
    if(!ids.length||tr!==selected())return;
    const slots=[...tr.photoEdit?.slots||[]];
    for(let n=0;n<ids.length&&n+at<limit;n++)slots[at+n]=ids[n];
    focusSlot=Math.min(limit-1,at+ids.length);
    change(tr,{enabled:true,slots:Array.from(slots,x=>x||null)})
  }
  async function load(tr,at,files){
    if(!tr||tr!==selected()||importing||exporting)return;
    const list=[...files].filter(f=>acceptsFile(f,"image"));
    if(!list.length){notify("Choisis un fichier image.");return}
    const room=limit-at;
    const added=[];
    await importBatch(list.slice(0,room),"image","cover",null,id=>added.push(id),true);
    if(tr===selected())put(tr,at,added);
    if(list.length>room)notify("Le montage accepte jusqu’à 32 photos.")
  }
  function choose(i){
    pending={tr:selected(),i};
    $("photoFiles").value="";$("photoFiles").click()
  }
  function refresh(){
    if($("panel-clips").hidden)return;
    const tr=selected(),edit=tr?.photoEdit,active=enabled(tr);
    if(owner!==tr){
      owner=tr;focusSlot=0;listKey="";
      $("photoBoard").open=!!edit
    }
    $("photoSetup").hidden=!tr;$("photoNeedSong").hidden=!!tr;
    $("photoState").textContent=active?edit.slots.filter(Boolean).length+(edit.slots.filter(Boolean).length===1?" image":" images"):"4 modèles";
    if(!tr)return;
    const slots=edit?.slots||[],mode=edit?.mode||"orbit";
    $("photoOn").checked=!!active;
    $("photoOn").disabled=!slots.some(Boolean);
    $("photoInfo").textContent=styles[mode];
    $("photoPower").value=edit?.power??75;
    $("photoPowerOut").value=$("photoPower").value+" %";
    for(const node of document.querySelectorAll("[data-photo-mode]"))node.setAttribute("aria-pressed",String(node.dataset.photoMode===mode));
    $("photoFill").disabled=!project.images.length;
    const key=JSON.stringify([tr.id,slots,focusSlot,slots.map(id=>files.has(id))]);
    if(key!==listKey){
      listKey=key;
      const grid=$("photoSlots");grid.replaceChildren();
      const n=Math.min(limit,Math.max(4,slots.length+1,focusSlot+1));
      for(let i=0;i<n;i++){
        const id=slots[i],cell=el("div","photo-cell"),button=el("button","",id?"":"+");
        button.type="button";button.dataset.slot=i;button.draggable=!!id;
        button.setAttribute("aria-label","Photo "+(i+1)+(id?" · remplacer":" · ajouter"));
        if(id&&files.has(id)){
          const img=new Image();img.src=assetURL(id);img.alt="";img.draggable=false;button.append(img)
        }
        button.append(el("small","",String(i+1)));
        button.onclick=()=>choose(i);
        function exchange(start,end){
          if(start===end||end<0||end>=n)return;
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
        button.ondragstart=e=>{slotDrag=i;e.dataTransfer.setData("application/x-hime-photo",String(i));e.dataTransfer.effectAllowed="move"};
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
          remove.onclick=()=>{const copy=[...slots];copy[i]=null;focusSlot=i;change(tr,{slots:copy})};
          cell.append(remove)
        }
        grid.append(cell)
      }
    }
    const status=$("photoTiming");
    if(!active){status.textContent=slots.some(Boolean)?"Montage en pause. Tes cases sont conservées.":"";$("photoReturns").replaceChildren();return}
    const {source,cuts,choruses}=plan(tr,project.settings),entry=rhythmFor(tr);
    if(entry&&!entry.curve&&!entry.error){
      status.textContent="Analyse du rythme…";
      if(entry.ready&&!entry.photoNotice){entry.photoNotice=true;entry.ready.then(()=>{if(selected()===tr)refresh()})}
    }else{
      const note={lyrics:"refrains d’après les paroles",audio:"refrains probables d’après le son",beats:"coupes sur le rythme",lines:"coupes sur les paroles",regular:"tempo non détecté, cadence régulière"}[source];
      status.textContent=cuts.length+(cuts.length===1?" plan":" plans")+" · "+note
    }
    const nav=$("photoReturns");nav.replaceChildren();
    for(const section of choruses.slice(0,8)){
      const part=lineup.parts.find(p=>p.track.id===tr.id);if(!part)continue;
      const stamp=el("button","textbtn","Refrain "+timeLabel(section.t/lineup.speed));
      stamp.onclick=()=>seekTo(part.start+section.t,false);nav.append(stamp)
    }
  }
  function bind(){
    for(const b of document.querySelectorAll("[data-photo-mode]"))b.onclick=()=>{
      const tr=selected(),old=tr?.photoEdit?.slots;
      const slots=old?.some(Boolean)?old:project.images.slice(0,limit).map(v=>v.id);
      change(tr,{enabled:true,mode:b.dataset.photoMode,slots})
    };
    $("photoAdd").onclick=()=>{
      const slots=selected()?.photoEdit?.slots||[],gap=slots.findIndex(id=>!id);
      if(gap<0&&slots.length>=limit){notify("Clique sur une case pour remplacer sa photo.");return}
      choose(gap<0?slots.length:gap)
    };
    $("photoFiles").onchange=e=>{if(pending)load(pending.tr,pending.i,e.target.files)};
    $("photoFill").onclick=()=>change(selected(),{enabled:true,slots:project.images.slice(0,limit).map(v=>v.id)});
    $("photoOn").onchange=e=>change(selected(),{enabled:e.target.checked});
    $("photoPower").oninput=e=>{
      const tr=selected();if(!tr)return;
      tr.photoEdit??={mode:"orbit",slots:[],enabled:false};tr.photoEdit.power=e.target.valueAsNumber;
      $("photoPowerOut").value=e.target.value+" %";dirty();previewFrame()
    };
    $("photoBoard").ontoggle=()=>{if($("photoBoard").open)refresh()}
  }
  return {bind,refresh,clean,plan,paint,enabled}
})();
