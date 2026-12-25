import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeHealthSnapshot, readHealthHistoryFromGit } from '../model/health-history.js';

describe('health-history (memo.health.yaml git trend)', () => {
    it('writes memo.health.yaml idempotently and reads trend points from git history', () => {
        const dir = mkdtempSync(join(tmpdir(), 'memo-health-hist-'));
        try {
            execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
            execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
            execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });

            const r1 = writeHealthSnapshot(dir, {
                '': { elements: 10, relationships: 8, completeness: 70, problems: 3 },
            });
            expect(r1.changed).toBe(true);
            // Writing identical numbers is a no-op
            const r1Again = writeHealthSnapshot(dir, {
                '': { elements: 10, relationships: 8, completeness: 70, problems: 3 },
            });
            expect(r1Again.changed).toBe(false);

            execFileSync('git', ['add', 'memo.health.yaml'], { cwd: dir, stdio: 'ignore' });
            execFileSync('git', ['commit', '-m', 'initial health'], { cwd: dir, stdio: 'ignore' });

            writeHealthSnapshot(dir, {
                '': { elements: 15, relationships: 14, completeness: 85, problems: 1 },
            });
            execFileSync('git', ['add', 'memo.health.yaml'], { cwd: dir, stdio: 'ignore' });
            execFileSync('git', ['commit', '-m', 'improved health'], { cwd: dir, stdio: 'ignore' });

            const history = readHealthHistoryFromGit(dir, { mainLine: 'main' });
            expect(history.points).toHaveLength(2);
            expect(history.points[0].numbers?.[''].elements).toBe(10);
            expect(history.points[1].numbers?.[''].elements).toBe(15);
            expect(history.points[1].numbers?.[''].completeness).toBe(85);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
