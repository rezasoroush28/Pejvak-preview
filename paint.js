// Canvas port of Ripple's spill, flow and plume. Work in CSS pixels.
Pejvak.createPaint = function(canvas) {
  const ctx=canvas.getContext('2d',{alpha:true})
  const tau=Math.PI*2, rand=Math.random, sin=Math.sin, cos=Math.cos
  const colors=[['#ff597d','#ff9061','#ffe2ac'],['#408ce5','#50edd9','#d4ffef'],['#fa853f','#ffce60','#fff5cf']]
  let width,height,drops=[],frame=0,last=0,stopped=false,low=false,heavy=0
  if(!ctx)return null
  function reset(){
    drops=[]
    canvas.classList.remove('has-ripples')
  }
  function resize(){
    width=canvas.clientWidth;height=canvas.clientHeight
    if(!width||!height)return
    low=width<620||navigator.hardwareConcurrency<=4||navigator.deviceMemory<=4||heavy>=5
    const ratio=Math.min(devicePixelRatio||1,low?1.1:1.55,Math.sqrt((low?520000:1600000)/(width*height)))
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
    ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
    reset()
  }
  const resizeObserver=new ResizeObserver(resize)
  resize();resizeObserver.observe(canvas)
  function spill(x,y,band,automatic){
    if(stopped||!width)return
    const t=performance.now(),hue=Math.floor(rand()*360)
    const radius=Math.min(width,height)*(.16+rand()*.045)
    const r=(width<800?172:264)*[1,.7,.4][band]*Math.min(1.3,width/(width<800?390:1280))
    const dots=Array.from({length:Math.floor(r*(low?2.3:4.7))},(_,i)=>({
      angle:rand()*tau,delay:(i%3)*.155+rand()*.028,speed:.97+.06*rand(),
      drift:rand()-.5,spread:(rand()-.5)**3*1.9,light:rand(),size:rand()
    }))
    if(drops.length>=(low?5:7))drops.shift()
    drops.push({x:x*width,y:y*height,band,hue,radius,r,dots,automatic,phase:rand()*tau,start:t})
    if(!frame){
      canvas.classList.add('has-ripples')
      frame=requestAnimationFrame(draw)
    }
  }
  function oil(d,now){
    const t=(now-d.start)/5450
    const radius=d.radius*(.31+.52*(1-Math.exp(-17*t))+.65*t)
    const nearby=drops.filter(o=>o!==d&&Math.hypot(o.x-d.x,o.y-d.y)<4*d.radius)
    const hue=d.hue,s=radius*1.33
    const grad=ctx.createRadialGradient(d.x-.1*s,d.y-.06*s,0,d.x,d.y,s)
    grad.addColorStop(0,'hsl('+hue+',100%,62%)')
    grad.addColorStop(.52,'hsla('+(hue+16)+',98%,53%,.86)')
    grad.addColorStop(.84,'hsla('+(hue-23)+',98%,50%,.46)')
    grad.addColorStop(1,'hsla('+(hue+20)+',95%,44%,0)')
    const rows=low?7:13,segments=low?48:82
    for(let i=0;i<rows;i++){
      const v=i/(rows-1),twist=d.phase+t*7+v*2.8
      ctx.beginPath()
      for(let j=0;j<segments;j++){
        const u=j*tau/segments
        const bend=sin(3*u+twist)+.6*cos(5*u-twist*1.3)+.24*sin(9*u+v*7+t*19)
        const a=u+(.04+.26*t)*bend
        const r=radius*(.46+.81*v)*(1+(.045+.17*t)*bend)
        let x=d.x+r*cos(a),y=d.y+r*sin(a)
        for(const o of nearby){
          const dx=x-o.x,dy=y-o.y
          const push=o.force/(1+(dx*dx+dy*dy)/(o.radius**2))
          x+=(dx-dy*.68)*push;y+=(dy+dx*.68)*push
        }
        ctx.lineTo(x,y)
      }
      ctx.closePath()
      const sheen=i%5===2
      ctx.globalAlpha=Math.min(1,(sheen?.04:.15)*17/rows*(1-t)**1.6*(d.automatic?.7:1))
      ctx.fillStyle=sheen?'hsl('+(hue+38)+',100%,74%)':grad
      ctx.fill()
    }
  }
  function plume(d,now){
    const progress=(now-d.start)/(3600-550*d.band)+.024
    if(progress>=1)return
    const paths=Array.from({length:6},()=>new Path2D())
    for(const dot of d.dots){
      const t=(progress-dot.delay)*dot.speed
      if(t<=0)continue
      const a=dot.angle,p=d.phase+Math.floor(dot.delay/.155)*1.7+t*6
      const curl=sin((3+d.band)*a+p),fold=cos(2*a-p*.72)
      const u=a+.24*t*fold+.12*t*curl+dot.drift*t*t
      const r=d.r*1.42*(1-Math.exp(-2.05*t))*(.96+.13*curl+.082*fold+.035*sin(7*a+p)+dot.spread*(1.1+fold)+dot.drift*t*t*.62)
      const light=dot.light+.23*curl+.14*fold-.6*Math.abs(dot.spread)-.45*t*t
      if(light<.02)continue
      const j=light>.87&&dot.size>.87?5:light>.86?4:light>.65?3:light>.44?2:light>.24?1:0
      const x=d.x+r*cos(u),y=d.y+r*sin(u),tail=Math.min(1,t*9)*(j===4?9:j===3?3.4:.35)
      paths[j].moveTo(x,y);paths[j].lineTo(x-tail*sin(u),y+tail*cos(u))
    }
    ctx.lineCap='round'
    paths.forEach((path,j)=>{
      ctx.lineWidth=[1.2,1.6,1.65,1.4,1.05,3][j]
      ctx.strokeStyle=colors[d.band][[0,0,1,1,1,2][j]]
      ctx.globalAlpha=[.26,.49,.57,.64,.78,.96][j]*Math.min(1,(1-progress)*2.6)*.65
      ctx.stroke(path)
    })
  }
  function draw(){
    const now=performance.now()
    frame=0
    if(stopped)return
    if(now-last>=(low?32:21)){
      last=now;ctx.clearRect(0,0,width,height)
      drops=drops.filter(d=>now-d.start<5450)
      for(const d of drops){
        const t=(now-d.start)/5450
        d.force=1.8*(1-Math.exp(-32*t))*(1-t)**2
      }
      for(const d of drops)oil(d,now)
      for(const d of drops)plume(d,now)
      if(!low&&performance.now()-now>14&&++heavy>=5)resize()
    }
    if(drops.length)frame=requestAnimationFrame(draw)
    else reset()
  }
  function pause(value){
    stopped=value
    if(value){cancelAnimationFrame(frame);frame=0;reset();ctx.clearRect(0,0,width,height)}
  }
  return {spill,pause,destroy(){pause(true);resizeObserver.disconnect()}}
}
