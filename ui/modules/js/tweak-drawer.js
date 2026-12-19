(() => {
  const drawer = document.getElementById('tweakDetailsDrawer')
  const close = window.closeTweakDrawer = () => drawer.close()
  const open = window.openTweakDetails = card => {
    const field = (selector, fallback) => card.querySelector(selector)?.textContent.trim() || fallback
    document.getElementById('tweakDrawerTitle').textContent = field('.pc-title', 'Optimization details')
    document.getElementById('tweakDrawerCategory').textContent = field('.pc-pill', 'Tweak')
    document.getElementById('tweakDrawerDesc').textContent = field('.pc-desc', 'No description available.')
    drawer.showModal()
    drawer.querySelector('.tweak-drawer-body').scrollTop = 0
  }
  document.getElementById('tweakDrawerChange').onclick = () => {
    close()
    window.openChanges('catalog')
  }
  document.getElementById('tweakDrawerCloseBtn').onclick = close
  drawer.addEventListener('click', event => {
    if (event.target === drawer) close()
  })

  window.initTweakCardDetails = () => {
    document.querySelectorAll('.section-apply-all,[onclick*="runOpt"],[onchange*="runOpt"]').forEach(control => {
      control.disabled = true
      control.title = 'Review the Change Center for supported actions.'
      if (control.tagName === 'BUTTON') control.textContent = 'Reference only'
      const label = control.closest('.pc-toggle-wrap')?.querySelector('.pc-toggle-label')
      if (label) label.textContent = 'Reference only'
    })
    document.querySelectorAll('.premium-card:not([data-tweak-drawer-bound])').forEach(card => {
      card.dataset.tweakDrawerBound = 'true'
      const title = card.querySelector('.pc-title')
      if (title && !title.querySelector('button,a')) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'tweak-details-trigger'
        button.setAttribute('aria-haspopup','dialog')
        button.append(...title.childNodes)
        button.onclick = () => open(card)
        title.append(button)
      }
      card.addEventListener('click', event => {
        if (!event.target.closest('input,label,button,a,select,.pc-toggle-wrap,.run-btn')) open(card)
      })
    })
  }
})()
