import { describe, expect, it } from 'vitest';
import type { DiagramDTO, MemoElement, MemoModelDTO, MemoRelationship, WorkspaceMembershipDTO } from '@engine/browser';
import { explorerTaxonomy } from '../components/ExplorerPanel';
import { guideWorkspaceName, idsInWorkspace, scopeModel, unlinkedPackageElements, validationForWorkspace, workspaceOptions } from '../lib/workspace-scope';

const el = (id: string): MemoElement => ({
    id, name: id, kind: 'LogicalComponent', construct: 'part', layer: 'logical', file: 'm.sysml', attributes: {},
});
const rel = (id: string, sourceId: string, targetId: string): MemoRelationship => ({
    id, type: 'allocatedTo', sourceId, targetId, sourceEnd: '', targetEnd: '', file: 'm.sysml',
});

const membership: WorkspaceMembershipDTO = {
    workspaces: [
        { root: 'Pump', scope: 'system', name: 'Pump' },
        { root: 'Lab', scope: 'sos', name: 'Lab' },
        { root: 'Gen', scope: 'system', name: 'Generator' },
    ],
    membership: {
        Pump: ['Pump'], pumpPart: ['Pump'], cable: ['Pump', 'Gen'],
        Gen: ['Gen'], genPart: ['Gen'], Lab: ['Lab'], labUc: ['Lab'],
    },
    shared: ['cable'],
    unassigned: ['stray'],
    definitionOf: {},
    missingSystem: false,
};
const model = {
    elements: Object.fromEntries(['Pump', 'pumpPart', 'cable', 'Gen', 'genPart', 'Lab', 'labUc', 'stray'].map(id => [id, el(id)])),
    relationships: [rel('r1', 'pumpPart', 'cable'), rel('r2', 'genPart', 'cable'), rel('r3', 'pumpPart', 'genPart')],
    errors: [], workspaceMembership: membership,
} as MemoModelDTO;

describe('which part of the model a workspace shows', () => {
    it('uses the same functional allocation boundary in the global explorer display as the guided layer', () => {
        const source = { ...model,
            registries: { kinds: [{ name: 'MemoFunction' }, { name: 'SystemFunction', superType: 'MemoFunction' }], relationships: [] },
            elements: { ...model.elements, rootFn: { ...el('rootFn'), kind: 'SystemFunction' }, ownFn: { ...el('ownFn'), kind: 'SystemFunction' }, foreignFn: { ...el('foreignFn'), kind: 'SystemFunction' } },
            relationships: [...model.relationships, rel('allocRootPump', 'rootFn', 'Pump'), rel('allocRootGen', 'rootFn', 'Gen'),
                { ...rel('own', 'rootFn', 'ownFn'), type: 'composes' }, { ...rel('foreign', 'rootFn', 'foreignFn'), type: 'composes' }, rel('allocOwn', 'ownFn', 'Pump'), rel('allocForeign', 'foreignFn', 'Gen')],
            workspaceMembership: { ...membership, membership: { ...membership.membership, rootFn: ['Pump', 'Gen'], ownFn: ['Pump', 'Gen'], foreignFn: ['Pump', 'Gen'] } },
        } as unknown as MemoModelDTO;
        source.relationships.filter(edge => edge.id.startsWith('alloc')).forEach(edge => edge.type = 'allocatedTo');
        const scoped = scopeModel(source, 'Pump');
        expect(scoped.elements.ownFn).toBeDefined(); expect(scoped.elements.foreignFn).toBeUndefined();
        expect(source.elements.foreignFn).toBeDefined();
        expect(scopeModel(scoped, 'Pump')).toBe(scoped);
        expect(scopeModel(scoped, null)).toBe(source);
    });

    it('lists the system of systems before the systems, each by name', () => {
        expect(workspaceOptions(membership).map(o => o.name)).toEqual(['Lab', 'Generator', 'Pump']);
        expect(workspaceOptions(undefined)).toEqual([]);
    });

    it('shows a system what it holds, shared elements included, and drops the links that leave it', () => {
        const scoped = scopeModel(model, 'Pump');
        expect(Object.keys(scoped.elements).sort()).toEqual(['Pump', 'cable', 'pumpPart']);
        expect(scoped.relationships.map(r => r.id)).toEqual(['r1']);
    });

    it('includes elements from a system package home in its workspace and reports unlinked ones', () => {
        const withHome: MemoModelDTO = {
            ...model,
            elements: { ...model.elements, pumpDraft: el('pumpDraft') },
            workspaceMembership: { ...membership, home: { pumpDraft: 'Pump', pumpPart: 'Pump' } },
        };
        const scoped = scopeModel(withHome, 'Pump');
        expect(Object.keys(scoped.elements).sort()).toEqual(['Pump', 'cable', 'pumpDraft', 'pumpPart']);
        expect(unlinkedPackageElements(withHome, 'Pump')).toEqual(['pumpDraft']);
        expect(unlinkedPackageElements(withHome, 'Gen')).toEqual([]);
    });

    it('shows the system of systems its own elements and the Unassigned group', () => {
        expect([...idsInWorkspace(membership, 'Lab')!].sort()).toEqual(['Lab', 'labUc', 'stray']);
        expect(Object.keys(scopeModel(model, 'Gen').elements)).not.toContain('stray');
    });

    it('shows the whole model when none is chosen, or the choice is no longer in it', () => {
        expect(scopeModel(model, null)).toBe(model);
        expect(scopeModel(model, 'Removed')).toBe(model);
        expect(scopeModel({ ...model, workspaceMembership: undefined }, 'Pump').elements).toBe(model.elements);
    });

    it('asks the Guide for the whole model when the saved system is no longer in it', () => {
        expect(guideWorkspaceName(model, 'Gen')).toBe('Gen');
        expect(guideWorkspaceName(model, 'Removed')).toBeNull();
        expect(guideWorkspaceName(model, null)).toBeNull();
        expect(guideWorkspaceName(undefined, 'Pump')).toBeNull();
    });

    it('returns the same scoped model for the same choice', () => {
        expect(scopeModel(model, 'Pump')).toBe(scopeModel(model, 'Pump'));
    });
});

describe('validationForWorkspace', () => {
    const whole = { violations: [{ ruleId: 'A' }, { ruleId: 'B' }], byWorkspace: { Gen: { violations: [{ ruleId: 'B' }] } } } as any;

    it("returns the workspace's own result, computed by memo-tools, not a filter of the whole one", () => {
        expect(validationForWorkspace(whole, 'Gen')).toBe(whole.byWorkspace.Gen);
    });

    it('returns the whole result for no workspace, or one the server sent no result for', () => {
        expect(validationForWorkspace(whole, null)).toBe(whole);
        expect(validationForWorkspace(whole, 'Pump')).toBe(whole);
        expect(validationForWorkspace(null, 'Gen')).toBeNull();
    });
});

describe('explorerTaxonomy', () => {
    const pkg = (name: string, layers: { id: string; kinds: { name: string; group?: string }[] }[]) =>
        ({ name, layers, explorerPlacements: [], layerPalette: [] }) as never;

    it('keeps a classified placement when a later package lists the same kind unclassified', () => {
        const taxonomy = explorerTaxonomy([
            pkg('ontology', [{ id: 'methodology', kinds: [{ name: 'ModelMethodBinding', group: 'methodology' }] }]),
            pkg('methodology-default', [{ id: 'core', kinds: [{ name: 'ModelMethodBinding' }] }]),
        ]);
        expect(taxonomy.byKind.get('ModelMethodBinding')).toEqual({ domain: 'methodology', group: 'methodology' });
    });

    it('lets a classified placement replace an unclassified one listed first', () => {
        const taxonomy = explorerTaxonomy([
            pkg('methodology-default', [{ id: 'core', kinds: [{ name: 'ModelMethodBinding' }] }]),
            pkg('ontology', [{ id: 'methodology', kinds: [{ name: 'ModelMethodBinding', group: 'methodology' }] }]),
        ]);
        expect(taxonomy.byKind.get('ModelMethodBinding')).toEqual({ domain: 'methodology', group: 'methodology' });
    });
});

describe('which views a workspace lists', () => {
    const view = (id: string, elementIds: string[]) => ({ id, name: id, diagramType: 'general', viewpointId: 'vp', elementIds }) as unknown as DiagramDTO;
    const homes = { Pump: 'Pump', pumpPart: 'Pump', cable: 'Lab', Gen: 'Gen', genPart: 'Gen', Lab: 'Lab', labUc: 'Lab' };
    const withViews = (home?: Record<string, string>): MemoModelDTO => ({
        ...model, workspaceMembership: { ...membership, home },
        diagrams: [view('pump', ['pumpPart', 'cable']), view('gen', ['genPart', 'cable']), view('both', ['pumpPart', 'genPart']),
            view('lab', ['labUc']), view('empty', []), view('loose', ['stray'])],
    });
    const listed = (workspace: string | null, home: Record<string, string> | undefined = homes) =>
        scopeModel(withViews(home), workspace).diagrams!.map(d => d.id);

    it('lists its own views, the shared ones that show it, and one just made', () => {
        expect(listed('Pump')).toEqual(['pump', 'both', 'empty']);
        expect(listed('Gen')).toEqual(['gen', 'both', 'empty']);
    });

    it('lists the system of systems\' own views, and those that show nothing of any system', () => {
        expect(listed('Lab')).toEqual(['both', 'lab', 'empty', 'loose']);
    });

    it('lists every view for the whole model', () => {
        expect(listed(null)).toHaveLength(6);
    });

    it('goes by what the workspace holds when the server sent no homes', () => {
        expect(scopeModel(withViews(undefined), 'Pump').diagrams!.map(d => d.id)).toEqual(['pump', 'gen', 'both', 'empty']);
    });
});
