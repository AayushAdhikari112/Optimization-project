/* OptiCore Safety Center
 * - Confirms risky tweaks (security / updates / firewall) before they run
 * - Keeps a local change journal of every tweak toggled
 * - Shows admin + managed-device notices and a "review before applying" banner
 */
(function () {
  'use strict';

  const JOURNAL_KEY = 'opticore.changeJournal';
  const NOTICE_KEY = 'opticore.safetyNoticeDismissed';
  const MAX_ENTRIES = 200;

  const RISKY = [
    { re: /defender|antivirus|real-?time protection/i, why: 'This can reduce or disable your antivirus protection.' },
    { re: /windows update|disable.*updates?|update service/i, why: 'Without updates your PC stops receiving security patches.' },
    { re: /firewall/i, why: 'Turning off the firewall exposes your PC to network attacks.' },
    { re: /smartscreen|uac|user account control/i, why: 'This weakens a built-in Windows security prompt.' },
    { re: /telemetry|diagnostic data|bing|cortana|copilot/i, why: null }, // privacy: safe, no prompt
  ].filter(r => r.why);

  function readJournal() {
    try { return JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]'); } catch { return []; }
  }
  function writeJournal(list) {
    try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(list.slice(-MAX_ENTRIES))); } catch {}
  }
  function logChange(title, enabled) {
    const list = readJournal();
    list.push({ t: Date.now(), title, enabled });
    writeJournal(list);
    renderJournal();
  }

  function cardTitle(input) {
    const card = input.closest('.premium-card, .tweak-card, [class*="card"]');
    const el = card && card.querySelector('.pc-title, .tweak-title, h3, h4');
    return (el ? el.textContent : input.getAttribute('aria-label') || 'Unnamed tweak').trim();
  }
  function cardText(input) {
    const card = input.closest('.premium-card, .tweak-card, [class*="card"]');
    return card ? card.textContent : '';
  }

  function toast(msg) {
    let host = document.getElementById('oc-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'oc-toast-host';
      document.body.appendChild(host);
    }
    const el = document.createElement('div');
    el.className = 'oc-toast';
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => el.classList.add('out'), 3200);
    setTimeout(() => el.remove(), 3700);
  }

  function confirmRisk(title, why) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.className = 'oc-modal-backdrop';
      wrap.innerHTML =
        '<div class="oc-modal" role="alertdialog" aria-modal="true" aria-labelledby="ocRiskTitle">' +
        '<div class="oc-modal-icon">!</div>' +
        '<h3 id="ocRiskTitle"></h3><p class="oc-why"></p>' +
        '<p class="oc-sub">Changes can be undone from the Restore Center. Save a checkpoint first if you are unsure.</p>' +
        '<div class="oc-modal-actions"><button type="button" class="oc-btn ghost" data-r="0">Cancel</button>' +
        '<button type="button" class="oc-btn danger" data-r="1">Apply anyway</button></div></div>';
      wrap.querySelector('h3').textContent = 'Apply "' + title + '"?';
      wrap.querySelector('.oc-why').textContent = why;
      const done = v => { wrap.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = e => { if (e.key === 'Escape') done(false); };
      wrap.addEventListener('click', e => {
        const b = e.target.closest('[data-r]');
        if (b) done(b.dataset.r === '1');
        else if (e.target === wrap) done(false);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      wrap.querySelector('[data-r="0"]').focus();
    });
  }

  // Capture-phase: runs before inline onchange handlers on the toggle.
  document.addEventListener('change', function (e) {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'checkbox') return;
    if (!input.closest('.pc-switch, .switch, [class*="toggle"]')) return;
    if (input.dataset.ocConfirmed === '1') { delete input.dataset.ocConfirmed; logChange(cardTitle(input), input.checked); return; }

    const title = cardTitle(input);
    const risk = input.checked && RISKY.find(r => r.re.test(title) || r.re.test(cardText(input).slice(0, 400)));
    if (!risk) { logChange(title, input.checked); return; }

    e.stopImmediatePropagation();
    e.preventDefault();
    input.checked = false; // hold until confirmed
    confirmRisk(title, risk.why).then(ok => {
      if (!ok) return;
      input.dataset.ocConfirmed = '1';
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, true);

  function fmt(t) {
    return new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function renderJournal() {
    const host = document.getElementById('ocJournalList');
    if (!host) return;
    const list = readJournal().slice().reverse().slice(0, 8);
    host.innerHTML = '';
    if (!list.length) {
      host.innerHTML = '<li class="oc-empty">No recent switch activity. See Change Center for verified preferences.</li>';
      return;
    }
    list.forEach(item => {
      const li = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'oc-dot ' + (item.enabled ? 'on' : 'off');
      const name = document.createElement('span');
      name.className = 'oc-j-name';
      name.textContent = item.title;
      const state = document.createElement('span');
      state.className = 'oc-j-state';
      state.textContent = item.enabled ? 'Switched on' : 'Switched off';
      const time = document.createElement('time');
      time.textContent = fmt(item.t);
      li.append(dot, name, state, time);
      host.appendChild(li);
    });
  }

  async function detect() {
    const api = window.electronAPI;
    const out = { admin: null, managed: null };
    try { if (api && api.checkAdminStatus) out.admin = !!(await api.checkAdminStatus()); } catch {}
    return out;
  }

  async function buildPanel() {
    const anchor = document.querySelector('#section-dashboard .profile-presets-card');
    if (!anchor || document.getElementById('ocSafetyCenter')) return;

    const state = await detect();
    if(document.getElementById('ocSafetyCenter')) return;
    const panel = document.createElement('section');
    panel.id = 'ocSafetyCenter';
    panel.className = 'oc-safety';
    panel.setAttribute('aria-label', 'Safety Center');
    panel.innerHTML =
      '<header><div><span class="oc-eyebrow">Safety Center</span><h3>Preflight checks and history</h3></div>' +
      '<button type="button" class="oc-btn ghost" id="ocClearJournal">Clear log</button></header>' +
      '<ul class="oc-checks">' +
      '<li class="ok"><b>Checkpoint first</b><span>Save a checkpoint before bulk changes.</span></li>' +
      '<li class="' + (state.admin === false ? 'warn' : 'ok') + '"><b>Administrator</b><span>' +
      (state.admin === false ? 'Not elevated. Some tweaks will be denied by Windows.' : state.admin ? 'Running elevated.' : 'Elevation is checked when you apply a tweak.') + '</span></li>' +
      '<li class="ok"><b>Security guard</b><span>Security controls are excluded from automatic performance changes.</span></li>' +
      '<li class="warn"><b>Managed PC?</b><span>On work or school devices, admin policy may override or conflict with tweaks.</span></li></ul>' +
      '<h4>Recent switch activity</h4><ul id="ocJournalList" class="oc-journal"></ul>';
    anchor.parentNode.insertBefore(panel, anchor.nextSibling);
    panel.querySelector('#ocClearJournal').addEventListener('click', () => { writeJournal([]); renderJournal(); toast('Change log cleared'); });
    renderJournal();

    if (!localStorage.getItem(NOTICE_KEY)) {
      const bar = document.createElement('div');
      bar.className = 'oc-notice';
      bar.innerHTML = '<span>Tip: review each tweak before applying. OptiCore changes real Windows settings, so save a checkpoint first.</span>' +
        '<button type="button" aria-label="Dismiss">&times;</button>';
      bar.querySelector('button').addEventListener('click', () => { localStorage.setItem(NOTICE_KEY, '1'); bar.remove(); });
      const main = document.querySelector('main');
      if (main) main.prepend(bar);
    }
  }

  function init() { buildPanel(); }
  document.addEventListener('sectionsLoaded', init);
  if (document.readyState !== 'loading') setTimeout(init, 400);
  else document.addEventListener('DOMContentLoaded', () => setTimeout(init, 400));
})();
