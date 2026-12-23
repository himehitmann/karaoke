// Stereo headphone effects, computed after playback rate changes and fades.
// Each output has a direct path, a little of the other channel, and an
// early reflection. The direct signal is never delayed. Both export paths
// and both players share the same gains, time base and reflection times.
const HimeSpatial=(()=>{
  const delays=[.0103,.0177];
  const bounded=(n,lo,hi,fallback)=>Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):fallback;
  function settings(s={}){
    return {
      spatialMode:["room","orbit"].includes(s.spatialMode)?s.spatialMode:"off",
      spatialDepth:Math.round(bounded(s.spatialDepth,0,100,75)),
      spatialPeriod:Math.round(bounded(s.spatialPeriod,4,30,12))
    }
  }
  const enabled=s=>(s?.spatialMode==="room"||s?.spatialMode==="orbit") && s.spatialDepth!==0;
  // Excerpts start at their original media position. A full mix follows one
  // continuous orbit across the playlist, including overlapping tracks.
  const seconds=(seq,t)=>(t-(seq.excerpt?seq.parts[0].start:0))/(seq.speed||1);
  function gains(s,t){
    const d=s.spatialDepth/100,dry=1-d;
    if(!enabled(s))return [1,0,0,1,0,0];
    if(s.spatialMode==="room"){
      // Slight mid/side widening plus asymmetric first reflections. Mono
      // sources also gain width without relying on phase inversion.
      const direct=dry+.78*d,cross=-.07*d,room=.15*d;
      return [direct,cross,room,direct,cross,room]
    }
    const phase=t*2*Math.PI/s.spatialPeriod;
    const position=.92*Math.sin(phase),back=.5-.5*Math.cos(phase);
    const level=.63*d*(1-.18*back),echo=d*(.09+.085*back);
    const left=level*Math.sqrt(1-position),right=level*Math.sqrt(1+position);
    // Fold a portion of the opposite channel toward the travelling source
    // so hard-panned instruments can still be heard on the far side.
    return [dry+.75*left,.25*left,echo,dry+.75*right,.25*right,echo]
  }

  // Bounded memory for WebCodecs, independent of the source length. Interpolate
  // directivity over fixed blocks on the output sample clock. Reusing the
  // delay lines across encoder chunks avoids clicks once per second.
  function offline(seq,options,rate){
    const s=settings(options);
    if(!enabled(s))return null;
    const origin=seconds(seq,0),block=128;
    const [left,right]=delays.map(t=>new Float32Array(Math.round(t*rate)));
    let l=0,r=0,expected=0;
    const fixed=s.spatialMode==="room"?gains(s,0):null;
    const weights=new Float64Array(6);
    return function process(data,first,count){
      if(first!==expected){
        // A non-contiguous request must not leak the previous excerpt.
        left.fill(0);right.fill(0);l=r=0
      }
      expected=first+count;
      for(let j=0;j<count;){
        const index=Math.floor((first+j)/block)*block;
        const stop=Math.min(count,index+block-first);
        const a=fixed||gains(s,origin+index/rate),b=fixed||gains(s,origin+(index+block)/rate);
        for(;j<stop;j++){
          const f=(first+j-index)/block;
          for(let k=0;k<6;k++)weights[k]=a[k]+(b[k]-a[k])*f;
          const x=data[j],y=data[j+count];
          data[j]=x*weights[0]+y*weights[1]+left[l]*weights[2];
          data[j+count]=y*weights[3]+x*weights[4]+right[r]*weights[5];
          left[l]=y;right[r]=x;
          if(++l===left.length)l=0;
          if(++r===right.length)r=0
        }
      }
    }
  }

  // Real-time graph for monitor and MediaRecorder. Upmix mono before
  // splitting, otherwise ChannelSplitter would silence its right side.
  function live(ctx,destination){
    const input=ctx.createGain(),split=ctx.createChannelSplitter(2),join=ctx.createChannelMerger(2);
    input.channelCount=2;input.channelCountMode="explicit";input.channelInterpretation="speakers";
    input.connect(split);
    const controls=[],nodes=[input,split,join];
    for(let side=0;side<2;side++){
      const reflection=ctx.createDelay(.05);
      nodes.push(reflection);
      reflection.delayTime.value=Math.round(delays[side]*ctx.sampleRate)/ctx.sampleRate;
      split.connect(reflection,1-side);
      for(let j=0;j<3;j++){
        const gain=ctx.createGain();nodes.push(gain);
        if(j===2)reflection.connect(gain);else split.connect(gain,j===0?side:1-side);
        gain.gain.value=j===0?1:0;
        controls.push(gain.gain);
        gain.connect(join,0,side)
      }
    }
    join.connect(destination);
    let s=null,scheduled=0,zero=0;
    function schedule(values,time,immediate=false){
      controls.forEach((g,i)=>{
        if(immediate)g.setValueAtTime(values[i],time);
        else g.linearRampToValueAtTime(values[i],time)
      })
    }
    function update(t,options,seek=false){
      const now=ctx.currentTime;
      const changed=!s||s.spatialMode!==options.spatialMode||s.spatialDepth!==options.spatialDepth||
        s.spatialPeriod!==options.spatialPeriod;
      if(changed)s=settings(options);
      const moving=enabled(s)&&s.spatialMode==="orbit";
      if(!changed&&!seek&&!moving)return;
      if(considerReset()){
        for(const g of controls){
          const from=g.value;
          g.cancelScheduledValues(now);
          g.setValueAtTime(from,now)
        }
        zero=now-t;
        scheduled=now+(seek?0:.018);
        schedule(gains(s,scheduled-zero),scheduled,seek)
      }
      // Schedule ahead of the renderer. Do not rely on video frame cadence
      // to avoid zipper noise when a frame is dropped.
      if(moving&&scheduled<now+.09){
        while(scheduled<now+.24){
          scheduled+=.04;
          schedule(gains(s,scheduled-zero),scheduled)
        }
      }
      function considerReset(){return changed||seek||scheduled<now||Math.abs(now-t-zero)>.04}
    }
    return {input,update,dispose(){for(const node of nodes)node.disconnect()}}
  }
  return {settings,enabled,seconds,gains,offline,live}
})();
