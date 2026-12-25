import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { compilerConfigured, examplesPresent, withExample } from '@memoarchitect/tools/testing';
import { recompileProject, writeElement } from '../../engine/operations/authoring.js';
import { draftStatusValue, isDraftStatus } from '../../engine/server/persistor.js';
import {
    normalizeStatusInput, parseStatusLiteral, statusGetCommand, statusSetCommand,
} from '../project/status.js';

const file = 'model/catalog/lifecycle_parts.sysml';
const source = `package lifecycle_parts {
    private import memo::*;
    part def LifecycleSystem specializes System {
        part controller : LogicalComponent {
            doc /* Initial controller doc. */
        }
        part sensor : LogicalComponent;
    }
}
`;

const config = () => ({ toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } }) as never;

describe('element lifecycle status helpers', () => {
    it('parses and normalizes ElementStatusKind literals', () => {
        expect(parseStatusLiteral(undefined)).toBe('draft');
        expect(parseStatusLiteral('ElementStatusKind::approved')).toBe('approved');
        expect(parseStatusLiteral('MEMO::Dimensions::ElementStatusKind::inReview')).toBe('inReview');
        expect(normalizeStatusInput('inreview')).toBe('inReview');
        expect(normalizeStatusInput('ElementStatusKind::released')).toBe('released');
        expect(normalizeStatusInput('deprecated')).toBe('deprecated');
        expect(() => normalizeStatusInput('bogus')).toThrow(/Unknown status "bogus"/);
    });

    it('detects draft status and preserves qualifier prefixes when resetting to draft', () => {
        expect(isDraftStatus('ElementStatusKind::draft')).toBe(true);
        expect(isDraftStatus('draft')).toBe(true);
        expect(isDraftStatus('ElementStatusKind::approved')).toBe(false);
        expect(isDraftStatus(undefined)).toBe(false);
        expect(draftStatusValue('ElementStatusKind::approved')).toBe('ElementStatusKind::draft');
        expect(draftStatusValue('MEMO::Dimensions::ElementStatusKind::released')).toBe('MEMO::Dimensions::ElementStatusKind::draft');
        expect(draftStatusValue('approved')).toBe('ElementStatusKind::draft');
    });
});

describe.runIf(compilerConfigured && examplesPresent)('element lifecycle status CLI and auto-reset', () => {
    it('transitions status via CLI and resets status back to draft on any non-status edit', async () => {
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            await withExample({ [file]: source }, async (_project, root) => {
                const id = 'lifecycle_parts::LifecycleSystem::controller';

                // 1. Initial status is unset (reported as draft, explicit: false).
                const initial = await statusGetCommand([id], { dir: root, format: 'json' });
                expect(initial).toHaveLength(1);
                expect(initial[0]).toMatchObject({ id, status: 'draft', explicit: false });

                // 2. Manual/script transition: draft -> inReview -> approved -> released.
                await statusSetCommand('inReview', [id], { dir: root, format: 'json' });
                expect(readFileSync(join(root, file), 'utf8')).toContain('attribute :>> status = ElementStatusKind::inReview;');

                await statusSetCommand('approved', [id], { dir: root, format: 'json' });
                const approvedRows = await statusGetCommand([id], { dir: root, format: 'json' });
                expect(approvedRows[0]).toMatchObject({ id, status: 'approved', explicit: true });

                await statusSetCommand('released', [id], { dir: root, format: 'json' });
                expect(readFileSync(join(root, file), 'utf8')).toContain('attribute :>> status = ElementStatusKind::released;');

                // 3. Any non-status edit (e.g., changing doc) automatically resets status to draft.
                const context = { projectDir: root, config: config() };
                const beforeEdit = await recompileProject(context);
                const element = beforeEdit.ir.model.elements[id];
                const editResult = await writeElement(
                    { ...context, irIndex: beforeEdit.index, outlines: beforeEdit.outlines },
                    {
                        id,
                        shortName: 'controller',
                        name: element.name,
                        kind: element.kind,
                        layer: element.layer,
                        file: element.file,
                        doc: 'Updated controller specification.',
                        irIdentity: beforeEdit.index.byMemoElement[id],
                        attributes: { ...element.attributes },
                        current: {
                            name: element.name,
                            kind: element.kind,
                            doc: element.doc,
                            attributes: { ...element.attributes },
                        },
                    },
                );
                expect(editResult.success, editResult.error).toBe(true);
                const afterDocEdit = readFileSync(join(root, file), 'utf8');
                expect(afterDocEdit).toContain('Updated controller specification.');
                expect(afterDocEdit).toContain('attribute :>> status = ElementStatusKind::draft;');

                const resetRows = await statusGetCommand([id], { dir: root, format: 'json' });
                expect(resetRows[0]).toMatchObject({ id, status: 'draft', explicit: true });

                // 4. Transition to deprecated works and does not auto-reset.
                await statusSetCommand('deprecated', [id], { dir: root, format: 'json' });
                const deprecatedRows = await statusGetCommand([], { dir: root, status: 'deprecated', format: 'json' });
                expect(deprecatedRows.map(r => r.id)).toContain(id);
            });
        } finally {
            logSpy.mockRestore();
        }
    }, 180_000);
});
