/* OptiCore motion + interaction layer: staggered reveals, button ripple, toasts,
 * command palette (Ctrl K), back-to-top, title swap. Presentation only: it never
 * applies a tweak or calls a system API. Pairs with css/motion-rich.css. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';
  const scroller = () => $('.main-content') || $('main') || document.scrollingElement;
  document.documentElement.classList.add('oc-js');

  /* ---------- Staggered reveal for the page that just became active ---------- */
  const REVEAL = '.premium-card, .health-card, .oc-vital, .utility-card, .software-card, .oc-card, .section-hero, .dash-overview > *, .quick-tools > *, .si-panel > *';
  let io;
  function reveal(section) {
    if (!section) return;
    const items = $$(REVEAL, section).filter(el => !el.closest('[hidden]') && !el.classList.contains('in'));
    if (!items.length) return;
    if (reduced() || !('IntersectionObserver' in window)) { items.forEach(el => el.classList.add('in')); return; }
    io = io || new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
    items.forEach((el, i) => {
      el.classList.add('oc-reveal');
      el.style.setProperty('--i', Math.min(i, 14));
      io.observe(el);
    });
    // IntersectionObserver never fires in a backgrounded pane; never leave cards invisible.
    setTimeout(() => items.forEach(el => el.classList.add('in')), 1600);
  }

  function watchSections() {
    const mo = new MutationObserver(muts => {
      for (const m of muts) {
        const t = m.target;
        if (t.classList && t.classList.contains('section') && t.classList.contains('active') && !(m.oldValue || '').split(' ').includes('active')) {
          reveal(t);
          const title = $('#pageTitle');
          if (title) { title.classList.remove('oc-title-swap'); void title.offsetWidth; title.classList.add('oc-title-swap'); }
        }
      }
    });
    $$('.section').forEach(s => mo.observe(s, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }));
    reveal($('.section.active'));
  }

  /* ---------- Button ripple ---------- */
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('button, .btn, .premium-btn, .win-btn');
    if (!b || b.disabled || reduced() || b.matches('.nav-item, .oc-pal li, .pc-switch, [role="switch"]')) return;
    const r = b.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2;
    const s = document.createElement('span');
    s.className = 'oc-ripple';
    s.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
    b.classList.add('oc-ripple-host');
    b.appendChild(s);
    s.addEventListener('animationend', () => s.remove());
  }, { passive: true });

  /* ---------- Toasts: window.ocToast('Saved', 'ok' | 'warn' | 'error') ---------- */
  function toast(msg, kind, ms) {
    let host = $('#ocToasts');
    if (!host) { host = document.createElement('div'); host.id = 'ocToasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
    const t = document.createElement('div');
    t.className = 'oc-toast ' + (kind || '');
    t.textContent = msg;
    host.appendChild(t);
    const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
    setTimeout(close, ms || 3200);
    t.addEventListener('click', close);
  }
  window.ocToast = toast;

  /* ---------- Back to top ---------- */
  function backToTop() {
    const b = document.createElement('button');
    b.id = 'ocTop'; b.type = 'button'; b.title = 'Back to top'; b.setAttribute('aria-label', 'Back to top');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    document.body.appendChild(b);
    const el = scroller();
    const upd = () => b.classList.toggle('show', (el.scrollTop || document.scrollingElement.scrollTop) > 480);
    [el, window].forEach(t => t.addEventListener('scroll', upd, { passive: true }));
    b.addEventListener('click', () => {
      const behavior = reduced() ? 'auto' : 'smooth';
      el.scrollTo({ top: 0, behavior }); window.scrollTo({ top: 0, behavior });
    });
  }

  /* ---------- Command palette ---------- */
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  let pal, input, list, items = [], sel = 0;
  function esc(s) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function pageList() {
    const seen = new Set();
    return $$('.nav-item[data-section]').map(b => {
      const id = b.dataset.section;
      if (seen.has(id)) return null; seen.add(id);
      const group = (b.closest('.nav-group, .sidebar-group, .nav-section') || {}).firstElementChild;
      return { id, label: b.textContent.replace(/\s+/g, ' ').trim(), hint: 'Page' };
    }).filter(Boolean).concat([
      { id: '__theme', label: 'Toggle dark / light theme', hint: 'Action' },
      { id: '__top', label: 'Scroll to top', hint: 'Action' },
    ]);
  }
  function score(label, q) {
    const l = label.toLowerCase();
    if (!q) return 1;
    const i = l.indexOf(q);
    if (i >= 0) return 100 - i;
    let k = 0; for (const c of l) if (c === q[k]) k++;   // in-order subsequence
    return k === q.length ? 10 : 0;
  }
  function render() {
    const q = input.value.trim().toLowerCase();
    items = pageList().map(p => ({ ...p, s: score(p.label, q) })).filter(p => p.s > 0).sort((a, b) => b.s - a.s).slice(0, 12);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.innerHTML = items.length ? items.map((p, i) => {
      const at = q ? p.label.toLowerCase().indexOf(q) : -1;
      const label = at >= 0 ? esc(p.label.slice(0, at)) + '<mark>' + esc(p.label.slice(at, at + q.length)) + '</mark>' + esc(p.label.slice(at + q.length)) : esc(p.label);
      return '<li role="option" id="ocp' + i + '" data-i="' + i + '" aria-selected="' + (i === sel) + '">' + ICON + '<span>' + label + '</span><small>' + p.hint + '</small></li>';
    }).join('') : '<li class="oc-empty">No matching page</li>';
    input.setAttribute('aria-activedescendant', items.length ? 'ocp' + sel : '');
  }
  function choose(i) {
    const p = items[i]; if (!p) return;
    closePalette();
    if (p.id === '__theme') return $('#ocTheme')?.click();
    if (p.id === '__top') return scroller().scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    if (typeof window.navigateTo === 'function') window.navigateTo(p.id);
    else $('.nav-item[data-section="' + p.id + '"]')?.click();
  }
  function buildPalette() {
    pal = document.createElement('div');
    pal.id = 'ocPalette';
    pal.innerHTML = '<div class="oc-pal" role="dialog" aria-modal="true" aria-label="Command palette">' +
      '<input type="text" role="combobox" aria-expanded="true" aria-controls="ocPalList" placeholder="Jump to a page or action" autocomplete="off" spellcheck="false">' +
      '<ul id="ocPalList" role="listbox"></ul>' +
      '<footer><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></footer></div>';
    document.body.appendChild(pal);
    input = $('input', pal); list = $('ul', pal);
    input.addEventListener('input', () => { sel = 0; render(); });
    list.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) choose(+li.dataset.i); });
    list.addEventListener('pointermove', e => { const li = e.target.closest('li[data-i]'); if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; $$('li', list).forEach((x, i) => x.setAttribute('aria-selected', i === sel)); } });
    pal.addEventListener('mousedown', e => { if (e.target === pal) closePalette(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        $$('li', list).forEach((x, i) => x.setAttribute('aria-selected', i === sel));
        $('#ocp' + sel)?.scrollIntoView({ block: 'nearest' });
        input.setAttribute('aria-activedescendant', 'ocp' + sel);
      } else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
      else if (e.key === 'Tab') e.preventDefault();   // keep focus inside the dialog
    });
  }
  let returnFocus;
  function openPalette() {
    if (!pal) buildPalette();
    returnFocus = document.activeElement;
    input.value = ''; sel = 0; render();
    pal.classList.add('open');
    input.focus();
  }
  function closePalette() { pal?.classList.remove('open'); returnFocus?.focus?.(); }
  // Capture phase so this replaces core.js's "Ctrl K focuses the sidebar search".
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault(); e.stopImmediatePropagation();
      pal?.classList.contains('open') ? closePalette() : openPalette();
    }
  }, true);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.search-bar .hotkey')) openPalette(); });

  /* ---------- Flash vitals when their value changes ---------- */
  function watchVitals() {
    const dock = $('#ocVitals');
    if (!dock) return setTimeout(watchVitals, 1200);
    new MutationObserver(muts => muts.forEach(m => {
      const b = m.target.nodeType === 3 ? m.target.parentElement : m.target;
      if (b && b.tagName === 'B' && !reduced()) { b.classList.remove('oc-flash'); void b.offsetWidth; b.classList.add('oc-flash'); }
    })).observe(dock, { childList: true, characterData: true, subtree: true });
  }

  let started = false;
  function init() {
    if (started) return; started = true;
    Promise.resolve(window.sectionsReady).then(() => { watchSections(); backToTop(); watchVitals(); });
  }
  document.addEventListener('sectionsLoaded', init, { once: true });
  setTimeout(init, 1200);   // sectionsLoaded may have fired before this script ran
})();
