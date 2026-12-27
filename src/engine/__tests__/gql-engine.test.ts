import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { executeGqlQuery, formatGqlResult, GqlQueryError, inferDisplayFormat, renderGraphQuery, validateGraphSpec } from '../dhf/gql-engine.js';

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

    it('counts elements, not their names', () => {
        const model = sampleModel();
        model.elements['m::req3'] = el('m::req3', 'SystemRequirement', 'Display battery level', { safetyClass: 'SafetyClassKind::A' });
        const one = (query: string) => executeGqlQuery(query, model).rows;
        expect(one('MATCH (r:Requirement) RETURN COUNT(r) AS N')).toEqual([{ N: 3 }]);
        expect(one('MATCH (r:Requirement) RETURN COUNT(DISTINCT r) AS N')).toEqual([{ N: 3 }]);
        expect(one('MATCH (r:Requirement) RETURN COUNT(r.status) AS N')).toEqual([{ N: 2 }]);
        expect(one('MATCH (r:Requirement) RETURN COUNT(DISTINCT r.safetyClass) AS N')).toEqual([{ N: 2 }]);
        expect(one('MATCH (r:Requirement) RETURN DISTINCT r AS R')).toHaveLength(3);
        expect(one('MATCH (r:Requirement) RETURN DISTINCT r.name AS R')).toHaveLength(2);
        // Joined twice, still one requirement.
        expect(one('MATCH (r:Requirement)-[]->(x) RETURN r.name AS R, COUNT(r) AS N, COUNT(*) AS Links')).toEqual([{ R: 'Prevent over-infusion', N: 1, Links: 2 }]);
        expect(renderGraphQuery({ query: 'MATCH (r:Requirement) RETURN COUNT(r) AS N', display: 'count', label: 'Requirements' }, model)).toContain('**Requirements:** 3');
    });

    it('selects nothing by comparing a value that is missing', () => {
        const names = (where: string) => executeGqlQuery(`MATCH (e) WHERE ${where} RETURN e.name AS N`, sampleModel()).rows.map(r => r.N);
        expect(names("e.status <> 'draft'")).toEqual(['Prevent over-infusion', 'Flow Controller']);
        expect(names("NOT (e.status = 'draft')")).toEqual(['Prevent over-infusion', 'Flow Controller']);
        expect(names("e.status <> 'draft' OR e.status IS NULL")).toHaveLength(3);
        expect(names("e.safetyClass = 'SafetyClassKind::C'")).toEqual(['Prevent over-infusion']);
    });

    it.each([
        ['MATCH (r:Requirment) RETURN r.name', '`Requirment` is not a kind'],
        ['MATCH (r:Requirement)-[:satisfiedBi]->(c) RETURN r.name', '`satisfiedBi` is not a relationship'],
        ['MATCH (r:Requirement) RETURN r.saftyClass', 'no Requirement has an attribute `saftyClass`'],
        ["MATCH (r:Requirement) WHERE r.saftyClass = 'C' RETURN r.name", 'no Requirement has an attribute `saftyClass`'],
        ['MATCH (r:Requirement) RETURN q.name', '`q` is not a variable'],
        ['MATCH (r:Requirement) WHERE r.status = draft RETURN r.name', '`draft` is not a variable of the MATCH pattern; write a text in quotes'],
        ['MATCH (r:Requirement) WHERE r.status = $state RETURN r.name', '`$state` has no value'],
        ['MATCH (r:Requirement) RETURN r.name AS N ORDER BY Nam', '`Nam` is not a column'],
    ])('refuses %s', (query, message) => {
        const model = sampleModel();
        const registries = model.registries as unknown as { kinds: object[]; relationships: object[] };
        Object.assign(registries.kinds[0], { attributes: [{ name: 'safetyClass', multiplicity: { lower: 0, upper: 1 } }] });
        registries.relationships = [{ name: 'SatisfiedBy' }, { name: 'VerifiedBy' }];
        expect(() => executeGqlQuery(query, model)).toThrow(message);
        // What is declared is accepted, whether or not an element states it.
        expect(() => executeGqlQuery("MATCH (r:SystemRequirement)-[:verifiedBy]->(v) WHERE r.safetyClass = 'draft and q.x' RETURN r.safetyClass, r.providedId ORDER BY r.safetyClass", model)).not.toThrow();
    });

    it('refuses a directive that does nothing in a graph query', () => {
        const query = 'MATCH (r:Requirement) RETURN r.name AS Name';
        expect(validateGraphSpec({ query, display: 'grouped', group_by: 'Name' })).toEqual([]);
        expect(validateGraphSpec({ query, clauses: ['5.3'] } as never)[0]).toContain('unknown directive `clauses:`');
        expect(validateGraphSpec({ query, display: 'metric', group_by: 'Nme' })).toHaveLength(2);
    });
});
