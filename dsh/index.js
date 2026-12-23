import os from 'node:os'
import {remoteReader} from './remote.js'
import {activity,linuxCounters} from './activity.js'
import {mergeCards,windowsReader} from './windows.js'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {statfs,readFile} from 'node:fs/promises'
import {join} from 'node:path'
const run=promisify(execFile), win=process.platform==='win32'
const system=join(process.env.SystemRoot || 'C:\\Windows','System32')
const powershell=join(system,'WindowsPowerShell/v1.0/powershell.exe')
const opts={windowsHide:true,timeout:3000,maxBuffer:128*1024}
const gib=n=>n/2**30
async function disks(){
  let roots=['/']
  if(win){
    const {stdout}=await run(powershell,['-NoProfile','-NonInteractive','-Command','[IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq "Fixed" -and $_.IsReady } | ForEach-Object { $_.Name }'],opts)
    roots=stdout.trim().split(/\s+/).filter(p=>/^[A-Z]:\\$/i.test(p))
  }else if(process.platform==='linux'){
    for(const line of (await readFile('/proc/mounts','utf8')).split('\n')){
      const [device,dir]=line.split(' ')
      if(device.startsWith('/dev/') && dir!=='/' && !dir.startsWith('/snap/')) roots.push(dir.replaceAll('\\040',' '))
    }
  }
  return (await Promise.all(roots.map(async drive_name=>{
    try{const {blocks,bfree,bsize}=await statfs(drive_name)
      if(blocks>0)return {drive_name,total_Size:gib(blocks*bsize),use_Size:gib((blocks-bfree)*bsize)}
    }catch{}
  }))).filter(Boolean)
}
export function parseGpu(text){
  return text.trim().split(/\r?\n/).filter(line=>line.split(',').length>=5).map(line=>{
    const parts=line.split(/,\s*/), [gpuUsage,used,total,temperature]=parts.splice(-4).map(v=>Number.isFinite(parseFloat(v))?parseFloat(v):null)
    return {device:parts.join(', '),gpuUsage,memoryUsage:used==null?null:used/1024,memoryTotal:total?total/1024:null,temperature}
  })
}
async function gpu(){
  const {stdout}=await run(win?join(system,'nvidia-smi.exe'):'/usr/bin/nvidia-smi',['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu','--format=csv,noheader,nounits'],opts)
  return parseGpu(stdout)
}
function ticks(){const cores=os.cpus();let idle=0,total=0
  for(const {times} of cores){idle+=times.idle; total+=Object.values(times).reduce((a,b)=>a+b,0)}
  return {idle,total,cpuName:cores[0]?.model||os.arch()}
}
// Start at most one refresh per provider. Never block a CPU sample on external I/O.
function latest(fetch,clock,ttl,period=0){
  let busy=false,value,expires=0,next=0
  return ()=>{
    const now=clock()
    if(!busy&&now>=next){
      busy=true
      Promise.resolve().then(fetch).then(result=>{
        value=result;expires=clock()+ttl;next=clock()+period
      },error=>{
        value=null;next=clock()+(error.code==='ENOENT'?60000:2000)
      }).finally(()=>{busy=false})
    }
    return now<expires?value:null
  }
}
export function sampler({clock=()=>performance.now(),windows=win,reader=windowsReader,readGpu=gpu,readDrives=disks}={}){
  const workers=[]
  function provider(kind){
    const worker=reader(powershell,kind)
    workers.push(worker)
    return ()=>worker.read()
  }
  function rates(fetch){
    let previous
    return latest(async()=>{
      const current=await fetch()
      const result=activity(previous,current)
      previous=current
      return result
    },clock,6000)
  }
  const storage=latest(readDrives,clock,40000,30000)
  const nvidia=latest(readGpu,clock,6000)
  const adapters=windows?latest(provider('gpu'),clock,9000):()=>null
  const io=windows?rates(provider('disk')):process.platform==='linux'?rates(linuxCounters):()=>null
  const traffic=windows?rates(provider('network')):null
  let prev=ticks(),pending,until=0,disposed=false
  async function sample(){
    const counters=io()
    const diskUsage=counters?.diskUsage??null
    const network=(traffic?traffic():counters)?.network??null
    const cards=mergeCards(nvidia()??[],adapters()?.cards)
    const drive=storage()??[]
    const now=ticks(),delta=now.total-prev.total
    const cpuUsage=delta>0?Math.max(0,Math.min(100,100*(1-(now.idle-prev.idle)/delta))):null
    prev=now
    const total=os.totalmem()
    return {time:Date.now(),cpu:{cpuName:now.cpuName,cpuUsage,memoryUsage:gib(total-os.freemem()),memoryTotal:gib(total)},gpu:cards,drive,diskUsage,network}
  }
  function read(){
    if(disposed)throw Error('Sampler disposed')
    if(!pending || clock()>=until){
      until=clock()+700
      pending=sample()
    }
    return pending
  }
  read.dispose=()=>{disposed=true;for(const worker of workers.splice(0))worker.dispose()}
  return read
}
export const inject=['connection','workspaceRegistry']
export function apply(ctx){
  const read=sampler(),remote=remoteReader(parseGpu)
  ctx.effect(()=>()=>{read.dispose();remote.dispose()})
  ctx.effect(()=>ctx.connection.fetch.register({path:'/api/film-graph-resources',methods:['GET'],requestBody:'buffered',
    async fetch(request){
      const id=new URL(request.url).searchParams.get('workspace')
      const ws=id?ctx.workspaceRegistry.get(id):null
      if(id&&!ws)return Response.json({error:'Workspace unavailable'},{status:404})
      try{
        const data=ws&&/[\\/]remote-workspaces[\\/]/i.test(ws.path)?await remote.read(ws.path):{...await read(),source:'Local'}
        return Response.json(data,{headers:{'Cache-Control':'no-store'}})
      }catch{return Response.json({error:'SSH unavailable'},{status:503})}
    }
  }))
}
