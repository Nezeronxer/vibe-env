// Adding a project: folder dialog / drop -> add_project; a folder without git asks "Сделать git-репозиторием?" and runs init_repo on the button.
(function () {
  const NS = window.NS;
  const { h, ic, clear } = NS;
  const t = (k, p) => NS.t(k, p);

  // modal question on a native <dialog>: resolves true / false; Esc or "Отмена" = false
  function confirm(title, text, okLabel) {
    return new Promise((resolve) => {
      const dlg = document.getElementById('dlg');
      const done = (v) => { dlg.close(); dlg.replaceChildren(); resolve(v); };
      dlg.replaceChildren(h('h2', { text: title }), h('p', { text }),
        h('div', { class: 'dlg-acts' }, h('button', { type: 'button', class: 'btn', text: t('dlg.cancel'), onclick: () => done(false) }),
          h('button', { type: 'button', class: 'btn primary', text: okLabel, onclick: () => done(true) })));
      dlg.oncancel = () => resolve(false);
      dlg.showModal();
    });
  }

  // git refused the project for config entries added since the app first looked (core::git::unseen_config): show
  // them, and on "Доверять" take in exactly what was shown. -> true when something was trusted (the caller retries)
  const gitUnseen = (err) => /unsafe_repo_config: the repository config got/.test(String(err || ''));
  async function trustGit(path) {
    const call = NS.api.call;
    let shown;
    try { shown = await call('git_config_unseen', { path }); } catch (e) { NS.shell.toast(NS.errHuman(NS.api.errText(e)), true); return false; }
    if (!shown.length) { NS.shell.toast(t('git.trust_none')); return false; }
    const ok = await new Promise((resolve) => {
      const dlg = document.getElementById('dlg');
      const done = (v) => { dlg.close(); dlg.replaceChildren(); resolve(v); };
      dlg.replaceChildren(h('h2', { text: t('git.trust_title') }), h('p', { text: t('git.trust_text') }),
        h('pre', { class: 'act-log' }, h('code', { text: shown.join('\n') })),
        h('div', { class: 'dlg-acts' }, h('button', { type: 'button', class: 'btn', text: t('dlg.cancel'), onclick: () => done(false) }),
          h('button', { type: 'button', class: 'btn primary', text: t('git.trust_ok'), onclick: () => done(true) })));
      dlg.oncancel = () => resolve(false);
      dlg.showModal();
    });
    if (!ok) return false;
    try { return (await call('git_config_trust', { path, shown })) > 0; } catch (e) { NS.shell.toast(NS.errHuman(NS.api.errText(e)), true); return false; }
  }

  async function pickFolder() {
    const d = window.__TAURI__ && window.__TAURI__.dialog;
    if (!d || !d.open) return null;
    try { const p = await d.open({ directory: true, multiple: false }); return Array.isArray(p) ? p[0] : p; } catch (e) { return null; }
  }

  // -> the project, or null (cancelled / failed, the reason is already shown)
  async function addByPath(path) {
    const call = NS.api.call;
    let p;
    try { p = await call('add_project', { path }); }
    catch (e) {
      if (!NS.isNotGit(e)) { NS.shell.toast(NS.errHuman(NS.api.errText(e)), true); return null; }
      if (!(await confirm(t('git.init_title'), t('git.init_text'), t('git.init_ok')))) return null;
      try { await call('init_repo', { path }); p = await call('add_project', { path }); }
      catch (e2) { NS.shell.toast(NS.errHuman(NS.api.errText(e2)), true); return null; }
    }
    NS.store.s.projects = await call('list_projects');
    NS.store.s.lastProject = p.id;
    NS.store.emit('project', p.id);
    return p;
  }
  async function addByDialog() { const path = await pickFolder(); return path ? addByPath(path) : null; }

  // the project a new thing goes to: the last explicit choice (kept across restarts) or the one set in settings; never "the first one"
  function current() {
    const st = NS.store, S = st.s;
    const ok = (id) => (id && st.project(id) ? id : null);
    return ok(S.lastProject) || ok(NS.storage.get('ns.lastProject')) || ok(S.settings && S.settings.default_project);
  }
  function choose(id) {
    NS.store.s.lastProject = id;
    NS.storage.set('ns.lastProject', id);
    NS.store.emit('project', id);
  }

  // "Создать проект…": the parent folder from the system dialog, then a name; the core makes the folder, git and the first commit. -> the project or null
  function createDialog() {
    return new Promise((resolve) => {
      const dlg = document.getElementById('dlg');
      // the last folder a project was made in, else ~/Projects (the core makes it): a project is one name away
      let parent = NS.storage.get('ns.projParent') || '~/Projects', busy = false;
      const done = (v) => { dlg.close(); dlg.replaceChildren(); resolve(v); };
      const where = h('span', { class: 'pj-where', text: parent, title: parent });
      const name = h('input', { type: 'text', class: 'pj-name', placeholder: t('pj.name_ph'), 'aria-label': t('pj.name'), autocomplete: 'off', spellcheck: 'false' });
      const err = h('small', { class: 'pj-err', role: 'alert', hidden: true });
      const make = h('button', { type: 'button', class: 'btn primary', text: t('pj.make'), disabled: true });
      const windows = /Win/i.test(navigator.platform || '');
      const invalid = (v) => {
        if (/[\\/]/.test(v) || /^\.+$/.test(v)) return 'err.bad_project_name';
        if (windows && (/[<>:"|?*\x00-\x1f]|\.$/.test(v) || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(v))) return 'err.windows_project_name';
        return null;
      };
      const sync = () => {
        const v = name.value.trim(), problem = invalid(v);
        make.disabled = busy || !parent || !v || !!problem;
        err.textContent = problem ? t(problem) : '';
        err.hidden = !problem;
      };
      const choose1 = h('button', { type: 'button', class: 'btn sm', text: t('pj.choose'), onclick: async () => { const p = await pickFolder(); if (p) { parent = p; where.textContent = p; where.title = p; sync(); name.focus(); } } });
      const go = async () => {
        if (make.disabled) return;
        busy = true; name.disabled = choose1.disabled = cancel.disabled = true; sync();
        try {
          const p = await NS.api.call('create_project', { parent, name: name.value.trim() });
          NS.storage.set('ns.projParent', parent);
          NS.store.s.projects = await NS.api.call('list_projects');
          choose(p.id);
          done(p);
        } catch (e) { busy = false; name.disabled = choose1.disabled = cancel.disabled = false; sync(); name.focus(); err.textContent = NS.errHuman(NS.api.errText(e)); err.hidden = false; }
      };
      name.addEventListener('input', sync);
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
      make.onclick = go;
      const cancel = h('button', { type: 'button', class: 'btn', text: t('dlg.cancel'), onclick: () => done(null) });
      dlg.replaceChildren(h('h2', { text: t('pj.new_title') }), h('p', { text: t('pj.new_text') }),
        h('div', { class: 'pj-f' }, h('span', { text: t('pj.where') }), h('div', { class: 'pj-row' }, where, choose1)),
        h('label', { class: 'pj-f' }, h('span', { text: t('pj.name') }), name), err,
        h('div', { class: 'dlg-acts' }, cancel, make));
      dlg.oncancel = (e) => { if (busy) e.preventDefault(); else resolve(null); };
      dlg.showModal();
      name.focus();
    });
  }

  const PIN_KEY = 'ns.projects.pinned';
  function pinned() {
    try {
      const ids = JSON.parse(NS.storage.get(PIN_KEY) || '[]');
      return new Set(Array.isArray(ids) ? ids : []);
    } catch { return new Set(); }
  }
  // Keep the user's existing project order within each group. Pinning never changes the active project.
  function ordered(ids = pinned()) {
    const all = NS.store.s.projects;
    return [...all.filter(p => ids.has(p.id)), ...all.filter(p => !ids.has(p.id))];
  }
  // the project drop-down of a new chat (F11): recent projects, "Открыть папку…", "Создать проект…". Looks like the model menu of F7.
  // -> { el: the button with its menu, open(), close() }; onPick(project) fires after every choice, also after open / create
  // opts.plain (v8, the head of the agents column): the button says just the project name
  function picker(getId, onPick, opts) {
    const st = NS.store, S = st.s;
    const btn = h('button', { type: 'button', class: 'pj-btn', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
    const pop = h('div', { class: 'pop pj-pop', role: 'dialog', 'aria-label': t('chat.project'), hidden: true });
    const el = h('div', { class: 'pj-pick' }, btn, pop);
    const rows = () => [...pop.querySelectorAll('.mrow')];
    const search = h('input', { class: 'pj-search', type: 'text', spellcheck: false, autocorrect: 'off', autocomplete: 'off',
      placeholder: t('pj.search'), 'aria-label': t('pj.search'), oninput: () => drawList() });
    const list = h('div', { class: 'mm-list' });
    const pending = new Map();
    function label() {
      const p = st.project(getId());
      clear(btn).append(ic('i-branch', 'pj-ic'), h('span', { class: 'pj-t', text: p ? (opts && opts.plain ? p.name : t('pj.cur', { name: p.name })) : t('pj.pick') }), ic('i-chev', 'chev'));
      btn.classList.toggle('empty', !p);
    }
    // Keep folder actions inside the pane, even when the picker is in the middle of a chat.
    function fit() {
      if (pop.hidden || !el.isConnected) return;
      const bounds = el.closest('.pane, .rail7')?.getBoundingClientRect();
      const space = Math.min(window.innerHeight, bounds?.bottom ?? Infinity) - el.getBoundingClientRect().bottom - 14;
      const limit = Math.min(window.innerHeight * 0.6, (bounds?.height ?? window.innerHeight) - 16);
      const height = Math.min(limit, Math.max(space, 235));
      NS.setVars(pop, { 'max-height': height + 'px', 'margin-top': Math.min(0, space - height) + 'px' });
    }
    const resize = new ResizeObserver(fit);
    function close(refocus) {
      const was = !pop.hidden;
      resize.disconnect(); pop.hidden = true; btn.setAttribute('aria-expanded', 'false');
      if (was && refocus) btn.focus();
    }
    const pick = (p) => { if (!p) return; close(true); choose(p.id); if (onPick) onPick(p); label(); };
    function row(o) {
      const r = h('button', { type: 'button', class: 'mrow' + (o.on ? ' on' : ''), title: o.tip || null,
        'aria-current': o.on ? 'true' : null, onclick: o.run },
      h('span', { class: 'mn' }, o.title, o.sub ? h('small', { class: 'pj-sub', text: o.sub }) : null), o.small ? h('small', { text: o.small }) : null,
      h('span', { class: 'mck', 'aria-hidden': 'true' }, o.on ? ic('i-check') : null));
      return r;
    }
    function drawList() {
      const cur = getId(), ids = pinned();
      const candidates = ordered(ids);
      const matches = window.NSAgents.filterFiles(candidates, search.value, p => p.name + ' ' + p.path);
      clear(list);
      if (!matches.length) list.append(h('p', { class: 'hint', role: 'status', text: t(S.projects.length ? 'pj.no_match' : 'pj.none') }));
      let group;
      for (const p of matches) {
        const fixed = ids.has(p.id);
        if (group !== fixed) {
          group = fixed;
          list.append(h('h4', { class: 'mgroup' }, t(fixed ? 'pj.pinned' : 'pj.recent')));
        }
        const label = t(fixed ? 'pj.unpin' : 'pj.pin', { name: p.name });
        const pin = h('button', { type: 'button', class: 'pj-pin', dataset: { id: p.id }, title: label, 'aria-label': label,
          'aria-pressed': String(fixed), onclick: e => {
            e.stopPropagation();
            const saved = pinned();
            if (fixed) saved.delete(p.id); else saved.add(p.id);
            NS.storage.set(PIN_KEY, JSON.stringify([...saved]));
            drawList();
            [...list.querySelectorAll('.pj-pin')].find(x => x.dataset.id === p.id)?.focus();
          } }, ic('i-star'));
        const branch = repo => repo === null || repo?.is_repo === false ? t('pj.gone') : repo?.current_branch || p.base_branch;
        const item = row({ on: p.id === cur, title: p.name, sub: p.path, tip: p.path, small: branch(S.repos.get(p.id)) || '…', run: () => pick(p) });
        list.append(h('div', { class: 'pj-entry' }, item, pin));
        // A slow Git lookup should never replace the search field or move keyboard focus.
        if (!S.repos.has(p.id)) {
          if (!pending.has(p.id)) pending.set(p.id, st.loadRepo(p.id).finally(() => pending.delete(p.id)));
          pending.get(p.id).then(repo => {
            if (item.isConnected) item.querySelector(':scope > small').textContent = branch(repo) || '';
          }).catch(() => {});
        }
      }
    }
    function open() {
      search.value = '';
      search.hidden = S.projects.length < 4;
      drawList();
      const foot = h('div', { class: 'mm-foot', role: 'group' },
        row({ title: t('pj.open'), run: async () => { close(); const p = await addByDialog(); if (p) pick(p); } }),
        row({ title: t('pj.create'), run: async () => { close(); const p = await createDialog(); if (p) pick(p); } }),
        row({ title: t('pj.github'), run: async () => { close(); const p = await NS.projects.githubDialog(); if (p) pick(p); } }));
      clear(pop).append(search, list, foot);
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      fit();
      resize.observe(el.closest('.pane, .rail7') || el);
      (search.hidden ? rows().find(r => r.classList.contains('on')) || rows()[0] : search).focus();
    }
    btn.onclick = (e) => { e.stopPropagation(); if (pop.hidden) open(); else close(); };
    pop.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (search.value) { search.value = ''; drawList(); search.focus(); } else close(true);
        return;
      }
      if (e.target === search && e.key === 'Enter') { e.preventDefault(); list.querySelector('.mrow')?.click(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const rs = rows(), at = rs.indexOf(e.target.closest('.pj-entry')?.querySelector('.mrow') || e.target), n = e.key === 'ArrowDown' ? at + 1 : at - 1;
      if (n === -1 && !search.hidden) search.focus();
      if (rs[n]) rs[n].focus();
    });
    const onDoc = (e) => { if (!el.isConnected) return; if (!el.contains(e.target)) close(); };
    document.addEventListener('click', onDoc);
    label();
    return { el, open, close, label, destroy: () => { resize.disconnect(); document.removeEventListener('click', onDoc); } };
  }

  NS.projects = { addByPath, addByDialog, pickFolder, confirm, gitUnseen, trustGit, current, choose, ordered, createDialog, picker };
})();
