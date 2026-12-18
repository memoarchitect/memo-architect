import { expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveExternalExample } from '../commands/example.js';

it('opens the selected project within a checkout containing multiple examples', () => {
    const root = mkdtempSync(join(tmpdir(), 'example-layout-'));
    try {
        vi.stubEnv('MEMO_EXAMPLES_ROOT', root);
        for (const [key, folder] of [
            ['gpca', 'memo-gpca-example'],
            ['surgical-robotics', 'memo-surgical-robotics-example/surgical-robotic-system'],
            ['robot-cell-family', 'memo-surgical-robotics-example/robot-cell-family'],
        ]) {
            const project = join(root, folder);
            mkdirSync(project, { recursive: true });
            writeFileSync(join(project, 'memo.package.yaml'), 'name: sample');
            expect(resolveExternalExample(root, key)).toBe(project);
        }
    } finally {
        vi.unstubAllEnvs();
        rmSync(root, { recursive: true, force: true });
    }
});
