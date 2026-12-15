'use strict'
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {engine,Journal,records,parseProfile,compatibility}=require('./engine.cjs')
const {inspect,connection}=require('./inspect.cjs')
const windows=require('./windows.cjs')
const inventory=require('./inventory.json')
const folders=['Downloads','Documents','Pictures','Videos','Music','Desktop']
let journal, operations, watch
const events=[]
function database() {
  if(!journal) {
    journal=new Journal(path.join(os.homedir(),'AppData/Local/OptiCore/preferences.sqlite'))
    operations ||= engine(windows,journal)
  }
  return journal
}
function publicEvent({sid,...event}) {return event}
function activity(folder) {
  if(!folders.includes(folder)) throw Error('Choose a personal folder.')
  const dir=path.join(os.homedir(),folder)
  if(fs.lstatSync(dir).isSymbolicLink()) throw Error('Linked folders are unavailable.')
  stop()
  const handle=fs.watch(dir,{persistent:false},(kind,name)=>{
    events.unshift({time:new Date().toISOString(),kind:kind==='rename'?'Created, removed or renamed':'Modified',item:name?path.basename(name):'Unknown'})
    events.length=Math.min(100,events.length)
  })
  const timeout=setTimeout(stop,60000)
  timeout.unref()
  watch={handle,timeout,folder}
  handle.on('error',stop)
  return folder
}
function stop(){
  if(watch){clearTimeout(watch.timeout);watch.handle.close();watch=null}
  events.length=0
}
const allowed=new Set(inventory.map(i=>i.probe).filter(Boolean))
const actions={
  inventory:()=>({inventory,records,folders}),
  inspect:({id})=>{
    if(!allowed.has(id)) throw Error('Unsupported inspection.')
    return inspect(id)
  },
  detect:async()=>{
    const os=await windows.detect()
    const {sid,...view}=os
    return {...view,blocked:compatibility(os)}
  },
  preview:async({profile})=>{
    parseProfile(profile)
    // Planning must never open or create the audit database.
    operations ||= engine(windows,{add:e=>database().add(e),read:b=>database().read(b)})
    return operations.preview(profile)
  },
  apply:async({token,approve})=>{
    if(!operations) throw Error('Start with a new preview.')
    return (await operations.run(token,approve)).map(publicEvent)
  },
  cancel:({token})=>operations?.cancel(token) || false,
  history:()=>database().read().map(publicEvent),
  undo:async({batch,id,approve})=>{
    database()
    return (await operations.undo(batch,approve,id)).map(publicEvent)
  },
  network:({host})=>connection(host),
  flush:async({approve})=>{
    if(approve!==true) throw Error('Explicit confirmation required.')
    return (await promisify(execFile)(path.join(windows.system,'ipconfig.exe'),['/flushdns'],{windowsHide:true,timeout:15000})).stdout
  },
  watch:({folder})=>activity(folder),
  changes:()=>({folder:watch?.folder,events}),
  stop:()=>{stop();return true}
}
async function dispatch(op,params={}) {
  if(typeof op!=='string'||!Object.hasOwn(actions,op)) throw Error('Unknown change center action.')
  return actions[op](params)
}
module.exports={dispatch}

