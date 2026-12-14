import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exactPin, installedVersions } from '../upgrade.js';

describe('memo upgrade', () => {
    it('pins a release exactly, with no range that could drift to a later patch', () => {
        expect(exactPin('0.16.0')).toBe('0.16.0');
    });

    it('reads the tools and ontology versions the installed Architect declares', () => {
        const root = mkdtempSync(join(tmpdir(), 'memo-upgrade-'));
        const dir = join(root, 'node_modules', '@memoarchitect', 'architect');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'package.json'), JSON.stringify({
            version: '0.16.1', dependencies: { '@memoarchitect/tools': '0.16.1', '@memoarchitect/ontology': '0.16.0' },
        }));
        expect(installedVersions(root)).toEqual({ architect: '0.16.1', tools: '0.16.1', ontology: '0.16.0' });
    });

    it('says to install first when Architect is missing', () => {
        expect(() => installedVersions(mkdtempSync(join(tmpdir(), 'memo-upgrade-')))).toThrow(/npm install/);
    });
});
