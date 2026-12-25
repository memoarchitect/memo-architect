import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    computeAssessmentFingerprint,
    readAssessmentCache,
    writeAssessmentCache,
} from '../model/dev-cache.js';

describe('dev-cache (assessment disk cache)', () => {
    it('round-trips Maps and Sets losslessly and invalidates on any file edit', () => {
        const dir = mkdtempSync(join(tmpdir(), 'memo-dev-cache-'));
        try {
            const files1 = new Map([['model/a.sysml', 'package a {}'], ['model/b.sysml', 'package b {}']]);
            const fp1 = computeAssessmentFingerprint(files1, 'ont-hash-1', 'meth-1');

            const payload = {
                violations: [{ ruleId: 'R1', elementId: 'a::x' }],
                membership: {
                    byRoot: new Map([['sys1', new Set(['a::x', 'b::y'])]]),
                },
            };

            writeAssessmentCache(dir, fp1, payload);
            const hit = readAssessmentCache<typeof payload>(dir, fp1);
            expect(hit).toBeDefined();
            expect(hit!.violations).toEqual(payload.violations);
            expect(hit!.membership.byRoot instanceof Map).toBe(true);
            expect(hit!.membership.byRoot.get('sys1') instanceof Set).toBe(true);
            expect(hit!.membership.byRoot.get('sys1')?.has('a::x')).toBe(true);

            // Editing a single file invalidates the cache
            const files2 = new Map([['model/a.sysml', 'package a { part p; }'], ['model/b.sysml', 'package b {}']]);
            const fp2 = computeAssessmentFingerprint(files2, 'ont-hash-1', 'meth-1');
            expect(fp2).not.toBe(fp1);
            expect(readAssessmentCache(dir, fp2)).toBeUndefined();
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
