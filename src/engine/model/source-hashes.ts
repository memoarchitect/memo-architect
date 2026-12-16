import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { layoutBlindRevision } from './view-layout-block.js';

/**
 * The revision of each source file, by its path in the project.
 *
 * A build takes seconds, and a file can be moved or deleted after the build listed it. Such a file is left out:
 * its removal is a change of its own, which starts the next build.
 */
export function sourceHashesOf(cwd: string, files: readonly string[]): Record<string, string> {
    const hashes: Record<string, string> = {};
    for (const file of files) {
        let text: string;
        try {
            text = readFileSync(file, 'utf8');
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
            throw error;
        }
        hashes[relative(cwd, file).replaceAll('\\', '/')] = layoutBlindRevision(text);
    }
    return hashes;
}
