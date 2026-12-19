/**
 * Single-page HTML UI for `memo-architect dashboard`.
 *
 * Uses MEMO Architect's visual language directly — deep navy chrome (#0b1e2d),
 * electric mint accent (#2dd4a8), warm light ground (#f5f7fa), elevated
 * borderless stat cards (.hd-stat), tinted-top ArtCards (.ui-art-card),
 * mint-edged feature cards (.hd-next), and inset grouped lists (.hd-list).
 * Self-contained with zero external network dependencies.
 */
export function renderDashboardHtml(token: string): string {
    const safeToken = JSON.stringify(token);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MEMO Architect — Launcher</title>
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
    --shadow-hover: 0 14px 30px -12px rgba(11, 30, 45, 0.24);
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  * { box-sizing: border-box; }

  body {
    margin: 0;
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    color: var(--ink);
    background: var(--bg);
    -webkit-font-smoothing: antialiased;
  }

  /* ── Top navy bar (matches MEMO Architect workbench chrome) ── */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    background: var(--ink);
    color: #fff;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .topbar-inner {
    max-width: 1120px;
    margin: 0 auto;
    height: 56px;
    padding: 0 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
  }
  .brand-logo {
    width: 30px;
    height: 28px;
    flex-shrink: 0;
  }
  .brand-wordmark {
    display: flex;
    align-items: baseline;
    gap: 8px;
    white-space: nowrap;
  }
  .brand-wordmark strong {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: #fff;
  }
  .brand-wordmark span {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--mint);
    opacity: 0.92;
  }
  .topbar-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .nav-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 11px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
    color: #c5d1db;
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }
  .nav-pill code {
    font-family: var(--mono);
    font-size: 11.5px;
    color: #fff;
  }
  .nav-pill--live {
    background: rgba(45, 212, 168, 0.14);
    border-color: rgba(45, 212, 168, 0.35);
    color: #bff6e6;
  }
  .pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--mint);
    box-shadow: 0 0 0 0 rgba(45, 212, 168, 0.65);
    animation: pulse 2s infinite;
  }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(45, 212, 168, 0.65); }
    70% { box-shadow: 0 0 0 7px rgba(45, 212, 168, 0); }
    100% { box-shadow: 0 0 0 0 rgba(45, 212, 168, 0); }
  }
  .topbar-btn {
    border: 1px solid rgba(255, 255, 255, 0.14);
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
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .topbar-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    border-color: rgba(45, 212, 168, 0.5);
    color: #fff;
  }

  /* ── Page container & Hero (.hd-hero / .hd-stats) ── */
  main {
    max-width: 1120px;
    margin: 0 auto;
    padding: 28px 24px 64px;
    display: flex;
    flex-direction: column;
    gap: 28px;
  }

  .hd-hero { margin: 0; }
  .hd-eyebrow {
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--mint-deep);
    margin: 0 0 4px;
  }
  .hd-title {
    font-size: 32px;
    font-weight: 750;
    letter-spacing: -0.025em;
    line-height: 1.15;
    color: var(--ink);
    margin: 0;
  }
  .hd-subtitle {
    margin: 6px 0 0;
    font-family: var(--mono);
    font-size: 12.5px;
    color: var(--muted);
    word-break: break-all;
  }

  .hd-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 12px;
    margin-top: 20px;
  }
  .hd-stat {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 16px 18px 15px;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .hd-stat-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .hd-stat-value {
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hd-stat-value--mint { color: var(--mint-deep); }
  .hd-stat-note {
    font-size: 11.5px;
    color: var(--faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ── Section headers (Shelf style) ── */
  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin: 0 0 12px;
  }
  .section-head h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .section-note {
    font-size: 12.5px;
    color: var(--faint);
    font-weight: 500;
  }

  /* ── Tinted-top ArtCards (matches packages/web/src/components/ui/cards.css) ── */
  .art-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 14px;
  }
  .ui-tone-0 { background: #e6f8f2; color: #0b9e78; }
  .ui-tone-1 { background: #eaf2ff; color: #3b7dd8; }
  .ui-tone-2 { background: #f2eeff; color: #7c5cd6; }
  .ui-tone-3 { background: #fff3e3; color: #c77a12; }
  .ui-tone-4 { background: #e8f5fb; color: #0e7490; }

  .ui-art-card {
    position: relative;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 18px;
    background: var(--card);
    box-shadow: var(--shadow);
    overflow: hidden;
    transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  }
  .ui-art-card:hover {
    transform: translateY(-3px);
    box-shadow: var(--shadow-hover);
  }
  .ui-art-card--active {
    border-color: var(--mint);
    box-shadow: 0 0 0 1px rgba(45, 212, 168, 0.35), var(--shadow);
  }
  .ui-art-top {
    height: 86px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 12px 14px;
    background-image: linear-gradient(135deg, transparent 0%, rgba(255, 255, 255, 0.82) 92%);
  }
  .ui-art-badge {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: #ffffff;
    box-shadow: 0 3px 10px rgba(11, 30, 45, 0.10);
  }
  .ui-art-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px 16px;
  }
  .ui-art-kicker {
    font-family: var(--mono);
    font-size: 11px;
    color: var(--faint);
  }
  .ui-art-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .ui-art-desc {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--muted);
    flex: 1;
  }
  .ui-art-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }

  /* ── Buttons & Status Pills (matches .hd-action & .ui-pill) ── */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 34px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
  }
  .btn:hover:not(:disabled) {
    background: #f3f6f9;
    border-color: #d3dce6;
  }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn--primary {
    background: var(--ink);
    border-color: var(--ink);
    color: #fff;
  }
  .btn--primary:hover:not(:disabled) {
    background: var(--ink-2);
    border-color: var(--ink-2);
    color: #fff;
  }
  .btn--mint {
    background: var(--mint-deep);
    border-color: var(--mint-deep);
    color: #fff;
  }
  .btn--mint:hover:not(:disabled) {
    background: #098564;
    border-color: #098564;
    color: #fff;
  }
  .btn--danger {
    background: var(--danger-soft);
    border-color: transparent;
    color: var(--danger);
  }
  .btn--danger:hover:not(:disabled) {
    background: #fad8d8;
    border-color: transparent;
  }
  .btn--sm {
    height: 29px;
    padding: 0 11px;
    font-size: 12px;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 650;
    background: #eef2f5;
    color: var(--muted);
    white-space: nowrap;
  }
  .status-pill--running { background: var(--mint-soft); color: var(--mint-deep); }
  .status-pill--starting { background: var(--warn-soft); color: var(--warn); }
  .status-pill--error { background: var(--danger-soft); color: var(--danger); }
  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  /* ── Mint-edged Git SHA Card (.hd-next) ── */
  .hd-next {
    position: relative;
    padding: 20px 22px 20px 26px;
    border-radius: 16px;
    border: 1px solid var(--border);
    background: var(--card);
    box-shadow: var(--shadow);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .hd-next::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 4px;
    background: var(--mint);
  }
  .hd-next-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .hd-next-eyebrow {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--mint-deep);
    margin: 0 0 2px;
  }
  .hd-next-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--ink);
  }
  .hd-next-desc {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }
  .git-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .segmented {
    display: inline-flex;
    padding: 3px;
    border-radius: 10px;
    background: #eef2f6;
    gap: 2px;
  }
  .seg-btn {
    border: none;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 600;
    padding: 5px 12px;
    border-radius: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
  }
  .seg-btn.active {
    background: #fff;
    color: var(--ink);
    box-shadow: 0 1px 3px rgba(11, 30, 45, 0.10);
  }
  .seg-count {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(11, 30, 45, 0.06);
    color: var(--muted);
  }
  .git-search-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    flex: 1;
    justify-content: flex-end;
    min-width: 260px;
  }
  .git-search-row input[type="text"] {
    flex: 1;
    min-width: 220px;
    max-width: 380px;
  }
  .rail-wrap {
    position: relative;
    margin: 0 -4px;
  }
  .ref-grid {
    display: flex;
    flex-wrap: nowrap;
    gap: 12px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-behavior: smooth;
    padding: 4px 4px 10px;
    scrollbar-width: thin;
    scrollbar-color: rgba(11, 30, 45, 0.16) transparent;
  }
  .ref-grid::-webkit-scrollbar { height: 6px; }
  .ref-grid::-webkit-scrollbar-track { background: transparent; }
  .ref-grid::-webkit-scrollbar-thumb { background: rgba(11, 30, 45, 0.16); border-radius: 999px; }
  .rail-arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-56%);
    z-index: 4;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.96);
    color: var(--ink);
    box-shadow: 0 4px 14px rgba(11, 30, 45, 0.16);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    font-size: 18px;
    line-height: 1;
    transition: transform 0.14s ease, background 0.14s ease, opacity 0.15s ease;
  }
  .rail-arrow:hover {
    background: var(--ink);
    color: #fff;
    border-color: var(--ink);
    transform: translateY(-56%) scale(1.06);
  }
  .rail-arrow--left { left: -12px; }
  .rail-arrow--right { right: -12px; }
  .rail-arrow[hidden] { display: none; }
  .example-rail { gap: 14px; }
  .example-rail > .ui-art-card { flex: 0 0 280px; scroll-snap-align: start; }
  .ref-card {
    flex: 0 0 280px;
    scroll-snap-align: start;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 13px 14px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: #fafcfe;
    cursor: pointer;
    transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease, background 0.15s ease;
  }
  .ref-card:hover {
    background: #fff;
    border-color: #cbd8e6;
    transform: translateY(-2px);
    box-shadow: 0 8px 20px -12px rgba(11, 30, 45, 0.25);
  }
  .ref-card--selected {
    background: #fff;
    border-color: var(--mint-deep);
    box-shadow: 0 0 0 2px rgba(45, 212, 168, 0.20);
  }
  .ref-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .ref-sha {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--mono);
    font-size: 12px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 7px;
    background: var(--mint-soft);
    color: var(--mint-deep);
  }
  .ref-sha--tag { background: #f2eeff; color: #7c5cd6; }
  .ref-sha--branch { background: #eaf2ff; color: #3b7dd8; }
  .ref-date {
    font-size: 11.5px;
    color: var(--faint);
    white-space: nowrap;
  }
  .ref-subject {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .ref-card-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: auto;
    padding-top: 2px;
  }
  .ref-author {
    font-size: 11.5px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Folder chooser control + browser modal ── */
  .folder-picker {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px 4px 12px;
    border-radius: 12px;
    border: 1px solid #dce3eb;
    background: #fff;
    box-shadow: var(--shadow);
  }
  .folder-picker:focus-within {
    border-color: var(--mint-deep);
    box-shadow: 0 0 0 3px rgba(45, 212, 168, 0.18);
  }
  .folder-picker-label {
    font-size: 12px;
    font-weight: 650;
    color: var(--muted);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .folder-picker input[type="text"] {
    border: none;
    background: transparent;
    box-shadow: none !important;
    height: 28px;
    padding: 0 6px;
    min-width: 150px;
    width: 190px;
  }
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(11, 30, 45, 0.42);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .modal-backdrop.open { display: flex; }
  .modal-sheet {
    width: 100%;
    max-width: 520px;
    background: #fff;
    border-radius: 18px;
    box-shadow: 0 24px 48px rgba(11, 30, 45, 0.28);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    max-height: 75vh;
  }
  .modal-head {
    padding: 16px 20px;
    background: var(--ink);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .modal-head h3 { margin: 0; font-size: 15px; font-weight: 700; }
  .modal-path {
    padding: 10px 20px;
    background: #f5f7fa;
    border-bottom: 1px solid var(--border);
    font-family: var(--mono);
    font-size: 12px;
    color: var(--muted);
    word-break: break-all;
  }
  .modal-list {
    flex: 1;
    overflow-y: auto;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .dir-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border: none;
    background: transparent;
    border-radius: 10px;
    font: inherit;
    font-size: 13px;
    color: var(--ink);
    cursor: pointer;
    text-align: left;
  }
  .dir-row:hover { background: #f0f4f8; }
  .modal-foot {
    padding: 12px 20px;
    border-top: 1px solid var(--border);
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  /* ── Inset grouped list (.hd-list) for Running Sessions ── */
  .hd-list {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .hd-list-row {
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    position: relative;
  }
  .hd-list-row + .hd-list-row::before {
    content: '';
    position: absolute;
    top: 0;
    left: 18px;
    right: 18px;
    border-top: 1px solid var(--rule);
  }
  .session-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .session-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .session-name {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }
  .session-url {
    font-family: var(--mono);
    font-size: 12px;
    color: var(--mint-deep);
    text-decoration: none;
  }
  .session-url:hover { text-decoration: underline; }
  .session-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .hd-empty {
    margin: 0;
    padding: 20px 18px;
    font-size: 13px;
    color: var(--faint);
  }

  /* ── Wide Action Cards (.ui-wide-card) for Validate & Export ── */
  .wide-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px;
  }
  .ui-wide-card {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--card);
    box-shadow: var(--shadow);
    font: inherit;
    text-align: left;
    cursor: pointer;
    color: var(--ink);
    transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  }
  .ui-wide-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-hover);
    border-color: #d6e0ea;
  }
  .ui-icon-tile {
    width: 42px;
    height: 42px;
    flex-shrink: 0;
    border-radius: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .ui-wide-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  .ui-wide-title { font-size: 14px; font-weight: 700; color: var(--ink); }
  .ui-wide-desc { font-size: 12.5px; color: var(--muted); line-height: 1.45; }

  .export-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }
  .export-bar label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  .export-bar input { min-width: 170px; height: 32px; }

  /* ── Console Log Drawer ── */
  pre.log-box {
    margin: 0;
    padding: 12px 14px;
    border-radius: 12px;
    background: #0b1e2d;
    color: #d6e4ee;
    font-family: var(--mono);
    font-size: 11.5px;
    line-height: 1.5;
    max-height: 240px;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .output-card {
    margin-top: 12px;
    padding: 14px 16px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .output-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }
  .error-banner {
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--danger-soft);
    border: 1px solid #f7caca;
    color: var(--danger);
    font-size: 13px;
    font-weight: 500;
    display: none;
  }
  .error-banner.visible { display: block; }
  .hint { font-size: 12px; color: var(--faint); margin: 4px 0 0; }
</style>
</head>
<body>

<header class="topbar">
  <div class="topbar-inner">
    <div class="brand-lockup">
      <svg class="brand-logo" viewBox="0 0 44 40" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="38" height="26" rx="13" ry="13" fill="#2DD4A8" fill-opacity="0.15" stroke="#2DD4A8" stroke-width="2.8"/>
        <path d="M12 29 Q10 37 8 38 Q14 35 18 29" fill="#2DD4A8" fill-opacity="0.15" stroke="#2DD4A8" stroke-width="2.8" stroke-linejoin="round"/>
        <circle cx="15" cy="16" r="2.4" fill="#2DD4A8"/>
        <circle cx="22" cy="16" r="2.4" fill="#2DD4A8"/>
        <circle cx="29" cy="16" r="2.4" fill="#2DD4A8"/>
      </svg>
      <div class="brand-wordmark">
        <strong>MEMO Architect</strong>
        <span>Launcher</span>
      </div>
    </div>
    <div class="topbar-right">
      <div id="topbar-pills" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"></div>
      <button id="refresh-btn" class="topbar-btn" type="button" title="Refresh project state">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
        Refresh
      </button>
    </div>
  </div>
</header>

<main>
  <div id="error-banner" class="error-banner" role="alert"></div>

  <section class="hd-hero">
    <p class="hd-eyebrow">Project Workspace</p>
    <h1 class="hd-title" id="project-name">Loading project…</h1>
    <p class="hd-subtitle" id="project-path"></p>
    <div class="hd-stats" id="hero-stats"></div>
  </section>

  <section>
    <div class="section-head">
      <h2>Launch a workspace</h2>
      <span class="section-note">Each mode runs on its own local port so you can keep them open side-by-side</span>
    </div>
    <div class="art-grid" id="launch-grid"></div>
  </section>

  <section>
    <div class="section-head">
      <h2>Examples from MEMO</h2>
      <span class="section-note">Each opens in a disposable copy, so the example itself never changes</span>
    </div>
    <div class="rail-wrap">
      <button id="example-prev" class="rail-arrow rail-arrow--left" type="button" aria-label="Scroll examples left" hidden>&lsaquo;</button>
      <div class="ref-grid example-rail" id="example-grid"></div>
      <button id="example-next" class="rail-arrow rail-arrow--right" type="button" aria-label="Scroll examples right" hidden>&rsaquo;</button>
    </div>
  </section>

  <section>
    <div class="hd-next">
      <div class="hd-next-head">
        <div>
          <p class="hd-next-eyebrow">Time Travel · Read-only</p>
          <h2 class="hd-next-title">Open at a Git SHA, tag, or branch</h2>
        </div>
        <span class="section-note" id="git-hint">Spawns an isolated read-only Architect instance without touching your working tree</span>
      </div>
      <div class="git-toolbar">
        <div class="segmented" role="tablist" aria-label="Git ref type">
          <button type="button" class="seg-btn active" data-ref-tab="commits">Commits <span class="seg-count" id="count-commits">0</span></button>
          <button type="button" class="seg-btn" data-ref-tab="tags">Tags <span class="seg-count" id="count-tags">0</span></button>
          <button type="button" class="seg-btn" data-ref-tab="branches">Branches <span class="seg-count" id="count-branches">0</span></button>
        </div>
        <div class="git-search-row">
          <input id="git-ref-input" class="mono" type="text" placeholder="Filter commits or paste any SHA / ref…" aria-label="Git ref or SHA">
          <button id="launch-ref-btn" class="btn btn--primary" type="button">Launch at ref</button>
        </div>
      </div>
      <div class="rail-wrap">
        <button id="rail-prev" class="rail-arrow rail-arrow--left" type="button" aria-label="Scroll left" hidden>&lsaquo;</button>
        <div class="ref-grid" id="ref-grid"></div>
        <button id="rail-next" class="rail-arrow rail-arrow--right" type="button" aria-label="Scroll right" hidden>&rsaquo;</button>
      </div>
    </div>
  </section>

  <section>
    <div class="section-head">
      <h2>Active &amp; recent sessions</h2>
      <span class="section-note" id="session-count-note">0 running</span>
    </div>
    <div class="hd-list" id="session-list">
      <p class="hd-empty">No sessions launched yet. Pick any workspace above to get started.</p>
    </div>
  </section>

  <section>
    <div class="export-bar">
      <div class="section-head" style="margin:0;">
        <h2>Validate &amp; static exports</h2>
      </div>
      <div class="folder-picker">
        <span class="folder-picker-label">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          Export folder
        </span>
        <input id="build-output-dir" class="mono" type="text" value="_site" placeholder="_site" aria-label="Output folder">
        <button id="choose-folder-btn" class="btn btn--sm" type="button" title="Choose export folder">Choose…</button>
      </div>
    </div>
    <div class="wide-grid">
      <button id="action-validate" class="ui-wide-card" type="button">
        <span class="ui-icon-tile ui-tone-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </span>
        <span class="ui-wide-text">
          <span class="ui-wide-title">Validate model</span>
          <span class="ui-wide-desc">Run stage-1 compilation and closure rules against the current project.</span>
        </span>
      </button>

      <button id="action-build-site" class="ui-wide-card" type="button">
        <span class="ui-icon-tile ui-tone-1">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>
        </span>
        <span class="ui-wide-text">
          <span class="ui-wide-title">Build combined site</span>
          <span class="ui-wide-desc">Write <code>architect/</code>, <code>viewer/</code>, and a landing page ready for GitHub Pages.</span>
        </span>
      </button>

      <button id="action-build-architect" class="ui-wide-card" type="button">
        <span class="ui-icon-tile ui-tone-2">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        </span>
        <span class="ui-wide-text">
          <span class="ui-wide-title">Build static Architect</span>
          <span class="ui-wide-desc">Single-file standalone read-only workbench with embedded model data.</span>
        </span>
      </button>

      <button id="action-build-viewer" class="ui-wide-card" type="button">
        <span class="ui-icon-tile ui-tone-3">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        </span>
        <span class="ui-wide-text">
          <span class="ui-wide-title">Export static Viewer</span>
          <span class="ui-wide-desc">Write the plain-page model book and diagrams into a distributable folder.</span>
        </span>
      </button>
    </div>

    <div id="action-output-wrap" class="output-card" style="display:none;">
      <div class="output-head">
        <strong id="action-output-title"></strong>
        <span class="status-pill" id="action-output-status"></span>
      </div>
      <pre class="log-box" id="action-output-log"></pre>
    </div>
  </section>
</main>

<div id="folder-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="folder-modal-title">
  <div class="modal-sheet">
    <div class="modal-head">
      <h3 id="folder-modal-title">Choose export folder</h3>
      <button id="folder-modal-close" class="topbar-btn" type="button">Close</button>
    </div>
    <div class="modal-path" id="folder-modal-path"></div>
    <div class="modal-list" id="folder-modal-list"></div>
    <div class="modal-foot">
      <button id="folder-modal-cancel" class="btn" type="button">Cancel</button>
      <button id="folder-modal-select" class="btn btn--primary" type="button">Use this folder</button>
    </div>
  </div>
</div>

<script>
const TOKEN = ${safeToken};
let state = { project: null, sessions: [] };
const openLogs = new Set();
let activeRefTab = 'commits';
let selectedRef = '';
let browseCurrentPath = '';

const ICONS = {
  dev: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  'read-only': '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  viewer: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  repl: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  example: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>',
  jupyter: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
};

const PRIMARY_CARDS = [
  {
    kind: 'dev',
    tone: 'ui-tone-0',
    title: 'Architect (Dev)',
    cmd: 'memo-architect dev',
    desc: 'Full interactive workbench to edit the SysML model, diagrams, traceability, and DHF documents with live reload.',
  },
  {
    kind: 'read-only',
    tone: 'ui-tone-1',
    title: 'Architect (Read-only)',
    cmd: 'memo-architect dev --read-only',
    desc: 'Browse the live working model for reviews or demos with all mutations locked; reloads as files change.',
  },
  {
    kind: 'viewer',
    tone: 'ui-tone-2',
    title: 'Dedicated Viewer',
    cmd: 'memo-architect view',
    desc: 'A reader\\u2019s book of the model: chapters from viewpoints, a page per view with its diagram, and plain text.',
  },
  {
    kind: 'repl',
    tone: 'ui-tone-4',
    title: 'SysML Query REPL',
    cmd: 'memo-architect repl',
    desc: 'Interactive web console to query elements, trace chains, MEMO Query DSL, and JS expressions over the compiled model.',
  },
  {
    kind: 'jupyter',
    tone: 'ui-tone-3',
    title: 'JupyterLab',
    cmd: 'memo-architect jupyter',
    desc: 'Launch JupyterLab for interactive Python analysis notebooks in this project\\u2019s analysis/ folder.',
  },
];

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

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

/** A launch card: the workspace modes and the examples share it. */
function artCard(card, active, launchAttr, icon) {
    const corner = active
      ? '<span class="status-pill status-pill--' + active.status + '"><span class="status-dot"></span>' + escapeHtml(active.status) + (active.port ? ' :' + active.port : '') + '</span>'
      : '';
    let actions = '';
    if (active && active.status === 'running' && active.url) {
      actions = '<a class="btn btn--mint" href="' + escapeHtml(active.url) + '" target="_blank" rel="noopener">Open</a>'
        + '<button class="btn btn--danger" type="button" data-stop="' + escapeHtml(active.id) + '">Stop</button>';
    } else if (active && active.status === 'starting') {
      actions = '<button class="btn" type="button" disabled>Starting…</button>'
        + '<button class="btn btn--danger" type="button" data-stop="' + escapeHtml(active.id) + '">Cancel</button>';
    } else {
      actions = '<button class="btn btn--primary" type="button" ' + launchAttr + '>Launch</button>';
    }
    return '<div class="ui-art-card' + (active ? ' ui-art-card--active' : '') + '">'
      + '<div class="ui-art-top ' + card.tone + '"><span class="ui-art-badge ' + card.tone + '" style="background:#fff;">' + icon + '</span>' + corner + '</div>'
      + '<div class="ui-art-body">'
      + '<span class="ui-art-kicker">' + escapeHtml(card.cmd) + '</span>'
      + '<h3 class="ui-art-title">' + escapeHtml(card.title) + '</h3>'
      + '<p class="ui-art-desc">' + escapeHtml(card.desc) + '</p>'
      + '<div class="ui-art-actions">' + actions + '</div>'
      + '</div>'
      + '</div>';
}

function render() {
  const project = state.project;
  const runningCount = state.sessions.filter(s => s.status === 'running' || s.status === 'starting').length;

  const topPills = [];
  if (runningCount > 0) {
    topPills.push('<span class="nav-pill nav-pill--live"><span class="pulse-dot"></span>' + runningCount + ' active</span>');
  }
  if (project && project.compiler) {
    topPills.push('<span class="nav-pill">Compiler <code>' + escapeHtml(project.compiler.split(' ')[0]) + '</code></span>');
  }
  document.getElementById('topbar-pills').innerHTML = topPills.join('');

  if (project) {
    document.getElementById('project-name').textContent = project.name;
    document.getElementById('project-path').textContent = project.root;

    const gitBranch = project.git.isRepo ? (project.git.branch || 'detached') : 'Not a git repo';
    const gitNote = project.git.isRepo
      ? (project.git.headSha ? 'HEAD ' + project.git.headSha + ' · ' + project.git.commits.length + ' recent commits' : 'Git repository')
      : 'Initialize git to enable SHA launches';
    const compilerVal = project.compiler ? project.compiler.split(' ')[0] : 'Not configured';
    const compilerNote = project.compiler && project.compiler.includes('(')
      ? project.compiler.slice(project.compiler.indexOf('('))
      : 'Set with memo-architect config set compiler';

    document.getElementById('hero-stats').innerHTML = [
      '<div class="hd-stat"><span class="hd-stat-label">Active sessions</span><span class="hd-stat-value' + (runningCount > 0 ? ' hd-stat-value--mint' : '') + '">' + runningCount + '</span><span class="hd-stat-note">' + (runningCount ? 'Managed by this launcher' : 'Ready to launch') + '</span></div>',
      '<div class="hd-stat"><span class="hd-stat-label">Git branch</span><span class="hd-stat-value">' + escapeHtml(gitBranch) + '</span><span class="hd-stat-note">' + escapeHtml(gitNote) + '</span></div>',
      '<div class="hd-stat"><span class="hd-stat-label">Compiler</span><span class="hd-stat-value">' + escapeHtml(compilerVal) + '</span><span class="hd-stat-note">' + escapeHtml(compilerNote) + '</span></div>',
      '<div class="hd-stat"><span class="hd-stat-label">Jupyter notebooks</span><span class="hd-stat-value">' + (project.hasAnalysisDir ? 'Ready' : 'No folder') + '</span><span class="hd-stat-note">' + (project.hasAnalysisDir ? 'analysis/ directory detected' : 'Add analysis/ for notebooks') + '</span></div>',
    ].join('');

    document.getElementById('count-commits').textContent = String(project.git.commits.length);
    document.getElementById('count-tags').textContent = String(project.git.tags.length);
    document.getElementById('count-branches').textContent = String(project.git.branches.length);

    if (project.git.isRepo) {
      document.getElementById('git-ref-input').disabled = false;
      document.getElementById('launch-ref-btn').disabled = false;
      renderRefGrid();
    } else {
      document.getElementById('git-ref-input').disabled = true;
      document.getElementById('launch-ref-btn').disabled = true;
      document.getElementById('git-hint').textContent = 'This folder is not a git repository, so opening by SHA/ref is unavailable.';
      document.getElementById('ref-grid').innerHTML = '<p class="hint">Initialize git in this project to browse commits, tags, and branches.</p>';
    }
  }

  document.getElementById('launch-grid').innerHTML = PRIMARY_CARDS.map(card => {
    const active = state.sessions.find(s => s.kind === card.kind && (s.status === 'running' || s.status === 'starting'));
    return artCard(card, active, 'data-launch="' + escapeHtml(card.kind) + '"', ICONS[card.kind]);
  }).join('');

  const examples = state.examples || [];
  document.getElementById('example-grid').innerHTML = examples.length
    ? examples.map((example, index) => {
      const active = state.sessions.find(s => s.kind === 'example' && s.ref === example.id && (s.status === 'running' || s.status === 'starting'));
      const card = { tone: 'ui-tone-' + (index % 5), title: example.title, cmd: 'memo-architect --example ' + example.id, desc: example.summary };
      return artCard(card, active, 'data-launch-example="' + escapeHtml(example.id) + '"', ICONS.example);
    }).join('')
    : '<p class="hd-empty">No MEMO examples were found beside this Architect.</p>';
  updateRailArrows();

  document.getElementById('session-count-note').textContent = runningCount + ' running · ' + state.sessions.length + ' total';
  const list = document.getElementById('session-list');
  if (!state.sessions.length) {
    list.innerHTML = '<p class="hd-empty">No sessions launched yet. Pick any workspace above to get started.</p>';
  } else {
    list.innerHTML = state.sessions.map(s => {
      const showLog = openLogs.has(s.id);
      const urlLink = s.url && s.status === 'running'
        ? '<a class="session-url" href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">' + escapeHtml(s.url) + '</a>'
        : '';
      const stopBtn = (s.status === 'running' || s.status === 'starting')
        ? '<button class="btn btn--danger btn--sm" type="button" data-stop="' + escapeHtml(s.id) + '">Stop</button>'
        : '';
      const openBtn = s.url && s.status === 'running'
        ? '<a class="btn btn--mint btn--sm" href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">Open</a>'
        : '';
      const errLine = s.error ? '<div class="hint" style="color:var(--danger)">' + escapeHtml(s.error) + '</div>' : '';
      const logsBlock = showLog
        ? '<pre class="log-box">' + escapeHtml((s.logs || []).join('\\n') || '(no output yet)') + '</pre>'
        : '';
      return '<div class="hd-list-row">'
        + '<div class="session-top">'
        + '<div class="session-meta"><span class="session-name">' + escapeHtml(s.label) + '</span><span class="status-pill status-pill--' + escapeHtml(s.status) + '"><span class="status-dot"></span>' + escapeHtml(s.status) + '</span>' + urlLink + '</div>'
        + '<div class="session-actions">' + openBtn + '<button class="btn btn--sm" type="button" data-toggle-log="' + escapeHtml(s.id) + '">' + (showLog ? 'Hide logs' : 'Logs') + '</button>' + stopBtn + '</div>'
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
  statusEl.className = 'status-pill status-pill--starting';
  statusEl.textContent = 'running…';
  logEl.textContent = 'Running…';
  try {
    const outputDir = document.getElementById('build-output-dir').value.trim() || '_site';
    const res = await api('POST', '/api/actions/' + action, { outputDir });
    statusEl.className = 'status-pill ' + (res.ok ? 'status-pill--running' : 'status-pill--error');
    statusEl.textContent = res.ok ? 'done' : ('failed (exit ' + res.exitCode + ')');
    logEl.textContent = res.output || '(no output)';
  } catch (err) {
    statusEl.className = 'status-pill status-pill--error';
    statusEl.textContent = 'error';
    logEl.textContent = err.message;
  }
}

function renderRefGrid() {
  const project = state.project;
  const grid = document.getElementById('ref-grid');
  if (!project || !project.git.isRepo) return;
  const query = (document.getElementById('git-ref-input').value || '').trim().toLowerCase();

  if (activeRefTab === 'commits') {
    const items = project.git.commits.filter(c =>
      !query || c.shortSha.toLowerCase().includes(query) || c.sha.toLowerCase().includes(query) || c.subject.toLowerCase().includes(query) || (c.author || '').toLowerCase().includes(query)
    );
    if (!items.length) {
      grid.innerHTML = '<p class="hint">No matching recent commits. Click <strong>Launch at ref</strong> to open the typed SHA directly.</p>';
      updateRailArrows();
      return;
    }
    grid.innerHTML = items.map(c => {
      const sel = selectedRef === c.sha ? ' ref-card--selected' : '';
      return '<div class="ref-card' + sel + '" data-select-ref="' + escapeHtml(c.sha) + '">'
        + '<div class="ref-card-top"><span class="ref-sha">' + escapeHtml(c.shortSha) + '</span>' + (c.date ? '<span class="ref-date">' + escapeHtml(c.date) + '</span>' : '') + '</div>'
        + '<p class="ref-subject">' + escapeHtml(c.subject) + '</p>'
        + '<div class="ref-card-foot"><span class="ref-author">' + escapeHtml(c.author || '') + '</span><button type="button" class="btn btn--sm btn--primary" data-launch-ref="' + escapeHtml(c.sha) + '">Open</button></div>'
        + '</div>';
    }).join('');
    updateRailArrows();
    return;
  }

  if (activeRefTab === 'tags') {
    const items = project.git.tags.filter(t => !query || t.toLowerCase().includes(query));
    if (!items.length) {
      grid.innerHTML = '<p class="hint">No git tags found in this repository.</p>';
      updateRailArrows();
      return;
    }
    grid.innerHTML = items.map(t => {
      const sel = selectedRef === t ? ' ref-card--selected' : '';
      return '<div class="ref-card' + sel + '" data-select-ref="' + escapeHtml(t) + '">'
        + '<div class="ref-card-top"><span class="ref-sha ref-sha--tag">' + escapeHtml(t) + '</span><button type="button" class="btn btn--sm btn--primary" data-launch-ref="' + escapeHtml(t) + '">Open</button></div>'
        + '<span class="ref-author">Tagged snapshot (read-only)</span>'
        + '</div>';
    }).join('');
    updateRailArrows();
    return;
  }

  const items = project.git.branches.filter(b => !query || b.toLowerCase().includes(query));
  if (!items.length) {
    grid.innerHTML = '<p class="hint">No matching local branches.</p>';
    updateRailArrows();
    return;
  }
  grid.innerHTML = items.map(b => {
    const sel = selectedRef === b ? ' ref-card--selected' : '';
    const isCurrent = project.git.branch === b;
    return '<div class="ref-card' + sel + '" data-select-ref="' + escapeHtml(b) + '">'
      + '<div class="ref-card-top"><span class="ref-sha ref-sha--branch">' + escapeHtml(b) + '</span><button type="button" class="btn btn--sm btn--primary" data-launch-ref="' + escapeHtml(b) + '">Open</button></div>'
      + '<span class="ref-author">' + (isCurrent ? 'Current branch' : 'Local branch') + '</span>'
      + '</div>';
  }).join('');
  updateRailArrows();
}

// The horizontal rails: Git refs, and the examples. Each scrolls one row, with arrows at its ends.
const RAILS = [['ref-grid', 'rail-prev', 'rail-next'], ['example-grid', 'example-prev', 'example-next']];

function updateRailArrows() {
  for (const [railId, prevId, nextId] of RAILS) {
    const rail = document.getElementById(railId);
    const prev = document.getElementById(prevId);
    const next = document.getElementById(nextId);
    if (!rail || !prev || !next) continue;
    const maxScroll = rail.scrollWidth - rail.clientWidth;
    prev.hidden = rail.scrollLeft <= 4;
    next.hidden = maxScroll <= 4 || rail.scrollLeft >= maxScroll - 4;
  }
}

async function openFolderBrowser(startPath) {
  const modal = document.getElementById('folder-modal');
  modal.classList.add('open');
  await loadFolderBrowser(startPath || (state.project ? state.project.root : ''));
}

async function loadFolderBrowser(targetPath) {
  const res = await api('GET', '/api/fs/dirs?path=' + encodeURIComponent(targetPath));
  browseCurrentPath = res.path;
  document.getElementById('folder-modal-path').textContent = res.path;
  const rows = [];
  if (res.parent) {
    rows.push('<button type="button" class="dir-row" data-browse-dir="' + escapeHtml(res.parent) + '"><strong>↑ ..</strong><span style="color:var(--faint)">Parent folder</span></button>');
  }
  for (const name of res.folders) {
    const next = res.path.replace(/\\/$/, '') + '/' + name;
    rows.push('<button type="button" class="dir-row" data-browse-dir="' + escapeHtml(next) + '"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--mint-deep)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg><span>' + escapeHtml(name) + '</span></button>');
  }
  if (!res.folders.length) {
    rows.push('<p class="hint" style="padding:10px 12px;">No subfolders here.</p>');
  }
  document.getElementById('folder-modal-list').innerHTML = rows.join('');
}

document.addEventListener('click', ev => {
  const btn = ev.target.closest('button');
  if (btn) {
    if (btn.dataset.launch) { launch(btn.dataset.launch); return; }
    if (btn.dataset.launchExample) { launch('example', btn.dataset.launchExample); return; }
    if (btn.dataset.stop) { stopSession(btn.dataset.stop); return; }
    if (btn.dataset.launchRef) {
      ev.stopPropagation();
      selectedRef = btn.dataset.launchRef;
      document.getElementById('git-ref-input').value = selectedRef;
      launch('pinned', selectedRef);
      return;
    }
    if (btn.dataset.refTab) {
      activeRefTab = btn.dataset.refTab;
      document.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.refTab === activeRefTab));
      renderRefGrid();
      return;
    }
    if (btn.dataset.browseDir) { loadFolderBrowser(btn.dataset.browseDir); return; }
    if (btn.dataset.toggleLog) {
      const id = btn.dataset.toggleLog;
      if (openLogs.has(id)) openLogs.delete(id); else openLogs.add(id);
      render();
      return;
    }
  }
  const card = ev.target.closest('.ref-card[data-select-ref]');
  if (card) {
    selectedRef = card.dataset.selectRef;
    document.getElementById('git-ref-input').value = selectedRef;
    renderRefGrid();
  }
});

document.getElementById('git-ref-input').addEventListener('input', () => {
  selectedRef = document.getElementById('git-ref-input').value.trim();
  renderRefGrid();
});

document.getElementById('launch-ref-btn').addEventListener('click', () => {
  const ref = document.getElementById('git-ref-input').value.trim() || selectedRef;
  if (!ref) { showError('Choose a commit, tag, or branch card — or enter a SHA first.'); return; }
  launch('pinned', ref);
});

document.getElementById('choose-folder-btn').addEventListener('click', async () => {
  showError('');
  try {
    const current = document.getElementById('build-output-dir').value.trim();
    const res = await api('POST', '/api/dialog/pick-folder', { current });
    if (res.unavailable) {
      openFolderBrowser();
    } else if (!res.cancelled && res.display) {
      document.getElementById('build-output-dir').value = res.display;
    }
  } catch (err) {
    openFolderBrowser();
  }
});

document.getElementById('folder-modal-close').addEventListener('click', () => document.getElementById('folder-modal').classList.remove('open'));
document.getElementById('folder-modal-cancel').addEventListener('click', () => document.getElementById('folder-modal').classList.remove('open'));
document.getElementById('folder-modal-select').addEventListener('click', () => {
  if (browseCurrentPath) {
    const root = state.project ? state.project.root : '';
    const display = root && browseCurrentPath.startsWith(root + '/')
      ? browseCurrentPath.slice(root.length + 1)
      : browseCurrentPath;
    document.getElementById('build-output-dir').value = display;
  }
  document.getElementById('folder-modal').classList.remove('open');
});

for (const [railId, prevId, nextId] of RAILS) {
  const rail = document.getElementById(railId);
  document.getElementById(prevId).addEventListener('click', () => rail.scrollBy({ left: -580, behavior: 'smooth' }));
  document.getElementById(nextId).addEventListener('click', () => rail.scrollBy({ left: 580, behavior: 'smooth' }));
  rail.addEventListener('scroll', updateRailArrows, { passive: true });
}
window.addEventListener('resize', updateRailArrows);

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
