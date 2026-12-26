import { describe, expect, it } from 'vitest';
import { classifyTemplateGrouping, selectEffectiveDhfTemplates } from '../dhf/template-resolver.js';

describe('DHF unified template selection and discipline/V-cycle grouping', () => {
    it('classifies templates by functional discipline and V-cycle stage', () => {
        expect(classifyTemplateGrouping('iso-14971/rmf')).toEqual({ discipline: 'risk', vCycleStage: 'risk' });
        expect(classifyTemplateGrouping('iec-62304/soup-list')).toEqual({ discipline: 'software', vCycleStage: 'implementation' });
        expect(classifyTemplateGrouping('fda-cybersecurity/threat-model')).toEqual({ discipline: 'cybersecurity', vCycleStage: 'release' });
        expect(classifyTemplateGrouping('custom/doc', { discipline: 'clinical', v_cycle_stage: 'validation' })).toEqual({
            discipline: 'clinical',
            vCycleStage: 'validation',
        });
    });

    it('merges jurisdiction defaults with project manifest additions and exclusions', () => {
        const selected = selectEffectiveDhfTemplates({
            baseTemplates: ['21cfr820/design-input', 'iso-14971/rmf', 'iec-62304/srs'],
            manifest: {
                default_groups: ['cybersecurity'],
                groups: {
                    cybersecurity: {
                        documents: [
                            'fda-cybersecurity/sbom',
                            { id: 'iec-62304/srs', template: 'iec-62304/srs', enabled: false },
                        ],
                    },
                    optional: {
                        documents: ['custom/not-selected'],
                    },
                },
            },
        });
        expect(selected).toEqual(['21cfr820/design-input', 'fda-cybersecurity/sbom', 'iso-14971/rmf']);
    });
});
