const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {engine,Journal,parseProfile,compatibility}=require('../change/engine.cjs')
const {trialSummary}=require('../modules/js/measurements.js')
const {scripts}=require('../change/inspect.cjs')
const inventory=require('../change/inventory.json')
const profile={version:1,ids:['extensions','hidden']}
const dword=value=>({kind:'DWord',value,exists:true})
function fixture(t){
  const device={sid:'test-user',arch:'x64',build:'26300',edition:'Core',managed:false,policy:false,available:true,
    values:{extensions:{exists:false},hidden:dword(2),hideExtensions:{exists:false}}}
  const writes=[]
  const adapter={
    detect:async()=>structuredClone(device),
    write:async(id,from,to)=>{assert.deepEqual(device.values[id],from);writes.push(id);device.values[id]=to}
  }
  const journal=new Journal(':memory:')
  t.after(()=>journal.close())
  return {api:engine(adapter,journal),adapter,device,writes,journal}
}
test('catalog has all 112 distinct IDs across 14 categories and only named probes',()=>{
  assert.deepEqual(inventory.map(r=>r.id),Array.from({length:112},(_,n)=>n+1))
  assert.equal(new Set(inventory.map(r=>r.category)).size,14)
  for(const r of inventory){
    assert.ok(r.title&&r.risk&&r.purpose&&r.guide)
    if(r.probe) assert.ok(Object.hasOwn(scripts,r.probe)||['hosts','cache','browsers'].includes(r.probe))
  }
})
test('operations and paths cannot be supplied by a profile',()=>{
  for(const p of [{...profile,path:'other'}, {...profile,version:2},{...profile,ids:['cmd']},{...profile,ids:['hidden','hidden']}])assert.throws(()=>parseProfile(p))
})
test('preview has no writes, approval is single use and original absence is restored',async t=>{
  const {api,device,writes,journal}=fixture(t)
  const {token}=await api.preview(profile)
  assert.deepEqual(journal.read(),[])
  assert.deepEqual(writes,[])
  await assert.rejects(api.run(token,false))
  await api.run(token,true)
  await assert.rejects(api.run(token,true))
  assert.deepEqual(journal.read(token).map(r=>r.state),['BackedUp','Applied','Verified','BackedUp','Applied','Verified'])
  const second=await api.preview(profile)
  assert.ok(second.rows.every(r=>r.state==='Unchanged'))
  await api.run(second.token,true)
  await api.undo(token,true)
  assert.deepEqual(writes,['extensions','hidden','hidden','extensions'])
  assert.deepEqual(device.values.extensions,{exists:false})
  assert.deepEqual(device.values.hidden,dword(2))
})
test('policy, edition, platform, managed-device, profile conflict and type restrictions',async t=>{
  const {api,device}=fixture(t)
  for(const patch of [{policy:true},{managed:true},{arch:'arm64'},{edition:'Unknown'},{build:'19045'},{available:false}]){
    assert.ok(compatibility({...device,...patch}))
  }
  const a=await api.preview({version:1,ids:['extensions','hideExtensions']})
  await assert.rejects(api.run(a.token,true))
  device.values.hidden={exists:true,kind:'String',value:'1'}
  assert.equal((await api.preview(profile)).rows[1].state,'NotApplicable')
})
test('backup failure aborts before OS mutation',async t=>{
  const {adapter,writes}=fixture(t)
  const api=engine(adapter,{add(){throw Error('disk full')}})
  const {token}=await api.preview(profile)
  await assert.rejects(api.run(token,true),/disk full/)
  assert.deepEqual(writes,[])
})
test('external changes before apply or rollback are preserved',async t=>{
  const {api,device,writes}=fixture(t)
  const first=await api.preview(profile)
  device.values.extensions=dword(3)
  assert.equal((await api.run(first.token,true)).at(-1).state,'Failed')
  assert.equal(writes.length,0)
  const second=await api.preview(profile)
  await api.run(second.token,true)
  device.values.hidden=dword(9)
  const result=await api.undo(second.token,true)
  assert.match(result.at(-1).error,/Conflict/)
  assert.equal(device.values.hidden.value,9)
})
test('partial access denial stops the batch and individual rollback remains possible',async t=>{
  const {api,adapter,device}=fixture(t)
  const write=adapter.write
  adapter.write=async(...args)=>{if(args[0]==='hidden')throw Error('Access denied');return write(...args)}
  const {token}=await api.preview(profile)
  assert.equal((await api.run(token,true)).at(-1).error,'Access denied')
  await api.undo(token,true,'extensions')
  assert.equal(device.values.extensions.exists,false)
})
test('cancellation skips remaining changes',async t=>{
  const {api,adapter,writes}=fixture(t)
  const {token}=await api.preview(profile)
  const write=adapter.write
  adapter.write=async(...args)=>{await write(...args);api.cancel(token)}
  assert.match((await api.run(token,true)).at(-1).error,/Cancelled/)
  assert.deepEqual(writes,['extensions'])
})
test('a reopened SQLite journal can restore a write interrupted before verification',async t=>{
  const {adapter,device}=fixture(t)
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'opt-journal-'))
  const file=path.join(dir,'audit.db')
  const first=new Journal(file)
  first.add({id:'extensions',state:'BackedUp',before:{exists:false},after:dword(0),batch:'interrupted',sid:device.sid,build:device.build})
  first.close()
  device.values.extensions=dword(0)
  const next=new Journal(file)
  t.after(()=>{next.close();fs.rmSync(dir,{recursive:true,force:true})})
  await engine(adapter,next).undo('interrupted',true)
  assert.deepEqual(device.values.extensions,{exists:false})
  assert.equal(next.read()[0].state,'RolledBack')
})
test('resource samples report median and MAD without substituting missing values',()=>{
  const result=trialSummary([1,2,3,4,98].map(cpu=>({cpu})))
  assert.equal(result.cpu,3)
  assert.equal(result.spread.cpu,1)
  assert.equal(result.gpuLoad,null)
})

