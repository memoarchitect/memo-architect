// A package diagram draws what each package owns inside a box for the package.

import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { buildGeneralViewTree, isPackageDiagram, packageIds } from '../general-view';

const part = (pkg: string, name: string): MemoElement => ({
    id: `${pkg}::${name}`, name, kind: 'LogicalComponent', construct: 'part', layer: 'logical', file: 'a.sysml', package: pkg, attributes: {},
});
const composes = (sourceId: string, targetId: string) => ({ id: `${sourceId}>${targetId}`, type: 'composes', sourceId, targetId, attributes: {} });
const model = {
    elements: Object.fromEntries([part('app::ui', 'screen'), part('app::ui', 'button'), part('app::store', 'disk'), part('app', 'main')].map(el => [el.id, el])),
    relationships: [composes('app::ui::screen', 'app::ui::button')],
    errors: [],
} as unknown as MemoModelDTO;
const tree = (byPackage: boolean) => buildGeneralViewTree(model, undefined, ['composes'], undefined, true, byPackage);

describe('package diagram', () => {
    it('is the diagram of a package view', () => {
        expect(isPackageDiagram({ diagramType: 'pkg' })).toBe(true);
        expect(isPackageDiagram({ diagramType: 'bdd' })).toBe(false);
    });

    it('nests each package in the one around it, and what it owns inside it', () => {
        const drawn = tree(true);
        expect(drawn.roots).toEqual(['app']);
        expect(drawn.childrenMap.get('app')).toEqual(['app::main', 'app::ui', 'app::store']);
        expect(drawn.childrenMap.get('app::ui')).toEqual(['app::ui::screen']);
        expect(drawn.childrenMap.get('app::ui::screen')).toEqual(['app::ui::button']);
        expect(drawn.elements.get('app::store')?.name).toBe('store');
        expect(packageIds(drawn)).toEqual(['app::ui', 'app::store', 'app']);
    });

    it('leaves every other diagram a tree of one root', () => {
        expect(tree(false).roots).toEqual(['app::ui::screen']);
    });
});
