/**
 * Glossary & Acronyms index extracted live from the active MEMO model workspace.
 */

import type { MemoElement } from '@engine/browser';

export interface GlossaryEntry {
    id: string;
    shortId?: string;
    idFamily?: string;
    term: string;
    name: string;
    kind: string;
    layer: string;
    definition: string;
    letter: string;
}

export interface AcronymEntry {
    acronym: string;
    expansion: string;
    occurrences: Array<{ id: string; shortId?: string; idFamily?: string; name: string; kind: string }>;
}

const STOP_ACRONYMS = new Set([
    'THE', 'AND', 'FOR', 'NOT', 'ALL', 'ANY', 'ARE', 'BUT', 'CAN', 'HAS', 'HAD', 'MAY',
    'NEW', 'NOW', 'ONE', 'OUT', 'PER', 'RUN', 'SET', 'USE', 'VIA', 'WAS', 'WHO', 'WHY',
    'TODO', 'TBD', 'TBC', 'NOTE', 'NONE', 'NULL', 'TRUE', 'FALSE', 'HTTP', 'HTTPS',
]);

/** Extract `Full Expansion (ACRONYM)` or `ACRONYM (Full Expansion)` pairs from text. */
function extractDefinedAcronyms(text: string): Array<{ acronym: string; expansion: string }> {
    const out: Array<{ acronym: string; expansion: string }> = [];
    // Pattern 1: "Continuous Infusion Unit (CIU)"
    const re1 = /\b([A-Z][a-zA-Z0-9-]+(?:\s+[A-Za-z0-9-]+){1,5})\s*\(([A-Z][A-Z0-9-]{1,6})\)/g;
    let m: RegExpExecArray | null;
    while ((m = re1.exec(text)) !== null) {
        const acronym = m[2];
        if (!STOP_ACRONYMS.has(acronym)) out.push({ acronym, expansion: m[1].trim() });
    }
    // Pattern 2: "CIU (Continuous Infusion Unit)"
    const re2 = /\b([A-Z][A-Z0-9-]{1,6})\s*\(([A-Z][a-zA-Z0-9-]+(?:\s+[A-Za-z0-9-]+){1,5})\)/g;
    while ((m = re2.exec(text)) !== null) {
        const acronym = m[1];
        if (!STOP_ACRONYMS.has(acronym)) out.push({ acronym, expansion: m[2].trim() });
    }
    return out;
}

/** Extract standalone uppercase acronyms (2–6 chars) appearing in labels/docs. */
function extractBareAcronyms(text: string): string[] {
    const matches = text.match(/\b[A-Z][A-Z0-9]{1,5}\b/g) ?? [];
    return matches.filter(tok => /[A-Z]{2,}/.test(tok) && !STOP_ACRONYMS.has(tok) && !/^\d+$/.test(tok));
}

export function buildGlossaryAndAcronyms(elements: readonly MemoElement[]): {
    glossary: GlossaryEntry[];
    acronyms: AcronymEntry[];
    layers: string[];
} {
    const glossary: GlossaryEntry[] = [];
    const layerSet = new Set<string>();
    const acronymMap = new Map<string, {
        expansion: string;
        occurrences: Map<string, { id: string; shortId?: string; idFamily?: string; name: string; kind: string }>;
    }>();

    const recordAcronym = (acronym: string, expansion: string, el: MemoElement) => {
        let entry = acronymMap.get(acronym);
        if (!entry) {
            entry = { expansion, occurrences: new Map() };
            acronymMap.set(acronym, entry);
        } else if (!entry.expansion && expansion) {
            entry.expansion = expansion;
        }
        if (!entry.occurrences.has(el.id)) {
            entry.occurrences.set(el.id, {
                id: el.id,
                shortId: el.shortId,
                idFamily: el.idFamily,
                name: el.attributes?.label?.trim() || el.name,
                kind: el.kind,
            });
        }
    };

    for (const el of elements) {
        const label = el.attributes?.label?.trim() || el.name;
        const shortDesc = el.attributes?.shortDescription?.trim() || '';
        const doc = el.doc?.trim() || '';
        const definition = shortDesc && doc && shortDesc !== doc
            ? `${shortDesc} — ${doc}`
            : (shortDesc || doc);
        const layer = el.layer || 'core';
        const isVocabKind = /term|glossary|acronym|anatomy|vocabulary|concept|dataitem|interfaceitem/i.test(el.kind);

        if (definition.length > 0 || isVocabKind) {
            layerSet.add(layer);
            const first = label.charAt(0).toUpperCase();
            glossary.push({
                id: el.id,
                shortId: el.shortId,
                idFamily: el.idFamily,
                term: label,
                name: el.name,
                kind: el.kind,
                layer,
                definition,
                letter: /[A-Z]/.test(first) ? first : '#',
            });
        }

        const combined = `${label} ${shortDesc} ${doc}`;
        for (const { acronym, expansion } of extractDefinedAcronyms(combined)) {
            recordAcronym(acronym, expansion, el);
        }
        for (const acronym of extractBareAcronyms(combined)) {
            recordAcronym(acronym, '', el);
        }
    }

    glossary.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }));

    const acronyms: AcronymEntry[] = Array.from(acronymMap.entries())
        .map(([acronym, data]) => ({
            acronym,
            expansion: data.expansion,
            occurrences: Array.from(data.occurrences.values()).sort((a, b) => a.name.localeCompare(b.name)),
        }))
        .filter(a => a.expansion.length > 0 || a.occurrences.length >= 2)
        .sort((a, b) => a.acronym.localeCompare(b.acronym));

    return {
        glossary,
        acronyms,
        layers: Array.from(layerSet).sort(),
    };
}

export function glossaryToMarkdown(glossary: readonly GlossaryEntry[], acronyms: readonly AcronymEntry[]): string {
    const lines: string[] = ['# Model Glossary & Acronyms', ''];
    lines.push('## Acronyms & Abbreviations', '');
    if (acronyms.length === 0) {
        lines.push('_No acronyms detected._', '');
    } else {
        lines.push('| Acronym | Expansion | Referenced in |', '| --- | --- | --- |');
        for (const a of acronyms) {
            const refs = a.occurrences.slice(0, 4).map(o => o.name).join(', ') + (a.occurrences.length > 4 ? ` (+${a.occurrences.length - 4})` : '');
            lines.push(`| ${a.acronym} | ${a.expansion || '—'} | ${refs} |`);
        }
        lines.push('');
    }
    lines.push('## Glossary Terms', '');
    if (glossary.length === 0) {
        lines.push('_No glossary terms found._', '');
    } else {
        lines.push('| Term | Kind | Layer | Definition |', '| --- | --- | --- | --- |');
        for (const g of glossary) {
            const def = g.definition.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
            lines.push(`| ${g.term} | ${g.kind} | ${g.layer} | ${def || '—'} |`);
        }
        lines.push('');
    }
    return lines.join('\n');
}
