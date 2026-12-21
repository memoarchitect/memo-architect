import { expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { riskAnalysis } from '../lib/risk-analysis';

it('keeps residual risk separate and exposes linked controls from either end', () => {
    const model = {
        elements: {
            risk: { id: 'risk', kind: 'Risk', attributes: { riskLevel: 'Level::medium' } },
            residual: { id: 'residual', kind: 'ResidualRisk' },
            control: { id: 'control', kind: 'RiskControlMeasure' },
        },
        relationships: [{ type: 'mitigates', sourceId: 'control', targetId: 'risk' }],
    } as unknown as MemoModelDTO;
    const [, estimates, controls, residual] = riskAnalysis(model, null, ['Risk', 'ResidualRisk', 'RiskControlMeasure']);
    expect(estimates.rows).toHaveLength(1);
    expect(estimates.rows[0].estimate).toBe('medium');
    expect(estimates.rows[0].related[0].id).toBe('control');
    expect(controls.rows[0].related[0].id).toBe('risk');
    expect(residual.rows[0].element.id).toBe('residual');
});
