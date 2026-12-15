(() => {
  'use strict'
  const H = window.toolboxHelpers
  const root = document.getElementById('section-toolbox')
  const paths = {
    star:'M12 3l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.5l-5.7 3.1 1.1-6.4-4.6-4.5 6.4-.9Z',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    focus:'M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 13l3-4M9 1h6M19 6l2-2',
    clips:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h4',
    rename:'M3 5h11l7 7-9 9-9-9zM8 9h.1',
    organize:'M2 6V4h8l2 3h10v13H2ZM2 10h20',
    image:'M3 3h18v18H3zM3 17l5-5 4 4 5-6 4 5M8 8h.1',
    hash:'M10 3 6 21M18 3l-4 18M3 9h18M2 15h18',
    json:'M9 3Q6 3 6 6v3q0 3-3 3 3 0 3 3v3q0 3 3 3M15 3q3 0 3 3v3q0 3 3 3-3 0-3 3v3q0 3-3 3',
    base64:'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
    uuid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h2v3h5v4m-7 0h1m6-7h.1',
    color:'M15 4l5 5M5 15 17 3q2-2 4 0t0 4L9 19H5Zm0 4-2 2',
    keyboard:'M2 5h20v14H2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    screen:'M2 4h20v13H2zM8 21h8m-4 0v-4',
    doctor:'M2 12h5l3-9 4 18 3-9h5',
    startup:'M5 20V4l14 8z',
    storage:'M3 14l3-10h12l3 10v6H3ZM3 14h18M7 17h.1',
    tasks:'M4 20V9m5 11V4m6 16v-7m5 7V6',
    compare:'M3 18a10 10 0 1 1 18 0ZM12 15l5-7M6 12h1m5-5v1',
    power:'M14 2 4 14h7l-1 8 10-12h-7Z',
    recovery:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2',
    arrow:'M4 12h16m-6-6 6 6-6 6'
  }
  const icon = id => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>'
  const tools = []
  function add(group, rows) {
    for (const [id,name,hint,tags=''] of rows) tools.push({id,name,hint,tags,group})
  }
  add('Productivity',[
    ['focus','Focus timer','Start a timed session and track it across pages.','pomodoro countdown'],
    ['clips','Clipboard shelf','Pin snippets to reuse until you reload or close the app.','paste text copy']
  ])
  add('Files',[
    ['rename','Batch rename','Preview numbered filenames and save copies in a ZIP.'],
    ['organize','File organizer','Group copies into folders by file type.','sort downloads zip'],
    ['image','Image converter','Resize an image or change its format.','png jpg jpeg webp'],
    ['hash','File checksum','Calculate and compare a SHA-256 fingerprint.','hash sha256']
  ])
  add('Developer',[
    ['json','JSON formatter','Validate, format or minify JSON.','pretty print'],
    ['base64','Base64 converter','Encode or decode Unicode text.','utf8'],
    ['uuid','UUID generator','Create up to 100 random version 4 IDs.','guid'],
    ['color','Color picker','Copy a color as HEX or RGB.','colour']
  ])
  add('Hardware',[
    ['keyboard','Keyboard & mouse','Check key presses, clicks and scroll direction.','tester input'],
    ['screen','Display test','Check for stuck pixels on solid backgrounds.','monitor dead screen']
  ])
  add('Windows',[
    ['doctor','PC Doctor','Review system health and suggested fixes.'],
    ['tasks','Processes','See which apps use the most resources.','task manager'],
    ['storage','Storage','Investigate disk usage and large files.'],
    ['startup','Startup','Review apps that launch at sign-in.'],
    ['compare','Benchmark','Compare performance measurements.'],
    ['power','Power profiles','Review Windows power plans.','battery'],
    ['recovery','Recovery','Review restore points and power plan history.']
  ])
  const byId = new Map(tools.map(t=>[t.id,t]))
  const key = 'opticore.toolbox.'
  function read(name) {
    try {
      const ids = JSON.parse(localStorage.getItem(key+name))
      return [...new Set(ids.filter(id=>byId.has(id)))]
    } catch { return [] }
  }
  function save(name,ids) {
    try { localStorage.setItem(key+name,JSON.stringify(ids)) } catch { /* in-memory fallback */ }
  }
  const favorites = read('favorites')
  let recent = read('recent'), group = 'All tools', query = '', current = null
  const groups = ['All tools','Favorites','Recent',...new Set(tools.map(t=>t.group))]
  const get = id => root.querySelector('#tb-'+id)
  const button = (id,label,primary=false) => '<button type="button" class="tb-btn '+(primary?'tb-primary':'')+'" id="tb-'+id+'">'+label+'</button>'
  const shortcut = id => {
    const n = favorites.indexOf(id)+1
    return n && n<=9 ? '<kbd>Ctrl Alt '+n+'</kbd>' : ''
  }
  function list() {
    const ids = group==='Recent' ? recent : group==='Favorites' ? favorites : null
    const items = ids ? ids.map(id=>byId.get(id)) : tools.filter(t=>group==='All tools'||t.group===group)
    const matches = H.search(items,query)
    get('count').textContent = matches.length+' '+(matches.length===1?'tool':'tools')
    get('clear').hidden = group!=='Recent'||!recent.length
    get('grid').innerHTML = matches.map(t=>`
      <article class="tb-card">
        <button class="tb-launch" data-open="${t.id}">
          <span class="tb-row"><i>${icon(t.id)}</i><small>${t.group}</small></span>
          <strong>${t.name}</strong><span>${t.hint}</span>
          <span class="tb-foot">${shortcut(t.id)}${icon('arrow')}</span>
        </button>
        <button class="tb-star" data-star="${t.id}" aria-pressed="${favorites.includes(t.id)}" aria-label="Favorite ${t.name}" title="${favorites.includes(t.id)?'Remove from favorites':'Add to favorites'}">${icon('star')}</button>
      </article>`).join('') || '<div class="tb-empty">'+(query?'No matches here. Try a different search or category.':group==='Favorites'?'Star a tool to give it a shortcut here.':'Tools you launch from the Toolbox will appear here.')+'</div>'
  }
  function home() {
    current = null
    root.innerHTML = `<div class="tb-bar"><label class="tb-search">${icon('search')}<input id="tb-query" type="search" aria-label="Find tools" placeholder="Find a tool or task…" autocomplete="off"></label>
      ${button('palette','Quick launch <kbd>Ctrl K</kbd>')}</div>
      <div class="tb-row tb-groups">${groups.map(g=>'<button data-group="'+g+'" aria-pressed="'+(g===group)+'">'+g+'</button>').join('')}</div>
      <div class="tb-row"><strong id="tb-count" aria-live="polite"></strong>${button('clear','Clear recent')}<span class="tb-tip">Star tools for shortcuts · Ctrl + Alt + 1–9</span></div>
      <div id="tb-grid"></div>`
    get('palette').onclick = palette
    get('clear').onclick = ()=>{ recent=[]; save('recent',recent); list() }
    get('query').value = query
    get('query').oninput = e=>{query=e.target.value; list()}
    get('query').onkeydown = e=>{if(e.key==='Enter') root.querySelector('[data-open]')?.click()}
    list()
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b) return
    const d=b.dataset
    if(d.open) open(d.open)
    if(d.group) {
      group=d.group
      root.querySelectorAll('[data-group]').forEach(el=>el.setAttribute('aria-pressed',el===b))
      list()
    }
    if(d.star) {
      const i=favorites.indexOf(d.star)
      if(i<0) favorites.push(d.star)
      else favorites.splice(i,1)
      save('favorites',favorites)
      list()
      ;(root.querySelector('[data-star="'+d.star+'"]')||get('query')).focus()
    }
  })

  const pages = Array.from(document.querySelectorAll('.nav-item[data-section]'),item=>({
    id:'page-'+item.dataset.section,name:item.textContent.trim(),group:'Page',section:item.dataset.section
  }))
  const dialog = document.createElement('dialog')
  dialog.id = 'tb-palette'
  dialog.setAttribute('aria-label','Quick launch')
  document.body.append(dialog)
  function palette() {
    if (document.querySelector('dialog[open]') || document.fullscreenElement) return
    dialog.innerHTML = '<label class="tb-search">'+icon('search')+'<input type="search" placeholder="Launch a tool or page…" aria-label="Search tools and pages"><kbd>Esc</kbd></label><div class="tb-results"></div>'
    const input = dialog.querySelector('input'), results = dialog.lastElementChild
    let index=0
    const ordered = [...new Set([...favorites,...recent,...byId.keys()])].map(id=>byId.get(id))
    ordered.push(...pages)
    function render() {
      index=0
      results.innerHTML=H.search(ordered,input.value).map(t=>`<button data-id="${t.id}">${icon(t.section?'arrow':t.id)}${t.name}<small>${t.group}</small>${shortcut(t.id)}</button>`).join('') || '<p>No matches found</p>'
      results.scrollTop=0
      results.querySelector('button')?.classList.add('tb-selected')
    }
    input.oninput=render
    input.onkeydown=e=>{
      const rows=results.querySelectorAll('button')
      if(!rows.length) return
      if(e.key==='Enter') return rows[index].click()
      if(!['ArrowDown','ArrowUp'].includes(e.key)) return
      e.preventDefault()
      rows[index].classList.remove('tb-selected')
      index=(index+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length
      rows[index].classList.add('tb-selected')
      rows[index].scrollIntoView({block:'nearest'})
    }
    results.onclick=e=>{
      const id=e.target.closest('button')?.dataset.id
      if(!id) return
      dialog.close()
      const page=pages.find(p=>p.id===id)
      if(page) navigateTo(page.section)
      else open(id)
    }
    render()
    dialog.showModal()
    input.focus()
  }
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey && e.altKey && !e.shiftKey && !e.repeat && /^Digit[1-9]$/.test(e.code) &&
      !document.fullscreenElement && !document.querySelector('dialog[open]') && !e.target.closest('input,textarea,select,[contenteditable]')) {
      const id=favorites[Number(e.code.slice(-1))-1]
      if(id) { e.preventDefault(); open(id) }
    }
  })
  async function open(id) {
    const t=byId.get(id)
    if(!t) return
    recent=[id,...recent.filter(v=>v!==id)].slice(0,8)
    save('recent',recent)
    if(t.group==='Windows') return window.openUtility(id)
    await navigateTo('toolbox')
    current=id
    root.innerHTML=`<div class="tb-row">${button('back','← Back to tools')}${shortcut(id)}</div>
      <div class="tb-panel"><div class="tb-row"><i>${icon(id)}</i><h2>${t.name}</h2></div>
      <p>${t.hint}</p><div id="tb-body"></div><div role="status" id="tb-status"></div></div>`
    get('back').onclick=()=>{home(); (root.querySelector('[data-open="'+id+'"]')||get('query')).focus()}
    get('back').focus()
    const body=get('body'), status=get('status')
    const el=name=>body.querySelector('#tb-'+name)
    function act(name,fn,evt='onclick') {
      el(name)[evt]=async e=>{
        status.textContent=''
        try {await fn(e)} catch(err) {status.textContent=err.message || String(err)}
      }
    }
    const copy=async text=>{
      if(!text) throw Error('There is nothing to copy yet.')
      await navigator.clipboard.writeText(text)
      status.textContent='Copied to clipboard.'
    }
    const download=(blob,name)=>{
      if(!body.isConnected) return
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download=name
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
    if(['json','base64','uuid','hash','color'].includes(id)) {
      const controls={
        json:button('format','Format',true)+button('minify','Minify'),
        base64:button('encode','Encode',true)+button('decode','Decode'),
        uuid:'<label>Quantity <input type="number" id="tb-qty" min="1" max="100" value="1"></label>'+button('generate','Generate',true),
        hash:'<input type="file" aria-label="Choose file" id="tb-file"><input type="text" id="tb-expected" aria-label="Expected SHA-256" placeholder="Expected SHA-256 (optional)">'+button('digest','Calculate',true),
        color:'<label>Pick a color <input type="color" id="tb-color" value="#2563eb"></label>'+button('hex','Copy HEX')+button('rgb','Copy RGB')
      }
      body.innerHTML=(['json','base64'].includes(id)?'<textarea id="tb-input" rows="6" spellcheck="false" aria-label="Input" placeholder="Paste text here…"></textarea>':'')+
        '<div class="tb-row">'+controls[id]+'</div><textarea rows="5" readonly id="tb-out" aria-label="Result" placeholder="Result"></textarea>'+button('copy','Copy result')
      const out=el('out')
      act('copy',()=>copy(out.value))
      for(const action of ['format','minify','encode','decode']) if(el(action)) act(action,()=>{
        out.value=''
        out.value=H.transform(action,el('input').value)
      })
      if(id==='uuid') act('generate',()=>{
        const n=el('qty').valueAsNumber
        if(!Number.isInteger(n)||n<1||n>100) throw Error('Enter a whole number from 1 to 100.')
        out.value=Array.from({length:n},()=>crypto.randomUUID()).join('\n')
      })
      if(id==='hash') {
        let version=0
        body.oninput=()=>{version++;out.value='';status.textContent=''}
        act('digest',async()=>{
          const file=el('file').files[0], expected=el('expected').value.trim().toLowerCase()
          if(!file||file.size>128*1024*1024) throw Error('Choose a file up to 128 MiB.')
          if(expected&&!/^[a-f0-9]{64}$/.test(expected)) throw Error('A SHA-256 fingerprint has 64 hexadecimal characters.')
          const token=++version
          status.textContent='Calculating…'
          const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
          if(token!==version) return
          out.value=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
          status.textContent=expected?(out.value===expected?'Fingerprints match.':'Fingerprints differ.'):'Calculation complete.'
        })
      }
      if(id==='color') {
        const hex=()=>el('color').value.toUpperCase()
        const rgb=()=>'rgb('+hex().slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')'
        const update=()=>{out.value=hex()+'\n'+rgb()}
        act('color',update,'oninput')
        act('hex',()=>copy(hex()))
        act('rgb',()=>copy(rgb()))
        update()
      }
    }
    if(id==='rename'||id==='organize') {
      body.innerHTML='<input type="file" multiple id="tb-files" aria-label="Select files">'+
        (id==='rename'?'<label>Filename prefix <input type="text" id="tb-prefix" maxlength="100" value="Project"></label>':'')+
        '<p>Up to 500 files and 100 MiB total. Originals stay in place.</p><pre id="tb-preview"></pre>'+button('zip','Download ZIP',true)
      let plan=[]
      el('zip').disabled=true
      const preview=()=>{
        plan=[]
        el('preview').textContent=''
        el('zip').disabled=true
        plan=H.filePlan([...el('files').files],el('prefix')?.value)
        el('preview').textContent=plan.map(p=>p.file.name+'  →  '+p.path).join('\n')
        el('zip').disabled=false
      }
      act('files',preview,'onchange')
      if(el('prefix')) act('prefix',preview,'oninput')
      act('zip',async()=>{
        const selected=plan
        el('zip').disabled=true
        status.textContent='Creating archive…'
        try {
          const blob=await H.archive(selected)
          if(selected===plan) {download(blob,id+'.zip'); status.textContent='Archive ready.'}
        } finally {el('zip').disabled=!plan.length}
      })
    }
    if(id==='image') {
      body.innerHTML=`<input type="file" id="tb-file" accept="image/png,image/jpeg,image/webp" aria-label="Choose image">
        <div class="tb-row"><label>Format <select id="tb-type"><option>PNG</option><option>JPEG</option><option>WebP</option></select></label>
        <label>Maximum width (px) <input type="number" id="tb-width" min="1" max="8192" value="1920"></label></div>
        <p>Preserves proportions without enlarging. JPEG uses a white background. Animated images export as one frame.</p>
        <canvas id="tb-canvas" hidden></canvas>${button('convert','Convert & download',true)}`
      act('file',()=>{el('canvas').hidden=true},'onchange')
      act('convert',async()=>{
        const file=el('file').files[0], width=el('width').valueAsNumber
        const format=el('type').value.toLowerCase()
        if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>32*1024*1024) throw Error('Choose a PNG, JPEG or WebP up to 32 MiB.')
        if(!Number.isInteger(width)||width<1||width>8192) throw Error('Enter a width from 1 to 8192.')
        const img=await createImageBitmap(file)
        const canvas=el('canvas')
        try {
          const w=Math.min(img.width,width), h=Math.max(1,Math.round(img.height*w/img.width))
          if(w*h>32000000||h>16384) throw Error('Choose a smaller width.')
          canvas.width=w;canvas.height=h
          const ctx=canvas.getContext('2d')
          if(format==='jpeg') {ctx.fillStyle='white';ctx.fillRect(0,0,w,h)}
          ctx.drawImage(img,0,0,w,h)
          canvas.hidden=false
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/'+format,0.92))
          if(!blob||blob.type!=='image/'+format) throw Error('This format is unavailable.')
          download(blob,file.name.replace(/\.[^.]+$/,'')+'-'+w+'.'+format)
          status.textContent=w+' × '+h+' pixels'
        } finally {img.close()}
      })
    }
    if(id==='clips') {
      body.innerHTML='<textarea id="tb-note" rows="4" maxlength="10000" placeholder="Paste a snippet…" aria-label="Snippet"></textarea><div class="tb-row">'+button('add','Pin snippet',true)+button('erase','Clear all')+'</div><div id="tb-notes"></div>'
      function notes() {
        el('notes').replaceChildren()
        snippets.forEach((text,i)=>{
          const row=document.createElement('div')
          row.className='tb-row'
          row.innerHTML='<pre></pre>'+button('clip'+i,'Copy')+button('remove'+i,'Remove')
          row.firstChild.textContent=text
          el('notes').append(row)
          act('clip'+i,()=>copy(text))
          act('remove'+i,()=>{snippets.splice(i,1);notes()})
        })
      }
      act('add',()=>{
        if(!el('note').value.trim()) throw Error('Paste a snippet first.')
        if(snippets.length>=20) throw Error('Remove a snippet to add another. The limit is 20.')
        snippets.unshift(el('note').value)
        el('note').value=''
        notes()
      })
      act('erase',()=>{snippets.length=0; notes()})
      notes()
    }
    if(id==='focus') {
      body.innerHTML='<div id="tb-time"></div><div class="tb-row">'+[5,15,25,50].map(n=>button('min'+n,n+' min')).join('')+'</div><div class="tb-row">'+button('run','Start',true)+button('reset','Reset')+'</div><p>Keep OptiCore open. The sidebar shows your time while you use other tools.</p>'
      const reset=()=>{deadline=0;remaining=duration;tick()}
      for(const n of [5,15,25,50]) act('min'+n,()=>{duration=n*60000;reset()})
      act('reset',reset)
      act('run',()=>{
        if(deadline) {remaining=Math.max(0,deadline-Date.now());deadline=0}
        else deadline=Date.now()+(remaining||duration)
        tick()
      })
      tick()
    }
    if(id==='keyboard') {
      body.innerHTML='<button id="tb-test">Click here, then press a key or scroll. Tab exits the test.</button>'
      const test=el('test')
      test.onkeydown=e=>{
        if(e.key==='Tab') return
        e.stopPropagation()
        if(!e.ctrlKey&&!e.metaKey&&!e.altKey) e.preventDefault()
        test.textContent=e.code+(e.repeat?' · held':' · down')
      }
      test.onkeyup=e=>{test.textContent=e.code+' · up'}
      test.onpointerdown=e=>{test.textContent=['Left click','Middle click','Right click','Back','Forward'][e.button]||'Pointer'}
      test.oncontextmenu=e=>e.preventDefault()
      test.onwheel=e=>{e.preventDefault();test.textContent=e.deltaY>0?'Scroll down':'Scroll up'}
      test.focus()
    }
    if(id==='screen') {
      body.innerHTML='<p>Click to cycle through black, white, red, green and blue. Press Esc to exit full screen.</p>'+button('full','Start display test',true)+'<button id="tb-screen" aria-label="Next color" hidden></button>'
      const screen=el('screen'), colors=['black','white','red','lime','blue']
      let index=0
      screen.onclick=()=>{screen.style.background=colors[++index%colors.length]}
      screen.onfullscreenchange=()=>{screen.hidden=document.fullscreenElement!==screen}
      act('full',async()=>{
        index=0
        screen.style.background=colors[0]
        screen.hidden=false
        try {await screen.requestFullscreen()} catch(err) {screen.hidden=true;throw err}
      })
    }
  }

  const snippets=[]
  const badge=document.createElement('span')
  badge.id='tb-badge'
  badge.hidden=true
  document.querySelector('.nav-item[data-section="toolbox"]').append(badge)
  let duration=1500000, remaining=duration, deadline=0, timer
  function tick() {
    const ms=deadline?Math.max(0,deadline-Date.now()):remaining
    if(!ms) {deadline=0;remaining=0}
    clearTimeout(timer)
    if(deadline) timer=setTimeout(tick,Math.min(ms,1000))
    badge.hidden=!deadline && remaining===duration
    badge.textContent=ms?H.clock(ms):'Done'
    if(current==='focus') {
      get('time').textContent=ms?H.clock(ms):'Time’s up'
      get('run').textContent=deadline?'Pause':ms&&ms!==duration?'Resume':'Start'
    }
  }
  window.toolbox={
    find:q=>H.search(tools,q)[0],open,palette,
    onNavigate(section) {
      if(section==='toolbox') home()
      else if(current) {current=null;root.replaceChildren()}
    }
  }
  if(location.hash==='#toolbox') navigateTo('toolbox')
})()
