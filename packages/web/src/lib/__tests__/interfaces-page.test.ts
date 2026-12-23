import { describe, it, expect } from 'vitest';
import { interfacesDocument, type MemoModelDTO } from '@engine/browser';
import {
    defaultInterfacesTitle, documentSystemFor, interfaceDocumentContent, interfaceDocuments, interfacesQueryIn, nextInterfaceDocumentId,
    savedInterfaces, sameQuery, INTERFACE_GROUP, INTERFACE_TEMPLATE,
} from '../interfaces-page';
import { renderDashboardHtml, renderDhfDocumentHtml } from '../../dhf/document-renderer';
import type { DhfDoc, DhfSettings } from '../../store/model-store';

const el = (id: string, construct: string, extra: Record<string, unknown> = {}) =>
    ({ id, name: id.split('::').pop(), construct, kind: 'Part', attributes: {}, ...extra });

const kinds = [
    { name: 'MemoPort', construct: 'port def' },
    { name: 'SoftwarePort', label: 'Software port', construct: 'port def', superType: 'MemoPort', layer: 'logical' },
    { name: 'PhysicalPort', label: 'Physical port', construct: 'port def', superType: 'MemoPort', layer: 'realization' },
];

const model = {
    registries: { kinds },
    elements: {
        'p::lidar': el('p::lidar', 'part', { layer: 'logical', doc: 'Scans the room.' }),
        'p::lidar::scanOut': el('p::lidar::scanOut', 'port', { owner: 'p::lidar' }),
        'p::nav': el('p::nav', 'part', { layer: 'logical' }),
        'p::nav::scanIn': el('p::nav::scanIn', 'port', { owner: 'p::nav' }),
    },
    relationships: [{
        id: 'p::scanToNav', shortName: 'scanToNav', type: 'interface', kind: 'RosTopicInterface',
        sourceId: 'p::lidar', targetId: 'p::nav', sourceEnd: '', targetEnd: '', file: 'x',
        sourcePortId: 'p::lidar::scanOut', targetPortId: 'p::nav::scanIn', doc: 'Laser scans, 10 Hz.',
    }],
    errors: [],
} as unknown as MemoModelDTO;

const settings = {} as DhfSettings;
const docOf = (id: string, content: string, extra: Partial<DhfDoc> = {}): DhfDoc =>
    ({ id, title: id, group: INTERFACE_GROUP, templateId: INTERFACE_TEMPLATE, content, createdAt: 0, authors: '', approvers: '', ...extra });

describe('an interface document', () => {
    it('is a write-up around a select: interfaces block, which asks the question rather than copying the answer', () => {
        const md = interfaceDocumentContent(model, { of: 'p::lidar', with: 'p::nav' }, 'DOC-ICD-001', 'Lidar and nav');
        expect(md).toContain('id: DOC-ICD-001');
        expect(md).toContain(`template: ${INTERFACE_TEMPLATE}`);
        // A section per block, each under its own heading, in the order an architect explains a part.
        const headings = ['## Overview', '## Ports', '## Port descriptions', '## Connected parts', '## Characteristics', '## Gaps in the model', '## Notes'];
        expect(headings.map(h => md.indexOf(h))).toEqual(headings.map(h => md.indexOf(h)).sort((x, y) => x - y));
        expect(md.indexOf('## Overview')).toBeGreaterThan(0);
        expect(md).toContain('```memo-query\nselect: interfaces\nof: p::lidar\nwith: p::nav\nsections: overview\n```');
        expect(md).toContain('```memo-query\nselect: interfaces\nof: p::lidar\nwith: p::nav\nsections: port-details\n```');
        expect(md).not.toContain('scanToNav');
        expect(interfacesQueryIn(md)).toEqual({ of: 'p::lidar', with: 'p::nav' });
    });

    it('renders, in the app, each section memo-tools writes: the part, its ports, each port\'s description', () => {
        const query = { of: 'p::lidar', with: 'p::nav' };
        const content = interfaceDocumentContent(model, query, 'DOC-ICD-001', 'Lidar and nav');
        const html = renderDhfDocumentHtml(content, model, settings, docOf('DOC-ICD-001', content));
        // The write-up stays, the block is replaced by the answer.
        expect(html).toContain('<h2>Ports</h2>');
        expect(html).not.toContain('select: interfaces');
        expect(html).toContain('scanToNav');
        expect(html).toContain('Laser scans, 10 Hz.');
        // Each block writes only its own section: the part's description is said once, in the overview.
        expect(html.split('Scans the room.')).toHaveLength(2);
        // The same writer as the command line: what it writes for the question, the page shows.
        const section = renderDashboardHtml(interfacesDocument(model, query, { sections: ['ports'] }).markdown, model, settings);
        const table = /<table[\s\S]*?<\/table>/.exec(section)?.[0];
        expect(table).toBeTruthy();
        expect(html).toContain(table!);
    });

    it('honours limit: as the command line does, and counts what it leaves out', () => {
        const block = '```memo-query\nselect: interfaces\nof: p::lidar\nlimit: 0\ndisplay: table\n```';
        const html = renderDashboardHtml(block, model, settings);
        expect(html).not.toContain('scanToNav');
        expect(html).toContain('1 more port not described here');
    });

    it('says so when a part is gone, rather than drawing an empty table', () => {
        const html = renderDashboardHtml('```memo-query\nselect: interfaces\nof: p::missing\n```', model, settings);
        expect(html).toContain('p::missing not found');
        expect(renderDashboardHtml('```memo-query\nselect: interfaces\nof: p::lidar\nsections: ports, extras\n```', model, settings)).toContain('unknown section extras');
    });

    it('keeps one port family when the question names it, and says so when none is on it', () => {
        const md = interfaceDocumentContent(model, { of: 'p::lidar', ports: 'PhysicalPort' }, 'X', 'Lidar');
        expect(md).toContain('ports: PhysicalPort');
        expect(md).toContain('those of type Physical');
        const html = renderDhfDocumentHtml(md, model, settings, docOf('X', md));
        expect(html).toContain('has no ports of type Physical');
        expect(defaultInterfacesTitle(model, { of: 'p::lidar' })).toBe('Interfaces of lidar');
        expect(defaultInterfacesTitle(model, { of: 'p::lidar', ports: 'PhysicalPort' })).toBe('Interfaces of lidar (Physical)');
    });
});

describe('finding the kept questions', () => {
    it('lists interface documents by their block, and ignores other documents', () => {
        const icd = docOf('DOC-ICD-001', interfaceDocumentContent(model, { of: 'p::lidar' }, 'DOC-ICD-001', 'Lidar'));
        const plan = docOf('DOC-RMP-001', '# Risk plan\n\nNothing here.', { group: 'Risk Management', templateId: 'iso-14971/rmp' });
        // A document elsewhere may hold the block in one of its sections; it is not an interface document.
        const sad = docOf('DOC-SAD-001', interfaceDocumentContent(model, { of: 'p::nav' }, 'DOC-SAD-001', 'Architecture'), { group: 'Design', templateId: 'x' });
        expect(interfaceDocuments([icd, plan, sad]).map(f => f.source === 'document' && f.doc.id)).toEqual(['DOC-ICD-001']);
    });

    it('still finds the pages saved as dashboards before documents held them', () => {
        const dash = (id: string, content: string) => ({ id, scope: 'user', title: id, content, path: `dashboards/user/${id}.md`, updatedAt: 0 } as const);
        const found = savedInterfaces([dash('one', '# Lidar\n\n{{interfaces:p::lidar | p::nav}}\n'), dash('two', '# Notes\n\nNothing here.')]);
        expect(found).toHaveLength(1);
        expect(found[0].query).toEqual({ of: 'p::lidar', with: 'p::nav' });
        expect(sameQuery(found[0].query, { of: 'p::lidar', with: 'p::nav' })).toBe(true);
        expect(sameQuery(found[0].query, { of: 'p::lidar' })).toBe(false);
        expect(sameQuery({ of: 'p::lidar', ports: 'A, B' }, { of: 'p::lidar', ports: 'B,A' })).toBe(true);
        expect(sameQuery({ of: 'p::lidar', ports: 'A, B' }, { of: 'p::lidar', ports: 'A' })).toBe(false);
    });

    it('files a document under the narrowest system holding the part, never a virtual one', () => {
        const withSystems = {
            ...model,
            workspaceMembership: {
                workspaces: [
                    { root: 'p::SoS', scope: 'sos', name: 'SoS' },
                    { root: 'p::Robot', scope: 'system', name: 'Robot', parents: ['p::SoS'] },
                    { root: 'p::Sensors', scope: 'virtual', name: 'Sensors', parents: ['p::SoS'] },
                ],
                membership: { 'p::lidar': ['p::SoS', 'p::Sensors', 'p::Robot'], 'p::nav': ['p::Sensors'] },
                shared: [], unassigned: [], definitionOf: {}, missingSystem: false,
            },
        } as unknown as MemoModelDTO;
        expect(documentSystemFor(withSystems, 'p::lidar')).toBe('p::Robot');
        expect(documentSystemFor(withSystems, 'p::nav')).toBeUndefined();
        expect(documentSystemFor(model, 'p::lidar')).toBeUndefined();
    });

    it('numbers a new document after the ones there are, under the project\'s prefix', () => {
        expect(nextInterfaceDocumentId([], '')).toBe('DOC-ICD-001');
        expect(nextInterfaceDocumentId([docOf('ACME-ICD-001', ''), docOf('ACME-ICD-003', '')], 'ACME')).toBe('ACME-ICD-002');
    });
});
