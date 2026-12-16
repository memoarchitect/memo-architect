import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sourceHashesOf } from '../model/source-hashes.js';

describe('sourceHashesOf', () => {
    let dir = '';
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('leaves out a file that was moved after the build listed it', () => {
        dir = mkdtempSync(join(tmpdir(), 'source-hashes-'));
        writeFileSync(join(dir, 'kept.sysml'), 'package kept {}');
        const hashes = sourceHashesOf(dir, [join(dir, 'kept.sysml'), join(dir, 'moved.sysml')]);
        expect(Object.keys(hashes)).toEqual(['kept.sysml']);
    });
});
