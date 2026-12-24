// ─── Triage decisions as a VEX file ──────────────────────────────────────────
//
// OpenVEX 0.2.0: its four statuses and five reasons are the ones a `VulnerabilityAssessment` has, so nothing is
// translated by judgement. One statement per decision: the product is the system, and the software is its subcomponent.
// A row nobody has decided on is left out: a statement about it would say something the team has not.
//
// A `fixed` statement is about the version that has the fix, never the one the vulnerability was found in: a scanner
// that reads the file would otherwise stop reporting a version that is still vulnerable.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import type { TriageRow } from './vulnerability-triage.js';

const STATUS = { underInvestigation: 'under_investigation', notAffected: 'not_affected', affected: 'affected', fixed: 'fixed' } as const;
const JUSTIFICATION: Record<string, string> = {
    componentNotPresent: 'component_not_present', vulnerableCodeNotPresent: 'vulnerable_code_not_present',
    vulnerableCodeNotInExecutePath: 'vulnerable_code_not_in_execute_path',
    vulnerableCodeNotControllableByAdversary: 'vulnerable_code_cannot_be_controlled_by_adversary', inlineMitigationsExist: 'inline_mitigations_already_exist',
};

interface Component { '@id': string; identifiers?: { purl?: string; cpe22?: string; cpe23?: string }; subcomponents?: Component[] }
interface Statement {
    vulnerability: { name: string; description?: string }; timestamp?: string; products: Component[]; status: string;
    status_notes?: string; justification?: string; impact_statement?: string; action_statement?: string;
}
export interface OpenVexDocument { '@context': string; '@id': string; author: string; timestamp: string; version: number; tooling: string; statements: Statement[] }

export interface VexExport {
    document: OpenVexDocument;
    /** Rows left out because nobody has decided on them. */
    undecided: TriageRow[];
    /** Decisions the format cannot take as they are: no reason, no action, or nothing that says which product. */
    incomplete: TriageRow[];
}

/** The package URL of an element: its own with this version, else a generic one made from its name. */
function component(model: MemoModelDTO, id: string, fixedIn?: string): Component {
    const element = model.elements[id], at = element.attributes ?? {};
    const item = model.elements[model.relationships.find(link => link.type === 'releaseOf' && link.sourceId === id)?.targetId ?? ''];
    const version = fixedIn ?? at.revision ?? at.version, written = at.packageUrl || item?.attributes?.packageUrl;
    const named = written?.split(/[?#]/)[0] ?? `pkg:generic/${encodeURIComponent((item ?? element).name.trim().toLowerCase().replace(/\s+/g, '-'))}`;
    const versioned = named.lastIndexOf('@') > named.lastIndexOf('/');
    const purl = version ? `${versioned ? named.slice(0, named.lastIndexOf('@')) : named}@${encodeURIComponent(version)}` : named;
    // A CPE names the version it was written for, not the one with the fix.
    const cpe = fixedIn ? undefined : at.cpe;
    return { '@id': purl, identifiers: { purl, ...(cpe ? { [cpe.startsWith('cpe:2.3:') ? 'cpe23' : 'cpe22']: cpe } : {}) } };
}

export function openVex(model: MemoModelDTO, rows: readonly TriageRow[], { author, id, timestamp }: { author: string; id: string; timestamp: string }): VexExport {
    const undecided: TriageRow[] = [], incomplete: TriageRow[] = [], statements: Statement[] = [];
    for (const row of rows) {
        const { current: decision, vulnerability, softwareId, systemId } = row;
        if (!decision) { undecided.push(row); continue; }
        const { status, reason, statement, fixedIn, date } = decision;
        const unsaid = status === 'notAffected' && !(reason && JUSTIFICATION[reason]) && !statement || status === 'affected' && !statement || status === 'fixed' && !fixedIn;
        if (unsaid || !(softwareId && model.elements[softwareId]) && !(systemId && model.elements[systemId])) { incomplete.push(row); continue; }
        const software = softwareId ? component(model, softwareId, status === 'fixed' ? fixedIn : undefined) : undefined;
        const system = systemId ? component(model, systemId) : undefined;
        const doc = model.elements[vulnerability.id]?.doc?.trim();
        statements.push({
            vulnerability: { name: vulnerability.cve ?? model.elements[vulnerability.id]?.shortId ?? vulnerability.name, ...(vulnerability.cve ? {} : { description: vulnerability.name }), ...(doc ? { description: doc } : {}) },
            ...(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { timestamp: `${date}T00:00:00Z` } : {}),
            products: [system ? { ...system, ...(software ? { subcomponents: [software] } : {}) } : software!],
            status: STATUS[status],
            ...(status === 'notAffected' ? { ...(reason && JUSTIFICATION[reason] ? { justification: JUSTIFICATION[reason] } : {}), ...(statement ? { impact_statement: statement } : {}) }
                : status === 'affected' ? { action_statement: statement }
                    : status === 'fixed' ? { status_notes: [`Fixed in version ${fixedIn}.`, statement].filter(Boolean).join(' ') } : statement ? { status_notes: statement } : {}),
        });
    }
    return { document: { '@context': 'https://openvex.dev/ns/v0.2.0', '@id': id, author, timestamp, version: 1, tooling: 'MEMO Architect', statements }, undecided, incomplete };
}
