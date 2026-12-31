import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The viewer's export (viewer/export.mjs) runs on the built engine, as it does when installed.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const built = existsSync(resolve(ROOT, 'lib/engine/index.js'));

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!built)('viewer export', () => {
    let viewer: any;
    let dir: string;
    const read = (out: string, slug: string) => {
        const text = readFileSync(join(out, 'models', `${slug}.js`), 'utf8');
        return JSON.parse(text.slice(text.indexOf('] = {') + 4).replace(/;\s*$/, ''));
    };
    beforeAll(async () => {
        viewer = await import(pathToFileURL(resolve(ROOT, 'viewer/export.mjs')).href);
        dir = mkdtempSync(join(tmpdir(), 'memo-viewer-test-'));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('counts findings by severity', () => {
        const violations = ['error', 'warning', 'warning', 'info'].map(severity => ({ severity }));
        expect(viewer.countFindings({ violations })).toEqual({ errors: 1, warnings: 2, infos: 1 });
        expect(viewer.countFindings(undefined)).toEqual({ errors: 0, warnings: 0, infos: 0 });
    });

    it('addresses an element by its own ID, and by its UUID when two share one or it cannot be in a link', () => {
        const keys = viewer.addressKeys([
            { id: 'a', displayId: 'HZ-001', uuid: 'u1' }, { id: 'b', displayId: 'X', uuid: 'u2' },
            { id: 'c', displayId: 'X', uuid: 'u3' }, { id: 'd', displayId: 'a b', uuid: 'u4' }, { id: 'e', uuid: 'u5' },
        ]);
        expect([...keys.values()]).toEqual(['HZ-001', 'u2', 'u3', 'u4', 'u5']);
    });

    it('keeps the author’s order in a book and reports what the model no longer has', () => {
        const warnings: string[] = [];
        const page = (chapters: string[], sections: object) => ({
            id: 'viewpoint-book-pump', scope: 'shared', path: '', title: '',
            content: `---\nviewpoint-book: ${JSON.stringify({ chapters, sections })}\n---\n\n# Pump\n\n## Glossary\n\nTerm\n\n## References\n`,
        });
        const books = viewer.exportBooks([page(['risk', 'gone', 'logical'], { risk: ['R2', 'R1', 'R9'], logical: ['L1'] })],
            [{ id: 'logical' }, { id: 'risk' }], [{ id: 'R1' }, { id: 'R2' }, { id: 'L1' }], (m: string) => warnings.push(m));
        expect(books).toEqual([{ id: 'pump', title: 'Pump', glossary: 'Term', references: '',
            chapters: [{ viewpoint: 'risk', views: ['R2', 'R1'] }, { viewpoint: 'logical', views: ['L1'] }] }]);
        expect(warnings[0]).toContain('gone, R9');
    });

    it('exports a model with keys and a repeatable revision, and fails on an empty one after writing the rest', async () => {
        const ontology = dirname(createRequire(import.meta.url).resolve('@memoarchitect/ontology/package.json'));
        const good = join(dir, 'good'), empty = join(dir, 'empty'), out = join(dir, 'out');
        cpSync(join(ontology, 'examples/surgical-robot'), good, { recursive: true });
        mkdirSync(join(empty, 'model'), { recursive: true });
        writeFileSync(join(empty, 'memo.package.yaml'), 'name: empty\nentrypoint: model/project.sysml\ninclude: [model]\n');
        writeFileSync(join(empty, 'model/project.sysml'), 'package broken {\n    part def A { part b : ; }\n');

        await expect(viewer.exportViewer({ out, projects: [empty, good] })).rejects.toThrow(/Not every model could be exported\.\n {2}empty: /);
        expect(existsSync(join(out, 'models/empty.js'))).toBe(false);
        expect(existsSync(join(out, 'index.html'))).toBe(true);

        const [first] = await viewer.exportViewer({ out, projects: [good] });
        const a = read(out, first.slug);
        const moved = join(dir, 'another checkout', 'good');
        cpSync(good, moved, { recursive: true });
        await viewer.exportViewer({ out, projects: [moved] });
        const exported = readFileSync(join(out, 'models', `${first.slug}.js`), 'utf8');
        expect(exported).toContain('"sourceUri":"model/');
        // A library file is named by its package, whichever of MEMO's it is in.
        expect(exported).toMatch(/"sourceUri":"@memoarchitect\/[a-z-]+\/src\//);
        for (const path of [dir, ontology, 'node_modules']) {
            for (const spelling of [path, path.replaceAll('\\', '/')]) {
                expect(exported.includes(JSON.stringify(spelling).slice(1, -1))).toBe(false);
            }
        }
        expect(a.format).toBe('memo-viewer/3');
        // What Architect's canvas draws the views from: the model, and each stored layout by view id.
        expect(Object.keys(a.canvas.model.elements).length).toBeGreaterThan(0);
        for (const id of Object.keys(a.canvas.layouts)) expect(a.canvas.model.diagrams.some((d: any) => d.id === id)).toBe(true);
        expect(readFileSync(join(out, 'index.html'), 'utf8')).toContain('MemoViewerCanvas');
        // Who each viewpoint is written for, as memo-tools resolves it, the library's own viewpoints included.
        for (const p of a.viewpoints) expect(p.stakeholders.length).toBe(a.canvas.model.viewpoints.find((v: any) => v.id === p.id)?.stakeholders?.length ?? 0);
        expect(a.viewpoints.some((p: any) => p.stakeholders.length)).toBe(true);
        expect(new Set(a.elements.map((e: any) => e.key)).size).toBe(a.elements.length);
        expect(read(out, first.slug).revision.content).toBe(a.revision.content);
    }, 120_000);
});
