// First run in one step (v3) and "Нужен git". Both are bare screens (no rail).
(function () {
  const NS = window.NS;
  const { h, ic, envIcon, clear } = NS;
  const t = (k, p) => NS.t(k, p);
  // the command as the column's card shows it: the core's « (не сверено)» is a note for the code, not text for the person
  const cmdLine = (e) => { const p = window.NSEnvRail && window.NSEnvRail.installPlan(e); return p ? p.line : (e.hint || ''); };

  function commandRow(line) {
    const copy = h('button', { type: 'button', class: 'btn sm start-copy', text: t('start.copy'),
      onclick: () => NS.copyText(line, 'start.copied', 'start.manual') });
    return h('div', { class: 'start-row start-command' }, line, copy);
  }

  // Keep the project choice while the CLI is installed or signed in.
  function mountOnboarding(root) {
    const st = NS.store;
    const box = h('div', { class: 'onb onb1' });
    root.append(box);
    let folder = st.project(NS.projects.current()) || (st.s.projects.length === 1 ? st.s.projects[0] : null);
    let preferred = NS.storage.get('ns.lastenv'), busy = false, active = true;
    const fail = (e) => NS.shell.toast(NS.errHuman(NS.api.errText(e)), true);
    function pick() {
      const ready = st.s.envs.find((e) => e.state === 'ok' && e.id === preferred);
      const auto = window.NSLive.pickEnv(st.s.envs);
      const env = ready || (auto.why === 'ok' && auto.env) || st.s.envs.find((e) => e.state === 'ok');
      return env ? { why: 'ok', env } : auto;
    }
    function chosen(project) {
      if (!active || !project) return;
      folder = project;
      NS.projects.choose(project.id);
      const choice = pick();
      if (choice.why !== 'ok') return draw();
      NS.nav('env', { env: choice.env.id, chat: 'new' });
      st.emit('focus-input');
    }
    NS.onboardingAdded = chosen;
    const action = (cls, label, fn, icon) => h('button', { type: 'button', class: 'btn ' + cls, onclick: async (e) => {
      if (busy) return;
      busy = true;
      const button = e.currentTarget;
      button.disabled = true;
      try { await fn(); } catch (error) { fail(error); }
      finally { busy = false; button.disabled = false; }
    } }, icon ? ic(icon) : null, label);
    function envBlock(choice) {
      const login = choice.why === 'login';
      const list = st.s.envs.filter((e) => !e.custom && (login ? ['login', 'unavailable'].includes(e.state) : e.state === 'missing'));
      const select = h('select', { class: 'start-select', 'aria-label': t('agents.l_env') },
        list.map((env) => h('option', { value: env.id, text: env.name, selected: env.id === preferred })));
      const hint = h('code', { class: 'start-hint' }), command = commandRow(hint);
      const note = h('small', { class: 'start-status', role: 'status' });
      const run = action('primary', t(login ? 'onb3.login_btn' : 'onb3.install'), async () => {
        preferred = select.value;
        const result = await NS.api.call(login ? 'login_env' : 'install_env', { env: preferred });
        if (result && result.ran === false) note.textContent = t('start.review');
      });
      const check = action('start-refresh', t('onb3.recheck'), async () => {
        preferred = select.value;
        note.textContent = t('start.checking');
        try { await st.reloadEnvs(true); } finally { note.textContent = ''; }
        if (!active) return;
        // reloadEnvs redraws the controls, so report the result on the new screen.
        const result = box.querySelector('.start-status');
        if (result) result.textContent = t(pick().why === 'login' ? 'start.needLogin' : 'start.notFound');
        const next = box.querySelector('.start-next, .start-refresh, .start-agent select');
        if (next) next.focus();
      });
      const sync = () => {
        const env = st.env(select.value);
        hint.textContent = env && !login ? cmdLine(env) : '';
        command.hidden = !hint.textContent;
        note.textContent = '';
        run.disabled = !env || (!login && !hint.textContent);
      };
      select.onchange = () => { preferred = select.value; sync(); };
      sync();
      return h('section', { class: 'onb-env' },
        h('h2', { text: t(login ? 'start.login' : 'start.install') }),
        h('p', { text: t(login ? 'onb3.login_d' : 'onb3.none_d') }),
        h('div', { class: 'start-row' }, select, run, check), command, note);
    }
    function draw() {
      const choice = pick();
      const ready = choice.why === 'ok';
      const envs = st.s.envs.filter((e) => e.state === 'ok');
      const agent = ready ? h('label', { class: 'start-agent' }, envIcon(choice.env.id), t('start.agent'),
        h('select', { class: 'start-select', onchange: (e) => { preferred = e.target.value; draw(); box.querySelector('select').focus(); } },
          envs.map((e) => h('option', { value: e.id, selected: e.id === choice.env.id, text: e.name })))) : null;
      const open = action('primary start-open', t('onb3.pick'), async () => chosen(await NS.projects.addByDialog()));
      NS.append(clear(box), [
        h('div', { class: 'onb-brand' }, NS.appIcon(28), 'Nightshift', h('small', { text: '2.0' })),
        h('h1', { text: t('start.title') }), h('p', { class: 'lead', text: t('start.lead') }),
        h('div', { class: 'drop big' }, ic(folder ? 'i-check' : 'i-folder'),
          h('div', {}, h('b', { text: folder ? folder.name : t('start.folder') }),
            h('span', { text: folder ? folder.path : t('start.drop') })), open),
        h('div', { class: 'start-row start-actions' },
          action('start-create', t('pj.create'), async () => chosen(await NS.projects.createDialog()), 'i-plus'),
          action('start-github', t('pj.github'), async () => chosen(await NS.projects.githubDialog()), 'i-branch')),
        ready ? agent : envBlock(choice),
        ready && folder ? action('primary start-next', t('start.next'), () => chosen(folder)) : null
      ]);
    }
    draw();
    return { destroy() { active = false; NS.onboardingAdded = null; }, update(evt) {
      if (evt === 'envs') draw();
    } };
  }

  function mountNoGit(root) {
    const mac = /Mac/i.test(navigator.platform || ''), win = /Win/i.test(navigator.platform || '');
    const linux = { 'Debian / Ubuntu': 'sudo apt install git', 'Fedora / RHEL': 'sudo dnf install git',
      'openSUSE': 'sudo zypper install git', 'Arch Linux': 'sudo pacman -S git' };
    const line = h('code', { class: 'cmd', text: win ? 'winget install --id Git.Git -e' : mac ? 'xcode-select --install' : Object.values(linux)[0] });
    const note = h('small', { class: 'start-status', role: 'status' });
    const distro = !mac && !win ? h('label', { class: 'start-row' }, t('git.distro'),
      h('select', { class: 'start-select', onchange: (e) => { line.textContent = linux[e.target.value]; note.textContent = ''; } },
        Object.keys(linux).map((name) => h('option', { text: name })))) : null;
    const check = h('button', { type: 'button', class: 'btn primary start-refresh', text: t('git.recheck'), onclick: async () => {
      check.disabled = true;
      note.textContent = t('start.checking');
      try { await NS.recheckGit(); } finally {
        check.disabled = false;
        if (check.isConnected) note.textContent = t('git.stillMissing');
      }
    } });
    root.append(h('div', { class: 'onb onb1' }, h('div', { class: 'onb-brand' }, NS.appIcon(28), 'Nightshift'),
      h('h1', { text: t('git.title') }), h('p', { class: 'lead', text: t(win ? 'git.win' : 'git.d') }),
      distro, commandRow(line), check, note));
  }

  NS.registry.register({ id: 'onboarding', layout: 'bare', scroll: true, mount: mountOnboarding });
  NS.registry.register({ id: 'nogit', layout: 'bare', scroll: true, mount: mountNoGit });
})();
