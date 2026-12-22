// The CMS adapter accepts content only. Dates must include a timezone.
Pejvak.featuredEvent = function(link,config,signal) {
  let timer
  function parseDate(value){
    return typeof value==='string' && /(?:Z|[+-]\d\d:\d\d)$/i.test(value)?Date.parse(value):NaN
  }
  function eligibleURL(url){
    if(typeof url!=='string'||!url.trim())return false
    try{
      const u=new URL(url,location.href)
      return (u.protocol==='https:'||u.protocol==='http:'&&u.origin===location.origin)&&!!u.pathname.slice(1)
    }catch{return false}
  }
  function update(events=config.events,selection=config.featuredId){
    clearTimeout(timer)
    const now=Date.now(),dates=[],active=[]
    if(config.showFeatured!==false&&Array.isArray(events))for(const e of events){
      if(!e||!e.id||e.status!=='published'||e.cancelled||e.featured!==true||typeof e.title!=='string'||!e.title.trim()||!eligibleURL(e.url))continue
      const start=e.visibleFrom==null?0:parseDate(e.visibleFrom),end=parseDate(e.expiresAt)
      if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||end<=now)continue
      dates.push(end)
      if(start>now){dates.push(start);continue}
      active.push(e)
    }
    const event=active.length===1?active[0]:active.find(e=>e.id===selection)
    link.hidden=!event
    link.querySelector('span').textContent=event?.title||''
    if(event)link.href=event.url
    else link.removeAttribute('href')
    if(dates.length)timer=setTimeout(()=>update(events,selection),Math.min(2147483647,Math.max(1,Math.min(...dates)-now+1)))
  }
  function sync(){update(config.events,config.featuredId)}
  document.addEventListener('visibilitychange',sync,{signal})
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true})
  sync()
  return sync
}
Pejvak.mount=function(root,config=window.pejvakContent){
  Pejvak.current?.destroy()
  const controller=new AbortController(),signal=controller.signal
  const on=(target,name,fn)=>target.addEventListener(name,fn,{signal})
  const get=id=>root.querySelector('#'+id)
  const surface=get('surface'),sound=get('sound'),motion=get('motion'),hint=root.querySelector('.hint')
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  let paused=false,visible=true,lastBeat,animation,highlight,position=0
  const list=Array.isArray(config.instruments)?config.instruments.filter(k=>['piano','violin','setar','guitar'].includes(k)):[]
  const instruments=list.length?list:['piano']
  const cycle=Number.isInteger(config.rotateEvery)&&config.rotateEvery>=1?config.rotateEvery:1
  const track=get('learn').querySelector('g')
  const [current,previous]=track.children
  let courseCues=0,direction=1
  function slideInstrument(){
    if(instruments.length<2||++courseCues%cycle!==0)return
    position=(position+1)%instruments.length
    // Move the two symbols as one strip inside a fixed, clipped SVG viewport.
    previous.setAttribute('href',current.getAttribute('href'))
    previous.setAttribute('y',direction*20)
    current.setAttribute('href','#i-'+instruments[position])
    animation=track.animate?.([
      {transform:'translateY('+(-direction*20)+'px)'},
      {transform:'translateY(0px)'}
    ],{duration:320,easing:'cubic-bezier(.35,0,.2,1)'})
    direction*=-1
  }
  const icon=(el,key)=>el.querySelector('use').setAttribute('href','#i-'+key)
  function label(button,str,key,state){
    button.setAttribute('aria-label',str);button.title=str;button.setAttribute('aria-pressed',String(state));icon(button,key)
  }
  if(Array.isArray(config.title)&&config.title.length===2&&config.title.every(s=>typeof s==='string'&&s.trim()&&s.replace(/\p{M}/gu,'').length<=14)){
    get('title').querySelectorAll('span').forEach((el,i)=>el.textContent=config.title[i])
  }
  for(const key of ['discover','learn','kids']){
    const s=config.labels?.[key]
    if(typeof s==='string'&&s.trim()&&s.length<=21)get(key).querySelector('span').textContent=s
  }
  const refresh=Pejvak.featuredEvent(get('featured'),config,signal)
  icon(get('learn'),instruments[0])
  root.classList.remove('played')
  hint.hidden=config.showHint===false
  let paint
  try{paint=Pejvak.createPaint(surface)}catch{paint=null}
  const still=()=>paused||media.matches||!visible||document.hidden||!paint
  const stopEffects=()=>{animation?.cancel();highlight?.remove();highlight=null}
  function renderState(){
    paint?.pause(still())
    if(still())stopEffects()
    motion.hidden=media.matches||!paint
    root.classList.toggle('still',!!still())
    label(motion,paused?'ادامهٔ حرکت':'توقف حرکت',paused?'play':'pause',paused)
  }
  on(motion,'click',()=>{paused=!paused;renderState()})
  on(media,'change',renderState)
  renderState()
  const score=Pejvak.createScore({
    onState({playing,muted,available}){
      sound.hidden=!available
      root.dataset.audio=playing?'playing':!available?'unavailable':muted?'muted':'blocked'
      if(!playing)stopEffects()
      label(sound,playing?'قطع صدا':'پخش صدا',playing?'volume':'mute',playing)
      if(!available&&!paint){hint.hidden=true;surface.hidden=true}
    },
    onNote(pitch){
      if(still())return
      const band=Math.floor(pitch/12)
      paint.spill(([0,3,5,7,10].indexOf(pitch%12)+.5)/5,1-(band+.5)/3,band,true)
    },
    onCue(key,loop,at){
      if(still()||document.querySelector('dialog[open]'))return
      const el=get(key)
      if(!el||el.hidden||lastBeat===at)return
      lastBeat=at
      animation?.cancel()
      if(key==='learn')slideInstrument()
      else animation=el.querySelector('svg').animate?.([{transform:'none'},{transform:'translateY(-2px) scale(1.09)',offset:.42},{transform:'none'}],{duration:220,easing:'ease-out'})
      root.dispatchEvent(new CustomEvent('pejvak:cue',{detail:{key,loop,at}}))
    }
  })
  on(sound,'click',score.toggle)
  const active=()=>visible&&!document.hidden
  function updateVisibility(){score.visible(active());renderState();refresh()}
  const observer=typeof window.IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;updateVisibility()}):null
  const field=surface.parentElement
  observer?.observe(field);on(document,'visibilitychange',updateVisibility)
  on(window,'pagehide',e=>{if(e.persisted){visible=false;updateVisibility()}else destroy()})
  on(window,'pageshow',e=>{if(e.persisted){visible=field.getBoundingClientRect().bottom>0;updateVisibility()}})
  function play(x,y){
    if(!active()||document.querySelector('dialog[open]'))return
    score.tap(x,y)
    root.classList.add('played')
    if(!still())paint.spill(x,y,Math.min(2,Math.floor((1-y)*3)),false)
    else if(!paused){
      highlight?.remove()
      const spot=document.createElement('span')
      spot.className='still-note';spot.style.left=x*100+'%';spot.style.top=y*100+'%'
      field.append(spot);highlight=spot
      setTimeout(()=>spot.remove(),460)
    }
  }
  // Release only after a short, single-pointer gesture. Leave vertical pan and pinch to the browser.
  let pending=null
  const cancel=()=>{pending=null}
  const far=e=>!pending||pending.id!==e.pointerId||Math.hypot(e.clientX-pending.x,e.clientY-pending.y)>Pejvak.sound.tapSlop
  on(surface,'pointerdown',e=>{
    if(!e.isPrimary||e.button!==0){cancel();return}
    pending={x:e.clientX,y:e.clientY,id:e.pointerId,at:e.timeStamp}
    surface.setPointerCapture?.(e.pointerId)
  })
  on(surface,'pointermove',e=>{if(far(e))cancel()})
  on(surface,'pointercancel',cancel);on(surface,'lostpointercapture',cancel)
  on(surface,'pointerup',e=>{
    if(!far(e)&&e.timeStamp-pending.at<750){
      const rect=surface.getBoundingClientRect()
      play((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height)
    }
    cancel()
  })
  let col=2,row=1
  on(surface,'keydown',e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','Enter'].includes(e.key))return
    e.preventDefault()
    if(e.key==='ArrowRight')col=Math.min(4,col+1)
    else if(e.key==='ArrowLeft')col=Math.max(0,col-1)
    else if(e.key==='ArrowUp')row=Math.max(0,row-1)
    else if(e.key==='ArrowDown')row=Math.min(2,row+1)
    else if(!e.repeat)play((col+.5)/5,(row+.5)/3)
  })
  on(surface,'click',e=>{if(e.detail===0)play((col+.5)/5,(row+.5)/3)})
  // Native modal dialogs restore focus on dismissal and let fragment links move focus.
  function destroy(){
    if(signal.aborted)return
    controller.abort();observer?.disconnect();stopEffects();score.destroy();paint?.destroy()
    if(Pejvak.current?.destroy===destroy)Pejvak.current=null
  }
  return Pejvak.current={destroy,refresh}
}
Pejvak.mount(document.querySelector('.instrument'))
