'use strict'
const {promisify}=require('node:util')
const {execFile}=require('node:child_process')
const path=require('node:path')
const {records}=require('./engine.cjs')
const system=path.join(process.env.SystemRoot||'C:\\Windows','System32')
const powershell=path.join(system,'WindowsPowerShell','v1.0','powershell.exe')
async function query(fixedScript,parameters={},timeout=45000) {
  const script="$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;$arg=$env:OC_INPUT|ConvertFrom-Json; $answer=& { "+fixedScript+" }; ConvertTo-Json -InputObject $answer -Depth 6 -Compress"
  try {
    const {stdout}=await promisify(execFile)(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],
      {windowsHide:true,timeout,maxBuffer:12000000,env:{...process.env,OC_INPUT:JSON.stringify(parameters)}})
    return JSON.parse(stdout.trim()||'null')
  } catch(e) {
    throw Error(e.killed?'Windows query timed out.':String(e.stderr||e.message).replace(/<[^>]+>/g,' ').replaceAll('_x000D__x000A_',' ').slice(0,240))
  }
}
const context=String.raw`
$cv=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$managed=[bool]((Get-CimInstance Win32_ComputerSystem).PartOfDomain -or
  (Test-Path 'HKLM:\SYSTEM\CurrentControlSet\Control\CloudDomainJoin\JoinInfo') -or
  (Test-Path 'HKLM:\SOFTWARE\Microsoft\Provisioning\OMADM\Accounts\*'))
$policy=$false
foreach($hive in @('HKCU:','HKLM:')) {
  foreach($branch in @('\Software\Microsoft\Windows\CurrentVersion\Policies\Explorer','\Software\Policies\Microsoft\Windows\Explorer')) {
    if(Test-Path ($hive+$branch)) {
      $names=(Get-Item ($hive+$branch)).Property
      if($names -match 'Hidden|FileExt|FolderOptions|NoSetFolders'){ $policy=$true }
    }
  }
}
$base=[Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser','Registry64')
$sub='Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$key=$base.OpenSubKey($sub)
function ReadPreference($key,$name) {
  if(!$key -or $key.GetValueNames() -notcontains $name){return @{exists=$false}}
  return @{exists=$true;kind=$key.GetValueKind($name).ToString();value=$key.GetValue($name)}
}
`
async function detect() {
  const data=await query(context+String.raw`
    @{build=$cv.CurrentBuild;edition=$cv.EditionID;release=$cv.DisplayVersion;sid=$sid;managed=$managed;policy=$policy;available=($null -ne $key);
      extensions=(ReadPreference $key 'HideFileExt');hidden=(ReadPreference $key 'Hidden')}
  `)
  const {extensions,hidden,...os}=data
  return {...os,arch:process.arch,values:{extensions,hidden,hideExtensions:extensions,hideHidden:hidden}}
}
async function write(id,expected,value,sid) {
  const record=records.find(r=>r.id===id)
  if(!record || typeof value?.exists!=='boolean' || (value.exists && (value.kind!=='DWord'||!Number.isInteger(value.value)))) throw Error('Unsupported registry operation.')
  return query(context+String.raw`
    if($sid -ne $arg.sid -or $managed -or $policy -or !$key){throw 'Account or policy changed.'}
    $before=ReadPreference $key $arg.name
    if($before.exists -ne $arg.expected.exists -or $before.kind -ne $arg.expected.kind -or $before.value -ne $arg.expected.value){throw 'Preference changed.'}
    $w=$base.OpenSubKey($sub,$true)
    try {
      if($arg.value.exists){$w.SetValue($arg.name,[int]$arg.value.value,[Microsoft.Win32.RegistryValueKind]::DWord)}
      else{$w.DeleteValue($arg.name,$false)}
      $w.Flush()
    } finally { $w.Dispose() }
    $true
  `,{sid,name:record.name,expected,value})
}
module.exports={query,system,detect,write}

