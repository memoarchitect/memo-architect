// The adapters are tested on `fixtures/patrol-cart.json`: what the compiler and stage 2 make of `patrol-cart.sysml`.
// This keeps the two in step, so the adapters are tested on the shape a real model has. After a change to the source,
// or to what stage 2 writes, run it once with UPDATE_FIXTURE=1 and read the difference.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compilerConfigured, withExample } from '@memoarchitect/tools/testing';
import { expect, it } from 'vitest';
import { modelToDTO } from '../../../../../../src/engine/index';

const at = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

it.skipIf(!compilerConfigured)('is what the compiler makes of its source', async () => {
    let made: unknown;
    await withExample({ 'model/catalog/patrol_cart.sysml': readFileSync(at('patrol-cart.sysml'), 'utf8') }, project => {
        const model = modelToDTO(project.model, {});
        const ours = (id: string) => id.startsWith('patrol_cart') || id.startsWith('patrol__');
        const elements = Object.values(model.elements).filter(element => ours(element.id));
        const relationships = model.relationships.filter(rel => rel.sourceId.includes('patrol') && rel.targetId.includes('patrol'));
        const kinds = new Map(project.registries!.kindRegistry!.toDefinitionDTOs().map(kind => [kind.name, kind]));
        const used = new Set(elements.map(element => element.kind));
        for (const kind of used) { const parent = kinds.get(kind)?.superType; if (parent) used.add(parent); }
        const types = new Set(relationships.map(rel => rel.type));
        made = JSON.parse(JSON.stringify({
            elements: Object.fromEntries(elements.map(({ provenance: _from, ...element }) => [element.id, element])),
            relationships: relationships.map(({ provenance: _from, sourceRange: _range, ...rel }) => rel),
            registries: {
                kinds: [...used].sort().flatMap(name => { const kind = kinds.get(name); return kind ? [{ name, label: kind.label, color: kind.color, superType: kind.superType, layer: kind.layer }] : []; }),
                relationships: project.registries!.relationshipRegistry!.toDefinitionDTOs().filter(({ name }) => types.has(name)).sort((a, b) => a.name < b.name ? -1 : 1)
                    .map(({ name, label, sysmlName, superType, nativeKeyword }) => ({ name, label, sysmlName, superType, nativeKeyword })),
            },
        }));
    });
    if (process.env.UPDATE_FIXTURE) writeFileSync(at('patrol-cart.json'), `${JSON.stringify(made, null, 1)}\n`);
    expect(made).toEqual(JSON.parse(readFileSync(at('patrol-cart.json'), 'utf8')));
}, 120_000);
