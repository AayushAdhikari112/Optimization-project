'use strict'
const high='8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
const background=/^(chrome|msedge|firefox|brave|spotify|discord|teams|ms-teams|slack|onedrive|dropbox)$/i
const identity=p=>p.pid+':'+p.stamp
const same=(a,b)=>a&&b&&identity(a)===identity(b)&&a.name===b.name
const eligible=p=>p.visible && !p.protected && Number.isInteger(p.pid) && p.pid>0 && /^\d+$/.test(p.stamp)

function createSession(io) {
  let state=null, blocker=null, busy=false, message='Ready', pending=false
  const status=()=>({busy,pending,message,active:!!state,session:state})
  async function exclusive(work) {
    if(busy) throw Error('A gaming operation is in progress.')
    busy=true
    try {await work()} finally {busy=false}
    return status()
  }
  async function restore(reason) {
    if(blocker!==null) {io.release(blocker);blocker=null}
    if(!state) return
    pending=true
    const errors=[]
    if(state.power) {
      try {
        const plans=await io.plans()
        if(plans.active===high) {
          if(!plans.options.some(p=>p.id===state.power)) throw Error('Original plan unavailable')
          await io.plan(state.power)
          if((await io.plans()).active!==state.power) throw Error('Plan restore was not verified')
        }
      } catch(e){errors.push(e.message)}
    }
    for(const row of state.changes) {
      try {await io.priority(row,true)} catch(e) {errors.push(e.message)}
    }
    if(!errors.length) {
      try {await io.clear()} catch(e){errors.push(e.message)}
    }
    if(errors.length) {
      message='Restore pending. '+errors.join(' · ')
      return
    }
    state=null
    pending=false
    message=reason+' · Restore complete. External changes preserved.'
  }
  const guard=s=>s.battery?'Battery power':s.hot?'Temperature limit reached':''
  async function start(request) {
    if(state) throw Error('Finish the previous session first.')
    const {profile,game,actions,apps}=request
    if(!['Balanced','Gaming','Extreme','Esports','Custom'].includes(profile)||
      !Array.isArray(actions)||!actions.length||actions.some(a=>!['plan','awake','priority','background'].includes(a))||
      !Array.isArray(apps)||apps.length>12) throw Error('Invalid gaming profile.')
    const rows=await io.list(), target=rows.find(p=>eligible(p)&&identity(p)===game)
    if(!target) throw Error('Refresh and select a running game window.')
    const reason=guard(await io.health())
    if(reason) throw Error(reason+'. Connect AC power and check temperatures.')
    const changes=[]
    if(actions.includes('priority')&&target.priority==='Normal') changes.push({...target,to:'AboveNormal'})
    if(actions.includes('background')) {
      for(const id of new Set(apps)) {
        const row=rows.find(p=>identity(p)===id)
        if(!row||!background.test(row.name)||row.protected||same(row,target)||row.priority!=='Normal')
          throw Error('Refresh your background app selection.')
        changes.push({...row,to:'BelowNormal'})
      }
    }
    let power=null
    if(actions.includes('plan')) {
      const p=await io.plans()
      if(p.rule||p.auto) throw Error('Stop the existing power rule first.')
      if(p.active!==high && p.options.some(o=>o.id===high)) power=p.active
    }
    if(!power&&!changes.length&&!actions.includes('awake')) throw Error('No applicable changes. Choose another action.')
    const draft={profile,game:target,changes,power,awake:actions.includes('awake'),started:Date.now()}
    await io.save(draft)
    state=draft
    try {
      if(power) {
        if((await io.plans()).active!==power) throw Error('Power plan changed during setup.')
        await io.plan(high)
        if((await io.plans()).active!==high) throw Error('Power plan did not change.')
      }
      for(const row of changes) await io.priority(row,false)
      if(!await io.alive(target)) throw Error('Game exited during setup.')
      const blocked=guard(await io.health())
      if(blocked) throw Error(blocked)
      if(state.awake) blocker=io.block()
      message='Session running'
    } catch(e) {
      await restore('Setup interrupted')
      throw e
    }
  }
  async function tick() {
    if(!state||pending) return
    try {
      if(!await io.alive(state.game)) return await restore('Game exited')
      const reason=guard(await io.health())
      if(reason) await restore(reason)
    } catch {await restore('Monitoring unavailable')}
  }
  return {
    status, start:r=>exclusive(()=>start(r)), tick:()=>exclusive(tick),
    stop:()=>exclusive(()=>restore('Stopped')),
    recover:()=>exclusive(async()=>{state=await io.load();if(state) await restore('Interrupted session')}),
    choices:async()=>{
      const rows=await io.list()
      return {games:rows.filter(eligible),apps:rows.filter(p=>!p.protected&&background.test(p.name)&&p.priority==='Normal')}
    }
  }
}
module.exports={createSession,high,identity,background}
