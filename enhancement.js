"use strict";
// Browser-local media pass. Draw the returned surface immediately. Streaming
// frames share a scratch surface, while stills have a bounded output cache.
const HimeEnhance=(()=>{
  const min=Math.min,max=Math.max,clip=(x,a,b)=>min(b,max(a,x));
  const profiles={
    // denoise, sharpen, contrast, saturation, light, highlights, midtone, edge light
    vivid: [0,1.08,0,0,0,0,0,0],
    clean: [.88,.36,.025,.02,.006,.00,.00,.00],
    detail:[.19,1.22,.082,.04,.000,.00,.00,.00],
    anime: [.48,.64,.020,.06,.035,.20,-.08,.24]
  };
  const make=()=>typeof document!=="undefined"?document.createElement("canvas"):new OffscreenCanvas(1,1);
  function surface(c,w,h){
    if(c.width!==w)c.width=w;
    if(c.height!==h)c.height=h;
    return c
  }
  const sources=new WeakMap(),animations=new WeakMap(),stills=new Set();
  // Share one diagnosis across decoded GIF frames without retaining their bitmaps.
  function animation(img,owner){animations.set(img,owner)}
  let stillPixels=0,probe,input,processor,output,device;
  function size(img){
    const w=img.naturalWidth??img.videoWidth??img.width,h=img.naturalHeight??img.videoHeight??img.height;
    if(!(w>0 && h>0 && Number.isFinite(w+h)) || img.complete===false || img.readyState<2)return null;
    return {w,h,long:max(w,h)}
  }
  function fit({w,h,long},limit){
    const k=limit/long;
    return [max(1,Math.round(w*k)),max(1,Math.round(h*k))]
  }

  // Measure native detail separately from exposure. A thumbnail loses fine
  // grain, and a handful of native crops can all land on the same dark hair.
  function inspect(img,{w,h}){
    const a=min(24,w),b=min(24,h),N=5,W=a*N,H=b*N;
    const c=surface(probe??=make(),W,H),g=c.getContext("2d",{willReadFrequently:true});
    g.clearRect(0,0,W,H);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const x=Math.round((w-a)*(.10+.20*i)),y=Math.round((h-b)*(.10+.20*j));
      g.drawImage(img,x,y,a,b,i*a,j*b,a,b)
    }
    const d=g.getImageData(0,0,W,H).data,p=new Float32Array(W*H);
    for(let i=0;i<p.length;i++)p[i]=.2126*d[4*i]+.7152*d[4*i+1]+.0722*d[4*i+2];
    let detail=0,edges=0,total=0,noise=0,flat=0;
    const residuals=new Float32Array(N*N),counts=new Uint16Array(N*N);
    for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
      const i=y*W+x;
      if(x%a===0||x%a===a-1||y%b===0||y%b===b-1||d[i*4+3]<210)continue;
      const l=p[i-1],r=p[i+1],u=p[i-W],v=p[i+W];
      const grad=max(Math.abs(l-r),Math.abs(u-v)),residual=Math.abs(p[i]-(l+r+u+v)*.25);
      total++;
      if(grad>10){edges++;detail+=min(1,residual/grad)}
      if(grad<14 && max(l,r,u,v)-min(l,r,u,v)<20){
        flat++;noise+=min(residual,15);
        // Ignore inks, paper white and isolated strokes. A high quantile
        // keeps a grainy face visible to the meter even on a black backdrop.
        if(p[i]>12&&p[i]<245&&residual<14){
          const k=Math.floor(y/b)*N+Math.floor(x/a);
          counts[k]++;residuals[k]+=residual
        }
      }
    }
    const patches=Array.from(counts,(n,i)=>n>=a*b*.20?residuals[i]/n:-1).filter(x=>x>=0).sort((a,b)=>a-b);
    const grain=patches.length>=3?patches[Math.floor(.78*patches.length)]:0;
    return {soft:edges>max(8,total*.02) && detail/edges<.108,
      sharp:edges>max(8,total*.02) && detail/edges>.19,
      noisy:flat>max(8,total*.13) && noise/flat>3.7,blank:edges<6 && noise<8,grain}
  }

  // Locked to the original photo. The crop, camera path, transition,
  // playback position and previous shot never participate in metering.
  function meter(img,stats){
    const side=72,c=surface(probe??=make(),side,side),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.clearRect(0,0,side,side);
    ctx.drawImage(img,0,0,side,side);
    const d=ctx.getImageData(0,0,side,side).data,hist=new Float32Array(256);
    let count=0,tone=0,tint=0;
    for(let i=0;i<side*side;i++){
      if(d[i*4+3]<210)continue;
      const r=d[i*4],g=d[i*4+1],b=d[i*4+2];
      const y=Math.round(.2126*r+.7152*g+.0722*b);
      const x=(i%side+.5)/side-.5,v=(Math.floor(i/side)+.5)/side-.43;
      const weight=.22+max(0,1-4*(x*x+v*v));
      hist[y]+=weight;count+=weight;
      if(y>42&&y<213&&max(r,g,b)-min(r,g,b)<35){
        tint+=weight*clip(g-(r+b)*.5,-12,12);
        tone+=weight
      }
    }
    function percentile(q){
      let left=count*q;
      for(let y=0;y<256;y++)if((left-=hist[y])<=0)return y;
      return 255
    }
    // Preserve solid artwork, transparent logos and high-key compositions.
    const top=percentile(.86),floor=percentile(.06),range=top-floor;
    const correction=count>side*side*.12?smooth(12,48,range)*smooth(18,55,top):0;
    const lift=correction*(1-smooth(88,209,top))*1.56;
    const cast=tone>count*.18?clip((tint/tone-2)*.045,0,.32)*correction:0;
    const grain=stats.noisy?1:smooth(.05,1.13,stats.grain);
    return {lift,cast,grain}
  }

  function plan(img,s,outputLong,live,workLong,balance){
    const dims=size(img);
    if(!dims)return null;
    const mode=s?.enhanceMode||"off";
    const strength=clip(Number(s?.enhanceAmount??70),0,100)/100;
    const label=dims.w+" × "+dims.h;
    if(!strength || !["auto","clean","anime","detail","vivid"].includes(mode))return {label,off:true};
    const target=clip(Math.round(Number(outputLong)||dims.long),2,4096);
    const video=img.videoWidth!=null,canvas=typeof img.getContext==="function";
    const src=img.currentSrc||img.src||"";
    const sequence=animations.get(img);
    const dynamic=!!sequence || (typeof ImageBitmap!=="undefined" && img instanceof ImageBitmap) || video || canvas || (typeof src==="string" && (/^data:image\/gif;/i.test(src) ||
      (src.length<4096 && /\.gif(?:[?#]|$)/i.test(src))));
    let entry=sources.get(sequence||img);
    const stamp=video?img.currentTime:canvas?(typeof performance!=="undefined"?performance.now()/1000:0):0;
    if(!entry || entry.w!==dims.w || entry.h!==dims.h || entry.src!==src ||
        (dynamic && (canvas || entry.stats.blank) && Math.abs(entry.stamp-stamp)>.8)){
      const stats=inspect(img,dims);
      entry={...dims,src,stamp,stats};sources.set(sequence||img,entry)
    }
    const {soft,sharp,noisy}=entry.stats;
    const ratio=target/dims.long;
    // Auto on moving footage keeps the fixed clean/detail path. A first
    // frame (often black) must not set the exposure for a whole movie.
    const auto=mode==="auto"&&!dynamic?(entry.meter??=meter(img,entry.stats)):null;
    const manual=clip(Number(balance)||0,-100,100)/100;
    const adaptive=auto&&(auto.lift>.03||auto.grain>.025||manual);
    if(mode==="auto" && !adaptive && !noisy && (!soft || ratio<.65) && (ratio<1.17 || (sharp && ratio<1.45)))
      return {label,keep:true};
    const style=adaptive?"vivid":mode==="auto"?(noisy?"clean":"detail"):mode;
    const length=min(live?min(1440,workLong||1440):4096,target),[width,height]=fit(dims,length);
    const gain=strength*(mode==="auto"?(sharp?.65:soft?1:.86):1);
    // Keep detail and exposure independent. A very dark yet sharp photo
    // needs light, not a second sharpening pass. Manual tint takes priority.
    const grade=adaptive?min(1.38,strength*max(.001,auto.lift)):gain;
    const color=adaptive?strength*max(.64,min(1,auto.lift)):gain;
    const tint=adaptive?(manual||auto.cast):style==="vivid"?manual:0;
    const denoise=adaptive?min(.95,strength*(.98*auto.grain+.16*auto.lift)):
      style==="vivid"?clip(Number(s.enhanceDenoise)||0,0,100)/100:0;
    return {entry,label,width,height,length,style,gain,grade,color,dynamic,live,ratio,noise:noisy,tint,denoise,adaptive:!!adaptive,
      key:style+"/"+tint+"/"+gain+"/"+length+"/"+!!live+"/"+denoise+"/"+grade+"/"+color}
  }

  // A single pass samples a 2×2 source cell and four axial neighbours.
  // Interpolate across the smoother diagonal and sharpen within local bounds.
  // All interpolation is premultiplied, with colour grading in straight RGB.
  const vertex=`
    attribute vec2 point;
    varying highp vec2 uv;
    void main(){
      gl_Position=vec4(point,0.,1.);
      uv=vec2(.5+.5*point.x,.5-.5*point.y);
    }`;
  const fragment=`
    precision highp float;
    varying highp vec2 uv;
    uniform sampler2D source;
    uniform vec2 texel;
    uniform vec4 adjust;
    uniform vec4 light;
    uniform vec2 mixLevel;
    uniform vec4 vivid;
    uniform bool protectInk;
    const vec3 Y=vec3(.2126,.7152,.0722);
    vec3 axial(vec2 q,vec3 base){
      vec4 c=texture2D(source,q);
      return c.rgb+(1.-c.a)*base;
    }
    float weight(vec3 a,vec3 b){
      vec3 d=a-b;
      return 1./(1.+70.*dot(d,d));
    }
    // A compact bilateral kernel with zero contribution from dissimilar
    // colours. Comparing RGB also protects equal-luminance coloured lines.
    vec4 similar(vec3 col,vec3 sampleRGB){
      vec3 d=sampleRGB-col;
      float w=1.-smoothstep(3.*100./65025.,3.*900./65025.,dot(d,d));
      return vec4(sampleRGB*w,w);
    }
    void main(){
      vec2 p=uv/texel-.5;
      vec2 f=fract(p),xy=(floor(p)+.5)*texel;
      vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
      vec4 a=texture2D(source,xy),b=texture2D(source,xy+dx);
      vec4 c=texture2D(source,xy+dy),d=texture2D(source,xy+texel);
      vec4 base=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
      float alpha=base.a;
      if(alpha<.001){gl_FragColor=vec4(0.);return;}
      float ad=abs(dot(a.rgb-d.rgb,Y)),bc=abs(dot(b.rgb-c.rgb,Y));
      float choose=clamp((bc-ad)*3.,-1.,1.);
      float offset=choose>0.?min(f.x*(1.-f.y),f.y*(1.-f.x)):min(f.x*f.y,(1.-f.x)*(1.-f.y));
      float coverage=min(min(a.a,b.a),min(c.a,d.a));
      vec3 col=(base.rgb+mixLevel.y*coverage*offset*choose*(a.rgb+d.rgb-b.rgb-c.rgb))/alpha;
      vec3 l=axial(uv-dx,col),r=axial(uv+dx,col),u=axial(uv-dy,col),v=axial(uv+dy,col);
      vec3 lo=min(col,min(min(l,r),min(u,v))),hi=max(col,max(max(l,r),max(u,v)));
      vec4 ww=vec4(weight(col,l),weight(col,r),weight(col,u),weight(col,v));
      vec3 smoothRGB=(col+ww.x*l+ww.y*r+ww.z*u+ww.w*v)/(1.+dot(ww,vec4(1.)));
      float diff=dot(col-(l+r+u+v)*.25,Y);
      // The wider ring brings back soft edges after resampling. Limit the
      // correction to the immediate neighbours to avoid light/dark halos.
      vec3 filtered=col;
      if(adjust.y>1.){
        vec3 L=axial(uv-2.*dx,col),R=axial(uv+2.*dx,col),U=axial(uv-2.*dy,col),V=axial(uv+2.*dy,col);
        diff=mix(diff,dot(col-(L+R+U+V)*.25,Y),.58);
        if(vivid.z>0.){
          vec4 sum=vec4(col,1.)+.83*(similar(col,l)+similar(col,r)+similar(col,u)+similar(col,v));
          sum+=.68*(similar(col,axial(uv-dx-dy,col))+similar(col,axial(uv-dx+dy,col))+
                    similar(col,axial(uv+dx-dy,col))+similar(col,axial(uv+dx+dy,col)));
          sum+=.48*(similar(col,L)+similar(col,R)+similar(col,U)+similar(col,V));
          filtered=sum.rgb/sum.a;
        }
      }
      float span=dot(hi-lo,Y),edge=smoothstep(.025,.20,span);
      float gain=mixLevel.x;
      vec3 rgb=mix(col,smoothRGB,adjust.x*gain*(1.-.85*edge));
      float lift=diff*adjust.y*gain*edge*(1.-.65*span);
      if(vivid.z>0.){
        rgb=mix(rgb,filtered,vivid.z);
        lift*=mix(1.,.72*smoothstep(.08,.30,span),vivid.z);
      }
      rgb=clamp(rgb+lift,lo,hi);
      float y=dot(rgb,Y);
      rgb=mix(vec3(y),rgb,1.+gain*adjust.w);
      float tone=light.x+light.y*y*y*(1.-y)+light.z*y*(1.-y)+light.w*max(0.,diff)*edge*(1.-y);
      rgb+=gain*(tone+(y-.5)*adjust.z);
      if(vivid.x>0.){
        // Fixed tone curve (no per-frame histogram or brightness pumping).
        // Keep a reserve at both ends and increase only muted chroma.
        gain=vivid.x;
        float k=y*(1.-y);
        float level=y+gain*k*(3.28*k-.06);
        float chroma=max(rgb.r,max(rgb.g,rgb.b))-min(rgb.r,min(rgb.g,rgb.b));
        float mute=1.-smoothstep(.035,.43,chroma);
        float skin=smoothstep(.0,.08,rgb.r-rgb.g)*smoothstep(.0,.07,rgb.g-rgb.b);
        vec3 hue=(rgb-vec3(y))*(1.+vivid.w*.60*mute*(1.-.7*skin));
        hue+=vec3(.143,-.048,.054)*vivid.y*vivid.w*mute*smoothstep(.08,.38,y)*(1.-smoothstep(.65,.97,y));
        // Limit chroma as a group rather than clipping individual primaries.
        float upper=max(.00001,max(hue.r,max(hue.g,hue.b)));
        float lower=max(.00001,-min(hue.r,min(hue.g,hue.b)));
        rgb=vec3(level)+hue*min(1.,min((1.-level)/upper,level/lower));
      }
      // Denoising must not wash a pure black stroke into a dark fill.
      float sourceY=dot(col,Y);
      if(protectInk && (sourceY<.0001 || sourceY>.9999))rgb=col;
      gl_FragColor=vec4(clamp(rgb,0.,1.)*alpha,alpha);
    }`;
  function initGPU(){
    const c=make(),gl=c.getContext("webgl",{alpha:true,premultipliedAlpha:true,antialias:false,
      depth:false,stencil:false,preserveDrawingBuffer:false});
    if(!gl || typeof gl.createShader!=="function")return null;
    const program=gl.createProgram();
    function attach(type,code){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,code);gl.compileShader(shader);
      gl.attachShader(program,shader);gl.deleteShader(shader)
    }
    attach(gl.VERTEX_SHADER,vertex);attach(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null}
    gl.useProgram(program);
    const pos=gl.getAttribLocation(program,"point");
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
    const tex=gl.createTexture(),T=gl.TEXTURE_2D;
    gl.bindTexture(T,tex);
    for(const edge of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(T,edge,gl.CLAMP_TO_EDGE);
    for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(T,filter,gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    const loc=name=>gl.getUniformLocation(program,name);
    const step=loc("texel"),adjust=loc("adjust"),light=loc("light"),amount=loc("mixLevel"),vivid=loc("vivid");
    const protectInk=loc("protectInk");
    const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return function draw(img,p){
      if(gl.isContextLost())return null;
      surface(c,p.width,p.height);
      if(gl.drawingBufferWidth!==p.width || gl.drawingBufferHeight!==p.height)return null;
      let {w,h,long}=p.entry;
      // Minify before applying a one-texel kernel, otherwise large originals
      // alias badly into small previews and can exceed the texture limit.
      if(long>limit || long>p.length*1.35){
        [w,h]=fit(p.entry,min(limit,p.length));
        img=copy(img,input??=make(),w,h)
      }
      gl.viewport(0,0,p.width,p.height);
      const q=profiles[p.style];
      gl.uniform1i(protectInk,p.adaptive?1:0);
      gl.uniform4f(vivid,p.style==="vivid"?p.grade:0,p.tint,p.denoise,p.color);
      gl.uniform2f(step,1/w,1/h);gl.uniform4f(adjust,q[0],q[1],q[2],q[3]);
      gl.uniform4f(light,q[4],q[5],q[6],q[7]);
      gl.uniform2f(amount,p.gain,p.gain*clip(p.length/long-1,0,1)*.86);
      gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
      gl.drawArrays(gl.TRIANGLES,0,3);
      return c
    }
  }
  function copy(img,c,w,h){
    const g=surface(c,w,h).getContext("2d");
    g.clearRect(0,0,w,h);
    g.imageSmoothingEnabled=(img.naturalWidth||img.videoWidth||img.width)!==w || (img.naturalHeight||img.videoHeight||img.height)!==h;
    g.imageSmoothingQuality="high";
    g.drawImage(img,0,0,w,h);
    return c
  }

  // Mirror the shader on Canvas-only devices. Values stay in floating
  // point until the final write into ImageData.
  function smooth(a,b,t){
    const u=clip((t-a)/(b-a),0,1);
    return u*u*(3-2*u)
  }
  function vividPixel(d,n,y,p,r=d[n]/255,green=d[n+1]/255,b=d[n+2]/255){
    const g=p.color,tint=p.tint;
    const k=y*(1-y),level=y+p.grade*k*(3.28*k-.06);
    const mute=1-smooth(.035,.43,max(r,green,b)-min(r,green,b));
    const skin=smooth(0,.08,r-green)*smooth(0,.07,green-b);
    const saturation=1+g*.60*mute*(1-.7*skin);
    const shift=tint*g*mute*smooth(.08,.38,y)*(1-smooth(.65,.97,y));
    const mid=.2126*r+.7152*green+.0722*b;
    const R=(r-mid)*saturation+.143*shift,G=(green-mid)*saturation-.048*shift,B=(b-mid)*saturation+.054*shift;
    const limit=min(1,(1-level)/max(.00001,R,G,B),level/max(.00001,-R,-G,-B));
    d[n]=255*(level+R*limit);
    d[n+1]=255*(level+G*limit);
    d[n+2]=255*(level+B*limit)
  }

  // Match the shader's 13 samples. During real-time playback without WebGL
  // keep only the inner 3×3 square. The same source pixel always anchors
  // the range test, so the result is independent of seeks and frame order.
  const tapX=[-1,1,0,0,-1,-1,1,1,-2,2,0,0],tapY=[0,0,-1,1,-1,1,-1,1,0,0,-2,2];
  function cleanVivid(d,src,n,x,y,w,h,p,sharp=0,live=false){
    const r=src[n],g=src[n+1],b=src[n+2];
    let dr=0,dg=0,db=0,total=1;
    for(let i=0;i<(live?8:12);i++){
      const k=4*(clip(y+tapY[i],0,h-1)*w+clip(x+tapX[i],0,w-1));
      const alpha=src[k+3]/255;
      const u=(src[k]-r)*alpha,v=(src[k+1]-g)*alpha,z=(src[k+2]-b)*alpha;
      const weight=(i<4?.83:i<8?.68:.48)*(1-smooth(300,2700,u*u+v*v+z*z));
      total+=weight;dr+=weight*u;dg+=weight*v;db+=weight*z
    }
    const m=p.denoise/total,R=r+m*dr,G=g+m*dg,B=b+m*db;
    const luma=(.2126*R+.7152*G+.0722*B+sharp)/255;
    vividPixel(d,n,luma,p,R/255,G/255,B/255)
  }

  // CPU fallback for devices without WebGL. Bound per-frame work at source
  // resolution, then let Canvas perform the last high-quality resize.
  function cpu(img,p){
    const q=profiles[p.style],g=p.gain;
    const native=min(p.entry.long,p.length);
    const [w,h]=fit(p.entry,native);
    // Never force an expensive full-size readback on every playback frame.
    if(p.realtime && p.dynamic && w*h>65000){
      if(p.style==="vivid"){
        const c=copy(img,processor??=make(),w,h),ctx=c.getContext("2d");
        const frame=ctx.getImageData(0,0,w,h),d=frame.data;
        if(p.denoise){
          const src=new Uint8ClampedArray(d);
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const n=4*(y*w+x);
            if(src[n+3])cleanVivid(d,src,n,x,y,w,h,p,0,true)
          }
        }else for(let n=0;n<d.length;n+=4)if(d[n+3])vividPixel(d,n,(.2126*d[n]+.7152*d[n+1]+.0722*d[n+2])/255,p);
        ctx.putImageData(frame,0,0);
        return w===p.width&&h===p.height?c:copy(c,output??=make(),p.width,p.height)
      }
      const o=surface(output??=make(),p.width,p.height),dest=o.getContext("2d");
      dest.save();
      try{
        dest.filter="contrast("+(1+q[2]*g)+") saturate("+(1+q[3]*g)+") brightness("+(1+q[4]*g)+")";
        return copy(img,o,p.width,p.height)
      }finally{dest.restore()}
    }
    const c=copy(img,processor??=make(),w,h),ctx=c.getContext("2d");
    const pixels=ctx.getImageData(0,0,w,h),d=pixels.data;
    const src=new Uint8ClampedArray(d),luma=new Float32Array(w*h);
    for(let i=0;i<luma.length;i++){
      const n=i*4;
      luma[i]=.2126*src[n]+.7152*src[n+1]+.0722*src[n+2]
    }
    const offsets=[-1,1,-w,w],wide=q[1]>1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x,n=i*4;
      if(!src[n+3])continue;
      const center=luma[i];
      if(p.adaptive&&(center===0||center===255))continue;
      let total=1,r=src[n],green=src[n+1],b=src[n+2],low=center,high=center,detail=0;
      for(let j=0;j<4;j++){
        if((!x && !j)||(x===w-1 && j===1)||(!y && j===2)||(y===h-1 && j===3))continue;
        const k=i+offsets[j],a=src[k*4+3]/255;
        const diff=(center-luma[k])*a,weight=a/(1+.0032*diff*diff);
        r+=src[4*k]*weight;green+=src[4*k+1]*weight;b+=src[4*k+2]*weight;
        total+=weight;detail+=diff*.25;
        low=min(low,center-diff);high=max(high,center-diff)
      }
      if(wide&&x>=2&&x<w-2&&y>=2&&y<h-2){
        let ring=0;
        for(let j=0;j<4;j++){
          const k=i+2*offsets[j];
          ring+=(center-luma[k])*(src[k*4+3]/255)*.25
        }
        detail+=.58*(ring-detail)
      }
      const span=(high-low)/255,ramp=clip((span-.025)/.175,0,1),edge=ramp*ramp*(3-2*ramp);
      const mix=g*q[0]*(1-.85*edge),v=center/255;
      const sharp=clip(g*q[1]*detail*edge*(1-.65*span),low-center,high-center);
      if(p.style==="vivid"){
        if(p.denoise)cleanVivid(d,src,n,x,y,w,h,p,sharp*(1-p.denoise*(1-.72*smooth(.08,.30,span))));
        else vividPixel(d,n,(center+sharp)/255,p);
        continue
      }
      const lift=g*((center-127.5)*q[2]+255*(q[4]+q[5]*v*v*(1-v)+q[6]*v*(1-v))+q[7]*max(0,detail)*edge*(1-v));
      const sat=q[3]*g;
      d[n]=src[n]+(r/total-src[n])*mix+sharp+lift+(src[n]-center)*sat;
      d[n+1]=src[n+1]+(green/total-src[n+1])*mix+sharp+lift+(src[n+1]-center)*sat;
      d[n+2]=src[n+2]+(b/total-src[n+2])*mix+sharp+lift+(src[n+2]-center)*sat
    }
    ctx.putImageData(pixels,0,0);
    return w===p.width && h===p.height?c:copy(c,output??=make(),p.width,p.height)
  }

  function enhance(img,settings,outputLong,live=false,workLong,realtime=live,balance=0){
    if(!img)return img;
    try{
      const p=plan(img,settings,outputLong,live,workLong,balance);
      if(!p?.style)return img;
      const old=p.entry.cached;
      if(!p.dynamic && old?.canvas && old.key===p.key){
        stills.delete(old);stills.add(old);
        return old.canvas
      }
      if(device===undefined){
        try{device=initGPU()}catch{device=null}
      }
      let frame;
      if(device)try{frame=device(img,p)}catch{frame=null}
      if(!frame){p.realtime=realtime;frame=cpu(img,p)}
      if(p.dynamic)return frame;
      // Stills a gallery might revisit share a small pixel budget, independent
      // of the number of files imported or the length of an animated GIF.
      if(old?.canvas){stills.delete(old);stillPixels-=old.pixels;old.canvas=null}
      const cache={canvas:copy(frame,make(),p.width,p.height),pixels:p.width*p.height,key:p.key};
      p.entry.cached=cache;
      stills.add(cache);stillPixels+=cache.pixels;
      // An export may need both sides of a high-resolution dissolve. Evicting
      // either would repeatedly reprocess both images on every single frame.
      // A carousel can composite four different portraits in one frame.
      // Keep that working set whenever it fits the output memory budget.
      while(stills.size>2 && (stills.size>4 || stillPixels>(live?10000000:20000000))){
        const oldest=stills.values().next().value;
        stills.delete(oldest);stillPixels-=oldest.pixels;oldest.canvas=null
      }
      return cache.canvas
    }catch{
      // Cross-origin pixels and closed bitmaps are not readable. Discard
      // tainted scratch canvases so the next local file can still be analysed.
      probe=input=processor=output=null;
      return img
    }
  }
  function describe(img,settings,outputLong,balance=0){
    if(!img)return "Ajoute une image ou une vidéo.";
    try{
      const p=plan(img,settings,outputLong,false,undefined,balance);
      if(!p)return "En attente de l’image.";
      if(p.off)return p.label+" · Original";
      if(p.keep)return p.label+" · Original conservé";
      const effect=p.adaptive?["Auto",p.grade>.05?"ombres éclaircies":"",p.denoise>.05?"grain réduit":"",p.tint?"teinte ajustée":""].filter(Boolean).join(" · "):{vivid:"Couleurs rehaussées",clean:"Bruit atténué",anime:"Contours renforcés",detail:"Détails affinés"}[p.style];
      return p.label+" · "+effect+(p.ratio>1.05?" · Agrandissement ×"+p.ratio.toFixed(1).replace(".",",")+" à l’export":"")
    }catch{probe=null;return "Analyse indisponible. Original conservé."}
  }
  // Sample the identical source region before and after the media pass,
  // before the shared GPU surface can be reused by the next picture.
  function compare(canvas,source,after,x,y){
    const a=size(source),b=size(after);
    if(!a||!b)return false;
    const w=canvas.width/2,h=canvas.height;
    const dw=min(.8,100/a.w,.8*w*a.h/(h*a.w)),dh=dw*h*a.w/(w*a.h);
    const left=clip(x-dw/2,0,1-dw),top=clip(y-dh/2,0,1-dh);
    const ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,w*2,h);
    ctx.drawImage(source,left*a.w,top*a.h,dw*a.w,dh*a.h,0,0,w,h);
    ctx.drawImage(after,left*b.w,top*b.h,dw*b.w,dh*b.h,w,0,w,h);
    return true
  }
  return {enhance,describe,animation,compare}
})();
