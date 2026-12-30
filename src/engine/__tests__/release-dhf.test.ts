import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { selectedOutlineSource } from '../authoring/outline-source.js';
import { writeDocument, type DocumentAddRequest } from '../server/document-writer.js';
import { historyOf, readReleaseDhf, readReleaseDocument, writeReleaseDhf } from '../dhf/release-dhf.js';
import { loadProjectModel, type ProjectModel } from '../index.js';
import { compilerConfigured, examplesPresent, createFamilyRepo, type FamilyRepo } from '@memoarchitect/tools/testing';

// The design history of a release: a list of documents kept apart from the documents themselves.

const config = { toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } } as never;
const HISTORY = 'model/catalog/sos/design_history.sysml';

const LIST = `package robot_cell_family_design_history {
    private import memo_core_elements::*;
    private import memo_core_dimensions::*;
    private import memo_core_enumerations::*;
    private import memo_artifacts_configuration_management::*;
    private import memo_architecture_implementation_software_structure::*;

    part docPlan : DocumentDefinition {
        @MemoIdentity { :>> label = "Development plan"; }
        attribute :>> documentNumber = "DOC-1";
        attribute :>> documentKind = ArtifactKind::plan;
    }
    part docSoup : DocumentDefinition {
        @MemoIdentity { :>> label = "SOUP list"; }
        attribute :>> documentNumber = "DOC-2";
        attribute :>> templateId = "soup-versions";
    }
    part docBroken : DocumentDefinition {
        @MemoIdentity { :>> label = "Broken"; }
        attribute :>> documentNumber = "DOC-3";
        attribute :>> templateId = "no-such-template";
    }
    part docElsewhere : DocumentDefinition {
        @MemoIdentity { :>> label = "Not this system's"; }
    }
    part docPlan_A : DocumentRevision {
        attribute :>> revision = "A";
        attribute :>> uri = "https://plm.example/1";
    }
    part maths : SOUPSoftwareModule { @MemoIdentity { :>> label = "Maths"; } }
    part maths_1 : SOUPVersion { @MemoIdentity { :>> label = "Maths 1"; } attribute :>> revision = "1"; }
    part maths_2 : SOUPVersion { @MemoIdentity { :>> label = "Maths 2"; } attribute :>> revision = "2"; }
    part relPlanned : ReleaseRecord { attribute :>> revision = "P"; }

    #ReleaseOf dependency from maths_1 to maths;
    #ReleaseOf dependency from maths_2 to maths;
    #ReleaseOf dependency from docPlan_A to docPlan;
    #ReleaseOf dependency from relPlanned to @SYSTEM@;
    #Contains dependency from @RELEASE@ to docPlan_A;
    #Contains dependency from @RELEASE@ to maths_1;
    #Contains dependency from relPlanned to maths_2;
    #InDesignHistoryOf dependency from docPlan to @SYSTEM@;
    #InDesignHistoryOf dependency from docSoup to @SYSTEM@;
    #InDesignHistoryOf dependency from docBroken to @SYSTEM@;
}
`;

describe.runIf(compilerConfigured && examplesPresent)('the design history of a release', () => {
    let repo: FamilyRepo;
    let working: ProjectModel;
    let scratch: string;
    const git = (...args: string[]) => execFileSync('git', ['-C', repo.root, ...args], { encoding: 'utf8' }).trim();
    const load = () => loadProjectModel({ projectRoot: repo.root, config, cache: false });
    const idOf = (name: string) => [...working.model.elements.values()].find(e => e.shortName === name)!.id;
    const build = (release: string) => writeReleaseDhf({
        projectRoot: repo.root, working, release, outputDir: join(scratch, 'out'), config, customTemplateDir: join(scratch, 'templates'),
    });

    beforeAll(async () => {
        repo = createFamilyRepo();
        working = await load();
        mkdirSync(join(repo.root, 'model/catalog/sos'), { recursive: true });
        writeFileSync(join(repo.root, HISTORY), LIST.replaceAll('@SYSTEM@', idOf('OutputStageSystem')).replaceAll('@RELEASE@', idOf('relOutputEu')));
        git('add', HISTORY);
        git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'design history');
        working = await load();
        expect(working.model.errors).toEqual([]);
        scratch = realpathSync(mkdtempSync(join(tmpdir(), 'memo-release-')));
        mkdirSync(join(scratch, 'templates'));
        writeFileSync(join(scratch, 'templates', 'soup-versions.md'), `---
id: soup-versions
title: SOUP versions
standard: project
clauses: []
required_for: []
---

\`\`\`memo-query
kind: SOUPVersion
display: table
columns: name, revision
empty: "none"
\`\`\`
`);
    }, 300_000);
    afterEach(() => { git('checkout', '-q', '--', '.'); git('clean', '-fdq', '-e', '.memo'); });
    afterAll(() => { repo?.remove(); rmSync(scratch, { recursive: true, force: true }); });

    it('lists the system\'s documents, with the revision the release contains', () => {
        const list = (release: string) => historyOf(working, idOf('OutputStageSystem'), idOf(release)).map(d => [d.number, d.title, d.revisions.map(r => r.revision)]);
        expect(list('relOutputEu')).toEqual([['DOC-1', 'Development plan', ['A']], ['DOC-2', 'SOUP list', []], ['DOC-3', 'Broken', []]]);
        expect(list('relPlanned')[0]).toEqual(['DOC-1', 'Development plan', []]);
    });

    it('builds the ones with a template at the release\'s commit, with its SOUP versions, and says which failed', async () => {
        const history = await build('relOutputEu');
        expect(history).toMatchObject({ commit: repo.c3, draft: false });
        expect(history.documents.map(d => [d.id, d.definition])).toEqual([['DOC-2', idOf('docSoup')]]);
        expect(history.failed.map(f => f.id)).toEqual(['DOC-3']);
        const text = readReleaseDocument(working.model, join(scratch, 'out'), 'relOutputEu', 'DOC-2');
        expect(text).toContain('Maths 1');
        expect(text).not.toContain('Maths 2');
        const index = readFileSync(join(scratch, 'out/OutputStageSystem/relOutputEu/index.md'), 'utf8');
        expect(index).toContain('| DOC-1 | Development plan | A | — | <https://plm.example/1> |');
        expect(index).toContain('| DOC-3 | Broken | — | — | **missing** |');
        expect(readReleaseDhf(working.model, join(scratch, 'out'), 'relOutputEu')).toEqual(history);
    }, 240_000);

    it('builds a release with no commit from the working model, as a draft', async () => {
        const history = await build('relPlanned');
        expect(history).toMatchObject({ commit: '', draft: true });
        expect(readReleaseDocument(working.model, join(scratch, 'out'), 'relPlanned', 'DOC-2')).toContain('Maths 2');
        expect(readFileSync(join(scratch, 'out/OutputStageSystem/relPlanned/index.md'), 'utf8')).toContain('**Draft**');
        expect(() => readReleaseDocument(working.model, join(scratch, 'out'), 'relPlanned', '../../x')).toThrow(/not a document/);
    }, 240_000);

    const add = (over: Partial<DocumentAddRequest>) => writeDocument(
        { systemId: idOf('OutputStageSystem'), document: { name: 'docRisk', title: 'Risk "file"', number: 'DOC-4', kind: 'testReport' }, file: HISTORY, ...over },
        { projectRoot: repo.root, outlines: selectedOutlineSource(repo.root, config) });

    it('adds a document, its place on the list and its revision in one write, and the model reads them back', async () => {
        const revision = { releaseId: idOf('relPlanned'), revision: '1.2', status: 'released', uri: 'https://plm.example/4' };
        expect(await add({ revision })).toEqual({ success: true, filePath: HISTORY });
        expect(await add({ document: { existing: idOf('docPlan'), listed: true }, revision: { ...revision, revision: 'B' } })).toMatchObject({ success: true });
        const after = await load();
        const list = historyOf(after, idOf('OutputStageSystem'), idOf('relPlanned'));
        expect(list.find(d => d.number === 'DOC-4')).toMatchObject({ title: 'Risk "file"', kind: 'testReport', listed: true, revisions: [{ revision: '1.2', status: 'released', uri: 'https://plm.example/4' }] });
        expect(list.find(d => d.number === 'DOC-1')!.revisions.map(r => r.revision)).toEqual(['B']);
    }, 240_000);

    it('writes a file of its own when there is none', async () => {
        const file = 'model/catalog/sos/more_documents.sysml';
        expect(await add({ file })).toEqual({ success: true, filePath: file });
        const after = await load();
        expect(after.model.errors).toEqual([]);
        expect(historyOf(after, idOf('OutputStageSystem'), idOf('relPlanned')).some(d => d.number === 'DOC-4')).toBe(true);
    }, 240_000);

    it('refuses what would not be a document, and writes nothing', async () => {
        const before = readFileSync(join(repo.root, HISTORY), 'utf8');
        const releaseId = idOf('relPlanned');
        for (const [over, reason] of [
            [{ file: 'model/catalog/systems/manipulation/d.sysml' }, /not written under systems/],
            [{ file: '../d.sysml' }, /not a project file/],
            [{ document: { name: 'a b', title: 'x' } }, /not a name/],
            [{ document: { name: 'x', title: ' ' } }, /title/],
            [{ document: { name: 'x', title: 'x', kind: 'Plan; part y' } }, /not a kind/],
            [{ document: { existing: idOf('docPlan'), listed: true } }, /already in/],
            [{ revision: { releaseId, revision: 'A', uri: 'javascript:alert(1)' } }, /http/],
            [{ revision: { releaseId, revision: ' ' } }, /has a revision/],
            [{ document: { name: 'docPlan', title: 'Again' } }, /./],
        ] as [Partial<DocumentAddRequest>, RegExp][]) {
            const result = await add(over);
            expect([result.success, result.error]).toEqual([false, expect.stringMatching(reason)]);
        }
        expect(readFileSync(join(repo.root, HISTORY), 'utf8')).toBe(before);
        expect(existsSync(join(repo.root, 'model/catalog/systems/manipulation/d.sysml'))).toBe(false);
    }, 240_000);
});
