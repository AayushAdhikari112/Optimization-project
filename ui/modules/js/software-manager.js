/**
 * OptiCore Suite — Native Software & Package Manager Component
 * Integrated directly into dashboard, zero iframes, clean professional UI
 */

(function () {
  'use strict';

  let catalogData = null;
  let installedApps = new Set();
  let activeCategory = 'all';
  let searchQuery = '';
  let isInstalling = false;

  async function loadCatalog() {
    try {
      if (window.ipcRenderer || window.electronAPI) {
        const res = await window.electronAPI.getCatalog();
        if (res && res.apps) {
          catalogData = res;
          return;
        }
      }
      const response = await fetch('catalog/catalog.json');
      if (response.ok) {
        catalogData = await response.json();
      }
    } catch (e) {
      console.warn('[SoftwareManager] Error loading catalog:', e);
    }
  }

  function renderBundles() {
    const container = document.getElementById('swBundlesGrid');
    if (!container || !catalogData || !catalogData.bundles) return;

    container.innerHTML = catalogData.bundles.map(bundle => {
      const appCount = bundle.appIds ? bundle.appIds.length : 0;
      return `
        <div class="sw-bundle-card">
          <div class="sw-bundle-head">
            <div class="sw-bundle-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                <line x1="12" y1="22.08" x2="12" y2="12"></line>
              </svg>
            </div>
            <div>
              <h4 class="sw-bundle-title">${escapeHtml(bundle.name)}</h4>
              <span class="sw-bundle-count">${appCount} apps</span>
            </div>
          </div>
          <p class="sw-bundle-desc">${escapeHtml(bundle.description)}</p>
          <div class="sw-bundle-apps-list">
            ${(bundle.appIds || []).map(id => `<span class="sw-tag">${escapeHtml(id.split('.').pop() || id)}</span>`).join('')}
          </div>
          <button class="btn btn-primary sw-bundle-btn" type="button" data-bundle-id="${escapeHtml(bundle.id)}">
            Install Pack (${appCount} Apps)
          </button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.sw-bundle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const bundleId = btn.getAttribute('data-bundle-id');
        installBundle(bundleId, btn);
      });
    });
  }

  function renderApps() {
    const container = document.getElementById('swAppsGrid');
    const countBadge = document.getElementById('swAppCountBadge');
    if (!container || !catalogData || !catalogData.apps) return;

    let filtered = catalogData.apps;

    if (activeCategory !== 'all') {
      filtered = filtered.filter(app => app.category === activeCategory);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      filtered = filtered.filter(app =>
        app.name.toLowerCase().includes(q) ||
        (app.publisher && app.publisher.toLowerCase().includes(q)) ||
        (app.description && app.description.toLowerCase().includes(q)) ||
        (app.tags && app.tags.some(t => t.toLowerCase().includes(q)))
      );
    }

    if (countBadge) {
      countBadge.textContent = `${filtered.length} package${filtered.length === 1 ? '' : 's'} available`;
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="sw-empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <p>No applications match your search criteria.</p>
          <button class="btn btn-secondary" id="swClearSearchBtn" type="button">Reset filters</button>
        </div>
      `;
      const resetBtn = document.getElementById('swClearSearchBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          searchQuery = '';
          activeCategory = 'all';
          const input = document.getElementById('swSearchInput');
          if (input) input.value = '';
          updatePills();
          renderApps();
        });
      }
      return;
    }

    container.innerHTML = filtered.map(app => {
      const isInst = installedApps.has(app.id);
      const iconContent = app.icon && app.icon.startsWith('data:')
        ? `<img src="${app.icon}" class="sw-app-icon" alt="${escapeHtml(app.name)}" />`
        : `<div class="sw-app-icon-fallback">${escapeHtml(app.name.charAt(0))}</div>`;

      return `
        <div class="sw-app-card" data-app-id="${escapeHtml(app.id)}">
          <div class="sw-app-header">
            ${iconContent}
            <div class="sw-app-meta">
              <h4 class="sw-app-name">${escapeHtml(app.name)}</h4>
              <span class="sw-app-publisher">${escapeHtml(app.publisher || 'Unknown publisher')}</span>
            </div>
            <span class="sw-cat-badge">${escapeHtml(app.category || 'Utility')}</span>
          </div>
          <p class="sw-app-desc">${escapeHtml(app.description || '')}</p>
          <div class="sw-app-footer">
            <span class="sw-safety-badge" title="Listed in the local software catalog">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              </svg>
              Catalog
            </span>
            <button class="btn ${isInst ? 'btn-secondary' : 'btn-primary'} sw-install-btn" type="button" data-app-id="${escapeHtml(app.id)}">
              ${isInst ? '✓ Installed' : 'Install'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.sw-install-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const appId = btn.getAttribute('data-app-id');
        installApp(appId, btn);
      });
    });
  }

  async function installApp(appId, btn) {
    if(window.__IS_WEB_MODE__) return showToast('Open the desktop app to install software.',true);
    if (!appId || isInstalling || installedApps.has(appId) || !confirm('Install '+appId+' using WinGet?')) return;
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Installing...';
    btn.classList.add('loading');
    showToast(`Installing ${appId}...`);

    try {
      await window.utilityCall('package',{mode:'install',id:appId});
      installedApps.add(appId);
      btn.textContent = '✓ Installed';
      btn.classList.remove('btn-primary', 'loading');
      btn.classList.add('btn-secondary');
      btn.disabled = false;
      showToast(`Successfully installed ${appId}!`, false);
    } catch (e) {
      btn.textContent = 'Retry';
      btn.disabled = false;
      btn.classList.remove('loading');
      showToast(`Installation error: ${e.message || 'Check connection'}`, true);
    }
  }

  async function installBundle(bundleId, btn) {
    if(window.__IS_WEB_MODE__) return showToast('Open the desktop app to install software.',true);
    if (!catalogData || !catalogData.bundles) return;
    const bundle = catalogData.bundles.find(b => b.id === bundleId);
    if (!bundle || !bundle.appIds || !confirm('Install these packages using WinGet? '+bundle.appIds.join(', '))) return;
    const failed=[];

    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = 'Queuing Pack...';

    for (const appId of bundle.appIds) {
      showToast(`Installing ${appId} from ${bundle.name}...`);
      try {
        await window.utilityCall('package',{mode:'install',id:appId});
        installedApps.add(appId);
      } catch (e) { failed.push(appId); }
    }

    renderApps();
    btn.textContent = failed.length ? failed.length+' failed' : '✓ Pack Installed';
    if(failed.length) showToast('Failed: '+failed.join(', '),true);
    setTimeout(() => {
      btn.textContent = orig;
      btn.disabled = false;
    }, 4000);
    if(!failed.length) showToast('Installation completed.',false);
  }

  function showToast(text, isError = false) {
    const toast = document.getElementById('swQueueToast');
    const msg = document.getElementById('swQueueText');
    if (!toast || !msg) return;

    msg.textContent = text;
    toast.classList.remove('hidden');
    if (isError) toast.classList.add('error');
    else toast.classList.remove('error');

    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
      toast.classList.add('hidden');
    }, 4500);
  }

  function updatePills() {
    const pills = document.querySelectorAll('#swCategoryPills .sw-pill');
    pills.forEach(pill => {
      if (pill.getAttribute('data-category') === activeCategory) {
        pill.classList.add('active');
      } else {
        pill.classList.remove('active');
      }
    });

    const select = document.getElementById('swCategorySelect');
    if (select) select.value = activeCategory;
  }

  function bindEvents() {
    const searchInput = document.getElementById('swSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderApps();
      });
    }

    const pills = document.querySelectorAll('#swCategoryPills .sw-pill');
    pills.forEach(pill => {
      pill.addEventListener('click', () => {
        activeCategory = pill.getAttribute('data-category') || 'all';
        updatePills();
        renderApps();
      });
    });

    const catSelect = document.getElementById('swCategorySelect');
    if (catSelect) {
      catSelect.addEventListener('change', (e) => {
        activeCategory = e.target.value;
        updatePills();
        renderApps();
      });
    }

    const syncBtn = document.getElementById('swRefreshCatalogBtn');
    if (syncBtn) {
      syncBtn.addEventListener('click', async () => {
        const orig = syncBtn.innerHTML;
        syncBtn.disabled = true;
        syncBtn.textContent = 'Syncing...';
        await loadCatalog();
        renderBundles();
        renderApps();
        syncBtn.innerHTML = orig;
        syncBtn.disabled = false;
        showToast('Local catalog reloaded.');
      });
    }

    const dismiss = document.getElementById('swQueueDismissBtn');
    if (dismiss) {
      dismiss.addEventListener('click', () => {
        const toast = document.getElementById('swQueueToast');
        if (toast) toast.classList.add('hidden');
      });
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function init() {
    const manage=document.getElementById('swManage');
    if(!manage || manage.dataset.ready) return;
    manage.dataset.ready='true';
    manage.onclick=()=>window.openUtility('software');
    const badge=document.querySelector('.sw-status-badge');
    window.utilityCall('winget').then(version=>{if(badge) badge.textContent=version?'WinGet '+version:'WinGet unavailable'})
      .catch(()=>{if(badge) badge.textContent='WinGet unavailable'});
    await loadCatalog();
    renderBundles();
    renderApps();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  document.addEventListener('sectionsLoaded', () => {
    init();
  });

})();

