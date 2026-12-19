/* OptiCore interactive UI layer: live vitals, tweak filter, card glow,
 * count-up numbers, scroll progress, theme + shortcut helpers.
 * Read-only: it never applies a tweak. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';

  function invoke(channel) {
    try {
      const ipc = window.ipcRenderer || (typeof require === 'function' && require('electron').ipcRenderer);
      return ipc ? ipc.invoke(channel) : Promise.resolve(null);
    } catch { return Promise.resolve(null); }
  }

  /* ---------- Scroll progress bar ---------- */
  function scrollProgress() {
    const bar = document.createElement('div');
    bar.id = 'ocProgress';
    document.body.appendChild(bar);
    const scroller = $('main') || document.scrollingElement;
    const upd = () => {
      const el = scroller.scrollHeight > scroller.clientHeight + 5 ? scroller : document.scrollingElement;
      const max = el.scrollHeight - el.clientHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? el.scrollTop / max : 0) + ')';
    };
    [scroller, window].forEach(t => t.addEventListener('scroll', upd, { passive: true }));
  }

  /* ---------- Live vitals dock ---------- */
  const history = { cpu: [], ram: [], disk: [] };
  const LEN = 40;
  function spark(values, color) {
    const w = 120, h = 30;
    if (values.length < 2) return '<svg viewBox="0 0 ' + w + ' ' + h + '"></svg>';
    const pts = values.map((v, i) => [i / (values.length - 1) * w, h - 2 - (Math.min(100, v) / 100) * (h - 4)]);
    const d = 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><path d="' + d + ' L' + pts[pts.length - 1][0] + ' ' + h + ' L' + pts[0][0] + ' ' + h + ' Z" fill="' + color + '" opacity=".14"/><path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }
  const METRICS = [
    { key: 'cpu', label: 'CPU', color: 'var(--accent)' },
    { key: 'ram', label: 'Memory', color: '#2563eb' },
    { key: 'disk', label: 'Disk', color: '#b45309' },
  ];
  let dock, timer;
  function buildDock() {
    const main = $('main');
    if (!main || $('#ocVitals')) return;
    dock = document.createElement('section');
    dock.id = 'ocVitals';
    dock.setAttribute('aria-label', 'Live system vitals');
    dock.innerHTML = METRICS.map(m =>
      '<div class="oc-vital" data-k="' + m.key + '"><div class="oc-v-top"><span>' + m.label + '</span><b>--</b></div>' +
      '<div class="oc-v-bar"><i></i></div><div class="oc-v-spark"></div></div>').join('') +
      '<div class="oc-vital oc-v-temp"><div class="oc-v-top"><span>CPU temp</span><b data-temp>--</b></div><div class="oc-v-note">Refreshes every 2s</div></div>';
    const icons = ['M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
      'M2 6h20v11H2z M6 10v3m4-3v3m4-3v3m4-3v3M6 17v2m4-2v2m4-2v2m4-2v2',
      'M3 13l3-9h12l3 9v6H3z M3 13h18M7 16h1m3 0h1',
      'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 10v7'];
    $$('.oc-v-top span', dock).forEach((label,i) => {
      label.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[i]+'"/></svg>');
    });
    main.prepend(dock);
    tick();
    timer = setInterval(() => { if (!document.hidden) tick(); }, 2000);
  }
  async function tick() {
    const s = await window.utilityCall('stats').catch(()=>null);
    const available = s && typeof s === 'object';
    const vals = { cpu: s?.cpuUsage ?? s?.cpu, ram: s?.ramPct, disk: s?.diskPct };
    METRICS.forEach(m => {
      const v = vals[m.key];
      const el = dock.querySelector('[data-k='+m.key+']');
      if (!Number.isFinite(v)) {
        el.querySelector('b').textContent='—';
        el.querySelector('i').style.width='0%';
        el.querySelector('.oc-v-spark').replaceChildren();
        return;
      }
      const h = history[m.key];
      h.push(v); if (h.length > LEN) h.shift();
      el.querySelector('b').textContent = Math.round(v) + '%';
      const bar = el.querySelector('.oc-v-bar i');
      bar.style.width = Math.min(100, v) + '%';
      el.dataset.level = v > 85 ? 'high' : v > 65 ? 'mid' : 'ok';
      el.querySelector('.oc-v-spark').innerHTML = spark(h, m.color);
    });
    const t = $('[data-temp]', dock);
    if (t) t.textContent = available && s.cpuTemp ? Math.round(s.cpuTemp) + '°C' : '—';
  }

  /* ---------- Tweak filter ---------- */
  function addFilters() {
    $$('.tweak-grid-premium').forEach(grid => {
      if (grid.dataset.ocFilter) return;
      const cards = $$(':scope > .premium-card', grid);
      if (cards.length < 4) return;
      grid.dataset.ocFilter = '1';
      const bar = document.createElement('div');
      bar.className = 'oc-filter';
      bar.innerHTML = '<label><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>' +
        '<input type="search" placeholder="Filter tweaks" aria-label="Filter tweaks"></label>' +
        '<div class="oc-chips" role="group" aria-label="Filter by state"><button type="button" class="on" data-f="all">All</button><button type="button" data-f="on">Enabled</button><button type="button" data-f="off">Disabled</button></div>' +
        '<span class="oc-count" aria-live="polite"></span>';
      grid.parentNode.insertBefore(bar, grid);
      const input = bar.querySelector('input'), count = bar.querySelector('.oc-count');
      let mode = 'all';
      const apply = () => {
        const q = input.value.trim().toLowerCase();
        let n = 0;
        cards.forEach(c => {
          const on = !!c.querySelector('.pc-switch input:checked');
          const ok = (!q || c.textContent.toLowerCase().includes(q)) && (mode === 'all' || (mode === 'on') === on);
          c.hidden = !ok; if (ok) n++;
        });
        count.textContent = n + ' of ' + cards.length;
      };
      input.addEventListener('input', apply);
      bar.querySelector('.oc-chips').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        mode = b.dataset.f;
        $$('button', bar).forEach(x => x.classList.toggle('on', x === b));
        apply();
      });
      grid.addEventListener('change', apply);
      apply();
    });
  }

  /* ---------- Card spotlight glow ---------- */
  document.addEventListener('pointermove', e => {
    const c = e.target.closest && e.target.closest('.premium-card');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  /* ---------- Count-up for the health score ---------- */
  function countUp(el) {
    const end = parseInt(el.textContent, 10);
    if (!isFinite(end) || reduce() || el.dataset.ocCounted) return;
    el.dataset.ocCounted = '1';
    const t0 = performance.now(), dur = 900;
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  /* ---------- Theme toggle + shortcuts ---------- */
  function themeButton() {
    const bar = $('.title-right');
    if (!bar || $('#ocTheme')) return;
    const b = document.createElement('button');
    b.id = 'ocTheme'; b.type = 'button'; b.title = 'Toggle theme (T)'; b.setAttribute('aria-label', 'Toggle theme');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
    b.addEventListener('click', toggleTheme);
    bar.prepend(b);
  }
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    // The stylesheets define light as "no attribute"; only dark has its own tokens.
    if (next === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('opticore.theme', next === 'dark' ? 'dark' : 'system'); } catch {}
  }
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test((e.target.tagName || ''))) return;
    if (e.key === 't' || e.key === 'T') toggleTheme();
    if (e.key === '/') {
      const search = $('#pageSearch');
      if (!search) return;
      e.preventDefault();
      if (matchMedia('(max-width: 1024px)').matches) setMobileNavOpen(true);
      search.focus();
    }
  });

  function init() {
    buildDock();
    addFilters();
    themeButton();
    $$('.health-score, [class*="score"] [class*="value"], #healthScoreValue').slice(0, 1).forEach(countUp);
  }
  scrollProgress();
  document.addEventListener('sectionsLoaded', () => setTimeout(init, 300));
  setTimeout(init, 800);
})();
