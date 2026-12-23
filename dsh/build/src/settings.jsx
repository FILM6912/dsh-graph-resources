function Switch({label,checked,disabled=false,onChange,children}){
  return <button type="button" className="fgSwitch" role="switch" aria-label={label}
    aria-checked={checked} disabled={disabled} onClick={()=>onChange(!checked)}>
    {children||label}<i aria-hidden="true"/>
  </button>
}

function Storage({drives}){
  const valid=drives.filter(d=>d?.total_Size>0&&Number.isFinite(+d.total_Size)&&d.use_Size!=null&&Number.isFinite(+d.use_Size)&&+d.use_Size>=0)
  return <details className="fgStorage">
    <summary>Storage details</summary>
    {!valid.length&&<p>No drives detected</p>}
    {valid.map(({drive_name,total_Size,use_Size})=>{
      const total=Number(total_Size),used=Number(use_Size),pct=Math.min(100,100*used/total)
      return <div className="fgDisk" key={drive_name}>
        <div><b>{drive_name}</b><span>{used.toFixed(1)} / {total.toFixed(1)} GiB</span><strong>{pct.toFixed(1)}%</strong></div>
        <div role="meter" aria-label={drive_name} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{width:pct+'%',background:pct>=90?'#ef7066':pct>=80?'#e6aa53':'#39b991'}}/>
        </div>
        <small>{Math.max(0,total-used).toFixed(1)} GiB free</small>
      </div>
    })}
  </details>
}

export default function Settings({config,defaults,metrics,drives=[],onSave,onClose,Icon}){
  const dialog=React.useRef(null)
  const [draft,setDraft]=React.useState(config)
  const [error,setError]=React.useState('')
  const [announcement,announce]=React.useState('')
  const [drag,setDrag]=React.useState(null)
  React.useLayoutEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>el.close()
  },[])

  // Keep the draft stable when live samples update, but include newly detected devices.
  const order=[...new Set([...draft.order,...metrics.map(m=>m.id)])]
  const byId=new Map(metrics.map(m=>[m.id,m]))
  const rows=order.map(id=>byId.get(id)).filter(Boolean)
  function update(patch){
    setDraft({...draft,...patch})
    setError('')
  }
  function move(metric,index){
    if(!rows[index]||metric===rows[index])return
    const next=order.slice()
    next.splice(next.indexOf(metric.id),1)
    next.splice(order.indexOf(rows[index].id),0,metric.id)
    update({order:next})
    announce(`${metric.label} moved to position ${index+1} of ${rows.length}`)
  }
  function dragTarget(e){
    const list=e.currentTarget.closest('.fgMetrics')
    const bounds=list.parentElement.getBoundingClientRect()
    if(e.clientY<bounds.top+24)list.parentElement.scrollTop-=12
    if(e.clientY>bounds.bottom-24)list.parentElement.scrollTop+=12
    const target=Array.from(list.children).findIndex(row=>row.getBoundingClientRect().bottom>e.clientY)
    return target<0?rows.length-1:target
  }
  function save(){
    if(!rows.some(m=>m.available)){
      setError('Waiting for readings. Try again when connected.')
      return
    }
    if(!rows.some(m=>m.available&&draft.enabled.includes(m.id))){
      setError('Select at least one available graph.')
      return
    }
    try{onSave({...draft,order})}
    catch{setError('Could not save settings. Check browser storage and try again.')}
  }
  return <dialog className="fgSettings" ref={dialog} aria-label="Resource settings"
    onCancel={e=>{e.preventDefault();onClose()}}
    onClick={e=>{if(e.target===dialog.current)onClose()}}>
    <div className="fgSettingsHead">
      <button type="button" className="fgBack" aria-label="Back" title="Back without saving" onClick={onClose}><Icon name="back"/></button>
      <b>Resource settings</b>
    </div>
    <div className="fgSettingsBody">
      <h3>Layout</h3>
      <div className="fgLayouts" role="group" aria-label="Layout">
        {['combined','stacked'].map(layout=><button type="button" key={layout} aria-pressed={layout===draft.layout}
          onClick={()=>update({layout})}><Icon name={layout} size={18}/>{layout==='combined'?'Combined':'Stacked'}</button>)}
      </div>
      <h3>Visible graphs</h3>
      {!rows.length&&<p>No metrics detected</p>}
      <div className="fgMetrics">
        {rows.map(({id,kind,label,color,available,detail},index)=><div key={id} className="fgMetric" data-id={id}
          data-drop={drag?.index===index&&drag.id!==id?'true':undefined}>
          <button type="button" className="fgReorder" aria-label={`Reorder ${label}`} title="Drag or use ↑ / ↓ to reorder"
            aria-keyshortcuts="ArrowUp ArrowDown" disabled={rows.length<2}
            onKeyDown={e=>{
              if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return
              e.preventDefault();e.stopPropagation()
              const button=e.currentTarget
              move(rows[index],index+(e.key==='ArrowUp'?-1:1))
              requestAnimationFrame(()=>{if(button.isConnected){button.focus();button.scrollIntoView({block:'nearest'})}})
            }}
            onPointerDown={e=>{
              if(e.button!==0||!e.isPrimary)return
              e.currentTarget.setPointerCapture(e.pointerId)
              setDrag({id,index})
            }}
            onPointerMove={e=>{
              if(e.currentTarget.hasPointerCapture(e.pointerId))setDrag({id,index:dragTarget(e)})
            }}
            onPointerUp={e=>{
              if(e.currentTarget.hasPointerCapture(e.pointerId))move(rows[index],dragTarget(e))
              setDrag(null)
            }}
            onLostPointerCapture={()=>setDrag(null)}><Icon name="grip" size={16}/></button>
          <Switch label={label} disabled={!available} checked={available&&draft.enabled.includes(id)}
            onChange={on=>update({enabled:on?[...draft.enabled,id]:draft.enabled.filter(key=>key!==id)})}>
            <span className="fgMetricIcon" style={{color:available?color:'var(--muted)'}}><Icon name={kind} size={19}/></span>
            <span className="fgMetricName" title={detail}>{label}{!available&&<small>Unavailable</small>}</span>
          </Switch>
        </div>)}
      </div>
      <h3>Chart</h3>
      <label className="fgField">Refresh interval
        <select name="interval" value={draft.interval} onChange={e=>update({interval:+e.target.value})}>
          {[1,2,5].map(n=><option key={n} value={n}>{n} second{n===1?'':'s'}</option>)}
        </select>
      </label>
      <label className="fgField">History
        <select name="seconds" value={draft.seconds} onChange={e=>update({seconds:+e.target.value})}>
          <option value={30}>30 seconds</option><option value={60}>1 minute</option><option value={300}>5 minutes</option>
        </select>
      </label>
      <Switch label="Auto height" checked={draft.autoHeight} onChange={autoHeight=>update({autoHeight})}/>
      <Switch label="Tooltip on hover" checked={draft.tooltip} onChange={tooltip=>update({tooltip})}/>
      <Switch label="Show grid" checked={draft.grid} onChange={grid=>update({grid})}/>
      <Storage drives={drives}/>
    </div>
    <div className="fgSettingsFoot">
      <span className={announcement.startsWith('Defaults')?'fgHint':'fgAnnouncement'} role="status">{announcement}</span>
      {error&&<div role="alert">{error}</div>}
      <button type="button" className="fgReset" onClick={()=>{update(defaults);announce('Defaults restored. Save changes to apply.')}}>Reset defaults</button>
      <button type="button" className="fgSave" onClick={save}>Save changes</button>
    </div>
  </dialog>
}
