import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

// One request-driven worker avoids starting PowerShell and loading CIM on every poll.
// Match GPU performance instances to DirectX by adapter LUID, not enumeration order.
const script = String.raw`
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$ErrorActionPreference = 'Stop'
$clock = [Diagnostics.Stopwatch]::StartNew()
$refresh = 0
while ($null -ne [Console]::ReadLine()) {
  $disk = @{}; $net = @{}; $memory = @{}; $engines = @{}
  try {
    foreach ($d in Get-CimInstance Win32_PerfRawData_PerfDisk_PhysicalDisk) {
      if ($d.Name -ne '_Total' -and $null -ne $d.PercentIdleTime) {
        $disk[$d.Name] = $d.PercentIdleTime / 10000
      }
    }
  } catch {}
  $ms = $clock.ElapsedMilliseconds
  foreach ($n in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($n.OperationalStatus -ne 'Up' -or $n.NetworkInterfaceType -eq 'Loopback') {continue}
    try {
      $s = $n.GetIPStatistics()
      $net[$n.Id] = @($s.BytesReceived, $s.BytesSent)
    } catch {}
  }
  if ($ms -ge $refresh) {
    $adapters = @{}
    foreach ($a in Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\DirectX\*' -ErrorAction SilentlyContinue) {
      if ($a.Description -and $null -ne $a.AdapterLuid -and $a.VendorId -ne 0x1414) {
        $id = '{0:x16}' -f [long]$a.AdapterLuid
        $adapters[$id] = @{name=$a.Description; total=$a.DedicatedVideoMemory; vendor=$a.VendorId}
      }
    }
    $refresh = $ms + 30000
  }
  try {
    foreach ($m in Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUAdapterMemory) {
      if ($m.Name -match 'luid_0x(\w{8})_0x(\w{8})_phys_') {
        $memory[$Matches[1]+$Matches[2]] = $m.DedicatedUsage
      }
    }
  } catch {}
  try {
    $rows = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter 'UtilizationPercentage > 0'
    foreach ($r in $rows) {
      if ($r.Name -match 'luid_0x(\w{8})_0x(\w{8})_phys_(\d+_eng_\d+)') {
        $id = $Matches[1]+$Matches[2]
        if (!$engines[$id]) {$engines[$id] = @{}}
        $engines[$id][$Matches[3]] += $r.UtilizationPercentage
      }
    }
  } catch {$engines = $null}
  $cards = @(foreach ($id in $adapters.Keys) {
    if ($memory.ContainsKey($id) -or ($engines -and $engines.ContainsKey($id))) {
      $card = $adapters[$id].Clone()
      $card.used = $memory[$id]
      $card.id = $id
      $card.usage = $null
      if ($null -ne $engines) {
        $card.usage = 0
        foreach ($load in $engines[$id].Values) {$card.usage = [Math]::Max([double]$card.usage, [double]$load)}
      }
      $card
    }
  })
  $out = @{ms=$ms; idle=$true; disk=$disk; net=$net; cards=$cards}
  [Console]::WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
}`

export function mergeCards(nvidia, cards = []) {
  const extra = cards.filter(c => !nvidia.length || c.vendor !== 0x10de)
    .sort((a, b) => a.id.localeCompare(b.id))
  return nvidia.concat(extra.map(c => ({
    device: c.name,
    gpuUsage: c.usage == null ? null : Math.min(100, c.usage),
    memoryUsage: c.used == null ? null : c.used / 2**30,
    memoryTotal: c.total > 0 ? c.total / 2**30 : null,
    temperature: null,
  })))
}

export function windowsReader(executable) {
  let worker
  function close(w) {
    if (!w || worker !== w) return
    worker = undefined
    clearTimeout(w.timer)
    w.child.kill()
    w.resolve?.(null)
  }
  function open() {
    const child = spawn(executable, ['-NoProfile', '-NonInteractive', '-Command', script],
      {windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']})
    const w = {child}
    for (const stream of [child, child.stdin, child.stdout]) stream.on('error', () => close(w))
    child.on('close', () => close(w))
    createInterface({input: child.stdout}).on('line', line => {
      if (worker !== w || !w.resolve) return
      try {
        w.resolve(JSON.parse(line))
        w.resolve = null
        clearTimeout(w.timer)
        w.timer = setTimeout(() => close(w), 12000)
      } catch { close(w) }
    })
    return w
  }
  return {
    read() {
      const w = worker ??= open()
      clearTimeout(w.timer)
      return new Promise(resolve => {
        w.resolve = resolve
        w.timer = setTimeout(() => close(w), 4500)
        w.child.stdin.write('\n')
      })
    },
    dispose() { close(worker) },
  }
}
