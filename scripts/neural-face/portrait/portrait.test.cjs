// Scripted browser transport checks. No network connection, model or microphone.
const assert=require('node:assert/strict'), {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']})
 try{
   for(const side of [384,512,640]){
    const p=await b.newPage()
    p.setDefaultTimeout(5000)
    await p.route('**/*',route=>{
     const u=route.request().url()
     if(u==='http://127.0.0.1:15898/')return route.fulfill({contentType:'text/html',body:'<canvas id="base" width=360 height=240></canvas>'})
     if(u==='http://127.0.0.1:15898/__portrait.png')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="teal"/></svg>'})
     return route.abort()
    })
    await p.goto('http://127.0.0.1:15898/')
    await p.evaluate(size=>{
     const ctx=document.getElementById('base').getContext('2d')
     setInterval(()=>ctx.fillRect(0,0,360,240),32)
     window.seen=[]
     window.juneMark=()=>{}
     window.juneState=()=>({id:'turn1',elapsed:.02,listening:false,speaking:true})
     window.WebSocket=class{
      constructor(){window.fake=this;this.readyState=1;setTimeout(()=>this.onmessage({data:JSON.stringify({op:'ready',fps:25,side:size})}),1)}
      send(data){if(typeof data==='string')window.seen.push(JSON.parse(data).op)}
      close(){this.readyState=3;this.onclose?.()}
     }
     window.frame=async(n,width)=>{
      const c=document.createElement('canvas');c.width=c.height=width
      c.getContext('2d').fillRect(0,0,width,width)
      const data=await (await new Promise(r=>c.toBlob(r,'image/jpeg'))).arrayBuffer()
      const m={op:'frame',index:n,id:'turn1',bytes:data.byteLength,side:width,pts_ms:n*40}
      fake.onmessage({data:JSON.stringify(m)})
      fake.onmessage({data})
     }
    },side)
    await p.evaluate(require('./playout.cjs'))
    if(side===640){
      await assert.rejects(p.evaluate(require('./flash.cjs'),'ws://127.0.0.1/fixture'),/Unsupported portrait stream/)
    }else{
     await p.evaluate(require('./flash.cjs'),'ws://127.0.0.1/fixture')
     await p.evaluate(async n=>{
       juneSend('turn1',new Int16Array(24000))
       await frame(0,128)
       await frame(0,n)
     },side)
     await p.waitForFunction(()=>juneGpuStats[0].drawn===1)
     const result=await p.evaluate(async n=>{
       juneInterrupt('turn1')
       await frame(1,n)
       juneClose()
       return [window.seen,juneGpuStats[0].side,juneGpuStats[0].frames,fake.readyState]
     },side)
     assert.deepEqual(result,[['speech','stop'],side,1,3])
    }
    await p.close()
    console.log(side,'ok')
   }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
