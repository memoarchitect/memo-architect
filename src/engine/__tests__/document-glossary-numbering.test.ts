import { describe, expect, it } from 'vitest';
import { compileMarkdownContent } from '../dhf/document-compiler.js';
import { autoNumberMarkdown } from '../dhf/auto-number.js';
import type { QueryContext } from '../dhf/query-engine.js';
import type { DhfConfigV2 } from '../dhf/dhf-config-v2.js';

type TestElement = ReturnType<QueryContext['allElements']>[number];

function mockCtx(elements: TestElement[]): QueryContext {
    const byId = new Map(elements.map(e => [e.id, e]));
    return {
        allElements: () => elements,
        element: (id: string) => byId.get(id),
        elementsOfKind: (kind: string) => elements.filter(e => e.kind === kind),
        relationships: () => [],
        relatedTo: () => [],
        relatedFrom: () => [],
    } as unknown as QueryContext;
}

const dummyConfig = {
    project: { name: 'InfusionPumpSystem', organization: 'Example Medical', version: '1.0' },
} as unknown as DhfConfigV2;

describe('document-scoped glossary, abbreviations, standards, and auto-numbering', () => {
    const el = (id: string, name: string, kind: string, attributes: Record<string, string>): TestElement => ({
        id, name, kind, layer: 'artifacts', construct: 'part', file: 'glossary.sysml', attributes,
    });
    const elements: TestElement[] = [
        el('GLS-001', 'Hazard', 'GlossaryTerm', { term: 'Hazard', definition: 'Potential source of harm.', sourceReference: 'ISO 14971:2019 §3.4' }),
        el('GLS-002', 'Essential Performance', 'GlossaryTerm', { term: 'Essential Performance', definition: 'Clinical function whose loss causes unacceptable risk.', sourceReference: 'IEC 60601-1 §4.3' }),
        el('GLS-003', 'Unused Term', 'GlossaryTerm', { term: 'Unused Term', definition: 'Should not appear in document glossary.' }),
        el('ABB-001', 'DHF', 'Abbreviation', { shortForm: 'DHF', expansion: 'Design History File', sourceReference: '21 CFR 820' }),
        el('ABB-002', 'SOUP', 'Abbreviation', { shortForm: 'SOUP', expansion: 'Software of Unknown Provenance', sourceReference: 'IEC 62304' }),
        el('ABB-003', 'UNUSED', 'Abbreviation', { shortForm: 'UNUSED', expansion: 'Never Mentioned' }),
    ];

    it('builds Glossary, Abbreviations, and Referenced Standards tables scoped only to what the document uses', async () => {
        const md = `---
title: Risk Management Plan
autoNumber: true
---
# Risk Management Plan

{{toc}}

## Overview

This {{abbr:DHF}} plan evaluates each {{term:GLS-001}} and reviews SOUP components per {{std:ISO 14971:2019 §5.4}}.
It also checks Essential Performance against IEC 62304:2006+AMD1:2015.

### Architecture View

<!-- memo-diagram:INT-1 -->

## Referenced Standards

{{standards}}

## Abbreviations

{{abbreviations}}

## Glossary

{{glossary}}
`;
        const { markdown, warnings } = await compileMarkdownContent({
            content: md,
            ctx: mockCtx(elements),
            config: dummyConfig,
        });

        expect(warnings).toEqual([]);

        // Inline directives resolved
        expect(markdown).toContain('This DHF plan evaluates each Hazard');
        expect(markdown).toContain('per ISO 14971:2019 §5.4.');

        // Glossary includes referenced (Hazard) and mentioned (Essential Performance), excludes Unused Term
        expect(markdown).toContain('| **Hazard** | Potential source of harm. | ISO 14971:2019 §3.4 |');
        expect(markdown).toContain('| **Essential Performance** | Clinical function whose loss causes unacceptable risk. | IEC 60601-1 §4.3 |');
        expect(markdown).not.toContain('Unused Term');

        // Abbreviations includes referenced (DHF) and mentioned (SOUP), excludes UNUSED
        expect(markdown).toContain('| **DHF** | Design History File | 21 CFR 820 |');
        expect(markdown).toContain('| **SOUP** | Software of Unknown Provenance | IEC 62304 |');
        expect(markdown).not.toContain('Never Mentioned');

        // Standards includes ISO 14971:2019 (with §5.4) and IEC 62304:2006+AMD1:2015
        expect(markdown).toContain('| **ISO 14971:2019** | 2019 | ISO | §5.4 |');
        expect(markdown).toContain('IEC 62304:2006+AMD1:2015');

        // Auto-numbering applied to sections, figure, tables, and reflected in TOC
        expect(markdown).toContain('## 1 Overview');
        expect(markdown).toContain('### 1.1 Architecture View');
        expect(markdown).toContain('## 2 Referenced Standards');
        expect(markdown).toContain('## 3 Abbreviations');
        expect(markdown).toContain('## 4 Glossary');
        expect(markdown).toContain('**Figure 1:** INT-1');
        expect(markdown).toContain('**Table 1**');
        expect(markdown).toContain('**Table 2**');
        expect(markdown).toContain('**Table 3**');
        expect(markdown).toContain('- [1 Overview]');
        expect(markdown).toContain('  - [1.1 Architecture View]');
    });

    it('skips code fences and already-numbered headings when auto-numbering', () => {
        const input = [
            '# Title',
            '## Intro',
            '```markdown',
            '## Not a heading',
            '| A | B |',
            '| --- | --- |',
            '| 1 | 2 |',
            '```',
            '## 2 Already Numbered',
            '![System Context](ctx.svg)',
        ].join('\n');

        const out = autoNumberMarkdown(input, { sections: true, figures: true, tables: true, figureLabel: 'View' });
        expect(out).toContain('## 1 Intro');
        expect(out).toContain('## Not a heading');
        expect(out).not.toContain('**Table 1**');
        expect(out).toContain('## 2 Already Numbered');
        expect(out).toContain('**View 1:** System Context');
    });
});
