// v7 agents column (просьба 25.10): every agent is a terminal running an env CLI; tabs.js draws them as cards on the left,
// term.js fills each card with what its terminal says and its state. Here: project groups, "ждёт тебя" (sound, system
// notification, ⌘J to the next one), the launcher "Новый агент", the spend on the card, agents and output in ⌘K, the
// "Изменения" panel of an agent (diff, revert a file, merge its own copy). Pure part (NSAgents) runs in selftest.
(function (root) {
  // ---------- pure ----------
  // tabs -> groups by key (the order of groups = where each key first appears, tabs keep their order inside)
  function groupTabs(tabs, keyOf) {
    const map = new Map();
    for (const tb of tabs) { const k = keyOf(tb) || ''; if (!map.has(k)) map.set(k, []); map.get(k).push(tb); }
    const groups = [...map].map(([key, list]) => ({ key, tabs: list }));
    return { groups, order: groups.flatMap((g) => g.tabs.map((x) => x.id)) };
  }
  // the project of a folder: the longest project path that is the folder or holds it
  function projectOfPath(cwd, projects) {
    function normal(path) {
      const raw = String(path || '');
      const windows = /^(?:[a-z]:[\\/]|[\\/]{2}[^\\/])/i.test(raw);
      const full = windows ? raw.replace(/\\/g, '/').toLowerCase()
        .replace(/^\/\/\?\/unc\//, '//').replace(/^\/\/\?\/([a-z]:\/)/, '$1') : raw;
      return full.replace(/\/+$/, '') || (full.startsWith('/') ? '/' : '');
    }
    const c = normal(cwd);
    let id = '', longest = 0;
    for (const project of projects || []) {
      const path = normal(project.path);
      if (path.length <= longest) continue;
      const inside = path === '/' ? /^\/(?!\/)/.test(c) : c.startsWith(path + '/');
      if (c === path || inside) { id = project.id; longest = path.length; }
    }
    return id;
  }
  // 1234 -> "1.2k", 2500000 -> "2.5M"; the card shows tokens only when the CLI's own files gave them
  const fmtTok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
  function useText(u, t) {
    if (!u || (u.tokens_in == null && u.tokens_out == null && u.usd == null)) return '';
    const tok = (u.tokens_in || 0) + (u.tokens_out || 0);
    return [tok ? t('agents.tok', { n: fmtTok(tok) }) : null, u.usd != null ? '$' + u.usd.toFixed(2) : null].filter(Boolean).join(' · ');
  }
  // the next waiting pane after the focused one, in the order of the cards (wraps around); null = nobody waits
  function nextWaiting(order, waiting, current) {
    if (!waiting.length) return null;
    const i = order.indexOf(current);
    for (let k = 1; k <= order.length; k++) { const id = order[(i + k + order.length) % order.length]; if (waiting.includes(id)) return id; }
    return waiting[0];
  }
  // Match a path as written on either platform, without changing its spelling for Git.
  function filterFiles(files, query, pathOf = file => file.path) {
    const normalize = value => String(value || '').normalize('NFC').replace(/\\/g, '/').toLowerCase();
    const words = normalize(query).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return files;
    return files.filter(file => {
      const path = normalize(pathOf(file));
      return words.every(word => path.includes(word));
    });
  }
  // a unified diff -> lines with a kind for colour (no HTML: the window draws text nodes)
  const diffLines = (text) => String(text || '').split('\n').map((x) => ({ text: x, kind: /^@@/.test(x) ? 'hunk' : /^(\+\+\+|---|diff |index )/.test(x) ? 'meta' : /^\+/.test(x) ? 'add' : /^-/.test(x) ? 'del' : 'ctx' }));
  const TEMPLATES = ['fix', 'tests', 'review', 'explain'];
  // the tab title (and the merge message of an agent that made no commit) from a task: its first line, cut at a word
  function shortTitle(text, max = 48) {
    const line = String(text || '').split('\n')[0].trim();
    if (line.length <= max) return line;
    const cut = line.slice(0, max), sp = cut.lastIndexOf(' ');
    return (sp > max / 2 ? cut.slice(0, sp) : cut).replace(/[\s,.:;—-]+$/, '') + '…';
  }
  // the person's quiet hours, as core's notifier::in_quiet reads them ("23:00" to "08:00" wraps midnight; equal = never)
  function inQuiet(d, from, to) {
    const min = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };
    const f = min(from), t2 = min(to), n = d.getHours() * 60 + d.getMinutes();
    if (f == null || t2 == null || f === t2) return false;
    return f < t2 ? f <= n && n < t2 : n >= f || n < t2;
  }
  // "ждёт тебя" makes a sound only when the agents' switch, the settings' sound and the quiet hours all allow it
  const soundOn = (pref, notify, d) => !!pref && (notify || {}).sound !== 'none' && !inQuiet(d, (notify || {}).quiet_from, (notify || {}).quiet_to);
  root.NSAgents = { groupTabs, projectOfPath, fmtTok, useText, nextWaiting, filterFiles, diffLines, shortTitle, TEMPLATES, inQuiet, soundOn };
  if (typeof document === 'undefined' || !root.NS || !root.NS.h) return;

  // ---------- the window ----------
  const NS = root.NS;
  const { h, ic, envIcon, clear } = NS;
  const t = (k, p) => NS.t(k, p);
  const S = () => NS.store.s;
  const P = () => root.NSPanes;
  const call = (cmd, args) => NS.api.call(cmd, args);
  const toast = (m, bad) => NS.shell && NS.shell.toast(m, bad);
  const errText = (e) => (NS.errHuman ? NS.errHuman(NS.api.errText(e)) : NS.api.errText(e));
  const mac = () => /Mac/i.test(navigator.platform || '') || /[?&]platform=mac/.test(location.search);
  const views = () => (NS.term && NS.term.views ? [...NS.term.views.values()] : []);
  const SET_KEY = 'ns.agents7';
  const prefs = () => { try { return Object.assign({ sound: true, notify: true }, JSON.parse(NS.storage.get(SET_KEY) || '{}')); } catch (e) { return { sound: true, notify: true }; } };
  const setPref = (k, v) => NS.storage.set(SET_KEY, JSON.stringify(Object.assign(prefs(), { [k]: v })));

  // ---------- groups ----------
  function projectOf(pane) {
    if (!pane) return '';
    if (pane.project) return pane.project;
    if (pane.kind === 'agent' && pane.chat && pane.chat !== 'new') { const c = NS.store.findChat(pane.chat); if (c && c.project_id) return c.project_id; }
    // a chat not started yet takes the project its header shows (chat.js: the head's choice), not «Без проекта»
    if (pane.kind === 'agent' && (!pane.chat || pane.chat === 'new') && !pane.cwd && NS.projects) return NS.projects.current() || '';
    return projectOfPath(pane.cwd, S().projects);
  }
  function groups(tabs, lead) { return groupTabs(tabs, (tb) => projectOf(lead(tb))); }
  let hueSeq = new Map();
  function groupHead(g) {
    const p = g.key ? NS.store.project(g.key) : null;
    if (!hueSeq.has(g.key)) hueSeq.set(g.key, hueSeq.size % 6);
    return h('div', { class: 'grp7', role: 'presentation', dataset: { hue: String(hueSeq.get(g.key)) } },
      h('i', { class: 'grp7-dot', 'aria-hidden': 'true' }), h('span', { class: 'grp7-n', text: p ? p.name : t('agents.no_project') }), h('small', { text: String(g.tabs.length) }));
  }

  // ---------- "ждёт тебя": the button, ⌘J, the call (sound + system notification) ----------
  const waiting = () => views().filter((v) => v.state() === 'wait');
  let waitEl = null;
  function waitButton() {
    waitEl = h('button', { type: 'button', class: 'navb nb-wait', hidden: true, onclick: jumpNext });
    drawWait();
    return waitEl;
  }
  function drawWait() {
    if (!waitEl) return;
    const n = waiting().length;
    waitEl.hidden = !n;
    if (n) clear(waitEl).append(h('i', { class: 'nb-wait-dot', 'aria-hidden': 'true' }), h('span', { class: 'nav-l', text: t('agents.waiting', { n }) }), h('kbd', { text: mac() ? '⌘J' : 'Ctrl+J' }));
    waitEl.title = t('agents.wait_jump');
  }
  function jumpNext() {
    if (!NS.tabs) return;
    const st = NS.tabs.state, order = P().allPanes(st).map((x) => x.pane.id);
    const id = nextWaiting(order, waiting().map((v) => v.pane.id), NS.tabs.active && NS.tabs.active.id);
    if (!id) { toast(t('agents.nobody_waits')); return; }
    if (NS.shell && NS.shell.current && NS.shell.current.def.id !== 'tabs' && NS.shell.back) NS.shell.back();
    NS.tabs.focusPane(id);
  }
  function changed() {
    drawWait();
    if (NS.shell && NS.shell.barUpdate) NS.shell.barUpdate('task');      // the env module of the bar redraws and sets the title count
  }
  // a soft two-note chime made on the spot (no sound files); the audio context opens on the first click (autoplay rules)
  let ac = null;
  root.addEventListener('pointerdown', () => { if (!ac && (root.AudioContext || root.webkitAudioContext)) try { ac = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { ac = null; } }, { once: true, capture: true });
  function chime() {
    if (!ac) return;
    const now = ac.currentTime;
    [[784, 0], [1175, 0.11]].forEach(([f, at]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + at); g.gain.exponentialRampToValueAtTime(0.07, now + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.42);
      o.connect(g).connect(ac.destination); o.start(now + at); o.stop(now + at + 0.45);
    });
  }
  function calling(view) {
    const pr = prefs(), env = view.env();
    const name = (env && env.name) || t('term.kind');
    const body = view.tail(1)[0] || t('agents.wait_d');
    const loud = soundOn(pr.sound, (S().settings || {}).notify, new Date()), away = pr.notify && !document.hasFocus();
    // one sound: the notification's own when it goes out, else the chime in the window (before: both, and in quiet hours too)
    if (loud && !away) chime();
    if (away) {
      const win = new URLSearchParams(location.search).get('window');   // an extra window: its own id, so the click brings it up
      call('notify_agent', { title: t('agents.wait_t', { name }), body, pane: win ? 'win:' + win : view.pane.id, sound: loud }).catch(() => {
        try { if (root.Notification && root.Notification.permission === 'granted') new root.Notification(t('agents.wait_t', { name }), { body }); } catch (e) { /* none */ }
      });
    }
    changed();
  }
  NS.api.listen('agent-notify-click', (p) => { if (p && p.pane && NS.tabs) { if (NS.shell && NS.shell.back && NS.shell.current && NS.shell.current.def.id !== 'tabs') NS.shell.back(); NS.tabs.focusPane(p.pane); } }).catch(() => {});
  root.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.code !== 'KeyJ') return;
    const inTerm = !!(e.target && e.target.classList && e.target.classList.contains('xterm-helper-textarea'));
    // ⌘J; on Linux Ctrl+J is a newline in a shell, so inside a terminal it is Ctrl+Shift+J
    if (mac() ? e.metaKey && !e.shiftKey : e.ctrlKey && (e.shiftKey || !inTerm)) { e.preventDefault(); e.stopPropagation(); jumpNext(); }
  }, true);

  // ---------- the spend on each card: tokens (and $ when the CLI wrote it) from the CLI's own files ----------
  const usage = new Map();          // pane id -> {tokens_in, tokens_out, usd}
  const USAGE_ENVS = ['claude', 'codex'];
  async function pollUsage() {
    if (!NS.tabs || document.hidden) return;
    for (const { pane } of P().allPanes(NS.tabs.state)) {
      if (pane.kind !== 'term' || !USAGE_ENVS.includes(pane.env) || !pane.cwd || !pane.started) continue;
      try { usage.set(pane.id, await call('term_usage', { cwd: pane.cwd, env: pane.env, sinceMs: pane.started })); } catch (e) { usage.delete(pane.id); }
    }
    drawUsage();
  }
  function drawUsage() {
    if (!NS.tabs) return;
    for (const el of document.querySelectorAll('.tab[data-tab]')) {
      const tb = NS.tabs.state.tabs.find((x) => x.id === el.dataset.tab), p = tb && P().findPane(tb.root, tb.focus);
      const slot = el.querySelector('.tab-use'), txt = p ? useText(usage.get(p.id), t) : '';
      if (slot && slot.textContent !== txt) { slot.textContent = txt; slot.title = txt ? t('agents.use_d') : ''; }
    }
  }
  setInterval(pollUsage, 20000);
  root.addEventListener('ns-ready', () => setTimeout(pollUsage, 3000));

  // ---------- "Новый агент": env, model, where, the task ----------
  let pop = null;
  const LKEY = 'ns.launch7';
  // Drafts stay in this window only, scoped to the explicitly selected project.
  const drafts = new Map();
  function launcher(anchor) {
    if (pop) return;
    let last = {};
    try { last = JSON.parse(NS.storage.get(LKEY) || '{}') || {}; } catch (e) { /* default choices */ }
    const envs = S().envs.filter((e) => e.state === 'ok' && !e.custom);
    const focusEnv = (NS.envrail && NS.envrail.filter) || (NS.tabs && NS.tabs.active && NS.tabs.active.env);
    let envId = (envs.find((e) => e.id === focusEnv) || envs.find((e) => e.id === last.env) || envs[0] || {}).id;
    let proj = NS.store.project(NS.projects.current() || projectOf(NS.tabs && NS.tabs.active)) || null;
    if (!proj && S().projects.length === 1) proj = S().projects[0];
    let own = last.own !== false, busy = false;
    const draftKey = () => proj ? proj.id : '';
    const projSel = h('select', { class: 'l7-model l7-proj', 'aria-label': t('agents.l_project'), onchange: (e) => {
      const unassigned = !proj && e.target.value && !drafts.has(e.target.value);
      if (unassigned) drafts.delete(''); else rememberDraft();
      proj = NS.store.project(e.target.value) || null;
      if (!unassigned) task.value = drafts.get(draftKey()) || '';
      drawWhere(); library.draw();
    } }, h('option', { value: '', text: t('agents.no_project') }),
    ...NS.projects.ordered().map((p) => h('option', { value: p.id, text: p.name, title: p.path, selected: !!proj && p.id === proj.id })));
    const envRow = h('select', { class: 'l7-model l7-envs', 'aria-label': t('agents.l_env'), onchange: () => {
      envId = envRow.value; drawModels(); drawEffort();
    } }, envs.map((e) => h('option', { class: 'l7-env', value: e.id, selected: e.id === envId, text: e.name })));
    const model = h('select', { class: 'l7-model', 'aria-label': t('agents.l_model') });
    const effort = h('select', { class: 'l7-model', 'aria-label': t('effort.title'), title: t('effort.d') });
    const effortLbl = h('span', { class: 'l7-lbl', text: t('effort.title') });
    const task = h('textarea', root.NSPalette.quiet({ class: 'l7-task', rows: 3, placeholder: t('agents.l_task_ph'), 'aria-label': t('agents.l_task') }));
    const where = h('div', { class: 'l7-where', role: 'radiogroup', 'aria-label': t('agents.l_where') });
    task.value = drafts.get(draftKey()) || '';
    function insert(text) {
      if (task.value.trim() !== text) task.value = (task.value.trim() ? task.value.trimEnd() + '\n' : '') + text;
      library.collapse();
      task.focus(); task.setSelectionRange(task.value.length, task.value.length);
    }
    const library = NS.prompts.library(task, draftKey, insert);
    const tpl = h('div', { class: 'l7-tpl' }, TEMPLATES.map((k) => h('button', { type: 'button', class: 'chip7',
      text: t('agents.tpl_' + k), onclick: () => insert(t('agents.tpl_' + k + '_p')) })), library.toggle);
    const goText = h('span', { text: t('agents.l_go') });
    const go = h('button', { type: 'button', disabled: !envId, class: 'btn primary l7-go', onclick: run }, goText, h('kbd', { text: mac() ? '⌘↵' : 'Ctrl+↵' }));
    const error = h('div', { class: 'l7-error', role: 'alert', hidden: true });
    function drawModels() {
      if (!envId) return;
      const cat = S().catalogs.get(envId);
      const requested = envId;
      if (!cat) NS.store.loadCatalog(requested).then((loaded) => {
        if (loaded && dialog.isConnected && requested === envId && !busy) drawModels();
      });
      const fams = ((cat && cat.families) || []).filter((f) => f.id !== NS.models.CLI_DEFAULT);
      const cur = NS.store.envSettings(envId).default_model, curFam = cur && cur.family;
      clear(model).append(h('option', { value: '', text: t('model.cli_default') }), ...fams.map((f) => h('option', { value: f.id, text: f.label, selected: f.id === curFam })));
    }
    // the thinking level of the env: hidden for a CLI that has no such flag
    function drawEffort() {
      const levels = root.NSTerm.effortsOf(NS.store.env(envId)), cur = NS.store.envSettings(envId).effort || '';
      effort.hidden = effortLbl.hidden = !levels.length;
      clear(effort).append(h('option', { value: '', text: t('effort.cli') }), ...levels.map((l) => h('option', { value: l, text: t('effort.' + l), selected: l === cur })));
    }
    function drawWhere() {
      error.hidden = true;
      projSel.title = proj ? proj.path : t('agents.no_project');
      const opt = (val, label, desc) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((!!proj && own) === val),
        class: 'l7-w' + ((!!proj && own) === val ? ' on' : ''), disabled: val && !proj,
        onclick: () => { own = val; drawWhere(); where.children[val ? 0 : 1].focus(); } }, h('b', { text: label }), h('small', { text: desc }));
      clear(where).append(opt(true, t('agents.l_own'), t(proj ? 'agents.l_own_d' : 'agents.l_own_off')),
        opt(false, t('agents.l_here', { name: proj ? proj.name : '~' }), t(proj ? 'agents.l_here_d' : 'agents.home')));
    }
    function rememberDraft() {
      if (task.value.trim()) drafts.set(draftKey(), task.value); else drafts.delete(draftKey());
    }
    function close(sent = false) {
      if (busy && !sent) return;
      if (sent) drafts.delete(draftKey()); else rememberDraft();
      dialog.close(); dialog.remove(); pop = null;
      if (!sent && anchor.isConnected) anchor.focus();
    }
    function pending(value) {
      busy = value;
      form.inert = value;
      cancel.disabled = value;
      go.disabled = value || !envId;
      goText.textContent = t(value ? 'agents.preparing' : 'agents.l_go');
    }
    async function run() {
      if (busy || !envId) return;
      const env = NS.store.env(envId), cat = S().catalogs.get(envId);
      if (!env || env.state !== 'ok') { error.hidden = false; error.textContent = t('agents.l_no_env'); return; }
      const fam = model.value, prompt = task.value.trim();
      const eff = effort.hidden ? null : effort.value || null;
      const extra = { model: fam ? root.NSTerm.modelArg({ family: fam, version: null }, cat, envId) : null,
        effort: eff, prompt: prompt || undefined, title: prompt ? shortTitle(prompt) : env.name, cwd: proj ? proj.path : null };
      pending(true); error.hidden = true;
      if (own && proj) {
        try {
          const w = await call('agent_worktree', { projectId: proj.id, name: prompt || env.name });
          extra.cwd = w.path; extra.branch = w.branch;
        } catch (e) {
          pending(false);
          if (NS.projects.gitUnseen(NS.api.errText(e))) {
            if (await NS.projects.trustGit(proj.path)) { error.hidden = false; error.textContent = t('git.trust_again'); }
          } else { error.hidden = false; error.textContent = errText(e); }
          go.focus(); return;
        }
      }
      NS.storage.set(LKEY, JSON.stringify({ env: envId, own }));
      if (!effort.hidden && eff !== (NS.store.envSettings(envId).effort || null)) NS.store.saveEnvSettings(envId, { effort: eff }).catch((e) => toast(errText(e), true));
      const fields = NS.term.envFields(envId, extra);
      if (proj) fields.project = proj.id;
      else fields.cwd = null;
      close(true);
      if (NS.envrail && NS.envrail.filter && NS.envrail.filter !== envId) NS.envrail.setFilter(envId);
      NS.term.open(fields);
      NS.prompts.remember(draftKey(), prompt);
    }
    const more = (icon, label, fn) => h('button', { type: 'button', class: 'l7-more-b', onclick: () => { close(); fn(); } }, icon, h('span', { text: label }));
    const cancel = h('button', { type: 'button', class: 'btn', text: t('dlg.cancel'), onclick: () => close() });
    const field = (label, input) => h('label', { class: 'l7-field' }, h('span', { class: 'l7-lbl', text: t(label) }), input);
    const form = h('div', { class: 'l7-body' },
      h('div', { class: 'l7-pair' }, field('agents.l_project', projSel), field('agents.l_env', envRow)),
      !envId ? h('button', { type: 'button', class: 'btn', text: t('agents.l_no_env'), onclick: () => { close(); NS.shell.nav('settings', { section: 'basic' }); } }) : null,
      task, tpl, library.panel, where,
      h('details', { class: 'l7-advanced' }, h('summary', { text: t('agents.options') }),
        h('div', { class: 'l7-pair' }, field('agents.l_model', model), h('label', { class: 'l7-field' }, effortLbl, effort)),
        h('div', { class: 'l7-more' },
          more(ic('i-chat'), t('agents.m_chat'), () => NS.tabs.newTab('chat')),
          more(h('span', { class: 't-glyph', text: '>_' }), t('agents.m_shell'), () => NS.term.open()),
          more(ic('i-swarm'), t('agents.m_swarm'), () => swarmChat()),
          more(ic('i-fact'), t('nav.factory'), () => NS.shell.nav('factory', { env: S().lastEnv })))));
    const dialog = pop = h('dialog', { class: 'launch7', 'aria-label': t('agents.new'),
      oncancel: (e) => { e.preventDefault(); close(); },
      onkeydown: (e) => {
        if (e.key === 'Escape' && !library.panel.hidden && !e.isComposing) {
          e.preventDefault(); e.stopPropagation(); library.collapse(); library.toggle.focus(); return;
        }
        if (e.key === 'Enter' && !e.isComposing && (mac() ? e.metaKey : e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); run(); }
      } }, h('h2', { text: t('agents.new') }), form, error, h('div', { class: 'l7-foot' }, cancel, go));
    drawModels(); drawEffort(); drawWhere();
    document.body.append(dialog);
    dialog.showModal();
    task.focus();
  }
  // "Рой": a chat of the env in focus with the swarm switched on for the next task
  async function swarmChat() {
    const env = (NS.tabs && NS.tabs.active && NS.tabs.active.env) || S().lastEnv;
    if (!env) return;
    const st = NS.store.envSettings(env);
    if (!st.last_swarm) await NS.store.saveEnvSettings(env, { last_swarm: { mode: 'race', n: 3 } }).catch(() => {});
    NS.tabs.newTab('chat');
  }

  // ---------- ⌘K: agents, their output, the switches that left the screen ----------
  const stWord = (s) => t('term.st_' + s);
  NS.registry.extend('paletteSource', { id: 'agents',
    items() {
      if (!NS.tabs) return [];
      return P().allPanes(NS.tabs.state).filter((x) => x.pane.kind === 'term').map(({ pane }) => {
        const v = NS.term.views.get(pane.id), env = pane.env && NS.store.env(pane.env);
        return { id: 'agent.' + pane.id, label: t('agents.p_go', { name: pane.ptitle || pane.title || (env && env.name) || t('term.kind') }), keywords: [env && env.name, pane.cwd, pane.branch].filter(Boolean).join(' '),
          badge: v ? stWord(v.state()) : null, def: { run: () => NS.tabs.focusPane(pane.id) } };
      });
    },
    search(q) {
      if (String(q).trim().length < 3) return [];
      return views().flatMap((v) => v.search(q.trim()).slice(0, 3).map((hit, i) => ({ id: 'out.' + v.pane.id + '.' + i, label: '«' + hit.text + '»', badge: v.pane.ptitle || v.pane.title || t('term.kind'),
        def: { run: () => { NS.tabs.focusPane(v.pane.id); setTimeout(() => v.reveal(q.trim()), 60); } } }))).slice(0, 12);
    } });
  const cmd = (c) => NS.registry.extend('command', c);
  const curEnv = () => (NS.tabs && NS.tabs.active && NS.tabs.active.env) || S().lastEnv;
  cmd({ id: 'agents.new', labelKey: 'agents.new', group: 'cmd.g.agents', order: 1, run: () => { const b = document.querySelector('.rail7-new'); if (b) launcher(b); } });
  cmd({ id: 'agents.next', labelKey: 'agents.wait_jump', group: 'cmd.g.agents', keys: 'Cmd+J', order: 2, run: jumpNext });
  cmd({ id: 'agents.chat', labelKey: 'agents.m_chat', group: 'cmd.g.agents', order: 3, run: () => NS.tabs.newTab('chat') });
  cmd({ id: 'agents.swarm', labelKey: 'agents.m_swarm', group: 'cmd.g.agents', order: 4, run: swarmChat });
  // «Фабрика» is in ⌘K once, as the screen command of the shell (it was listed twice)
  cmd({ id: 'agents.quality', group: 'cmd.g.agents', order: 6, get label() { const e = curEnv(), q = e && NS.store.envSettings(e).last_quality; return t(q && q.on === false ? 'agents.q_on' : 'agents.q_off'); },
    when: () => !!curEnv(), run: () => { const e = curEnv(), q = NS.store.envSettings(e).last_quality || { on: true }; NS.store.saveEnvSettings(e, { last_quality: Object.assign({}, q, { on: q.on === false }) }).then(() => toast(t(q.on === false ? 'agents.q_now_on' : 'agents.q_now_off'))).catch((er) => toast(errText(er), true)); } });
  cmd({ id: 'agents.sound', group: 'cmd.g.agents', order: 7, get label() { return t(prefs().sound ? 'agents.sound_off' : 'agents.sound_on'); }, run: () => { setPref('sound', !prefs().sound); if (prefs().sound) chime(); } });
  cmd({ id: 'agents.notify', group: 'cmd.g.agents', order: 8, get label() { return t(prefs().notify ? 'agents.notify_off' : 'agents.notify_on'); }, run: () => setPref('notify', !prefs().notify) });
  if (NS.auto && NS.auto.open) cmd({ id: 'agents.auto', labelKey: 'agents.m_auto', group: 'cmd.g.agents', order: 9, run: () => NS.auto.open() });

  // ---------- "Изменения" of an agent: what it changed in its folder, a file's diff, revert, merge its own copy ----------
  function changesPanel(pane, anchorPane, opener) {
    const old = anchorPane.querySelector('.chg7');
    const toggle = () => anchorPane.querySelector('.chg7-toggle');
    function close() {
      anchorPane.querySelector('.chg7')?.remove();
      toggle()?.setAttribute('aria-expanded', 'false');
      (opener?.isConnected ? opener : toggle())?.focus();
    }
    if (old) return close();
    let request = 0;
    let selectedPath, snapshot, visiblePath;
    const list = h('div', { class: 'chg7-list' }), diff = h('div', { class: 'chg7-diff' }), head = h('div', { class: 'chg7-h' });
    const filterLabel = t('agents.filter_files');
    const filter = h('input', root.NSPalette.quiet({ type: 'text', class: 'chg7-filter', placeholder: filterLabel,
      'aria-label': filterLabel, title: filterLabel + (mac() ? ' (⌘F)' : ' (Ctrl+F)'), oninput: renderFiles }));
    const reset = h('button', { type: 'button', class: 'pt chg7-reset', title: t('agents.filter_clear'),
      'aria-label': t('agents.filter_clear'), text: '×', onclick: clearFilter });
    const count = h('span', { class: 'chg7-count', role: 'status' });
    const search = h('div', { class: 'chg7-search', hidden: true }, h('label', {}, ic('l-search'), filter), reset, count);
    const tools = h('div', { class: 'chg7-tools', hidden: true });
    let wrapped = NS.storage.get('ns.diff.wrap') !== 'off';
    const wrap = h('button', { type: 'button', class: 'chip7 chg7-wrap', text: t('agents.wrap'),
      'aria-pressed': String(wrapped), onclick: () => {
        wrapped = !wrapped;
        wrap.setAttribute('aria-pressed', String(wrapped));
        diff.classList.toggle('wrapped', wrapped);
        NS.storage.set('ns.diff.wrap', wrapped ? 'on' : 'off');
      } });
    diff.classList.toggle('wrapped', wrapped);
    function clearFilter() {
      filter.value = ''; renderFiles(); filter.focus();
    }
    const dismiss = h('button', { type: 'button', class: 'pt chg7-close', 'aria-label': t('agents.chg_close'), title: t('agents.chg_close'), text: '×', onclick: close });
    const refresh = h('button', { type: 'button', class: 'pt chg7-refresh', 'aria-label': t('agents.chg_refresh'), title: t('agents.chg_refresh'), onclick: () => load() }, ic('i-refresh'));
    const panel = h('aside', { class: 'chg7', tabIndex: -1, 'aria-label': t('agents.chg'), onkeydown: (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (!search.hidden && filter.value) clearFilter(); else close();
        return;
      }
      if (!search.hidden && (mac() ? e.metaKey : e.ctrlKey) && !e.altKey && e.code === 'KeyF') {
        e.preventDefault(); e.stopPropagation(); filter.focus(); filter.select(); return;
      }
      if (e.target === filter && (e.key === 'ArrowDown' || e.key === 'Enter')) {
        e.preventDefault(); e.stopPropagation();
        const first = list.querySelector('.chg7-f.on') || list.querySelector('.chg7-f');
        first?.focus(); return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.matches('.chg7-f')) {
        e.preventDefault(); e.stopPropagation();
        const files = [...list.querySelectorAll('.chg7-f')];
        const next = files[files.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) { next.focus(); next.click(); }
      }
    } }, head, search, list, tools, diff);
    anchorPane.append(panel);
    toggle()?.setAttribute('aria-expanded', 'true');
    panel.focus();
    function failed(el, e, retry) {
      clear(el).append(h('p', { class: 'bad', role: 'alert', text: errText(e) }),
        h('button', { type: 'button', class: 'btn sm chg7-retry', text: t('act.retry'), onclick: retry }));
    }
    async function load() {
      const current = ++request;
      if (panel.contains(document.activeElement)) panel.focus();
      snapshot = visiblePath = undefined;
      search.hidden = tools.hidden = true;
      clear(head).append(h('b', { text: t('agents.chg') }), dismiss);
      clear(diff);
      clear(list).append(h('p', { class: 'mute', text: t('agents.chg_loading') }));
      let c;
      try { c = await call('agent_changes', { cwd: pane.cwd }); }
      catch (e) { if (panel.isConnected && current === request) failed(list, e, load); return; }
      if (!panel.isConnected || current !== request) return;
      const branch = c.branch ? c.branch + (c.base && c.base !== c.branch ? ' → ' + c.base : '') : '';
      const action = t('agents.merge', { base: c.base || 'main' });
      NS.append(clear(head), [h('b', { text: t('agents.chg') }), h('small', { class: 'mute', text: branch, title: branch }),
        c.own_worktree && c.files.length ? h('button', { type: 'button', class: 'btn primary sm', text: action, title: action, onclick: () => merge(c) }) : null,
        // nothing left that the base lacks: the copy can go (before, copies piled up under the app's data for ever)
        c.own_worktree && !c.files.length ? h('button', { type: 'button', class: 'btn sm', text: t('agents.wt_drop'), onclick: () => drop() }) : null,
        refresh, dismiss]);
      if (!c.repo) { clear(list).append(h('p', { class: 'mute', text: t('agents.chg_norepo') })); return; }
      if (!c.files.length) { clear(list).append(h('p', { class: 'mute', text: t('agents.chg_none') })); clear(diff); return; }
      snapshot = c;
      search.hidden = c.files.length < 2 && !filter.value;
      renderFiles();
    }
    function renderFiles() {
      if (!snapshot) return;
      const { files, truncated } = snapshot;
      const matches = filterFiles(files, filter.value);
      reset.hidden = !filter.value;
      count.textContent = matches.length + ' / ' + files.length + (truncated ? '+' : '');
      count.title = t('agents.filter_count', { shown: matches.length, total: files.length });
      count.setAttribute('aria-label', count.title);
      const current = matches.find(f => f.path === selectedPath) || matches[0];
      clear(list).append(...matches.map((f) => h('div', { class: 'chg7-row' },
        h('button', { type: 'button', class: 'chg7-f', dataset: { st: f.status }, onclick: () => show(f) },
          h('i', { class: 'chg7-s', text: f.status }), h('span', { class: 'chg7-p', text: '\u200e' + f.path + '\u200e', title: f.path }),
          h('small', { class: 'chg7-n' }, f.add ? h('span', { class: 'add', text: '+' + f.add }) : null, f.del ? h('span', { class: 'del', text: '−' + f.del }) : null)),
        h('button', { type: 'button', class: 'pt', title: t('agents.revert'), 'aria-label': t('agents.revert') + ' ' + f.path, text: '↺', onclick: () => revert(f) }))));
      if (truncated) list.prepend(h('p', { class: 'chg7-cut', role: 'status', text: t('agents.chg_limited', { n: files.length }) }));
      if (!current) {
        request++; // a reply for the previous file may still be in flight
        visiblePath = undefined;
        tools.hidden = true;
        clear(diff);
        list.append(h('p', { class: 'mute', role: 'status', text: t('agents.filter_empty') }));
      } else if (current.path !== visiblePath) show(current);
      else highlight(current);
    }
    function highlight(f) {
      let selected;
      for (const el of list.querySelectorAll('.chg7-f')) {
        const active = el.querySelector('.chg7-p').title === f.path;
        el.classList.toggle('on', active);
        el.setAttribute('aria-pressed', String(active));
        if (active) selected = el;
      }
      if (selected) {
        const row = selected.getBoundingClientRect(), box = list.getBoundingClientRect();
        if (row.top < box.top) list.scrollTop += row.top - box.top;
        else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
      }
    }
    async function show(f) {
      // Stale replies must not replace the file the user has just selected.
      const current = ++request;
      visiblePath = selectedPath = f.path;
      highlight(f);
      tools.hidden = true;
      diff.scrollTop = diff.scrollLeft = 0;
      clear(diff).append(h('p', { class: 'mute', text: t('agents.chg_loading') }));
      try {
        const d = await call('agent_file_diff', { cwd: pane.cwd, file: f.path });
        if (!panel.isConnected || current !== request) return;
        const text = typeof d === 'string' ? d : d.text;
        if (!text) { clear(diff).append(h('p', { class: 'mute', text: t('agents.diff_empty') })); return; }
        const pre = h('pre', { class: 'chg7-pre', tabIndex: 0, 'aria-label': f.path },
          diffLines(text).map((l, i, lines) => h('span', { class: 'chg7-line ' + l.kind, text: l.text + (i < lines.length - 1 ? '\n' : '') })));
        const copy = h('button', { type: 'button', class: 'chip7 chg7-copy',
          text: t(d.truncated ? 'agents.copy_part' : 'agents.copy_diff'), onclick: () => NS.copyText(pre, 'agents.copied', 'agents.copy_manual', text) });
        clear(tools).append(wrap, copy);
        tools.hidden = false;
        NS.append(clear(diff), [pre, d.truncated ? h('p', { class: 'mute', text: t('agents.chg_cut') }) : null]);
      } catch (e) { if (panel.isConnected && current === request) failed(diff, e, () => show(f)); }
    }
    async function revert(f) {
      const message = f.status === '?' || f.status === 'A' ? t('agents.revert_new') : t('agents.revert_d');
      if (!(await NS.projects.confirm(t('agents.revert_q', { file: f.path }), message, t('agents.revert')))) return;
      try { await call('agent_revert_file', { cwd: pane.cwd, file: f.path }); toast(t('agents.reverted', { file: f.path })); load(); } catch (e) { toast(errText(e), true); }
    }
    async function merge(c) {
      const filtered = filterFiles(c.files, filter.value).length !== c.files.length;
      const message = t(c.truncated ? 'agents.merge_limited' : filtered ? 'agents.merge_filtered' : c.files.length === 1 ? 'agents.merge_one' : 'agents.merge_d', { n: c.files.length });
      if (!(await NS.projects.confirm(t('agents.merge_q', { base: c.base || 'main' }), message, t('agents.merge_confirm')))) return;
      try { const r = await call('agent_merge', { cwd: pane.cwd, message: pane.title || 'agent work' }); toast(r && r.merged ? t('agents.merged', { base: c.base || 'main' }) : t('agents.not_merged')); load(); } catch (e) { toast(errText(e), true); }
    }
    // the pane closes first (its CLI runs inside the copy; the question above already said the tab goes), then the core removes
    // the copy - it refuses one with uncommitted changes, and keeps the branch while it holds commits the base lacks
    async function drop() {
      if (!(await NS.projects.confirm(t('agents.wt_drop_q'), t('agents.wt_drop_d'), t('agents.wt_drop')))) return;
      const cwd = pane.cwd;
      NS.term.answered(pane.id);
      await NS.tabs.closePane(pane.id);
      if (NS.tabs.placeOf(pane.id)) return;                       // the pane is in another tab than the active one
      await new Promise((r) => setTimeout(r, 400));               // the PTY lets go of the folder
      try { await call('agent_worktree_remove', { path: cwd, force: false }); toast(t('agents.wt_dropped')); } catch (e) { toast(errText(e), true); }
    }
    load();
  }
  NS.registry.extend('paneHeader', { id: 'agent7', kinds: ['term'], order: 40, render(el, pane) {
    if (!pane.cwd) return;
    const chat = pane.env ? h('button', { type: 'button', class: 'pt pt-l', title: t('agents.as_chat_d'), onclick: (e) => { e.stopPropagation(); NS.tabs.focusPane(pane.id); NS.tabs.split('h', 'chat'); } }, ic('i-chat'), h('span', { text: t('agents.as_chat') })) : null;
    const chg = h('button', { type: 'button', class: 'pt pt-l chg7-toggle', title: t('agents.chg_d'), 'aria-expanded': String(!!el.closest('.pane')?.querySelector('.chg7')),
      onclick: (e) => { e.stopPropagation(); changesPanel(pane, el.closest('.pane')); } }, ic('i-branch'), h('span', { text: t('agents.chg') }));
    el.append(...[chat, chg].filter(Boolean));
  } });

  NS.agents = { waitingCount: () => waiting().length, groups, groupHead, changed, calling, waitButton, launcher, jumpNext, projectOf, chime, changesPanel, useOf: (paneId) => useText(usage.get(paneId), t) };
})(typeof window !== 'undefined' ? window : globalThis);
