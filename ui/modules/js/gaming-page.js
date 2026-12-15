(() => {
  'use strict'
  const {profiles,groups,modules}=window.gamingCatalog
  const web=!!window.__IS_WEB_MODE__
  const call=(action,args)=>window.ipcRenderer.invoke('gaming-session',action,args)
  const utility=(name,args)=>window.utilityCall(name,args)
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const key=p=>p.pid+':'+p.stamp
  const labels={
    awake:['Keep awake','Prevent display and system sleep.'],
    plan:['High performance','Use the installed Windows plan if available.'],
    priority:['Game priority','Raise Normal to Above Normal.'],
    background:['Background apps','Lower selected Normal processes to Below Normal.']
  }
  const known=/^(valorant-win64-shipping|cs2|fortniteclient-win64-shipping|gta5(_enhanced)?|cod|r5apex|rocketleague|overwatch|dota2|eldenring|cyberpunk2077|league of legends|minecraft\.windows|pubg|tslgame)$/i
  let root,interval,choices={games:[],apps:[]},status={},loading=false,collecting=false
  let profile='Extreme',selected=new Set(profiles.Extreme),game='',report={},expanded=false
  const get=id=>root.querySelector('#eg-'+id)
  const active=()=>root?.classList.contains('active')
  const current=()=>choices.games.find(p=>key(p)===game)
  const storage=name=>'opticore.gaming.'+name.toLowerCase()
  const button=(id,text,primary=false)=>'<button id="eg-'+id+'" class="eg-btn '+(primary?'eg-primary':'')+'">'+text+'</button>'
  const check=(id,text,checked=false)=>'<label><input type="checkbox" id="eg-'+id+'" '+(checked?'checked':'')+'>'+text+'</label>'
  const metric=(name,value)=>'<div><small>'+name+'</small><strong>'+esc(value)+'</strong></div>'
  const unit=(v,u)=>Number.isFinite(v)?v+u:'—'
  function mount() {
    root=document.getElementById('section-perf-gaming')
    root.innerHTML=`
      <article class="eg-box eg-hero">
        <div class="eg-line"><div><small>GAME SESSION</small><h2 id="eg-title">Extreme Gaming</h2></div>
          <span class="eg-tag">Auto restore · On</span></div>
        <p id="eg-state" role="status"></p>
        <div id="eg-live" class="eg-metrics"></div><p id="eg-advice"></p>
      </article>
      <div class="eg-tabs">${['Session','Review','Benchmark'].map((s,i)=>'<button aria-pressed="'+(!i)+'" data-tab="'+s+'">'+s+'</button>').join('')}</div>
      <article class="eg-box" id="eg-Session">
        <div class="eg-line"><h3>Session profile</h3>${button('copy','Copy profile')}</div>
        <fieldset id="eg-fields">
          <div class="eg-row"><select id="eg-game" aria-label="Game process"></select>${button('refresh','Refresh apps')}</div>
          <div class="eg-row">${check('detect','Auto-select recognized games',true)}${button('save','Save for this game')}</div>
          <div class="eg-tabs" id="eg-profiles">${Object.keys(profiles).map(name=>'<button data-profile="'+name+'">'+name+'</button>').join('')}</div>
          <div class="eg-options">${Object.entries(labels).map(([id,[label,detail]])=>'<label><input type="checkbox" id="eg-'+id+'"><span><b>'+label+'</b><small>'+detail+'</small></span></label>').join('')}</div>
          <div id="eg-backgroundList"><p>Choose up to 12 app processes. Apps stay open and keep their data.</p><div class="eg-apps" id="eg-apps"></div></div>
        </fieldset>
        <p id="eg-planInfo"></p>
        <p>Requires AC power. Available sensor readings at 90 °C CPU or 85 °C GPU trigger a stop. Missing readings show a dash. Keep Windows thermal protection enabled.</p>
        <div class="eg-row">${button('start','Start session',true)}${button('stop','Stop & restore',true)}<span id="eg-count"></span></div>
        <div id="eg-note" role="status"></div>
      </article>
      <article class="eg-box" id="eg-Review" hidden>
        <h3>Optimization checklist</h3><p>141 review items across 10 modules. These descriptions are guidance only. Only the actions in Session can change your PC.</p>
        <div class="eg-row"><input type="search" id="eg-search" aria-label="Search checklist" placeholder="Find a setting…">${check('advanced','Show 20 experimental items',expanded)}</div>
        <div id="eg-list"></div>
      </article>
      <article class="eg-box" id="eg-Benchmark" hidden>
        <h3>Before and after</h3><p>Run the same game scene twice. Capture a baseline before starting the session, then repeat with your profile active. You can also import PresentMon CSV files up to 24 MB.</p>
        <div class="eg-options">${['Before','After'].map(s=>`<div><b>${s}</b><input type="file" accept=".csv" id="eg-file${s}" aria-label="${s} CSV">${button('capture'+s,'Capture 30 seconds')}</div>`).join('')}</div>
        <p id="eg-captureInfo" role="status"></p><div id="eg-table"></div>
        <p>Uses the busiest presentation stream. Lows require 100 and 1,000 frames respectively. CPU and RAM are system snapshots during capture. Input latency is unavailable without a compatible measurement source.</p>
        ${button('clear','Clear comparison')}
      </article>`
    root.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
      for(const tab of root.querySelectorAll('[data-tab]')) {
        tab.setAttribute('aria-pressed',tab===b)
        get(tab.dataset.tab).hidden=tab!==b
      }
    })
    root.querySelectorAll('[data-profile]').forEach(b=>b.onclick=()=>choose(b.dataset.profile))
    for(const id of Object.keys(labels)) get(id).onchange=e=>{
      if(e.target.checked) selected.add(id)
      else selected.delete(id)
      choose('Custom')
    }
    get('game').onchange=()=>selectGame(get('game').value)
    get('refresh').onclick=()=>refresh(true)
    get('detect').onchange=()=>refresh(true)
    get('apps').onchange=update
    get('search').oninput=review
    get('advanced').onchange=()=>{expanded=get('advanced').checked;review()}
    get('save').onclick=()=>run(async()=>{
      if(!current()) throw Error('Select a game first.')
      localStorage.setItem(storage(current().name),JSON.stringify({profile,actions:[...selected]}))
      return 'Saved for '+current().name+'. Choose background processes again each session.'
    })
    get('copy').onclick=()=>run(async()=>{
      await navigator.clipboard.writeText(JSON.stringify({profile,game:current()?.name,actions:[...selected],autoRestore:true},null,2))
      return 'Profile copied.'
    })
    get('start').onclick=()=>run(async()=>{
      const apps=selected.has('background')?checked():[]
      status=await call('start',{profile,actions:[...selected],game,apps})
      return 'OptiCore will restore settings when the game exits.'
    })
    get('stop').onclick=()=>run(async()=>{status=await call('stop');return status.message})
    for(const side of ['Before','After']) {
      get('file'+side).onchange=e=>measure(side,e.target.files[0])
      get('capture'+side).onclick=()=>measure(side)
    }
    get('clear').onclick=()=>{report={};table();get('captureInfo').textContent=''}
    choose(profile)
    review()
    table()
    refresh(true)
  }

  const checked=()=>[...get('apps').querySelectorAll('input:checked')].map(el=>el.value)
  function choose(name) {
    profile=name
    if(name!=='Custom') selected=new Set(profiles[name])
    for(const b of root.querySelectorAll('[data-profile]')) b.setAttribute('aria-pressed',b.dataset.profile===name)
    for(const id of Object.keys(labels)) get(id).checked=selected.has(id)
    get('backgroundList').hidden=!selected.has('background')
    update()
  }
  function selectGame(id) {
    if(game!==id) {
      for(const b of get('apps').querySelectorAll('input')) b.checked=false
      get('note').textContent=''
    }
    game=id
    let saved
    try {if(current()) saved=JSON.parse(localStorage.getItem(storage(current().name)))} catch {}
    if(saved&&Object.hasOwn(profiles,saved.profile)&&Array.isArray(saved.actions)) {
      selected=new Set(saved.actions.filter(a=>Object.hasOwn(labels,a)))
      choose(saved.profile)
    }
    for(const b of get('apps').querySelectorAll('input')) {
      b.disabled=b.value===game
      if(b.disabled) b.checked=false
    }
    update()
  }
  function update() {
    const count=selected.has('background')?checked().length:0
    const running=status.active
    get('state').textContent=status.pending?status.message:web?'Web preview · Configure profiles and compare captures. Start sessions in the desktop app.':
      [status.message||'Ready',running?status.session.game.name+' · '+status.session.profile+' · '+status.session.changes.length+' priority changes · '+(status.session.power?'Plan switched':'Plan unchanged')+(status.session.awake?' · Sleep blocked':''):''].filter(Boolean).join(' · ')
    get('fields').disabled=!!running||loading||!!status.busy
    get('stop').hidden=!running
    get('stop').disabled=loading||!!status.busy
    get('stop').textContent=status.pending?'Retry restore':'Stop & restore'
    get('start').hidden=!!running
    get('start').disabled=web||loading||!current()||!selected.size||count>12||!!status.busy
    get('count').textContent=selected.size+(selected.size===1?' option':' options')+' selected · '+count+' background processes'
    get('save').disabled=!current()
    for(const side of ['Before','After']) {
      get('capture'+side).disabled=collecting||!current()
      get('file'+side).disabled=collecting
    }
    get('clear').disabled=collecting
  }
  async function run(fn) {
    if(loading) return
    loading=true
    get('note').textContent='Working…'
    update()
    try {get('note').textContent=await fn()}
    catch(e) {get('note').textContent=e.message}
    finally {loading=false;update();refresh()}
  }
  let polling=false
  async function refresh(reload=false) {
    if(polling||loading||!active()) return
    polling=true
    try {
      const wasRunning=status.active
      if(!web) status=await call('status')
      if(wasRunning&&!status.active) {
        reload=true
        get('note').textContent=''
      }
      const stats=await utility('stats')
      get('live').innerHTML=[['CPU',unit(stats.cpu,'%')],['GPU',unit(stats.gpuLoad,'%')],['Memory',unit(stats.ramPct,'%')],
        ['CPU temp',unit(stats.cpuTemp,' °C')],['GPU temp',unit(stats.gpuTemp,' °C')],['Download',unit(stats.netRxSec,' KiB/s')]].map(a=>metric(...a)).join('')
      const advice=[stats.gpuName,unit(stats.freeGB,' GiB free')]
      if(stats.vramTotal>0 && Number.isFinite(stats.vramUsed)) {
        const pct=Math.round(100*stats.vramUsed/stats.vramTotal)
        advice.push(pct+'% VRAM used')
        if(pct>=90) advice.push('Try lower texture quality and compare frame times.')
      }
      if(stats.ramPct>=90) advice.push('Memory pressure is high. Check large background apps.')
      if(stats.diskPct>=95) advice.push('The system drive is nearly full.')
      if(stats.cpuTemp>=90||stats.gpuTemp>=85) advice.push('Temperature limit reached. Let the PC cool down.')
      get('advice').textContent=advice.filter(v=>v&&v!=='—').join(' · ')
      if(reload||(!game&&get('detect').checked)) {
        choices=web?{games:(await utility('processes')).list.filter(p=>p.pid>0).map(p=>({...p,stamp:p.started||'web'})),apps:[]}:await call('choices')
        choices.games.sort((a,b)=>a.name.localeCompare(b.name))
        const found=choices.games.find(p=>known.test(p.name.replace(/\.exe$/i,'')))
        const target=status.session?.game||current()||(get('detect').checked&&found)
        get('game').innerHTML='<option value="">Select a running game…</option>'+choices.games.map(p=>'<option value="'+esc(key(p))+'">'+esc(p.name)+' · '+p.pid+'</option>').join('')
        get('game').value=target?key(target):''
        const keep=checked()
        get('apps').innerHTML=choices.apps.map(p=>'<label><input type="checkbox" value="'+esc(key(p))+'" '+(keep.includes(key(p))?'checked':'')+'>'+esc(p.name)+' · '+p.pid+'</label>').join('')||(web?'Available in the desktop app.':'No eligible apps found.')
        if(game!==get('game').value) selectGame(get('game').value)
        else for(const b of get('apps').querySelectorAll('input')) b.disabled=b.value===game
      }
      if(reload) {
        const plans=await utility('plans')
        get('planInfo').textContent=plans.options.some(p=>p.id.toLowerCase()==='8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c')?'High performance is installed.':'High performance unavailable. The current plan will stay active.'
      }
    } catch(e) {get('note').textContent=e.message}
    finally {polling=false;update()}
  }

  function review() {
    const q=get('search').value.trim().toLowerCase()
    get('list').innerHTML=groups.slice(0,expanded?11:10).map((rows,i)=>{
      const items=rows.filter(row=>[modules[i],...row].join(' ').toLowerCase().includes(q))
      return items.length?`<details ${q?'open':''}><summary>${modules[i]} <span>${items.length} items</span></summary>
        ${items.map(([name,desc])=>'<div><b>'+esc(name)+'</b><span>'+esc(desc)+'</span></div>').join('')}</details>`:''
    }).join('')||'No matching items.'
  }
  async function measure(side,file) {
    if(collecting) return
    collecting=true
    const target=current()
    update()
    get('captureInfo').textContent=file?'Reading CSV…':'Capturing for 30 seconds…'
    try {
      if(file&&file.size>24000000) throw Error('Choose a CSV up to 24 MB.')
      if(!file&&(!target||!await utility('recorder'))) throw Error('Select a game and install PresentMon Console or import a CSV.')
      const [text,s]=file?[await file.text(),{}]:await Promise.all([utility('capture',{pid:target.pid}),utility('stats')])
      const r=frameReport(text)
      report[side]={source:file?file.name:target.name,fps:r.fps,low:r.low,tail:r.tail,p95:r.p95,p99:r.p99,
        average:+(r.frames.reduce((a,b)=>a+b,0)/r.frames.length).toFixed(2),slow:+(100*r.slow/r.frames.length).toFixed(2),
        cpu:s.cpu,ram:s.ramPct,count:r.frames.length}
      table()
      get('captureInfo').textContent=side+' recorded.'
    } catch(e) {get('captureInfo').textContent=e.message}
    finally {get('file'+side).value='';collecting=false;update()}
  }
  function table() {
    const a=report.Before,b=report.After
    const fields=[['Average FPS','fps'],['1% low FPS','low'],['0.1% low FPS','tail'],['Mean frame time (ms)','average'],
      ['P95 (ms)','p95'],['P99 (ms)','p99'],['Slow frames (%)','slow'],['System CPU (%)','cpu'],['RAM (%)','ram'],['Frames','count']]
    const tips=[]
    if(b?.ram>=90) tips.push('High memory usage. Review background apps before your next run.')
    if(a&&b) {
      if(b.p99>a.p99) tips.push('P99 frame time rose. Repeat the run and test one change at a time.')
      if(b.fps<a.fps) tips.push('Average FPS fell. Compare against Balanced before keeping this profile.')
      if(b.fps>=a.fps&&b.p99<=a.p99) tips.push('Average FPS held or improved without a higher P99. Repeat to check consistency.')
    }
    get('table').innerHTML='<table><thead><tr><th>Metric</th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody><tr><td>Source</td><td>'+esc(a?.source||'—')+'</td><td>'+esc(b?.source||'—')+'</td><td>—</td></tr>'+
      fields.map(([label,k])=>{
        const diff=Number.isFinite(a?.[k])&&Number.isFinite(b?.[k])?+(b[k]-a[k]).toFixed(2):null
        return '<tr><td>'+label+'</td><td>'+(a?.[k]??'—')+'</td><td>'+(b?.[k]??'—')+'</td><td>'+(diff===null?'—':(diff>0?'+':'')+diff)+'</td></tr>'
      }).join('')+'</tbody></table><p>'+tips.join(' ')+'</p>'
  }
  window.gamingPage={navigate(id){
    clearInterval(interval)
    if(id!=='perf-gaming') return
    if(!root) mount()
    else refresh(true)
    interval=setInterval(()=>refresh(),8000)
  }}
  if(location.hash==='#gaming') navigateTo('perf-gaming')
  window.addEventListener('hashchange',()=>{
    if(location.hash==='#gaming') navigateTo('perf-gaming')
    if(location.hash==='#toolbox') navigateTo('toolbox')
  })
})()
