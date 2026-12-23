import assert from 'node:assert/strict'
import test from 'node:test'
import { parseGpu } from '../index.js'
import {snapshot,preferences,groupsFor} from './src/model.js'
import {createFeed} from './src/feed.js'

test('shared view survives Local → SSH → Local without sharing data',t=>{
  const local=snapshot({cpu:{cpuUsage:40},gpu:[{gpuUsage:1},{gpuUsage:20}]}).metrics
  const ssh=snapshot({cpu:{cpuUsage:6}}).metrics
  const view={...preferences(local,null),enabled:['cpu','gpu','gpu 2'],layout:'stacked',seconds:300}
  const store=new Map([['film-graph-resources.view.v2:local',JSON.stringify(view)]])
  for(const [key,value] of Object.entries({window:new EventTarget(),document:{hidden:true},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]})
  }
  t.mock.timers.enable({apis:['setTimeout']})
  const a=createFeed('local'),b=createFeed('ssh')
  const offA=a.subscribe(()=>{}),offB=b.subscribe(()=>{})
  try{
    assert.deepEqual(b.saved,view);assert.notEqual(a.history,b.history)
    const remote=preferences(ssh,b.saved)
    assert.deepEqual(groupsFor(ssh,remote).flat().map(m=>m.id),['cpu'])
    b.save({...remote,interval:5,grid:false})
    assert.equal(a.saved.interval,5);assert.equal(a.saved.grid,false)
    assert.deepEqual(groupsFor(local,preferences(local,a.saved)).flat().map(m=>m.id),['cpu','gpu','gpu 2'])
    assert.deepEqual(createFeed('another').saved,a.saved)
  }finally{offA();offB()}
})

test('combined units, unavailable metrics and distinct GPUs',()=>{
  const {metrics,point}=snapshot({time:123,cpu:{cpuUsage:0,memoryTotal:8,memoryUsage:3},gpu:[{gpuUsage:50},{gpuUsage:70,memoryUsage:2,memoryTotal:4}],network:{rx:0,tx:25}})
  const initial=preferences(metrics,null)
  assert.deepEqual(groupsFor(metrics,initial).map(group=>group.map(m=>m.id)),[['cpu','ram']])
  assert.equal(point.values.ram,37.5);assert.equal(point.values['vram 2'],50)
  const config=preferences(metrics,{order:['gpu 2','gpu','gpu'],enabled:initial.order,seconds:0,interval:-1})
  assert.deepEqual(groupsFor(metrics,config).map(group=>group.map(m=>m.id)),[['gpu 2','gpu','cpu','ram','vram 2'],['network']])
  assert.equal(config.seconds,30);assert.equal(config.interval,1)
  assert.equal(groupsFor(metrics,{...config,layout:'stacked'}).length,6)
})

test('GPU samples preserve device names, convert MiB to GiB and keep missing readings null', () => {
  const csv = 'Card A, 50, 512, 8192, 61\r\nCard B, PCI, 0, 0, 4096, N/A\r\n'
  assert.deepEqual(parseGpu(csv), [
    { device: 'Card A', gpuUsage: 50, memoryUsage: 0.5, memoryTotal: 8, temperature: 61 },
    { device: 'Card B, PCI', gpuUsage: 0, memoryUsage: 0, memoryTotal: 4, temperature: null },
  ])
  assert.deepEqual(parseGpu(''), [])
})

test('the built client exposes a factory under the Graph Resources bundle ID', async () => {
  let bundle
  globalThis.window = { __ModuleLoader__: { load(value) { bundle = value } } }
  try {
    await import('../client.js')
    assert.equal(bundle.id, '@film6912/dsh-graph-resources')
    assert.equal(typeof bundle.factory, 'function')
  } finally {
    delete globalThis.window
  }
})
