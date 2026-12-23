import {snapshot} from './model.js'
const feeds = new Map()
const storageKey='film-graph-resources.view.shared.v3'
function readView(name){
  try{
    const view=JSON.parse(localStorage.getItem(name))
    return Array.isArray(view?.order)&&Array.isArray(view.enabled)?view:null
  }catch{return null}
}
function loadView(key){
  const shared=readView(storageKey)
  if(shared)return shared
  const legacy=readView('film-graph-resources.view.v2:'+key)
  if(legacy){
    try{localStorage.setItem(storageKey,JSON.stringify(legacy))}catch{/* Save reports storage errors. */}
  }
  return legacy
}
export function createFeed(key) {
  if (feeds.has(key)) return feeds.get(key)
  let timer,expiry,busy=false
  const listeners=new Set()
  const notify=()=>listeners.forEach(fn=>fn())
  function update(config){
    feed.saved=config;notify()
    if(!busy&&listeners.size){clearTimeout(timer);timer=setTimeout(tick,([1,2,5].includes(config?.interval)?config.interval:1)*1000)}
  }
  function sync(e){if(e.key===storageKey||e.key===null)update(readView(storageKey))}
  const feed={current:null,history:[],saved:readView(storageKey),label:'Connecting…',update,
    save(config){
      localStorage.setItem(storageKey,JSON.stringify(config))
      // Storage events only reach other windows, not sibling views here.
      for(const other of feeds.values())other.update(config)
    },
    subscribe(fn){
      clearTimeout(expiry);listeners.add(fn)
      if(listeners.size===1){
        window.addEventListener('storage',sync);feed.saved=loadView(key);tick()
      }
      fn()
      return ()=>{
        listeners.delete(fn)
        if(listeners.size)return
        window.removeEventListener('storage',sync);clearTimeout(timer)
        feed.current=null;feed.label='Connecting…'
        expiry=setTimeout(()=>feeds.delete(key),60000)
      }
    }
  }
  async function tick(){
    if(busy||!listeners.size)return
    busy=true
    const start=Date.now()
    try{
      if(document.hidden)return
      const url=new URL('api/film-graph-resources',document.baseURI)
      if(key)url.searchParams.set('workspace',key)
      const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8500)})
      if(!response.ok)throw Error(String(response.status))
      const data=await response.json()
      if(!listeners.size)return
      const {point,metrics}=snapshot(data)
      feed.history=feed.history.filter(p=>p.time>=point.time-300000&&p.time<point.time).concat(point)
      feed.current={...data,metrics};feed.label=data.source
    }catch{
      feed.current=null;feed.label='Unavailable · retrying…'
    }finally{
      busy=false
      if(listeners.size){
        const interval=[1,2,5].includes(feed.saved?.interval)?feed.saved.interval:1
        timer=setTimeout(tick,feed.current?Math.max(200,interval*1000-Date.now()+start):4000)
        notify()
      }
    }
  }
  feeds.set(key,feed)
  return feed
}
