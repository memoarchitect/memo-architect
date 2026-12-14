/**
 * Single-page interactive Web REPL UI for `memo-architect repl`.
 *
 * Uses MEMO Architect's navy (#0b1e2d) and mint (#2dd4a8) palette,
 * self-contained with zero external dependencies.
 */
export function renderReplHtml(token: string): string {
    const safeToken = JSON.stringify(token);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MEMO SysML Query REPL</title>
<style>
  :root {
    --ink: #0b1e2d;
    --ink-2: #12324a;
    --mint: #2dd4a8;
    --mint-deep: #0b9e78;
    --mint-soft: #e6f8f2;
    --bg: #f5f7fa;
    --card: #ffffff;
    --border: #ebeef2;
    --rule: #eef1f4;
    --muted: #5c7188;
    --faint: #8ca0b1;
    --danger: #c44343;
    --danger-soft: #fdecec;
    --warn: #c77a12;
    --warn-soft: #fff3e3;
    --shadow: 0 1px 2px rgba(11, 30, 45, 0.05), 0 4px 14px rgba(11, 30, 45, 0.04);
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    display: flex;
    flex-direction: column;
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    color: var(--ink);
    background: var(--bg);
    -webkit-font-smoothing: antialiased;
  }

  /* ── Top navy bar ── */
  .topbar {
    flex: none;
    background: var(--ink);
    color: #fff;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding: 0 20px;
    height: 56px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
  .brand strong { font-size: 15px; font-weight: 700; color: #fff; }
  .brand span { font-size: 11.5px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--mint); }
  .top-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .nav-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    color: #c5d1db;
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }
  .nav-pill code { font-family: var(--mono); color: #fff; font-size: 11.5px; }
  .top-btn {
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.06);
    color: #e2eaf0;
    border-radius: 999px;
    padding: 5px 12px;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .top-btn:hover { background: rgba(255, 255, 255, 0.14); border-color: rgba(45, 212, 168, 0.5); color: #fff; }

  /* ── Main split layout ── */
  .layout {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 270px minmax(0, 1fr);
  }
  @media (max-width: 820px) {
    .layout { grid-template-columns: 1fr; }
    .sidebar { display: none; }
  }
  .sidebar {
    background: var(--ink);
    color: #c5d1db;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 12px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .sb-section h3 {
    margin: 0 0 8px 8px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #7d96aa;
  }
  .sb-list { display: flex; flex-direction: column; gap: 3px; }
  .sb-item {
    border: none;
    background: transparent;
    color: #d6e3ec;
    font: inherit;
    font-size: 12.5px;
    text-align: left;
    padding: 7px 10px;
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .sb-item:hover { background: rgba(255, 255, 255, 0.07); color: #fff; }
  .sb-item code {
    font-family: var(--mono);
    font-size: 11.5px;
    color: var(--mint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sb-item small { font-size: 11px; color: #8296a6; }

  /* ── REPL pane ── */
  .repl-pane {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--bg);
  }
  .stream {
    flex: 1;
    overflow-y: auto;
    padding: 20px 24px 28px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .welcome {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 18px 20px;
    box-shadow: var(--shadow);
    position: relative;
    overflow: hidden;
  }
  .welcome::before {
    content: '';
    position: absolute;
    left: 0; top: 0; bottom: 0;
    width: 4px;
    background: var(--mint);
  }
  .welcome h1 { margin: 0 0 4px; font-size: 19px; font-weight: 750; color: var(--ink); }
  .welcome p { margin: 0; font-size: 13px; color: var(--muted); }
  .welcome-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .chip-btn {
    border: 1px solid var(--border);
    background: #f5f7fa;
    color: var(--ink);
    border-radius: 999px;
    padding: 4px 11px;
    font-family: var(--mono);
    font-size: 12px;
    cursor: pointer;
  }
  .chip-btn:hover { background: var(--mint-soft); border-color: rgba(11, 158, 120, 0.35); color: var(--mint-deep); }

  .entry {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .entry-head {
    padding: 10px 14px;
    background: #f8fafc;
    border-bottom: 1px solid var(--rule);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .entry-cmd {
    font-family: var(--mono);
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
    white-space: pre-wrap;
    word-break: break-word;
  }
  .entry-cmd::before { content: 'sysml> '; color: var(--mint-deep); font-weight: 700; }
  .entry-meta { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .badge {
    font-size: 11px;
    font-weight: 650;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--mint-soft);
    color: var(--mint-deep);
  }
  .badge--err { background: var(--danger-soft); color: var(--danger); }
  .badge--js { background: #eaf2ff; color: #3b7dd8; }
  .badge--dsl { background: #f2eeff; color: #7c5cd6; }
  .entry-time { font-family: var(--mono); font-size: 11px; color: var(--faint); }
  .mini-btn {
    border: 1px solid var(--border);
    background: #fff;
    color: var(--muted);
    border-radius: 999px;
    padding: 2px 9px;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .mini-btn:hover { border-color: var(--mint-deep); color: var(--mint-deep); }

  .entry-body { padding: 14px 16px; overflow-x: auto; }
  .err-text { color: var(--danger); font-family: var(--mono); font-size: 12.5px; margin: 0; white-space: pre-wrap; }
  .summary-text { margin: 0 0 10px; font-size: 13px; color: var(--muted); }
  table.res-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  table.res-table th {
    text-align: left;
    padding: 7px 10px;
    border-bottom: 2px solid var(--border);
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    white-space: nowrap;
  }
  table.res-table td {
    padding: 7px 10px;
    border-bottom: 1px solid var(--rule);
    vertical-align: top;
    max-width: 360px;
    word-break: break-word;
  }
  table.res-table tr:last-child td { border-bottom: none; }
  table.res-table tr:hover td { background: #f8fbfd; }
  .id-link {
    border: none;
    background: var(--mint-soft);
    color: var(--mint-deep);
    font-family: var(--mono);
    font-size: 11.5px;
    font-weight: 650;
    padding: 2px 7px;
    border-radius: 6px;
    cursor: pointer;
  }
  .id-link:hover { background: var(--ink); color: var(--mint); }
  pre.json-box {
    margin: 0;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--ink);
    color: #d6e4ee;
    font-family: var(--mono);
    font-size: 12px;
    line-height: 1.5;
    max-height: 360px;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }

  /* ── Sticky prompt bar ── */
  .prompt-bar {
    flex: none;
    background: var(--card);
    border-top: 1px solid var(--border);
    padding: 12px 20px;
    display: flex;
    align-items: flex-end;
    gap: 10px;
  }
  .prompt-wrap {
    flex: 1;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 9px 12px;
    border: 1px solid #d5dfe9;
    border-radius: 12px;
    background: #f8fafc;
  }
  .prompt-wrap:focus-within {
    background: #fff;
    border-color: var(--mint-deep);
    box-shadow: 0 0 0 3px rgba(45, 212, 168, 0.18);
  }
  .prompt-prefix {
    font-family: var(--mono);
    font-weight: 700;
    color: var(--mint-deep);
    padding-top: 2px;
    user-select: none;
  }
  textarea#repl-input {
    flex: 1;
    border: none;
    background: transparent;
    resize: none;
    outline: none;
    font-family: var(--mono);
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--ink);
    min-height: 22px;
    max-height: 140px;
  }
  .run-btn {
    height: 40px;
    padding: 0 18px;
    border: none;
    border-radius: 999px;
    background: var(--ink);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
  }
  .run-btn:hover { background: var(--ink-2); }
  .run-btn:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
</head>
<body>

<header class="topbar">
  <div class="brand">
    <svg width="28" height="26" viewBox="0 0 44 40" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="38" height="26" rx="13" ry="13" fill="#2DD4A8" fill-opacity="0.16" stroke="#2DD4A8" stroke-width="2.8"/>
      <path d="M12 29 Q10 37 8 38 Q14 35 18 29" fill="#2DD4A8" fill-opacity="0.16" stroke="#2DD4A8" stroke-width="2.8" stroke-linejoin="round"/>
      <circle cx="15" cy="16" r="2.4" fill="#2DD4A8"/>
      <circle cx="22" cy="16" r="2.4" fill="#2DD4A8"/>
      <circle cx="29" cy="16" r="2.4" fill="#2DD4A8"/>
    </svg>
    <strong>MEMO SysML</strong>
    <span>Query REPL</span>
  </div>
  <div class="top-right">
    <div id="top-pills" style="display:flex;gap:8px;align-items:center;"></div>
    <button id="clear-btn" class="top-btn" type="button">Clear</button>
    <button id="reload-btn" class="top-btn" type="button">Reload model</button>
  </div>
</header>

<div class="layout">
  <aside class="sidebar">
    <div class="sb-section">
      <h3>Commands</h3>
      <div class="sb-list">
        <button class="sb-item" data-run="/summary"><code>/summary</code><small>Model stats &amp; layers</small></button>
        <button class="sb-item" data-run="/kinds"><code>/kinds</code><small>Element counts by kind</small></button>
        <button class="sb-item" data-run="/layers"><code>/layers</code><small>Completeness by layer</small></button>
        <button class="sb-item" data-run="/rels"><code>/rels</code><small>Relationship counts by type</small></button>
        <button class="sb-item" data-run="/violations"><code>/violations</code><small>Validation errors &amp; warnings</small></button>
        <button class="sb-item" data-run="/untraced"><code>/untraced</code><small>Requirements without traces</small></button>
        <button class="sb-item" data-run="/help"><code>/help</code><small>All commands &amp; JS helpers</small></button>
      </div>
    </div>
    <div class="sb-section">
      <h3>MEMO Query DSL</h3>
      <div class="sb-list">
        <button class="sb-item" data-run="kind: Requirement"><code>kind: Requirement</code><small>All requirements</small></button>
        <button class="sb-item" data-run="kind: Hazard"><code>kind: Hazard</code><small>All hazards</small></button>
        <button class="sb-item" data-run="layer: logical"><code>layer: logical</code><small>Logical layer elements</small></button>
        <button class="sb-item" data-run="select: relationships"><code>select: relationships</code><small>All model relationships</small></button>
      </div>
    </div>
    <div class="sb-section">
      <h3>JS Expressions</h3>
      <div class="sb-list">
        <button class="sb-item" data-run="elements.filter(e => !e.doc).map(e => ({ id: e.id, name: e.name, kind: e.kind }))"><code>elements.filter(e =&gt; !e.doc)</code><small>Elements missing doc text</small></button>
        <button class="sb-item" data-run="byLayer('risk').map(e => ({ id: e.id, name: e.name, out: outgoing(e.id).length, inc: incoming(e.id).length }))"><code>byLayer('risk')...</code><small>Risk elements + edge counts</small></button>
      </div>
    </div>
  </aside>

  <section class="repl-pane">
    <div class="stream" id="stream">
      <div class="welcome">
        <h1 id="model-title">Loading SysML model…</h1>
        <p>Run slash commands (<code>/summary</code>, <code>/find</code>, <code>/show</code>, <code>/trace</code>), MEMO queries (<code>kind: Hazard</code>), or read-only JavaScript expressions over <code>elements</code>, <code>relationships</code>, and <code>violations</code>. Press <strong>Enter</strong> to run, <strong>Shift+Enter</strong> for newline, <strong>↑/↓</strong> for history.</p>
        <div class="welcome-chips">
          <button class="chip-btn" data-run="/summary">/summary</button>
          <button class="chip-btn" data-run="/kinds">/kinds</button>
          <button class="chip-btn" data-run="kind: Hazard">kind: Hazard</button>
          <button class="chip-btn" data-run="/violations">/violations</button>
        </div>
      </div>
    </div>

    <div class="prompt-bar">
      <div class="prompt-wrap">
        <span class="prompt-prefix">sysml&gt;</span>
        <textarea id="repl-input" rows="1" placeholder="Type /summary, kind: Requirement, or elements.length…" autofocus></textarea>
      </div>
      <button id="run-btn" class="run-btn" type="button">Run</button>
    </div>
  </section>
</div>

<script>
const TOKEN = ${safeToken};
const historyList = [];
let historyIdx = -1;

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(method !== 'GET' ? { 'X-Repl-Token': TOKEN } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
  return data;
}

async function loadInfo() {
  const info = await api('GET', '/api/info');
  document.getElementById('model-title').textContent = info.modelName + ' — SysML Query REPL';
  document.getElementById('top-pills').innerHTML = [
    '<span class="nav-pill">Elements <code>' + info.elements + '</code></span>',
    '<span class="nav-pill">Relations <code>' + info.relationships + '</code></span>',
    '<span class="nav-pill">Violations <code>' + info.errors + 'E / ' + info.warnings + 'W</code></span>',
  ].join('');
}

function renderTable(rows) {
  if (!rows.length) return '<p class="summary-text">(0 rows)</p>';
  const keys = Array.from(rows.reduce((set, r) => {
    if (r && typeof r === 'object') Object.keys(r).forEach(k => set.add(k));
    return set;
  }, new Set())).slice(0, 8);
  const head = '<thead><tr>' + keys.map(k => '<th>' + escapeHtml(k) + '</th>').join('') + '</tr></thead>';
  const body = '<tbody>' + rows.slice(0, 200).map(r => {
    return '<tr>' + keys.map(k => {
      const val = r?.[k];
      if (k === 'id' && typeof val === 'string') {
        return '<td><button class="id-link" type="button" data-run="/show ' + escapeHtml(val) + '">' + escapeHtml(val) + '</button></td>';
      }
      const text = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
      return '<td>' + escapeHtml(text) + '</td>';
    }).join('') + '</tr>';
  }).join('') + '</tbody>';
  const note = rows.length > 200 ? '<p class="summary-text">Showing first 200 of ' + rows.length + ' rows.</p>' : '';
  return note + '<table class="res-table">' + head + body + '</table>';
}

function appendEntry(input, result) {
  const stream = document.getElementById('stream');
  const card = document.createElement('div');
  card.className = 'entry';

  const modeClass = !result.ok ? 'badge--err' : result.mode === 'js' ? 'badge--js' : result.mode === 'memo-query' ? 'badge--dsl' : '';
  const rawJson = JSON.stringify(result.data ?? result.error ?? null, null, 2);

  let bodyHtml = '';
  if (!result.ok) {
    bodyHtml = '<pre class="err-text">' + escapeHtml(result.error) + '</pre>';
  } else if (Array.isArray(result.data) && result.data.every(r => r && typeof r === 'object' && !Array.isArray(r))) {
    bodyHtml = (result.summary ? '<p class="summary-text">' + escapeHtml(result.summary) + '</p>' : '') + renderTable(result.data);
  } else {
    bodyHtml = (result.summary ? '<p class="summary-text">' + escapeHtml(result.summary) + '</p>' : '') + '<pre class="json-box">' + escapeHtml(rawJson) + '</pre>';
  }

  card.innerHTML = '<div class="entry-head">'
    + '<span class="entry-cmd">' + escapeHtml(input) + '</span>'
    + '<div class="entry-meta">'
    + '<span class="badge ' + modeClass + '">' + escapeHtml(result.ok ? result.mode : 'error') + '</span>'
    + '<span class="entry-time">' + (result.durationMs ?? 0) + ' ms</span>'
    + '<button class="mini-btn" type="button" data-toggle-json>JSON</button>'
    + '</div></div>'
    + '<div class="entry-body" data-rendered>' + bodyHtml + '</div>'
    + '<div class="entry-body" data-raw style="display:none;"><pre class="json-box">' + escapeHtml(rawJson) + '</pre></div>';

  stream.appendChild(card);
  stream.scrollTop = stream.scrollHeight;
}

async function runQuery(text) {
  const trimmed = text.trim();
  if (!trimmed) return;
  historyList.push(trimmed);
  historyIdx = historyList.length;
  const runBtn = document.getElementById('run-btn');
  runBtn.disabled = true;
  try {
    const result = await api('POST', '/api/eval', { input: trimmed });
    appendEntry(trimmed, result);
  } catch (err) {
    appendEntry(trimmed, { ok: false, mode: 'error', error: err.message, durationMs: 0 });
  } finally {
    runBtn.disabled = false;
  }
}

const inputEl = document.getElementById('repl-input');
inputEl.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    const val = inputEl.value;
    inputEl.value = '';
    runQuery(val);
  } else if (ev.key === 'ArrowUp' && !inputEl.value.includes('\\n')) {
    if (historyIdx > 0) {
      ev.preventDefault();
      historyIdx--;
      inputEl.value = historyList[historyIdx];
    }
  } else if (ev.key === 'ArrowDown' && !inputEl.value.includes('\\n')) {
    if (historyIdx < historyList.length - 1) {
      ev.preventDefault();
      historyIdx++;
      inputEl.value = historyList[historyIdx];
    } else {
      historyIdx = historyList.length;
      inputEl.value = '';
    }
  }
});

document.getElementById('run-btn').addEventListener('click', () => {
  const val = inputEl.value;
  inputEl.value = '';
  runQuery(val);
  inputEl.focus();
});

document.getElementById('clear-btn').addEventListener('click', () => {
  const stream = document.getElementById('stream');
  const first = stream.firstElementChild;
  stream.innerHTML = '';
  if (first) stream.appendChild(first);
});

document.getElementById('reload-btn').addEventListener('click', async () => {
  const btn = document.getElementById('reload-btn');
  btn.disabled = true;
  btn.textContent = 'Reloading…';
  try {
    await api('POST', '/api/reload');
    await loadInfo();
    appendEntry('/reload', { ok: true, mode: 'command', summary: 'Model recompiled from disk.', data: { status: 'reloaded' }, durationMs: 0 });
  } catch (err) {
    appendEntry('/reload', { ok: false, mode: 'error', error: err.message, durationMs: 0 });
  } finally {
    btn.disabled = false;
    btn.textContent = 'Reload model';
  }
});

document.addEventListener('click', ev => {
  const runTarget = ev.target.closest('[data-run]');
  if (runTarget) {
    runQuery(runTarget.dataset.run);
    return;
  }
  const toggleBtn = ev.target.closest('[data-toggle-json]');
  if (toggleBtn) {
    const entry = toggleBtn.closest('.entry');
    const rendered = entry.querySelector('[data-rendered]');
    const raw = entry.querySelector('[data-raw]');
    const showingRaw = raw.style.display !== 'none';
    raw.style.display = showingRaw ? 'none' : 'block';
    rendered.style.display = showingRaw ? 'block' : 'none';
    toggleBtn.textContent = showingRaw ? 'JSON' : 'Table';
  }
});

loadInfo().catch(err => {
  document.getElementById('model-title').textContent = 'Failed to load model: ' + err.message;
});
</script>
</body>
</html>`;
}
