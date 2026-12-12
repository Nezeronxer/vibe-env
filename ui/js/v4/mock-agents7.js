// v7 dev-mock: the backend commands of terminal agents (app/src/agentcmds.rs) and ?demo=agents - four agents in two projects.
(function () {
  const T = window.__TAURI__;
  if (!T || !window.__MOCK__) return;
  const changes = [
    { path: 'src/invoices/cursor.py', status: 'M', patch: `@@ -1,5 +1,10 @@
 def encode(page):
     return str(page)
\x20
 def decode(token):
-    return int(token)
+    if not token:
+        return 1
+    page = int(token)
+    if page < 1:
+        raise ValueError("Invalid page")
+    return page
` },
    { path: 'src/invoices/routes.py', status: 'M', patch: `@@ -26,2 +26,2 @@
-    page = int(request.args["page"])
+    page = decode(request.args.get("page"))
     return invoices.list(page)
` },
    { path: 'tests/test_cursor.py', status: '?', patch: `@@ -0,0 +1,10 @@
+from invoices.cursor import decode
+
+
+def test_missing_cursor():
+    assert decode(None) == 1
+    assert decode("") == 1
+
+
+def test_page_number():
+    assert decode("12") == 12
` }
  ];
  const files = changes.map(({ path, status, patch }) => ({ path, status,
    add: (patch.match(/^\+/gm) || []).length, del: (patch.match(/^-/gm) || []).length }));
  function fileDiff({ file }) {
    const change = changes.find(f => f.path === file);
    if (!change) return { text: '', truncated: false };
    const source = change.status === '?' ? '/dev/null' : 'a/' + file;
    return { text: `diff --git a/${file} b/${file}\n--- ${source}\n+++ b/${file}\n${change.patch}`, truncated: false };
  }
  const cmds = {
    agent_worktree: ({ projectId, name }) => ({ path: '/Users/dev/.nightshift/copies/' + projectId + '-term-' + String(name || 'agent').slice(0, 12).replace(/\W+/g, '-'), branch: 'ns/term-' + String(name || 'agent').slice(0, 14).toLowerCase().replace(/[^a-z0-9а-я]+/gi, '-') }),
    agent_worktree_remove: () => null,
    agent_changes: ({ cwd }) => ({ repo: true, branch: /copies/.test(cwd) ? 'ns/term-fix' : 'main', base: 'main', own_worktree: /copies/.test(cwd), files }),
    agent_file_diff: fileDiff,
    agent_revert_file: () => null,
    agent_merge: () => ({ merged: true, sha: 'a1b2c3d' }),
    term_usage: ({ env }) => (env === 'claude' ? { tokens_in: 48210, tokens_out: 6120, usd: null } : env === 'codex' ? { tokens_in: 12890, tokens_out: 2210, usd: null } : { tokens_in: null, tokens_out: null, usd: null }),
    notify_agent: () => null,
  };
  const invoke0 = T.core.invoke;
  T.core.invoke = (cmd, args) => (cmds[cmd] ? Promise.resolve(cmds[cmd](args || {})) : invoke0(cmd, args));
  const q = new URLSearchParams(location.search);
  if (q.get('demo') !== 'agents') return;
  window.addEventListener('ns-ready', () => setTimeout(() => {
    const NS = window.NS;
    const open = (env, cwd, project, title, prompt, branch) => { const f = NS.term.envFields(env, { cwd, title, prompt, branch }); f.project = project; NS.term.open(f); };
    open('claude', '/Users/dev/code/billing-api', 'p1', 'Пагинация в /invoices', 'Сделай курсорную пагинацию в /invoices и тесты');
    open('codex', '/Users/dev/.nightshift/copies/p1-term-tests', 'p1', 'Тесты для payments', 'Покрой тестами payments', 'ns/term-tests-payments');
    open('gemini', '/Users/dev/code/web-site', 'p2', 'Герой на странице цен', '');
    open('opencode', '/Users/dev/code/web-site', 'p2', 'Ревью вёрстки', 'Сделай ревью вёрстки страницы цен');
    setTimeout(() => NS.tabs.focusPane(NS.tabs.state.tabs[0] && NS.tabs.state.tabs[1].focus), 400);
  }, 500));
})();
