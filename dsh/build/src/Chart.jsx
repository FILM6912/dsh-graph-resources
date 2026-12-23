const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

function rate(value, precise = false) {
  const units = ['B/s', 'KiB/s', 'MiB/s', 'GiB/s', 'TiB/s']
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return (precise ? value.toFixed(1) : +value.toPrecision(3)) + ' ' + units[unit]
}

function networkScale(samples, series) {
  let peak = 1
  for (const {values} of samples) {
    for (const {id} of series) {
      if (Number.isFinite(values[id])) peak = Math.max(peak, values[id])
    }
  }
  return 2 ** Math.ceil(Math.log2(peak))
}

// Split at missing samples rather than implying uninterrupted data during outages.
function trace(samples, id, x, y, bottom, gap) {
  let line = '', area = '', segment = '', first, last
  const dots = []
  function finish() {
    if (!segment) return
    if (first === last) dots.push(first)
    else {
      line += segment
      area += `${segment}V${bottom}H${first.x}Z`
    }
    segment = ''
  }
  for (const {time, values} of samples) {
    const value = values[id]
    if (!Number.isFinite(value)) { finish(); continue }
    if (segment && time - last.time > gap) finish()
    const point = {x: x(time), y: y(value), time}
    if (!segment) {
      first = point
      segment = `M${point.x},${point.y}`
    } else {
      const mid = (last.x + point.x) / 2
      segment += `C${mid},${last.y} ${mid},${point.y} ${point.x},${point.y}`
    }
    last = point
  }
  finish()
  return {line, area, dots}
}

export default function Chart({series, history, seconds = 30, grid = true, tooltip = true, compact, axis = true, interval = 1}) {
  const root = React.useRef(null)
  const uid = React.useId()
  const [{width, height}, resize] = React.useState({width: 300, height: compact ? 80 : 120})
  const [cursor, setCursor] = React.useState(null)
  React.useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect))
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])
  React.useEffect(() => { if (!tooltip) setCursor(null) }, [tooltip])

  const end = history.at(-1)?.time ?? 0
  const span = seconds * 1000
  const samples = history.filter(row => row.time >= end - span)
  const network = series.some(({id}) => id === 'rx' || id === 'tx')
  const scale = network ? networkScale(samples, series) : 100
  const left = network ? 65 : 36, right = Math.max(left + 1, width - 6)
  const top = 8, bottom = Math.max(top + 1, height - (axis ? 20 : 7))
  const x = time => right - (end - time) / span * (right - left)
  const y = value => bottom - clamp(value / scale, 0, 1) * (bottom - top)
  const ticks = right - left < 160 ? 2 : seconds % 3 === 0 ? 3 : 4
  const paths = series.map(({id, color}, i) => ({id, color, fillId: `${uid}-area-${i}`,
    ...trace(samples, id, x, y, bottom, interval * 2500)}))
  const interactive = tooltip && samples.length > 0
  const target = cursor?.time ?? end - (cursor?.age ?? 0)
  const index = samples.reduce((best, row, i) =>
    Math.abs(row.time - target) <= Math.abs(samples[best].time - target) ? i : best, 0)
  const nearSample = Math.abs((samples[index]?.time ?? 0) - target) <= interval * 1250
  const active = interactive && cursor && nearSample ? samples[index] : null
  const cx = active ? x(active.time) : 0
  const age = active ? (end - active.time) / 1000 : 0
  const timeLabel = age === 0 ? 'Now' : `${+age.toFixed(1)}s ago`
  const format = n => !Number.isFinite(n) ? '—' : network ? rate(n, true) : `${n.toFixed(1)}%`
  const summary = series.map(({id, label}) => `${label} ${format(samples.at(-1)?.values[id])}`).join(', ')

  function point(event) {
    if (!interactive) return
    const px = event.clientX - event.currentTarget.getBoundingClientRect().left
    setCursor({age: clamp((right - px) / (right - left), 0, 1) * span})
  }
  function key(event) {
    if (!interactive) return
    const positions = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: samples.length - 1}
    if (event.key !== 'Escape' && !(event.key in positions)) return
    event.preventDefault()
    event.stopPropagation()
    setCursor(event.key === 'Escape' ? null : {time: samples[clamp(positions[event.key], 0, samples.length - 1)].time})
  }
  return <div className={`fgChart${compact ? ' fgChartCompact' : ''}`} ref={root}
    role="group" aria-label={`${summary}. Last ${seconds} seconds.${interactive ? ' Use arrow keys to inspect history.' : ''}`}
    tabIndex={interactive ? 0 : undefined} aria-describedby={active ? uid : undefined}
    onPointerMove={point} onPointerEnter={point} onPointerLeave={() => setCursor(null)}
    onFocus={e => { if (interactive && e.currentTarget.matches(':focus-visible')) setCursor({age: 0}) }}
    onKeyDown={key} onBlur={() => setCursor(null)}>
    <svg width="100%" height="100%" aria-hidden="true">
      <defs>{paths.map(({fillId, color}) => <linearGradient key={fillId} id={fillId} x2="0" y2="1">
        <stop stopColor={color} stopOpacity=".24"/>
        <stop offset="100%" stopColor={color} stopOpacity=".035"/>
      </linearGradient>)}</defs>
      {grid && <g className="fgChartGrid">
        {(compact ? [1, .5] : [1, .75, .5, .25]).map(t =>
          <line key={t} x1={left} x2={right} y1={y(t * scale)} y2={y(t * scale)}/>)}
      </g>}
      <path d={`M${left},${top}V${bottom}H${right}`} stroke="var(--line)" fill="none"/>
      {(height<72?[1,0]:!compact&&height>137?[1,.75,.5,.25,0]:[1,.5,0]).map(t => <text key={t} textAnchor="end" x={left - 6} y={y(t * scale) + 3.5}>
        {network ? rate(t * scale) : `${100 * t}%`}
      </text>)}
      {axis && Array.from({length: ticks + 1}, (_, i) => {
        const s = seconds * (1 - i / ticks)
        return <text key={i} x={left + i / ticks * (right - left)} y={height - 5}
          textAnchor={i === ticks ? 'end' : i ? 'middle' : 'start'}>
          {i === ticks ? 'Now' : `−${+s.toFixed(1)}s`}
        </text>
      })}
      {paths.length<=2&&paths.map(({id, fillId, area}) => <path key={id} d={area} fill={`url(#${fillId})`}/>)}
      {paths.map(({id, line, dots, color}) => <g key={id}>
        <path className="fgChartLine" data-series={id} d={line} stroke={color} fill="none"/>
        {Number.isFinite(samples.at(-1)?.values[id])&&<circle cx={right} cy={y(samples.at(-1).values[id])} r="3" fill={color} stroke="var(--panel)" strokeWidth="1.2"/>}
        {dots.map(dot => <circle key={dot.time} cx={dot.x} cy={dot.y} r="2.4" fill={color}/>)}
      </g>)}
      {active && <g className="fgChartCrosshair">
        <line x1={cx} x2={cx} y1={top} y2={bottom} strokeDasharray="3 3" stroke="var(--muted)"/>
        {series.map(({id, color}) => Number.isFinite(active.values[id]) &&
          <circle key={id} cx={cx} cy={y(active.values[id])} r="3.5" fill={color} stroke="var(--panel)" strokeWidth="1.5"/>)}
      </g>}
    </svg>
    {active && <div className="fgChartTip" role="tooltip" id={uid} aria-live="polite"
      style={{'--tip-width':`min(100%, ${network?172:131}px)`,...(cx > width / 2 ? {right: `min(${width - cx + 10}px, 100% - var(--tip-width))`} : {left: `min(${cx + 10}px, 100% - var(--tip-width))`})}}>
      <div>{timeLabel}</div>
      {series.map(({id, label, color}) => <div key={id} className="fgChartValue">
        <i style={{background: color}}/><span>{label}</span><strong>{format(active.values[id])}</strong>
      </div>)}
    </div>}
  </div>
}
