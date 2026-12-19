// Ordered section fragments shared by the web preview, Electron and layout tests.
(() => {
  const names = Object.freeze([
    'monitor', 'cleanup', 'performance', 'diagnostics', 'privacy-security',
    'misc', 'windows', 'restore', 'network', 'hardware-info', 'software'
  ])
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = names
    return
  }

  if (window.__IS_WEB_MODE__) {
    document.querySelector('.demo-label').textContent = 'WEB PREVIEW'
    document.getElementById('createCheckpointBtn').disabled = true
    document.getElementById('checkpointStatus').textContent = 'Use the desktop app to make system changes.'
    document.getElementById('minimizeWindowBtn').hidden = true
  }
  window.electronAPI = {
    getCatalog: () => window.ipcRenderer.invoke('catalog:get'),
    checkAdminStatus: () => window.ipcRenderer.invoke('is-admin')
  }

  async function readFragment(name) {
    const response = await fetch('modules/html/' + name + '.html')
    if (!response.ok) throw Error('Could not load ' + name)
    return response.text()
  }

  window.sectionsReady = (async () => {
    const container = document.getElementById('sections-container')
    try {
      if (window.desktopSections) {
        container.innerHTML = await window.desktopSections()
      } else {
        const results = await Promise.allSettled(names.map(readFragment))
        container.innerHTML = results.map(item => item.value || '').join('\n')
        const failure = results.find(item => item.status === 'rejected')
        if (failure) throw failure.reason
      }
    } catch (error) {
      console.error('Section load failed', error)
      const message = document.createElement('p')
      message.className = 'oc-notice'
      message.setAttribute('role','alert')
      message.textContent = 'Some dashboard sections could not load. Reload OptiCore to retry.'
      container.prepend(message)
    }
    document.dispatchEvent(new Event('sectionsLoaded'))
  })()
})()
