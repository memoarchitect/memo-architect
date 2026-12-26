/**
 * Project health history persisted in `memo.health.yaml` and read from git history.
 *
 * Records the Home's four numbers (elements, relationships, completeness, problems)
 * for the whole model (`""`) and each workspace root, and reconstructs `HealthHistory`
 * across commits on the project's configured main line (`history.mainLine`).
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { HealthHistory, HealthNumbers, HealthPoint } from '@memoarchitect/tools/browser';

export const HEALTH_FILE_NAME = 'memo.health.yaml';

export interface HealthSnapshotFile {
    version: 1;
    numbers: Record<string, HealthNumbers>;
}

/** Write the current model health numbers to `<projectRoot>/memo.health.yaml` only when changed. */
export function writeHealthSnapshot(
    projectRoot: string,
    numbers: Record<string, HealthNumbers>,
): { path: string; changed: boolean } {
    const filePath = join(projectRoot, HEALTH_FILE_NAME);
    const payload: HealthSnapshotFile = { version: 1, numbers };
    const serialized = YAML.stringify(payload);
    const prev = existsSync(filePath) ? readFileSync(filePath, 'utf8') : undefined;
    if (prev === serialized) return { path: filePath, changed: false };
    writeFileSync(filePath, serialized, 'utf8');
    return { path: filePath, changed: true };
}

/** Parse a `memo.health.yaml` payload safely. */
export function parseHealthSnapshot(raw: string): Record<string, HealthNumbers> | undefined {
    try {
        const doc = YAML.parse(raw) as Partial<HealthSnapshotFile> | null;
        if (!doc || typeof doc !== 'object' || !doc.numbers || typeof doc.numbers !== 'object') return undefined;
        return doc.numbers;
    } catch {
        return undefined;
    }
}

/** Read historical `HealthPoint`s from git history of `memo.health.yaml` on `mainLine` (or HEAD). */
export function readHealthHistoryFromGit(
    projectRoot: string,
    options?: { mainLine?: string; maxPoints?: number },
): HealthHistory {
    const ref = options?.mainLine?.trim() || 'HEAD';
    const maxPoints = options?.maxPoints ?? 25;
    const points: HealthPoint[] = [];

    let logOutput = '';
    try {
        logOutput = execFileSync(
            'git',
            ['log', '--first-parent', `-n`, String(maxPoints), '--format=%H%x09%aI%x09%s', ref, '--', HEALTH_FILE_NAME],
            { cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
        );
    } catch {
        return { branch: ref, points: [] };
    }

    for (const line of logOutput.split(/\r?\n/).filter(Boolean)) {
        const [commit, date, ...subjectParts] = line.split('\t');
        const subject = subjectParts.join('\t');
        if (!commit) continue;
        try {
            const raw = execFileSync(
                'git',
                ['show', `${commit}:${HEALTH_FILE_NAME}`],
                { cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
            );
            const numbers = parseHealthSnapshot(raw);
            if (numbers) {
                points.push({ commit, date: date ?? '', subject, numbers });
            } else {
                points.push({ commit, date: date ?? '', subject, unavailable: 'invalid memo.health.yaml' });
            }
        } catch {
            points.push({ commit, date: date ?? '', subject, unavailable: 'missing memo.health.yaml' });
        }
    }

    // Oldest first for sparkline plotting
    points.reverse();
    return { branch: ref, points };
}
