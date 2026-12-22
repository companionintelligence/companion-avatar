// A single live canvas for both views. Skip obsolete frames instead of playing
// a delayed mouth. Playback follows the audio clock after the optional bounded startup hold.
module.exports=async function connect(link) {
 const url=new URL(link)
 if(url.protocol!=='ws:'||url.hostname!=='127.0.0.1'||url.username||url.password||url.search||url.hash||
    !/^\/[A-Za-z0-9_-]+$/.test(url.pathname))throw Error('Private portrait relay required')
 const lam=window.juneCanvas
 const source=[...document.querySelectorAll('canvas')].filter(el=>!el.closest('[style*="-10000px"]')).sort((a,b)=>b.width*b.height-a.width*a.height)[0]
 if(!source)throw Error('No June scene')
 const c=window.juneCanvas=document.createElement('canvas')
 c.width=1280;c.height=720
 const x=c.getContext('2d',{alpha:false})
 const video=document.createElement('video')
 video.muted=true;video.playsInline=true
 const sourceStream=source.captureStream(30)
 video.srcObject=sourceStream
 const portrait=new Image()
 portrait.src='/__portrait.png'
 // Render LAM with the portrait's actual framing and background when the
 // live feed is missing. Blend only the perimeter of the local 3D head.
 const shell=document.createElement('canvas')
 shell.height=shell.width=640
 const mix=shell.getContext('2d')
 const edge=mix.createRadialGradient(324,260,128,324,260,205)
 edge.addColorStop(0,'#fff')
 edge.addColorStop(1,'rgba(255,255,255,0)')
 function drawLocal(stage){
   mix.globalCompositeOperation='copy'
   mix.drawImage(stage,0,0,640,640)
   mix.globalCompositeOperation='destination-in'
   mix.fillStyle=edge;mix.fillRect(0,0,640,640)
   mix.globalCompositeOperation='destination-over'
   mix.drawImage(portrait,0,0,640,640)
   mix.globalCompositeOperation='source-over'
   return shell
 }
 const ws=new WebSocket(link); ws.binaryType='arraybuffer'
 const stats=window.juneGpuStats=[]
 const mark=window.juneMark, now=()=>performance.now()
 let side=0, avc=null
 let cur=null,pending=null,closed=false,drawing=0,ok,fail
 const start=new Promise((resolve,reject)=>{ok=resolve;fail=reject})
 const timer=setTimeout(()=>fail(Error('No GPU ready event')),8000)
 const cut=id=>{
  if(!cur||cur.id!==id)return
  if(!cur.done&&ws.readyState===1)ws.send(JSON.stringify({op:'stop',id}))
  cur.decoder?.close()
  cur.queue.close()
  cur=null
 }
 window.juneInterrupt=cut
 window.juneGpuReady=id=>cur?.id===id?cur.ready:Promise.resolve()
 window.juneSend=(id,pcm)=>{
  if(cur)cut(cur.id)
  if(ws.readyState!==1){mark('unavailable',id);return}
  const rec={id,side,frames:0,drawn:0,samples:pcm.length,stalls:0,skipped:0,maxLag:0}
  stats.push(rec)
  const t=cur={id,rec,at:now()}
  t.ready=new Promise(resolve=>{t.notify=resolve})
  const header={op:'speech',id,rate:24000,samples:pcm.length}
  rec.format='jpeg'
  rec.bytes=0
  rec.decoded=0
  t.frame=(index,bitmap)=>{
    if(cur!==t||bitmap.width!==side||bitmap.height!==side){bitmap.close();return}
    if(!rec.decoded)rec.firstDecodedMs=Math.round(now()-t.at)
    rec.decoded++
    t.queue.push(index,bitmap)
  }
  t.backlog=()=>t.queue.pending.size
  t.fail=()=>{
    if(cur!==t)return
    avc=null
    rec.decodeError=true
    mark('decodeError',id)
    cut(id)
  }
  if(avc){
    try{
      t.decoder=avc(t)
      header.format=rec.format='h264'
    }catch{avc=null}
  }
  t.queue=new window.JunePortraitQueue({
    frames:Math.ceil(pcm.length/960), record:rec,created:t.at,ready:t.notify,
    fastStart:!!t.decoder && window.juneAvcFastStart===true,
    recovery:window.juneFallbackCanvas?5:0
  })
  ws.send(JSON.stringify(header))
  ws.send(pcm)
  mark('gpuSent',id)
 }
 ws.onmessage=ev=>{
  if(typeof ev.data==='string'){
   const h=JSON.parse(ev.data)
   if(h.op==='ready'){
    clearTimeout(timer)
    if(side||![384,512].includes(h.side)||h.fps!==25){
     fail(Error('Unsupported portrait stream'));ws.close();return
    }
    side=h.side
    const ready=()=>{mark('ready',null,{side});ok()}
    if(Array.isArray(h.formats)&&h.formats.includes('h264')&&window.juneAvc){
      // Unsupported or slow hardware must not prevent baseline playback.
      Promise.race([window.juneAvc(side),new Promise(resolve=>setTimeout(()=>resolve(null),400))])
        .then(factory=>{avc=factory;ready()},ready)
    }else ready()
    return
   }
   if(h.op==='frame')pending=h
   else if(cur&&h.id===cur.id){
    cur.done=true;mark(h.op,h.id,{frames:h.frames})
    cur.rec.end=h.op
    if(h.op==='done')cur.decoder?.finish()
    else if(h.op==='cancelled'||h.op==='stop')cut(h.id)
   }
   return
  }
  const h=pending,t=cur;pending=null
  if(!side||!h||!t||t.id!==h.id||t.done)return
  if((h.side!=null&&h.side!==side)||h.index!==t.rec.frames||ev.data.byteLength!==h.bytes||
     h.index>=t.queue.size||h.pts_ms!==h.index*40||(h.format??'jpeg')!==t.rec.format){
    if(t.decoder)t.fail()
    return
  }
  const rec=t.rec
  if(!rec.frames){
   rec.firstMs=Math.round(now()-t.at)
   mark('gpuReceived',t.id,{firstMs:rec.firstMs})
  }
  rec.frames++
  rec.bytes+=h.bytes
  if(t.decoder){t.decoder.push(h.index,h.key,ev.data);return}
  if(h.index<=t.queue.last)return
  createImageBitmap(new Blob([ev.data],{type:'image/jpeg'})).then(bitmap=>{
    t.frame(h.index,bitmap)
  }).catch(()=>mark('decodeError',h.id))
 }
 ws.onerror=()=>fail(Error('GPU transport unavailable'))
 ws.onclose=()=>{cur?.notify?.();if(!closed)mark('disconnected',cur?.id)}
 await Promise.all([start,video.play(),portrait.decode()])
 function text(s,px,y,size,color,align='left',font='Helvetica Neue'){
   x.fillStyle=color;x.font='bold '+size+'px "'+font+'"';x.textAlign=align;x.textBaseline='middle';x.fillText(s,px,y)
 }
 let lastTick=-100
 function draw(){
  if(closed)return
  drawing=requestAnimationFrame(draw)
  const ts=now()
  if(ts-lastTick<13)return
  lastTick=ts
  const s=window.juneState(),t=cur
  const active=t&&s.speaking&&s.id===t.id
  const fallback=window.juneFallbackCanvas
  let status=s.listening?'Listening':'Standby', image=portrait, color='#dddcca'
  if(active){
    const was=t.rec.drawn, ms=s.elapsed*1000
    const live=t.queue.sample(ms,s.clockMs)
    t.decoder?.pump()
    const channel=live?'flash':fallback?'lam':'wait'
    if(t.channel!==channel){
      t.channel=channel
      ;(t.rec.channels??=[]).push([Math.round(ms),channel])
      mark('channel',t.id,{source:channel,ms:Math.round(ms)})
    }
    if(live){
      if(!was)mark('gpuDraw',s.id,{index:t.rec.firstIndex,pcmMs:t.rec.firstDrawMs,audioMs:t.rec.audioMs})
      image=live
      status='Live  /  '+String(t.queue.last+1).padStart(3,'0');color='#99e5c6'
    }else if(fallback){
      t.rec.fallbackSamples=(t.rec.fallbackSamples||0)+1
      image=drawLocal(fallback);status='LAM assist';color='#ffb270'
    }else{
      status=ms<85?'Starting':'Buffering';color='#ffb270'
    }
  }else if(s.speaking){
    status=fallback?'LAM assist':'Offline'
    if(fallback)image=drawLocal(fallback)
  }
  x.fillStyle='#102629';x.fillRect(0,0,1280,720)
  if(lam){
    const column=1280/3
    if(video.readyState>=2){
      const w=video.videoWidth,h=video.videoHeight,cw=h*column/640
      x.drawImage(video,Math.min(w-cw,Math.max(0,w*.555-cw*.5)),0,cw,h,0,80,column,640)
    }
    x.drawImage(lam,204,0,480,720,column,80,column,640)
    const iw=image.width, crop=iw*column/640
    x.drawImage(image,(iw-crop)*.5,0,crop,iw,2*column,80,column,640)
    const labels=[['Hybrid C','BAY 07','#a4e0cd'],['LAM','LOCAL 3D','#ffbc86'],['FlashHead Lite',status,color]]
    labels.forEach(([title,live,tint],i)=>{
      text(title,i*column+24,39,27,'#fff7e5')
      text(live,(i+1)*column-23,40,17,tint,'right','Menlo')
      x.fillStyle=tint;x.fillRect(i*column,76,column,4)
      if(i){x.fillStyle='#12282a';x.fillRect(i*column-2,0,4,720)}
    })
    return
  }
  if(video.readyState>=2){
    const w=video.videoWidth,h=video.videoHeight,side=Math.min(w,h)
    const offset=Math.min(w-side,Math.max(0,w*.555-side/2))
    x.drawImage(video,offset,(h-side)/2,side,side,0,80,640,640)
  }
  x.drawImage(image,640,80,640,640)
  text('June   /   Hybrid C',28,39,28,'#fff7e5')
  text('BAY 07',610,40,17,'#9ae3c9','right','Menlo')
  text('FlashHead Lite',670,39,28,'#fff7e5')
  text('4080   /   '+status,1252,40,17,color,'right','Menlo')
  x.fillStyle='#9ae3c9';x.fillRect(0,76,640,4)
  x.fillStyle=color;x.fillRect(640,76,640,4)
  x.fillStyle='#12282a';x.fillRect(638,0,4,720)
 }
 draw()
 window.juneClose=()=>{
  closed=true;cancelAnimationFrame(drawing);if(cur)cut(cur.id)
  ws.close();sourceStream.getTracks().forEach(t=>t.stop())
 }
}
