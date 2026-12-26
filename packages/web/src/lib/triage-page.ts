// What the triage pages show, worked out from the triage rows. Nothing here is saved.

import { usagesOf, vulnerabilityTriage, type MemoElement, type MemoModelDTO, type TriageRow, type TriageState } from '@engine/browser';

export const STATES: { state: TriageState; label: string }[] = [
    { state: 'new', label: 'New' },
    { state: 'underInvestigation', label: 'Under investigation' },
    { state: 'affected', label: 'Affected' },
    { state: 'notAffected', label: 'Not affected' },
    { state: 'fixed', label: 'Fixed' },
];
export const stateLabel = (state: string) => STATES.find(item => item.state === state)?.label ?? state;

/** A chosen system and the systems it holds, at any depth. */
function systemsWithin(model: MemoModelDTO, systemId: string): Set<string> {
    const within = new Set([systemId]);
    const workspaces = model.workspaceMembership?.workspaces ?? [];
    for (let size = 0; size !== within.size;) {
        size = within.size;
        for (const workspace of workspaces) if (workspace.parents?.some(parent => within.has(parent))) within.add(workspace.root);
    }
    return within;
}

/** The rows of one system, or of the whole model: what needs a decision first, then the highest score. */
export function triageQueue(model: MemoModelDTO, systemId: string): TriageRow[] {
    const within = systemId ? systemsWithin(model, systemId) : undefined;
    const rank = (row: TriageRow) => STATES.findIndex(item => item.state === row.state);
    return vulnerabilityTriage(model).filter(row => !within || (row.systemId ? within.has(row.systemId) : model.workspaceMembership?.membership[row.vulnerability.id]?.includes(systemId)))
        .sort((x, y) => rank(x) - rank(y) || (y.vulnerability.score ?? -1) - (x.vulnerability.score ?? -1) || x.vulnerability.name.localeCompare(y.vulnerability.name));
}

export interface Weakness { cwe: string; vulnerabilities: TriageRow['vulnerability'][]; findings: MemoElement[] }

/** Each weakness that the vulnerabilities triaged in a system refer to, or a static analysis finding among `items` does. */
export function weaknesses(model: MemoModelDTO, systemId: string, items: readonly MemoElement[]): { listed: Weakness[]; without: TriageRow['vulnerability'][] } {
    const byCwe = new Map<string, Weakness>(), without: TriageRow['vulnerability'][] = [];
    const of = (cwe: string) => byCwe.get(cwe) ?? byCwe.set(cwe, { cwe, vulnerabilities: [], findings: [] }).get(cwe)!;
    for (const facts of new Map(triageQueue(model, systemId).map(row => [row.vulnerability.id, row.vulnerability])).values()) {
        if (!facts.cwes.length) without.push(facts);
        for (const cwe of facts.cwes) of(cwe).vulnerabilities.push(facts);
    }
    for (const item of items) if (item.attributes?.weaknessReference) of(item.attributes.weaknessReference).findings.push(item);
    const count = (entry: Weakness) => entry.vulnerabilities.length + entry.findings.length;
    return { listed: [...byCwe.values()].sort((x, y) => count(y) - count(x) || x.cwe.localeCompare(y.cwe, undefined, { numeric: true })), without };
}

/** The software a vulnerability can be said to be in: versions of SOUP, bill of materials entries, and the product's own. */
export function softwareChoices(model: MemoModelDTO, systemId: string): MemoElement[] {
    const inSystem = (id: string) => !systemId || model.workspaceMembership?.membership[id]?.includes(systemId);
    return [...new Map(['SOUPVersion', 'SBOMEntry', 'SoftwareElement'].flatMap(kind => usagesOf(model, kind)).map(item => [item.id, item])).values()]
        .filter(item => inSystem(item.id)).sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
}

/** The name of software with its version, where the name does not already say it. */
export function softwareName(model: MemoModelDTO, id: string | undefined): string {
    const element = id ? model.elements[id] : undefined;
    if (!element) return '';
    const version = element.attributes?.revision ?? element.attributes?.version;
    return version && !element.name.includes(version) ? `${element.name} ${version}` : element.name;
}

/**
 * The element new triage records are written beside: the first of `beside` the project can write to, else a
 * cybersecurity element of the system, else the system's own definition. The software itself comes last: a project
 * may generate the files its SOUP is listed in, and would lose what was added to them.
 */
export function triageHome(model: MemoModelDTO, systemId: string, { beside = [], software = [] }: { beside?: (string | undefined)[]; software?: string[] }): MemoElement | undefined {
    const membership = model.workspaceMembership?.membership ?? {};
    const triaged = new Set(triageQueue(model, systemId).map(row => row.vulnerability.id));
    const cybersecurity = ['Vulnerability', 'Threat', 'CybersecurityAsset'].flatMap(kind => usagesOf(model, kind))
        .filter(item => !systemId || triaged.has(item.id) || membership[item.id]?.includes(systemId)).map(item => item.id);
    const systems = systemId ? [systemId] : software.flatMap(id => membership[id] ?? []);
    return [...beside, ...cybersecurity, ...systems, ...software].map(id => (id ? model.elements[id] : undefined)).find(element =>
        !!element?.package && element.file.endsWith('.sysml') && !!model.sourceHashes?.[element.file] && element.provenance?.declaration.writable !== false);
}
