// Render local fixtures in an isolated Electron window without system actions.
const {app,BrowserWindow,ipcMain}=require('electron')
const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
app.disableHardwareAcceleration()
setTimeout(()=>{console.error('Layout test timed out');app.exit(2)},180000)
const html=path.join(root,'modules/html')
const sections=require('../modules/js/sections.js')
ipcMain.handle('fixture-sections',()=>sections.map(f=>fs.readFileSync(path.join(html,f+'.html'),'utf8')).join('\n'))
ipcMain.handle('fixture-inventory',()=>({inventory:require('../change/inventory.json'),records:[],folders:[]}))
function inspect() {
  const problems=new Set()
  const ids=new Set()
  for(const el of document.querySelectorAll('[id]')) {
    if(ids.has(el.id)) problems.add('duplicate id '+el.id)
    ids.add(el.id)
  }
  const name=e=>e.id||e.classList[0]||e.tagName
  const seen=[]
  // Scrolled-out buttons cannot overlap controls outside their scrollport.
  function visibleBox(element,rect) {
    let {top,bottom,left,right}=rect
    for(let p=element.parentElement;p;p=p.parentElement) {
      const style=getComputedStyle(p)
      if(style.overflowX==='visible'&&style.overflowY==='visible') continue
      const box=p.getBoundingClientRect()
      if(style.overflowY!=='visible') {
        top=Math.max(top,box.top)
        bottom=Math.min(bottom,box.bottom)
      }
      if(style.overflowX!=='visible') {
        left=Math.max(left,box.left)
        right=Math.min(right,box.right)
      }
    }
    return {top,bottom,left,right}
  }
  const scope=document.querySelector('dialog[open]')||document.body
  for(const e of scope.querySelectorAll('*:not(svg,svg *,script,style,.section:not(.active) *)')) {
    if(!e.offsetWidth||!e.offsetHeight||e.closest('[hidden]')) continue
    const r=e.getBoundingClientRect(), style=getComputedStyle(e)
    if(style.visibility==='hidden'||r.right<=0||style.opacity==='0') continue
    if(e.scrollWidth>e.clientWidth+3&&e.clientWidth&& !['auto','scroll'].includes(style.overflowX)&&style.textOverflow!=='ellipsis'&&!e.matches('input,textarea,select'))
      problems.add(name(e)+'+'+(e.scrollWidth-e.clientWidth))
    if(e.matches('button,a,input:not([type=hidden]),select,textarea')&&r.width>=12&&r.height>=12) {
      if(e.scrollHeight>e.clientHeight+3&&e.matches('button')) problems.add(name(e)+' clipped')
      const a=visibleBox(e,r)
      if(a.bottom<=a.top||a.right<=a.left) continue
      const hit=seen.find(([el,b])=>!el.contains(e)&&!e.contains(el)&&Math.min(b.right,a.right)>Math.max(b.left,a.left)+3&&Math.min(b.bottom,a.bottom)>Math.max(b.top,a.top)+3)
      if(hit) problems.add(name(e)+' overlaps '+name(hit[0]))
      seen.push([e,a])
    }
  }
  return [...problems]
}
async function check() {
  const win=new BrowserWindow({show:false,width:1366,height:800,frame:false,webPreferences:{
    partition:'layout-tests',backgroundThrottling:false,preload:path.join(__dirname,'layout-preload.cjs')
  }})
  const wc=win.webContents
  wc.on('preload-error',(_,file,error)=>console.error(file,error))
  wc.on('render-process-gone',(_,details)=>console.error(details))
  wc.session.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_,cb)=>cb({cancel:true}))
  const js=source=>wc.executeJavaScript(source)
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  let failures=0
  for(const file of ['dashboard.html','index.html','dist/renderer/index.html']) {
    console.log('Checking',file)
    await win.loadFile(path.join(root,file))
    await wc.insertCSS('*,*::before,*::after{transition:none!important;animation:none!important}')
    await js('document.fonts.ready.then(()=>true)')
    await wait(850)
    const pages=file==='dashboard.html'?await js("Array.from(document.querySelectorAll('section.section[id]'),e=>e.id.slice(8))"):[file]
    console.log(file,pages.length)
    for(const width of [1366,1025,768,390,320]) {
      const size={width,height:width===768?480:width<500?680:768}
      wc.enableDeviceEmulation({screenPosition:'desktop',viewSize:size,screenSize:size,scale:1,deviceScaleFactor:1})
      for(let i=0;i<50&&Math.abs(await js('innerWidth')-width)>1;i++) await wait(30)
      if(Math.abs(await js('innerWidth')-width)>1) throw Error('Resize failed at '+width+' actual '+await js('innerWidth'))
      await js("document.documentElement.dataset.theme="+JSON.stringify(width===768?'dark':'light'))
      const found=new Set()
      const report=async page=>{
        const issues=await js('('+inspect.toString()+')()')
        const fresh=issues.filter(issue=>!found.has(issue))
        if(fresh.length) console.log(width,page,fresh.slice(0,16).join(', '))
        issues.forEach(issue=>found.add(issue))
      }
      for(const page of pages) {
        if(file==='dashboard.html') await js('navigateTo('+JSON.stringify(page)+')')
        if(process.env.LAYOUT_SHOTS && [1366,390].includes(width)&&['dashboard','perf-cpu','index.html','dist/renderer/index.html','diag-health','settings','software-install','perf-gaming'].includes(page)) {
          await js('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
          await wait(200)
          const shot=await wc.capturePage({x:0,y:0,...size})
          fs.writeFileSync(path.join(root,'dist',page.replaceAll('/','-')+width+'.png'),shot.resize({width:Math.min(width,900)}).toPNG())
        }
        await report(page)
        if(['diag-health','win-ui','perf-gaming'].includes(page)) {
          const selector='#section-'+page+(page==='perf-gaming'?' [data-tab]':' .si-tab')
          const tabs=await js('document.querySelectorAll("'+selector+'").length')
          for(let i=1;i<tabs;i++) {
            await js('document.querySelectorAll("'+selector+'")['+i+'].click()')
            if(page!=='perf-gaming' && !await js("document.querySelector('.section.active .si-panel.active')?.offsetWidth>0")) throw Error('Missing tab in '+page)
            await report(page+' tab '+i)
          }
          await js('document.querySelector("'+selector+'").click()')
        }
        if(page==='perf-cpu') {
          if(!await js("document.querySelector('#section-perf-cpu .tweak-details-trigger').click(); document.querySelector('#tweakDetailsDrawer').open")) throw Error('Drawer did not open')
          await report('drawer')
          await js("document.getElementById('tweakDrawerCloseBtn').click()")
        }
      }
      if(file==='dashboard.html') {
        await js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true}))")
        if(!await js("document.activeElement.id==='pageSearch'")) throw Error('Sidebar search did not receive focus')
        await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))")
      }
      if(file==='dashboard.html' && width<1024) {
        await js('mobileNavToggle.click()')
        if(!await js("document.querySelector('.main-wrapper').inert && closeNavigation.offsetWidth>0")) throw Error('Mobile navigation did not open')
        await js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))")
        if(await js("document.querySelector('.main-wrapper').inert")) throw Error('Mobile navigation did not close')
      }
      failures+=found.size
    }
  }
  console.log('Layout warnings:',failures)
  app.exit(failures?1:0)
}
app.whenReady().then(check).catch(error=>{console.error(error);app.exit(2)})
