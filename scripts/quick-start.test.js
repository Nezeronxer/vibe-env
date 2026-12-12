// Run against the UI dev mock. Pass the Playwright module through NS_PLAYWRIGHT.
// NS_ENGINE=webkit|chromium and NS_EXECUTABLE optionally select a local engine.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const engine = process.env.NS_ENGINE || 'chromium';
const ui = path.resolve(__dirname, '../ui');
const server = http.createServer(async (req, res) => {
  const file = path.resolve(ui, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!file.startsWith(ui + path.sep)) return res.writeHead(403).end();
  if (file.endsWith('favicon.ico')) return res.writeHead(204).end();
  try {
    const data = await fs.readFile(file);
    const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html' };
    res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});

async function test(browser, base) {
  const errors = [];
  async function page(query, platform = 'Win32', width = 960, height = 680) {
    const p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(7500);
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      // The software GPU in headless Chromium reports this when xterm reads a canvas.
      if (m.type() === 'warning' && /GL Driver Message .*GPU stall due to ReadPixels/.test(m.text())) return;
      // xterm yields and reschedules WebGL work when a headless runner misses its idle deadline.
      // Keep that timing visible in CI. Errors, app warnings and other vendor warnings still fail.
      if (m.type() === 'warning' && m.location().url === base + '/vendor/xterm/addon-webgl.js' &&
          /^task queue exceeded allotted deadline by \d+ms$/.test(m.text())) {
        console.warn('xterm WebGL timing', m.text());
        return;
      }
      if (['warning', 'error'].includes(m.type())) errors.push(m.text());
    });
    await p.addInitScript(os => {
      Object.defineProperty(navigator, 'platform', { value: os });
      // Capture the native drop listener as the dev mock is installed.
      let tauri;
      Object.defineProperty(window, '__TAURI__', {
        get: () => tauri,
        set(value) {
          tauri = value;
          const listen = value.event.listen;
          value.event.listen = (name, fn) => {
            if (name === 'tauri://drag-drop') window.dropFolder = path => fn({ payload: { paths: [path] } });
            return listen(name, fn);
          };
        }
      });
    }, platform);
    await p.goto(base + '/index.html?log=1&' + query);
    await p.waitForSelector('.onb, .rail7-new');
    assert.match(await p.title(), /Nightshift/);
    assert.ok((await p.locator('body').innerText()).length > 24);
    return p;
  }
  for (const [platform, command] of [['Win32', 'winget'], ['MacIntel', 'xcode-select'], ['Linux x86_64', 'apt']]) {
    const p = await page('scenario=nogit', platform);
    assert.ok((await p.locator('.cmd').innerText()).includes(command));
    if (platform.startsWith('Linux')) {
      for (const [distro, tool] of [['Arch Linux', 'pacman'], ['openSUSE', 'zypper'], ['Fedora / RHEL', 'dnf']]) {
        await p.selectOption('.start-select', distro);
        assert.ok((await p.innerText('.cmd')).includes(tool));
      }
    }
    const line = await p.innerText('.cmd');
    await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => { window.copied = text; } }
    }));
    await p.click('.start-copy');
    assert.equal(await p.evaluate(() => window.copied), line);
    await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('clipboard disabled')); });
    await p.click('.start-copy');
    assert.equal(await p.evaluate(() => getSelection().toString()), line);
    await p.click('.start-refresh');
    await p.waitForSelector('.start-refresh:enabled');
    assert.ok((await p.innerText('.start-status')).includes('Git'));
    assert.equal(await p.innerText('.cmd'), line);
    await p.close();
  }
  console.log('PASS missing Git instructions on Windows, macOS and Linux');
  const win = await page('scenario=empty&lang=en');
  await win.click('.start-create');
  assert.ok(await win.evaluate(() => document.activeElement.matches('.pj-name')));
  for (const name of ['CON', 'Nul.txt', 'App?', 'test.', 'a:b', 'COM1']) {
    await win.fill('.pj-name', name);
    assert.ok(await win.isDisabled('#dlg .primary'));
    assert.match(await win.innerText('.pj-err'), /Windows/);
  }
  await win.fill('.pj-name', 'Console UI');
  assert.ok(await win.isEnabled('#dlg .primary'));
  await win.close();
  console.log('PASS Windows folder names and initial focus');
  const mac = await page('scenario=empty&lang=ru', 'MacIntel');
  await mac.click('.start-create');
  await mac.keyboard.press('Escape');
  await mac.evaluate(() => { window.__TAURI__.dialog.open = async () => null; });
  await mac.click('.start-open');
  assert.equal(await mac.evaluate(() => NS.projects.current()), null);
  await mac.evaluate(() => window.dropFolder('/Users/dev/Мои проекты/Новое приложение'));
  await mac.waitForSelector('.newchat-empty');
  assert.match(await mac.innerText('.newchat-empty .pj-btn'), /Новое приложение/);
  await mac.click('.rail7-new');
  await mac.fill('.l7-task', 'Добавь тест');
  await mac.evaluate(() => {
    const invoke = window.__TAURI__.core.invoke;
    window.worktrees = 0;
    window.__TAURI__.core.invoke = async (cmd, args) => {
      if (cmd === 'agent_worktree') {
        window.worktrees++;
        await new Promise(resolve => { window.ready = resolve; });
      }
      return invoke(cmd, args);
    };
  });
  await mac.press('.l7-task', 'Meta+Enter');
  await mac.waitForSelector('.l7-go:disabled');
  await mac.keyboard.press('Meta+Enter');
  await mac.keyboard.press('Escape');
  assert.equal(await mac.isVisible('.launch7'), true);
  assert.equal(await mac.evaluate(() => window.worktrees), 1);
  await mac.evaluate(() => window.ready());
  await mac.waitForSelector('.t-pane');
  assert.equal(await mac.evaluate(() => window.worktrees), 1);
  await mac.click('.rail7-new');
  assert.equal(await mac.inputValue('.l7-task'), '');
  await mac.close();
  console.log('PASS cancel, drop a Unicode path, macOS shortcut, single launch and draft clearing');
  for (const [method, name] of [['open', 'new-project'], ['create', 'Example'], ['github', 'hello']]) {
    const p = await page('scenario=empty&lang=en', 'Linux x86_64', 500, 640);
    assert.equal(await p.locator('#bar').isVisible(), false);
    await p.selectOption('.start-agent select', 'codex');
    await p.click('.start-' + method);
    if (method === 'create') {
      assert.ok(await p.evaluate(() => document.activeElement.matches('.pj-name')));
      await p.fill('.pj-name', '../bad');
      assert.ok(await p.isDisabled('#dlg .primary'));
      await p.fill('.pj-name', name);
      await p.press('.pj-name', 'Enter');
    }
    if (method === 'github') {
      await p.fill('.ghc input', 'https://github.com/dev/hello.git');
      await p.click('.ghc .primary');
    }
    await p.waitForSelector('.newchat-empty');
    assert.equal(await p.evaluate(() => NS.tabs.active.env), 'codex');
    assert.equal(await p.evaluate(() => NS.store.project(NS.projects.current()).name), name);
    assert.equal(await p.evaluate(() => NS.storage.get('ns.lastProject') === NS.projects.current()), true);
    await p.fill('.composer textarea', 'Keep this text');
    await p.locator('.examples .ex').first().click();
    assert.match(await p.inputValue('.composer textarea'), /Keep this text/);
    if (method === 'create') {
      await p.setViewportSize({ width: 390, height: 560 });
      assert.equal(await p.isVisible('.rail7'), false);
      assert.ok((await p.locator('.ws7-main').boundingBox()).width > 360);
      await p.click('.t8-agents');
      await p.waitForSelector('.rail7-new');
      await p.keyboard.press('Escape');
      assert.equal(await p.isVisible('.rail7'), false);
      assert.equal(await p.evaluate(() => document.activeElement.matches('.t8-agents')), true);
      await p.click('.t8-agents');
      await p.click('.rail7-new');
      await p.waitForSelector('.l7-task');
      await p.keyboard.press('Escape');
      assert.equal(await p.isVisible('.rail7'), false);
      await p.click('.t8-agents');
      await p.locator('.rail7-list .tab').first().click();
      assert.equal(await p.getAttribute('.t8-agents', 'aria-expanded'), 'false');
      await p.click('.t8-agents');
      await p.setViewportSize({ width: 960, height: 680 });
      await p.waitForSelector('.ws7-body:not([inert])');
      assert.equal(await p.isVisible('.t8-agents'), false);
      assert.ok(await p.isVisible('.rail7'));
      assert.match(await p.inputValue('.composer textarea'), /Keep this text/);
      console.log('PASS narrow workspace, keyboard, switching and resizing with a draft');
    }
    await p.close();
    console.log('PASS first project via ' + method);
  }
  for (const mode of ['none', 'login']) {
    const p = await page('scenario=empty&envs=' + mode + '&lang=ru');
    await p.click('.start-open');
    await p.selectOption('.onb-env select', 'codex');
    assert.equal(await p.isVisible('.start-copy'), mode === 'none');
    await p.click('.onb-env .primary');
    await p.click('.start-refresh');
    await p.waitForSelector('.start-status:not(:empty)');
    assert.match(await p.innerText('.start-status'), mode === 'none' ? /не найден/ : /вход/);
    assert.equal(await p.inputValue('.onb-env select'), 'codex');
    await p.evaluate(() => {
      const invoke = window.__TAURI__.core.invoke;
      window.__TAURI__.core.invoke = (cmd, args) => cmd === 'recheck_envs'
        ? Promise.resolve([{ id: 'codex', name: 'Codex', installed: true }]) : invoke(cmd, args);
    });
    await p.click('.start-refresh');
    await p.click('.start-next');
    await p.waitForSelector('.newchat-empty');
    assert.equal(await p.evaluate(() => NS.tabs.active.env), 'codex');
    assert.match(await p.innerText('.newchat-empty .pj-btn'), /new-project/);
    await p.close();
    console.log('PASS project retained through ' + mode);
  }
  const p = await page('lang=ru&env=claude&chat=new&theme=dark', 'Win32', 880, 560);
  await p.click('.rail7-proj .pj-btn');
  await p.click('.rail7-proj .mrow:has-text("web-site")');
  assert.match(await p.innerText('.newchat-empty .pj-btn'), /web-site/);
  await p.click('.rail7-new');
  assert.equal(await p.inputValue('.l7-proj'), 'p2');
  assert.equal(await p.evaluate(() => document.activeElement.matches('.l7-task')), true);
  await p.fill('.l7-task', 'Keep');
  await p.locator('.l7-tpl button').first().click();
  assert.match(await p.inputValue('.l7-task'), /^Keep\n/);
  await p.keyboard.press('Escape');
  await p.click('.rail7-new');
  assert.match(await p.inputValue('.l7-task'), /^Keep/);
  await p.selectOption('.l7-proj', 'p1');
  assert.equal(await p.inputValue('.l7-task'), '');
  await p.selectOption('.l7-proj', 'p2');
  assert.match(await p.inputValue('.l7-task'), /^Keep/);
  await p.click('.l7-advanced summary');
  await p.selectOption('.l7-envs', 'codex');
  for (const [width, height] of [[960, 680], [650, 480], [390, 560]]) {
    await p.setViewportSize({ width, height });
    const rect = await p.locator('.l7-go').boundingBox();
    assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= height && rect.x + rect.width <= width);
  }
  await p.evaluate(() => {
    const invoke = window.__TAURI__.core.invoke;
    window.runs = 0;
    window.__TAURI__.core.invoke = async (cmd, args) => {
      if (cmd === 'agent_worktree' && ++window.runs === 1) throw Error('test failure');
      if (cmd === 'term_attach') window.finishAgent = () => args.channel.onmessage({ exit: 0 });
      return invoke(cmd, args);
    };
  });
  await p.click('.l7-go');
  await p.waitForSelector('.l7-error');
  assert.match(await p.inputValue('.l7-task'), /^Keep/);
  await p.press('.l7-task', 'Control+Enter');
  await p.waitForSelector('.t-pane');
  assert.deepEqual(await p.evaluate(() => [window.runs, NS.tabs.active.project, NS.tabs.active.env]), [2, 'p2', 'codex']);
  assert.match(await p.evaluate(() => NS.tabs.active.branch), /^ns\//);
  await p.setViewportSize({ width: 960, height: 680 });
  await p.evaluate(() => {
    const invoke = window.__TAURI__.core.invoke;
    let listFailed = false, diffFailed = false;
    window.__TAURI__.core.invoke = async (cmd, args) => {
      if (cmd === 'agent_changes' && !listFailed) { listFailed = true; throw Error('cannot read changes'); }
      if (cmd === 'agent_changes' && window.limitList) {
        return { ...await invoke(cmd, args), truncated: true, base: 'a-very-long-branch-name-'.repeat(4) };
      }
      if (cmd === 'agent_merge' || cmd === 'agent_revert_file') window.changedFiles = true;
      if (cmd === 'agent_file_diff') {
        if (args.file.endsWith('/cursor.py')) return new Promise(resolve => { window.finishDiff = () => resolve('stale'); });
        if (args.file.startsWith('tests/') && !diffFailed) { diffFailed = true; throw Error('cannot read diff'); }
        return { text: '+' + args.file };
      }
      return invoke(cmd, args);
    };
  });
  await p.click('.chg7-toggle');
  await p.waitForSelector('.chg7-list .chg7-retry');
  assert.equal(await p.getByRole('button', { name: 'Закрыть панель изменений' }).count(), 1);
  await p.click('.chg7-list .chg7-retry');
  await p.waitForFunction(() => !!window.finishDiff);
  const secondFile = p.locator('.chg7-f').nth(1);
  await secondFile.press('Enter');
  await p.waitForSelector('.chg7-pre');
  await p.evaluate(() => window.finishDiff());
  assert.match(await p.innerText('.chg7-pre'), /routes\.py/);
  await secondFile.press('ArrowDown');
  await p.click('.chg7-diff .chg7-retry');
  assert.match(await p.innerText('.chg7-pre'), /test_cursor\.py/);
  await p.evaluate(() => { window.limitList = true; });
  await p.click('.chg7-refresh');
  await p.waitForSelector('.chg7-cut');
  assert.match(await p.innerText('.chg7-pre'), /test_cursor\.py/);
  assert.equal(await p.locator('.chg7-h').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await p.click('.chg7-h .primary');
  assert.match(await p.innerText('#dlg p'), /все изменения из копии/);
  assert.equal(await p.locator('#dlg').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await p.keyboard.press('Escape');
  await p.locator('.chg7-row .pt').last().click();
  assert.match(await p.innerText('#dlg p'), /удалит/);
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => !!window.changedFiles), false);
  console.log('PASS refresh keeps selection, partial list warning and cancelling merge or revert');
  await p.press('.chg7-close', 'Escape');
  assert.equal(await p.isVisible('.chg7'), false);
  assert.equal(await p.evaluate(() => document.activeElement.matches('.chg7-toggle')), true);
  console.log('PASS Changes retries, out-of-order file replies and keyboard navigation');
  await p.waitForFunction(() => !!window.finishAgent);
  await p.evaluate(() => window.finishAgent());
  await p.waitForSelector('.t-dead-review.primary');
  await p.setViewportSize({ width: 390, height: 560 });
  const output = await p.locator('.t-host').boundingBox();
  const review = await p.locator('.t-dead-review').boundingBox();
  assert.ok(output.height > 100 && output.y + output.height <= review.y);
  await p.click('.t-dead-review');
  await p.waitForSelector('.chg7-f');
  assert.equal(await p.isVisible('.t-dead'), false);
  await p.click('.chg7-close');
  assert.ok(await p.evaluate(() => document.activeElement.matches('.t-dead-review')));
  console.log('PASS completed copy, visible terminal output and direct review with focus return');
  await p.close();
  const lib = await page('lang=ru&env=claude&chat=new&theme=light', 'MacIntel');
  await lib.waitForFunction(() => document.querySelector('.rail7-brand .ns-icon')?.naturalWidth > 0);
  await lib.evaluate(() => {
    NS.projects.choose('p1');
    window.originalProjects = NS.store.s.projects.map(p => p.id);
    for (let i = 0; i < 10; i++) NS.store.s.projects.push({ name: 'Проект ' + i, path: 'C:/Work/Группа ' + i, id: 'item-' + i, base_branch: 'main' });
    const slow = NS.store.loadRepo;
    window.repoCalls = 0;
    NS.store.loadRepo = id => {
      if (id !== 'item-2') return slow(id);
      window.repoCalls++;
      return new Promise(resolve => { window.finishRepo = () => resolve({current_branch: 'test'}); });
    };
  });
  const pin = '.rail7-proj .pj-pin[data-id="p2"]';
  await lib.click('.rail7-proj .pj-btn');
  await lib.click(pin);
  assert.equal(await lib.getAttribute(pin, 'aria-pressed'), 'true');
  assert.equal(await lib.evaluate(() => NS.projects.current()), 'p1');
  assert.equal(await lib.locator('.rail7-proj .pj-pin').first().getAttribute('data-id'), 'p2');
  await lib.fill('.rail7-proj .pj-search', 'проект C:\\work 2');
  await lib.evaluate(() => window.finishRepo());
  await lib.waitForSelector('.rail7-proj .pj-entry .mrow:has-text("test")');
  assert.equal(await lib.evaluate(() => window.repoCalls), 1);
  assert.equal(await lib.evaluate(() => document.activeElement.matches('.pj-search')), true);
  assert.equal(await lib.locator('.rail7-proj .pj-entry').count(), 1);
  await lib.press('.rail7-proj .pj-search', 'Escape');
  assert.equal(await lib.inputValue('.rail7-proj .pj-search'), '');
  await lib.press('.rail7-proj .pj-search', 'Escape');
  await lib.click('.newchat-empty .pj-btn');
  for (const [width, height] of [[960, 680], [670, 490], [390, 560]]) {
    await lib.setViewportSize({ width, height });
    await lib.waitForFunction(() => {
      const bottom = selector => document.querySelector(selector).getBoundingClientRect().bottom;
      return bottom('.newchat-empty .pj-pop .mm-foot') <= bottom('.newchat-empty .pj-pop') + 1 &&
        bottom('.newchat-empty .pj-pop') <= Math.min(innerHeight, document.querySelector('.newchat-empty').closest('.pane').getBoundingClientRect().bottom);
    });
  }
  await lib.setViewportSize({ width: 960, height: 680 });
  await lib.fill('.newchat-empty .pj-search', 'web-site');
  await lib.press('.newchat-empty .pj-search', 'Enter');
  assert.equal(await lib.evaluate(() => NS.projects.current()), 'p2');
  assert.deepEqual(await lib.evaluate(() => NS.store.s.projects.slice(0, originalProjects.length).map(p => p.id)), await lib.evaluate(() => originalProjects));
  await lib.reload();
  await lib.click('.rail7-new');
  assert.equal(await lib.locator('.l7-proj option').nth(1).getAttribute('value'), 'p2');
  console.log('PASS new logo, pinned projects, project search, delayed branch info and menu size');
  const prompt = 'Проверь отчёт\n<details>Тест</details> и файлы с пробелами';
  await lib.selectOption('.l7-proj', 'p1');
  await lib.click('.l7-library');
  assert.ok(await lib.isDisabled('.l7-save'));
  await lib.fill('.l7-task', prompt);
  await lib.click('.l7-save');
  assert.ok(await lib.isDisabled('.l7-save'));
  assert.equal(await lib.locator('.l7-reuse').count(), 1);
  await lib.selectOption('.l7-proj', 'p2');
  assert.equal(await lib.locator('.l7-reuse').count(), 0);
  assert.equal(await lib.inputValue('.l7-task'), '');
  await lib.selectOption('.l7-proj', 'p1');
  assert.equal(await lib.inputValue('.l7-task'), prompt);
  await lib.click('.l7-remove');
  assert.equal(await lib.locator('.l7-reuse').count(), 0);
  await lib.click('.l7-undo');
  assert.equal(await lib.locator('.l7-reuse').count(), 1);
  await lib.fill('.l7-task', 'Новый черновик');
  await lib.click('.l7-reuse');
  assert.equal(await lib.inputValue('.l7-task'), 'Новый черновик\n' + prompt);
  assert.equal(await lib.locator('.t-pane').count(), 0);
  await lib.click('.l7-library');
  await lib.keyboard.press('Escape');
  assert.equal(await lib.isVisible('.l7-shelf'), false);
  assert.equal(await lib.isVisible('.launch7'), true);
  await lib.keyboard.press('Escape');
  await lib.reload();
  await lib.click('.rail7-new');
  await lib.selectOption('.l7-proj', 'p1');
  await lib.click('.l7-library');
  await lib.click('.l7-reuse');
  assert.equal(await lib.inputValue('.l7-task'), prompt);
  console.log('PASS saved templates, project isolation, undo, drafts, keyboard and persistence');
  await lib.fill('.l7-task', 'Задача без сохранения');
  // Exercise the transparent window's DOM terminal as well as the default WebGL mode.
  await lib.evaluate(() => NS.settingsV4.setLook({ glass: 30 }));
  assert.ok(await lib.evaluate(() => document.documentElement.hasAttribute('data-glass')));
  await lib.click('.l7-go');
  await lib.waitForSelector('.t-pane .t-host .xterm');
  await lib.click('.rail7-new');
  await lib.selectOption('.l7-proj', 'p1');
  await lib.click('.l7-library');
  assert.equal(await lib.locator('.l7-reuse').count(), 2);
  assert.match(await lib.locator('.l7-reuse').last().innerText(), /без сохранения/);
  await lib.selectOption('.l7-proj', 'p2');
  assert.equal(await lib.locator('.l7-reuse').count(), 0);
  await lib.keyboard.press('Escape');
  await lib.keyboard.press('Escape');
  await lib.click('.t-pane .t-head .pt-x');
  await lib.waitForSelector('#dlg[open], :root:not(:has(.t-pane))');
  if (await lib.isVisible('#dlg')) await lib.click('#dlg .primary');
  await lib.waitForSelector('.t-pane', { state: 'detached' });
  // Closing a tab preserves the history for this window. A reload clears it.
  await lib.click('.rail7-new');
  await lib.selectOption('.l7-proj', 'p1');
  await lib.click('.l7-library');
  assert.equal(await lib.locator('.l7-reuse').count(), 2);
  await lib.reload();
  await lib.click('.rail7-new');
  await lib.selectOption('.l7-proj', 'p1');
  await lib.click('.l7-library');
  assert.equal(await lib.locator('.l7-reuse').count(), 1);
  await lib.evaluate(() => {
    localStorage.setItem('ns.prompts.v1.p2', JSON.stringify(Array.from({ length: 20 }, (_, i) => 'Шаблон ' + i)));
    for (let i = 0; i < 10; i++) NS.prompts.remember('p2', 'Задача ' + i);
    NS.prompts.remember('p2', 'Задача 4');
  });
  await lib.selectOption('.l7-proj', 'p2');
  await lib.fill('.l7-task', 'Новый шаблон');
  const entries = lib.locator('.l7-reuse');
  assert.equal(await entries.count(), 28);
  assert.equal(await entries.nth(20).innerText(), 'Задача 4');
  assert.equal(await entries.last().innerText(), 'Задача 2');
  assert.ok(await lib.isDisabled('.l7-save'));
  assert.match(await lib.innerText('.l7-info'), /20 шаблонов/);
  await lib.locator('.l7-remove').nth(3).click();
  assert.ok(await lib.isEnabled('.l7-save'));
  await lib.fill('.l7-task', 'Новый текст');
  await lib.click('.l7-undo');
  assert.equal(await entries.nth(3).innerText(), 'Шаблон 3');
  assert.ok(await lib.isDisabled('.l7-save'));
  assert.equal(await lib.inputValue('.l7-task'), 'Новый текст');
  await lib.selectOption('.l7-proj', 'p1');
  await lib.evaluate(() => localStorage.setItem('ns.prompts.v1.p2', '[null]'));
  await lib.selectOption('.l7-proj', 'p2');
  assert.ok(await lib.isDisabled('.l7-save'));
  assert.match(await lib.innerText('.l7-actions [role=status]'), /Не удалось/);
  assert.equal(await lib.evaluate(() => localStorage.getItem('ns.prompts.v1.p2')), '[null]');
  assert.equal(await entries.count(), 8);
  await lib.selectOption('.l7-proj', 'p1');
  console.log('PASS template and history limits, duplicate tasks, undo position and damaged storage');
  await lib.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('ns.prompts.')) throw Error('quota');
      original.call(this, key, value);
    };
  });
  await lib.fill('.l7-task', 'Другая задача');
  await lib.click('.l7-save');
  assert.match(await lib.locator('.l7-actions [role=status]').innerText(), /Не удалось/);
  assert.equal(await lib.inputValue('.l7-task'), 'Другая задача');
  assert.equal(await lib.locator('.l7-reuse').count(), 1);
  await lib.close();
  console.log('PASS temporary task history and failed template storage preserve the draft');

  const files = await page('lang=en&env=claude&chat=new&theme=dark', 'MacIntel');
  await files.click('.rail7-new');
  await files.selectOption('.l7-proj', 'p1');
  await files.fill('.l7-task', 'Check the review panel');
  await files.click('.l7-go');
  await files.waitForSelector('.t-pane');
  await files.evaluate(() => {
    const invoke = __TAURI__.core.invoke;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.diffCopy = text; } } });
    window.diffData = path => '--- ' + path + '\n+++ ' + path + '\n+<b>literal</b> ' + 'x'.repeat(240) + '\n';
    __TAURI__.core.invoke = async (cmd, args) => {
      if (cmd === 'agent_file_diff') {
        if (window.slowFile) await new Promise(resolve => { window.reply = resolve; });
        return { text: window.noText ? '' : diffData(args.file), truncated: !!window.partial };
      }
      if (cmd === 'agent_merge' || cmd === 'agent_revert_file') window.changed = true;
      return invoke(cmd, args);
    };
  });
  await files.click('.chg7-toggle');
  await files.waitForSelector('.chg7-pre');
  await files.press('.chg7-pre', 'Meta+f');
  assert.equal(await files.evaluate(() => document.activeElement.matches('.chg7-filter')), true);
  await files.fill('.chg7-filter', 'SRC\\invoices routes');
  await files.waitForSelector('.chg7-pre:has-text("routes.py")');
  assert.equal(await files.locator('.chg7-f').count(), 1);
  assert.equal(await files.innerText('.chg7-count'), '1 / 3');
  assert.equal(await files.locator('.chg7-pre b').count(), 0);
  await files.press('.chg7-filter', 'ArrowDown');
  assert.equal(await files.evaluate(() => document.activeElement.matches('.chg7-f.on')), true);
  await files.click('.chg7-h .primary');
  assert.match(await files.innerText('#dlg p'), /including hidden files/);
  await files.keyboard.press('Escape');
  await files.click('.chg7-refresh');
  await files.waitForSelector('.chg7-pre:has-text("routes.py")');
  assert.equal(await files.locator('.chg7-f').count(), 1);
  assert.equal(await files.evaluate(() => !!window.changed), false);
  console.log('PASS path search, refresh, keyboard and unfiltered merge warning');
  await files.setViewportSize({width: 390, height: 560});
  const overflows = () => files.locator('.chg7-diff').evaluate(el => el.scrollWidth > el.clientWidth);
  assert.equal(await overflows(), false);
  await files.click('.chg7-wrap');
  assert.equal(await overflows(), true);
  await files.click('.chg7-copy');
  assert.equal(await files.evaluate(() => window.diffCopy === window.diffData('src/invoices/routes.py')), true);
  await files.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); });
  await files.click('.chg7-copy');
  assert.match(await files.evaluate(() => getSelection().toString()), /<b>literal<\/b>/);
  await files.click('.chg7-reset');
  await files.click('.chg7-close');
  await files.click('.chg7-toggle');
  await files.waitForSelector('.chg7-pre');
  assert.equal(await files.getAttribute('.chg7-wrap', 'aria-pressed'), 'false');
  await files.click('.chg7-wrap');
  assert.equal(await overflows(), false);
  console.log('PASS wrap preference, exact diff copy, denied clipboard and narrow layout');
  await files.evaluate(() => { window.slowFile = true; });
  await files.fill('.chg7-filter', 'tests');
  await files.waitForFunction(() => !!window.reply);
  await files.fill('.chg7-filter', 'missing');
  await files.evaluate(() => { window.slowFile = false; window.partial = true; window.reply(); });
  await files.waitForSelector('.chg7-list:has-text("No matching files")');
  assert.equal(await files.isVisible('.chg7-tools'), false);
  assert.equal(await files.locator('.chg7-pre').count(), 0);
  await files.press('.chg7-filter', 'Escape');
  await files.waitForSelector('.chg7-pre');
  assert.match(await files.innerText('.chg7-copy'), /visible part/);
  assert.equal(await files.locator('.chg7-f').count(), 3);
  await files.evaluate(() => { window.partial = false; window.noText = true; });
  await files.click('.chg7-refresh');
  await files.waitForSelector('.chg7-diff:has-text("no text changes")');
  assert.equal(await files.isVisible('.chg7-tools'), false);
  await files.evaluate(() => {
    window.noText = false;
    const invoke = __TAURI__.core.invoke;
    __TAURI__.core.invoke = (cmd, args) => cmd === 'agent_changes' ? Promise.resolve({
      repo: true, files: Array.from({ length: 120 }, (_, i) => ({ status: 'M', path: 'src/module-' + i + '.ts' }))
    }) : invoke(cmd, args);
  });
  await files.click('.chg7-refresh');
  await files.waitForSelector('.chg7-pre:has-text("module-0.ts")');
  await files.fill('.chg7-filter', 'module-119.ts');
  await files.waitForSelector('.chg7-pre:has-text("module-119.ts")');
  await files.press('.chg7-filter', 'Escape');
  assert.equal(await files.locator('.chg7-f').count(), 120);
  assert.ok(await files.evaluate(() => {
    const row = document.querySelector('.chg7-f.on').getBoundingClientRect();
    const area = document.querySelector('.chg7-list').getBoundingClientRect();
    return row.top >= area.top - 1 && row.bottom <= area.bottom + 1;
  }));
  console.log('PASS clearing a search keeps the selected file in view in a long list');
  await files.close();
  console.log('PASS stale reply after filtering, clear, partial and empty diffs');
  for (const kind of ['older', 'new']) {
    const about = await page('lang=en&update=' + kind + '&env=claude&chat=new');
    if (kind === 'new') await about.click('.appupd6 .linkb');
    await about.evaluate(() => NS.about.open());
    await about.waitForSelector('#about-check');
    await about.click('#about-check');
    await about.waitForSelector('#about-check:enabled');
    assert.equal(await about.locator('.appupd6').count(), 0);
    assert.equal(await about.locator('#about-updates button').count(), kind === 'new' ? 2 : 1);
    assert.ok((await about.innerText('#about-updates')).includes(kind === 'new' ? '2.1.0' : '1.9.9'));
    assert.ok((await about.innerText('.about-ver')).includes(require('../app/tauri.conf.json').version));
    if (kind === 'older') {
      await about.setViewportSize({ width: 345, height: 525 });
      await about.evaluate(() => {
        const invoke = __TAURI__.core.invoke;
        window.report = 'C:\\Users\\Test\\' + 'Long directory '.repeat(5) + '\\отчёт.zip';
        __TAURI__.core.invoke = (cmd, args) => cmd === 'diag_collect' ? Promise.resolve(window.report) : invoke(cmd, args);
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
          writeText: async text => { if (window.deny) throw Error('denied'); window.copied = text; }
        } });
      });
      await about.click('#about-diag-go');
      await about.click('#about-copy-path');
      assert.equal(await about.evaluate(() => window.copied === window.report), true);
      assert.equal(await about.evaluate(() => [...document.querySelectorAll('.about6, #about-diag, .about-path')]
        .every(el => el.scrollWidth <= el.clientWidth + 1)), true);
      await about.evaluate(() => { window.deny = true; });
      await about.click('#about-copy-path');
      assert.equal(await about.evaluate(() => getSelection().toString() === window.report), true);
      console.log('PASS report location, long Windows paths, copy and manual fallback in a small window');
    }
    await about.close();
  }
  console.log('PASS older releases are ignored and a dismissed update stays available in About');
  assert.deepEqual(errors, []);
  console.log('PASS project, draft, narrow launcher, retry and keyboard start, no unexpected console messages');
}
(async () => {
  const browser = await require(process.env.NS_PLAYWRIGHT || 'playwright')[engine].launch({ executablePath: process.env.NS_EXECUTABLE || undefined });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    await test(browser, 'http://127.0.0.1:' + server.address().port);
  } finally { server.close(); await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
