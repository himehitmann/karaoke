"use strict";
// One request owns its models and its cache. Never retain the lyrics after
// translation, and never switch from the device to a network service on error.
const HimeTranslate=(()=>{
  const local=()=>typeof Translator!=="undefined" && typeof Translator?.create==="function";
  const clean=text=>typeof text==="string"?text.normalize("NFC").replace(/\s+/gu," ").trim():"";
  function code(tag){
    if(typeof tag!=="string"||!/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(tag))return "";
    const lang=tag.split(/[-_]/,1)[0].toLowerCase();
    return ["und","mul","zxx"].includes(lang)?"":lang
  }
  function check(signal){
    if(signal?.aborted)throw Object.assign(Error("Traduction annulée."),{name:"AbortError"})
  }
  function report(options,phase,message,done=0,total=1){
    const {source="",target="",signal,onProgress}=options;
    check(signal);
    onProgress?.({phase,source,target,done,total,percent:Math.round(100*done/total),message});
    check(signal)
  }
  function monitor(options,label){
    return m=>m.addEventListener("downloadprogress",event=>{
      if(options.signal?.aborted||!Number.isFinite(event.loaded))return;
      const percent=Math.round(100*Math.max(0,Math.min(1,event.loaded/(event.total||1))));
      report(options,"download","Téléchargement "+label+" · "+percent+" %",percent,100)
    })
  }
  const lexicon=Object.entries({
    en:"i me you he she we they your my our am are is the and it this with for on in to all love never want when that cannot don can will tonight do",
    fr:"je tu il elle nous vous mes mon ton tes ta les le la des une dans pour avec est que de ce en pas sur ai ma aime veut veux suis sans et toi moi fait se un encore ici cette tout",
    es:"yo tú el los las una pero que eres para con por como del soy estoy mi muy amor quiero tengo cuando día en la noche no todo donde hay corazón",
    it:"io gli che nel per con mio mia sono sei non una della delle nella questo amore voglio sempre come quando il notte tu ti piu più",
    de:"ich du und der die das mit für von mein dich ist wir nicht bist auf den ein eine mich liebe heute immer zu dein kann in",
    pt:"eu você uma meu minha não que por para com dos das sou seu seus como está é da do coração quero te amo no na quando",
    nl:"ik jij je wij het de een van dat niet met voor zijn mijn jou maar ben in op",
    tr:"ben sen bir bu için ve ne seni benim çok değil gibi yok de var onu beni her daha",
    pl:"ja ty mój moja miłość kocham cię nie jego na jest się ze dla jak gdy żeby już wszystko niebo jesteś mnie",
    id:"aku kamu dia kita di dari juga yang untuk dan kau dengan tak ingin pernah hatiku cinta lagi selalu dalam ini itu",
    vi:"anh em tôi và là tình người không cho khi một lần có yêu lòng nhớ vẫn đến của chúng ta đêm những vì trong",
    sv:"jag du vi har för att som och dig mig inte till din min är med nu kan när vill älskar av",
    ro:"eu tu el ea îmi ești sunt este să și cu te în doar că din meu mea pentru care îți vreau mai tine iubesc",
    cs:"já ty mi se je to že už když jsme jsi pro chci ale v na tě láska tebe mě jako mám jsem",
    da:"jeg du vi har for at som og dig mig ikke til din min er med nu kan når vil elsker af",
    fi:"minä sinä mä sä mun sun ja en ei on kun niin se kaikki jo vain aina mitä että nyt olet rakastan",
    ru:"мне меня я не люблю ты тебя мы это как где без для что когда все только если так она",
    uk:"мене тобі любиш люблю ти ми для це як коли тебе мені що так вже тільки"
  }).map(([lang,words])=>[lang,words.split(" ")]);
  // An isolated name, an interjection or a single borrowed word is insufficient.
  // Count distinct words so a repeated chorus does not decide the language.
  function guess(text){
    const letters=text.match(/\p{L}/gu)?.length||0;
    const count=re=>text.match(re)?.length||0;
    if(letters<3)return "";
    const kana=count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu),han=count(/\p{Script=Han}/gu);
    if((kana>=2||kana===1&&han>=2) && kana+han>=letters*.46)return "ja";
    if(count(/\p{Script=Hangul}/gu)>=letters*.46)return "ko";
    if(!kana && han>=letters*.6)return "zh";
    if(count(/\p{Script=Thai}/gu)>=letters*.7)return "th";
    if(count(/\p{Script=Greek}/gu)>=letters*.7)return "el";
    if(count(/\p{Script=Hebrew}/gu)>=letters*.7)return "he";
    if(count(/\p{Script=Arabic}/gu)>=letters*.7 && !/[پچژگکیٹڑں]/u.test(text))return "ar";
    if(count(/\p{Script=Devanagari}/gu)>=letters*.7 && /[हैूतम]/u.test(text))return "hi";
    if(count(/\p{Script=Cyrillic}/gu)>=letters*.7){
      if(/[їєґ]/iu.test(text))return "uk";
      if(/[ыэёъ]/iu.test(text))return "ru"
    }
    const tokens=new Set(text.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]);
    const rank=lexicon.map(([lang,words])=>{
      let n=0;
      for(const token of words)if(tokens.has(token))n++;
      return {lang,n}
    }).sort((a,b)=>b.n-a.n);
    return rank[0].n>=3 && rank[0].n-rank[1].n>=2?rank[0].lang:""
  }
  function excerpt(lines){
    const unique=new Set();
    let remaining=2400;
    for(const line of lines){
      if(!remaining)break;
      if(typeof line!=="string")continue;
      const text=clean(line.slice(0,remaining));
      if(!text||unique.has(text))continue;
      unique.add(text);remaining=Math.max(0,remaining-text.length-1)
    }
    return [...unique].join("\n")
  }
  function suggest(lines){return guess(excerpt(lines))}
  async function detect(lines,options={}){
    const {signal}=options;
    check(signal);
    const sample=excerpt(lines);
    if(!sample || !/\p{L}/u.test(sample))return "";
    report(options,"detect","Détection de la langue…");
    const fallback=guess(sample);
    if(fallback && options.engine==="mymemory")return fallback;
    if(typeof LanguageDetector!=="undefined" && LanguageDetector?.create){
      let detector;
      try{
        const state=await LanguageDetector.availability?.();
        check(signal);
        if(fallback && (state==="downloadable"||state==="downloading"))return fallback;
        if(state!=="unavailable"){
          detector=await LanguageDetector.create({signal,monitor:monitor(options,"du détecteur de langue")});
          check(signal);
          const [top,next]=await detector.detect(sample,{signal});
          check(signal);
          const lang=code(top?.detectedLanguage);
          if(lang && top.confidence>=.65 && top.confidence-(next?.confidence||0)>=.2)return lang
        }
      }catch{check(signal)}
      finally{detector?.destroy?.()}
    }
    return fallback
  }
  const pair=(sourceLanguage,targetLanguage)=>({sourceLanguage,targetLanguage});
  async function device(lines,options){
    const {source,target,signal}=options;
    if(!local())throw Error("La traduction locale est indisponible ici. Essaie Chrome sur ordinateur ou ajoute tes propres sous-titres.");
    const models=[];
    const supported=async p=>(await Translator.availability?.(p))!=="unavailable";
    try{
      let route=[pair(source,target)];
      const direct=await supported(route[0]);
      check(signal);
      if(!direct){
        if(source==="en"||target==="en")throw Error("Cette paire de langues est indisponible sur cet appareil.");
        route=[pair(source,"en"),pair("en",target)];
        if(!(await Promise.all(route.map(supported))).every(Boolean))throw Error("Cette paire de langues est indisponible sur cet appareil.");
        check(signal)
      }
      const path=route.length===1?"":" via l’anglais";
      report(options,"translate","Préparation de la traduction"+path+"…",0,lines.size);
      // Start both downloads in the same activation, then release every model
      // even if its partner could not be created.
      const results=await Promise.allSettled(route.map(async p=>{
        const label=p.sourceLanguage.toUpperCase()+" → "+p.targetLanguage.toUpperCase();
        return Translator.create({...p,signal,monitor:monitor(options,label)})
      }));
      for(const result of results)if(result.status==="fulfilled")models.push(result.value);
      check(signal);
      const failure=results.find(r=>r.status==="rejected");
      if(failure)throw failure.reason;
      let done=0;
      for(const line of lines.keys()){
        let text=line;
        for(const translator of models){
          check(signal);
          text=clean(await translator.translate(text,{signal}));
          check(signal);
          if(!text)throw Error("Une phrase n’a pas pu être traduite. Vérifie le texte puis réessaie.")
        }
        lines.set(line,text);
        report(options,"translate","Traduction"+path+" · "+(++done)+" / "+lines.size,done,lines.size)
      }
    }catch(error){
      check(signal);
      if(error?.name==="Error")throw error;
      if(error?.name==="NotSupportedError")throw Error("Cette paire de langues est indisponible sur cet appareil.");
      if(error?.name==="NotAllowedError")throw Error("Relance la traduction pour autoriser le téléchargement des langues.");
      if(error?.name==="QuotaExceededError")throw Error("Une phrase est trop longue pour le traducteur. Sépare-la en deux lignes.");
      throw Error("Traduction locale impossible. Vérifie la connexion pour le premier téléchargement et l’espace disponible.")
    }finally{
      for(const translator of models)translator.destroy?.()
    }
  }

  // MyMemory accepts a single segment of at most 500 UTF-8 bytes per GET.
  // Break long lines on a word when possible, never in the middle of a code point.
  function segments(text,encoder){
    if(encoder.encode(text).length<=500)return [text];
    const parts=[];
    let part="",bytes=0;
    for(const c of text){
      const size=encoder.encode(c).length;
      if(bytes+size>500){
        const at=part.lastIndexOf(" ");
        if(at>=part.length*.5){
          parts.push(part.slice(0,at));part=part.slice(at+1)
        }else{parts.push(part);part=""}
        bytes=encoder.encode(part).length
      }
      if(!part&&c===" ")continue;
      part+=c;bytes+=size
    }
    if(part)parts.push(part);
    return parts
  }
  function decode(text){
    const named={amp:"&",lt:"<",gt:">",apos:"'",quot:'"',nbsp:" "};
    return text.replace(/&(amp|lt|gt|apos|quot|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});/gi,(raw,name)=>{
      if(name[0]!=="#")return named[name.toLowerCase()];
      const n=Number(name.slice(1).replace(/^x/i,"0x"));
      return n>0 && n<=0x10ffff && !(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):raw
    })
  }
  async function remote(text,{signal,source,target}){
    check(signal);
    const request=new AbortController(),cancel=()=>request.abort();
    signal?.addEventListener("abort",cancel,{once:true});
    const timer=setTimeout(cancel,15000);
    try{
      const query=new URLSearchParams({q:text,langpair:source+"|"+target});
      let response,data;
      try{
        response=await fetch("https://api.mymemory.translated.net/get?"+query,{
          signal:request.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error"
        });
        if(response.ok)data=await response.json()
      }catch{
        check(signal);
        throw Error(request.signal.aborted?"MyMemory met trop de temps à répondre. Réessaie plus tard.":"MyMemory est inaccessible. Vérifie ta connexion.")
      }
      check(signal);
      const value=clean(data?.responseData?.translatedText);
      const status=Number(data?.responseStatus||response.status);
      if(status===429 || data?.quotaFinished===true || /^MYMEMORY WARNING/i.test(value))
        throw Error("Limite MyMemory atteinte. Réessaie plus tard ou utilise la traduction locale.");
      if(!response.ok||status!==200||!value||/^INVALID LANGUAGE PAIR/i.test(value))
        throw Error("MyMemory n’a pas pu traduire cette phrase. Vérifie les langues ou essaie la traduction locale.");
      const out=clean(decode(value));
      if(!out)throw Error("MyMemory a renvoyé une traduction vide.");
      return out
    }finally{
      clearTimeout(timer);
      signal?.removeEventListener("abort",cancel)
    }
  }
  async function myMemory(lines,options){
    let size=0,done=0;
    for(const text of lines.keys()){
      size+=[...text].length;
      if(size>5000)throw Error("Ce texte dépasse les 5 000 caractères par jour de MyMemory. Utilise la traduction locale.")
    }
    const encoder=new TextEncoder();
    const joiner=["ja","zh","th"].includes(options.target)?"":" ";
    report(options,"translate","Traduction MyMemory…",0,lines.size);
    for(const line of lines.keys()){
      const parts=[];
      for(const text of segments(line,encoder))parts.push(await remote(text,options));
      lines.set(line,parts.join(joiner));
      report(options,"translate","Traduction MyMemory · "+(++done)+" / "+lines.size,done,lines.size)
    }
  }
  async function translate(lines,{source="auto",target="fr",engine="local",signal,onProgress}={}){
    check(signal);
    if(!["local","mymemory"].includes(engine))throw Error("Choisis un moteur de traduction.");
    const rows=lines.map(clean),unique=new Map();
    for(const text of rows)if(/\p{L}/u.test(text))unique.set(text,"");
    if(!unique.size)return rows;
    target=code(target);
    if(!target)throw Error("Choisis une langue de traduction.");
    source=!source||source==="auto"?await detect(rows,{engine,target,signal,onProgress}):code(source);
    check(signal);
    if(!source)throw Error("Langue incertaine. Indique la langue des paroles.");
    if(source===target)throw Error("Les paroles sont déjà dans cette langue. Vérifie la langue d’origine ou change la traduction.");
    const options={source,target,signal,onProgress};
    if(engine==="mymemory")await myMemory(unique,options);
    else await device(unique,options);
    check(signal);
    return rows.map(text=>unique.get(text)??text)
  }
  return {local,suggest,detect,translate}
})();
