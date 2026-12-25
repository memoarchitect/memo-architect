import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { executeGqlQuery, formatGqlResult, GqlQueryError, inferDisplayFormat } from '../dhf/gql-engine.js';

function el(id: string, kind: string, name: string, attributes: Record<string, string> = {}): MemoElement {
    return {
        id,
        name,
        kind,
        construct: 'part',
        layer: 'requirements',
        file: 'model/test.sysml',
        package: 'test',
        attributes,
    } as MemoElement;
}

function sampleModel(): MemoModelDTO {
    return {
        elements: {
            'm::req1': el('m::req1', 'SafetyRequirement', 'Prevent over-infusion', { safetyClass: 'SafetyClassKind::C', status: 'ElementStatusKind::approved' }),
            'm::req2': el('m::req2', 'SystemRequirement', 'Display battery level', { safetyClass: 'SafetyClassKind::A', status: 'ElementStatusKind::draft' }),
            'm::ctrl': el('m::ctrl', 'LogicalComponent', 'Flow Controller', { status: 'ElementStatusKind::released' }),
            'm::vc1': el('m::vc1', 'VerificationCase', 'Over-infusion bench test', {}),
        },
        relationships: [
            { id: 'r1', type: 'satisfiedBy', sourceId: 'm::req1', targetId: 'm::ctrl' },
            { id: 'r2', type: 'verifiedBy', sourceId: 'm::req1', targetId: 'm::vc1' },
        ],
        registries: {
            kinds: [
                { name: 'Requirement', label: 'Requirement', layer: 'requirements' },
                { name: 'SafetyRequirement', label: 'Safety requirement', layer: 'requirements', superType: 'Requirement' },
                { name: 'SystemRequirement', label: 'System requirement', layer: 'requirements', superType: 'Requirement' },
                { name: 'LogicalComponent', label: 'Logical component', layer: 'logical' },
                { name: 'VerificationCase', label: 'Verification case', layer: 'verification' },
            ],
            relationships: [],
        },
    } as unknown as MemoModelDTO;
}

describe('ISO GQL / openCypher in-memory query engine', () => {
    it('matches specialized node kinds and filters by WHERE and $params', () => {
        const res = executeGqlQuery(
            "MATCH (r:Requirement) WHERE r.safetyClass = $cls RETURN r.name AS Requirement, r.status AS Status",
            sampleModel(),
            { cls: 'C' },
        );
        expect(res.columns).toEqual(['Requirement', 'Status']);
        expect(res.rows).toEqual([{ Requirement: 'Prevent over-infusion', Status: 'approved' }]);
    });

    it('traverses multi-hop paths across elements and relationships', () => {
        const res = executeGqlQuery(
            'MATCH (r:Requirement)-[:satisfiedBy]->(c:LogicalComponent), (r)-[:verifiedBy]->(v:VerificationCase) RETURN r.name AS Req, c.name AS Design, v.name AS Test',
            sampleModel(),
        );
        expect(res.rows).toEqual([
            { Req: 'Prevent over-infusion', Design: 'Flow Controller', Test: 'Over-infusion bench test' },
        ]);
    });

    it('supports COUNT aggregation, ORDER BY, and LIMIT', () => {
        const countRes = executeGqlQuery('MATCH (r:Requirement) RETURN COUNT(r) AS Total', sampleModel());
        expect(countRes.rows).toEqual([{ Total: 2 }]);

        const limited = executeGqlQuery('MATCH (r:Requirement) RETURN r.name AS Name ORDER BY Name ASC LIMIT 1', sampleModel());
        expect(limited.rows).toEqual([{ Name: 'Display battery level' }]);
    });

    it('rejects invalid syntax strictly with GqlQueryError', () => {
        expect(() => executeGqlQuery('SELECT * FROM Requirement', sampleModel())).toThrow(GqlQueryError);
    });

    it('renders results in multiple display formats (table, list, matrix, cards, count, json, csv)', () => {
        const res = executeGqlQuery(
            'MATCH (r:Requirement)-[:satisfiedBy]->(c:LogicalComponent) RETURN r.name AS Req, c.name AS Component',
            sampleModel(),
        );
        expect(formatGqlResult(res, 'table')).toContain('| Req | Component |');
        expect(formatGqlResult(res, 'list')).toContain('- **Prevent over-infusion** — Component: Flow Controller');
        expect(formatGqlResult(res, 'matrix')).toContain('| Prevent over-infusion | ✓ |');
        expect(formatGqlResult(res, 'cards')).toContain('#### Prevent over-infusion');
        expect(formatGqlResult(res, 'count', { label: 'Traced' })).toContain('**Traced:** 1');
        expect(formatGqlResult(res, 'json')).toContain('"Prevent over-infusion"');
        expect(formatGqlResult(res, 'csv')).toBe('Req,Component\nPrevent over-infusion,Flow Controller');
        expect(formatGqlResult(res, 'graph')).toContain('flowchart LR');
        expect(formatGqlResult(res, 'graph')).toContain('n0["Prevent over-infusion"]');
    });

    it('renders Mermaid bar/line charts and infers display format automatically from data shape', () => {
        const grouped = executeGqlQuery(
            'MATCH (r:Requirement) RETURN r.safetyClass AS Class, COUNT(r) AS Requirements ORDER BY Class ASC',
            sampleModel(),
        );
        expect(inferDisplayFormat(grouped)).toBe('chart');
        const chartMd = formatGqlResult(grouped, 'auto', { title: 'Requirements by Safety Class' });
        expect(chartMd).toContain('xychart-beta');
        expect(chartMd).toContain('bar [1, 1]');

        const lineMd = formatGqlResult(grouped, 'line');
        expect(lineMd).toContain('line [1, 1]');

        const edgeRes = executeGqlQuery(
            'MATCH (r:Requirement)-[rel:satisfiedBy]->(c:LogicalComponent) RETURN r.name AS Req, rel.type AS Relation, c.name AS Component',
            sampleModel(),
        );
        expect(inferDisplayFormat(edgeRes, { hasEdges: true })).toBe('graph');
        expect(formatGqlResult(edgeRes, 'auto', { hasEdges: true })).toContain('-->|"satisfiedBy"|');
    });
});
