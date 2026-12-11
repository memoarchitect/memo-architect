import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { filterScreenGroups, groupScreensBySoftware, screenSystemOptions, UNCATEGORIZED_SYSTEM } from '../ui-screen-groups';

const el = (id: string, kind: string, name = id): MemoElement => ({
    id, name, kind, construct: 'part', layer: 'implementation', file: 'model/ui.sysml', attributes: {},
});

const composes = (parent: string, child: string) => ({
    id: `c:${parent}->${child}`, type: 'composes', sourceId: parent, targetId: child,
});

function model(elements: MemoElement[], links: ReturnType<typeof composes>[]): MemoModelDTO {
    return {
        elements: Object.fromEntries(elements.map(e => [e.id, e])),
        relationships: links,
    } as unknown as MemoModelDTO;
}

describe('UI Screens grouped by software', () => {
    const ws = el('workstationSoftware', 'SoftwareSystem', 'Workstation Software');
    const gen = el('generatorRosSoftware', 'SoftwareSystem', 'Ablation Generator Software');
    const imsLogin = el('elImsLoginScreen', 'UIElement');
    const imsHome = el('elImsHomeScreen', 'UIElement');
    const genMain = el('elGenMainScreen', 'UIElement');
    const loose = el('elLooseScreen', 'UIElement');

    it('files each screen under the software system that composes it, by owner name', () => {
        const m = model([ws, gen, imsLogin, imsHome, genMain, loose], [
            composes('workstationSoftware', 'elImsLoginScreen'),
            composes('workstationSoftware', 'elImsHomeScreen'),
            composes('generatorRosSoftware', 'elGenMainScreen'),
        ]);
        const result = groupScreensBySoftware(m, [imsLogin, genMain, imsHome, loose], s => s);
        expect(result.groups.map(g => [g.owner.id, g.items.map(s => s.id)])).toEqual([
            ['generatorRosSoftware', ['elGenMainScreen']],
            ['workstationSoftware', ['elImsLoginScreen', 'elImsHomeScreen']],
        ]);
        expect(result.uncategorized.map(s => s.id)).toEqual(['elLooseScreen']);
    });

    it('does not guess an owner from the id: an unlinked IMS screen is Uncategorized', () => {
        const result = groupScreensBySoftware(model([ws, imsLogin], []), [imsLogin], s => s);
        expect(result.groups).toEqual([]);
        expect(result.uncategorized).toEqual([imsLogin]);
    });

    it('walks past UI containers to the software that owns them', () => {
        const panel = el('elPanel', 'UIElement');
        const m = model([ws, panel, imsLogin], [
            composes('workstationSoftware', 'elPanel'),
            composes('elPanel', 'elImsLoginScreen'),
        ]);
        expect(groupScreensBySoftware(m, [imsLogin], s => s).groups[0].owner.id).toBe('workstationSoftware');
    });

    it('stops on a Composes cycle instead of looping', () => {
        const a = el('a', 'UIElement');
        const b = el('b', 'UIElement');
        const m = model([a, b], [composes('a', 'b'), composes('b', 'a')]);
        expect(groupScreensBySoftware(m, [a], s => s).uncategorized).toEqual([a]);
    });
});

describe('UI Screens filter', () => {
    const ws = el('workstationSoftware', 'SoftwareSystem', 'Workstation Software');
    const gen = el('generatorRosSoftware', 'SoftwareSystem', 'Ablation Generator Software');
    const imsLogin = { ...el('elImsLoginScreen', 'UIElement', 'IMS Login Screen'), shortId: 'UIE-IMS-001' };
    const imsCase = { ...el('elImsCaseScreen', 'UIElement', 'IMS Case Screen'), shortId: 'UIE-IMS-040' };
    const genLogin = { ...el('elGenLoginScreen', 'UIElement', 'Generator Login Screen'), shortId: 'UIE-GEN-001' };
    const loose = el('elLooseScreen', 'UIElement', 'Loose Screen');
    const grouped = groupScreensBySoftware(model([ws, gen, imsLogin, imsCase, genLogin, loose], [
        composes('workstationSoftware', 'elImsLoginScreen'),
        composes('workstationSoftware', 'elImsCaseScreen'),
        composes('generatorRosSoftware', 'elGenLoginScreen'),
    ]), [imsLogin, imsCase, genLogin, loose], s => s);
    const ids = (r: ReturnType<typeof filterScreenGroups<MemoElement>>) =>
        [...r.groups.map(g => [g.owner.id, g.items.map(s => s.id)]), ['uncategorized', r.uncategorized.map(s => s.id)]];

    it('keeps everything with no filter', () => {
        expect(filterScreenGroups(grouped, s => s, {})).toEqual(grouped);
    });

    it('keeps only the chosen systems, Uncategorized included when chosen', () => {
        expect(ids(filterScreenGroups(grouped, s => s, { systems: ['workstationSoftware'] }))).toEqual([
            ['workstationSoftware', ['elImsLoginScreen', 'elImsCaseScreen']], ['uncategorized', []],
        ]);
        expect(ids(filterScreenGroups(grouped, s => s, { systems: [UNCATEGORIZED_SYSTEM] }))).toEqual([
            ['uncategorized', ['elLooseScreen']],
        ]);
    });

    it('matches every word of the name or id, in any case, and drops emptied systems', () => {
        expect(ids(filterScreenGroups(grouped, s => s, { query: 'login' }))).toEqual([
            ['generatorRosSoftware', ['elGenLoginScreen']], ['workstationSoftware', ['elImsLoginScreen']], ['uncategorized', []],
        ]);
        expect(ids(filterScreenGroups(grouped, s => s, { query: 'ims-040' }))).toEqual([
            ['workstationSoftware', ['elImsCaseScreen']], ['uncategorized', []],
        ]);
        expect(ids(filterScreenGroups(grouped, s => s, { query: 'ims login', systems: ['generatorRosSoftware'] }))).toEqual([
            ['uncategorized', []],
        ]);
    });

    it('offers each system with its count, then Uncategorized', () => {
        expect(screenSystemOptions(grouped).map(o => [o.value, o.label, o.count])).toEqual([
            ['generatorRosSoftware', 'Ablation Generator Software', 1],
            ['workstationSoftware', 'Workstation Software', 2],
            [UNCATEGORIZED_SYSTEM, 'Uncategorized', 1],
        ]);
    });
});
