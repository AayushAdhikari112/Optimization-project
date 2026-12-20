/* Settings, improved: quick appearance bar, live-vs-saved honesty, changed-from-default
 * markers, per-section reset, search with result count, confirm dialog, start page.
 * Builds on settings.js (storage + bindings) and never replaces it. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const toast = (m, k) => (window.ocToast ? window.ocToast(m, k) : console.info(m));

  // Settings that change something visible right now. Everything else is stored on
  // this device only; nothing in the engine reads it yet, and the UI says so.
  const LIVE = new Set(['theme', 'density', 'motion', 'fontSize', 'highContrast', 'appMode', 'startPage']);
  const ID_OVERRIDE = { settingsConfirm: 'confirmChanges', settingsMode: 'appMode' };

  function keyFor(control) {
    if (!control || !control.id) return null;
    if (ID_OVERRIDE[control.id]) return ID_OVERRIDE[control.id];
    return Object.keys(preferenceDefaults).find(k => 'settings' + cap(k) === control.id) || null;
  }
  const stored = key => {
    const v = localStorage.getItem('opticore.' + key);
    return v === null ? preferenceDefaults[key] : v;
  };
  const controlValue = c => (c.type === 'checkbox' ? String(c.checked) : c.value);

  /* ---------- Confirm dialog (replaces window.confirm) ---------- */
  window.ocConfirm = function (message, confirmLabel) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.className = 'oc-confirm';
      wrap.innerHTML = '<div class="oc-confirm-card" role="alertdialog" aria-modal="true" aria-label="Confirm">' +
        '<p></p><div class="oc-confirm-actions"><button type="button" class="btn btn-secondary" data-r="0">Cancel</button>' +
        '<button type="button" class="btn btn-primary" data-r="1"></button></div></div>';
      $('p', wrap).textContent = message;
      $('[data-r="1"]', wrap).textContent = confirmLabel || 'Confirm';
      const prev = document.activeElement;
      const done = v => { wrap.remove(); document.removeEventListener('keydown', onKey, true); prev?.focus?.(); resolve(v); };
      const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
      wrap.addEventListener('click', e => { if (e.target === wrap) done(false); const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      $('[data-r="1"]', wrap).focus();
    });
  };

  /* ---------- Quick appearance bar ---------- */
  const QUICK = [
    { id: 'settingsTheme', label: 'Theme', opts: [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] },
    { id: 'settingsDensity', label: 'Density', opts: [['comfortable', 'Comfortable'], ['compact', 'Compact']] },
    { id: 'settingsFontSize', label: 'Text size', opts: [['normal', 'Normal'], ['large', 'Larger']] },
  ];
  function buildQuickBar(section) {
    if ($('#settingsQuick', section)) return;
    const bar = document.createElement('div');
    bar.id = 'settingsQuick';
    bar.className = 'sp-quick';
    bar.innerHTML = QUICK.map(g => '<div class="sp-group" data-for="' + g.id + '"><span class="sp-group-label" id="spl-' + g.id + '">' + g.label + '</span>' +
      '<div class="sp-seg" role="radiogroup" aria-labelledby="spl-' + g.id + '">' +
      g.opts.map(o => '<button type="button" role="radio" data-v="' + o[0] + '" aria-checked="false">' + o[1] + '</button>').join('') + '</div></div>').join('') +
      '<div class="sp-group"><span class="sp-group-label">Accessibility</span><div class="sp-seg sp-seg-toggles">' +
      '<button type="button" role="switch" data-toggle="settingsMotion" aria-checked="false">Reduce motion</button>' +
      '<button type="button" role="switch" data-toggle="settingsHighContrast" aria-checked="false">High contrast</button></div></div>';
    const hero = $('.section-hero', section);
    hero.after(bar);

    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const g = b.closest('[data-for]');
      const control = g ? document.getElementById(g.dataset.for) : document.getElementById(b.dataset.toggle);
      if (!control) return;
      if (g) control.value = b.dataset.v; else control.checked = !control.checked;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    });
    syncQuick();
  }
  function syncQuick() {
    $$('#settingsQuick [data-for]').forEach(g => {
      const c = document.getElementById(g.dataset.for); if (!c) return;
      $$('button', g).forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === c.value)));
    });
    $$('#settingsQuick [data-toggle]').forEach(b => {
      const c = document.getElementById(b.dataset.toggle); if (c) b.setAttribute('aria-checked', String(c.checked));
    });
  }

  /* ---------- Row decoration, change markers, per-section reset ---------- */
  function decorate(section) {
    $$('.setting-row', section).forEach(row => {
      if (row.dataset.spDone) return;
      const control = $('input, select, textarea', row);
      const key = keyFor(control);
      if (!key) return;
      row.dataset.spDone = '1';
      row.dataset.key = key;
      const info = $('.setting-info > span', row);
      if (info && !LIVE.has(key)) {
        const tag = document.createElement('em');
        tag.className = 'sp-tag';
        tag.textContent = 'Saved only';
        tag.title = 'Saved on this device. The desktop engine does not act on this yet.';
        info.appendChild(tag);
      }
      const dot = document.createElement('i');
      dot.className = 'sp-dot'; dot.title = 'Changed from default'; dot.hidden = true;
      (info || row).prepend(dot);
    });
    refreshMarkers(section);
    $$('.settings-panel', section).forEach(panel => {
      if ($('.sp-reset', panel)) return;
      const head = $('.panel-header', panel) || $('h3', panel)?.parentElement;
      if (!head) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sp-reset'; b.textContent = 'Reset section'; b.hidden = true;
      b.addEventListener('click', async () => {
        const rows = $$('.setting-row[data-key]', panel).filter(r => stored(r.dataset.key) !== preferenceDefaults[r.dataset.key]);
        if (!rows.length) return;
        const name = ($('h3', panel)?.textContent || 'this section').trim();
        if (!(await window.ocConfirm('Reset ' + rows.length + ' setting' + (rows.length > 1 ? 's' : '') + ' in "' + name + '" to default?', 'Reset'))) return;
        rows.forEach(r => {
          const c = $('input, select, textarea', r);
          if (c.type === 'checkbox') c.checked = preferenceDefaults[r.dataset.key] === 'true'; else c.value = preferenceDefaults[r.dataset.key];
          c.dispatchEvent(new Event('change', { bubbles: true }));
        });
        toast(name + ' reset to defaults');
      });
      head.appendChild(b);
    });
  }
  function refreshMarkers(section) {
    let total = 0;
    $$('.settings-panel', section).forEach(panel => {
      let n = 0;
      $$('.setting-row[data-key]', panel).forEach(r => {
        const changed = stored(r.dataset.key) !== preferenceDefaults[r.dataset.key];
        $('.sp-dot', r).hidden = !changed;
        r.classList.toggle('sp-changed', changed);
        if (changed) n++;
      });
      const btn = $('.sp-reset', panel); if (btn) btn.hidden = n === 0;
      total += n;
    });
    const el = $('#spChangedCount', section);
    if (el) el.textContent = total ? total + ' changed from default' : 'All defaults';
  }

  /* ---------- Search: count, empty state, highlight ---------- */
  function enhanceSearch(section) {
    const input = $('#settingsQuickSearch', section);
    if (!input || input.dataset.spBound) return;
    input.dataset.spBound = '1';
    const grid = $('.settings-grid', section);
    const status = document.createElement('div');
    status.className = 'sp-status';
    status.innerHTML = '<span id="spResults" aria-live="polite"></span><span id="spChangedCount"></span>';
    grid.before(status);
    const empty = document.createElement('div');
    empty.className = 'sp-empty'; empty.hidden = true;
    empty.innerHTML = '<strong>No settings match</strong><span>Try a shorter word, or clear the search.</span><button type="button" class="btn btn-secondary">Clear search</button>';
    grid.after(empty);
    $('button', empty).addEventListener('click', () => { input.value = ''; input.dispatchEvent(new Event('input')); input.focus(); });
    const update = () => {
      const q = input.value.trim().toLowerCase();
      const rows = $$('.setting-row', grid);
      const visible = rows.filter(r => r.style.display !== 'none' && r.closest('.settings-panel').style.display !== 'none');
      rows.forEach(r => r.classList.toggle('sp-hit', !!q && visible.includes(r)));
      $('#spResults', section).textContent = q ? visible.length + ' result' + (visible.length === 1 ? '' : 's') : rows.length + ' settings';
      empty.hidden = !(q && !visible.length);
    };
    input.addEventListener('input', () => setTimeout(update, 0));
    $$('.settings-nav-tab', section).forEach(t => t.addEventListener('click', () => setTimeout(update, 0)));
    update();
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.activeElement === input && input.value) { input.value = ''; input.dispatchEvent(new Event('input')); }
    });
  }

  /* ---------- Save feedback ---------- */
  let lastToast = 0;
  function onChange(e, section) {
    const control = e.target;
    const key = keyFor(control);
    if (!key) return;
    syncQuick();
    refreshMarkers(section);
    const row = control.closest('.setting-row');
    row?.classList.remove('sp-saved'); void row?.offsetWidth; row?.classList.add('sp-saved');
    const now = Date.now();
    if (now - lastToast > 700) {
      const labelNode = row && [...($('.setting-info > span', row)?.childNodes || [])].find(n => n.nodeType === 3 && n.textContent.trim());
      const label = (labelNode ? labelNode.textContent : key).trim();
      const val = control.type === 'checkbox' ? (control.checked ? 'on' : 'off') : (control.tagName === 'SELECT' ? control.selectedOptions[0].textContent : '');
      toast(label + (val ? ': ' + val : ' saved'));
      lastToast = now;
    }
  }

  /* ---------- Start page ---------- */
  let startDone = false;
  function applyStartPage() {
    if (startDone) return; startDone = true;
    const page = stored('startPage');
    if (page && page !== 'dashboard' && document.getElementById('section-' + page) && typeof window.navigateTo === 'function') window.navigateTo(page);
  }

  function init() {
    const section = $('#section-settings');
    if (!section || section.dataset.spInit) return;
    section.dataset.spInit = '1';
    buildQuickBar(section);
    enhanceSearch(section);
    decorate(section);
    section.addEventListener('change', e => onChange(e, section));
    document.addEventListener('opticore:settings-imported', () => { syncQuick(); refreshMarkers(section); });
    // Settings that are text inputs fire "input" on every key; keep markers honest.
    section.addEventListener('input', e => { if (e.target.type === 'text' || e.target.tagName === 'TEXTAREA') refreshMarkers(section); });
    Promise.resolve(window.sectionsReady).then(applyStartPage);
  }

  document.addEventListener('sectionsLoaded', () => setTimeout(init, 0));
  setTimeout(init, 1200);
})();
