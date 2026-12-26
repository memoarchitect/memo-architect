import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compilerConfigured, withExample } from '@memoarchitect/tools/testing';
import { dhfReviewPacketCommand, exportDhfCommand } from '../dhf.js';

const DOCUMENT = `---
id: DOC-ICD-001
title: Ports
template: system/icd-system
dhf: true
---

\`\`\`memo-query
kind: MemoPort
display: count
label: Ports
\`\`\`
`;

/** Runs a command that may stop the process, and returns what it wrote to the error stream. */
async function errorsOf(run: () => void | Promise<void>): Promise<string> {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation((...args) => { lines.push(args.join(' ')); });
    vi.spyOn(process, 'exit').mockImplementation(code => { throw new Error(`exit ${code}`); });
    await expect((async () => run())()).rejects.toThrow('exit 1');
    vi.restoreAllMocks();
    return lines.join('\n');
}

describe('memo-architect dhf review-packet', () => {
    it('writes nothing and names the commands that do', async () => {
        const said = await errorsOf(() => dhfReviewPacketCommand());
        expect(said).toContain('memo-architect export doc <id>');
        expect(said).toContain('memo-architect export dhf');
    });
});

describe.runIf(compilerConfigured)('memo-architect export dhf', () => {
    const original = process.cwd();
    afterEach(() => { process.chdir(original); vi.restoreAllMocks(); });

    it('writes nothing without documents, and each command it names writes the document once there is one', () => withExample({}, async (_, root) => {
        process.chdir(root);
        expect(await errorsOf(() => exportDhfCommand({ output: 'none', format: 'html' }))).toContain('This project has no documents to export.');
        expect(existsSync(join(root, 'none'))).toBe(false);

        mkdirSync(join(root, 'dhf/documents'), { recursive: true });
        writeFileSync(join(root, 'dhf/documents/DOC-ICD-001.md'), DOCUMENT);
        expect(await errorsOf(() => exportDhfCommand({ target: 'rmp', output: 'none' }))).toContain('No document matches rmp. The documents are: DOC-ICD-001');

        vi.spyOn(console, 'log').mockImplementation(() => {});
        await exportDhfCommand({ document: 'DOC-ICD-001', format: 'docx', output: 'one' });
        expect(existsSync(join(root, 'one/DOC-ICD-001.docx'))).toBe(true);
        await exportDhfCommand({ format: 'md', output: 'all' });
        expect(readFileSync(join(root, 'all/documents/DOC-ICD-001.md'), 'utf8')).toMatch(/\*\*Ports:\*\* \d+/);
        await exportDhfCommand({ target: 'system/icd-system', format: 'html', output: 'template' });
        expect(existsSync(join(root, 'template/documents/DOC-ICD-001.html'))).toBe(true);
    }), 240_000);
});
