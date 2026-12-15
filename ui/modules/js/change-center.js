(() => {
  'use strict'
  const host=document.getElementById('section-changes')
  const invoke=async(action,params={})=>{
    const result=await window.ipcRenderer.invoke('change',action,params)
    if(result?.channel==='change'||result==null && action==='inventory') throw Error('Restart the server to load Change Center.')
    return result
  }
  const escape=value=>String(value??'Unavailable').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const button=(action,text,value='',primary=false)=>`<button class="btn ${primary?'btn-primary':'btn-secondary'}" data-action="${action}" data-value="${escape(value)}">${escape(text)}</button>`
  const value=v=>v?.exists?v.kind+' '+v.value:'Absent'
  const q=s=>host.querySelector(s)
  const json=v=>JSON.stringify(v,null,2)
  const save=(name,text)=>{
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}))
    link.download=name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  const labels={catalog:'Feature catalog',preferences:'Preferences',audit:'History & undo',connection:'Connectivity',watch:'Folder activity',schedule:'Maintenance',setup:'Setup XML'}
  const desktopNames={optimize:'Optimize Drives',services:'Windows Services',tasks:'Task Scheduler',locks:'Inspect file locks',drivers:'Export drivers',battery:'Battery report',media:'Inspect WIM or ESD',component:'Clean component store',shortcut:'Create desktop shortcut'}
  const panelNames={...labels,flush:'Flush DNS cache'}
  let data,tab='catalog',plan,selected=[],revision=0,fileTimer,scheduled,log=[],currentRows=[],busy=false
  const status=message=>{if(q('.cc-status'))q('.cc-status').textContent=message}
  window.openChanges=page=>{tab=page;return navigateTo('changes')}
  window.renderChanges=async()=>{
    if(fileTimer && tab!=='watch') invoke('stop').catch(()=>{})
    const view=++revision
    plan=null
    clearInterval(fileTimer)
    host.innerHTML=`<div class="uc-tabs">${Object.entries(labels).map(([key,label])=>button('tab',label,key,key===tab)).join('')}</div>
      <div class="uc-panel"><h2>${labels[tab]}</h2><p role="status" class="cc-status">Loading…</p>
      <div class="cc-body"></div><div class="cc-result"></div></div>`
    try {
      data ||= await invoke('inventory')
      if(view!==revision)return
      status('')
      await panels[tab]()
    } catch(e) {status(e.message)}
  }
  function list() {
    const query=q('#cc-query').value.trim().toLowerCase()
    const rows=data.inventory.filter(r=>[r.title,r.category,r.purpose].join(' ').toLowerCase().includes(query)&&
      (!q('#cc-group').value||r.category===q('#cc-group').value)&&(!q('#cc-risk').value||r.risk===q('#cc-risk').value))
    q('.cc-count').textContent=rows.length+' of '+data.inventory.length
    q('.cc-list').innerHTML=rows.map(r=>`<article>
      <div class="cc-meta"><span>${escape(r.category.slice(3))}</span><b>${r.risk}</b></div>
      <h3>${escape(r.title)}</h3><p>${escape(r.purpose)}</p>
      <small class="cc-availability">${escape(r.delivery==='Inspect'?'Inspection only':r.delivery==='Windows'?'Windows settings only':r.delivery==='Partial'?'Limited support':'Available')}</small>
      <div class="cc-actions">${r.probe?button('inspect','Inspect',r.probe):''}
      ${r.tool?button('tool','Open '+({compare:'benchmark',tasks:'processes'}[r.tool]||r.tool),r.tool):''}
      ${r.panel?button(r.panel==='flush'?'flush':'tab',panelNames[r.panel],r.panel):''}
      ${r.desktop?button('desktop',desktopNames[r.desktop],r.desktop):''}
      ${r.settings?`<a class="btn btn-secondary" href="ms-settings:${r.settings}">Windows Settings ↗</a>`:''}
      ${r.delivery==='Deferred'?'<span>Pending compatibility and safety review</span>':''}</div></article>`).join('')
  }
  function results(result,description) {
    const out=q('.cc-result')
    out.innerHTML='<h3>'+escape(description)+'</h3><input type="search" placeholder="Filter readings" aria-label="Filter inspection results"><pre></pre>'
    const lines=(Array.isArray(result)?result:[result]).map(row=>typeof row==='string'?row:json(row))
    const draw=()=>{
      const filter=out.querySelector('input').value.toLowerCase()
      out.querySelector('pre').textContent=lines.filter(x=>x&&x.toLowerCase().includes(filter)).join('\n\n')||'No matching readings.'
    }
    out.querySelector('input').oninput=draw
    draw()
    out.scrollIntoView({block:'start'})
  }
  const panels={
    catalog(){
      const groups=[...new Set(data.inventory.map(r=>r.category))]
      q('.cc-body').innerHTML=`<p>Inspect current settings or open the corresponding Windows page. Descriptions show the intended feature. Only the listed actions are available.</p>
       <div class="uc-bar"><input type="search" id="cc-query" aria-label="Find a feature" placeholder="Search features">
       <select aria-label="Category" id="cc-group"><option value="">All categories</option>${groups.map(g=>'<option>'+escape(g)+'</option>').join('')}</select>
       <select id="cc-risk" aria-label="Risk"><option value="">All risks</option><option>Low</option><option>Conditional</option><option>Advanced</option></select>
       <span class="cc-count"></span></div><div class="cc-list"></div>`
      q('#cc-query').oninput=q('#cc-group').onchange=q('#cc-risk').onchange=list
      list()
    },
    async preferences(){
      status('Reading your current Explorer settings…')
      const os=await invoke('detect')
      if(tab!=='preferences')return
      status(os.blocked||'Review changes before applying them. Only your Windows account is affected.')
      q('.cc-body').innerHTML=`<div class="uc-metrics"><div><span>Windows</span><strong>${escape(os.release)} · ${escape(os.edition)}</strong></div><div><span>Build</span><strong>${escape(os.build)} · ${escape(os.arch)}</strong></div><div><span>Managed device</span><strong>${os.managed?'Yes':'No'}</strong></div></div>
        ${data.records.map(r=>`<label class="cc-option"><input type="checkbox" value="${r.id}" ${selected.includes(r.id)?'checked':''}><span><strong>${r.title}</strong><small>${r.effect}</small><small>HKCU · ${r.name} · ${value(os.values[r.id])} → DWORD ${r.value}</small></span></label>`).join('')}
        <p>Conditional risk · Explorer may need reopening or sign-out. Profiles contain preference IDs only. Changes require the desktop app.</p>
        <div class="uc-bar">${button('preview','Preview changes','',true)}${button('export','Export profile')}<label>Import JSON <input id="cc-file" type="file" accept=".json"></label></div>`
      q('.cc-body').onchange=async e=>{
        plan=null
        q('.cc-result').innerHTML=''
        if(e.target.id==='cc-file'){
          try{
            const file=e.target.files[0]
            if(!file||file.size>8192)throw Error('Choose a profile under 8 KB.')
            const profile=JSON.parse(await file.text())
            await invoke('preview',{profile})
            selected=profile.ids
            await panels.preferences()
            status('Profile loaded. Preview the selected preferences to continue.')
          }catch(e){status(e.message)}
        }else {
          selected=[...host.querySelectorAll('.cc-option input:checked')].map(i=>i.value)
        }
      }
    },
    async audit(){
      const entries=await invoke('history')
      if(tab!=='audit')return
      currentRows=entries
      const latest=new Map()
      for(const row of entries){
        const key=row.batch+row.id
        if(!latest.has(key))latest.set(key,row)
      }
      q('.cc-body').innerHTML=`<p>Latest 500 preference events. Interrupted changes can be checked and restored. A conflicting external change blocks rollback.</p>
        <div class="uc-bar">${button('report','Download report')+button('csv','Export CSV')+button('tab','Refresh','audit')}</div>
        ${[...latest.values()].map(r=>`<div class="cc-event"><strong>${escape(r.id)} · ${escape(r.state)}</strong>
        <small>${escape(new Date(r.time).toLocaleString())} · ${value(r.before)} → ${value(r.after)}</small>
        <small>${escape(r.error||'')}</small>
        ${!window.__IS_WEB_MODE__&&entries.some(x=>x.batch===r.batch&&x.id===r.id&&x.state==='BackedUp')&&!['RolledBack','Unchanged'].includes(r.state)?button('undo','Undo preference',r.batch+'|'+r.id)+button('undo','Undo batch',r.batch):''}
        </div>`).join('')||'<p>No saved preference changes.</p>'}`
    },
    connection(){
      q('.cc-body').innerHTML=`<p>Contact only the host you enter. Run a system resolver lookup and four ping attempts. A missing reply can reflect filtering.</p>
        <div class="uc-bar"><input id="cc-host" placeholder="Hostname or IP address" aria-label="Host">${button('ping','Run test','',true)}${button('flush','Flush DNS cache')}</div>`
    },
    watch(){
      q('.cc-body').innerHTML=`<p>Watch one folder for 60 seconds. Only the last 100 names and events are held in memory. Stopping clears them.</p>
      <div class="uc-bar"><select aria-label="Folder" id="cc-folder">${data.folders.map(f=>'<option>'+f+'</option>').join('')}</select>${button('start','Start watching','',true)+button('stop','Stop and clear')}</div><pre id="cc-events"></pre>`
    },
    schedule(){
      q('.cc-body').innerHTML=`<p>Run a local resource check while this dashboard is open. No file cleanup, system tasks or background services are created.</p>
      <div class="uc-bar"><select id="cc-delay" aria-label="Interval"><option value="15">15 minutes</option><option value="60">Hourly</option><option value="240">Every four hours</option></select>${button('schedule','Start checks','',true)+button('unschedule','Stop')}</div>
      <pre>${escape(json(log))}</pre>`
      status(scheduled?'Checks active for this session.':'Checks are off.')
    },
    setup(){
      q('.cc-body').innerHTML=`<p>Generate a minimal x64 answer file for the out-of-box language and region. Validate with Windows System Image Manager and test in a disposable VM before use. No disk, licensing or account instructions are included.</p>
      <div class="uc-bar"><select id="cc-locale" aria-label="Locale"><option>en-US</option><option>en-GB</option><option>fr-FR</option><option>de-DE</option></select>${button('xml','Preview XML')}</div>`
      q('#cc-locale').onchange=()=>q('.cc-result').replaceChildren()
    }
  }

  const actions={
    tab:key=>{tab=key;return window.renderChanges()},
    tool:key=>key==='memory'?navigateTo('mon-ram'):window.openUtility(key),
    desktop:async kind=>{
      if(window.__IS_WEB_MODE__) throw Error('Open the desktop edition for '+desktopNames[kind]+'.')
      if(kind==='component'&&!confirm('Remove superseded Windows components? This cannot be undone.'))return
      const result=await invoke('desktop',{kind})
      if(result)results(result,desktopNames[kind])
    },
    inspect:async id=>{
      const result=await invoke('inspect',{id})
      results(result??'No data returned. Some Windows components need elevation.',id+' · current readings')
    },
    export:()=>{
      if(!selected.length)throw Error('Select at least one preference.')
      save('OptiCore-profile.json',json({version:1,ids:selected}))
    },
    preview:async()=>{
      const ids=selected.slice()
      const result=await invoke('preview',{profile:{version:1,ids}})
      if(json(ids)!==json(selected))throw Error('Selection changed. Preview again.')
      plan=result
      const ready=result.rows.some(r=>r.state==='Planned')&&!result.rows.some(r=>r.reason)
      q('.cc-result').innerHTML='<h3>Dry run · no writes</h3>'+result.rows.map(r=>{
        const item=data.records.find(i=>i.id===r.id)
        return `<div class="cc-event"><strong>${item.title} · ${r.state}</strong><small>${item.scope}\\${item.path}\\${item.name}</small>
          <small>${value(r.before)} → ${value(r.after)} · ${escape(r.reason||item.inverse)}</small></div>`
      }).join('')+(ready&&!window.__IS_WEB_MODE__?button('apply','Review and apply','',true):'')
      q('.cc-result').scrollIntoView({block:'nearest'})
    },
    apply:async()=>{
      if(!plan||!confirm('Apply only the displayed changes? Exact original values will be saved first.'))return
      q('.cc-result').innerHTML=button('cancel','Cancel remaining changes')
      const events=await invoke('apply',{token:plan.token,approve:true})
      plan=null
      await actions.tab('audit')
      const last=events.at(-1)
      status(last?.error||'Finished. Reopen Explorer windows to see the result.')
    },
    undo:async key=>{
      const [batch,id]=key.split('|')
      if(!confirm(id?'Restore the saved original preference?':'Restore the original batch in reverse order?'))return
      const rows=await invoke('undo',{batch,id,approve:true})
      await panels.audit()
      status(rows.at(-1)?.error||'Restoration checked against saved state.')
    },
    ping:async()=>results(await invoke('network',{host:q('#cc-host').value.trim()}),'Connectivity results'),
    flush:async()=>{
      if(window.__IS_WEB_MODE__) throw Error('Flush requires desktop confirmation.')
      if(confirm('Clear the Windows DNS resolver cache? This cannot be undone.'))results(await invoke('flush',{approve:true}),'Resolver cache')
    },
    start:async()=>{
      clearInterval(fileTimer)
      await invoke('watch',{folder:q('#cc-folder').value})
      fileTimer=setInterval(async()=>{
        try {
          if(!host.classList.contains('active')||!q('#cc-events')) {clearInterval(fileTimer);await invoke('stop');return}
          const {folder,events}=await invoke('changes')
          if(!folder)clearInterval(fileTimer)
          q('#cc-events').textContent=folder?folder+'\n'+events.map(e=>[e.time,e.kind,e.item].join(' · ')).join('\n'):'Recording ended. Events cleared.'
        }catch(e){clearInterval(fileTimer);status(e.message)}
      },1500)
    },
    stop:async()=>{clearInterval(fileTimer);await invoke('stop');panels.watch()},
    schedule:()=>{
      clearInterval(scheduled)
      scheduled=setInterval(async()=>{
        try {log.unshift({time:new Date().toISOString(),...await window.utilityCall('health')})}
        catch(e){log.unshift({time:new Date().toISOString(),error:e.message})}
        log=log.slice(0,50)
        if(tab==='schedule')panels.schedule()
      },Number(q('#cc-delay').value)*60000)
      panels.schedule()
    },
    unschedule:()=>{clearInterval(scheduled);scheduled=null;panels.schedule()},
    report:async()=>{
      const [health,os,restart,plans]=await Promise.all([window.utilityCall('health'),invoke('detect'),invoke('inspect',{id:'reboot'}).catch(e=>({error:e.message})),window.utilityCall('plans').catch(()=>null)])
      save('OptiCore-report.json',json({version:1,created:new Date().toISOString(),os,health,restart,preferences:currentRows,plans:plans?.log,
        measurement:JSON.parse(localStorage.getItem('oc.comparison')||'null'),checks:log}))
    },
    csv:()=>{
      const quote=v=>'"'+String(v??'').replace(/^[=+\-@]/,"'$&").replaceAll('"','""')+'"'
      save('OptiCore-changes.csv',['Time,Batch,Preference,State,Before,Target,Error',...currentRows.map(r=>[r.time,r.batch,r.id,r.state,value(r.before),value(r.after),r.error].map(quote).join(','))].join('\r\n'))
    },
    xml:()=>{
      const locale=q('#cc-locale').value
      if(!['en-US','en-GB','fr-FR','de-DE'].includes(locale))throw Error('Choose a listed locale.')
      const xml=`<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend">
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <SystemLocale>${locale}</SystemLocale>
      <UserLocale>${locale}</UserLocale>
      <UILanguage>${locale}</UILanguage>
    </component>
  </settings>
</unattend>`
      q('.cc-result').innerHTML='<pre>'+escape(xml)+'</pre>'+button('download','Download answer file')
      actions.download=()=>save('unattend.xml',xml)
    }
  }
  host.addEventListener('click',async e=>{
    const target=e.target.closest('[data-action]')
    if(!target)return
    const {action,value}=target.dataset
    if(action==='cancel'&&plan){await invoke('cancel',{token:plan.token});return}
    if(busy)return
    busy=true
    target.disabled=true
    status('Working…')
    try{
      await actions[action](value)
      if(q('.cc-status')?.textContent==='Working…')status('')
    }catch(e){status(e.message)}
    finally {busy=false;target.disabled=false}
  })
})()

