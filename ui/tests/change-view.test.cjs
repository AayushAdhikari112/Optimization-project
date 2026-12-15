const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {dispatch}=require('../change/service.cjs')
function load(file){return fs.readFileSync(path.join(__dirname,'..',file),'utf8')}

test('catalog, filters and read-only change views render using local fixtures',async()=>{
  const nodes=new Map()
  function node(key) {
    if(!nodes.has(key))nodes.set(key,{
      value:'',innerHTML:'',textContent:'',addEventListener(){},querySelector:node,
      replaceChildren(){this.innerHTML=''}
    })
    return nodes.get(key)
  }
  const summary=await dispatch('inventory')
  const response={inventory:summary,history:[],detect:{release:'26H2',edition:'Core',build:26300,arch:'x64',managed:false,values:{}}}
  const window={ipcRenderer:{invoke:async(_,action)=>response[action]}}
  const context=vm.createContext({window,document:{getElementById:node},clearInterval(){},navigateTo:()=>window.renderChanges()})
  vm.runInContext(load('modules/js/change-center.js'),context)
  await window.openChanges('catalog')
  assert.equal(node('.cc-count').textContent,'112 of 112')
  node('#cc-query').value='sysmain'
  node('#cc-query').oninput()
  assert.match(node('.cc-list').innerHTML,/SysMain/)
  node('#cc-risk').value='Advanced'
  node('#cc-risk').onchange()
  assert.equal(node('.cc-count').textContent,'0 of 112')
  for(const [id,expected] of Object.entries({preferences:'Preview changes',audit:'Download report',connection:'Run test',watch:'Start watching',schedule:'Start checks',setup:'Preview XML'})){
    await window.openChanges(id)
    assert.ok(node('.cc-body').innerHTML.includes(expected),id+' '+node('.cc-status').textContent)
  }
})
test('isolated preload only exposes named requests and no raw execution',async()=>{
  const exposed={},calls=[]
  const electron={
    contextBridge:{exposeInMainWorld:(name,api)=>{exposed[name]=api}},
    ipcRenderer:{invoke:(...args)=>calls.push(args)}
  }
  vm.runInNewContext(load('preload.cjs'),{require:name=>{assert.equal(name,'electron');return electron}})
  for(const key of ['run-command','clean-path','toggle-startup-item','set-power-plan','open-path']){
    await assert.rejects(exposed.ipcRenderer.invoke(key),/unavailable/)
  }
  await exposed.ipcRenderer.invoke('change','inventory')
  assert.deepEqual(calls,[['change','inventory']])
})
test('all probes and desktop tool names are constrained by catalog and code',async()=>{
  await assert.rejects(dispatch('inspect',{id:'custom'}))
  await assert.rejects(dispatch('unknown'))
  const {inventory}=await dispatch('inventory')
  const desktop=load('change/desktop.cjs')
  for(const entry of inventory.filter(e=>e.desktop)){
    assert.ok(desktop.includes("'"+entry.desktop+"'") || desktop.includes(entry.desktop+':'))
  }
})

