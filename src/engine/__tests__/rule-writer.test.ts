// ─── Writing a rule of one's own ─────────────────────────────────────────────
//
// The checks, the rendering and the clause lookup. Writing one through the
// command line is memo-architect's `new rule`, tested there
// (plans/memo-rules-domain-trace-and-editor.md).
// ─────────────────────────────────────────────────────────────────────────────

import { describe, expect, it } from 'vitest';
import { checkNewRule, insertRule, renderRule, resolveClauseReference, type NewRuleRequest } from '../server/rule-writer.js';
import type { ClauseFact } from '../index.js';

const clauses: ClauseFact[] = [
    { qualifiedName: 'memo_artifacts_standards_iso_14971::iso14971::iso14971Clause7', standard: 'ISO 14971:2019', standardName: 'memo_artifacts_standards_iso_14971::iso14971', clauseNumber: '7', title: 'risk control' },
    { qualifiedName: 'memo_artifacts_standards_iec_62304::iec62304::iec62304Clause5::iec62304Clause5_2', standard: 'IEC 62304:2006+AMD1:2015', standardName: 'memo_artifacts_standards_iec_62304::iec62304', clauseNumber: '5.2' },
];
const context = {
    existingIds: new Set(['CR-MED-001']), existingTypeNames: new Set(['HazardMitigationRule']),
    kindNames: new Set(['Hazard', 'Requirement']), clauses,
};
const request = (over: Partial<NewRuleRequest> = {}): NewRuleRequest => ({
    id: 'ORG-001', typeName: 'TwoControls', appliesTo: 'Hazard', predicateExpression: 'mitigates->size() >= 2',
    severity: 'warning', rationaleText: 'SOP 4.1', file: 'model/rules.sysml', ...over,
});

describe('checkNewRule', () => {
    it('accepts a sound rule', () => {
        expect(checkNewRule(request({ enforces: [clauses[0].qualifiedName] }), context)).toBeUndefined();
        expect(checkNewRule(request({ appliesTo: 'Requirement[requirementType=system]' }), context)).toBeUndefined();
        expect(checkNewRule(request({ appliesTo: 'Model' }), context)).toBeUndefined();
    });
    it.each([
        [{ id: 'CR-MED-001' }, 'duplicate-id'],
        [{ id: '1bad' }, 'bad-id'],
        [{ typeName: 'HazardMitigationRule' }, 'duplicate-type-name'],
        [{ typeName: 'lower' }, 'bad-type-name'],
        [{ appliesTo: 'Nope' }, 'unknown-kind'],
        [{ predicateExpression: 'mitigates->size() >=' }, 'invalid-predicate'],
        [{ rationaleText: '  ' }, 'missing-rationale'],
        [{ severity: 'fatal' as 'error' }, 'bad-severity'],
        [{ tailoring: 'invariant' as 'assurance' }, 'bad-tailoring'],
        [{ enforces: ['pkg::gone::c1'] }, 'unknown-clause'],
        [{ file: '../outside.sysml' }, 'bad-file'],
        [{ file: 'model/rules.txt' }, 'bad-file'],
    ] as [Partial<NewRuleRequest>, string][])('refuses %j as %s', (over, code) => {
        expect(checkNewRule(request(over), context)?.code).toBe(code);
    });
});

describe('resolveClauseReference', () => {
    it('finds a clause by qualified name or by standard and number', () => {
        expect(resolveClauseReference(clauses, clauses[1].qualifiedName)).toBe(clauses[1]);
        expect(resolveClauseReference(clauses, '14971 §7')).toBe(clauses[0]);
        expect(resolveClauseReference(clauses, 'IEC 62304:2006+AMD1:2015 §5.2')).toBe(clauses[1]);
    });
    it('finds nothing for a miss or an ambiguity', () => {
        expect(resolveClauseReference(clauses, '14971 §99')).toBeUndefined();
        expect(resolveClauseReference(clauses, 'ISO §7')).toBeDefined();
        expect(resolveClauseReference([...clauses, { ...clauses[0], qualifiedName: 'other::c7' }], '14971 §7')).toBeUndefined();
    });
});

describe('renderRule and insertRule', () => {
    it('states the rule as an organisation rule, with the clause written as a dotted path', () => {
        const { text, imports } = renderRule(request({ enforces: [clauses[1].qualifiedName] }), '');
        expect(text).toContain('constraint def TwoControls :> MemoConsistencyRule');
        expect(text).toContain('attribute domain = RuleDomainKind::organisation;');
        expect(text).toContain('attribute tailoring = RuleTailoringKind::methodology;');
        expect(text).toContain('#EnforcesClause dependency from');
        expect(text).toContain('iec62304::iec62304Clause5::iec62304Clause5_2;');
        expect(imports).toContain('memo_artifacts_standards_iec_62304::*');
    });
    it('escapes quotes in the text it writes', () => {
        expect(renderRule(request({ rationaleText: 'say "no"' }), '').text).toContain('rationaleText = "say \\"no\\"";');
    });
    it('adds the rule and only the imports the file lacks', () => {
        const source = 'package P {\n    private import memo_core_enumerations::*;\n}\n';
        const updated = insertRule(source, request())!;
        expect(updated).toContain('constraint def TwoControls');
        expect(updated.match(/import memo_core_enumerations::\*;/g)).toHaveLength(1);
        expect(updated).toContain('import memo_core_consistency_rules::*;');
    });
    it('writes nothing into a file with no package', () => {
        expect(insertRule('// empty\n', request())).toBeUndefined();
    });
});
