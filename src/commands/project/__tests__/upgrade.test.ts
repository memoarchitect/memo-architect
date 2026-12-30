import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exactPin, installedVersions, testedVersions } from '../upgrade.js';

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

    it('moves each other MEMO package to the version its ontology was tested with', () => {
        const root = mkdtempSync(join(tmpdir(), 'memo-upgrade-'));
        // An ontology from before 2.0 names none: every package has its version.
        expect(testedVersions(root, '1.2.1')('@memoarchitect/extension-anatomy-nervous')).toBe('1.2.1');
        const dir = join(root, 'node_modules', '@memoarchitect', 'ontology');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'package.json'), JSON.stringify({
            version: '1.4.0', dependencies: { '@memoarchitect/risk': '1.3.2' }, devDependencies: { '@memoarchitect/extension-anatomy-nervous': '1.3.0' },
        }));
        const tested = testedVersions(root, '1.4.0');
        expect(['risk', 'extension-anatomy-nervous', 'methodology-default'].map(name => tested(`@memoarchitect/${name}`))).toEqual(['1.3.2', '1.3.0', '1.4.0']);

        // A project that lists an older ontology: Architect has its own inside, and that one names the versions.
        const inside = join(root, 'node_modules', '@memoarchitect', 'architect', 'node_modules', '@memoarchitect', 'ontology');
        mkdirSync(inside, { recursive: true });
        writeFileSync(join(inside, 'package.json'), JSON.stringify({ version: '1.5.0', dependencies: { '@memoarchitect/risk': '1.5.0' } }));
        expect(testedVersions(root, '1.5.0')('@memoarchitect/risk')).toBe('1.5.0');
    });

    it('says to install first when Architect is missing', () => {
        expect(() => installedVersions(mkdtempSync(join(tmpdir(), 'memo-upgrade-')))).toThrow(/npm install/);
    });
});
