'use strict'
const {contextBridge,ipcRenderer}=require('electron')
const permitted=new Set([
  'gaming-session','change','utility','is-admin','system:is-admin','minimize-window','catalog:get','winget:detect',
  'memory-get-state','memory-get-stats','memory-clean','get-system-stats','get-hw-cpu','get-hw-gpu',
  'get-hw-memory','get-process-list','get-thread-handle-count','get-disk-io','get-startup-items',
  'get-services','get-scheduled-tasks','get-background-apps','get-disk-health','get-dev-caches',
  'get-browser-caches','get-windows-cleanup','get-thermal','get-network-diagnostics','get-privacy-settings',
  'get-security-status','get-battery','get-power-plan','get-restore-history','get-smart-profile',
  'get-health-score','timer-query','take-benchmark'
])
const listeners=new Map()
contextBridge.exposeInMainWorld('ipcRenderer',{
  invoke:(channel,...args)=>{
    if(!permitted.has(channel)) return Promise.reject(Error('Action unavailable. Use the Change Center.'))
    return ipcRenderer.invoke(channel,...args)
  },
  on:(channel,fn)=>{
    if(channel!=='memory-clean-progress') return
    const listener=(_,value)=>fn(null,value)
    listeners.set(fn,listener)
    ipcRenderer.on(channel,listener)
  },
  removeListener:(channel,fn)=>{
    const listener=listeners.get(fn)
    if(channel==='memory-clean-progress'&&listener) ipcRenderer.removeListener(channel,listener)
    listeners.delete(fn)
  }
})
contextBridge.exposeInMainWorld('desktopSections',()=>ipcRenderer.invoke('dashboard:sections'))

