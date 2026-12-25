// ─── memo-architect status ───────────────────────────────────────────────────
//
// Inspect and transition element lifecycle status from scripts or the shell:
//
//   memo-architect status get [ids...] [--status <status>] [--kind <kind>] [--format json]
//   memo-architect status set <status> <ids...> [--format json]
//
// Every write goes through `writeElement` so it is identity-addressed, compiled
// before commit, and recompiled afterward. A status-only change sets the chosen
// `ElementStatusKind` literal; any subsequent non-status edit on that element
// automatically resets its status back to `draft`.
// ─────────────────────────────────────────────────────────────────────────────

import { resolve } from 'node:path';
import chalk from 'chalk';
import {
    loadProjectSettings, recompileProject, shortNameOf, writeElement,
    type AuthoringContext, type ElementWriteRequest,
} from '../../engine/index.js';

/** Primary lifecycle statuses presented in CLI help and errors. */
export const LIFECYCLE_STATUSES = ['draft', 'inReview', 'approved', 'released', 'deprecated'] as const;

/** All valid `ElementStatusKind` literals accepted by the ontology. */
export const VALID_ELEMENT_STATUSES = [
    ...LIFECYCLE_STATUSES,
    'proposed',
    'retired',
] as const;

export type ElementStatusLiteral = typeof VALID_ELEMENT_STATUSES[number];

export interface StatusGetOptions {
    dir?: string;
    status?: string;
    kind?: string;
    format?: 'text' | 'json';
}

export interface StatusSetOptions {
    dir?: string;
    format?: 'text' | 'json';
}

export interface StatusRow {
    id: string;
    name: string;
    kind: string;
    file: string;
    status: string;
    explicit: boolean;
}

/** Extract the bare literal from `ElementStatusKind::approved` or `approved`. */
export function parseStatusLiteral(raw: string | undefined): string {
    if (!raw) return 'draft';
    const trimmed = raw.trim();
    const sep = trimmed.lastIndexOf('::');
    return (sep >= 0 ? trimmed.slice(sep + 2) : trimmed).replace(/^'|'$/g, '') || 'draft';
}

/** Validate and normalize a user-supplied status string into an `ElementStatusKind` literal. */
export function normalizeStatusInput(input: string): ElementStatusLiteral {
    const literal = parseStatusLiteral(input);
    const match = VALID_ELEMENT_STATUSES.find(s => s.toLowerCase() === literal.toLowerCase());
    if (!match) {
        throw new Error(`Unknown status "${input}". Expected one of: ${LIFECYCLE_STATUSES.join(', ')}.`);
    }
    return match;
}

function contextFor(dir: string | undefined): AuthoringContext {
    const projectDir = resolve(dir ?? '.');
    return { projectDir, config: loadProjectSettings(projectDir) };
}

function resolveElementId(allIds: readonly string[], query: string): string {
    if (allIds.includes(query)) return query;
    const short = shortNameOf(query);
    const matches = allIds.filter(id => shortNameOf(id) === short);
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
        throw new Error(`"${query}" matches more than one element: ${matches.join(', ')}. Pass a qualified ID.`);
    }
    throw new Error(`Element "${query}" was not found in the model.`);
}

export async function statusGetCommand(ids: string[], options: StatusGetOptions = {}): Promise<StatusRow[]> {
    const filterStatus = options.status ? normalizeStatusInput(options.status) : undefined;
    const revision = await recompileProject(contextFor(options.dir));
    const elements = revision.ir.model.elements;
    const allIds = Object.keys(elements);

    const selectedIds = ids.length > 0
        ? ids.map(query => resolveElementId(allIds, query))
        : allIds.filter(id => elements[id].provenance?.declaration.writable !== false);

    const rows: StatusRow[] = [];
    for (const id of selectedIds) {
        const el = elements[id];
        if (!el) continue;
        if (options.kind && el.kind !== options.kind) continue;
        const raw = el.attributes?.status;
        const status = parseStatusLiteral(raw);
        if (filterStatus && status !== filterStatus) continue;
        rows.push({
            id: el.id,
            name: el.name,
            kind: el.kind,
            file: el.file,
            status,
            explicit: raw !== undefined && raw.trim() !== '',
        });
    }
    rows.sort((a, b) => a.id.localeCompare(b.id));

    if (options.format === 'json') {
        console.log(JSON.stringify(rows, null, 2));
        return rows;
    }

    if (rows.length === 0) {
        console.log(chalk.dim('No matching elements.'));
        return rows;
    }

    const statusWidth = Math.max(...rows.map(r => r.status.length), 6);
    const idWidth = Math.max(...rows.map(r => r.id.length), 2);
    for (const row of rows) {
        const badge = row.status.padEnd(statusWidth);
        const colored = row.status === 'approved' ? chalk.green(badge)
            : row.status === 'released' ? chalk.blue(badge)
                : row.status === 'inReview' ? chalk.yellow(badge)
                    : row.status === 'deprecated' || row.status === 'retired' ? chalk.red(badge)
                        : chalk.gray(badge);
        console.log(`${colored}  ${row.id.padEnd(idWidth)}  ${chalk.dim(row.kind)}  ${chalk.dim(row.file)}`);
    }
    return rows;
}

export interface StatusSetResult {
    id: string;
    status: ElementStatusLiteral;
    filePath: string;
    success: boolean;
    error?: string;
}

export async function statusSetCommand(
    statusInput: string,
    ids: string[],
    options: StatusSetOptions = {},
): Promise<StatusSetResult[]> {
    const literal = normalizeStatusInput(statusInput);
    if (ids.length === 0) {
        throw new Error('Pass at least one element ID to update.');
    }

    const context = contextFor(options.dir);
    let revision = await recompileProject(context);
    const results: StatusSetResult[] = [];

    for (const query of ids) {
        const allIds = Object.keys(revision.ir.model.elements);
        const id = resolveElementId(allIds, query);
        const element = revision.ir.model.elements[id];
        if (element.provenance?.declaration.writable === false) {
            throw new Error(`"${id}" is declared in read-only ${element.provenance.declaration.origin} content.`);
        }
        const existingRaw = element.attributes?.status;
        const prefix = existingRaw && existingRaw.includes('::')
            ? existingRaw.slice(0, existingRaw.lastIndexOf('::') + 2)
            : 'ElementStatusKind::';
        const nextStatusValue = `${prefix}${literal}`;
        const irIdentity = revision.index.byMemoElement[id];
        if (!irIdentity) {
            throw new Error(`"${id}" has no writable declaration identity in the compiled model.`);
        }

        const request: ElementWriteRequest = {
            id,
            shortName: shortNameOf(id),
            name: element.name,
            kind: element.kind,
            layer: element.layer,
            file: element.file,
            doc: element.doc,
            irIdentity,
            attributes: { ...(element.attributes ?? {}), status: nextStatusValue },
            current: {
                name: element.name,
                kind: element.kind,
                doc: element.doc,
                attributes: { ...(element.attributes ?? {}) },
            },
        };

        const outcome = await writeElement(
            { ...context, irIndex: revision.index, outlines: revision.outlines },
            request,
        );
        if (!outcome.success) {
            throw new Error(`Failed to set status on "${id}": ${outcome.error ?? 'write failed'}`);
        }
        if (outcome.revision) {
            revision = outcome.revision;
        }
        results.push({ id, status: literal, filePath: outcome.filePath, success: true });
    }

    if (options.format === 'json') {
        console.log(JSON.stringify(results, null, 2));
        return results;
    }

    for (const item of results) {
        console.log(chalk.green(`Updated ${item.id} → ${item.status}`), chalk.dim(`in ${item.filePath}`));
    }
    return results;
}
