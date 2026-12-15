(() => {
  'use strict'
  const ipc=window.ipcRenderer || require('electron').ipcRenderer
  const call=window.utilityCall=async(name,args)=>{
    const result=await ipc.invoke('utility',name,args)
    if(result?.channel==='utility') throw Error('This server needs a restart. Open the latest OptiCore instance.')
    return result
  }
  const root=document.getElementById('section-utilities')
  const tabs={
    doctor:'PC Doctor',tasks:'Processes',history:'History',compare:'Benchmark',
    storage:'Storage',software:'Software',startup:'Startup',gaming:'Gaming',
    repair:'Repair',power:'Power profiles',recovery:'Recovery'
  }
  window.findUtility=query=>{
    if(!query) return
    return Object.keys(tabs).find(id=>tabs[id].toLowerCase().includes(query)||id===query)
  }
  const fields={cpu:'CPU %',ramPct:'RAM %',gpuLoad:'GPU %',freeGB:'Free GiB',procCount:'Processes'}
  const esc=v=>String(v??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const time=v=>new Date(v).toLocaleString()
  const bytes=n=>n<1048576?Math.round(n/1024)+' KiB':n<1073741824?(n/1048576).toFixed(1)+' MiB':(n/1073741824).toFixed(2)+' GiB'
  const btn=(action,text,main=false)=>`<button type="button" class="btn ${main?'btn-primary':'btn-secondary'}" data-tool="${action}">${esc(text)}</button>`
  const select=(id,options)=>`<select id="uc-${id}" aria-label="${id}">${options.map(([key,value])=>`<option value="${esc(key)}">${esc(value)}</option>`).join('')}</select>`
  const toolbar=(...items)=>'<div class="uc-bar">'+items.join('')+'</div>'
  const table=(cols,rows)=>`<div class="uc-scroll"><table><thead><tr>${cols.map(c=>'<th>'+esc(c)+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')}</tbody></table>${rows.length?'':'<p>No matching entries.</p>'}</div>`
  const metrics=rows=>'<div class="uc-metrics">'+rows.map(([key,val])=>`<div><span>${esc(key)}</span><strong>${esc(val)}</strong></div>`).join('')+'</div>'
  function chart(values, label, max=100) {
    if(values.length<2) return '<p>Waiting for more samples…</p>'
    const points=[]
    const stride=Math.ceil(values.length/700)
    for(let i=0;i<values.length;i+=stride) {
      const peak=Math.max(...values.slice(i,i+stride))
      points.push((i/(values.length-1)*800).toFixed(1)+','+(150-146*peak/max).toFixed(1))
    }
    return `<svg class="uc-chart" viewBox="0 0 800 154" preserveAspectRatio="none" role="img" aria-label="${esc(label)}"><path d="M0 150 L${points.join(' L')} L800 150Z" fill="currentColor" opacity=".09"/><polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`
  }
  function read(key,fallback) {
    try {return JSON.parse(localStorage.getItem('oc.'+key))??fallback} catch {return fallback}
  }
  function save(key,data) {localStorage.setItem('oc.'+key,JSON.stringify(data))}
  let samples=read('samples',[]), tab='doctor', revision=0, timer, recording=false
  let tracking=read('tracking',false)===true
  window.recordSample=s=>{
    if(!tracking) return
    const last=samples.at(-1)
    if(last && s.time-last.time<30000) return
    const {time,cpu,ramPct,gpuLoad,freeGB,procCount}=s
    samples=samples.filter(p=>time-p.time<7*86400000)
    samples.push({time,cpu,ramPct,gpuLoad,freeGB,procCount})
    save('samples',samples)
  }
  const labels={
    doctor:'Check resource pressure and decide what to investigate first.',
    tasks:'Sort active processes and look up their parent processes. Memory is shown in MiB.',
    history:'Recording is opt-in. Store one local sample every 30 seconds for up to seven days while OptiCore is open.',
    compare:'Run the same workload twice. Each run takes five samples over 12 seconds. Results show the median and median absolute deviation (MAD).',
    storage:'Read-only scan of a personal folder. Linked paths are skipped. Results use logical file sizes.',
    software:'Inspect installed packages and updates from the WinGet source. Actions are limited to catalog IDs.',
    startup:'Review Windows startup commands. Use Windows Settings to enable or disable supported apps.',
    gaming:'Measure a 30-second session or import a PresentMon CSV. Frame analysis stays on this PC.',
    repair:'Use Windows integrity checks first. Repairs may require a restart and can take several minutes.',
    power:'Choose a Windows power plan or tie it to one running application. Only the active plan changes.',
    recovery:'Review Windows restore points or undo a recorded power plan change.'
  }
  const tools={}
  window.openUtility=id=>{tab=id;return navigateTo('utilities')}
  window.renderUtility=async()=>{
    clearInterval(timer)
    const current=++revision
    root.innerHTML=`<nav class="uc-tabs" aria-label="Utilities">${Object.entries(tabs).map(([id,t])=>`<button data-page="${id}" aria-pressed="${tab===id}">${t}</button>`).join('')}</nav>
      <article class="uc-panel"><h2>${tabs[tab]}</h2><p>${labels[tab]}</p>
      <div class="uc-controls"></div><div class="uc-status" role="status"></div><div class="uc-content"></div></article>`
    const panel=root.querySelector('.uc-panel')
    const controls=panel.querySelector('.uc-controls'),out=panel.querySelector('.uc-content')
    const status=panel.querySelector('.uc-status')
    const get=id=>panel.querySelector('#uc-'+id)
    const actions={}
    let busy=false
    async function perform(action) {
      if(busy || current!==revision) return
      busy=true
      status.textContent='Working…'
      panel.setAttribute('aria-busy','true')
      try {
        const message=await action()
        status.textContent=typeof message==='string'?message:''
      } catch(e) {status.textContent=e.message}
      finally {busy=false; panel.removeAttribute('aria-busy')}
    }
    panel.onclick=e=>{
      const id=e.target.closest('[data-tool]')?.dataset.tool
      if(id && actions[id]) perform(actions[id])
    }
    root.querySelector('.uc-tabs').onclick=e=>{
      if(e.target.dataset.page) {tab=e.target.dataset.page;window.renderUtility()}
    }
    await perform(()=>tools[tab]({get,controls,out,actions,perform,status,current}))
    if(window.__IS_WEB_MODE__) {
      const desktopOnly=['install','upgrade','uninstall','verify','scan','repair','restore','checkpoint','recover','apply','watch','stop','undo']
      if(tab==='storage') return
      for (const el of panel.querySelectorAll('[data-tool]')) {
        if(desktopOnly.includes(el.dataset.tool)) {
          el.disabled=true
          el.title='Available in the desktop app'
        }
      }
      if (panel.querySelector('button:disabled')) controls.insertAdjacentHTML('beforeend','<p>Open the desktop app to make system changes.</p>')
    }
  }

  tools.doctor=async({controls,out,actions})=>{
    controls.innerHTML=toolbar(btn('again','Scan again',true),btn('tasks','Inspect processes'),btn('startup','Review startup'),btn('storage','Explore storage'))
    for(const id of ['tasks','startup','storage']) actions[id]=()=>window.openUtility(id)
    actions.again=async()=>{
      const [health,elevated]=await Promise.all([call('health'),call('admin').catch(()=>null)])
      const pct=n=>n==null?'—':n+'%'
      const recommendations=[]
      if(health.cpuPct>=85) recommendations.push('Sort Processes by CPU and check whether the same app stays at the top.')
      if(health.ramPct>=85) recommendations.push('Sort Processes by memory. Save work before closing unused applications.')
      if(health.diskPct>=90) recommendations.push('Analyze Downloads or Videos in Storage to find large files for review.')
      if(!recommendations.length && health.score!=null) recommendations.push('No resource thresholds were exceeded. Review History if slowdowns are intermittent.')
      out.innerHTML=metrics([['Resource score',health.score==null?'—':health.score+'/100'],['CPU',pct(health.cpuPct)],['Memory',pct(health.ramPct)],['Drive used',pct(health.diskPct)]])+
        recommendations.map(t=>'<p>'+esc(t)+'</p>').join('')+'<h3>Scan results</h3>'+[...health.issues,...health.good].map(t=>'<p class="uc-row">'+esc(t)+'</p>').join('')+
        '<p>Starts at 100. CPU at 85% costs 30 points, RAM at 85% costs 35, and a 90% full drive costs 35. A single spike may be temporary. Check history before changing settings.</p>'+
        '<p>Administrator access · '+(elevated==null?'Unknown':elevated?'Yes':'No')+'</p>'
    }
    return actions.again()
  }

  tools.tasks=async({controls,out,get,actions,perform,current})=>{
    controls.innerHTML=toolbar('<input id="uc-filter" type="search" placeholder="Search name or PID" aria-label="Search processes">',select('sort',[['cpu','Highest CPU'],['mem','Highest memory'],['name','Name'],['parent','Parent PID']]),btn('refresh','Refresh'),btn('pause','Pause'))
    let list=[],paused=false
    function draw() {
      const query=get('filter').value.toLowerCase(),sort=get('sort').value
      const byId=new Map(list.map(p=>[p.pid,p.name]))
      const filtered=list.filter(p=>(p.name+' '+p.pid).toLowerCase().includes(query)).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):b[sort]-a[sort])
      const x=out.querySelector('.uc-scroll')?.scrollLeft||0
      out.innerHTML='<p>'+filtered.length+' of '+list.length+' processes</p>'+table(['Process','PID','CPU %','MiB','Parent','State'],filtered.map(p=>[p.name,p.pid,p.cpu,p.mem,(byId.get(p.parent)||'')+' '+(p.parent??''),p.state]))
      out.querySelector('.uc-scroll').scrollLeft=x
    }
    get('filter').oninput=get('sort').onchange=draw
    actions.refresh=async()=>{list=(await call('processes')).list;draw()}
    actions.pause=()=>{paused=!paused; controls.querySelector('[data-tool=pause]').textContent=paused?'Resume':'Pause'}
    timer=setInterval(()=>{
      if(current!==revision||!root.classList.contains('active')) return clearInterval(timer)
      if(!paused&&!document.hidden) perform(actions.refresh)
    },8000)
    return actions.refresh()
  }

  tools.history=({controls,out,get,actions})=>{
    controls.innerHTML=toolbar(select('metric',Object.entries(fields).slice(0,3)),select('hours',[[1,'Last hour'],[24,'Last day'],[168,'Last week']]),btn('refresh','Refresh'),btn('tracking',tracking?'Pause recording':'Enable recording'),btn('clear','Clear history'))
    function draw(){
      const key=get('metric').value
      const series=samples.filter(p=>Date.now()-p.time<=+get('hours').value*3600000 && Number.isFinite(p[key]))
      if(!series.length) {out.textContent='No readings available for this period.';return}
      const data=series.map(s=>s[key])
      out.innerHTML=metrics([['Samples',data.length],['Average',summarize(series)[key]+'%'],['Peak',Math.max(...data)+'%'],['Latest',data.at(-1)+'%']])+chart(data,fields[key])+
        '<p>'+time(series[0].time)+' – '+time(series.at(-1).time)+' · Sample order, 0–100%. Time offline is excluded.</p>'
    }
    get('metric').onchange=get('hours').onchange=actions.refresh=draw
    actions.tracking=()=>{tracking=!tracking; save('tracking',tracking);return window.renderUtility()}
    actions.clear=()=>{if(confirm('Clear resource history on this device?')){samples=[];save('samples',[]);draw()}}
    draw()
  }

  tools.compare=({controls,out,actions,status})=>{
    controls.innerHTML=toolbar(btn('before','Record baseline',true),btn('after','Record comparison'),btn('reset','Reset'))
    const draw=()=>{
      const {before,after}=read('comparison',{})
      const rows=Object.entries(fields).map(([key,name])=>{
        const a=before?.[key],b=after?.[key]
        return [name,a,before?.spread?.[key],b,after?.spread?.[key],a==null||b==null?'—':+(b-a).toFixed(2)]
      })
      out.innerHTML=table(['Metric',before?time(before.time):'Before','MAD',after?time(after.time):'After','MAD','Change'],rows)+'<p>Percentage changes are in percentage points. These are resource samples, not a synthetic speed score.</p>'
    }
    for(const stage of ['before','after']) actions[stage]=async()=>{
      if(recording) throw Error('A recording is in progress.')
      const data=stage==='before'?{}:read('comparison',{})
      if(stage==='after'&&!data.before) throw Error('Record a baseline first.')
      const batch=[]
      recording=true
      try {
        for(let i=0;i<5;i++) {
          if(i) await new Promise(r=>setTimeout(r,3000))
          if(current!==revision || !root.classList.contains('active')) return
          status.textContent='Recording '+(i+1)+' of 5…'
          batch.push(await call('stats'))
        }
        data[stage]={time:Date.now(),...trialSummary(batch)}
        save('comparison',data);draw()
      } finally { recording=false }
    }
    actions.reset=()=>{save('comparison',{});draw()}
    draw()
  }

  tools.storage=({controls,out,get,actions})=>{
    controls.innerHTML=toolbar(select('folder',['Downloads','Documents','Desktop','Pictures','Music','Videos'].map(x=>[x,x])),btn('scan','Analyze folder',true))
    actions.scan=async()=>{
      const folder=get('folder').value
      const r=await call('storage',{folder})
      out.innerHTML=metrics([['Folder',folder],['Total',bytes(r.bytes)],['Files',r.count],['Skipped',r.skipped]])+
        '<h3>Largest items</h3>'+r.groups.map(g=>`<div class="uc-size"><span>${esc(g.name)}</span><meter min="0" max="${r.bytes||1}" value="${g.size}"></meter><b>${bytes(g.size)}</b></div>`).join('')+
        table(['Largest files','Size'],r.files.map(f=>[f.name,bytes(f.size)]))
      if(r.partial) return 'Partial results. Scan reached the 25,000 entry or 20 second limit.'
    }
  }

  tools.startup=async({controls,out,actions})=>{
    controls.innerHTML=toolbar(btn('refresh','Refresh',true),btn('open','Open Startup Apps'))
    actions.open=async()=>{await call('startupSettings')}
    actions.refresh=async()=>{
      const entries=await call('startup')
      out.innerHTML=table(['Name','Location','Command'],entries.map(e=>[e.Name,e.Location,e.Command]))
      return entries.length+' startup commands found. Registration alone does not indicate boot impact.'
    }
    return actions.refresh()
  }

  tools.software=async({controls,out,get,actions})=>{
    const apps=(await ipc.invoke('catalog:get')).apps
    controls.innerHTML=toolbar(btn('list','Installed apps',true),btn('updates','Check updates'),btn('catalog','Browse catalog'))+
      toolbar(select('package',apps.map(a=>[a.id,a.name])),btn('install','Install'),btn('upgrade','Update'),btn('uninstall','Uninstall'))
    actions.catalog=()=>navigateTo('software-install')
    for(const mode of ['list','updates','install','upgrade','uninstall']) actions[mode]=async()=>{
      const id=get('package').value
      const scan=['list','updates'].includes(mode)
      if(!scan&&!confirm(mode+' '+id+' with WinGet? This change has no automatic rollback.'))return
      out.textContent=''
      const result=scan?await call('packages',{updates:mode==='updates'}):await call('package',{id,mode})
      out.innerHTML='<pre>'+esc(result || 'Command completed.')+'</pre>'
    }
    return 'WinGet '+await call('winget')
  }

  tools.gaming=async({controls,out,get,actions,perform})=>{
    controls.innerHTML=toolbar('<label>Import CSV <input id="uc-csv" type="file" accept=".csv"></label>')
    function report(csv){
      const r=frameReport(csv)
      out.innerHTML=metrics([['Average FPS',r.fps],['1% low',r.low],['0.1% low',r.tail],['Frames',r.frames.length],['P95 frame time',r.p95+' ms'],['P99 frame time',r.p99+' ms'],['Frames over '+r.threshold+' ms',r.slow]])+
        '<h3>Frame time in milliseconds</h3>'+chart(r.frames,'Frame times',r.frames.reduce((a,b)=>Math.max(a,b),1))+
        '<p>Most sampled stream · '+esc(r.stream)+'. Lows use the mean duration of the slowest frames. At least 100 or 1,000 frames are needed respectively.</p>'
    }
    get('csv').onchange=()=>perform(async()=>{
      const file=get('csv').files[0]
      if(!file)return
      if(file.size>24000000)throw Error('Choose a CSV under 24 MB.')
      report(await file.text())
    })
    if(!await call('recorder')) return 'Capture unavailable. Install PresentMon Console and set OPTICORE_PRESENTMON to its executable path, then restart.'
    const {list}=await call('processes')
    controls.insertAdjacentHTML('beforeend',toolbar(select('game',list.filter(p=>p.pid>0).map(p=>[p.pid,p.name+' · '+p.pid])),btn('capture','Capture 30 seconds',true)))
    actions.capture=async()=>report(await call('capture',{pid:+get('game').value}))
  }

  tools.repair=({controls,out,actions})=>{
    const jobs={verify:'Verify system files',scan:'Scan Windows image',restore:'Repair Windows image',repair:'Repair system files'}
    controls.innerHTML=toolbar(...Object.entries(jobs).map(([id,label])=>btn(id,label)))
    const draw=()=>{out.innerHTML='<h3>Recent checks and repairs</h3>'+table(['When','Action','Result'],read('repairs',[]))}
    for(const [kind,title] of Object.entries(jobs)) actions[kind]=async()=>{
      if(!confirm(title+' now? '+(['restore','repair'].includes(kind)?'This changes Windows files. Create a restore point first.':'This check can take several minutes.')))return
      let result,summary
      try {result=await call('repair',{kind});summary='Command completed. Review output.'}
      catch(e) {result=e.message;summary='Could not complete.'}
      save('repairs',[[time(Date.now()),title,summary],...read('repairs',[])].slice(0,20))
      draw()
      out.insertAdjacentHTML('afterbegin','<pre>'+esc(result)+'</pre>')
      return summary
    }
    draw()
  }

  tools.power=async({controls,out,actions,get})=>{
    const p=await call('plans')
    const name=id=>p.options.find(o=>o.id===id)?.name||id
    controls.innerHTML=toolbar(select('plan',p.options.map(o=>[o.id,o.name])),btn('apply','Apply plan',true),btn('refresh','Refresh'),btn('log','Change history'))
    get('plan').value=p.active
    actions.refresh=()=>window.renderUtility()
    actions.log=()=>window.openUtility('recovery')
    actions.apply=async()=>{
      const id=get('plan').value
      if(id!==p.active && confirm('Activate '+name(id)+'? This may change heat and battery use.')) {
        await call('plan',{id});await window.renderUtility()
      }
    }
    out.innerHTML=metrics([['Active plan',name(p.active)],['Automatic rule',p.rule?p.rule.app+' → '+name(p.rule.id):'Off']])+
      '<h3>Automatic switching</h3><p>While the service runs, check for one executable every 10 seconds. Restore the previous plan after it closes. Stop the rule before quitting. After a restart, reopen Power profiles to resume.</p>'
    if(p.rule||p.auto) {
      out.insertAdjacentHTML('beforeend',btn('stop','Stop rule and restore'))
      actions.stop=async()=>{await call('stop');await window.renderUtility()}
    } else {
      out.insertAdjacentHTML('beforeend',toolbar('<input id="uc-exe" aria-label="Executable name" placeholder="Application.exe" maxlength="120">',btn('watch','Use selected plan for app')))
      actions.watch=async()=>{
        const app=get('exe').value.trim(),id=get('plan').value
        if(!app || !confirm('Use '+name(id)+' whenever '+app+' is running?'))return
        await call('watch',{app,id});await window.renderUtility()
      }
    }
    return p.watchError
  }

  tools.recovery=async({controls,out,actions,get})=>{
    controls.innerHTML=toolbar(btn('checkpoint','Create restore point',true),btn('points','View restore points'),btn('recover','Open System Restore'))
    actions.checkpoint=async()=>{
      if(confirm('Create a Windows restore point?'))return 'Created restore point #'+(await call('checkpoint')).id
    }
    actions.recover=async()=>{if(confirm('Open the Windows System Restore wizard?'))await call('recovery')}
    actions.points=async()=>{
      const points=await call('points')
      get('points').innerHTML=table(['Number','Description','Created'],points.map(p=>[p.SequenceNumber,p.Description,p.CreationTime]))
    }
    out.innerHTML='<div id="uc-points"></div><h3>Power plan changes</h3>'
    const p=await call('plans')
    const name=id=>p.options.find(o=>o.id===id)?.name||id
    const entry=p.log[0]
    if(entry && p.active===entry.to) {
      out.insertAdjacentHTML('beforeend',btn('undo','Restore '+name(entry.from)))
      actions.undo=async()=>{
        if(!confirm('Return to '+name(entry.from)+'?'))return
        await call('undo',{at:entry.at});await window.renderUtility()
      }
    }
    out.insertAdjacentHTML('beforeend',table(['When','Action','From','To','Verified'],p.log.map(e=>[time(e.at),e.action,name(e.from),name(e.to),e.verified?'Yes':'No'])))
  }
})()

