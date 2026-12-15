'use strict'
const {randomUUID}=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const records=require('./preferences.json')
const byId=new Map(records.map(r=>[r.id,r]))
function parseProfile(profile) {
  if (!profile || profile.version!==1 || Object.keys(profile).some(k=>!['version','ids'].includes(k)) ||
      !Array.isArray(profile.ids) || !profile.ids.length || profile.ids.length>records.length ||
      new Set(profile.ids).size!==profile.ids.length || profile.ids.some(id=>!byId.has(id))) throw Error('Invalid profile. Only known, unique preference IDs are accepted.')
  return profile.ids.map(id=>byId.get(id))
}
const same=(a,b)=>a?.exists===b?.exists && a?.kind===b?.kind && a?.value===b?.value
const target=r=>({exists:true,kind:'DWord',value:r.value})
function compatibility(os) {
  const build=Number(os.build)
  const editions=['Core','CoreSingleLanguage','Professional','ProfessionalEducation','ProfessionalWorkstation','Enterprise','Education']
  if(!editions.includes(os.edition)) return 'Edition needs a lifecycle review.'
  if(![26100,26200,26300,28000].includes(build) || (build===26100 && !['Enterprise','Education'].includes(os.edition))) return 'Servicing status needs review. Windows 10 ESU and LTSC require separate checks.'
  if(os.arch!=='x64') return 'Only x64 is enabled for changes.'
  if(os.managed!==false || os.policy!==false) return 'Managed device or a policy may control these settings.'
  if(!os.sid || !os.available) return 'The current user or Explorer settings could not be verified.'
  return ''
}

class Journal {
  constructor(file) {
    const {DatabaseSync}=require('node:sqlite')
    if(file!==':memory:') fs.mkdirSync(path.dirname(file),{recursive:true})
    this.db=new DatabaseSync(file)
    this.db.exec(`PRAGMA busy_timeout=2000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS event (seq INTEGER PRIMARY KEY, batch TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS batch_idx ON event(batch,seq);
      PRAGMA user_version=1;`)
  }
  add(row) {
    const event={...row,time:new Date().toISOString()}
    this.db.prepare('INSERT INTO event(batch,payload) VALUES (?,?)').run(row.batch,JSON.stringify(event))
  }
  read(batch) {
    const rows=batch?this.db.prepare('SELECT payload FROM event WHERE batch=? ORDER BY seq').all(batch)
      :this.db.prepare('SELECT payload FROM event ORDER BY seq DESC LIMIT 500').all()
    return rows.map(r=>JSON.parse(r.payload))
  }
  close(){this.db.close()}
}

function engine(adapter,journal) {
  const tickets=new Map(), cancelled=new Set()
  let running=null
  async function preview(profile) {
    const selected=parseProfile(profile)
    const os=await adapter.detect()
    const rows=selected.map(r=>{
      const before=os.values[r.id], after=target(r)
      let reason=compatibility(os)
      if(!before || (before.exists && (before.kind!=='DWord'||!Number.isInteger(before.value)))) reason='Unexpected original type.'
      if(selected.some(s=>r.conflicts.includes(s.id))) reason='Conflicting targets for one preference.'
      if(r.dependencies.some(d=>!profile.ids.includes(d))) reason='Missing dependency.'
      return {id:r.id,before,after,reason,state:reason?'NotApplicable':same(before,after)?'Unchanged':'Planned'}
    })
    const token=randomUUID()
    for(const [key,t] of tickets) if(Date.now()>t.until) tickets.delete(key)
    if(tickets.size>20) tickets.clear()
    tickets.set(token,{rows,sid:os.sid,build:os.build,until:Date.now()+120000})
    return {token,rows,os:{...os,sid:undefined,values:undefined}}
  }
  async function run(token,confirm) {
    const ticket=tickets.get(token)
    if(running || !ticket || ticket.until<Date.now() || confirm!==true) throw Error('A fresh preview and explicit approval are required.')
    if(ticket.rows.some(r=>r.state==='NotApplicable')) throw Error('Remove unavailable or conflicting preferences first.')
    tickets.delete(token)
    running=token
    try {
      for(const row of ticket.rows) {
        const base={...row,batch:token,sid:ticket.sid,build:ticket.build}
        if(cancelled.has(token)) { journal.add({...base,state:'Failed',error:'Cancelled before applying.'});break }
        if(row.state==='Unchanged') {journal.add(base);continue}
        let backed=false
        try {
          const now=await adapter.detect()
          if(compatibility(now)||now.sid!==ticket.sid||now.build!==ticket.build||!same(now.values[row.id],row.before)) throw Error('Configuration changed since preview.')
          journal.add({...base,state:'BackedUp'})
          backed=true
          await adapter.write(row.id,row.before,row.after,ticket.sid)
          journal.add({...base,state:'Applied'})
          if(!same((await adapter.detect()).values[row.id],row.after)) throw Error('Read-back verification failed.')
          journal.add({...base,state:'Verified'})
        } catch(e) {
          journal.add({...base,state:'Failed',error:e.message,backed})
          break
        }
      }
      return journal.read(token)
    } finally {cancelled.delete(token);running=null}
  }
  async function undo(batch,confirm,id) {
    if(running || confirm!==true || typeof batch!=='string') throw Error('Confirm rollback first.')
    const rows=journal.read(batch)
    const latest=new Map(rows.map(r=>[r.id,r]))
    if(!rows.length || (id&&!latest.has(id))) throw Error('Unknown change.')
    running=batch
    try {
      for(const row of [...latest.values()].reverse()) {
        if(id && row.id!==id) continue
        if(['Unchanged','RolledBack'].includes(row.state) || !rows.some(e=>e.id===row.id&&e.state==='BackedUp')) continue
        try {
          const now=await adapter.detect()
          if(!byId.has(row.id)||compatibility(now)||now.sid!==row.sid||now.build!==row.build) throw Error('Account, build or policy changed.')
          const actual=now.values[row.id]
          if(!same(actual,row.before)) {
            if(!same(actual,row.after)) throw Error('Conflict. The value changed outside OptiCore.')
            journal.add({...row,state:'Restoring'})
            await adapter.write(row.id,row.after,row.before,row.sid)
            if(!same((await adapter.detect()).values[row.id],row.before)) throw Error('Restore verification failed.')
          }
          journal.add({...row,state:'RolledBack',error:undefined})
        } catch(e) {
          journal.add({...row,state:'Failed',error:e.message,backed:true})
          break
        }
      }
      return journal.read(batch)
    } finally { running=null }
  }
  return {preview,run,undo,cancel:token=>running===token&&cancelled.add(token).has(token)}
}
module.exports={engine,Journal,records,parseProfile,compatibility}

