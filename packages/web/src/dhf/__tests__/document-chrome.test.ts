import { describe, it, expect } from 'vitest';
import {
    effectiveProductName,
    renderDocumentFooterHtml,
    renderDocumentHeaderHtml,
    resolveDocumentChrome,
} from '../document-chrome';
import type { DhfDoc, DhfSettings } from '../../store/model-store';
import type { MemoModelDTO } from '@engine/browser';

const makeSettings = (over: Partial<DhfSettings> = {}): DhfSettings => ({
    company: 'Acme Medical',
    product: 'Program Platform',
    deviceType: 'Class II Medical Device',
    version: '2.0',
    phase: 'design',
    logoUrl: '/assets/branding/logo.png',
    compactLogoUrl: '/assets/branding/compact.png',
    primaryColor: '#1B3A4B',
    compactMode: false,
    headerTemplate: '**{{project.product}}** | {{id}} | Rev {{project.version}}',
    footerTemplate: 'Confidential — {{project.company}} | Page {{page}} of {{pages}}',
    documentNumberingPrefix: 'DOC',
    ...over,
});

const makeDoc = (over: Partial<DhfDoc> = {}): DhfDoc => ({
    id: 'DOC-SAS-001',
    title: 'Software Architecture Specification',
    group: 'Architecture & Design',
    templateId: 'iec-62304/sad',
    content: '',
    createdAt: 0,
    authors: '',
    approvers: '',
    ...over,
});

const model = {
    elements: {
        'systems::InfusionPumpSystem': {
            id: 'systems::InfusionPumpSystem',
            name: 'InfusionPumpSystem',
            shortId: 'SYS-1',
            kind: 'System',
            doc: 'Smart infusion pump subsystem',
        },
    },
} as unknown as MemoModelDTO;

describe('document-chrome', () => {
    it('resolves {{project.product}} from the document System when systemId is set, else falls back to global product', () => {
        const s = makeSettings();
        expect(effectiveProductName(makeDoc(), model, s)).toBe('Program Platform');
        expect(effectiveProductName(makeDoc({ systemId: 'systems::InfusionPumpSystem' }), model, s)).toBe('InfusionPumpSystem');
    });

    it('renders header, footer, and compact logo from global settings and preserves DOCX page fields', () => {
        const chrome = resolveDocumentChrome(
            '# Intro\n',
            model,
            makeSettings(),
            makeDoc({ systemId: 'systems::InfusionPumpSystem' }),
        );
        expect(chrome.headerHtml).toContain('<strong>InfusionPumpSystem</strong>');
        expect(chrome.headerHtml).toContain('DOC-SAS-001');
        expect(chrome.footerHtml).toContain('Confidential — Acme Medical | Page 1 of 1');
        expect(chrome.footerTextForDocx).toBe('Confidential — Acme Medical | Page {{page}} of {{pages}}');
        expect(chrome.headerTextForDocx).toBe('**InfusionPumpSystem** | DOC-SAS-001 | Rev 2.0');

        const headerEl = renderDocumentHeaderHtml(chrome);
        expect(headerEl).toContain('<img class="memo-doc-page-header-logo" src="/assets/branding/compact.png"');
        expect(renderDocumentFooterHtml(chrome)).toContain('Confidential — Acme Medical');
    });

    it('supports frontmatter header/footer/logo overrides and explicit false suppression', () => {
        const mdOverride = [
            '---',
            'logo: /assets/branding/custom.png',
            'header: "{{logo}} {{system.name}} — {{title}}"',
            'footer: false',
            '---',
            '# Body',
        ].join('\n');
        const chrome = resolveDocumentChrome(
            mdOverride,
            model,
            makeSettings(),
            makeDoc({ systemId: 'systems::InfusionPumpSystem' }),
        );
        expect(chrome.headerUsesInlineLogo).toBe(true);
        expect(chrome.headerHtml).toContain('src="/assets/branding/custom.png"');
        expect(chrome.headerHtml).toContain('InfusionPumpSystem — Software Architecture Specification');
        expect(chrome.headerTextForDocx).toBe('InfusionPumpSystem — Software Architecture Specification');
        expect(chrome.footerSuppressed).toBe(true);
        expect(renderDocumentFooterHtml(chrome)).toBe('');

        const noLogoChrome = resolveDocumentChrome('---\nlogo: false\nheader: false\n---\n', model, makeSettings(), makeDoc());
        expect(noLogoChrome.logoUrl).toBe('');
        expect(renderDocumentHeaderHtml(noLogoChrome)).toBe('');
    });
});

it('uses only the selected system’s release and resolves working versions separately', () => {
    const scoped = {
        elements: {
            unit: { id: 'unit', name: 'Control unit', kind: 'System' },
            pilot: { id: 'pilot', kind: 'ReleaseRecord', attributes: { revision: 'B' } },
        },
        relationships: [{ type: 'releaseOf', sourceId: 'pilot', targetId: 'unit' }],
    } as unknown as MemoModelDTO;
    const header = (systemId: string, versionId: string) => resolveDocumentChrome('', scoped,
        makeSettings(), makeDoc({ systemId, versionId })).headerTextForDocx;
    expect(header('unit', 'pilot')).toContain('Control unit** | DOC-SAS-001 | Rev B');
    expect(header('unit', 'working')).toContain('Rev Working');
    expect(header('other', 'pilot')).toContain('Release unavailable');
});
