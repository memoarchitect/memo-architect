// The menu is drawn before a model is read, so it keeps its own colours (lib/item-colors.ts), and a layer has the
// ontology's. A layer and its menu item are one colour, so a diagram and the menu show the same grouping.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groupColors, itemColor } from '../lib/item-colors';

const rendering = resolve(__dirname, '../../../../node_modules/@memoarchitect/ontology/src/viewpoints/rendering/memo_rendering.sysml');
const text = existsSync(rendering) ? readFileSync(rendering, 'utf8') : '';
const layers = new Map([...text.matchAll(/layerId = "([^"]+)";[^}]*?layerColor = "([^"]+)"/g)].map(([, id, color]) => [id, color]));
const kinds = new Map([...text.matchAll(/kindName = "([^"]+)"; :>> kindColor = "([^"]+)"/g)].map(([, name, color]) => [name, color]));

const MENU_ITEM = {
    operational: 'operational', functional: 'functional', logical: 'logical', software: 'software', implementation: 'software',
    hardware: 'hardware', realization: 'hardware', cybersecurity: 'cybersecurity', requirements: 'requirements', 'safety-risk': 'risk',
    'human-factors': 'human-factors', 'verification-validation': 'verification', artifacts: 'dhf',
};

describe.runIf(text)('the colour of a layer', () => {
    it('is its menu item\'s', () => {
        for (const [layer, item] of Object.entries(MENU_ITEM)) expect(layers.get(layer), layer).toBe(itemColor(item));
    });

    it('is shared by the kinds the item\'s page is about', () => {
        const pages = { System: 'explore-home', MemoInterface: 'interfaces', SOUPSoftwareModule: 'soup', UIElement: 'ui-screens', OperationalCapability: 'capabilities', ProductFeature: 'features', RiskItem: 'risk', Risk: 'risk' };
        for (const [kind, item] of Object.entries(pages)) expect(kinds.get(kind), kind).toBe(itemColor(item));
        expect(groupColors('hardware')).toContain(kinds.get('PhysicalComponent'));
    });
});
