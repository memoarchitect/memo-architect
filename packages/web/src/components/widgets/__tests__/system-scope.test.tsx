// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { useSystemScopedElements, type SystemScope, type SystemScopeOptions } from '../../../hooks/useSystemScopedElements';
import { useModelStore } from '../../../store/model-store';
import { renderer, type Rendered } from '../../../test-support/render';
import { act } from 'react';
import { fleet } from './fleet-model';

let page: Rendered, got: SystemScope;
const Probe = (options: SystemScopeOptions) => { got = useSystemScopedElements(options); return null; };
const ask = (options: SystemScopeOptions = {}) => { page.show(<Probe {...options} />); return got; };
const ids = () => got.elements.map(({ id }) => id);
const REQUIREMENTS = { kinds: ['Requirement'] };

beforeEach(() => {
    page = renderer();
    useModelStore.setState(useModelStore.getInitialState(), true);
    useModelStore.setState({ model: fleet, workspace: null });
});
afterEach(() => { page.close(); useModelStore.setState(useModelStore.getInitialState(), true); });

describe('one concrete system', () => {
    it('lists what is at home in it and what it alone uses, by id', () => {
        ask(REQUIREMENTS);
        expect(got.systemId).toBe('mower');
        expect(ids()).toEqual(['r-2', 'r-10', 'r-loose']);
        expect(got.unplaced.map(({ id }) => id)).toEqual(['r-lost']);
    });

    it('never lists what is at home in another system, whatever is asked for and however it is used', () => {
        for (const options of [{}, { includeSharedSoup: true }, { includeShared: true }, { includeShared: true, includeSharedSoup: true, scope: 'sos-and-system' as const }]) {
            ask({ ...REQUIREMENTS, systemId: 'mower', ...options });
            expect(ids()).not.toContain('soup-other');
            expect(ids()).not.toContain('r-sweep');
            ask({ ...REQUIREMENTS, systemId: 'sweeper', ...options });
            expect(ids()).toEqual(['r-sweep', 'soup-other']);
        }
    });

    it('adds the shared SOUP it uses when asked, and everything shared only when that is asked', () => {
        ask({ ...REQUIREMENTS, includeSharedSoup: true });
        expect(ids()).toContain('soup-shared');
        expect(ids()).not.toContain('r-fleet');
        ask({ ...REQUIREMENTS, includeShared: true });
        expect(ids()).toEqual(expect.arrayContaining(['soup-shared', 'r-fleet']));
    });

    it('starts on the system with the most, the app’s own system before that, and the first by name when told to', () => {
        expect(ask(REQUIREMENTS).systemId).toBe('mower');
        expect(ask({ ...REQUIREMENTS, defaultToMostPopulated: false }).systemId).toBe('mower');
        expect(got.choices.map(({ label, depth }) => [label, depth])).toEqual([['Mower', 0], ['Sweeper', 0]]);
        act(() => useModelStore.setState({ workspace: 'sweeper' }));
        expect(got.systemId).toBe('sweeper');
        // The system of systems is not one of this page's choices.
        act(() => useModelStore.setState({ workspace: 'fleet' }));
        expect(got.systemId).toBe('mower');
    });

    it('keeps the system chosen, tells the page, and lets go of one the model no longer has', () => {
        const onSystem = vi.fn();
        ask({ ...REQUIREMENTS, onSystem });
        act(() => got.setSystem('sweeper'));
        expect([got.systemId, got.system?.name]).toEqual(['sweeper', 'Sweeper']);
        expect(onSystem).toHaveBeenCalledWith('sweeper');
        expect(ask({ ...REQUIREMENTS, systemId: 'gone' }).systemId).toBe('mower');
    });

    it('finds the ontology kind of a usage typed by a project definition', () => {
        const typed = { ...fleet, elements: { ...fleet.elements,
            EdgeRequirement: { ...fleet.elements['r-10'], id: 'EdgeRequirement', isDefinition: true },
            'r-20': { ...fleet.elements['r-10'], id: 'r-20', shortId: 'R-20', kind: 'RequirementUsage', typedBy: 'EdgeRequirement' } },
        workspaceMembership: { ...fleet.workspaceMembership!, home: { ...fleet.workspaceMembership!.home, 'r-20': 'mower' } } } as MemoModelDTO;
        act(() => useModelStore.setState({ model: typed }));
        ask(REQUIREMENTS);
        expect(ids()).toContain('r-20');
        expect(ids()).not.toContain('EdgeRequirement');
    });

    it('does not scope again when a page lists the same kinds inline', () => {
        const before = ask({ kinds: ['Requirement', 'Risk'] }).elements;
        expect(ask({ kinds: ['Requirement', 'Risk'] }).elements).toBe(before);
    });
});

it('offers the system of systems first, with its own things only', () => {
    ask({ ...REQUIREMENTS, scope: 'sos-and-system', systemId: 'fleet' });
    expect(got.choices.map(({ label, depth }) => [label, depth])).toEqual([['Cart fleet', 0], ['Mower', 1], ['Sweeper', 1]]);
    expect(ids()).toEqual(['r-fleet', 'soup-shared']);
});

it('offers the software that is composed of the things shown', () => {
    ask({ kinds: ['UIElement'], scope: 'software' });
    expect(got.choices.map(({ label }) => label)).toEqual(['Mower software', 'Sweeper software']);
    expect([got.systemId, ids()]).toEqual(['mower-sw', ['s-home', 's-key']]);
    expect(got.unplaced.map(({ id }) => id)).toEqual(['s-stray']);
    act(() => useModelStore.setState({ workspace: 'sweeper' }));
    expect([got.systemId, ids()]).toEqual(['sweeper-sw', ['s-brush']]);
});

it('shows everything in a model with no system, and nothing before there is a model', () => {
    act(() => useModelStore.setState({ model: { ...fleet, workspaceMembership: undefined } as MemoModelDTO }));
    expect(ask(REQUIREMENTS).systemId).toBeUndefined();
    expect(ids()).toHaveLength(8);
    act(() => useModelStore.setState({ model: null }));
    expect(ask(REQUIREMENTS)).toMatchObject({ choices: [], elements: [], unplaced: [] });
});
