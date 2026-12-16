import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { openViewOf, pageOfView, viewsMenuEntries } from '../views-menu';

const view = (id: string, viewpointId: string, more = {}) => ({ id, shortId: id, name: id, diagramType: 'bdd', viewpointId, auto: false, ...more });
const model = {
    viewpoints: [{ id: 'VP-1', name: 'vpLibraries', label: 'Libraries' }, { id: 'VP-2', name: 'vpEmpty', label: 'Empty' }],
    diagrams: [
        view('GRID-10', 'VP-1'), view('MTX-1', 'VP-1', { viewDefinition: 'MemoTraceabilityMatrixView', elementId: 'p::m' }),
        view('GRID-9', 'VP-9', { viewpointIds: ['VP-9', 'VP-1'] }), view('GRID-2', 'VP-9'),
    ],
} as unknown as MemoModelDTO;

describe('the project\'s own entries in the Views menu', () => {
    const [entry, ...rest] = viewsMenuEntries({ Software: { Libraries: 'vpLibraries', Empty: 'vpEmpty', Gone: 'vpGone' } }, model);

    it('hold the views of the viewpoint, tables first, and leave out a viewpoint with none', () => {
        expect(rest).toEqual([]);
        expect(entry).toMatchObject({ heading: 'Software', label: 'Libraries' });
        expect(entry.views.map(item => item.id)).toEqual(['GRID-9', 'GRID-10', 'MTX-1']);
        expect(viewsMenuEntries({ Software: { Libraries: 'VP-1' } }, model)).toHaveLength(1);
        expect(viewsMenuEntries({ Software: { Libraries: 'VP-1' } }, null)).toEqual([]);
    });

    it('find the view the open page shows, a matrix on its own screen too', () => {
        for (const item of entry.views) expect(openViewOf(entry.views, pageOfView(item))?.id).toBe(item.id);
        expect(openViewOf(entry.views, { type: 'traceability' })).toBeUndefined();
        expect(openViewOf(entry.views, { type: 'dashboard' })).toBeUndefined();
    });
});
