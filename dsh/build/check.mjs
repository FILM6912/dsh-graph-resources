import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {apply} from '../index.js'
let route,cleanup
apply({effect:f=>{const c=f();if(c)cleanup=c},workspaceRegistry:{get:id=>id==='local'?{path:process.cwd()}:id==='ssh'&&process.env.TEST_MIRROR?{path:process.env.TEST_MIRROR}:null},connection:{fetch:{register:r=>{route=r}}}})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
const page=await browser.newPage({viewport:{width:900,height:1032}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(10000)
page.on('console',m=>console.log(m.text().slice(0,150)))
await page.route('http://test.local/**',async r=>{
  const url=new URL(r.request().url())
  if(url.pathname===route.path){const res=await route.fetch(new Request(url));return r.fulfill({status:res.status,json:await res.json()})}
  return r.fulfill({contentType:'text/html',body:'<div style="width:273px;background:#191919"><div id="app"></div><div data-sidebar-scrollport></div></div>'})
})
await page.goto('http://test.local/')
const boot=await build({stdin:{contents:`import React from 'react';import * as dom from 'react-dom';import {createRoot} from 'react-dom/client';window.__ModuleLoader__={load(m){m.factory(n=>n==='react'?React:dom).apply({slots:{inject:(n,f)=>f(),register:(o,C)=>{if(o.name==='shell.overlay'){
  const root=createRoot(document.querySelector('#app'));window.swap=id=>root.render(React.createElement(C,{wide:true,useSessions:f=>f({byId:{a:{id,retainedBy:{mainView:1}}}}),useWorkspaces:f=>f({phase:'ready',items:[{workspaceId:id,sessionIds:[id],title:id}]})}));window.swap('local')
}}}})}}`,resolveDir:process.cwd()},bundle:true,write:false})
await page.addScriptTag({content:boot.outputFiles[0].text})
await page.addScriptTag({path:'../client.js'})
const ready=()=>page.waitForFunction(()=>document.querySelector('[data-series=cpu]')?.getAttribute('d')?.length>50,null,{timeout:15000})
await ready()
for(const selector of ['.fgDock','.fgDock>.fgPanel']){
  const style=await page.locator(selector).evaluate(el=>{
    const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopWidth,s.borderRadius,s.boxShadow]
  })
  assert.deepEqual(style,['rgba(0, 0, 0, 0)','0px','0px','none'])
}
const chart=page.locator('.fgChart').first()
const tip=page.getByRole('tooltip')
assert.equal(await tip.count(),0)
await chart.hover({position:{x:(await chart.boundingBox()).width-7,y:25}})
await tip.waitFor();assert.match(await tip.innerText(),/CPU.*\d+\.\d%/s)
assert.match(await tip.evaluate(el=>getComputedStyle(el).backgroundColor),/^rgb\(/)
await page.locator('.fgHead').hover();await tip.waitFor({state:'hidden'})
if(process.env.TEST_AUTO){
  await page.setViewportSize({width:900,height:740})
  await page.evaluate(()=>document.querySelector('#app').parentElement.style.width='312px')
  await page.locator('.settings-btn').click()
  // Optional providers warm up independently; CPU history can be ready first.
  for(const name of ['GPU','VRAM','Disk'])await page.getByRole('switch',{name,exact:true}).click({timeout:20000})
  await page.locator('.fgSave').click()
  const fit=()=>page.locator('.fgScroll').evaluate(el=>({visible:el.clientHeight,content:el.scrollHeight,graphs:el.querySelectorAll('.fgChartLine').length}))
  const result=await fit();console.log(result)
  assert.equal(result.graphs,5);assert.ok(result.content<=result.visible+1,'Combined graph below fold')
  assert.ok((await chart.boundingBox()).height>=78)
  await page.locator('.fgGrip').press('ArrowDown')
  const shorter=await fit();assert.ok(shorter.content<=shorter.visible+1)
  await page.locator('.fgGrip').press('Home')
  await page.setViewportSize({width:900,height:1090})
  await page.evaluate(()=>document.querySelector('#app').parentElement.style.width='374px')
  await page.locator('.settings-btn').click()
  await page.getByRole('switch',{name:'Network',exact:true}).click()
  await page.locator('.fgSave').click()
  const all=await fit();assert.equal(all.graphs,7);assert.ok(all.content<=all.visible+1)
  const names=page.locator('.fgDevices span')
  assert.ok(await names.count()>=2);assert.ok(await names.first().isVisible());assert.ok(await names.nth(1).isVisible())
  const heights=await page.locator('.fgPlot').evaluateAll(nodes=>nodes.map(n=>n.clientHeight))
  console.log('Plot heights:',heights);assert.ok(heights[0]>=145&&heights[1]>=65)
  const cpu=page.locator('.fgStat').first()
  await cpu.click();assert.equal(await chart.locator('.fgChartLine').count(),1)
  await cpu.click();assert.equal(await chart.locator('.fgChartLine').count(),5)
  await page.locator('.settings-btn').click()
  const auto=page.getByRole('switch',{name:'Auto height'})
  assert.equal(await auto.getAttribute('aria-checked'),'true')
  await auto.click();await page.locator('.fgSave').click()
  await page.locator('.settings-btn').click();assert.equal(await auto.getAttribute('aria-checked'),'false')
  await page.locator('.fgReset').click();await page.locator('.fgSave').click()
  await page.setViewportSize({width:900,height:1032})
}
async function dragBy(delta){
  const grip=page.locator('.fgGrip'),dock=page.locator('[data-film-graph-dock]')
  const {x,y}=await grip.boundingBox(),before=(await dock.boundingBox()).height
  await page.mouse.move(x+60,y+6);await page.mouse.down();await page.mouse.move(x+60,y+6-delta,{steps:6});await page.mouse.up()
  await page.waitForFunction(h=>Math.abs(document.querySelector('[data-film-graph-dock]').offsetHeight-h)<2,before+delta,{timeout:2500})
}
await page.locator('.settings-btn').click()
await page.emulateMedia({reducedMotion:'reduce'})
await page.getByText('Stacked',{exact:true}).click()
await page.mouse.move(0,0)
await page.locator('.fgSettings').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished))})
for(const brand of ['#f8f9fa','#161719']){
  await page.evaluate(color=>document.documentElement.style.setProperty('--dsw-alias-brand-primary',color),brand)
  const colors=await page.locator('.fgLayouts [aria-pressed=true],.fgSave,.fgSwitch[aria-checked=true] i').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor))
  assert.ok(colors.length>=4&&colors.every(c=>c==='rgb(37, 99, 235)'),colors.join(', '))
}
assert.match(await page.locator('.fgSettings').evaluate(el=>getComputedStyle(el).backgroundColor),/^rgb\(/)
await page.getByLabel('Reorder RAM').press('ArrowUp')
await page.locator('[name=seconds]').selectOption('60')
await page.getByRole('switch',{name:'Show grid'}).click()
await page.locator('.fgSave').click()
assert.equal(await page.locator('.fgChart').count(),2)
assert.equal(await page.locator('.fgChartGrid').count(),0)
assert.equal(await page.locator('.fgStat b').first().innerText(),'RAM')
assert.match(await chart.getAttribute('aria-label'),/60 seconds/)
await page.evaluate(()=>{window.resizes=0;window.addEventListener('resize',()=>window.resizes++)})
async function fits(){
  await page.waitForFunction(()=>{
    const area=document.querySelector('.fgScroll')
    return area&&area.scrollWidth<=area.clientWidth+1&&[...area.querySelectorAll('.fgPlot')].every(el=>el.clientHeight>0&&Math.abs(el.clientHeight-el.querySelector('svg').clientHeight)<2)
  },null,{timeout:3000})
}
await dragBy(-157)
await fits()
await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<aside data-rw-ide-tree style="width:235px;display:flex;flex-direction:column;height:80vh"><div style="flex:1">Explorer</div></aside>'))
await dragBy(85)
await fits()
if(await page.evaluate(()=>window.resizes))throw Error('Global resize during drag')
await page.locator('.fgGrip').dblclick()
await page.waitForFunction(()=>!localStorage.getItem('film-graph-resources.dock-height'),null,{timeout:2000})
console.log('Resize and reset OK')
await page.locator('[data-rw-ide-tree] .settings-btn').click({timeout:3000})
const modal=page.locator('.fgSettings')
assert.equal(await modal.locator('[name=seconds]').inputValue(),'60')
await modal.locator('.fgReset').click()
await page.setViewportSize({width:340,height:480})
if(await modal.evaluate(el=>el.scrollWidth>el.clientWidth||el.querySelector('.fgSettingsBody').scrollWidth>el.querySelector('.fgSettingsBody').clientWidth))throw Error('overflow')
await page.keyboard.press('Escape');await modal.waitFor({state:'hidden',timeout:2000});console.log('Settings OK')
assert.equal(await page.locator('.fgChart').count(),2)
await page.locator('.settings-btn').click();await modal.locator('.fgReset').click();await modal.locator('.fgSave').click()
assert.equal(await page.locator('.fgChart').count(),1)
if(process.env.TEST_MIRROR){
  for(const [key,match] of [['ssh',/SSH/],['bad',/Unavailable/],['local',/Local/]]){
    await page.evaluate(k=>window.swap(k),key);await page.getByText(match).first().waitFor({timeout:9500})
    if(key!=='local'&&await page.getByText(/Local/).count())throw Error('Local leak')
    console.log(key,await page.locator('.fgStat small').allTextContents())
  }
}
await page.evaluate(()=>document.querySelector('[data-rw-ide-tree]').remove())
await page.locator('[data-sidebar-scrollport] + [data-film-graph-dock] .settings-btn').waitFor({timeout:3000})
console.log('IDE → Standard OK')
assert.deepEqual(errors,[])
}finally{cleanup();await browser.close()}
