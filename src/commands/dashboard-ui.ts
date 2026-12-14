/**
 * Single-page HTML UI for `memo-architect dashboard`.
 *
 * Self-contained (no external CDN, no build step) so it works offline and in
 * any installed `@memoarchitect/architect` package. Mutating API calls carry
 * the per-session CSRF token injected into the page by the local server.
 */
export function renderDashboardHtml(token: string): string {
    const safeToken = JSON.stringify(token);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MEMO Architect — Launcher Dashboard</title>
<style>
  :root {
    --bg: #f8fafc;
    --surface: #ffffff;
    --border: #e2e8f0;
    --border-hover: #0d9488;
    --text: #0f172a;
    --muted: #475569;
    --subtle: #64748b;
    --accent: #0d9488;
    --accent-dark: #0f766e;
    --accent-soft: #f0fdfa;
    --danger: #dc2626;
    --danger-soft: #fef2f2;
    --warn: #b45309;
    --warn-soft: #fffbeb;
    --ok: #15803d;
    --ok-soft: #f0fdf4;
    --radius: 12px;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font: 14px/1.5 Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: var(--text);
    background: var(--bg);
  }
  header {
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    padding: 18px 24px;
  }
  .header-inner {
    max-width: 1040px;
    margin: 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .brand-kicker {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent-dark);
  }
  .brand h1 {
    margin: 0;
    font-size: 22px;
    line-height: 1.2;
  }
  .brand-path {
    font-family: var(--mono);
    font-size: 12px;
    color: var(--subtle);
    word-break: break-all;
  }
  .meta-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
    background: var(--bg);
    border: 1px solid var(--border);
    color: var(--muted);
  }
  .pill code { font-family: var(--mono); font-size: 11px; color: var(--text); }
  .pill.running { background: var(--ok-soft); border-color: #bbf7d0; color: var(--ok); }
  .pill.starting { background: var(--warn-soft); border-color: #fde68a; color: var(--warn); }
  .pill.error { background: var(--danger-soft); border-color: #fecaca; color: var(--danger); }
  main {
    max-width: 1040px;
    margin: 0 auto;
    padding: 28px 24px 56px;
    display: flex;
    flex-direction: column;
    gap: 28px;
  }
  section h2 {
    margin: 0 0 12px;
    font-size: 15px;
    font-weight: 700;
    color: var(--text);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 14px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    transition: border-color 0.15s ease;
  }
  .card:hover { border-color: #cbd5e1; }
  .card.active { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(13,148,136,0.12); }
  .card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }
  .card-title { font-size: 16px; font-weight: 700; margin: 0; }
  .card-cmd { font-family: var(--mono); font-size: 11px; color: var(--subtle); }
  .card-desc { margin: 0; color: var(--muted); font-size: 13px; flex: 1; }
  .card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }
  button, a.btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 7px 13px;
    border-radius: 8px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
  button:hover:not(:disabled), a.btn:hover { border-color: var(--border-hover); color: var(--accent-dark); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.primary, a.btn.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  button.primary:hover:not(:disabled), a.btn.primary:hover {
    background: var(--accent-dark);
    border-color: var(--accent-dark);
    color: #fff;
  }
  button.danger {
    color: var(--danger);
    border-color: #fecaca;
    background: var(--danger-soft);
  }
  button.danger:hover:not(:disabled) { border-color: var(--danger); color: var(--danger); }
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 18px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  select, input[type="text"] {
    font: inherit;
    font-size: 13px;
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    min-width: 200px;
  }
  input[type="text"].mono { font-family: var(--mono); }
  .session-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .session-item {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px 14px;
    background: var(--bg);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .session-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .session-info { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .session-label { font-weight: 700; }
  .session-url { font-family: var(--mono); font-size: 12px; color: var(--accent-dark); text-decoration: none; }
  .session-url:hover { text-decoration: underline; }
  pre.log-box {
    margin: 0;
    padding: 10px 12px;
    border-radius: 8px;
    background: #0f172a;
    color: #e2e8f0;
    font-family: var(--mono);
    font-size: 11.5px;
    line-height: 1.45;
    max-height: 220px;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .hint { font-size: 12px; color: var(--subtle); margin: 4px 0 0; }
  .error-banner {
    padding: 10px 14px;
    border-radius: 8px;
    background: var(--danger-soft);
    border: 1px solid #fecaca;
    color: var(--danger);
    font-size: 13px;
    display: none;
  }
  .error-banner.visible { display: block; }
  .empty { color: var(--subtle); font-size: 13px; margin: 0; }
</style>
</head>
<body>
<header>
  <div class="header-inner">
    <div class="brand">
      <span class="brand-kicker">MEMO Architect · Launcher Dashboard</span>
      <h1 id="project-name">Loading project…</h1>
      <span class="brand-path" id="project-path"></span>
    </div>
    <div class="meta-pills" id="meta-pills"></div>
  </div>
</header>

<main>
  <div id="error-banner" class="error-banner" role="alert"></div>

  <section>
    <h2>Launch a view or workspace</h2>
    <div class="grid" id="launch-grid"></div>
  </section>

  <section>
    <h2>Open at a Git SHA, tag, or branch (read-only)</h2>
    <div class="panel">
      <div class="row">
        <select id="git-ref-select" aria-label="Choose a git ref">
          <option value="">Select a recent commit, tag, or branch…</option>
        </select>
        <input id="git-ref-input" class="mono" type="text" placeholder="Or type any SHA, tag, or branch" aria-label="Git ref or SHA">
        <button id="launch-ref-btn" class="primary">Launch read-only at ref</button>
      </div>
      <p class="hint" id="git-hint">Opens a separate read-only Architect instance at that commit without touching your working tree.</p>
    </div>
  </section>

  <section>
    <h2>
      <span>Running &amp; recent sessions</span>
      <button id="refresh-btn" type="button">Refresh</button>
    </h2>
    <div class="panel">
      <div class="session-list" id="session-list">
        <p class="empty">No sessions launched yet.</p>
      </div>
    </div>
  </section>

  <section>
    <h2>Validate &amp; export static bundles</h2>
    <div class="panel" style="display:flex;flex-direction:column;gap:14px;">
      <div class="row">
        <button id="action-validate" type="button">Run validation</button>
        <input id="build-output-dir" class="mono" type="text" value="_site" placeholder="Output folder" aria-label="Output folder">
        <button id="action-build-site" type="button">Build combined site (Architect + Viewer)</button>
        <button id="action-build-architect" type="button">Build static Architect</button>
        <button id="action-build-viewer" type="button">Export static Viewer</button>
      </div>
      <p class="hint">Combined site writes <code>architect/</code>, <code>viewer/</code>, and an <code>index.html</code> launcher page into the chosen folder.</p>
      <div id="action-output-wrap" style="display:none;">
        <div class="row" style="justify-content:space-between;margin-bottom:6px;">
          <strong id="action-output-title"></strong>
          <span class="pill" id="action-output-status"></span>
        </div>
        <pre class="log-box" id="action-output-log"></pre>
      </div>
    </div>
  </section>
</main>

<script>
const TOKEN = ${safeToken};
let state = { project: null, sessions: [] };
const openLogs = new Set();

function showError(msg) {
  const el = document.getElementById('error-banner');
  if (!msg) { el.classList.remove('visible'); el.textContent = ''; return; }
  el.textContent = msg;
  el.classList.add('visible');
}

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(method !== 'GET' ? { 'X-Dashboard-Token': TOKEN } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
  return data;
}

const PRIMARY_CARDS = [
  {
    kind: 'dev',
    title: 'Architect (Dev)',
    cmd: 'memo-architect dev',
    desc: 'Interactive workbench to edit the model, diagrams, traceability, and DHF documents with live reload.',
  },
  {
    kind: 'read-only',
    title: 'Architect (Read-only)',
    cmd: 'memo-architect dev --read-only',
    desc: 'Browse the full workbench on the live working model without making edits; reloads as files change.',
  },
  {
    kind: 'viewer',
    title: 'Dedicated Viewer',
    cmd: 'memo-architect view',
    desc: 'Plain-page book of the model: chapters from viewpoints, a page per view with its diagram, and plain text.',
  },
  {
    kind: 'jupyter',
    title: 'JupyterLab',
    cmd: 'memo-architect jupyter',
    desc: 'Launch JupyterLab for notebooks in this project\\'s analysis/ folder.',
  },
];

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function render() {
  const project = state.project;
  if (project) {
    document.getElementById('project-name').textContent = project.name;
    document.getElementById('project-path').textContent = project.root;
    const pills = [];
    if (project.git.isRepo) {
      const ref = project.git.branch ? project.git.branch + (project.git.headSha ? ' @ ' + project.git.headSha : '') : (project.git.headSha || 'git');
      pills.push('<span class="pill">Git <code>' + escapeHtml(ref) + '</code></span>');
    }
    if (project.compiler) {
      pills.push('<span class="pill">Compiler <code>' + escapeHtml(project.compiler) + '</code></span>');
    }
    document.getElementById('meta-pills').innerHTML = pills.join('');

    const select = document.getElementById('git-ref-select');
    const prev = select.value;
    if (project.git.isRepo) {
      const opts = ['<option value="">Select a recent commit, tag, or branch…</option>'];
      if (project.git.tags.length) {
        opts.push('<optgroup label="Tags">' + project.git.tags.map(t => '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>').join('') + '</optgroup>');
      }
      if (project.git.branches.length) {
        opts.push('<optgroup label="Branches">' + project.git.branches.map(b => '<option value="' + escapeHtml(b) + '">' + escapeHtml(b) + '</option>').join('') + '</optgroup>');
      }
      if (project.git.commits.length) {
        opts.push('<optgroup label="Recent commits">' + project.git.commits.map(c => '<option value="' + escapeHtml(c.sha) + '">' + escapeHtml(c.shortSha + ' — ' + c.subject) + '</option>').join('') + '</optgroup>');
      }
      select.innerHTML = opts.join('');
      select.value = prev;
      select.disabled = false;
      document.getElementById('git-ref-input').disabled = false;
      document.getElementById('launch-ref-btn').disabled = false;
    } else {
      select.disabled = true;
      document.getElementById('git-ref-input').disabled = true;
      document.getElementById('launch-ref-btn').disabled = true;
      document.getElementById('git-hint').textContent = 'This folder is not a git repository, so opening by SHA/ref is unavailable.';
    }
  }

  const grid = document.getElementById('launch-grid');
  grid.innerHTML = PRIMARY_CARDS.map(card => {
    const active = state.sessions.find(s => s.kind === card.kind && (s.status === 'running' || s.status === 'starting'));
    const statusPill = active
      ? '<span class="pill ' + active.status + '">' + escapeHtml(active.status) + (active.port ? ' :' + active.port : '') + '</span>'
      : '';
    const extraHint = card.kind === 'jupyter' && project && !project.hasAnalysisDir
      ? '<div class="hint">Note: no <code>analysis/</code> folder found in this project yet.</div>'
      : '';
    let actions = '';
    if (active && active.status === 'running' && active.url) {
      actions = '<a class="btn primary" href="' + escapeHtml(active.url) + '" target="_blank" rel="noopener">Open</a>'
        + '<button class="danger" data-stop="' + escapeHtml(active.id) + '">Stop</button>';
    } else if (active && active.status === 'starting') {
      actions = '<button disabled>Starting…</button>'
        + '<button class="danger" data-stop="' + escapeHtml(active.id) + '">Cancel</button>';
    } else {
      actions = '<button class="primary" data-launch="' + escapeHtml(card.kind) + '">Launch</button>';
    }
    return '<div class="card' + (active ? ' active' : '') + '">'
      + '<div class="card-head"><div><h3 class="card-title">' + escapeHtml(card.title) + '</h3><div class="card-cmd">' + escapeHtml(card.cmd) + '</div></div>' + statusPill + '</div>'
      + '<p class="card-desc">' + escapeHtml(card.desc) + extraHint + '</p>'
      + '<div class="card-actions">' + actions + '</div>'
      + '</div>';
  }).join('');

  const list = document.getElementById('session-list');
  if (!state.sessions.length) {
    list.innerHTML = '<p class="empty">No sessions launched yet.</p>';
  } else {
    list.innerHTML = state.sessions.map(s => {
      const showLog = openLogs.has(s.id);
      const urlLink = s.url && s.status === 'running'
        ? '<a class="session-url" href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">' + escapeHtml(s.url) + '</a>'
        : '';
      const stopBtn = (s.status === 'running' || s.status === 'starting')
        ? '<button class="danger" data-stop="' + escapeHtml(s.id) + '">Stop</button>'
        : '';
      const openBtn = s.url && s.status === 'running'
        ? '<a class="btn primary" href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">Open</a>'
        : '';
      const errLine = s.error ? '<div class="hint" style="color:var(--danger)">' + escapeHtml(s.error) + '</div>' : '';
      const logsBlock = showLog
        ? '<pre class="log-box">' + escapeHtml((s.logs || []).join('\\n') || '(no output yet)') + '</pre>'
        : '';
      return '<div class="session-item">'
        + '<div class="session-top">'
        + '<div class="session-info"><span class="session-label">' + escapeHtml(s.label) + '</span><span class="pill ' + escapeHtml(s.status) + '">' + escapeHtml(s.status) + '</span>' + urlLink + '</div>'
        + '<div class="row">' + openBtn + '<button data-toggle-log="' + escapeHtml(s.id) + '">' + (showLog ? 'Hide logs' : 'Logs') + '</button>' + stopBtn + '</div>'
        + '</div>'
        + errLine
        + logsBlock
        + '</div>';
    }).join('');
  }
}

async function refresh() {
  try {
    state = await api('GET', '/api/state');
    render();
  } catch (err) {
    showError(err.message);
  }
}

async function launch(kind, ref) {
  showError('');
  try {
    const res = await api('POST', '/api/sessions/launch', { kind, ref });
    await refresh();
    if (res.session && res.session.status === 'running' && res.session.url) {
      window.open(res.session.url, '_blank', 'noopener');
    }
  } catch (err) {
    showError(err.message);
  }
}

async function stopSession(id) {
  showError('');
  try {
    await api('POST', '/api/sessions/' + encodeURIComponent(id) + '/stop');
    await refresh();
  } catch (err) {
    showError(err.message);
  }
}

async function runAction(action, title) {
  showError('');
  const wrap = document.getElementById('action-output-wrap');
  const titleEl = document.getElementById('action-output-title');
  const statusEl = document.getElementById('action-output-status');
  const logEl = document.getElementById('action-output-log');
  wrap.style.display = 'block';
  titleEl.textContent = title;
  statusEl.className = 'pill starting';
  statusEl.textContent = 'running…';
  logEl.textContent = 'Running…';
  try {
    const outputDir = document.getElementById('build-output-dir').value.trim() || '_site';
    const res = await api('POST', '/api/actions/' + action, { outputDir });
    statusEl.className = 'pill ' + (res.ok ? 'running' : 'error');
    statusEl.textContent = res.ok ? 'done' : ('failed (exit ' + res.exitCode + ')');
    logEl.textContent = res.output || '(no output)';
  } catch (err) {
    statusEl.className = 'pill error';
    statusEl.textContent = 'error';
    logEl.textContent = err.message;
  }
}

document.addEventListener('click', ev => {
  const t = ev.target.closest('button');
  if (!t) return;
  if (t.dataset.launch) launch(t.dataset.launch);
  else if (t.dataset.stop) stopSession(t.dataset.stop);
  else if (t.dataset.toggleLog) {
    const id = t.dataset.toggleLog;
    if (openLogs.has(id)) openLogs.delete(id); else openLogs.add(id);
    render();
  }
});

document.getElementById('git-ref-select').addEventListener('change', ev => {
  if (ev.target.value) document.getElementById('git-ref-input').value = ev.target.value;
});

document.getElementById('launch-ref-btn').addEventListener('click', () => {
  const ref = document.getElementById('git-ref-input').value.trim() || document.getElementById('git-ref-select').value.trim();
  if (!ref) { showError('Choose or enter a git SHA, tag, or branch first.'); return; }
  launch('pinned', ref);
});

document.getElementById('refresh-btn').addEventListener('click', refresh);
document.getElementById('action-validate').addEventListener('click', () => runAction('validate', 'Validate model'));
document.getElementById('action-build-site').addEventListener('click', () => runAction('build-site', 'Build combined site (Architect + Viewer)'));
document.getElementById('action-build-architect').addEventListener('click', () => runAction('build-architect', 'Build static Architect'));
document.getElementById('action-build-viewer').addEventListener('click', () => runAction('build-viewer', 'Export static Viewer'));

refresh();
setInterval(() => {
  if (state.sessions.some(s => s.status === 'starting' || s.status === 'running')) refresh();
}, 2000);
</script>
</body>
</html>`;
}
