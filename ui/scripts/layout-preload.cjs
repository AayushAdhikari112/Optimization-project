const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('desktopSections',()=>ipcRenderer.invoke('fixture-sections'))
contextBridge.exposeInMainWorld('ipcRenderer',{
  on(){},removeListener(){},
  async invoke(channel,action) {
    if(channel==='utility') {
      if(action==='stats') return {cpu:43,ramPct:55,freeGB:123.45,netRxSec:123456}
      if(action==='plans') return {options:[],log:[]}
      if(action==='processes') return {list:[]}
    }
    if(channel==='change'&&action==='inventory') return ipcRenderer.invoke('fixture-inventory')
    return null
  }
})
contextBridge.exposeInMainWorld('__IS_WEB_MODE__',true)
localStorage.setItem('opticore.onboardingComplete','true')
localStorage.setItem('opticore.motion','reduce')
