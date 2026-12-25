import { describe, expect, it } from 'vitest';
import { buildGlossaryAndAcronyms, glossaryToMarkdown } from '../glossary-index';

describe('glossary-index', () => {
    it('extracts glossary terms, parenthetical acronym expansions, and markdown export', () => {
        const elements: any[] = [
            {
                id: 'pkg::pump', shortId: 'SYS-1', name: 'InfusionPump', kind: 'System', layer: 'logical',
                doc: 'Programmable pump controlled by the Continuous Infusion Unit (CIU) with SOUP monitoring.',
                attributes: { label: 'Infusion Pump', shortDescription: 'Primary fluid delivery device' },
            },
            {
                id: 'pkg::soup', shortId: 'SW-1', name: 'SoupMonitor', kind: 'SoftwareComponent', layer: 'implementation',
                doc: 'Monitors SOUP (Software of Unknown Provenance) versions.',
                attributes: { label: 'SOUP Monitor' },
            },
            {
                id: 'pkg::anatomy1', shortId: 'ANT-1', name: 'LeftAtrium', kind: 'AnatomyEntity', layer: 'core',
                doc: '',
                attributes: { label: 'Left atrium' },
            },
        ];

        const { glossary, acronyms } = buildGlossaryAndAcronyms(elements);
        expect(glossary.map(g => g.term)).toEqual(['Infusion Pump', 'Left atrium', 'SOUP Monitor']);

        const ciu = acronyms.find(a => a.acronym === 'CIU');
        expect(ciu?.expansion).toBe('Continuous Infusion Unit');

        const soup = acronyms.find(a => a.acronym === 'SOUP');
        expect(soup?.expansion).toBe('Software of Unknown Provenance');
        expect(soup?.occurrences).toHaveLength(2);

        const md = glossaryToMarkdown(glossary, acronyms);
        expect(md).toContain('| CIU | Continuous Infusion Unit |');
        expect(md).toContain('| Infusion Pump | System | logical |');
    });
});
