/**
 * Project health history persisted in `memo.health.yaml` and read from git history.
 *
 * Records the Home's four numbers (elements, relationships, completeness, problems) for the whole model (`""`)
 * and each workspace root when a person asks for it, never on an edit: a file that every edit changed would be in
 * every commit and in every merge conflict. The history is that file at each commit of the main branch.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { healthNumbers, type HealthHistory, type HealthNumbers, type HealthPoint, type MemoModelDTO } from '@memoarchitect/tools/browser';

export const HEALTH_FILE_NAME = 'memo.health.yaml';

export interface HealthSnapshotFile {
    version: 1;
    numbers: Record<string, HealthNumbers>;
}

/** The numbers of the whole model and of each workspace, as the Home shows them. */
export function currentHealth(model: MemoModelDTO, validation: Parameters<typeof healthNumbers>[1], completeness: Parameters<typeof healthNumbers>[2]): Record<string, HealthNumbers> {
    const of = (workspace: string | null) => healthNumbers(model, validation, completeness, workspace);
    return Object.fromEntries([['', of(null)], ...(model.workspaceMembership?.workspaces ?? []).map(({ root }) => [root, of(root)])]);
}

/** The branch the project merges to: the remote's default, else `main` or `master`, else the one checked out. */
function mainLineOf(projectRoot: string): string {
    const git = (...args: string[]) => {
        try { return execFileSync('git', args, { cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
    };
    return git('symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD')
        || ['main', 'master'].find(branch => git('rev-parse', '--verify', '-q', `refs/heads/${branch}`))
        || git('symbolic-ref', '--short', '-q', 'HEAD') || 'HEAD';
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

/** Read historical `HealthPoint`s from git history of `memo.health.yaml` on the main branch, or on `mainLine`. */
export function readHealthHistoryFromGit(
    projectRoot: string,
    options?: { mainLine?: string; maxPoints?: number },
): HealthHistory {
    const ref = options?.mainLine?.trim() || mainLineOf(projectRoot);
    const branch = ref.replace(/^origin\//, '');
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
        return { branch, points: [] };
    }

    for (const line of logOutput.split(/\r?\n/).filter(Boolean)) {
        const [commit, date, ...subjectParts] = line.split('\t');
        const subject = subjectParts.join('\t');
        if (!commit) continue;
        try {
            const raw = execFileSync(
                'git',
                ['show', `${commit}:./${HEALTH_FILE_NAME}`],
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
    return { branch, points };
}
