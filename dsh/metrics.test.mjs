import test from 'node:test'
import assert from 'node:assert/strict'
import {activity, procCounters} from './activity.js'
import {sampler} from './index.js'
import {mergeCards} from './windows.js'

test('Linux counts whole disks, excludes loopback and uses actual elapsed time', () => {
  const sample = (ms, io, received, sent) => ({...procCounters(
    `8 0 sda 1 2 3 4 5 6 7 8 9 ${io} 11\n8 1 sda1 1 2 3 4 5 6 7 8 9 ${ms} 11`,
    `lo: ${ms} 0 0 0 0 0 0 0 ${ms}\neth0: ${received} 0 0 0 0 0 0 0 ${sent}`, ['sda']), ms})
  const first = sample(100, 25, 1024, 2)
  assert.deepEqual(activity(null, first), {diskUsage:null, network:null})
  assert.deepEqual(activity(first, sample(2100, 525, 2048, 18)), {diskUsage:25, network:{rx:512, tx:8}})
})

test('Windows idle counters: busiest disk, new interfaces and counter resets', () => {
  const first = {ms:100, disk:{a:2, b:2}, net:{reset:[100,20], removed:[500,0]}}
  const next = {ms:1100, idle:true, disk:{a:1002, b:102}, net:{reset:[1,10], added:[500,0]}}
  assert.deepEqual(activity(first, next), {diskUsage:90, network:null})
  assert.deepEqual(activity(next, next), {diskUsage:null, network:null})
  assert.deepEqual(activity(next, null), {diskUsage:null, network:null})
})

test('NVIDIA data wins over duplicate CIM readings, retaining other adapters', () => {
  const nv = {device:'NVIDIA', temperature:43}
  const cards = [{name:'NVIDIA', vendor:0x10de, id:'03'}, {name:'AMD', id:'02', used:2**30, total:2**32, usage:101}, {name:'Intel', id:'01', usage:0}]
  assert.deepEqual(mergeCards([nv], cards), [nv,
    {device:'Intel', gpuUsage:0, memoryUsage:null, memoryTotal:null, temperature:null},
    {device:'AMD', gpuUsage:100, memoryUsage:1, memoryTotal:4, temperature:null}])
  assert.equal(mergeCards([], cards).length, 3)
})

test('live sampler coalesces parallel requests and preserves drive arrays', async t => {
  const read = sampler()
  t.after(read.dispose)
  const request = read()
  assert.equal(read(), request)
  const first = await request
  assert.ok(Array.isArray(first.drive))
  assert.ok(Array.isArray(first.gpu))
  assert.equal(first.network, null)
  assert.equal(first.diskUsage, null)
})
