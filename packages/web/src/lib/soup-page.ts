// ─── The SOUP screen ─────────────────────────────────────────────────────────
//
// Two places, split by what belongs to a SOUP itself and what belongs to one system's release:
//
//   SOUP library       each SOUP item, its facts, components, functions, versions (each with the releases
//                      that ship it and its supplier defects) and the systems that use it.
//   SOUP in a system   one system and one release: four summary counts, then By SOUP (shipped version,
//                      requirements, tests, evidence, and risk in that system), By requirement, and
//                      the SOUP documents in that system's design history.
//
// Reuses the release and design-history logic from releases-view.ts and design-history-view.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, relationshipsOfType, systemUse, type MemoModelDTO } from '@engine/browser';
import { releaseDocuments, type DocumentRow, type ReleaseDhf } from './design-history-view';
import { isReleased, releaseRecords, systemReleases, type ReleaseRecordRow } from './releases-view';
import { facts, SOUP_KIND, soupItems, valueText, type SoupFact, type SoupLink } from './soup-view';

export interface SoupEvidence extends SoupLink {
    verdict: string;
    version?: string;
}
export interface SoupTest extends SoupLink {
    evidence: SoupEvidence[];
}
export interface SoupRequirement extends SoupLink {
    ref?: string;
    text?: string;
    tests: SoupTest[];
    soup: SoupLink[];
}
/** A call to the API of a SOUP item, with the revisions of it the call was checked against. */
export interface SoupCall extends SoupLink {
    versions: string[];
}
export interface SoupFunction extends SoupLink {
    ref?: string;
    description?: string;
    apiFunctions: SoupCall[];
}
export interface SoupDefect extends SoupLink {
    ref?: string;
    description?: string;
    facts: SoupFact[];
}
export interface SoupVersionRelease extends SoupLink {
    systemId?: string;
    systemName?: string;
    status: string;
    shipped: boolean;
}
export interface SoupEntryVersion {
    id: string;
    revision: string;
    status: string;
    description?: string;
    facts: SoupFact[];
    releases: SoupVersionRelease[];
    /** True when at least one released product release contains this version. */
    shipped: boolean;
    /** Supplier defects affecting this version (`affectsRelease`). */
    defects: SoupDefect[];
    /** The API calls checked against this version (`callsVersion`). */
    calls: SoupLink[];
    systems: string[];
}
export interface SoupSystemUsage extends SoupLink {
    software: SoupLink[];
    /** Revisions contained in releases of this system. */
    versions: string[];
}
export interface SoupEntry extends SoupLink {
    ref?: string;
    libraryName?: string;
    description?: string;
    facts: SoupFact[];
    components: (SoupLink & { libraryName?: string })[];
    functions: SoupFunction[];
    versions: SoupEntryVersion[];
    /** The systems that use it, each with its software that does. */
    systems: SoupSystemUsage[];
    requirements: SoupRequirement[];
}

export interface SoupFailureMode extends SoupLink {
    ref?: string;
    description?: string;
    kind?: string;
    effect?: string;
    functions: SoupLink[];
    mitigations: SoupLink[];
}
export interface SoupDefectEvaluation extends SoupLink {
    defect: SoupDefect;
    decision?: string;
    defectStatus?: string;
    causes: SoupLink[];
    facts: SoupFact[];
}
export interface SoupSystemDefect {
    defect: SoupDefect;
    /** Versions of this SOUP in this release affected by the defect (empty if no version is pinned). */
    versions: string[];
    evaluations: SoupDefectEvaluation[];
}
export interface SoupSystemItem {
    entry: SoupEntry;
    /** The version(s) of this SOUP contained in the selected release. Empty when none is pinned. */
    shippedVersions: SoupEntryVersion[];
    software: SoupLink[];
    requirements: SoupRequirement[];
    failureModes: SoupFailureMode[];
    defects: SoupSystemDefect[];
}
export interface SoupSystemSummary {
    soupTotal: number;
    soupPinned: number;
    requirementsTotal: number;
    requirementsWithEvidence: number;
    defectsTotal: number;
    defectsEvaluated: number;
    documentsTotal: number;
    documentsWithRevision: number;
}
export interface SoupSystemChoice {
    id: string;
    name: string;
    scope?: 'sos' | 'system';
    releases: ReleaseRecordRow[];
    soupCount: number;
}
export interface SoupSystemView {
    system: SoupSystemChoice;
    /** Selected release, or undefined when the system has no release record yet. */
    release?: ReleaseRecordRow;
    items: SoupSystemItem[];
    requirements: SoupRequirement[];
    documents: DocumentRow[];
    summary: SoupSystemSummary;
}
export interface SoupPageData {
    entries: SoupEntry[];
    systems: SoupSystemChoice[];
}

/** Kept for compatibility with settings that still reference default columns. */
export const DEFAULT_SOUP_COLUMNS: readonly string[] = ['supplier', 'licenseExpression'];

const byName = (a: SoupLink, b: SoupLink) => a.name.localeCompare(b.name);
const last = (value: string) => value.slice(value.includes('::') ? value.lastIndexOf('::') + 2 : 0);
const SOUP_TEMPLATE_RE = /(?:^|\/)soup(?:$|[-_/])/i;

function buildIndex(model: MemoModelDTO) {
    const ends = (type: string) => {
        const from = new Map<string, string[]>(), to = new Map<string, string[]>();
        for (const { sourceId, targetId } of relationshipsOfType(model, type)) {
            from.set(sourceId, [...(from.get(sourceId) ?? []), targetId]);
            to.set(targetId, [...(to.get(targetId) ?? []), sourceId]);
        }
        return { from, to };
    };
    const follow = (map: Map<string, string[]>, ids: readonly string[]) => [...new Set(ids.flatMap(id => map.get(id) ?? []))];
    return { ends, follow };
}

/** True when `targetId` names `systemId` directly or is a part usage typed by `systemId`. */
function matchesSystem(model: MemoModelDTO, targetId: string, systemId: string): boolean {
    if (targetId === systemId) return true;
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    return definitionOf[targetId] === systemId;
}

/**
 * Which design-history documents are SOUP documents:
 * - `ArtifactKind::soupList`
 * - built from a SOUP template (`iec-62304/soup*`)
 * - linked by `dependency`, `dependsOnSoup` or `tracesToDocument` to a SOUP element or to another SOUP document
 */
export function filterSoupDocuments(model: MemoModelDTO, rows: readonly DocumentRow[]): DocumentRow[] {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const isSoupKind = (id: string) => {
        const actual = model.elements[id]?.kind;
        return actual !== undefined && kindConformsTo(actual, SOUP_KIND, kinds);
    };
    const soupDocIds = new Set<string>();
    for (const row of rows) {
        if (row.kind === 'soupList' || (row.templateId && SOUP_TEMPLATE_RE.test(row.templateId))) {
            soupDocIds.add(row.id);
        }
    }
    const links = [
        ...relationshipsOfType(model, 'dependency'),
        ...relationshipsOfType(model, 'dependsOnSoup'),
        ...relationshipsOfType(model, 'tracesToDocument'),
    ];
    let changed = true;
    while (changed) {
        changed = false;
        for (const row of rows) {
            if (soupDocIds.has(row.id)) continue;
            const linked = links.some(r =>
                (r.sourceId === row.id && (isSoupKind(r.targetId) || soupDocIds.has(r.targetId)))
                || (r.targetId === row.id && isSoupKind(r.sourceId)),
            );
            if (linked) {
                soupDocIds.add(row.id);
                changed = true;
            }
        }
    }
    return rows.filter(row => soupDocIds.has(row.id));
}

export function soupLibrary(model: MemoModelDTO): SoupPageData {
    const use = systemUse(model);
    const { ends, follow } = buildIndex(model);
    const link = (id: string): SoupLink => ({ id, name: model.elements[id]?.name || last(id) });
    const refOf = (id: string) => model.elements[id]?.displayId ?? model.elements[id]?.shortId;

    const revisionOf = (id: string) => model.elements[id]?.attributes?.revision || link(id).name;
    const byRevision = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

    const allocated = ends('allocatedTo').to;
    const performs = ends('performs').from;
    const satisfying = ends('satisfiedBy').to;
    const tests = ends('verifiedBy').from;
    const evidence = ends('producesEvidence').from;
    const affects = ends('affectsRelease').to;
    const callsVersion = ends('callsVersion');

    const allReleases = releaseRecords(model, null, null);
    const releaseById = new Map(allReleases.map(r => [r.id, r]));
    const sysReleases = systemReleases(model, allReleases);
    const sysReleasesById = new Map(sysReleases.map(s => [s.systemId, s]));

    const systemNames = new Map<string, string>();
    const systemScopes = new Map<string, 'sos' | 'system'>();
    for (const w of model.workspaceMembership?.workspaces ?? []) {
        if (w.scope === 'sos' || w.scope === 'system') {
            systemNames.set(w.root, w.name);
            systemScopes.set(w.root, w.scope);
        }
    }
    for (const s of sysReleases) {
        if (s.systemId && !systemNames.has(s.systemId)) {
            systemNames.set(s.systemId, s.systemName);
            systemScopes.set(s.systemId, 'system');
        }
    }

    const requirementCache = new Map<string, SoupRequirement>();
    const requirement = (id: string): SoupRequirement => {
        const element = model.elements[id];
        if (!requirementCache.has(id)) {
            requirementCache.set(id, {
                ...link(id),
                ref: element?.displayId ?? element?.shortId,
                text: element?.doc,
                soup: [],
                tests: follow(tests, [id]).map(testId => ({
                    ...link(testId),
                    evidence: follow(evidence, [testId]).map(runId => {
                        const attributes = model.elements[runId]?.attributes ?? {};
                        return {
                            ...link(runId),
                            verdict: last(attributes.verdict ?? ''),
                            version: attributes.softwareVersion || undefined,
                        };
                    }).sort(byName),
                })).sort(byName),
            });
        }
        return requirementCache.get(id)!;
    };

    const defect = (id: string): SoupDefect => {
        const element = model.elements[id];
        return {
            ...link(id),
            ref: refOf(id),
            description: element?.doc,
            facts: facts(model, id),
        };
    };

    const entries = soupItems(model, null).map((item): SoupEntry => {
        const parts = [item.id, ...item.components.map(part => part.id)];
        const element = model.elements[item.id];
        const allocatedIds = follow(allocated, parts);
        const performedIds = new Set(allocatedIds.flatMap(id => performs.get(id) ?? []));
        // SOUP functions are allocated actions that are not merely API functions performed by another SOUP function.
        const functions: SoupFunction[] = allocatedIds
            .filter(id => {
                const kind = model.elements[id]?.kind ?? '';
                if (kind === 'ComponentFunction') return true;
                return !performedIds.has(id) && (performs.get(id)?.length ?? 0) > 0;
            })
            .map(id => ({
                ...link(id),
                ref: refOf(id),
                description: model.elements[id]?.doc,
                apiFunctions: follow(performs, [id]).map(callId => ({
                    ...link(callId),
                    versions: follow(callsVersion.from, [callId]).map(revisionOf).sort(byRevision),
                })).sort(byName),
            }))
            .sort(byName);

        const versions: SoupEntryVersion[] = item.versions.map(v => {
            const rels: SoupVersionRelease[] = v.releases.map(r => {
                const rec = releaseById.get(r.id);
                const status = rec?.status ?? '';
                return {
                    ...r,
                    systemId: rec?.item?.id,
                    systemName: rec?.item?.name,
                    status,
                    shipped: rec ? isReleased(rec) : false,
                };
            });
            return {
                id: v.id,
                revision: v.revision,
                status: v.status,
                description: model.elements[v.id]?.doc,
                facts: v.facts,
                releases: rels,
                shipped: rels.some(r => r.shipped),
                defects: follow(affects, [v.id]).map(defect).sort(byName),
                calls: follow(callsVersion.to, [v.id]).map(link).sort(byName),
                systems: [...(use.get(v.id) ?? [])],
            };
        });

        const systemIds = new Set([
            ...parts.flatMap(id => [...(use.get(id) ?? [])]),
            ...versions.flatMap(v => v.systems),
            ...versions.flatMap(v => v.releases.map(r => r.systemId).filter((id): id is string => Boolean(id))),
        ]);

        const ownReqs = follow(satisfying, [...parts, ...allocatedIds]).map(requirement).sort(byName);
        for (const req of ownReqs) {
            if (!req.soup.some(s => s.id === item.id)) req.soup.push(link(item.id));
        }

        const systems: SoupSystemUsage[] = [...systemIds]
            .filter(id => systemNames.has(id))
            .map(id => ({
                id,
                name: systemNames.get(id)!,
                software: item.software.filter(user => use.get(user.id)?.has(id)),
                versions: versions
                    .filter(v => v.systems.includes(id) || v.releases.some(r => r.systemId === id))
                    .map(v => v.revision),
            }))
            .sort(byName);

        return {
            id: item.id,
            name: item.name,
            ref: refOf(item.id),
            libraryName: item.libraryName,
            description: element?.doc,
            facts: item.facts,
            components: item.components,
            functions,
            versions,
            systems,
            requirements: ownReqs,
        };
    });

    const soupCountBySystem = new Map<string, number>();
    for (const entry of entries) {
        for (const s of entry.systems) {
            soupCountBySystem.set(s.id, (soupCountBySystem.get(s.id) ?? 0) + 1);
        }
    }

    const choiceIds = new Set<string>([
        ...systemNames.keys(),
        ...soupCountBySystem.keys(),
        ...sysReleases.map(s => s.systemId).filter(Boolean),
    ]);
    const systems: SoupSystemChoice[] = [...choiceIds]
        .filter(id => systemNames.has(id))
        .map(id => {
            const sr = sysReleasesById.get(id);
            const releases = sr ? [...sr.released, ...sr.inPreparation] : [];
            return {
                id,
                name: systemNames.get(id)!,
                scope: systemScopes.get(id) ?? 'system',
                releases,
                soupCount: soupCountBySystem.get(id) ?? 0,
            };
        })
        .sort((a, b) => Number(b.scope === 'sos') - Number(a.scope === 'sos') || a.name.localeCompare(b.name, undefined, { numeric: true }));

    return { entries, systems };
}

/** Filter the SOUP library entries by a free-text search term. */
export function filterSoupLibrary(entries: readonly SoupEntry[], search: string): SoupEntry[] {
    const term = search.trim().toLowerCase();
    if (!term) return [...entries];
    const has = (...texts: (string | undefined)[]) => texts.some(t => t?.toLowerCase().includes(term));
    return entries.filter(entry =>
        has(
            entry.name,
            entry.ref,
            entry.libraryName,
            entry.description,
            ...entry.facts.map(f => f.value),
            ...entry.versions.map(v => v.revision),
            ...entry.systems.map(s => s.name),
            ...entry.components.map(c => c.name),
        ),
    );
}

/**
 * The SOUP view of one system and one release (or no release when the system has none yet).
 * Reads release containment, requirements/tests/evidence, system-scoped risk (failure modes & defect evaluations),
 * and the system's SOUP design-history documents.
 */
export function soupForSystem(
    model: MemoModelDTO,
    data: SoupPageData,
    systemId: string,
    releaseId?: string,
    dhf?: ReleaseDhf,
): SoupSystemView | null {
    const system = data.systems.find(s => s.id === systemId);
    if (!system) return null;

    const release = (releaseId ? system.releases.find(r => r.id === releaseId) : undefined) ?? system.releases[0];
    const { ends, follow } = buildIndex(model);
    const link = (id: string): SoupLink => ({ id, name: model.elements[id]?.name || last(id) });
    const refOf = (id: string) => model.elements[id]?.displayId ?? model.elements[id]?.shortId;

    const hasFailureMode = ends('hasFailureMode').from;
    const scopedTo = ends('scopedTo').from;
    const dependencyFrom = ends('dependency').from;
    const dependencyTo = ends('dependency').to;
    const mitigates = ends('mitigates').to;
    const causes = ends('causes').from;

    const isScopedToSystem = (id: string) => (scopedTo.get(id) ?? []).some(target => matchesSystem(model, target, system.id));

    const items: SoupSystemItem[] = data.entries
        .flatMap(entry => {
            const usage = entry.systems.find(s => s.id === system.id);
            const shippedVersions = release
                ? entry.versions.filter(v => v.releases.some(r => r.id === release.id))
                : [];
            if (!usage && shippedVersions.length === 0) return [];

            const parts = [entry.id, ...entry.components.map(c => c.id)];
            const fnIds = new Set(entry.functions.map(f => f.id));

            // Failure modes of this SOUP (or its components) scoped to this system.
            const failureModes: SoupFailureMode[] = follow(hasFailureMode, parts)
                .filter(isScopedToSystem)
                .map(fmId => {
                    const el = model.elements[fmId];
                    const attrs = el?.attributes ?? {};
                    return {
                        ...link(fmId),
                        ref: refOf(fmId),
                        description: el?.doc,
                        kind: attrs.failureModeKind ? valueText(attrs.failureModeKind) : undefined,
                        effect: attrs.effect || undefined,
                        functions: follow(dependencyFrom, [fmId]).filter(id => fnIds.has(id)).map(link).sort(byName),
                        mitigations: follow(mitigates, [fmId]).map(link).sort(byName),
                    };
                })
                .sort(byName);

            // Supplier defects affecting the shipped version(s) of this SOUP in this release.
            const defectMap = new Map<string, { defect: SoupDefect; versions: string[] }>();
            for (const v of shippedVersions) {
                for (const d of v.defects) {
                    const existing = defectMap.get(d.id);
                    if (existing) {
                        if (!existing.versions.includes(v.revision)) existing.versions.push(v.revision);
                    } else {
                        defectMap.set(d.id, { defect: d, versions: [v.revision] });
                    }
                }
            }

            const defects: SoupSystemDefect[] = [...defectMap.values()]
                .map(({ defect, versions }) => {
                    const evalIds = follow(dependencyTo, [defect.id]).filter(isScopedToSystem);
                    const evaluations: SoupDefectEvaluation[] = evalIds.map(evalId => {
                        const attrs = model.elements[evalId]?.attributes ?? {};
                        return {
                            ...link(evalId),
                            defect,
                            decision: attrs.decision || undefined,
                            defectStatus: attrs.defectStatus || undefined,
                            causes: follow(causes, [evalId]).map(link).sort(byName),
                            facts: facts(model, evalId, ['decision', 'defectStatus']),
                        };
                    }).sort(byName);
                    return { defect, versions, evaluations };
                })
                .sort((a, b) => a.defect.name.localeCompare(b.defect.name));

            return [{
                entry,
                shippedVersions,
                software: usage?.software ?? [],
                requirements: entry.requirements,
                failureModes,
                defects,
            }];
        });

    // Requirements across all SOUP used by this system, deduplicated by id.
    const reqMap = new Map<string, SoupRequirement>();
    const itemIds = new Set(items.map(i => i.entry.id));
    for (const item of items) {
        for (const req of item.requirements) {
            if (!reqMap.has(req.id)) {
                reqMap.set(req.id, {
                    ...req,
                    soup: req.soup.filter(s => itemIds.has(s.id)),
                });
            }
        }
    }
    const requirements = [...reqMap.values()].sort(byName);

    // DHF documents for this system (and release, if any), filtered to SOUP documents.
    const allDocs = releaseDocuments(model, system.id, release?.id ?? '', dhf).rows;
    const documents = filterSoupDocuments(model, allDocs);

    // Summary counts.
    const soupTotal = items.length;
    const soupPinned = items.filter(i => i.shippedVersions.length > 0).length;
    const requirementsTotal = requirements.length;
    const requirementsWithEvidence = requirements.filter(r => r.tests.some(t => t.evidence.length > 0)).length;
    const allSystemDefects = items.flatMap(i => i.defects);
    const defectsTotal = allSystemDefects.length;
    const isEvaluated = (decision?: string) => !decision || !/^not\s+evaluated$/i.test(decision.trim());
    const defectsEvaluated = allSystemDefects.filter(d => d.evaluations.some(ev => isEvaluated(ev.decision))).length;
    const documentsTotal = documents.length;
    const documentsWithRevision = documents.filter(d => d.revisions.length > 0).length;

    return {
        system,
        release,
        items,
        requirements,
        documents,
        summary: {
            soupTotal,
            soupPinned,
            requirementsTotal,
            requirementsWithEvidence,
            defectsTotal,
            defectsEvaluated,
            documentsTotal,
            documentsWithRevision,
        },
    };
}
