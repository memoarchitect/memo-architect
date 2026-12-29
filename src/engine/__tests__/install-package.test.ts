import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installPackage, packageManagerOf, removePackage, sysandNameOf } from '../install-package.js';

// A package a project uses is a dependency in its own package manager, never a copy in its folders.

let base = '';
let project = '';
const write = (path: string, text: string) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text); };
const manifest = () => JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'));

beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'memo-install-')));
    project = join(base, 'device');
    write(join(project, 'memo.package.yaml'), 'name: device\n');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('installing a package', () => {
    it('makes a local package an npm dependency, and removing it leaves the package alone', () => {
        write(join(project, 'package.json'), '{ "name": "device", "version": "0.1.0", "private": true }\n');
        write(join(base, 'pumps/package.json'), '{ "name": "@test/pumps", "version": "0.3.0" }\n');
        write(join(base, 'pumps/memo.package.yaml'), 'name: "@test/pumps"\n');

        expect(installPackage(project, '../pumps')).toEqual({ name: '@test/pumps', version: '0.3.0', location: join('node_modules', '@test', 'pumps') });
        expect(manifest().dependencies['@test/pumps']).toMatch(/^file:/);
        expect(existsSync(join(project, 'memo_packages'))).toBe(false);

        removePackage(project, '@test/pumps');
        expect(manifest().dependencies ?? {}).toEqual({});
        expect(existsSync(join(base, 'pumps/package.json'))).toBe(true);
    });

    it('says what a folder without a package.json needs', () => {
        write(join(base, 'loose/memo.package.yaml'), 'name: loose\n');
        expect(() => installPackage(project, '../loose')).toThrow(/no package.json.*packages\/ folder/s);
        expect(() => installPackage(project, '../missing')).toThrow(/does not exist/);
    });

    it('gives the package manager the source as one argument, not to a shell', () => {
        write(join(project, 'package.json'), '{ "name": "device" }\n');
        expect(() => installPackage(project, `../x; touch ${join(base, 'ran')}`)).toThrow(/does not exist/);
        expect(() => installPackage(project, '--prefix=/tmp')).toThrow(/not a package/);
        expect(existsSync(join(base, 'ran'))).toBe(false);
    });

    it('uses Sysand for a project that has only a .project.json', () => {
        expect(packageManagerOf(project)).toBe('npm');
        write(join(project, '.project.json'), '{ "name": "device", "version": "0.1.0" }\n');
        expect(packageManagerOf(project)).toBe('sysand');
        expect(sysandNameOf('@memoarchitect/extension-anatomy')).toBe('memoarchitect/memo-extension-anatomy');
        expect(sysandNameOf('pkg:sysand/acme/pumps')).toBe('acme/pumps');
        expect(sysandNameOf('@other/thing')).toBeUndefined();
    });
});

describe('removing a package from before 1.2', () => {
    it('takes away a link in memo_packages and keeps a folder', () => {
        write(join(base, 'pumps/memo.package.yaml'), 'name: pumps\n');
        write(join(project, 'memo_packages/platform/memo.package.yaml'), 'name: platform\n');
        symlinkSync(join(base, 'pumps'), join(project, 'memo_packages/pumps'), 'dir');
        removePackage(project, 'pumps');
        expect(existsSync(join(project, 'memo_packages/pumps'))).toBe(false);
        expect(existsSync(join(base, 'pumps/memo.package.yaml'))).toBe(true);
        expect(() => removePackage(project, 'platform')).toThrow(/Delete it yourself/);
        expect(existsSync(join(project, 'memo_packages/platform/memo.package.yaml'))).toBe(true);
    });
});
