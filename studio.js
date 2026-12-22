;(()=>{
  const studio=document.getElementById('studio')
  if(!studio)return
  const piano=document.body.dataset.instrument==='piano'
  const get=id=>document.getElementById(id)
  const board=get('board'),chord=get('chord'),status=get('status')
  const shortcuts=piano?'AWSEDFTGYHUJK':'123456'
  // Each position is a fret number, from the high E to the low E.
  const tuning=[64,59,55,50,45,40]
  const shapes={open:'000000',Em:'000220',Am:'012200',C:'010233',G:'300023'}
  let frets=shapes.Em
  const pitch=i=>piano?60+i:tuning[i]+Number(frets[i])
  const names=['دو','دو دیز','رِ','رِ دیز','می','فا','فا دیز','سُل','سُل دیز','لا','لا دیز','سی']
  const noteName=midi=>midi===72?'دوی زیرتر':names[midi%12]
  const number=n=>n.toLocaleString('fa-IR')
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const tempo=get('tempo'),meter=studio.querySelectorAll('.meter span')
  const paths=[],waves=new Map()
  if(!piano){
    for(let i=0;i<tuning.length;i++){
      const row=document.createElement('div')
      row.className='string-row'
      row.style.setProperty('--gauge',`${1.4+i*.58}px`)
      row.innerHTML=`<svg aria-hidden="true" viewBox="0 0 100 50" preserveAspectRatio="none"><path d="M0 25H100"/></svg>
        <button data-note="${i}" aria-keyshortcuts="${i+1}"><span><small>${number(i+1)}</small><bdi></bdi></span></button>`
      paths.push(row.querySelector('path'))
      for(let fret=3;fret>0;fret--){
        const cell=document.createElement('button')
        cell.dataset.fret=fret
        cell.setAttribute('aria-label',`سیم ${number(i+1)}، فرت ${number(fret)}، ${noteName(tuning[i]+fret)}`)
        cell.addEventListener('click',()=>{
          if(mode==='demo'||mode==='replay')stop()
          frets=frets.slice(0,i)+(Number(frets[i])===fret?0:fret)+frets.slice(i+1)
          displayShape(frets)
          hit(i)
        })
        row.append(cell)
      }
      board.append(row)
    }
  }
  const keys=[...board.querySelectorAll('button[data-note]')]
  function displayShape(shape){
    for(const button of chord.children)button.setAttribute('aria-pressed',String(shapes[button.dataset.shape]===shape))
    keys.forEach((key,i)=>{
      const name=noteName(tuning[i]+Number(shape[i]))
      key.querySelector('bdi').textContent=name
      key.setAttribute('aria-label',`سیم ${number(i+1)}، ${name}، ${shape[i]==='0'?'آزاد':'فرت '+number(+shape[i])}`)
      for(const cell of key.parentElement.querySelectorAll('[data-fret]')){
        cell.setAttribute('aria-pressed',String(cell.dataset.fret===shape[i]))
      }
    })
  }
  function vibrate(key,delay){
    if(motion.matches)return
    cancelAnimationFrame(waves.get(key))
    const start=performance.now()+delay*1000
    function draw(now){
      const t=now-start
      if(t>=500||motion.matches){
        paths[key].setAttribute('d','M0 25H100');waves.delete(key);return
      }
      const offset=t<0?0:19*Math.exp(-t/132)*Math.cos(t*.086)
      paths[key].setAttribute('d',`M0 25 Q35 ${25+offset} 100 25`)
      waves.set(key,requestAnimationFrame(draw))
    }
    waves.set(key,requestAnimationFrame(draw))
  }
  const Context=window.AudioContext||window.webkitAudioContext
  const voices=new Set(),strings=new Map(),lights=new Map(),pointers=new Map()
  let ctx,bus,muted=false,available=!!Context,session=0
  let mode='',timer,elapsed,take=[],started,round,index,answer,beats
  try{muted=localStorage.getItem('pejvakSound')==='off'}catch{}

  function say(text){
    status.textContent=text+(!muted&&!available?' (صدا در دسترس نیست.)':'')
  }
  function soundLabel(){
    get('mute').textContent=muted?'روشن کردن صدا':'قطع صدا'
    get('mute').setAttribute('aria-pressed',String(muted))
  }
  soundLabel()
  get('replay').disabled=true

  // Only a musical gesture may create or resume the audio graph.
  function unlock(){
    if(muted||!available)return
    try{
      if(!ctx){
        ctx=new Context({latencyHint:'interactive'})
        bus=ctx.createGain()
        bus.gain.value=.46
        let out=bus
        if(!piano){
          for(const [frequency,gain] of [[104,3],[205,5],[390,2]]){
            const body=ctx.createBiquadFilter()
            body.type='peaking';body.frequency.value=frequency
            body.Q.value=3;body.gain.value=gain
            out=out.connect(body)
          }
        }
        out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
      }
      if(ctx.state!=='running')return ctx.resume().catch(()=>{available=false})
    }catch{available=false}
  }

  // A picked string: comb-shaped excitation, then a lossy fractional delay.
  function pluck(midi,hz){
    if(strings.has(midi))return strings.get(midi)
    const rate=ctx.sampleRate,period=rate/hz-.5,delay=Math.floor(period)
    const fraction=period-delay,pick=Math.round(delay*.18)
    const buffer=ctx.createBuffer(1,rate*3,rate),data=buffer.getChannelData(0)
    const noise=Float32Array.from({length:delay},()=>Math.random()-.5)
    for(let i=0;i<delay;i++){
      const phase=2*Math.PI*i/delay
      data[i]=.34*(noise[i]-noise[(i+pick)%delay])+.26*Math.sin(phase)+.13*Math.sin(2*phase)
    }
    const loss=Math.exp(-2.5/hz)
    let last=0
    for(let i=delay;i<data.length;i++){
      const j=i-delay,sample=data[j]*(1-fraction)+(j?data[j-1]*fraction:0)
      data[i]=(last+sample)*.5*loss
      last=sample
    }
    strings.set(midi,buffer)
    return buffer
  }
  function silence(voice,at){
    if(voice.at>=at)voice.gain.gain.setValueAtTime(0,voice.at)
    else voice.gain.gain.setTargetAtTime(0,at,.008)
    for(const source of voice.sources)source.stop(at+.045)
    voices.delete(voice)
  }
  function play(note,at){
    if(muted||!available||ctx?.state!=='running')return
    const {key,midi,level=1}=note,hz=440*2**((midi-69)/12)
    for(const voice of voices)if(voice.key===key)silence(voice,at)
    const gain=ctx.createGain(),sources=[]
    gain.gain.value=level;gain.connect(bus)
    if(note.click){
      const tick=ctx.createOscillator()
      tick.frequency.value=note.accent?1420:950
      gain.gain.setValueAtTime(.26,at)
      gain.gain.exponentialRampToValueAtTime(.0001,at+.05)
      tick.connect(gain);tick.start(at);tick.stop(at+.055);sources.push(tick)
    }else if(piano){
      // Stretched partials, a slightly detuned unison and a short hammer attack.
      const partials=[[1,.31,3.7],[.999,.19,3.1],[2,.21,2.1],[3,.12,1.45],
        [4,.075,.88],[5,.04,.56],[7,.028,.26],[10,.02,.09],[13,.014,.046]]
      for(const [n,power,decay] of partials){
        const osc=ctx.createOscillator(),env=ctx.createGain()
        osc.frequency.value=hz*n*Math.sqrt(1+.00024*n*n)
        const end=at+decay*(1.2-hz/1400)
        env.gain.setValueAtTime(0,at)
        env.gain.linearRampToValueAtTime(power,at+.005)
        env.gain.exponentialRampToValueAtTime(power*.33,at+(end-at)*.13)
        env.gain.exponentialRampToValueAtTime(.0001,end)
        osc.connect(env).connect(gain)
        osc.start(at);osc.stop(end)
        sources.push(osc)
      }
    }else{
      const source=ctx.createBufferSource()
      source.buffer=pluck(midi,hz)
      source.connect(gain);source.start(at)
      sources.push(source)
    }
    const voice={key,at,gain,sources}
    voices.add(voice)
    sources[0].onended=()=>{voices.delete(voice);gain.disconnect()}
  }
  function light(key,delay=0){
    if(!piano)vibrate(key,delay)
    clearTimeout(lights.get(key))
    keys[key].classList.add('active')
    lights.set(key,setTimeout(()=>{
      keys[key].classList.remove('active');lights.delete(key)
    },motion.matches?230:165))
  }

  const actions=['demo','game','record','replay']
  const labels=actions.map(id=>get(id).textContent)
  function setMode(value){
    if(!piano){
      tempo.disabled=value==='game'
      if(mode==='replay')displayShape(frets)
      for(const dot of meter)dot.className=''
    }
    mode=value
    actions.forEach((id,i)=>{
      get(id).textContent=id===mode?(id==='record'?'پایان ضبط':id==='game'?'پایان بازی':'توقف پخش'):labels[i]
      get(id).setAttribute('aria-pressed',String(id===mode))
    })
    get('replay').disabled=!take.length||mode==='record'
  }
  function stop(message){
    session++
    clearTimeout(timer);pointers.clear()
    if(mode==='record')take.sort((a,b)=>a.t-b.t)
    for(const voice of voices)silence(voice,ctx.currentTime)
    for(const [key,t] of lights){clearTimeout(t);keys[key].classList.remove('active')}
    lights.clear()
    for(const [key,frame] of waves){cancelAnimationFrame(frame);paths[key].setAttribute('d','M0 25H100')}
    waves.clear()
    setMode('')
    if(message)say(message)
  }

  // Schedule sound ahead on the audio clock. Silent practice uses monotonic time.
  function sequence(notes,end,finish,cue){
    const audio=!muted&&available&&ctx?.state==='running'
    const clock=audio?()=>ctx.currentTime:()=>performance.now()/1000
    const origin=clock()+.18
    elapsed=()=>clock()-origin
    let scheduled=0,shown=0
    function tick(){
      if(audio&&ctx.state!=='running'){stop('پخش متوقف شد.');return}
      const now=elapsed()
      while(scheduled<notes.length&&notes[scheduled].t<=now+.1){
        const note=notes[scheduled++]
        if(note.t>=now-.08&&ctx)play(note,ctx.currentTime+Math.max(0,note.t-now))
      }
      while(shown<notes.length&&notes[shown].t<=now){
        const note=notes[shown++]
        if(note.t>=now-.12){
          if(note.shape&&note.shape!==notes[shown-2]?.shape)displayShape(note.shape)
          if(!note.click)light(note.key)
          if(cue)cue(shown)
        }
      }
      if(now>=end)finish()
      else timer=setTimeout(tick,16)
    }
    tick()
  }
  function phrase(part,step){
    return part.map((key,i)=>({key,midi:pitch(key),t:i*step}))
  }
  function playback(demo){
    const notes=demo?phrase(piano?[0,4,7,11,9,7,4,2,5,9,7,4,0]:[5,3,2,1,0,2,4,1,3,2,0,1,5],.28):take
    say(demo?'به این ملودی گوش بده.':'در حال پخش اجرای تو')
    sequence(notes,notes[notes.length-1].t+.55,()=>{
      setMode('');say('پخش تمام شد. حالا تو بنواز.')
    })
  }

  const melody=[0,4,7,2,5,9,12]
  function listen(retry=false){
    index=0;answer=false
    say((retry?'یک بار دیگر. ':'')+`مرحلهٔ ${number(round-2)}؛ به ${number(round)} نت دقت کن.`)
    sequence(phrase(melody.slice(0,round),.52),round*.52,()=>{
      answer=true;say(`نوبت توست. ${number(round)} نت را به همان ترتیب بزن.`)
    })
  }
  function remember(key){
    if(key!==melody[index]){
      answer=false;say(`این بار نت «${noteName(pitch(melody[index]))}» را جا انداختی.`)
      timer=setTimeout(()=>listen(true),950)
    }else if(++index<round)say(`درست بود! ${number(index)} از ${number(round)}`)
    else if(round===melody.length){setMode('');say('آفرین! هر پنج مرحله را درست نواختی.')}
    else{
      answer=false;say('آفرین! حالا یک نت بیشتر.')
      timer=setTimeout(()=>{round++;listen()},850)
    }
  }

  let beat
  function rhythm(){
    beat=60/Number(tempo.value)
    beats=new Set()
    say('بعد از چهار ضرب، روی هر ضرب یک سیم را بزن.')
    const clicks=Array.from({length:12},(_,i)=>({t:i*beat,click:true,accent:i%4===0}))
    sequence(clicks,12*beat,()=>{
      setMode('');say(`${number(beats.size)} از ۸ ضرب درست بود. `+(beats.size===8?'عالی بود!':'دوباره امتحان کن.'))
    },n=>{
      meter.forEach((dot,i)=>{
        dot.classList.toggle('now',i===(n-1)%4)
        dot.classList.toggle('hit',beats.has(n-1-(n-1)%4+i))
      })
      if(n<=4)say(`بعد از شمارش با هر ضرب بنواز: ${number(5-n)}`)
      else if(!beats.has(n-1))say(`با ضرب ${number(n-4)} بنواز.`)
    })
  }
  function checkBeat(){
    const time=elapsed(),n=Math.round(time/beat),delta=time-n*beat
    if(n<4||n>=12||beats.has(n))return
    if(Math.abs(delta)<=Math.min(.19,beat*.3)){
      beats.add(n);meter[n%4].classList.add('hit');say(`به‌موقع بود! ${number(beats.size)} از ۸`)
    }
    else say(delta<0?'کمی زود بود.':'کمی دیر بود.')
  }

  function hit(key,delay=0,level=1){
    if(document.hidden||mode==='game'&&piano&&!answer)return
    if(mode==='demo'||mode==='replay')stop()
    const ready=unlock()
    const midi=pitch(key),note={key,midi,level}
    if(!piano)note.shape=frets
    light(key,delay)
    if(ready){
      const current=session,deadline=performance.now()+1000
      ready.then(()=>{if(current===session&&performance.now()<deadline)play(note,ctx.currentTime+delay)})
    }else if(ctx)play(note,ctx.currentTime+delay)
    if(mode==='record'){
      const now=performance.now()/1000
      if(!take.length)started=now
      take.push({...note,t:now-started+delay})
      say(`در حال ضبط؛ ${number(take.length)} نت`)
      if(take.length>=256)stop('ضبط ۲۵۶ نت تمام شد.')
    }else if(mode==='game'){
      if(piano)remember(key)
      else if(!delay)checkBeat()
    }else say(piano?noteName(midi):`سیم ${number(key+1)}، ${noteName(midi)}`)
  }
  for(const id of actions)get(id).addEventListener('click',event=>{
    if(!event.isTrusted||document.hidden)return
    if(mode===id){stop(id==='record'?'ضبط تمام شد.':'متوقف شد.');return}
    stop();setMode(id)
    if(id==='record'){
      take=[];say('بنواز. ضبط با اولین نت شروع می‌شود.')
      return
    }
    unlock()
    if(id!=='game')playback(id==='demo')
    else if(piano){round=3;listen()}
    else rhythm()
  })
  get('stop').addEventListener('click',()=>stop(mode==='record'?'ضبط تمام شد.':'متوقف شد.'))
  get('mute').addEventListener('click',()=>{
    muted=!muted
    try{localStorage.setItem('pejvakSound',muted?'off':'on')}catch{}
    soundLabel();stop(muted?'صدا قطع شد.':'صدا روشن شد.')
  })
  function strum(down){
    if(mode==='demo'||mode==='replay')stop()
    if(mode==='record'&&take.length>250){stop('برای یک ضربهٔ کامل جا نمانده است. ضبط تمام شد.');return}
    for(let n=0;n<6;n++)hit(down?5-n:n,n*.023,.85-n*.05)
    if(!mode)say(down?'از سیم بم به زیر نواختی.':'از سیم زیر به بم نواختی.')
  }
  if(!piano){
    displayShape(frets)
    chord.addEventListener('click',event=>{
      const button=event.target.closest('[data-shape]')
      if(!button)return
      if(mode==='demo'||mode==='replay')stop()
      frets=shapes[button.dataset.shape]
      displayShape(frets)
      say(button.getAttribute('aria-label')||'سیم‌های آزاد')
    })
    get('down').addEventListener('click',()=>strum(true))
    get('up').addEventListener('click',()=>strum(false))
  }

  function keyAt(target){
    const button=target?.closest('button[data-note]')
    if(button&&board.contains(button))return +button.dataset.note
  }
  board.style.touchAction=piano?'pan-y pinch-zoom':'manipulation'
  board.addEventListener('pointerdown',event=>{
    if(!event.isTrusted||event.button!==0)return
    const key=keyAt(event.target)
    if(!piano&&key===undefined)return
    if(key!==undefined)hit(key)
    board.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId,key)
  })
  board.addEventListener('pointermove',event=>{
    const id=event.pointerId
    if(!pointers.has(id))return
    const last=pointers.get(id)
    let key=keyAt(document.elementFromPoint(event.clientX,event.clientY))
    if(!piano&&key===undefined&&last!==undefined){
      const rect=board.getBoundingClientRect()
      if(event.clientX<rect.left||event.clientX>rect.right)return
      const step=event.clientY<keys[last].getBoundingClientRect().top?-1:1
      for(let i=last+step;keys[i];i+=step){
        const {top,height}=keys[i].getBoundingClientRect()
        if((event.clientY-top-height/2)*step<0)break
        key=i
      }
    }
    if(key===undefined||key===last)return
    if(!piano&&last!==undefined){
      // A quick stroke can cross several strings between pointer samples.
      const step=Math.sign(key-last)
      for(let i=last+step;i!==key+step;i+=step)hit(i,.009*(Math.abs(i-last)-1))
    }else hit(key)
    pointers.set(id,key)
  })
  for(const name of ['pointerup','pointercancel','lostpointercapture']){
    board.addEventListener(name,event=>pointers.delete(event.pointerId))
  }
  board.addEventListener('click',event=>{
    const key=keyAt(event.target)
    if(event.isTrusted&&!event.detail&&key!==undefined)hit(key)
  })
  document.addEventListener('keydown',event=>{
    if(!event.isTrusted||event.defaultPrevented||event.repeat||event.isComposing||event.altKey||
       event.metaKey||event.ctrlKey||event.shiftKey||event.target.isContentEditable||
       event.target.closest('input,textarea,select,[role="textbox"]'))return
    if(!piano&&studio.contains(event.target)&&['ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();strum(event.key==='ArrowDown');return
    }
    const key=shortcuts.indexOf(event.code.replace(/^(Key|Digit)/,''))
    if(key>=0&&event.code){event.preventDefault();hit(key)}
  })
  function hide(){
    // A suspended context freezes gain ramps. Leave no tails to sound on return.
    for(const voice of voices)voice.gain.disconnect()
    stop('پخش متوقف شد. برای ادامه دوباره بنواز.')
    ctx?.suspend().catch(()=>{})
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide()})
  window.addEventListener('pagehide',event=>{
    hide()
    if(!event.persisted)ctx?.close().catch(()=>{})
  })
})()
