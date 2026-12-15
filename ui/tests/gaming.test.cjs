const {test}=require('node:test')
const assert=require('node:assert/strict')
const {createSession,high,identity}=require('../gaming-session.cjs')
const {profiles,groups}=require('../modules/js/gaming-catalog')
function fixture() {
  const game={name:'cs2',pid:110,stamp:'1234',priority:'Normal',visible:true}
  const app={name:'chrome',pid:111,stamp:'2345',priority:'Normal'}
  const f={active:'initial',rows:[game,app],running:true,sensors:{},priorities:{},blocked:false}
  f.io={
    list:async()=>f.rows,alive:async()=>f.running,health:async()=>f.sensors,
    plans:async()=>({active:f.active,options:[{id:'initial'},{id:high}],rule:f.rule}),
    plan:async id=>{assert.ok(f.log);f.active=id},
    priority:async(p,restore)=>{
      assert.ok(f.log)
      if(!restore&&p.name===f.fail) throw Error('Access denied')
      f.priorities[p.name]=restore?'Normal':p.to
    },
    block:()=>{f.blocked=true;return 0},release:()=>{f.blocked=false},
    load:async()=>f.log,save:async s=>{f.log=s},clear:async()=>{f.log=null}
  }
  f.engine=createSession(f.io)
  f.request={profile:'Extreme',actions:profiles.Extreme,game:identity(game),apps:[identity(app)]}
  return f
}
test('161 review items are distinct from the five session presets',()=>{
  assert.deepEqual(groups.map(g=>g.length),[13,18,11,12,14,16,20,14,11,12,20])
  assert.equal(Object.keys(profiles).length,5)
})
test('game exit restores selected priorities, sleep and power',async()=>{
  const f=fixture()
  await f.engine.start(f.request)
  assert.equal(f.active,high)
  assert.equal(f.blocked,true)
  assert.deepEqual(f.priorities,{cs2:'AboveNormal',chrome:'BelowNormal'})
  f.running=false
  await f.engine.tick()
  assert.equal(f.active,'initial')
  assert.equal(f.blocked,false)
  assert.equal(f.log,null)
  assert.deepEqual(f.priorities,{cs2:'Normal',chrome:'Normal'})
})
test('battery and thermal stops preserve external plan changes',async()=>{
  for(const sensors of [{hot:true},{battery:true}]) {
    const f=fixture()
    await f.engine.start(f.request)
    f.active='external'
    f.sensors=sensors
    assert.equal((await f.engine.tick()).active,false)
    assert.equal(f.active,'external')
  }
})
test('failed setup rolls back already changed resources',async()=>{
  const f=fixture()
  f.fail='chrome'
  await assert.rejects(f.engine.start(f.request),/Access denied/)
  assert.equal(f.active,'initial')
  assert.equal(f.priorities.cs2,'Normal')
  assert.equal(f.log,null)
})
test('interrupted session can retry recovery without losing original data',async()=>{
  const f=fixture()
  await f.engine.start(f.request)
  const plan=f.io.plan
  f.io.plan=async()=>{throw Error('Busy')}
  const other=createSession(f.io)
  assert.equal((await other.recover()).pending,true)
  assert.ok(f.log)
  f.io.plan=plan
  assert.equal((await other.stop()).active,false)
  assert.equal(f.active,'initial')
  assert.equal(f.log,null)
})
test('unsafe, stale and conflicting selections are rejected before writes',async()=>{
  for(const edit of [
    f=>f.rows[0].stamp='999',f=>f.rows[0].visible=false,f=>f.rows[1].name='system',
    f=>f.request.actions=['realtime'],f=>f.rule={},f=>f.sensors.hot=true,f=>f.sensors.battery=true
  ]) {
    const f=fixture()
    edit(f)
    await assert.rejects(f.engine.start(f.request))
    assert.equal(f.log,undefined)
  }
})
