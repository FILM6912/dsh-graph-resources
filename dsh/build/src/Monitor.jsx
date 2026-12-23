import Chart from './Chart.jsx'
import Settings from './settings.jsx'
import {defaultsFor,preferences,groupsFor,snapshot} from './model.js'

const paths={
  pulse:'M1 13h6l3-10 4 18 3-11 2 3h4',
  gear:'M10 2h4l.6 2.5 2.2 1.2 2.5-.7 2 3.5-1.9 1.9v3.2l1.9 1.9-2 3.5-2.5-.7-2.2 1.2L14 22h-4l-.6-2.5-2.2-1.2-2.5.7-2-3.5 1.9-1.9v-3.2L2.7 8.5l2-3.5 2.5.7 2.2-1.2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  cpu:'M5 5h14v14H5z M9 9h6v6H9z M8 2v3m4-3v3m4-3v3M8 19v3m4-3v3m4-3v3M2 8h3m-3 4h3m-3 4h3M19 8h3m-3 4h3m-3 4h3',
  ram:'M2 6h20v11H2z M6 10v3m4-3v3m4-3v3m4-3v3M5 17v3m5-3v3m4-3v3m5-3v3',
  gpu:'M1 4h2v16M3 6h19v12H3M11 12a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 1 1 5.4 0M19 12a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 1 1 5.4 0M8 20h7',
  vram:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  disk:'M2 14l4-10h12l4 10v6H2zM2 14h20m-5 3h1m-5 0h.1',
  network:'M7 21V3L2 8m5-5 5 5m5-5v18l5-5m-5 5-5-5',
  back:'M15 4l-8 8 8 8',combined:'M2 15h5l4-9 4 12 3-6h4',stacked:'M2 6h8l3-2h9M2 13h6l4-3 4 2h6M2 20h8l3-3 5 2h4',
  grip:'M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2'
}
function Icon({name,size=18}){
  return <svg width={size} height={size} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==='grip'?3:1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
const rates=[{id:'rx',label:'Download',color:'var(--fg-network)'},{id:'tx',label:'Upload',color:'var(--fg-tx)'}]
function Group({items,history,config,last}){
  const network=items[0].kind==='network'
  const compact=config.layout==='stacked'||network
  const series=network?rates:items
  const [selected,select]=React.useState(null)
  const focus=series.length>1&&series.find(m=>m.id===selected)
  return <section className={'fgGroup'+(compact?' fgCompact':'')+(network?' fgTraffic':'')}>
    <div className="fgStats">{series.map((m,i)=>{
      const value=network?(i?items[0].detail:items[0].text):m.text
      const hint=[m.label,m.detail,series.length>1?(focus===m?'Show all lines':'Isolate line'):null].filter(Boolean).join(' · ')
      const Tag=series.length>1?'button':'span'
      return <Tag className="fgStat" key={m.id} style={{'--metric':m.color}} title={hint}
        aria-label={`${m.label} ${value}`} aria-pressed={series.length>1?focus===m:undefined}
        onClick={series.length>1?()=>select(focus===m?null:m.id):undefined}>
        <b>{network?(i?'Up':'Down'):m.label}</b><strong>{value}</strong>
      </Tag>
    })}</div>
    <div className="fgPlot"><Chart {...config} axis={last||!compact} compact={compact} series={focus?[focus]:series} history={history}/></div>
  </section>
}
export default function Monitor({feed,title,small}){
  const [,refresh]=React.useReducer(n=>n+1,0)
  React.useEffect(()=>feed?.subscribe(refresh),[feed])
  const [editing,edit]=React.useState(false)
  const data=feed?.current
  const metrics=data?.metrics??snapshot(null).metrics
  const config=preferences(metrics,feed?.saved)
  const groups=groupsFor(metrics,config)
  const visible=groups.flat()
  const names=[]
  if(visible.some(m=>m.kind==='cpu')&&data?.cpu?.cpuName)names.push(metrics.find(m=>m.kind==='cpu').detail)
  data?.gpu?.forEach((card,i)=>{
    const suffix=i?` ${i+1}`:''
    if(card.device&&visible.some(m=>m.id==='gpu'+suffix||m.id==='vram'+suffix))names.push(card.device.replace(/\((?:R|TM)\)/gi,''))
  })
  const source=[feed?.label||'Connecting…',title].filter(Boolean).join(' · ')
  const history=feed?.history.filter(p=>p.time>=feed.history.at(-1).time-config.seconds*1000)
  return <div className={'filmGraph'+(small?' fgDock':'')+(config.autoHeight?' fgAuto':'')}>
    <div className="fgPanel">
      <div className="fgHead"><Icon name="pulse" size={20}/><b>Resources</b>
        <i data-live={!!data}/><span title={source}>{source}</span>
        <button className="settings-btn" aria-label="Resource settings" title="Resource settings" disabled={!data} onClick={()=>edit(true)}><Icon name="gear"/></button>
      </div>
      {names.length>0&&<div className="fgDevices" title={names.join(' · ')}>{names.map((name,i)=><span key={i}>{name}</span>)}</div>}
      <div className="fgScroll">
        {!data?<div role="status">{feed?.label||'Connecting…'}</div>:!groups.length?<button className="fgEmpty" onClick={()=>edit(true)}>No readings available. Choose graphs</button>:
          groups.map((items,i)=><Group key={items[0].id} items={items} history={history} config={config} last={i===groups.length-1}/>)}
      </div>
    </div>
    {editing&&<Settings config={config} defaults={defaultsFor(metrics)} metrics={metrics} drives={data?.drive||[]} Icon={Icon} onClose={()=>edit(false)} onSave={next=>{feed.save(next);edit(false)}}/>}
  </div>
}
