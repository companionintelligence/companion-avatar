// This function is installed once into the private browser by Playwright.
// No visitor data or wall-clock origin required. Times are in milliseconds.
module.exports=function installPlayout(root=globalThis){
 class PortraitQueue {
  constructor({frames,record,created,ready,recovery=0,fastStart=false,now=()=>performance.now()}){
   if(!Number.isSafeInteger(frames)||frames<1||frames>750)throw RangeError('Bad portrait duration')
   if(!Number.isSafeInteger(recovery)||recovery<0||recovery>8)throw RangeError('Bad recovery window')
   this.recovery=Math.min(recovery,frames)
   this.size=frames
   this.stats=record
   this.created=created
   this.ready=ready
   this.now=now
   this.pending=new Map()
   this.last=-1
   this.previous=null
   this.cursor=0
   this.current=null
   this.closed=false
   // The opt-in fast profile starts as soon as one complete worker block
   // has decoded. Leave the higher jitter reserve on every other profile.
   this.fastStart=fastStart
   this.readyCount=Math.min(fastStart?8:6,frames)
   Object.assign(record,{drawn:0,stalls:0,skipped:0,maxLag:0,lateMs:0,peakHoldMs:0,missedStartMs:0,evicted:0,drawTimes:[]})
  }
  push(index,bmp){
   if(this.closed||!Number.isSafeInteger(index)||index<0||index>=this.size||index<=this.last||this.pending.has(index)){
    bmp.close()
    return
   }
   this.pending.set(index,bmp)
   // Wait for contiguous decoded frames. A single out-of-order JPEG cannot
   // start the voice. Account for the two short blocks before full-size batches.
   if(!this.scheduled){
    while(this.pending.has(this.cursor))this.cursor++
    if(this.cursor>=this.readyCount){
     this.scheduled=true
     const elapsed=this.now()-this.created
     const hold=this.fastStart||this.size<=8 ? 0 : Math.max(0,Math.min(480,Math.max(405,elapsed+110))-elapsed)
     this.timer=setTimeout(()=>{if(!this.closed)this.ready()},hold)
    }
   }
  }
  // Follow the current sample, never the arrival clock. Round to the nearest
  // native frame. An obsolete image cannot replace a newer one.
  sample(ms,frameClock){
   if(this.closed||ms<0||!Number.isFinite(ms))return null
   const st=this.stats
   const smooth=Number.isFinite(frameClock)?Math.min(ms+24,Math.max(ms-24,frameClock)):ms
   // With a smoothed clock, select the last due frame and keep the
   // original 20 ms lead ceiling. Always measure staleness on raw audio.
   const target=Math.min(this.size-1,Math.floor(Math.min(ms+20,Number.isFinite(frameClock)?smooth:ms+20)/40))
   let best=-1
   for(const [i,b] of this.pending){
    if(ms-i*40>85){b.close();this.pending.delete(i);st.evicted++}
    else if(i<=target&&i>best)best=i
   }
   // With a local head available, avoid flashing a single caught-up
   // image between two long network gaps. On first entry and after a
   // stall, require a short continuous runway through the current target.
   if(this.recovery&&(!this.current||this.late)){
    if(target+this.recovery>this.size)best=-1
    for(let j=target;best>=0&&j<target+this.recovery;j++)
     if(!this.pending.has(j))best=-1
   }
   if(best>=0){
    for(const [i,b] of this.pending)if(i<best){b.close();this.pending.delete(i)}
    this.current?.close()
    this.current=this.pending.get(best)
    this.pending.delete(best)
    if(!st.drawn){
     st.firstIndex=best;st.firstDrawMs=Math.round(this.now()-this.created);st.audioMs=Math.round(ms)
     st.missedStartMs=Math.max(0,Math.round(ms)-40)
    }
    st.skipped+=best-this.last-1
    this.last=best
    st.drawn++
    st.lastIndex=best
    st.maxLag=Math.max(st.maxLag,Math.round(ms-best*40))
    st.drawTimes.push([best,Math.round(ms)])
   }
   const age=this.last<0?ms:ms-this.last*40
   const late=age>85
   if(late){
    if(!this.late)st.stalls++
    if(this.previous!=null)st.lateMs+=Math.round(Math.max(0,Math.min(ms-this.previous,age-85)))
   }
   if(this.last>=0)st.peakHoldMs=Math.max(st.peakHoldMs,Math.round(age))
   this.late=late;this.previous=ms
   return late?null:this.current
  }
  close(){
   if(this.closed)return
   this.closed=true
   clearTimeout(this.timer)
   this.ready()
   this.current?.close()
   this.current=null
   for(const b of this.pending.values())b.close()
   this.pending.clear()
  }
 }
 root.JunePortraitQueue=PortraitQueue
}
