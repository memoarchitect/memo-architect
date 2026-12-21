// ─── DHF Document Chrome & Multi-System Identity ──────────────────────────────
//
// Resolves per-document system identity ({{system.*}}, system-aware
// {{project.product}}) and running page header, footer, and logo across
// workbench preview, HTML/PDF export, and Word (.docx) export.
//
// Precedence: document/template YAML frontmatter → DHF Global Settings.
// Setting `header: false`, `footer: false`, or `logo: false` in frontmatter
// suppresses that element for the document.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoModelDTO } from '@engine/browser';
import type { DhfDoc, DhfSettings } from '../store/model-store';
import { scopeIdentity } from './scope';
import { extractFrontmatterScalar } from './template-utils';

export interface ResolvedSystemInfo {
    id: string;
    name: string;
    shortId?: string;
    doc?: string;
    attributes?: Record<string, string>;
}

export interface DocumentChrome {
    logoUrl: string;
    compactLogoUrl: string;
    headerSuppressed: boolean;
    footerSuppressed: boolean;
    headerUsesInlineLogo: boolean;
    headerHtml: string;
    footerHtml: string;
    headerTextForDocx: string;
    footerTextForDocx: string;
}

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isOptOut(value: string | undefined): boolean {
    if (!value) return false;
    const norm = value.trim().toLowerCase();
    return norm === 'false' || norm === 'none' || norm === 'off';
}

function readOverride(content: string, keys: string[]): string | undefined {
    for (const k of keys) {
        const val = extractFrontmatterScalar(content, k);
        if (val !== undefined) return val;
    }
    return undefined;
}

/** Resolve the SysML System element referenced by `doc.systemId`. */
export function resolveDocumentSystem(doc: DhfDoc, model: MemoModelDTO | null, defaults?: DhfSettings): ResolvedSystemInfo | null {
    const systemId = doc.systemId ?? defaults?.systemId;
    if (!systemId || !model?.elements) return null;
    const el = model.elements[systemId]
        ?? Object.values(model.elements).find(candidate => candidate.shortId === systemId || candidate.name === systemId);
    if (!el) return null;
    return {
        id: el.id,
        name: el.name || el.id,
        shortId: el.shortId,
        doc: el.doc,
        attributes: el.attributes,
    };
}

/**
 * Effective product/system name for `{{project.product}}`:
 * frontmatter `product:` override → selected SysML System name → global default product.
 */
export function effectiveProductName(
    doc: DhfDoc,
    model: MemoModelDTO | null,
    settings: DhfSettings,
    content?: string,
): string {
    if (content) {
        const override = readOverride(content, ['product']);
        if (override && !isOptOut(override)) return override;
    }
    const sys = resolveDocumentSystem(doc, model, settings);
    if (sys?.name) return sys.name;
    if (doc.systemId) return doc.systemId;
    return settings.systemId ? scopeIdentity(model, settings).product : settings.product || '';
}

export function effectiveVersion(doc: DhfDoc, model: MemoModelDTO | null, settings: DhfSettings, content: string) {
    const override = readOverride(content, ['version']);
    if (override) return override;
    if (doc.versionId) return scopeIdentity(model, doc).version;
    if (settings.systemId) {
        if (doc.systemId && doc.systemId !== settings.systemId) return 'Working';
        return scopeIdentity(model, settings).version;
    }
    return settings.version || '';
}

function formatChromeInline(escaped: string): string {
    return escaped
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function resolveTokenMap(
    content: string,
    model: MemoModelDTO | null,
    settings: DhfSettings,
    doc: DhfDoc,
): Record<string, string> {
    const sys = resolveDocumentSystem(doc, model, settings);
    const company = readOverride(content, ['company']) ?? settings.company ?? '';
    const product = effectiveProductName(doc, model, settings, content);
    const version = effectiveVersion(doc, model, settings, content);
    const phase = readOverride(content, ['phase']) ?? settings.phase ?? '';
    const deviceType = readOverride(content, ['device_type', 'deviceType']) ?? settings.deviceType ?? '';
    const today = new Date().toISOString().slice(0, 10);

    return {
        id: doc.id || '',
        title: doc.title || '',
        date: today,
        'system.name': sys?.name || product,
        'system.id': sys?.id || '',
        'system.shortId': sys?.shortId || '',
        'system.short_id': sys?.shortId || '',
        'system.doc': sys?.doc || '',
        'project.company': company,
        'project.product': product,
        'project.version': version,
        'project.phase': phase,
        'project.device_type': deviceType,
    };
}

function renderChromeHtml(
    template: string,
    tokens: Record<string, string>,
    logoUrl: string,
    compactLogoUrl: string,
): { html: string; usedInlineLogo: boolean } {
    if (!template.trim()) return { html: '', usedInlineLogo: false };
    let usedInlineLogo = false;
    const placeholders: string[] = [];

    const withLogoTokens = template.replace(/\{\{(logo|compactLogo)\}\}/g, (_m, which: string) => {
        const src = which === 'compactLogo' ? (compactLogoUrl || logoUrl) : (logoUrl || compactLogoUrl);
        usedInlineLogo = true;
        if (!src) return '';
        const idx = placeholders.length;
        placeholders.push(`<img class="memo-doc-page-header-logo" src="${escapeHtml(src)}" alt="Logo">`);
        return `\u0000LOGO${idx}\u0000`;
    });

    const resolvedText = withLogoTokens.replace(/\{\{([^}]+)\}\}/g, (_m, rawKey: string) => {
        const key = rawKey.trim();
        if (key === 'page' || key === 'pages') return '1';
        return tokens[key] ?? '';
    });

    // Collapse empty separator segments left by unset tokens (e.g. "|  |")
    const cleaned = resolvedText
        .replace(/(\s*\|\s*){2,}/g, ' | ')
        .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
        .trim();
    if (!cleaned) return { html: '', usedInlineLogo };

    let html = formatChromeInline(escapeHtml(cleaned));
    html = html.replace(/\u0000LOGO(\d+)\u0000/g, (_m, i: string) => placeholders[Number(i)] ?? '');
    return { html, usedInlineLogo };
}

function renderChromeDocxText(template: string, tokens: Record<string, string>): string {
    if (!template.trim()) return '';
    const resolved = template
        .replace(/\{\{(logo|compactLogo)\}\}/g, '')
        .replace(/\{\{([^}]+)\}\}/g, (_m, rawKey: string) => {
            const key = rawKey.trim();
            if (key === 'page' || key === 'pages') return `{{${key}}}`;
            return tokens[key] ?? '';
        });
    return resolved
        .replace(/(\s*\|\s*){2,}/g, ' | ')
        .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
        .trim();
}

/** Resolve header, footer, and logo chrome from frontmatter overrides and global DHF settings. */
export function resolveDocumentChrome(
    content: string,
    model: MemoModelDTO | null,
    settings: DhfSettings,
    doc: DhfDoc,
): DocumentChrome {
    const fmLogo = readOverride(content, ['logo']);
    const fmCompact = readOverride(content, ['compact_logo', 'compactLogo']);
    const fmHeader = readOverride(content, ['header']);
    const fmFooter = readOverride(content, ['footer']);

    const logoUrl = fmLogo !== undefined
        ? (isOptOut(fmLogo) ? '' : fmLogo.trim())
        : (settings.logoUrl ?? '').trim();

    const compactLogoUrl = fmCompact !== undefined
        ? (isOptOut(fmCompact) ? '' : fmCompact.trim())
        : fmLogo !== undefined
            ? logoUrl
            : ((settings.compactLogoUrl ?? '').trim() || logoUrl);

    const headerSuppressed = isOptOut(fmHeader);
    const footerSuppressed = isOptOut(fmFooter);

    const headerTpl = headerSuppressed ? '' : (fmHeader !== undefined ? fmHeader.trim() : (settings.headerTemplate ?? '').trim());
    const footerTpl = footerSuppressed ? '' : (fmFooter !== undefined ? fmFooter.trim() : (settings.footerTemplate ?? '').trim());

    const tokens = resolveTokenMap(content, model, settings, doc);
    const { html: headerHtml, usedInlineLogo } = renderChromeHtml(headerTpl, tokens, logoUrl, compactLogoUrl);
    const { html: footerHtml } = renderChromeHtml(footerTpl, tokens, logoUrl, compactLogoUrl);

    return {
        logoUrl,
        compactLogoUrl,
        headerSuppressed,
        footerSuppressed,
        headerUsesInlineLogo: usedInlineLogo,
        headerHtml,
        footerHtml,
        headerTextForDocx: renderChromeDocxText(headerTpl, tokens),
        footerTextForDocx: renderChromeDocxText(footerTpl, tokens),
    };
}

/** HTML header banner for workbench preview and HTML/PDF exports. */
export function renderDocumentHeaderHtml(chrome: DocumentChrome): string {
    if (chrome.headerSuppressed) return '';
    const leadingLogo = !chrome.headerUsesInlineLogo && (chrome.compactLogoUrl || chrome.logoUrl)
        ? `<img class="memo-doc-page-header-logo" src="${escapeHtml(chrome.compactLogoUrl || chrome.logoUrl)}" alt="Logo">`
        : '';
    if (!leadingLogo && !chrome.headerHtml) return '';
    return `<header class="memo-doc-page-header">${leadingLogo}<div class="memo-doc-page-header-text">${chrome.headerHtml}</div></header>`;
}

/** HTML footer banner for workbench preview and HTML/PDF exports. */
export function renderDocumentFooterHtml(chrome: DocumentChrome): string {
    if (chrome.footerSuppressed || !chrome.footerHtml) return '';
    return `<footer class="memo-doc-page-footer">${chrome.footerHtml}</footer>`;
}
