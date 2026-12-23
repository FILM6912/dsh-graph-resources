import {readFile, readdir} from 'node:fs/promises'

// Use per-device deltas: a disappearing adapter must not subtract from another's traffic.
export function activity(previous, current) {
  const elapsed = current?.ms - previous?.ms
  let diskUsage = null, network = null
  if (elapsed > 0) {
    for (const [name, value] of Object.entries(current.disk || {})) {
      const delta = value - previous.disk?.[name]
      if (!(delta >= 0)) continue
      // Linux counts busy milliseconds; Windows counts idle milliseconds.
      const busy = current.idle ? elapsed - delta : delta
      diskUsage = Math.max(diskUsage ?? 0, Math.min(100, 100 * busy / elapsed))
    }
    for (const [name, pair] of Object.entries(current.net || {})) {
      const before = previous.net?.[name]
      const rx = pair[0] - before?.[0], tx = pair[1] - before?.[1]
      if (!(rx >= 0 && tx >= 0)) continue
      network ??= {rx: 0, tx: 0}
      network.rx += rx * 1000 / elapsed
      network.tx += tx * 1000 / elapsed
    }
  }
  return {diskUsage, network}
}

export function procCounters(disks, interfaces, devices) {
  const disk = {}, net = {}
  for (const line of disks.trim().split('\n')) {
    const fields = line.trim().split(/\s+/), name = fields[2]
    if (devices.includes(name) && !/^(loop|ram|zram|dm-|md\d)/.test(name) && Number(fields[12]) >= 0)
      disk[name] = Number(fields[12])
  }
  for (const line of interfaces.split('\n')) {
    const [name, values] = line.trim().split(':')
    if (!values || name === 'lo') continue
    const bytes = values.trim().split(/\s+/).map(Number)
    if (bytes[0] >= 0 && bytes[8] >= 0) net[name] = [bytes[0], bytes[8]]
  }
  return {ms: performance.now(), disk, net}
}

export async function linuxCounters() {
  return procCounters(...await Promise.all([
    readFile('/proc/diskstats', 'utf8').catch(() => ''),
    readFile('/proc/net/dev', 'utf8').catch(() => ''),
    readdir('/sys/block').catch(() => []),
  ]))
}
