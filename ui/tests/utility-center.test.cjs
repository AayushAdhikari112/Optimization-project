const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {dispatch,assess,storage,createProfiles}=require('../utility-service.cjs')
const {summarize,frameReport}=require('../modules/js/measurements.js')

async function fixture(t) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'opticore-test-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  return dir
}
test('health has no minimum floor and incomplete readings are unscored',()=>{
  assert.equal(assess({cpu:85,ramPct:85,diskPct:90}).score,0)
  assert.equal(assess({cpu:null,ramPct:10,diskPct:40}).score,null)
  assert.equal(assess({cpu:0,ramPct:0,diskPct:0}).score,100)
})
test('comparison averages measured values only',()=>{
  const data=summarize([{cpu:0,ramPct:52},{cpu:20,ramPct:54,gpuLoad:null}])
  assert.equal(data.cpu,10)
  assert.equal(data.ramPct,53)
  assert.equal(data.gpuLoad,null)
})
test('gaming report isolates the largest stream and computes slow frames',()=>{
  const csv=['ProcessID,FrameTime,SwapChainAddress','2,400,a','1,100,a',...Array(999).fill('1,10,a')].join('\n')
  const result=frameReport(csv)
  assert.equal(result.frames.length,1000)
  assert.equal(result.fps,99.1)
  assert.equal(result.low,52.6)
  assert.equal(result.tail,10)
  assert.equal(frameReport('MsBetweenPresents\n16.67').low,null)
  assert.throws(()=>frameReport('bad\n1'))
})
test('scan groups nested files and leaves the folder intact',async t=>{
  const home=await fixture(t)
  const dir=path.join(home,'Downloads','folder')
  await fs.mkdir(dir,{recursive:true})
  await fs.writeFile(path.join(dir,'one'),'ABC')
  await fs.writeFile(path.join(dir,'two'),'DE')
  const result=await storage('Downloads',home)
  assert.equal(result.bytes,5)
  assert.deepEqual(result.groups,[{name:'folder',size:5}])
  assert.equal(result.files[0].size,3)
  assert.equal((await fs.readdir(dir)).length,2)
  await assert.rejects(storage('..',home))
})
test('unknown actions, packages and repairs are refused',async()=>{
  await assert.rejects(dispatch('unknown'))
  await assert.rejects(dispatch('package',{mode:'upgrade',id:'invalid'}))
  await assert.rejects(dispatch('repair',{kind:'unknown'}))
})
async function profileFixture(t) {
  const file=path.join(await fixture(t),'log.json')
  const state={active:'A',options:['A','B','C'].map(id=>({id}))}
  const run=createProfiles(file,async()=>({...state}),async id=>{state.active=id})
  return {run,state}
}
test('plan changes are verified before undo and external changes are preserved',async t=>{
  const {run,state}=await profileFixture(t)
  const {log}=await run('apply',{id:'B'})
  assert.equal(log[0].verified,true)
  state.active='C'
  await assert.rejects(run('undo',{at:log[0].at}))
  assert.equal(state.active,'C')
  state.active='B'
  await run('undo',{at:log[0].at})
  assert.equal(state.active,'A')
  await assert.rejects(run('apply',{id:'missing'}))
})
test('watch restores on exit and when stopped',async t=>{
  const {run,state}=await profileFixture(t)
  await run('watch',{app:'Game.exe',id:'B'})
  await run('tick',{names:['game.exe']})
  assert.equal(state.active,'B')
  await run('tick',{names:[]})
  assert.equal(state.active,'A')
  await run('tick',{names:['game.exe']})
  await run('stop')
  assert.equal(state.active,'A')
  assert.equal((await run('view')).rule,undefined)
})
test('watch does not overwrite an external plan selection',async t=>{
  const {run,state}=await profileFixture(t)
  await run('watch',{app:'Game.exe',id:'B'})
  await run('tick',{names:['game.exe']})
  state.active='C'
  await run('tick',{names:[]})
  assert.equal(state.active,'C')
  assert.equal((await run('view')).rule,undefined)
})

