// A deliberately small reader for the LRCLIB Lyricsfile 1.0 block layout.
// No YAML evaluation, reference expansion, dynamic property names or imports.
// Invalid files leave the LRC untouched. Invalid words affect only their line.
const HimeLyricsfile=(()=>{
  // The text painter expects one interval per printed token (including
  // contractions), independently of the catalog's own whitespace splitting.
  const word=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]\p{M}*|[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Devanagari}\p{N}][\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Devanagari}\p{N}\p{M}]*(?:['’′ʻ][\p{L}\p{N}\p{M}]+)*|\p{L}\p{M}*/gu;
  const canonical=s=>s.normalize("NFC").replace(/[’′ʻ]/gu,"'").replace(/\s+/gu," ").trim();
  const letters=s=>s.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu,"");
  const millis=s=>/^\d{1,10}$/.test(s)?Number(s):NaN;

  function scalar(value){
    if(value.startsWith("'"))return /^'(?:[^']|'')*'$/u.test(value)?value.slice(1,-1).replace(/''/g,"'"):null;
    if(value.startsWith('"')){
      try{
        const text=JSON.parse(value);
        return typeof text==="string"&&!/[\x00-\x1f]/u.test(text)?text:null
      }catch{return null}
    }
    return /^(?:[!&*|>{\[]|---|\.\.\.)/u.test(value)?null:value
  }
  function parse(input){
    if(typeof input!=="string"||!input||input.length>1000000||/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(input))return null;
    const source=input.replace(/^\uFEFF/,"").split(/\r\n?|\n/);
    if(source.length>60000)return null;
    const rows=[],root=new Set(),meta=new Set();
    let section="",language="",duration=Infinity,base=null,child=null,row=null,item=null,wordCount=0;
    for(let i=0;i<source.length;i++){
      const raw=source[i];
      if(raw.length>4096)return null;
      const line=raw.trimEnd();
      if(!line||/^ *#/u.test(line))continue;
      if(section==="plain"&&line.startsWith(" "))continue;
      if(line==="---"&&!root.size)continue;
      const m=line.match(/^( *)(- )?([a-zA-Z_][\w-]*):(?: +(.*))?$/u);
      if(!m)return null;
      const depth=m[1].length,dash=!!m[2],key=m[3];
      let value=m[4]||"";
      // Catalog serializers can wrap a long line or an album name. Only
      // fold deeper scalar continuations, never a following list or field.
      if(key==="text"||section==="metadata"&&["title","album","artist"].includes(key)){
        const pad=" ".repeat(depth+(dash?4:2));
        while(i+1<source.length&&source[i+1].startsWith(pad)){
          value+=" "+source[++i].trim();
          if(value.length>4096)return null
        }
      }
      if(depth===0&&!dash){
        if(root.has(key))return null;
        root.add(key);section=key;
        if(key==="version"){if(scalar(value)!=="1.0")return null}
        else if(key==="metadata"||key==="lines"){if(value)return null}
        else if(key==="plain"){if(!/^[|>][-+]?$/.test(value)&&scalar(value)==null)return null}
        else return null;
        continue
      }
      if(section==="metadata"){
        if(dash||depth!==2||meta.has(key))return null;
        meta.add(key);
        if(key==="language"){
          const text=scalar(value)||"";
          if(/^[a-z]{2}(?:[-_][a-z]{2,4})?$/i.test(text))language=text.slice(0,2).toLowerCase()
        }else if(key==="duration_ms"){
          duration=millis(value)/1000;
          if(!(duration>0))return null
        }else if(key==="instrumental"&&value!=="false")return null;
        continue
      }
      if(section!=="lines")return null;
      if(dash){
        if(base===null){if(depth!==0&&depth!==2)return null;base=depth}
        if(depth===base){
          if(rows.length>=2000)return null;
          row={words:[]};rows.push(row);child=null;item=row
        }else{
          if(!row?.list||(depth!==base+2&&depth!==base+4)||(child!=null&&depth!==child))return null;
          if(++wordCount>16000||row.words.length>=256)return null;
          child=depth;item={};row.words.push(item)
        }
      }else if(row&&depth===base+2)item=row;
      else if(!row||child===null||depth!==child+2||item===row)return null;
      if(key==="words"&&item===row){
        if(row.list!==undefined)return null;
        row.list=value==="";if(value&&value!=="[]")row.invalid=true;
        continue
      }
      if(key==="text"){
        if(item.text!==undefined)row.invalid=true;
        item.text=scalar(value)
      }else if(key==="start_ms"||key==="end_ms"){
        const k=key==="start_ms"?"start":"end";
        if(item[k]!==undefined)row.invalid=true;
        item[k]=millis(value)
      }else row.invalid=true
    }
    if(!root.has("version")||!rows.length)return null;
    return {rows,language,duration}
  }

  function timed(row,cue,limit){
    const words=row.words,from=cue.t;
    // LRC tags may have been rounded or truncated to centiseconds. Do not
    // use that tolerance for millisecond-to-millisecond comparisons.
    const msEnd=row.end??words.at(-1)?.end;
    if(row.invalid||!words.length||!Number.isFinite(row.start)||!Number.isFinite(msEnd)||
      Math.abs(row.start/1000-from)>.010001||msEnd/1000>limit+.010001)return null;
    const end=Math.min(limit,msEnd/1000);
    if(!(end>from))return null;
    const text=cue.text.trim(),tokens=Array.from(text.matchAll(word));
    const result=[];
    let k=0;
    for(const [j,token] of tokens.entries()){
      // Multiple entries ("do", "n't") can form one printed word. A single
      // timestamp for multiple printed words cannot provide reliable timing.
      const expected=letters(token[0]),first=words[k];
      if(!first||!expected)return null;
      let matched=0,last;
      while(matched<expected.length){
        const w=words[k++];
        if(!w||typeof w.text!=="string"||!Number.isFinite(w.start)||w.start<row.start)return null;
        const key=letters(w.text),next=words[k]?.start??msEnd;
        if(!key||!expected.startsWith(key,matched))return null;
        matched+=key.length;
        last=w.end??next;
        if(!(last>w.start&&last<=next&&last<=msEnd))return null
      }
      const t=Math.max(from,first.start/1000),e=Math.min(end,last/1000);
      if(!(e>t)||result.at(-1)?.e>t)return null;
      // Preserve the LRC's parentheses, apostrophes and punctuation exactly.
      const left=j?tokens[j-1].index+tokens[j-1][0].length:0;
      const right=tokens[j+1]?.index??text.length;
      const before=text.slice(left,token.index),after=text.slice(token.index+token[0].length,right);
      const prefix=j?before.match(/\s(\S*)$/u)?.[1]||"":before;
      const suffix=j+1<tokens.length?after.match(/^\S*/u)[0]:after;
      result.push({text:prefix+token[0]+suffix,t,e})
    }
    return k===words.length&&result.length?{words:result,end}:null
  }
  function read(lyricsfile,cues,duration=Infinity){
    if(!Array.isArray(cues)||!cues.length||cues.length>4000||
      !(duration===Infinity||Number.isFinite(duration)&&duration>0))return null;
    const data=parse(lyricsfile);
    if(!data)return null;
    const words=Array(cues.length).fill(null),ends=Array(cues.length).fill(null);
    const rows=data.rows.filter(r=>r.words.length||typeof r.text!=="string"||r.text.trim());
    let at=0,accepted=0;
    for(const [i,c] of cues.entries()){
      if(!Number.isFinite(c?.t)||c.t<0||typeof c.text!=="string"||c.text.length>4096||
        (c.e!=null&&!Number.isFinite(c.e))||(i&&c.t<cues[i-1].t))return null;
      if(!c.text.trim())continue;
      const source=rows[at++];
      if(!source)return null;
      if(typeof source.text!=="string"||canonical(source.text)!==canonical(c.text))continue;
      const limit=Math.min(duration,data.duration,cues[i+1]?.t??Infinity,c.e??Infinity);
      const line=timed(source,c,limit);
      if(line){words[i]=line.words;ends[i]=line.end;accepted++}
    }
    if(at!==rows.length||!accepted)return null;
    return {wordCues:words,language:data.language,ends}
  }
  return {read}
})();
