const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const { join } = require('node:path')

// Exercise the renderer's initial output with isolated fixture data, without
// invoking Windows operations or relying on a graphical test session.
test('all utility panels render their initial state and escape process names', async () => {
  const fixtures = {
    health: { score:100, issues:[], good:['OK'] }, admin:false,
    processes:{list:[{name:'<test>',pid:42,cpu:0,mem:35}]},
    'catalog:get':{apps:[{id:'sample',name:'Sample'}]},
    startup:[{Name:'Sample'}],winget:'test',recorder:false,
    plans:{options:[{id:'a',name:'Plan A'}],active:'a',log:[]}
  }
  const nodes = new Map()
  function node(selector) {
    if(!nodes.has(selector)) nodes.set(selector,{
      value:'',innerHTML:'',textContent:'',querySelector:node,
      insertAdjacentHTML(_,html){this.innerHTML+=html},
      setAttribute(){},removeAttribute(){}
    })
    return nodes.get(selector)
  }
  const window = {ipcRenderer:{async invoke(channel,id){
    const key=channel==='utility'?id:channel
    if(!Object.hasOwn(fixtures,key)) throw Error('Unexpected call '+key)
    return fixtures[key]
  }}}
  const context=vm.createContext({
    window,document:{getElementById:node},localStorage:{getItem:()=>null},
    setInterval(){},clearInterval(){},navigateTo:()=>window.renderUtility()
  })
  for(const file of ['measurements','utility-center']) {
    vm.runInContext(fs.readFileSync(join(__dirname,'../modules/js/'+file+'.js'),'utf8'),context)
  }
  const panels={doctor:'Scan again',tasks:'Search name',history:'Last hour',compare:'Record baseline',
    storage:'Analyze folder',software:'Check updates',startup:'Startup Apps',gaming:'Import CSV',
    repair:'Verify system files',power:'Apply plan',recovery:'View restore points'}
  for(const [id,label] of Object.entries(panels)){
    nodes.clear()
    await window.openUtility(id)
    assert.ok(node('.uc-controls').innerHTML.includes(label),id+' '+node('.uc-status').textContent)
    if(id==='tasks') assert.match(node('.uc-content').innerHTML,/&lt;test&gt;/)
    if(id==='power') assert.match(node('.uc-content').innerHTML,/Plan A/)
    if(id==='doctor') assert.match(node('.uc-content').innerHTML,/100\/100/)
    if(id==='gaming') assert.match(node('.uc-status').textContent,/Capture unavailable/)
  }
})

