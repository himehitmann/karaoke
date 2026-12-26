// Lecture SRT / WebVTT et adaptation mono par similarité de forme d’onde.
// Temps en millisecondes entières jusqu’à la frontière de l’API.
globalThis.HimeDub = (() => {
  "use strict";
  const fail=(line,message)=>{throw Error("Ligne "+line+" · "+message)};
  const clock=/^(?:(\d{1,3}):)?(\d{2}):(\d{2})[,.](\d{3})$/;
  function millis(stamp,line) {
    const m=stamp.match(clock);
    if(!m || +m[2]>59 || +m[3]>59) fail(line,"Horodatage invalide. Utilise 00:01:02,350 ou 01:02.350.");
    return ((+(m[1]||0)*60 + +m[2])*60 + +m[3])*1000 + +m[4];
  }
  function settings(value,line) {
    const seen=new Set();
    for(const option of value.trim().split(/\s+/)){
      const m=option.match(/^(align|line|position|size|vertical|region):(.+)$/);
      if(!m || seen.has(m[1])) fail(line,"Paramètre de sous-titre inconnu ou répété.");
      seen.add(m[1]);
      const [,key,v]=m;
      const percent=s=>/^(?:\d{1,2}(?:\.\d+)?|100(?:\.0+)?)%$/.test(s);
      const [x,y]=v.split(",");
      const aligned=/^[^,]+(?:,[^,]+)?$/.test(v);
      const valid={
        align:/^(start|center|middle|end|left|right)$/.test(v),
        vertical:/^(lr|rl)$/.test(v),
        size:percent(v),
        line:aligned && (percent(x)||/^(auto|-?\d+)$/.test(x)) && (!y||/^(start|center|end)$/.test(y)),
        position:aligned && percent(x) && (!y||/^(line-left|line-right|center|auto|start|end)$/.test(y)),
        region:v.length<=128
      };
      if(!valid[key])fail(line,"Paramètre de sous-titre incorrect.");
    }
  }
  const entities={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",lrm:"\u200e",rlm:"\u200f"};
  function spoken(lines,start,end) {
    let previous=start;
    const words=lines.map(({s,line})=>{
      const plain=s.replace(/<([^<>\n]*)>/g,(_,tag)=>{
        if(/^\d+:/.test(tag)){
          const t=millis(tag,line);
          if(t<=previous || t>=end) fail(line,"Le repère interne doit progresser à l’intérieur de la réplique.");
          previous=t;
          return "";
        }
        if(/^br\s*\/?$/i.test(tag))return " ";
        if(/^\/?(?:i|b|u|s|ruby|rt|c|v|lang|font)(?:\.[^\s.<>]+)*(?:\s+[^<>]+)?$/i.test(tag))return "";
        fail(line,"Balise de texte non reconnue. Garde le texte ou utilise &lt; et &gt;.");
      }).replace(/\{\\an[1-9]\}/g,"");
      return plain.replace(/&(amp|lt|gt|quot|apos|nbsp|lrm|rlm|#[0-9]+|#x[\da-fA-F]+);/g,(_,name)=>{
        if(name[0]!=="#")return entities[name];
        const cp=name[1]==="x"?parseInt(name.slice(2),16):Number(name.slice(1));
        if(!Number.isInteger(cp)||cp<32||cp>0x10ffff||(cp>=0xd800&&cp<=0xdfff))
          fail(line,"Caractère codé invalide.");
        return String.fromCodePoint(cp);
      });
    }).join(" ").replace(/\s+/gu," ").trim();
    return words;
  }
  function parse(text, onCue) {
    if(typeof text!=="string"||text.length>1000000) throw Error("Sous-titres attendus, jusqu’à 1 000 000 de caractères.");
    if(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(text)) throw Error("Enregistre les sous-titres au format texte UTF-8.");
    const lines=text.replace(/^\ufeff/,"").split(/\r\n?|\n/);
    if(lines.length>60000) throw Error("Découpe le fichier en parties de 60 000 lignes maximum.");
    let i=0,previousEnd=0,vtt=false;
    const cues=[];
    while(i<lines.length){
      const block=[];
      while(i<lines.length){
        const raw=lines[i++];
        if(raw.length>4096)fail(i,"Ligne de plus de 4 096 caractères.");
        const s=raw.trim();
        if(!s)break;
        block.push({s,line:i});
      }
      if(!block.length)continue;
      const first=block[0];
      if(!cues.length&&!vtt&&/^WEBVTT(?:\s|$)/.test(first.s)){
        vtt=true;
        for(const row of block){
          if(row.s.includes("-->"))fail(row.line,"Sépare l’en-tête WEBVTT du premier repère par une ligne vide.");
          if(/^X-TIMESTAMP-MAP\b/i.test(row.s))fail(row.line,"Convertis les temps de diffusion en temps locaux avant l’import.");
          if(row!==first&&!/^(?:Kind|Language|Region):\s*\S/i.test(row.s))
            fail(row.line,"Métadonnée WEBVTT inconnue. Vérifie la ligne vide après l’en-tête.");
        }
        continue;
      }
      if(vtt&&/^(?:NOTE(?:\s.*)?|STYLE|REGION)$/.test(first.s)){
        if(block.some(row=>row.s.includes("-->")))fail(first.line,"Sépare les métadonnées et les répliques par une ligne vide.");
        continue;
      }
      const index=first.s.includes("-->")?0:1;
      if(index===1&&!vtt&&!/^\d+$/.test(first.s))fail(first.line,"Numéro SRT ou horodatage attendu.");
      const mark=block[index],m=mark?.s.match(/^([\d:,.]+)\s*-->\s*([\d:,.]+)(?:\s+(.+))?$/);
      if(!m)fail(mark?.line||first.line,"Repère manquant ou invalide. Utilise début --> fin.");
      const t=millis(m[1],mark.line),e=millis(m[2],mark.line);
      if(m[3])settings(m[3],mark.line);
      if(e<=t)fail(mark.line,"La fin doit suivre le début.");
      if(t<previousEnd)fail(mark.line,"Chevauchement ou repères dans le désordre. Corrige les horaires.");
      if(e>10800000)fail(mark.line,"Le doublage ne peut pas dépasser 3 heures.");
      if(e-t>60000)fail(mark.line,"Découpe chaque réplique en passages de 60 secondes maximum.");
      if(cues.length>=10000)fail(mark.line,"Découpe le fichier en parties de 10 000 répliques maximum.");
      const payload=block.slice(index+1);
      const unexpected=payload.find(row=>row.s.includes("-->"));
      if(unexpected)fail(unexpected.line,"Sépare les répliques par une ligne vide.");
      const phrase=spoken(payload,t,e);
      if(!/[\p{L}\p{N}]/u.test(phrase))fail(mark.line,"Cette réplique ne contient aucun texte à lire.");
      if(phrase.length>600)fail(mark.line,"Découpe cette réplique en passages de 600 caractères maximum.");
      cues.push({t:t/1000,e:e/1000,text:phrase});
      if(typeof onCue==="function")onCue(cues.length,first.line);
      previousEnd=e;
    }
    if(!cues.length)throw Error("Aucune réplique trouvée dans ces sous-titres SRT ou VTT.");
    return cues;
  }

  // WSOLA. Les deux extrémités restent ancrées à leurs échantillons d’origine.
  // Chaque grain est copié à sa fréquence native. Seul l’écart entre grains
  // varie. Le recalage est borné pour éviter de sauter une consonne entière.
  function compress(x,frames,rate) {
    const result=new Float32Array(frames);
    const overlap=Math.round(rate*.018),hop=Math.round(rate*.022);
    const count=Math.max(2,Math.min(Math.floor((frames-overlap)/overlap),Math.round((frames-overlap)/hop)));
    const cut=x.length-frames,search=Math.round(rate*.011);
    const maxCut=Math.max(overlap-1,Math.ceil(cut/(count-1)));
    const at=i=>Math.round(i*(frames-overlap)/count);
    const stride=Math.max(1,Math.round(rate/8000));
    const ramp=new Float32Array(overlap);
    for(let i=0;i<overlap;i++)ramp[i]=.5-.5*Math.cos(Math.PI*i/(overlap-1));
    result.set(x.subarray(0,at(1)+overlap));
    let offset=0;
    for(let grain=1;grain<count;grain++){
      const start=at(grain),end=at(grain+1)+overlap;
      const ideal=Math.round(grain*cut/(count-1));
      const lo=Math.max(offset,ideal-search,cut-(count-grain-1)*maxCut);
      const hi=Math.min(offset+maxCut,ideal+search,cut);
      let best=lo,bestScore=-Infinity;
      function score(shift,step){
        let ab=0,power=0;
        for(let i=0;i<overlap;i+=step){
          const a=result[start+i],b=x[start+i+shift];
          ab+=a*b;
          power+=a*a+b*b;
        }
        const drift=(shift-ideal)/search;
        const quality=2*ab/(power+1e-18)-.08*drift*drift;
        if(quality>bestScore){bestScore=quality;best=shift}
      }
      if(hi>lo){
        for(let j=lo;j<=hi;j+=stride)score(j,stride);
        score(hi,stride);
        if(stride>1){
          const approx=best;
          bestScore=-Infinity;
          for(let j=Math.max(lo,approx-stride);j<=Math.min(hi,approx+stride);j++)score(j,1);
        }
      }
      offset=best;
      for(let j=0;j<overlap;j++){
        const k=start+j;
        result[k]=result[k]*(1-ramp[j])+x[k+offset]*ramp[j];
      }
      result.set(x.subarray(start+overlap+offset,end+offset),start+overlap);
    }
    return result;
  }

  function fit(samples,frames,rate=24000) {
    if(!(samples instanceof Float32Array)||!samples.length) throw Error("Échantillons audio mono Float32 requis.");
    if(!Number.isInteger(rate)||rate<8000||rate>96000)throw Error("Fréquence audio attendue entre 8 et 96 kHz.");
    if(!Number.isInteger(frames)||frames<=0||frames>60*rate)throw Error("La fenêtre de doublage doit durer au maximum 60 secondes.");
    if(samples.length>120*rate)throw Error("Découpe la prise audio en parties de deux minutes maximum.");
    let peak=0;
    for(let i=0;i<samples.length;i++){
      const amplitude=Math.abs(samples[i]);
      if(!Number.isFinite(amplitude))throw Error("Échantillon audio invalide dans cette réplique.");
      peak=Math.max(peak,amplitude);
    }
    if(!peak)return new Float32Array(frames);
    if(samples.length<=frames){
      const out=new Float32Array(frames);
      out.set(samples);
      return out;
    }
    // Limiter la coupe à l’extrême bord silencieux. Conserver les respirations,
    // les pauses internes et, lorsque possible, 12 ms autour de la prise.
    const threshold=Math.min(peak*.0005,.0001);
    let begin=0,end=samples.length;
    while(end>0&&Math.abs(samples[end-1])<=threshold)end--;
    while(begin<end&&Math.abs(samples[begin])<=threshold)begin++;
    const active=end-begin;
    if(active<=frames){
      const start=Math.max(0,end-frames);
      return samples.slice(start,start+frames);
    }
    if(active>frames*1.35 || frames<rate*.08){
      throw Error("Réplique trop longue pour ce repère. Raccourcis le texte, augmente la vitesse ou prolonge sa durée.");
    }
    const margin=Math.min(Math.round(rate*.012),Math.floor((frames*1.35-active)/2));
    return compress(samples.subarray(Math.max(0,begin-margin),Math.min(samples.length,end+margin)),frames,rate);
  }
  return Object.freeze({parse,fit});
})();
