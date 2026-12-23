const valid = Number.isFinite
const pct = n => valid(n) ? `${+n.toFixed(1)}%` : '—'
const ratio = d => valid(d.memoryUsage) && d.memoryTotal > 0 ? 100*d.memoryUsage/d.memoryTotal : null
const memory = d => valid(ratio(d)) ? `${+d.memoryUsage.toFixed(2)} / ${+d.memoryTotal.toFixed(2)} GiB` : ''
function rate(n) {
  if (!valid(n)) return '—'
  const unit = Math.min(3, Math.floor(Math.log(Math.max(1,n))/Math.log(1024)))
  return `${+(n/1024**unit).toFixed(1)} ${['B','KiB','MiB','GiB'][unit]}/s`
}
export function snapshot(data) {
  const {cpu={},gpu=[],network,diskUsage} = data || {}
  const metrics = [], values = {}
  function add(kind,label,value,detail='',suffix='') {
    const id = kind + suffix
    values[id] = valid(value) ? value : null
    metrics.push({kind,id,label:label + suffix,available:valid(value),detail,color:`var(--fg-${kind})`,text:pct(value)})
  }
  add('cpu','CPU',cpu.cpuUsage,cpu.cpuName?.replace(/\((?:R|TM)\)/gi,''))
  add('ram','RAM',ratio(cpu),memory(cpu))
  for (const [i,d] of (gpu.length ? gpu : [{}]).entries()) {
    const suffix = i ? ` ${i+1}` : ''
    add('gpu','GPU',d.gpuUsage,[d.device,valid(d.temperature)?`${d.temperature} °C`:''].filter(Boolean).join(' · '),suffix)
    add('vram','VRAM',ratio(d),memory(d),suffix)
  }
  add('disk','Disk',diskUsage,'Active time')
  add('network','Network',network?.rx,`↑ ${rate(network?.tx)}`)
  metrics.at(-1).text=`↓ ${rate(network?.rx)}`
  values.rx=network?.rx??null; values.tx=network?.tx??null
  return {metrics,point:{time:data?.time??Date.now(),values}}
}
export const defaultsFor = metrics => ({layout:'combined',order:metrics.map(m=>m.id),enabled:['cpu','ram'],seconds:30,interval:1,grid:true,tooltip:true,autoHeight:true})
export function preferences(metrics,saved) {
  const defaults=defaultsFor(metrics)
  if (!Array.isArray(saved?.order)||!Array.isArray(saved.enabled)) return defaults
  // Keep the order and selections for additional GPUs on machines without them.
  const ids=[...new Set([...defaults.order,...saved.order.filter(id=>typeof id==='string'&&/^(gpu|vram) [1-9]\d*$/.test(id))])]
  return {
    layout:saved.layout==='stacked'?'stacked':'combined',
    order:[...new Set([...saved.order.filter(id=>ids.includes(id)),...ids])],
    enabled:ids.filter(id=>saved.enabled.includes(id)),
    seconds:[30,60,300].includes(saved.seconds)?saved.seconds:30,
    interval:[1,2,5].includes(saved.interval)?saved.interval:1,
    grid:saved.grid!==false,tooltip:saved.tooltip!==false,autoHeight:saved.autoHeight!==false
  }
}
export function groupsFor(metrics,config) {
  const visible=config.order.map(id=>metrics.find(m=>m.id===id)).filter(m=>m?.available&&config.enabled.includes(m.id))
  if(config.layout==='stacked')return visible.map(m=>[m])
  // Throughput and percentages must never share one Y scale.
  const percentages=visible.filter(m=>m.kind!=='network')
  const network=visible.filter(m=>m.kind==='network')
  return (visible[0]?.kind==='network'?[network,percentages]:[percentages,network]).filter(a=>a.length)
}
