// Every citation in every shipped DHF template resolves against the standards
// library, MEMO Tools' (tested there). In a regulated artifact a citation that
// does not resolve is a plausible line in a submission; here it is a red test.

import { describe, it, expect } from 'vitest';
import { loadStandardsLibrary, resolveClause } from '../index.js';
import { listBuiltinTemplates } from '../dhf/template-resolver.js';

const library = loadStandardsLibrary();
const templates = listBuiltinTemplates();

// Templates that carry compliance content. `shared/snippets/` holds document
// fragments — an approval block claims no clause. `listBuiltinTemplates` ids
// them as `snippets/x` rather than `shared/snippets/x`, so the directory name
// is what excludes them; the `shared/` prefix never matches.
const documentTemplates = templates.filter(t => t.standard !== 'snippets' && !t.id.startsWith('shared/'));

describe('every shipped template resolves against the library', () => {
    it('found the templates at all', () => {
        // A glob or a resolver that matches nothing is not an error by itself,
        // so the count is asserted before anything iterates over it.
        expect(documentTemplates.length).toBeGreaterThan(30);
    });

    it('names a standard the library carries', () => {
        const unresolved: string[] = [];
        for (const t of documentTemplates) {
            const designation = t.frontmatter.standard;
            if (!designation || !library.standards.has(designation)) {
                unresolved.push(`${t.id}: ${designation ?? '(none)'}`);
            }
        }
        expect(unresolved).toEqual([]);
    });

    it('cites only clauses the library declares', () => {
        const unresolved: string[] = [];
        for (const t of documentTemplates) {
            for (const entry of t.frontmatter.clauses ?? []) {
                const result = resolveClause(library, entry, t.frontmatter.standard);
                if (!result.ok) unresolved.push(`${t.id}: "${entry}" — ${result.reason}`);
            }
        }
        expect(unresolved).toEqual([]);
    });

    it('maps every standard directory to a RegulatoryStandard', () => {
        // The directory is the unit the Architect groups by and the template
        // resolver searches, so a directory whose documents claim a standard
        // the library has never heard of is a group that cannot be labelled.
        const byDirectory = new Map<string, Set<string>>();
        for (const t of documentTemplates) {
            if (!byDirectory.has(t.standard)) byDirectory.set(t.standard, new Set());
            if (t.frontmatter.standard) byDirectory.get(t.standard)!.add(t.frontmatter.standard);
        }
        expect(byDirectory.size).toBeGreaterThan(0);

        const unmapped: string[] = [];
        for (const [dir, designations] of byDirectory) {
            if (designations.size === 0) unmapped.push(`${dir}: no template names a standard`);
            for (const d of designations) {
                if (!library.standards.has(d)) unmapped.push(`${dir}: ${d}`);
            }
        }
        expect(unmapped).toEqual([]);
    });
});
