// ─── MEMO Apps & Tools Directory ─────────────────────────────────────────────
//
// Dedicated reference page linked from the MEMO Apps & Tools launcher header:
// lists every app and tool in the same groups and colors as the launcher, with
// plain-language explanations of what each one does, when to use it, and a
// one-click Open button.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { itemColor } from '../lib/item-colors';
import { useSidePanel } from '../components/side-panel';
import { COLOR, FONT } from '../styles/tokens';

interface AppGuideEntry {
    what: string;
    when: string;
}

const APP_GUIDE: Record<string, AppGuideEntry> = {
    home: {
        what: 'Workspace landing page with books, recent and starred views, and quick modeling entry points.',
        when: 'Start here to orient yourself in a project or jump back to recent diagrams and books.',
    },
    viewpoints: {
        what: 'Curated architecture and assurance books organized into chapters of views and narrative.',
        when: 'Use for structured design reviews, onboarding, and walking stakeholders through the system.',
    },
    'view-explorer': {
        what: 'Full tree of all authored viewpoints and diagrams across every system and layer.',
        when: 'Use when you want to find, open, or create a specific diagram or viewpoint directly.',
    },
    'model-tree': {
        what: 'Complete SysML v2 package and element hierarchy for browsing and inspecting every model item.',
        when: 'Use to locate definitions, usages, ports, or attributes regardless of which views show them.',
    },
    method: {
        what: 'Step-by-step guided engineering pathways across layers and assurance disciplines.',
        when: 'Use to check what is complete, what is missing, and what engineering step comes next.',
    },
    context: {
        what: 'System context: external actors, clinical environments, intended use, and boundary interactions.',
        when: 'Use first to define who interacts with the device, where it operates, and what crosses its boundary.',
    },
    'clinical-explorer': {
        what: 'Clinical procedures, workflows, scenarios, and clinical steps from the clinician and patient perspective.',
        when: 'Use to capture clinical care pathways and link clinical steps to operational workflows and hazards.',
    },
    clinical: {
        what: 'Clinical procedures, workflows, scenarios, and clinical steps from the clinician and patient perspective.',
        when: 'Use to capture clinical care pathways and link clinical steps to operational workflows and hazards.',
    },
    'operational-explorer': {
        what: 'Operational use cases, workflows, scenarios, and user tasks performed with the system.',
        when: 'Use to model how users operate the system and identify hazard-related use scenarios (IEC 62366-1).',
    },
    operational: {
        what: 'Operational use cases, workflows, scenarios, and user tasks performed with the system.',
        when: 'Use to model how users operate the system and identify hazard-related use scenarios (IEC 62366-1).',
    },
    'functional-explorer': {
        what: 'System functions and the functional flows between them.',
        when: 'Use to specify what the system must do and how control/data flows between functions before choosing hardware or software.',
    },
    functional: {
        what: 'System functions and the functional flows between them.',
        when: 'Use to specify what the system must do and how control/data flows between functions before choosing hardware or software.',
    },
    functions: {
        what: 'Hierarchy of system and component functions and their allocations to logical components.',
        when: 'Use to decompose functions and verify every function is allocated to an owning component.',
    },
    capabilities: {
        what: 'High-level operational capabilities the system delivers to stakeholders.',
        when: 'Use during early scoping and roadmap alignment to group workflows and features by capability.',
    },
    features: {
        what: 'Product features and selectable capabilities across product variants.',
        when: 'Use to trace user-facing product features to functions, requirements, and variability options.',
    },
    'explore-home': {
        what: 'Systems overview showing the system of systems, constituent systems, and their breakdowns.',
        when: 'Use to navigate multi-system architectures and drill into any system’s logical, software, and hardware trees.',
    },
    'nested-system-explorer': {
        what: 'Dedicated infinite-depth drill-down IBD explorer with separate Logical, Hardware, and Software filters and inline properties.',
        when: 'Use to step down level-by-level from System of Systems into subsystems, boards, and software modules with live internal links.',
    },
    logical: {
        what: 'Logical architecture: systems, subsystems, logical components, boundaries, logical connections, state machines, and behavior trees.',
        when: 'Use to define solution-neutral structure, allocate functions, and specify isolation boundaries.',
    },
    interfaces: {
        what: 'Interface query and ICD workbench for inspecting ports, exchanged items, and cross-boundary links.',
        when: 'Use to audit interfaces between two parts or generate Interface Control Documents (ICDs).',
    },
    software: {
        what: 'Software implementation architecture: software systems, modules, processes, runtimes, and deployment.',
        when: 'Use to structure IEC 62304 software items/units, drill down into software IBDs, and check allocations.',
    },
    'ui-screens': {
        what: 'Interactive screen captures, UI regions, and traceability from screen elements to requirements and risks.',
        when: 'Use for usability engineering (IEC 62366-1) and linking UI controls/displays to safety requirements.',
    },
    soup: {
        what: 'SOUP / OTS third-party software register, versions, safety classes, and known anomalies.',
        when: 'Use to maintain IEC 62304 §7.1.3 / §8.1.2 third-party software records and vulnerability links.',
    },
    cybersecurity: {
        what: 'Threat modeling (STRIDE), computed attack surface, vulnerability triage, CVEs, CWEs, and mitigations.',
        when: 'Use for FDA cybersecurity submissions, AAMI TIR57 threat analysis, and CycloneDX vulnerability triage.',
    },
    sbom: {
        what: 'Software Bill of Materials listing software packages, versions, and component inventory.',
        when: 'Use to review or export software component inventories for cybersecurity and regulatory submissions.',
    },
    hardware: {
        what: 'Hardware & physical realization architecture: assemblies, boards, components, nodes, and physical flows.',
        when: 'Use to model physical breakdown, drill down into hardware IBDs, and map software deployment onto nodes.',
    },
    bom: {
        what: 'Hardware Bill of Materials summarizing physical assemblies, components, and part metadata.',
        when: 'Use to review hardware composition and check physical parts across assemblies.',
    },
    requirements: {
        what: 'Stakeholder needs, system/software/hardware/security requirements, and derivation/satisfaction traces.',
        when: 'Use to author, review, and trace requirements to drivers, architecture elements, and verification cases.',
    },
    'risk-analysis': {
        what: 'ISO 14971 safety & risk management: hazards, hazardous situations, harms, risks, FMEA, controls, and residual risk.',
        when: 'Use to build and audit the risk management file, link controls to requirements, and verify closure.',
    },
    'human-factors': {
        what: 'Use errors, critical tasks, and task difficulty assessments (IEC 62366-1).',
        when: 'Use to analyze use-related risks and tie user tasks to formative/summative usability evaluations.',
    },
    verification: {
        what: 'Verification cases, test steps, clinical evaluations, and verification evidence records.',
        when: 'Use to confirm every requirement and risk control has verification coverage and recorded evidence.',
    },
    dhf: {
        what: 'Design History File workbench for authoring, compiling, and exporting regulated documents (PDF/DOCX/MD).',
        when: 'Use to generate submission-ready DHF documents with live model queries, diagrams, glossary, and standards tables.',
    },
    tables: {
        what: 'Tabular views of model elements, attributes, and relationships.',
        when: 'Use when you want spreadsheet-style scanning, filtering, or comparison of many elements at once.',
    },
    dashboards: {
        what: 'Custom metric and status dashboards built from model queries.',
        when: 'Use to track project completeness, review readiness, or team-specific KPIs.',
    },
    traceability: {
        what: 'Interactive traceability matrices between any two sets of element kinds and link types.',
        when: 'Use to spot coverage gaps (e.g. requirements without verification, hazards without controls).',
    },
    releases: {
        what: 'Release records, pinned git commits, and system-of-systems version assemblies.',
        when: 'Use to inspect a released baseline, compare releases, or build a pinned DHF for a specific version.',
    },
    dsm: {
        what: 'Design Structure Matrix visualizing coupling and dependency clusters across components.',
        when: 'Use to spot circular dependencies, tight coupling, or architectural layering violations.',
    },
    rules: {
        what: 'Consistency and regulatory compliance rules (ISO 14971, IEC 62304, ontology invariants) and tailoring.',
        when: 'Use to inspect model violations, see which standard clause a rule enforces, or tailor project rules.',
    },
    'suspect-links': {
        what: 'Impact queue flagging trace links whose source or target changed since last review.',
        when: 'Use after a requirement or design change to review affected downstream items and clear suspect flags.',
    },
    variability: {
        what: 'Product-line variants, features, and configuration selections.',
        when: 'Use when a model covers multiple product configurations or regional variants.',
    },
    review: {
        what: 'Model review dashboard summarizing validation status, completeness, and open items by layer.',
        when: 'Use before design reviews or phase gates to get a single readiness snapshot.',
    },
    diff: {
        what: 'Semantic model diff comparing elements, attributes, and relationships across git commits.',
        when: 'Use to review what changed in the architecture between commits or releases.',
    },
    statistics: {
        what: 'Quantitative breakdown of model size, element counts by kind/layer, and relationship density.',
        when: 'Use to gauge model coverage and growth over time.',
    },
    import: {
        what: 'Import wizards for bringing external artifacts (spreadsheets, CycloneDX, Cameo/EA, SysAND) into MEMO.',
        when: 'Use when migrating existing engineering spreadsheets or SBOM/VEX feeds into the SysML model.',
    },
    ontology: {
        what: 'Interactive browser of MEMO’s ontology kinds, attributes, relationships, and enabled extensions.',
        when: 'Use to look up exact SysML v2 types, inheritance, and valid relationship ends.',
    },
    settings: {
        what: 'Workspace, compiler, methodology, rules, explorer, colors, documents, and AI settings.',
        when: 'Use to configure your compiler, tailor rules, customize layer/element colors, or enable extensions.',
    },
};

function guideFor(id: string, groupTitle: string): AppGuideEntry {
    if (APP_GUIDE[id]) return APP_GUIDE[id];
    if (id.startsWith('layer:')) {
        return {
            what: `Dedicated ${groupTitle.toLowerCase()} layer view showing this layer’s elements, hierarchy, and open rule items.`,
            when: 'Use to explore, edit, and verify completeness for this methodology layer.',
        };
    }
    return {
        what: `${groupTitle} workspace view in MEMO Architect.`,
        when: 'Use to inspect and work with model elements in this area.',
    };
}

export function AppsDirectoryPage() {
    useSidePanel();
    const { groups } = useToolMenu();
    const [query, setQuery] = useState('');

    const filteredGroups = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return groups;
        return groups
            .map(group => ({
                ...group,
                apps: group.apps.filter(app => {
                    const g = guideFor(app.id, group.title);
                    return app.label.toLowerCase().includes(q)
                        || group.title.toLowerCase().includes(q)
                        || g.what.toLowerCase().includes(q)
                        || g.when.toLowerCase().includes(q);
                }),
            }))
            .filter(group => group.apps.length > 0);
    }, [groups, query]);

    return (
        <div className="flex-1 overflow-y-auto" style={{ background: '#F8FAFC' }}>
            <div style={{ maxWidth: 1120, margin: '0 auto', padding: '32px 36px 56px' }}>
                <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, marginBottom: 28 }}>
                    <div>
                        <h1 style={{ fontSize: 26, fontWeight: 700, color: COLOR.primary, margin: '0 0 6px' }}>
                            MEMO Apps &amp; Tools Guide
                        </h1>
                        <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: 0, maxWidth: 680, lineHeight: 1.5 }}>
                            Every page and tool in MEMO Architect, what it is for, and when to use it. Click any card to open it directly.
                        </p>
                    </div>
                    <input
                        type="search"
                        aria-label="Filter apps and tools"
                        placeholder="Search apps, standards, or tasks…"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        style={{
                            minWidth: 260, padding: '8px 12px', borderRadius: 8,
                            border: `1px solid ${COLOR.border}`, background: '#FFFFFF',
                            fontSize: FONT.md, color: COLOR.primary,
                        }}
                    />
                </header>

                {filteredGroups.map(group => (
                    <section key={group.title} style={{ marginBottom: 32 }}>
                        <h2 style={{
                            fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em',
                            color: COLOR.muted, margin: '0 0 12px', paddingBottom: 6, borderBottom: `1px solid ${COLOR.borderLight}`,
                        }}>
                            {group.title}
                        </h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 14 }}>
                            {group.apps.map(app => {
                                const color = itemColor(app.id, app.group);
                                const info = guideFor(app.id, group.title);
                                return (
                                    <button
                                        key={app.id}
                                        type="button"
                                        onClick={app.onLaunch}
                                        style={{
                                            display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left',
                                            padding: 16, borderRadius: 10, background: '#FFFFFF',
                                            border: `1px solid ${COLOR.borderLight}`, cursor: 'pointer',
                                            boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
                                            transition: 'border-color 120ms, box-shadow 120ms',
                                        }}
                                        onMouseEnter={e => {
                                            e.currentTarget.style.borderColor = color;
                                            e.currentTarget.style.boxShadow = '0 4px 12px rgba(15,23,42,0.08)';
                                        }}
                                        onMouseLeave={e => {
                                            e.currentTarget.style.borderColor = COLOR.borderLight;
                                            e.currentTarget.style.boxShadow = '0 1px 2px rgba(15,23,42,0.04)';
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                            <span style={{
                                                width: 36, height: 36, borderRadius: 9, background: color, color: '#FFFFFF',
                                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                                            }}>
                                                {app.icon}
                                            </span>
                                            <div style={{ minWidth: 0, flex: 1 }}>
                                                <div style={{ fontSize: 14, fontWeight: 650, color: COLOR.primary }}>{app.label}</div>
                                                <div style={{ fontSize: 11, color: COLOR.muted }}>{app.path}</div>
                                            </div>
                                            <span style={{ fontSize: 11, fontWeight: 600, color, flexShrink: 0 }}>Open →</span>
                                        </div>
                                        <div style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.45 }}>
                                            {info.what}
                                        </div>
                                        <div style={{ fontSize: 11.5, color: COLOR.muted, lineHeight: 1.45, borderTop: `1px solid ${COLOR.borderLight}`, paddingTop: 8 }}>
                                            <strong style={{ color: '#475569' }}>When to use:</strong> {info.when}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}

                {filteredGroups.length === 0 && (
                    <p style={{ fontSize: FONT.md, color: COLOR.muted }}>No apps or tools match “{query}”.</p>
                )}
            </div>
        </div>
    );
}
