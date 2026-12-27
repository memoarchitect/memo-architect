import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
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

            // A later commit on another branch is not on the main one.
            execFileSync('git', ['checkout', '-q', '-b', 'feature'], { cwd: dir });
            writeHealthSnapshot(dir, { '': { elements: 99, relationships: 14, completeness: 85, problems: 1 } });
            execFileSync('git', ['commit', '-qam', 'on a branch'], { cwd: dir });
            const history = readHealthHistoryFromGit(dir);
            expect(history.branch).toBe('main');
            expect(history.points).toHaveLength(2);
            expect(history.points[0].numbers?.[''].elements).toBe(10);
            expect(history.points[1].numbers?.[''].elements).toBe(15);
            expect(history.points[1].numbers?.[''].completeness).toBe(85);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('reads a project that is a folder of its repository, and has no points outside one', () => {
        const dir = mkdtempSync(join(tmpdir(), 'memo-health-sub-'));
        try {
            expect(readHealthHistoryFromGit(dir).points).toEqual([]);
            const project = join(dir, 'device');
            mkdirSync(project);
            writeHealthSnapshot(project, { '': { elements: 3, relationships: 1, completeness: 50, problems: 0 } });
            const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { cwd: dir, stdio: 'ignore' });
            git('init', '-b', 'main'); git('add', '.'); git('commit', '-m', 'numbers');
            expect(readHealthHistoryFromGit(project).points.map(point => point.numbers?.[''].elements)).toEqual([3]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
