// DHF_GROUPS used to organize documents by regulatory standard directory. Now it
// groups templates by typical medical-device document categories declared in
// template frontmatter (`category:`), while keeping each template's standard as
// metadata (`t.standard`) and supporting per-user/project toggling of MEMO
// built-in templates via buildCategoriesForWizard.

import { describe, it, expect } from 'vitest';
import { DHF_GROUPS, buildCategoriesForWizard, groupColorForLabel, prefixFromTitle } from '../dhf-groups';
import { getBuiltInTemplate, listBuiltInTemplates } from '../built-in-templates';

describe('derived DHF categories', () => {
    it('groups shipped templates by medical-device document category rather than regulation codes', () => {
        const categories = new Set(listBuiltInTemplates().map(t => t.category).filter(Boolean));
        expect(categories.size).toBe(9);
        expect(DHF_GROUPS.map(g => g.label)).toEqual([
            'Project Management & Planning',
            'Needs & Requirements',
            'Architecture & Design',
            'Risk & Safety',
            'Verification & Validation',
            'Reports & Studies',
            'Labeling & User Documentation',
            'Cybersecurity & Post-Market',
            'Regulatory & Compliance',
        ]);
        // Every shipped non-snippet template appears once across DHF_GROUPS.
        const total = DHF_GROUPS.reduce((sum, g) => sum + g.templates.length, 0);
        expect(total).toBe(listBuiltInTemplates().length);
    });

    it('offers only templates that actually load', () => {
        const blank: string[] = [];
        for (const group of DHF_GROUPS) {
            for (const t of group.templates) {
                if (getBuiltInTemplate(t.id) === null) blank.push(t.id);
            }
        }
        expect(blank).toEqual([]);
    });

    it('keeps each template standard designation on the template item', () => {
        const arch = DHF_GROUPS.find(g => g.label === 'Architecture & Design');
        const swArch = arch?.templates.find(t => t.id === 'iec-62304/sad');
        expect(swArch?.title).toBe('Software Architecture Description');
        expect(swArch?.standard).toBe('IEC 62304');
    });

    it('excludes shared snippets from categories', () => {
        const allIds = DHF_GROUPS.flatMap(g => g.templates.map(t => t.id));
        expect(allIds.some(id => id.startsWith('shared/'))).toBe(false);
    });

    it('gives every category a title and prefix for each template', () => {
        for (const group of DHF_GROUPS) {
            expect(group.templates.length, group.id).toBeGreaterThan(0);
            for (const t of group.templates) {
                expect(t.title, t.id).toBeTruthy();
                expect(t.prefix, t.id).toBeTruthy();
            }
        }
    });

    it('keeps a group color stable across calls', () => {
        const first = DHF_GROUPS.map(g => g.color);
        expect(DHF_GROUPS.map(g => g.color)).toEqual(first);
        expect(groupColorForLabel('No Such Category')).toBe('#6B7280');
        expect(groupColorForLabel(DHF_GROUPS[0].label)).toBe(DHF_GROUPS[0].color);
    });

    it('derives an id prefix from a title', () => {
        expect(prefixFromTitle('Risk Management Plan')).toBe('RMP');
        expect(prefixFromTitle('Notes')).toBe('NOT');
    });

    it('merges project templates, adds custom/uncategorized categories, and omits empty categories when MEMO templates are hidden', () => {
        const repo = [
            { path: 'dhf/templates/sas.md', title: 'Software Architecture Spec', category: 'Architecture & Design', standard: 'IEC 62304:2006' },
            { path: 'dhf/templates/clinical.md', title: 'Clinical Study Summary', category: 'Clinical Operations' },
            { path: 'dhf/templates/notes.md', title: 'Release Notes Checklist' },
        ];
        const withMemo = buildCategoriesForWizard(repo, true);
        expect(withMemo.find(c => c.label === 'Clinical Operations')?.projectTemplates).toHaveLength(1);
        const archWithMemo = withMemo.find(c => c.label === 'Architecture & Design')!;
        expect(archWithMemo.projectTemplates).toHaveLength(1);
        expect(archWithMemo.memoTemplates.length).toBeGreaterThan(0);
        expect(withMemo.find(c => c.id === 'uncategorized')?.projectTemplates).toHaveLength(1);

        const withoutMemo = buildCategoriesForWizard(repo, false);
        expect(withoutMemo.every(c => c.memoTemplates.length === 0)).toBe(true);
        // Only categories containing project templates appear when MEMO templates are hidden.
        expect(withoutMemo.map(c => c.label)).toEqual([
            'Clinical Operations',
            'Architecture & Design',
            'Uncategorized',
        ]);
    });
});
