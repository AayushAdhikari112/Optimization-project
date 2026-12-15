'use strict'
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const si = require('systeminformation')
const catalog = require('./catalog/catalog.json')
const system = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
const ps = path.join(system, 'WindowsPowerShell/v1.0/powershell.exe')
const winget = path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WindowsApps/winget.exe')
const power = path.join(system, 'powercfg.exe')
const guid = /[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/i
const gib = 1024 ** 3
const folders = ['Downloads','Documents','Desktop','Videos','Pictures','Music']
const repairs = {
  verify: ['sfc.exe','/verifyonly'], repair: ['sfc.exe','/scannow'],
  scan: ['dism.exe','/Online','/Cleanup-Image','/ScanHealth'],
  restore: ['dism.exe','/Online','/Cleanup-Image','/RestoreHealth']
}

async function run(file, args, timeout = 30000) {
  try {
    const { stdout } = await promisify(execFile)(file, args, {
      windowsHide:true, timeout, maxBuffer: 8 * 1024 ** 2, encoding:'buffer'
    })
    return stdout.toString(stdout.includes(0) ? 'utf16le' : 'utf8').trim()
  } catch (e) {
    const detail = String(e.stderr || e.stdout || '').replace(/\0/g,'').trim().slice(-480)
    throw new Error(e.killed ? 'Timed out. Check Windows for the final state.' :
      detail || path.basename(file)+' failed ('+e.code+').')
  }
}
const script = code => run(ps,['-NoProfile','-NonInteractive','-Command',
  "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; "+code])
const admin = async () => (await script('([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)')) === 'True'

function cached(read, ttl) {
  let current, expires = 0
  return () => {
    if (!current || Date.now() >= expires) {
      expires = Infinity
      current = Promise.resolve().then(read).finally(() => { expires = Date.now()+ttl })
    }
    return current
  }
}

function assess(s) {
  const issues = [], good = []
  let score = 100
  for (const [name,value,limit,penalty] of [['CPU',s.cpu,85,30],['RAM',s.ramPct,85,35],['System drive',s.diskPct,90,35]]) {
    if (!Number.isFinite(value)) { score = null; issues.push(name+' unavailable'); continue }
    if (value >= limit) {
      if (score !== null) score -= penalty
      issues.push(name+' at '+value+'% (threshold '+limit+'%, −'+penalty+')')
    } else good.push(name+' at '+value+'%, below '+limit+'%')
  }
  return { score, issues, good, cpuPct:s.cpu, ramPct:s.ramPct, diskPct:s.diskPct }
}

const processes = cached(async () => {
  const {list,all,running} = await si.processes()
  return { total:all, running, list:list.map(p=>({
    pid:p.pid, parent:p.parentPid, name:p.name, cpu:Math.round(p.cpu*10)/10,
    mem:Math.round(p.memRss/1024), memPct:p.mem, state:p.state, started:p.started
  })).sort((a,b)=>b.cpu-a.cpu) }
},6000)

const hardware = cached(async () => {
  const [volumes, graphics, info, temp] = await Promise.all([
    si.fsSize().catch(()=>[]), si.graphics().catch(()=>null), si.osInfo().catch(()=>null),
    si.cpuTemperature().catch(()=>null)
  ])
  const disk = volumes.find(d=>d.mount?.toUpperCase().startsWith((process.env.SystemDrive || 'C:').toUpperCase()))
  const gpu = graphics?.controllers?.[0]
  return {osInfo: info && {distro:info.distro,release:info.release,arch:info.arch},
    diskPct:disk?.size ? Math.round(disk.use) : null, diskTotal:disk ? Math.round(disk.size/gib) : null,
    freeGB:disk ? +(disk.available/gib).toFixed(2) : null,
    gpuName:gpu?.model, gpuTemp:gpu?.temperatureGpu, gpuLoad:gpu?.utilizationGpu,
    vramUsed:gpu?.memoryUsed, vramTotal:gpu?.memoryTotal, cpuTemp:temp?.main>0 ? temp.main : null}
},30000)

let lastCpu
function cpuLoad() {
  const times = os.cpus().map(c=>c.times)
  const idle = times.reduce((n,t)=>n+t.idle,0)
  const total = times.flatMap(t=>Object.values(t)).reduce((a,b)=>a+b,0)
  const prev = lastCpu
  lastCpu = {idle,total}
  return prev && total>prev.total ? Math.round(100*(1-(idle-prev.idle)/(total-prev.total))) : null
}
cpuLoad()
let detail={}, count=null, rates=[]
const networkStats=cached(()=>si.networkStats(),12000)
const stats = cached(async () => {
  hardware().then(value=>{detail=value}).catch(()=>{})
  processes().then(value=>{count=value.total}).catch(()=>{})
  networkStats().then(value=>{rates=value}).catch(()=>{})
  const hw={...detail}, network=rates
  if(!hw.diskTotal) {
    const d=await fs.statfs(os.homedir()).catch(()=>null)
    if(d?.blocks) {
      hw.diskTotal=Math.round(d.blocks*d.bsize/gib)
      hw.freeGB=+(d.bavail*d.bsize/gib).toFixed(2)
      hw.diskPct=Math.round(100*(1-d.bavail/d.blocks))
    }
  }
  hw.osInfo ||= {distro:os.type(),release:os.release()}
  const cpu = cpuLoad(), total=os.totalmem(), used=total-os.freemem()
  const rate = key => network[0]?.[key]>=0 ? Math.round(network[0][key]/1024) : null
  return {...hw, cpu,cpuUsage:cpu,ramPct:Math.round(100*used/total),
    ramUsed:(used/gib).toFixed(1),ramTotal:(total/gib).toFixed(1),procCount:count,
    uptimeSec:os.uptime(),netRxSec:rate('rx_sec'),netTxSec:rate('tx_sec'),time:Date.now()}
},1500)

async function storage(folder, home=os.homedir()) {
  if (!folders.includes(folder)) throw Error('Select a supported user folder.')
  const root=path.join(home,folder)
  if ((await fs.lstat(root)).isSymbolicLink()) throw Error('Linked folders are skipped.')
  let count=0, skipped=0, bytes=0
  const sizes=new Map(), files=[], queue=[[root,'']]
  const deadline=Date.now()+20000
  while (queue.length && count<25000 && Date.now()<deadline) {
    const [dir,group]=queue.pop()
    const items=await fs.readdir(dir,{withFileTypes:true}).catch(()=>{skipped++;return []})
    for (const item of items) {
      if (++count>25000 || Date.now()>=deadline) break
      const file=path.join(dir,item.name), key=group || item.name
      if (item.isSymbolicLink()) { skipped++;continue }
      if (item.isDirectory()) queue.push([file,key])
      else if (item.isFile()) {
        const stat=await fs.lstat(file).catch(()=>null)
        if (!stat?.isFile()) { skipped++;continue }
        sizes.set(key,(sizes.get(key)||0)+stat.size)
        bytes+=stat.size
        files.push({name:path.relative(root,file),size:stat.size})
      }
    }
  }
  const bySize=(a,b)=>b.size-a.size
  return { bytes,skipped,partial:count>=25000||Date.now()>=deadline,count:files.length,
    groups:[...sizes].map(([name,size])=>({name,size})).sort(bySize).slice(0,15),
    files:files.sort(bySize).slice(0,25) }
}

async function plans() {
  const text=await run(power,['/list'])
  const active=(await run(power,['/getactivescheme'])).match(guid)?.[0]
  const options=text.split(/\r?\n/).filter(l=>guid.test(l)).map(l=>({
    id:l.match(guid)[0],name:l.match(/\((.+)\)/)?.[1] || l.match(guid)[0]
  }))
  if (!options.some(p=>p.id===active)) throw Error('Unable to verify the active power plan.')
  return {active,options}
}

function createProfiles(filename, read=plans, change=id=>run(power,['/setactive',id])) {
  let busy=false
  async function load() {
    try { return JSON.parse(await fs.readFile(filename,'utf8')) }
    catch(e) { if(e.code==='ENOENT') return {log:[]}; throw e }
  }
  async function save(state) {
    await fs.mkdir(path.dirname(filename),{recursive:true})
    await fs.writeFile(filename+'.tmp',JSON.stringify(state))
    await fs.rename(filename+'.tmp',filename)
  }
  return async (action, args={})=>{
    if (busy) throw Error('A power plan operation is running.')
    busy=true
    try {
      const state=await load(), p=await read()
      const valid=id=>p.options.some(x=>x.id===id)
      if (action==='view') return {...p,...state}
      if (action==='watch') {
        if (!valid(args.id) || !/^[^\\/:*?"<>|]{1,120}\.exe$/i.test(args.app)) throw Error('Select a running application and a power plan.')
        if (state.auto) throw Error('Stop the current rule first.')
        state.rule={app:args.app,id:args.id}
        await save(state)
        return state
      }
      let target=args.id
      if (action==='tick'||action==='stop') {
        if (!state.rule && !state.auto) return
        const running=action==='tick' && args.names.includes(state.rule?.app.toLowerCase())
        if (action==='stop') delete state.rule
        if (state.auto && p.active!==state.auto.target) {
          delete state.auto
          delete state.rule
          return save(state)
        }
        if (running && !state.auto && p.active!==state.rule.id) {
          target=state.rule.id
          state.auto={previous:p.active,target}
        } else if (!running && state.auto) {
          target=state.auto.previous
        } else return action==='stop' ? save(state) : undefined
      } else {
        if(state.rule || state.auto) throw Error('Stop automation before making manual changes.')
        if(action==='undo') {
          const entry=state.log.find(e=>e.at===args.at)
          if(!entry || p.active!==entry.to) throw Error('The current plan differs from the recorded change.')
          target=entry.from
        }
      }
      if(!valid(target)) throw Error('Unknown power plan.')
      if(target===p.active) return state
      const entry={at:Date.now(),from:p.active,to:target,action,verified:false}
      state.log=[entry,...state.log].slice(0,50)
      await save(state)
      await change(target)
      if((await read()).active!==target) throw Error('Windows did not activate the plan.')
      entry.verified=true
      if(state.auto && target===state.auto.previous) delete state.auto
      await save(state)
      return state
    } finally {busy=false}
  }
}

const profiles=createProfiles(path.join(os.homedir(),'AppData','Local','OptiCore','plans.json'))
let watcher, watchError=''
function startWatcher() {
  if(watcher) return
  watcher=setInterval(async()=>{
    try {
      const names=(await processes()).list.map(p=>p.name.toLowerCase())
      if (!names.length) throw Error('Process list unavailable.')
      await profiles('tick',{names})
      watchError=''
    } catch(e){watchError=e.message}
  },10000)
  watcher.unref()
}

const packageIds = new Set(catalog.apps.map(a=>a.id))
let job=''
async function exclusive(name,work) {
  if(job) throw Error(job+' is already running.')
  job=name
  try {return await work()} finally {job=''}
}
async function recorder() {
  const candidates=[process.env.OPTICORE_PRESENTMON, ...process.env.PATH.split(path.delimiter)
    .filter(dir=>path.isAbsolute(dir)).map(dir=>path.join(dir,'PresentMon.exe'))]
  for(const file of candidates) {
    if(file && path.isAbsolute(file) && await fs.stat(file).then(s=>s.isFile()).catch(()=>false)) return file
  }
  return null
}

const actions = {
  recorder:async()=>Boolean(await recorder()),
  capture:({pid})=>exclusive('Game capture',async()=>{
    const file=await recorder()
    if(!file || !Number.isInteger(pid) || pid<=0 || !(await processes()).list.some(p=>p.pid===pid)) throw Error('Select a running process and install PresentMon Console.')
    const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'opticore-frames-'))
    const output=path.join(tmp,'frames.csv')
    try {
      await run(file,['--process_id',String(pid),'--timed','30','--terminate_after_timed','--no_console_stats','--output_file',output],50000)
      if((await fs.stat(output)).size>24000000) throw Error('Capture too large.')
      return await fs.readFile(output,'utf8')
    } finally { await fs.rm(tmp,{recursive:true,force:true}) }
  }),
  stats, processes, admin, health:async()=>assess(await stats()),
  storage:({folder})=>exclusive('Storage scan',()=>storage(folder)),
  startup:async()=>JSON.parse(await script('ConvertTo-Json -InputObject @(Get-CimInstance Win32_StartupCommand | Select-Object Name,Location,Command) -Compress')),
  startupSettings:()=>run(path.join(process.env.SystemRoot,'explorer.exe'),['ms-settings:startupapps']),
  plans:async(options)=>{
    const state=await profiles('view')
    if(!options?.preview && (state.rule || state.auto)) startWatcher()
    return {...state,watchError}
  },
  plan:a=>profiles('apply',a), undo:a=>profiles('undo',a),
  watch:async a=>{await profiles('watch',a);startWatcher();return true},
  stop:async()=>{await profiles('stop');clearInterval(watcher);watcher=null;watchError='';return true},
  winget:()=>run(winget,['--version']),
  packages:({updates})=>exclusive('Package scan',()=>run(winget,[updates?'upgrade':'list','--source','winget','--disable-interactivity'],120000)),
  package:({id,mode})=>exclusive('WinGet',()=>{
    if(!packageIds.has(id)||!['install','upgrade','uninstall'].includes(mode)) throw Error('Unsupported package or action.')
    return run(winget,[mode,'--id',id,'--exact','--source','winget','--disable-interactivity'],600000)
  }),
  repair:({kind})=>exclusive('Windows repair',async()=>{
    if(!Object.hasOwn(repairs,kind)) throw Error('Unknown repair.')
    if(!await admin()) throw Error('Restart OptiCore as administrator to run Windows repairs.')
    const [file,...args]=repairs[kind]
    return run(path.join(system,file),args,1800000)
  }),
  checkpoint:async()=>{
    if(!await admin()) throw Error('A Windows restore point requires administrator access.')
    const result=await script("$before=(Get-ComputerRestorePoint | Measure-Object SequenceNumber -Maximum).Maximum; Checkpoint-Computer -Description 'OptiCore' -RestorePointType MODIFY_SETTINGS; $p=Get-ComputerRestorePoint | Sort-Object SequenceNumber -Descending | Select-Object -First 1; if($p.Description -ne 'OptiCore' -or $p.SequenceNumber -le $before){throw 'Windows did not create a new restore point. Check System Protection and restore point frequency.'}; $p.SequenceNumber")
    return {success:true,id:result}
  },
  points:async()=>JSON.parse(await script('ConvertTo-Json -InputObject @(Get-ComputerRestorePoint | Select-Object SequenceNumber,Description,CreationTime) -Compress')),
  recovery:()=>run(path.join(system,'rstrui.exe'),[],1800000)
}
async function dispatch(name,args={}) {
  if (!Object.hasOwn(actions,name)) throw Error('Unsupported utility.')
  return actions[name](args)
}
async function sessionPlan(id) {
  if(!(await plans()).options.some(p=>p.id===id)) throw Error('Unavailable power plan.')
  await run(power,['/setactive',id])
}
module.exports={dispatch,assess,storage,createProfiles,sessionPlan}

