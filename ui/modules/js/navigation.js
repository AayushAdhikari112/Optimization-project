// Keep the mobile sidebar and the underlying workspace mutually exclusive.
(() => {
  const layout = document.getElementById('appLayout')
  const trigger = document.getElementById('mobileNavToggle')
  const sidebar = document.getElementById('sidebarNav')
  const close = document.getElementById('closeNavigation')
  const workspace = layout.querySelector('.main-wrapper')
  const compact = matchMedia('(max-width: 1024px)')

  function setOpen(requested) {
    const open = compact.matches && requested
    const wasOpen = layout.classList.contains('nav-open')
    layout.classList.toggle('nav-open', open)
    workspace.inert = open
    sidebar.inert = compact.matches && !open
    trigger.setAttribute('aria-expanded', String(open))
    if (open) close.focus({preventScroll:true})
    else if (wasOpen && compact.matches) trigger.focus({preventScroll:true})
  }

  trigger.addEventListener('click', () => setOpen(true))
  close.addEventListener('click', () => setOpen(false))
  document.getElementById('navScrim').addEventListener('click', () => setOpen(false))
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !layout.classList.contains('nav-open') || document.querySelector('dialog[open]')) return
    if (event.target.id === 'pageSearch' && event.target.value) return
    setOpen(false)
  })
  compact.addEventListener('change', () => setOpen(false))
  window.setMobileNavOpen = setOpen
  setOpen(false)
})()

// Keep tab IDs local to their section, including shared names such as "storage".
;(() => {
  function bind() {
    for (const [id,prefix] of [['siTabs','si-tab-'],['winUiTabs','winui-tab-']]) {
      const bar = document.getElementById(id)
      if (!bar || bar.dataset.bound) continue
      bar.dataset.bound = 'true'
      bar.setAttribute('role','tablist')
      const tabs = [...bar.querySelectorAll('.si-tab')]
      function activate(next) {
        for (const tab of tabs) {
          const panel = document.getElementById(prefix + tab.dataset.tab)
          if (!panel) continue
          const selected = tab === next
          tab.id ||= panel.id + '-button'
          tab.setAttribute('role','tab')
          tab.setAttribute('aria-selected',String(selected))
          tab.setAttribute('aria-controls',panel.id)
          tab.removeAttribute('aria-current')
          tab.tabIndex = selected ? 0 : -1
          tab.classList.toggle('active',selected)
          panel.setAttribute('role','tabpanel')
          panel.setAttribute('aria-labelledby',tab.id)
          panel.classList.toggle('active',selected)
          panel.style.display = selected ? 'block' : 'none'
        }
      }
      activate(tabs.find(tab=>tab.classList.contains('active')) || tabs[0])
      tabs.forEach((tab,index)=>{
        tab.onclick = () => activate(tab)
        tab.onkeydown = e => {
          const dest = {ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:tabs.length-1}[e.key]
          if (!Number.isInteger(dest)) return
          e.preventDefault()
          const next = tabs[(dest+tabs.length)%tabs.length]
          activate(next)
          next.focus()
        }
      })
    }
  }
  document.addEventListener('sectionsLoaded',bind)
  bind()
})()
