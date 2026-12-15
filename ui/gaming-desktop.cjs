'use strict'
const {powerSaveBlocker,powerMonitor,safeStorage}=require('electron')
const fs=require('node:fs/promises')
const {query}=require('./change/windows.cjs')
const utility=require('./utility-service.cjs')
const {createSession,background}=require('./gaming-session.cjs')

const enumerate=String.raw`
$session=(Get-Process -Id $PID).SessionId
Get-Process | Where-Object {$_.SessionId -eq $session -and $_.Id -ne $arg.self} | ForEach-Object {
  try {
    $visible=$_.MainWindowHandle -ne 0
    if (($visible -or $_.ProcessName -match '^(chrome|msedge|firefox|brave|spotify|discord|teams|ms-teams|slack|onedrive|dropbox)$') -and
        $_.Path -and !$_.Path.StartsWith($env:windir,[StringComparison]::OrdinalIgnoreCase) -and
        $_.ProcessName -notmatch '^(electron|opticore|.*anticheat.*|.*battleye.*|vgc|monitoredguardian)$') {
      [pscustomobject]@{pid=$_.Id;name=$_.ProcessName;visible=$visible;stamp=$_.StartTime.ToUniversalTime().Ticks.ToString();priority=$_.PriorityClass.ToString()}
    }
  } catch {}
}`
const identify=String.raw`
$p=Get-Process -Id $arg.pid -ErrorAction SilentlyContinue
if(!$p -or $p.ProcessName -ne $arg.name -or $p.StartTime.ToUniversalTime().Ticks.ToString() -ne $arg.stamp){return $false}
`

module.exports=function gamingDesktop(file) {
  const engine=createSession({
    async list(){return [].concat(await query(enumerate,{self:process.pid})||[])},
    alive:row=>query(identify+'return $true',row,10000),
    async priority(row,restore) {
      if(!['AboveNormal','BelowNormal'].includes(row.to)||row.priority!=='Normal'||
        (row.to==='BelowNormal'&&!background.test(row.name))) throw Error('Invalid priority record.')
      const ok=await query(identify+String.raw`
        if($p.SessionId -ne (Get-Process -Id $PID).SessionId -or !$p.Path -or $p.Path.StartsWith($env:windir,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsupported application.'}
        if($p.PriorityClass.ToString() -ne $arg.from){return $false}
        $p.PriorityClass=$arg.target
        $p.Refresh()
        if($p.PriorityClass.ToString() -ne $arg.target){throw 'Priority change failed.'}
        return $true`,{...row,from:restore?row.to:'Normal',target:restore?'Normal':row.to},12000)
      if(!ok&&!restore) throw Error('Process changed. Refresh and select the game again.')
    },
    async health() {
      const s=await utility.dispatch('stats')
      return {battery:powerMonitor.isOnBatteryPower(),hot:s.cpuTemp>=90||s.gpuTemp>=85}
    },
    plans:()=>utility.dispatch('plans',{preview:true}),
    plan:utility.sessionPlan,
    block:()=>powerSaveBlocker.start('prevent-display-sleep'),
    release:id=>powerSaveBlocker.stop(id),
    async load() {
      try {return JSON.parse(safeStorage.decryptString(await fs.readFile(file)))}
      catch(e) {if(e.code==='ENOENT')return null;throw e}
    },
    async save(record) {
      await fs.writeFile(file+'.tmp',safeStorage.encryptString(JSON.stringify(record)))
      await fs.rename(file+'.tmp',file)
    },
    clear:()=>fs.unlink(file)
  })
  const poll=()=>{if(engine.status().active&&!engine.status().busy) engine.tick().catch(console.error)}
  setInterval(poll,8000).unref()
  powerMonitor.on('on-battery',poll)
  return engine
}
