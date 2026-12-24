import { indexKinds, kindConformsTo, usageNameFor, type MemoModelDTO } from '@memoarchitect/tools';
import { readFileSync, realpathSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import type { OutlineSource } from '../authoring/outline-source.js';
import { outlineNodes } from '../authoring/source-outline.js';
import { affectedSoftware } from '../analysis/vulnerability-triage.js';
import type { TriageWriteContext } from '../protocol/messages.js';
import { applyEdits, memberEdits, memberFor, type TextEdit } from './declaration-edit.js';
import { ontologyNamesShortened, projectDefinitionNames } from './package-source.js';
import { commitSource } from './persistor.js';
import { referenceName } from './reference-names.js';
import { appendMembers } from './source-members.js';

type Result = { success: boolean; elementId?: string; filePath: string; sourceFiles?: string[]; error?: string };

const PACKAGE = 'memo_assurance_cybersecurity';
const STATUSES = ['underInvestigation', 'notAffected', 'affected', 'fixed'];

/**
 * What triage writes, in one checked edit: vulnerabilities, typed in or read from an imported file, beside `homeId`,
 * with software added to the ones the model has, where they are declared; or one decision about a vulnerability with
 * its links to the vulnerability, the software and the system. A decision is always a new assessment: the previous one
 * is named in it and stays as it was made.
 */
export async function writeTriage(
    projectRoot: string, model: MemoModelDTO, context: TriageWriteContext, outlines: OutlineSource, expectedFile: string,
): Promise<Result> {
    const fail = (error: string): Result => ({ success: false, filePath: expectedFile, error });
    try {
        const registry = indexKinds(model.registries?.kinds ?? []);
        const isA = (id: string | undefined, kind: string) => !!id && kindConformsTo(model.elements[id]?.kind ?? '', kind, registry);
        const home = model.elements[context.homeId];
        if (!home?.package || home.file !== expectedFile) return fail('The model changed; reload before adding to it.');
        if (home.provenance?.declaration.writable === false) return fail('The source this would be written to is read-only.');
        /** The absolute path of a project file, or undefined when it is outside the project. */
        const inProject = (file: string) => {
            const path = realpathSync(resolve(projectRoot, file)), rel = relative(realpathSync(projectRoot), path);
            return rel === '..' || rel.startsWith(`..${sep}`) ? undefined : path;
        };
        const absolute = inProject(home.file);
        if (!absolute) return fail('The source this would be written to is outside this project.');
        const at = home.package, source = readFileSync(absolute, 'utf8');
        const sources = new Map([[home.file, { path: absolute, source, edits: [] as TextEdit[] }]]);
        const taken = new Set<string>();
        const declare = (name: string) => {
            const declared = usageNameFor(name, candidate => taken.has(candidate) || Boolean(model.elements[`${at}::${candidate}`]));
            if (declared) taken.add(declared);
            return declared;
        };
        const ref = (id: string, declaring?: string) => referenceName(model, id, { at, source, declaring }, 'feature');
        const text = (key: string, value: string | undefined) => value?.trim() ? `    attribute :>> ${key} = ${JSON.stringify(value.trim())};` : '';
        const block = (head: string, ...lines: string[]) => `${head} {\n${lines.filter(Boolean).join('\n')}\n}`;
        const identity = (label: string) => `    @memo_core_common::MemoIdentity { :>> label = ${JSON.stringify(label)}; }`;
        const members: string[] = [];
        let first: string | undefined;

        if (context.operation === 'add') {
            const extended = context.alsoAffected ?? [];
            if (!context.vulnerabilities.length && !extended.length) return fail('There is no vulnerability to add.');
            for (const item of context.vulnerabilities) {
                const declared = declare(item.cve?.trim() || item.title.trim());
                if (!declared) return fail('Give the vulnerability a title or a CVE number.');
                if (item.score !== undefined && !(item.score >= 0 && item.score <= 10)) return fail(`${item.title}: a CVSS score is from 0 to 10.`);
                const unknown = item.affectedIds.find(id => !model.elements[id]);
                if (unknown) return fail(`${unknown} is no longer in the model.`);
                first ??= declared;
                const cwes = item.cwes.map(cwe => JSON.stringify(cwe.trim())), affected = item.affectedIds.map(id => ref(id, 'affectedElement'));
                const list = (values: string[]) => values.length > 1 ? `(${values.join(', ')})` : values[0];
                members.push(block(`item ${declared} : ${PACKAGE}::Vulnerability`, identity(item.title.trim() || item.cve!.trim()),
                    item.description?.trim() ? `    doc /* ${item.description.trim().replace(/\*\//g, '* /')} */` : '',
                    text('cveReference', item.cve), cwes.length ? `    attribute :>> cweReference = ${list(cwes)};` : '',
                    item.score !== undefined ? `    attribute :>> cvssBaseScore = ${item.score.toFixed(1)};` : '', text('cvssVector', item.vector),
                    affected.length ? `    ref :>> affectedElement = ${list(affected)};` : ''));
            }
            for (const { vulnerabilityId, softwareIds } of extended) {
                const vulnerability = model.elements[vulnerabilityId];
                if (!isA(vulnerabilityId, 'Vulnerability')) return fail(`${vulnerabilityId} is no longer in the model.`);
                const unknown = softwareIds.find(id => !model.elements[id]);
                if (unknown) return fail(`${unknown} is no longer in the model.`);
                const named = affectedSoftware(model, vulnerability), more = [...new Set(softwareIds)].filter(id => !named.includes(id));
                if (!more.length) continue;
                if (vulnerability.provenance?.declaration.writable === false) return fail(`${vulnerability.name} is in a read-only source.`);
                if (!sources.has(vulnerability.file)) {
                    const path = inProject(vulnerability.file);
                    if (!path) return fail(`${vulnerability.name} is outside this project.`);
                    sources.set(vulnerability.file, { path, source: readFileSync(path, 'utf8'), edits: [] });
                }
                const place = sources.get(vulnerability.file)!;
                const node = [...outlineNodes(await outlines.outline(vulnerability.file, place.source))].find(candidate => candidate.key === vulnerabilityId);
                if (!node) return fail(`The source of ${vulnerability.name} could not be located.`);
                const stated = memberFor(node, 'affectedElement');
                const value = stated ? /=\s*([\s\S]*?)\s*;?\s*$/.exec(place.source.slice(stated.start, stated.end))?.[1] ?? '' : '';
                const values = [value.replace(/^\(([\s\S]*)\)$/, '$1').trim(), ...more.map(id => referenceName(model, id, { at: vulnerabilityId, source: place.source, declaring: 'affectedElement' }, 'feature'))].filter(Boolean);
                place.edits.push(...memberEdits(place.source, node, [{ key: 'affectedElement', text: `ref :>> affectedElement = ${values.length > 1 ? `(${values.join(', ')})` : values[0]};` }]));
            }
        } else {
            if (!isA(context.vulnerabilityId, 'Vulnerability')) return fail('Choose the vulnerability to decide on.');
            if (!STATUSES.includes(context.status)) return fail('Choose a status.');
            if (context.status === 'notAffected' && !context.reason && !context.statement?.trim()) return fail('Say why the software is not affected.');
            if (context.status === 'affected' && !context.statement?.trim()) return fail('Say what is done about it.');
            if (context.status === 'fixed' && !context.fixedIn?.trim()) return fail('Name the version that has the fix.');
            const reasons = model.enumerations?.find(entry => entry.name === 'NotAffectedReasonKind')?.literals;
            if (context.reason && (!/^\w+$/.test(context.reason) || reasons && !reasons.includes(context.reason))) return fail('Choose one of the listed reasons.');
            if (context.softwareId && !model.elements[context.softwareId]) return fail('The software is no longer in the model.');
            if (context.earlierId && !isA(context.earlierId, 'VulnerabilityAssessment')) return fail('The earlier decision is no longer in the model.');
            // A system is scoped to by where it is used; its definition is never the end of a link.
            const usages = Object.entries(model.workspaceMembership?.definitionOf ?? {}).filter(([, definition]) => definition === context.systemId).map(([usage]) => usage);
            const system = context.systemId && (usages.find(id => !model.elements[id]?.owner) ?? usages[0] ?? (model.elements[context.systemId]?.isDefinition ? undefined : context.systemId));
            if (context.systemId && !system) return fail('This system is defined but not used anywhere, so a decision cannot be scoped to it yet.');
            const vulnerability = model.elements[context.vulnerabilityId];
            const subject = [vulnerability.attributes?.cveReference || vulnerability.name, context.softwareId && model.elements[context.softwareId].name].filter(Boolean).join(' in ');
            const declared = declare(`Assessment of ${subject}`);
            if (!declared) return fail('The assessment could not be named.');
            first = declared;
            members.push(block(`part ${declared} : ${PACKAGE}::VulnerabilityAssessment`, identity(`Assessment of ${subject}`),
                `    attribute :>> exploitabilityStatus = ${PACKAGE}::ExploitabilityStatusKind::${context.status};`,
                context.status === 'notAffected' && context.reason ? `    attribute :>> notAffectedReason = ${PACKAGE}::NotAffectedReasonKind::${context.reason};` : '',
                text('decisionStatement', context.statement), context.status === 'fixed' ? text('fixedInVersion', context.fixedIn) : '',
                text('assessor', context.assessor), text('assessmentDate', context.date),
                context.earlierId ? `    ref :>> earlierAssessment = ${ref(context.earlierId, 'earlierAssessment')};` : ''),
            `connection : ${PACKAGE}::AssessesVulnerability connect ${declared} to ${ref(vulnerability.id)};`,
            ...(context.softwareId ? [`connection : ${PACKAGE}::AssessesSoftware connect ${declared} to ${ref(context.softwareId)};`] : []),
            ...(system ? [`connection : memo_core_relationships::ScopedTo connect ${declared} to ${ref(system)};`] : []));
        }

        const written = ontologyNamesShortened(source, members.join('\n'), projectDefinitionNames(model));
        const updated = appendMembers(source, await outlines.outline(home.file, source), new Map([[at, written]]), sources.get(home.file)!.edits);
        if (updated === undefined) return fail(`The package ${at} could not be located in ${home.file}.`);
        const others = [...sources].filter(([file, place]) => file !== home.file && place.edits.length);
        const elementId = first ? `${at}::${first}` : context.operation === 'add' ? context.alsoAffected?.[0]?.vulnerabilityId : undefined;
        if (updated === source && !others.length) return { success: true, elementId, filePath: home.file, sourceFiles: [] };
        const committed = await commitSource(absolute, home.file, updated, outlines, new Map(others.map(([, place]) => [place.path, applyEdits(place.source, place.edits)])), projectRoot,
            new Map([...sources.values()].map(place => [place.path, place.source])));
        return committed.success ? { success: true, elementId, filePath: home.file, sourceFiles: [home.file, ...others.map(([file]) => file)] } : fail(committed.error ?? 'The compiler refused the change.');
    } catch (error) { return fail(error instanceof Error ? error.message : String(error)); }
}
