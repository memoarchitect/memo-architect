// The built-in template loader resolves DHF markdown out of the ontology
// package with an `import.meta.glob` literal. A glob that matches nothing is
// not a build error, so when the templates moved to `src/artifacts/templates/dhf/`
// the loader kept pointing at the old `src/compliance/dhf-templates/` path and
// every template in the New Document wizard came up blank — with nothing red
// anywhere. These tests are the tripwire for the next such move.

import { describe, it, expect } from 'vitest';
import { builtInTemplateCount, disciplinesOf, getBuiltInTemplate, listBuiltInTemplates } from '../built-in-templates';
import { createWorkbenchDocuments } from '../workbench-documents';

describe('built-in DHF templates', () => {
    it('resolves the ontology template directory at all', () => {
        expect(builtInTemplateCount).toBeGreaterThan(0);
    });

    it('loads a known template by id', () => {
        const rmp = getBuiltInTemplate('iso-14971/rmp');
        expect(rmp).not.toBeNull();
        expect(rmp!.length).toBeGreaterThan(0);
    });

    it('resolves {{include:}} directives rather than leaving them in the body', () => {
        const rmp = getBuiltInTemplate('iso-14971/rmp');
        expect(rmp).not.toMatch(/\{\{include:/);
    });

    it('returns null for an unknown template id', () => {
        expect(getBuiltInTemplate('no-such-standard/no-such-doc')).toBeNull();
    });

    it('reads disciplines and document_kind from built-in template frontmatter', () => {
        const templates = listBuiltInTemplates();
        const threat = templates.find(t => t.id === 'fda-cybersecurity/threat-model');
        expect(threat?.disciplines).toEqual(['disciplineSafetyRisk', 'disciplineCybersecurity']);
        expect(threat?.documentKind).toBe('threatModel');

        const fmea = templates.find(t => t.id === 'iso-14971/fmea');
        expect(fmea?.disciplines).toEqual(['disciplineSafetyRisk']);
        expect(fmea?.documentKind).toBe('failureModeEffectsAnalysis');
    });

    it('extracts disciplines from document frontmatter and carries them into new workbench documents', () => {
        const raw = '---\nid: custom\ndisciplines: ["disciplineCybersecurity"]\n---\n\n# Heading\n';
        expect(disciplinesOf(raw)).toEqual(['disciplineCybersecurity']);
        expect(disciplinesOf('# No frontmatter\n')).toEqual([]);

        const created = createWorkbenchDocuments([], 'DOC', [{
            title: 'Custom Security Doc',
            prefix: 'SEC',
            templateId: 'repo:dhf/templates/custom.md',
            groupLabel: 'Cybersecurity & Post-Market',
            content: raw,
        }]);
        expect(created).toHaveLength(1);
        expect(disciplinesOf(created[0].content)).toEqual(['disciplineCybersecurity']);
    });
});
