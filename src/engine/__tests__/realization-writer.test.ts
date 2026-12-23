import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compilerConfigured, examplesPresent, withExample } from '@memoarchitect/tools/testing';
import { describe, expect, it } from 'vitest';
import { selectedOutlineSource } from '../authoring/outline-source.js';
import { computeWorkspaceMembership, loadProjectModel, modelToDTO, workspaceMembershipToDTO } from '../index.js';
import { createRealizingPart } from '../server/realization-writer.js';

const file = 'model/catalog/realization_creation.sysml';
const source = `package realization_creation {
    private import memo::*;
    part def PumpSystem specializes System;
    part family : SystemOfSystems { part pump : PumpSystem; }
}`;
const config = () => ({ toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } }) as any;

describe.runIf(compilerConfigured && examplesPresent)('the top software of a system', () => {
    it('is written beside the system with its RealizedBy from the usage, in one edit', async () => {
        await withExample({ [file]: source }, async (project, root) => {
            const model = modelToDTO(project.model, { registries: { kinds: project.registries!.kindRegistry!.toDefinitionDTOs(), relationships: [] },
                workspaceMembership: workspaceMembershipToDTO(computeWorkspaceMembership(project.model, project.registries!), project.model) });
            const outlines = selectedOutlineSource(root, config());
            const homeId = 'realization_creation::PumpSystem';
            const refused = await createRealizingPart(root, model, { realizesId: homeId, homeId, kind: 'SoftwareSystem' }, 'Pump software', outlines, file);
            expect(refused.error).toBe('Choose where a system or one of its logical parts is used.');
            expect(readFileSync(join(root, file), 'utf8')).toBe(source);
            const result = await createRealizingPart(root, model, { realizesId: 'realization_creation::family::pump', homeId, kind: 'SoftwareSystem' }, 'Pump software', outlines, file);
            expect(result.error).toBeUndefined();
            expect(result.elementId).toBe('realization_creation::pumpSoftware');
            const written = readFileSync(join(root, file), 'utf8');
            expect(written).toContain('    part pumpSoftware : SoftwareSystem {\n        @MemoIdentity { :>> label = "Pump software"; }\n    }');
            expect(written).toContain('    allocation : RealizedBy allocate family.pump to pumpSoftware;');
            const rebuilt = await loadProjectModel({ projectRoot: root, config: config(), cache: false });
            expect(rebuilt.model.relationships.some(edge => edge.type === 'realizedBy' && edge.sourceId === 'realization_creation::family::pump' && edge.targetId === result.elementId)).toBe(true);
        });
    }, 300_000);
});
