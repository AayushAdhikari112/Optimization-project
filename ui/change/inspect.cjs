'use strict'
const {query,system}=require('./windows.cjs')
const {promisify}=require('node:util')
const exec=promisify(require('node:child_process').execFile)
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs/promises')
const dns=require('node:dns/promises')
const net=require('node:net')
const {performance}=require('node:perf_hooks')

// Script bodies are fixed. Data from the client never becomes script text.
const scripts={
  hardware:String.raw`
    @{CPU=Get-CimInstance Win32_Processor|Select-Object Name,NumberOfCores,NumberOfLogicalProcessors;
      Board=Get-CimInstance Win32_BaseBoard|Select-Object Manufacturer,Product;
      GPU=Get-CimInstance Win32_VideoController|Select-Object Name,DriverVersion,VideoProcessor;
      Memory=Get-CimInstance Win32_PhysicalMemory|Select-Object Manufacturer,Capacity,ConfiguredClockSpeed;
      Drives=Get-PhysicalDisk|Select-Object FriendlyName,MediaType,Size,HealthStatus;
      Windows=Get-CimInstance Win32_OperatingSystem|Select-Object Caption,BuildNumber,OSArchitecture}`,
  reboot:String.raw`
    @{Servicing=Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending';
      WindowsUpdate=Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired';
      PendingRename=[bool](Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager').PendingFileRenameOperations;
      LastHotfixes=Get-HotFix|Sort-Object InstalledOn -Descending|Select-Object -First 5 HotFixID,Description;
      Storage=Get-PhysicalDisk|Select-Object FriendlyName,HealthStatus,OperationalStatus}`,
  processes:String.raw`Get-CimInstance Win32_Process|Select-Object Name,ProcessId,ParentProcessId,ReadTransferCount,WriteTransferCount,ExecutablePath`,
  priority:String.raw`Get-Process|Select-Object Name,Id,PriorityClass,ProcessorAffinity -ErrorAction SilentlyContinue`,
  power:String.raw`powercfg.exe /query SCHEME_CURRENT SUB_PROCESSOR | Out-String`,
  sleep:String.raw`powercfg.exe /a | Out-String`,
  battery:String.raw`
    @{Status=Get-CimInstance Win32_Battery|Select-Object Name,EstimatedChargeRemaining,EstimatedRunTime,BatteryStatus;
      Design=Get-CimInstance -Namespace root/wmi BatteryStaticData -ErrorAction SilentlyContinue|Select-Object DesignedCapacity;
      Full=Get-CimInstance -Namespace root/wmi BatteryFullChargedCapacity -ErrorAction SilentlyContinue|Select-Object FullChargedCapacity;
      Cycles=Get-CimInstance -Namespace root/wmi BatteryCycleCount -ErrorAction SilentlyContinue|Select-Object CycleCount}`,
  memory:String.raw`
    @{Counters=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory|Select-Object AvailableMBytes,CommittedBytes,CommitLimit,CacheBytes,PagesPersec,PageReadsPersec,StandbyCacheCoreBytes,StandbyCacheNormalPriorityBytes,StandbyCacheReserveBytes;
      PageFile=Get-CimInstance Win32_PageFileUsage|Select-Object Name,AllocatedBaseSize,CurrentUsage,PeakUsage;
      Automatic=(Get-CimInstance Win32_ComputerSystem).AutomaticManagedPagefile;
      Compression=Get-Process 'Memory Compression' -ErrorAction SilentlyContinue|Select-Object WorkingSet64}`,
  disks:String.raw`Get-PhysicalDisk|ForEach-Object {
    $r=$_|Get-StorageReliabilityCounter -ErrorAction SilentlyContinue
    [pscustomobject]@{Drive=$_.FriendlyName;Media=$_.MediaType;Health=$_.HealthStatus;Size=$_.Size;Wear=$r.Wear;Temperature=$r.Temperature;Hours=$r.PowerOnHours;ReadErrors=$r.ReadErrorsTotal}
  }`,
  network:String.raw`
    @{Adapters=Get-NetAdapter|Select-Object Name,InterfaceDescription,Status,LinkSpeed;
      DNS=Get-DnsClientServerAddress|Where-Object ServerAddresses|Select-Object InterfaceAlias,AddressFamily,ServerAddresses;
      Properties=Get-NetAdapterAdvancedProperty -ErrorAction SilentlyContinue|Select-Object Name,DisplayName,DisplayValue;
      Counters=Get-NetAdapterStatistics|Select-Object Name,ReceivedBytes,SentBytes,ReceivedDiscardedPackets,OutboundDiscardedPackets}`,
  multimedia:String.raw`Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Multimedia\SystemProfile'|Select-Object NetworkThrottlingIndex,SystemResponsiveness`,
  services:String.raw`
    $lookup=@{}; Get-CimInstance Win32_Service|ForEach-Object {$lookup[$_.Name]=$_}
    Get-Service -ErrorAction SilentlyContinue|ForEach-Object {
      [pscustomobject]@{Name=$_.Name;Display=$_.DisplayName;Status=$_.Status.ToString();Start=$lookup[$_.Name].StartMode;
        Dependencies=$_.ServicesDependedOn.Name -join ', ';Dependents=$_.DependentServices.Name -join ', ';Access='Inspection only'}
    }`,
  tasks:String.raw`Get-ScheduledTask|Select-Object TaskName,TaskPath,State,@{n='Scope';e={if($_.TaskPath -like '\Microsoft\*'){'Protected Windows task'}else{'Inspection only'}}}`,
  startup:String.raw`
    @{Registered=Get-CimInstance Win32_StartupCommand|Select-Object Name,Location,Command;
      LoginTasks=Get-ScheduledTask|Where-Object {$_.Triggers.CimClass.CimClassName -contains 'MSFT_TaskLogonTrigger'}|Select-Object TaskName,TaskPath,State;
      RunOnce=@('HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce','HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce')|Where-Object {Test-Path $_}|ForEach-Object {(Get-Item $_).Property};
      Boot=Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational';Id=100} -MaxEvents 5 -ErrorAction SilentlyContinue|Select-Object @{n='When';e={$_.TimeCreated.ToString('s')}},Message}`,
  apps:String.raw`Get-AppxPackage|Select-Object Name,PackageFullName,Publisher,Architecture,NonRemovable,IsFramework,Status`,
  provisioning:String.raw`Get-AppxProvisionedPackage -Online|Select-Object DisplayName,PackageName,Version`,
  features:String.raw`Get-WindowsOptionalFeature -Online|Select-Object FeatureName,State`,
  capabilities:String.raw`Get-WindowsCapability -Online|Select-Object Name,State`,
  cloud:String.raw`
    @{OneDriveRunning=[bool](Get-Process OneDrive -ErrorAction SilentlyContinue);
      Desktop=[Environment]::GetFolderPath('DesktopDirectory');Documents=[Environment]::GetFolderPath('MyDocuments');
      Pictures=[Environment]::GetFolderPath('MyPictures');SyncRoot=$env:OneDrive}`,
  ai:String.raw`Get-AppxPackage|Where-Object Name -match 'Copilot|Paint|WindowsNotepad|AIHost|Client.AIX|Recall'|Select-Object Name,Version,Status`,
  security:String.raw`
    @{Defender=Get-MpComputerStatus -ErrorAction SilentlyContinue|Select-Object AntivirusEnabled,RealTimeProtectionEnabled,AntivirusSignatureAge;
      Firewall=Get-NetFirewallProfile -ErrorAction SilentlyContinue|Select-Object Name,Enabled;
      UAC=(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System').EnableLUA;
      SmartScreen=(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer').SmartScreenEnabled;
      UpdateService=(Get-Service wuauserv).Status.ToString()}`,
  events:String.raw`Get-WinEvent -FilterHashtable @{LogName='Application','System';Level=1,2} -MaxEvents 75|Select-Object @{n='When';e={$_.TimeCreated.ToString('s')}},ProviderName,Id,LevelDisplayName,Message`,
  drivers:String.raw`Get-CimInstance Win32_PnPSignedDriver|Where-Object DeviceName|Select-Object DeviceName,DriverVersion,DriverProviderName,IsSigned,DeviceID`,
  audio:String.raw`Get-CimInstance Win32_SoundDevice|Select-Object Name,Manufacturer,Status,ConfigManagerErrorCode`,
  environment:String.raw`
    foreach($scope in 'User','Machine'){
      $seen=@{};foreach($item in ([Environment]::GetEnvironmentVariable('Path',$scope) -split ';')){
        if(!$item){continue};$name=[Environment]::ExpandEnvironmentVariables($item.Trim('"'))
        $exists=if($name -match '^[A-Za-z]:\\' -and [IO.DriveInfo]::new($name.Substring(0,1)).DriveType -eq 'Fixed'){[IO.Directory]::Exists($name)}else{'Not checked'}
        [pscustomobject]@{Scope=$scope;Path=$item;Duplicate=$seen.ContainsKey($name);Exists=$exists}
        $seen[$name]=$true
      }
    }`,
  developer:String.raw`
    foreach($name in 'DOTNET_CLI_TELEMETRY_OPTOUT','POWERSHELL_TELEMETRY_OPTOUT'){
      [pscustomobject]@{Name=$name;User=[Environment]::GetEnvironmentVariable($name,'User');Machine=[Environment]::GetEnvironmentVariable($name,'Machine')}
    }`,
  policies:String.raw`
    foreach($sub in 'Software\Policies\Microsoft\Windows\Explorer','Software\Microsoft\Windows\CurrentVersion\Policies\System','Software\Policies\Microsoft\Windows\DataCollection','Software\Policies\Microsoft\Windows\WindowsAI','Software\Policies\Microsoft\Office','Software\Policies\Microsoft\Edge'){
      foreach($root in 'HKCU:','HKLM:'){
        $key=$root+'\'+$sub;if(Test-Path $key){[pscustomobject]@{Policy=$key;Names=(Get-Item $key).Property -join ', '}}
      }
    }`,
  trash:String.raw`
    $bin=(New-Object -ComObject Shell.Application).Namespace(10).Items()
    @{Items=$bin.Count;EstimatedBytes=($bin|Measure-Object Size -Sum).Sum}`,
  store:String.raw`dism.exe /Online /Cleanup-Image /AnalyzeComponentStore | Out-String`,
  boot:String.raw`bcdedit.exe /enum '{current}'|Out-String`,
  usb:String.raw`powercfg.exe /query SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3|Out-String`,
  system:String.raw`
    @{ServiceSplit=(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control').SvcHostSplitThresholdInKB;
      Shutdown=(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control').WaitToKillServiceTimeout;
      HungApp=(Get-ItemProperty 'HKCU:\Control Panel\Desktop').HungAppTimeout;
      SysMain=Get-CimInstance Win32_Service -Filter "Name='SysMain'"|Select-Object State,StartMode}`
}
async function inspect(id) {
  if(id==='browsers'){
    const found=[]
    const base=path.join(os.homedir(),'AppData')
    for (const [name,dir] of Object.entries({Chrome:'Local/Google/Chrome/User Data',Edge:'Local/Microsoft/Edge/User Data',Brave:'Local/BraveSoftware/Brave-Browser/User Data',Firefox:'Roaming/Mozilla/Firefox/Profiles'})){
      const folder=path.join(base,dir)
      const profiles=await fs.readdir(folder,{withFileTypes:true}).catch(()=>[])
      for(const profile of profiles.filter(p=>p.isDirectory() && (name==='Firefox'||/^(Default|Profile [0-9]+)$/.test(p.name)))){
        const types=[]
        const files=name==='Firefox'?['cookies.sqlite','places.sqlite','sessionstore-backups']:['History','Network/Cookies','Sessions','Cache']
        for(const file of files)if(await fs.lstat(path.join(folder,profile.name,file)).catch(()=>null))types.push(file)
        found.push({name,profile:profile.name,storesPresent:types,action:'Use browser privacy controls. Deleting cookies can sign you out.'})
      }
    }
    return found
  }
  if(id==='hosts') return fs.readFile(path.join(system,'drivers','etc','hosts'),'utf8')
  if(id==='cache') {
    const local=path.join(os.homedir(),'AppData','Local')
    const roots=[os.tmpdir(),...['CrashDumps','D3DSCache','Google/Chrome/User Data/Default/Cache','Microsoft/Edge/User Data/Default/Cache','BraveSoftware/Brave-Browser/User Data/Default/Cache'].map(d=>path.join(local,d))]
    const results=[]
    for (const folder of roots) {
      const entries=await fs.readdir(folder,{withFileTypes:true}).catch(()=>null)
      if(!entries){results.push({folder,status:'Unavailable'});continue}
      let bytes=0,old=0
      for(const f of entries.slice(0,1000)) {
        if(!f.isFile())continue
        const s=await fs.lstat(path.join(folder,f.name)).catch(()=>null)
        if(s?.isFile()){bytes+=s.size;if(Date.now()-s.mtimeMs>30*86400000)old+=s.size}
      }
      results.push({folder,entries:entries.length,topLevelBytes:bytes,olderThan30Days:old,partial:entries.length>1000})
    }
    return results
  }
  if(!Object.hasOwn(scripts,id)) throw Error('Unknown inspection.')
  return query(scripts[id])
}
async function connection(host) {
  if(typeof host!=='string'||host.length>253||(!net.isIP(host)&&!host.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x)))) throw Error('Enter one hostname or IP address.')
  const start=performance.now()
  const {address}=await dns.lookup(host)
  const lookupMs=+(performance.now()-start).toFixed(2)
  const times=[]
  for(let n=0;n<4;n++){
    const result=await exec(path.join(system,'ping.exe'),['-n','1','-w','1000',address],{windowsHide:true,timeout:4000}).catch(()=>null)
    const match=result?.stdout.match(/[=<]\s*(\d+)\s*ms/i)
    times.push(match?+match[1]:null)
  }
  const valid=times.filter(Number.isFinite)
  const jitter=valid.slice(1).map((v,i)=>Math.abs(v-valid[i]))
  return {address,lookupMs,roundTripMs:times,unmeasured:4-valid.length,meanJitterMs:jitter.length?jitter.reduce((a,b)=>a+b)/jitter.length:null}
}
module.exports={inspect,connection,scripts}

