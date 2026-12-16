import { describe, it, expect } from 'vitest';
import { docxToBytes, formatHeaderBanner } from '../dhf/exporters/docx-document.js';
import { resolveDocDirectives } from '../dhf/template-resolver.js';
import { heading, paragraph, text, type DhfDocument } from '../dhf/document-ir.js';

const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('buildDocxDocument chrome', () => {
    it('builds valid docx bytes with logo, compactLogo, headerText, and footerText', async () => {
        const doc: DhfDocument = {
            frontmatter: {
                documentId: 'DOC-SAS-001',
                title: 'Software Architecture Specification',
                project: 'InfusionPumpSystem',
                organization: 'Acme Medical',
                version: '1.0',
                generatedAt: '2026-12-07T00:00:00.000Z',
                headerText: '**InfusionPumpSystem** | DOC-SAS-001',
                footerText: 'Confidential — Acme Medical | Page {{page}} of {{pages}}',
                logo: { mime: 'image/png', base64: TINY_PNG, width: 120, height: 40 },
                compactLogo: { mime: 'image/png', base64: TINY_PNG, width: 60, height: 20 },
            },
            sections: [
                {
                    id: 'sec-1',
                    title: 'Overview',
                    blocks: [heading(3, 'Architecture'), paragraph(text('System overview.'))],
                },
            ],
            status: 'complete',
            totalElements: 0,
            totalGaps: 0,
        };

        const bytes = await docxToBytes(doc);
        expect(bytes.length).toBeGreaterThan(1000);
        // ZIP signature PK\x03\x04
        expect(bytes[0]).toBe(0x50);
        expect(bytes[1]).toBe(0x4b);
    });

    it('formats the controlled-document header banner and applies custom style and metadata', async () => {
        expect(formatHeaderBanner({
            documentId: 'sar',
            documentNumber: 'DOC-SAR-001',
            revision: 'C',
            title: 'System Architecture Review Report',
            generatedAt: '2026-12-07T00:00:00.000Z',
        })).toBe('DOC-SAR-001 Rev C : System Architecture Review Report');

        const doc: DhfDocument = {
            frontmatter: {
                documentId: 'sar',
                documentNumber: 'DOC-SAR-001',
                revision: 'C',
                title: 'System Architecture Review Report',
                organization: 'Acme Medical',
                authors: ['Jane Doe'],
                releaseDate: '2026-12-16',
                confidentialityNotice: 'Proprietary to Acme Medical.',
                uncontrolledNotice: 'UNCONTROLLED when printed.',
                style: { fontFamily: 'Calibri', headingColor: '#1E40AF', tableHeaderFill: '#D1D5DB' },
                generatedAt: '2026-12-16T00:00:00.000Z',
            },
            sections: [
                { id: 's1', title: '1. Purpose', blocks: [paragraph(text('System architecture overview.'))] },
            ],
            status: 'complete',
            totalElements: 0,
            totalGaps: 0,
        };

        const bytes = await docxToBytes(doc);
        expect(bytes.length).toBeGreaterThan(1000);
        expect(bytes[0]).toBe(0x50);
        expect(bytes[1]).toBe(0x4b);
    });

    it('resolves {{doc.*}} directives from per-document metadata', () => {
        const rendered = resolveDocDirectives('{{doc.number}} Rev {{doc.revision}} by {{doc.author}} ({{doc.releaseDate}})', {
            number: 'DOC-SAR-001',
            revision: 'C',
            author: 'Jane Doe',
            releaseDate: '',
        });
        expect(rendered).toBe('DOC-SAR-001 Rev C by Jane Doe (—)');
    });
});
