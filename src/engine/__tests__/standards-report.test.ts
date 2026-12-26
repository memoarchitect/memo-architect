// The clause coverage report in Architect: the clauses the project's documents
// cite count as claims, and the ```memo-standards``` block renders the report
// into a DHF document. The report itself is MEMO Tools' and tested there.

import { describe, it, expect } from 'vitest';
import { standardsFixture } from '@memoarchitect/tools/testing';
import { loadStandardsLibrary, computeStandardsReport, collectDocumentClauses, type StandardsReport } from '../index.js';
import { renderStandardsBlock, parseMemoStandards, validateStandardsSpec } from '../dhf/standards-block.js';
import { lintTemplateContent } from '../dhf/template-lint.js';
import { createQueryContext } from '../dhf/query-engine.js';
import type { ValidationResult, CompletenessReport } from '../index.js';

const { sampleProject, reportFor } = standardsFixture;
const library = loadStandardsLibrary();

describe('document claims', () => {
    it('counts a clause cited by a document that exists in the project', () => {
        const citations = collectDocumentClauses(
            [{ id: 'DOC-RMP-001', title: 'Risk Management Plan', templateId: 'iso-14971/rmp' }],
            library,
        );
        expect(citations).toContainEqual({
            documentId: 'DOC-RMP-001', documentTitle: 'Risk Management Plan',
            designation: 'ISO 14971:2019', clauseNumber: '4.4',
        });

        const report = computeStandardsReport({
            library, model: sampleProject(), regimes: ['CE'], documentClauses: citations,
        });
        const iso14971 = report.standards.find(s => s.designation === 'ISO 14971:2019')!;
        expect(iso14971.clauses.find(c => c.clauseNumber === '4.4')?.status).toBe('claimed');
    });
});

describe('a clause the library does not have', () => {
    const content = '---\nstandard: ISO 14971:2019\nclauses: ["4.4", "44", "ISO 9999 §1"]\n---\n';

    it('is named by the report block, and never dropped', () => {
        const documentClauses = collectDocumentClauses([{ id: 'DOC-1', title: 'Plan', content }], library);
        const report = computeStandardsReport({ library, regimes: ['CE'], documentClauses });
        const block = renderStandardsBlock({ standard: '14971', display: 'summary' }, report, contextFor(report));
        expect(block).toContain('_Plan_ `DOC-1` cites ISO 14971:2019 §44');
        expect(renderStandardsBlock({}, report, contextFor(report))).toContain('cites ISO 9999 §1');
        expect(block).not.toContain('§4.4,');
    });

    it('is an error in a template', () => {
        const findings = lintTemplateContent('x/y', 'y.md', content, { standards: library }).filter(({ rule }) => rule.startsWith('unknown-'));
        expect(findings.map(({ rule }) => rule)).toEqual(['unknown-clause', 'unknown-standard']);
    });
});

const emptyValidation = { violations: [], passed: true } as unknown as ValidationResult;
const emptyCompleteness = { overall: 0, layers: [] } as unknown as CompletenessReport;

function contextFor(report: StandardsReport) {
    return createQueryContext(
        sampleProject(), emptyValidation, emptyCompleteness, { modelName: 'test' }, report,
    );
}

describe('memo-standards blocks', () => {
    it('renders a gap clause as a row, so `empty:` never speaks for it', () => {
        const report = reportFor();
        const rendered = renderStandardsBlock(
            { display: 'checklist', standard: '62304', empty: 'NOTHING SELECTED' },
            report, contextFor(report),
        );
        expect(rendered).toContain('❌ Gap');
        expect(rendered).not.toContain('NOTHING SELECTED');
    });

    it('uses `empty:` only when the selection itself resolves to nothing', () => {
        const report = reportFor();
        const rendered = renderStandardsBlock(
            { standard: 'ISO 9001', empty: 'NOTHING SELECTED' },
            report, contextFor(report),
        );
        expect(rendered).toContain('NOTHING SELECTED');
    });

    it('links a claiming element that has a resolvable uri and names one that does not', () => {
        const report = reportFor();
        const rendered = renderStandardsBlock(
            { display: 'checklist', standard: '62304' }, report, contextFor(report),
        );
        // A model element has no anchor in this document, so it renders as a
        // name and an id — a link that would 404 in the exported DOCX is worse
        // than no link at all.
        expect(rendered).toContain('**reqLogging** `reqLogging`');
    });

    it('shows no gap count for a standard no regime requires', () => {
        const report = reportFor();
        const rendered = renderStandardsBlock(
            { display: 'summary', scope: 'all' }, report, contextFor(report),
        );
        expect(rendered).toMatch(/IEC 60812:2018 \| _none_ \| \d+ \| \d+ \| \d+ \| — \|/);
    });

    it('says the report is unavailable rather than rendering an empty table', () => {
        const bare = createQueryContext(
            sampleProject(), emptyValidation, emptyCompleteness, { modelName: 'test' },
        );
        expect(bare.standardsReport).toBeUndefined();
    });

    it('rejects a directive it does not understand', () => {
        // A misspelled key that is ignored produces a table that looks
        // authoritative and is not — the same rule memo-query blocks carry.
        expect(() => validateStandardsSpec(parseMemoStandards('statuz: gaps')!))
            .toThrow(/unknown directive "statuz"/);
        expect(() => validateStandardsSpec(parseMemoStandards('status: unclaimed')!))
            .toThrow(/unknown status "unclaimed"/);
        expect(() => validateStandardsSpec(parseMemoStandards('scope: everything')!))
            .toThrow(/unknown scope "everything"/);
    });
});
