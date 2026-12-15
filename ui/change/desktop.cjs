'use strict'
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const fs=require('node:fs/promises')
const path=require('node:path')
const {system,query}=require('./windows.cjs')

const specs={
  verify:['sfc.exe','/verifyonly'], repair:['sfc.exe','/scannow'],
  scan:['dism.exe','/Online','/Cleanup-Image','/ScanHealth'],
  restore:['dism.exe','/Online','/Cleanup-Image','/RestoreHealth'],
  component:['dism.exe','/Online','/Cleanup-Image','/StartComponentCleanup']
}
async function elevated(kind) {
  if(!Object.hasOwn(specs,kind))throw Error('Unsupported maintenance operation.')
  const [file,...flags]=specs[kind]
  const exit=await query(String.raw`
    $result=Start-Process -FilePath $arg.path -ArgumentList $arg.flags -Verb RunAs -WindowStyle Hidden -PassThru -Wait
    $result.ExitCode
  `,{path:path.join(system,file),flags},1800000)
  const log=path.join(process.env.SystemRoot,'Logs',file==='sfc.exe'?'CBS/CBS.log':'DISM/dism.log')
  if(![0,3010].includes(exit))throw Error('Windows returned '+exit+'. Check '+log)
  return (exit===3010?'RebootRequired':'Command finished')+' · exit '+exit+'. Review '+log+' to confirm the result.'
}
async function selectedFile(win,dialog,filters) {
  const choice=await dialog.showOpenDialog(win,{properties:['openFile'],filters})
  if(choice.canceled)throw Error('Selection cancelled.')
  const file=choice.filePaths[0]
  if(!/^[a-z]:\\/i.test(file)||!(await fs.lstat(file)).isFile())throw Error('Select a local regular file.')
  return file
}
async function desktopTool(win,kind) {
  const {dialog,app,shell}=require('electron')
  const command=async(file,args)=> {
    const result=await promisify(execFile)(file,args,{windowsHide:true,timeout:600000,maxBuffer:4000000})
    return result.stdout.trim()
  }
  switch(kind) {
    case 'drivers': {
      const folder=await dialog.showOpenDialog(win,{properties:['openDirectory'],title:'Choose a folder for a new driver backup'})
      if(folder.canceled)throw Error('Backup cancelled.')
      const target=await fs.mkdtemp(path.join(folder.filePaths[0],'OptiCore-drivers-'))
      const output=await command(path.join(system,'pnputil.exe'),['/export-driver','*',target])
      const total=(await fs.readdir(target)).length
      if(!total)throw Error('No exported packages found. '+output)
      return {target,total,output}
    }
    case 'media': {
      const file=await selectedFile(win,dialog,[{name:'Windows image',extensions:['wim','esd']}])
      if(!/\.(wim|esd)$/i.test(file))throw Error('Select a WIM or ESD image.')
      return command(path.join(system,'dism.exe'),['/Get-ImageInfo','/ImageFile:'+file])
    }
    case 'locks': {
      const file=await selectedFile(win,dialog,[])
      const cli=await query(String.raw`
        $cmd=Get-Command PowerToys.FileLocksmith.CLI.exe -CommandType Application -ErrorAction Stop|Select-Object -First 1
        $sig=Get-AuthenticodeSignature -LiteralPath $cmd.Source
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation,'){throw 'Microsoft-signed File Locksmith required.'}
        $cmd.Source
      `)
      return command(cli,['--json',file])
    }
    case 'shortcut': {
      const file=await selectedFile(win,dialog,[{name:'Application',extensions:['exe']}])
      if(!/\.exe$/i.test(file))throw Error('Select a Windows application.')
      const link=path.join(app.getPath('desktop'),path.basename(file,'.exe')+' (OptiCore).lnk')
      const answer=await dialog.showMessageBox(win,{type:'question',buttons:['Cancel','Create shortcut'],defaultId:0,cancelId:0,message:link,detail:'Target '+file})
      if(answer.response!==1)throw Error('Cancelled.')
      try {await fs.lstat(link);throw Error('Shortcut already exists.')}catch(e){if(e.code!=='ENOENT')throw e}
      if(!shell.writeShortcutLink(link,'create',{target:file}) || shell.readShortcutLink(link).target.toLowerCase()!==file.toLowerCase()) throw Error('Could not verify shortcut.')
      return {link,target:file,undo:'Delete this shortcut from your desktop.'}
    }
    case 'battery': {
      const folder=await fs.mkdtemp(path.join(app.getPath('documents'),'OptiCore-battery-'))
      const file=path.join(folder,'battery-report.html')
      await command(path.join(system,'powercfg.exe'),['/batteryreport','/output',file])
      if(!(await fs.stat(file)).size)throw Error('Empty report.')
      return file
    }
    case 'optimize':return command(path.join(system,'dfrgui.exe'),[])
    case 'tasks':return command(path.join(system,'mmc.exe'),[path.join(system,'taskschd.msc')])
    case 'services':return command(path.join(system,'mmc.exe'),[path.join(system,'services.msc')])
    default:throw Error('Unknown desktop tool.')
  }
}
module.exports={desktopTool,elevated}

