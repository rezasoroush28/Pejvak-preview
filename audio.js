// All musical positions are counted in eighth notes from one audio-clock origin.
Pejvak.createScore = function ({onNote,onCue,onState}) {
  const scale=[0,3,5,7,10]
  const score=[[0,3],[19,1],[24,2],[15,2],[5,3],[12,2],[19,3],
    [3,2],[15,1],[22,2],[19,3],[7,3],[17,1],[15,2],[12,2]]
  const {bpm,master}=Pejvak.sound, tick=30/bpm
  const length=score.reduce((sum,n)=>sum+n[1],0)
  const Context=window.AudioContext||window.webkitAudioContext
  const notes=new Map()
  let offset=0
  for(const [pitch,duration] of score){notes.set(offset,pitch);offset+=duration}
  let ctx,bus,epoch=0,next=0,timer,frame,closed=false,active=true
  let muted=false,available=!!Context,playing=false,pending=null
  let queue=[]
  const voices=new Set()
  try{muted=localStorage.getItem('pejvakSound')==='off'}catch{}
  const time=()=>ctx.currentTime
  function tone(pitch,when){
    if(!playing||voices.size>=96)return
    const hz=55*2**(pitch/12),band=Math.floor(pitch/12)
    ;[1,.38,.16,.07].forEach((power,i)=>{
      const osc=ctx.createOscillator(),gain=ctx.createGain()
      osc.frequency.value=hz*(i+1)
      gain.gain.setValueAtTime(0,when)
      gain.gain.linearRampToValueAtTime(power*[.44,.26,.16][band],when+.016)
      const end=when+(4-band)/(1+i*.6)
      gain.gain.exponentialRampToValueAtTime(.0001,end)
      osc.connect(gain).connect(bus)
      voices.add(osc)
      osc.onended=()=>{voices.delete(osc);osc.disconnect();gain.disconnect()}
      osc.start(when);osc.stop(end+.02)
    })
  }
  function deliver(){
    if(!playing)return
    const now=time()
    while(queue.length&&queue[0].at<=now+.006){
      const {at,n,pitch}=queue.shift()
      if(now-at>.16)continue
      if(pitch!==undefined)onNote(pitch)
      const cue=Pejvak.cues[n%length]
      if(cue)onCue(cue,Math.floor(n/length),at)
    }
    if(queue.length)frame=requestAnimationFrame(deliver)
  }
  function schedule(){
    if(!playing)return
    const now=time()
    if(epoch+next*tick<now-.06)next=Math.ceil((now-epoch)/tick)
    while(epoch+next*tick<=now+.105){
      const at=Math.max(now,epoch+next*tick),pitch=notes.get(next%length)
      if(pitch!==undefined)tone(pitch,at)
      if(pitch!==undefined||Pejvak.cues[next%length])queue.push({at,n:next,pitch})
      next++
    }
    if(queue.length){cancelAnimationFrame(frame);deliver()}
    timer=setTimeout(schedule,Math.max(20,(epoch+next*tick-time()-.085)*1000))
  }
  function stop(){
    playing=false
    clearTimeout(timer);cancelAnimationFrame(frame);queue=[]
    for(const osc of voices){try{osc.stop()}catch{}}
    voices.clear()
  }
  function sync(force=false){
    if(closed)return
    const ready=!!(active&&!muted&&ctx&&ctx.state==='running')
    if(force||ready!==playing){
      stop()
      // Idle is solid ink. Only scheduled playback or a direct gesture creates pigment.
      if(ready){
        playing=true
        epoch=time()+.025;next=0
        if(pending!==null){tone(pending,time()+.004);pending=null}
        schedule()
      }
    }
    onState({playing,muted,available})
  }
  function unlock(){
    if(closed||muted||!active||!available)return
    try{
      if(!ctx){
        ctx=new Context({latencyHint:'interactive'})
        bus=ctx.createGain();bus.gain.value=master
        bus.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
        ctx.onstatechange=()=>sync()
      }
      if(ctx.state!=='running')ctx.resume().then(()=>sync(),()=>{pending=null;sync()})
      sync()
    }catch{available=false;pending=null;sync()}
  }
  function tap(x,y){
    if(!active||muted||closed||!available)return
    const pitch=12*Math.min(2,Math.max(0,Math.floor((1-y)*3)))+scale[Math.min(4,Math.max(0,Math.floor(x*5)))]
    if(playing&&ctx.state==='running'){tone(pitch,time()+.003);return}
    pending=pitch
    unlock()
  }
  // A fast tab return can arrive before Firefox finishes suspending.
  function suspend(){
    ctx?.suspend().then(()=>{
      if(!closed&&active&&!muted&&ctx.state==='suspended')unlock()
    },()=>sync())
  }
  function toggle(){
    muted=playing
    try{localStorage.setItem('pejvakSound',muted?'off':'on')}catch{}
    if(muted){pending=null;sync();suspend()}
    else unlock()
  }
  function visible(value){
    if(closed||active===value)return
    active=value;pending=null
    if(!active){sync(true);suspend()}
    else{sync(true);unlock()}
  }
  function destroy(){
    closed=true;stop();pending=null
    if(ctx){ctx.onstatechange=null;ctx.close().catch(()=>{})}
  }
  sync(true);unlock()
  return {tap,toggle,visible,destroy}
}
