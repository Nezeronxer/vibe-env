// Explicit saves stay on this device. A history entry is just a reference in this window.
(function (root) {
  const NS = root.NS;
  const { h, clear, ic } = NS;
  const t = (k, p) => NS.t('agents.' + k, p);
  const recent = new Map(), LIMIT = 20;
  const key = id => 'ns.prompts.v1.' + id;
  function remember(id, text) {
    if (!text) return;
    recent.set(id, [text, ...(recent.get(id) || []).filter(x => x !== text)].slice(0, 8));
  }
  // Don't silently replace malformed data or report success for a memory-only save.
  function read(id) {
    try {
      const entries = JSON.parse(root.localStorage.getItem(key(id)) ?? '[]');
      if (Array.isArray(entries) && entries.every(x => typeof x === 'string' && x.trim())) return entries;
    } catch { /* the list can still show recent tasks */ }
    return null;
  }
  function write(id, entries) {
    try {
      if (entries.length) root.localStorage.setItem(key(id), JSON.stringify(entries));
      else root.localStorage.removeItem(key(id));
      return true;
    } catch { return false; }
  }

  function library(task, project, insert) {
    let templates;
    const toggle = h('button', { type: 'button', class: 'chip7 l7-library', 'aria-expanded': 'false',
      'aria-controls': 'prompt-library', onclick: () => expand(panel.hidden) }, ic('l-clock'), t('library'));
    const save = h('button', { type: 'button', class: 'btn sm l7-save', onclick: saveTask });
    const status = h('span', { class: 'l7-info', role: 'status' });
    const undo = h('button', { type: 'button', class: 'linkb l7-undo', text: t('undo'), hidden: true });
    const list = h('div', { class: 'l7-items' });
    const panel = h('section', { class: 'l7-shelf', id: 'prompt-library', hidden: true, 'aria-label': t('library') },
      h('div', { class: 'l7-actions' }, save, status, undo), list);
    function expand(open) {
      toggle.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
      if (open) { draw(); panel.scrollIntoView({ block: 'nearest' }); }
      else { clear(list); undo.onclick = null; templates = undefined; }
    }
    function updateSave() {
      const text = task.value.trim();
      const exists = templates?.includes(text);
      save.textContent = t(exists ? 'saved' : 'save');
      save.disabled = !text || !templates || exists || templates.length >= LIMIT;
      if (undo.hidden) status.textContent = !templates ? t('save_error') : templates.length >= LIMIT ? t('save_limit', { n: LIMIT }) : t('local');
    }
    task.addEventListener('input', () => { if (!panel.hidden) updateSave(); });
    function saveTask() {
      const id = project(), text = task.value.trim(), saved = read(id);
      if (!saved || !text || saved.includes(text) || saved.length >= LIMIT) return draw();
      if (!write(id, [text, ...saved])) { status.textContent = t('save_error'); return; }
      draw();
      list.scrollTop = 0;
      list.querySelector('.l7-reuse')?.focus();
    }
    function remove(text, pinned) {
      const id = project();
      let position;
      function change(restore) {
        const items = pinned ? read(id) : recent.get(id) || [];
        if (!items) return false;
        if (!restore) position = Math.max(0, items.indexOf(text));
        const next = items.filter(x => x !== text);
        if (restore) next.splice(position, 0, text);
        if (pinned) return next.length <= LIMIT && write(id, next);
        recent.set(id, next);
        return true;
      }
      if (!change(false)) { status.textContent = t('save_error'); return; }
      draw();
      status.textContent = t('removed');
      undo.hidden = false;
      undo.focus();
      undo.onclick = () => {
        if (project() !== id) return;
        if (!change(true)) { status.textContent = t('save_error'); return; }
        draw();
        toggle.focus();
      };
    }
    function draw() {
      if (panel.hidden) return;
      const id = project();
      templates = read(id);
      undo.hidden = true;
      undo.onclick = null;
      updateSave();
      clear(list);
      for (const [pinned, items] of [[true, templates || []], [false, recent.get(id) || []]]) {
        if (!items.length) continue;
        list.append(h('h3', { text: t(pinned ? 'templates' : 'recent') }));
        for (const text of items) {
          const label = root.NSAgents.shortTitle(text, 80);
          list.append(h('div', { class: 'l7-item' },
            h('button', { type: 'button', class: 'l7-reuse', title: text, text: label,
              onclick: () => insert(text) }),
            h('button', { type: 'button', class: 'l7-remove', title: t('remove'), 'aria-label': t('remove') + ' ' + label,
              text: '×', onclick: () => remove(text, pinned) })));
        }
      }
      if (!list.childElementCount) list.append(h('p', { class: 'l7-info', text: t('empty_library') }));
    }
    return { toggle, panel, draw, collapse: () => expand(false) };
  }
  NS.prompts = { remember, library };
})(window);
