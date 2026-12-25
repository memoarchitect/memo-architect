// ─── Interfaces ───────────────────────────────────────────────────────────────
//
// Choose a part and see every interface across its boundary, or choose two and see the interfaces between them,
// pulled from the model. A part is chosen on a page of its own (PartChooser), which takes the place of this one
// until the person confirms or cancels: the layer, a system, the parts it holds by type, then what they decompose
// into. A port type narrows both the parts on offer and the interfaces listed. The second
// part is optional, and held to what the ontology lets an interface join to the first.
//
// The answer is written by memo-tools (`interfacesDocument`) as a description of the part: an overview, its ports,
// each port described under its type, the parts it connects to, and the open items. The same writer answers a `select: interfaces` block in
// any document, in the app and on the command line, so what is shown here is what a document says.
//
// Keeping it makes an interface control document (lib/interfaces-page.ts): a DHF document with the person's own
// write-up around that block. Chosen on the left, a document shows here whole, with Export (Word, PDF, HTML,
// Markdown) and Edit; `memo-architect export doc <id> -f docx|pdf` writes the same file from the command line.
//
// The page asks no system of its own: the systems are the first level of each part's picker, which opens at the
// workspace chosen in the header.

import { useCallback, useMemo, useState } from 'react';
import { homeOfView, interfaceParts, interfacesDocument, interfacesFor, interfacesQueryBlock, portTypeList, portTypesOfPart } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useWorkspaceTree } from '../store/system-choices';
import {
    INTERFACE_GROUP, INTERFACE_TEMPLATE, defaultInterfacesTitle, documentSystemFor, interfaceDocumentContent, interfaceDocuments,
    interfaceHome, nextInterfaceDocumentId, sameQuery, savedInterfaces, type InterfacesQuery, type SavedInterfaces,
} from '../lib/interfaces-page';
import { crossFamilyInterfaces, interfaceCompatibility, portFamiliesByPart } from '../lib/interface-compat';
import { INTERFACES_PREVIEW_LIMIT, renderDashboardHtml, renderDhfDocumentHtml } from '../dhf/document-renderer';
import { documentThemeCss } from '../dhf/document-theme';
import { viewFor } from './DashboardPage';
import { InterfacesPanel } from '../components/InterfacesPanel';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { DocumentExportButton } from '../components/DocumentExportButton';
import { PartChooser, PortTypeSelect } from '../components/PartPicker';
import { PortCountsSection } from '../components/PortCountsSection';
import { ActionButton, ControlIcon } from '../components/TraceControls';
import { COLOR, FONT } from '../styles/tokens';
import type { InterfacePart, InterfaceParts, MemoModelDTO } from '@engine/browser';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { SystemSelect, type SystemSelectLine } from '../components/ui/SystemSelect';
import { relationshipsOfType } from '@engine/browser';
import { GLYPHS, ListRow } from '../components/ui/Cards';
import { ontologyLabel } from '../lib/ontology-labels';

const ALERT = '#B91C1C';
const CAUTION = '#B45309';
/**
 * The page draws at most this many interfaces, kept or not. A part high in a model crosses thousands; the summary and
 * the table of parts say how many, and an export holds them all.
 */
const PREVIEW_LIMIT = INTERFACES_PREVIEW_LIMIT;

const card: React.CSSProperties = {
    background: COLOR.surface, border: `1px solid ${COLOR.border}`, borderRadius: '10px', padding: '14px 16px',
    display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px',
};
const toolbar: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' };
const linkButton: React.CSSProperties = { border: 'none', background: 'none', padding: 0, color: COLOR.accent, cursor: 'pointer', fontSize: 'inherit' };

export function InterfacesPage() {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const view = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const dashboards = useModelStore(s => s.dashboards);
    const documents = useModelStore(s => s.dhfDocuments);
    const addDhfDocument = useModelStore(s => s.addDhfDocument);
    const headerWorkspace = useModelStore(s => s.workspace);
    const dhfSettings = useModelStore(s => s.dhfSettings);
    const workspaces = useWorkspaceTree();

    const saved = useMemo(() => [...interfaceDocuments(documents), ...savedInterfaces(dashboards)], [documents, dashboards]);
    const docId = view.type === 'interfaces' ? view.doc : undefined;
    const openDoc = docId ? documents.find(d => d.id === docId) : undefined;
    const fromDoc = openDoc ? saved.find(s => s.source === 'document' && s.doc.id === openDoc.id)?.query : undefined;

    // A document chosen on the left asks its own question; otherwise the pickers do.
    const a = fromDoc?.of ?? (view.type === 'interfaces' ? view.a ?? '' : '');
    const b = fromDoc ? fromDoc.with ?? '' : (view.type === 'interfaces' ? view.b ?? '' : '');
    const ports = fromDoc ? fromDoc.ports ?? '' : (view.type === 'interfaces' ? view.ports ?? '' : '');
    /** Changing the question leaves the document: it keeps the question it was written for. */
    const ask = (next: { a?: string; b?: string; ports?: string }) => {
        const merged = { a, b, ports, ...next };
        setActiveView({ type: 'interfaces', ...(merged.a ? { a: merged.a } : {}), ...(merged.b ? { b: merged.b } : {}), ...(merged.ports ? { ports: merged.ports } : {}) });
    };

    const index = useMemo(() => (model ? interfaceParts(model) : null), [model]);
    const families = useMemo(() => (model ? portFamiliesByPart(model) : new Map<string, Set<string>>()), [model]);
    const refuseB = (id: string): string | undefined => {
        if (!model || !a) return undefined;
        if (id === a) return 'This is the first part.';
        const verdict = interfaceCompatibility(model, a, id, families);
        return verdict.ok ? undefined : verdict.reason;
    };
    const refuseA = (id: string): string | undefined => (b && id === b ? 'This is the second part.' : undefined);

    const exists = (id: string) => Boolean(id && model?.elements[id]);
    const ready = Boolean(model) && exists(a) && (!b || (exists(b) && a !== b));
    const query: InterfacesQuery = useMemo(() => ({ of: a, ...(b ? { with: b } : {}), ...(ports ? { ports } : {}) }), [a, b, ports]);
    const verdict = model && ready && b ? interfaceCompatibility(model, a, b, families) : null;
    const found = useMemo(() => (ready && model ? interfacesFor(model, query) : []), [ready, model, query]);
    const wrongFamily = useMemo(() => (ready && model && b ? crossFamilyInterfaces(model, found) : []), [ready, model, b, found]);

    const css = useMemo(() => documentThemeCss(dhfSettings), [dhfSettings]);
    const section = useMemo(() => (ready && model ? interfacesDocument(model, query, { limit: PREVIEW_LIMIT }) : null), [ready, model, query]);
    // A document shows whole, write-up and all. A question not yet kept shows the section a document would hold,
    // drawn by the writer every document uses, cut at PREVIEW_LIMIT.
    const html = useMemo(() => {
        if (!model) return '';
        if (openDoc) return renderDhfDocumentHtml(openDoc.content, model, dhfSettings, openDoc, { previewLimit: PREVIEW_LIMIT });
        if (!ready || !section) return '';
        return renderDashboardHtml(section.markdown, model, dhfSettings);
    }, [model, openDoc, ready, section, dhfSettings]);

    // Documents already asking this question, so a second is not made by accident.
    const keptAs = useMemo(
        () => saved.filter((s): s is Extract<SavedInterfaces, { source: 'document' }> => s.source === 'document' && sameQuery(s.query, query)),
        [saved, query],
    );
    const legacy = useMemo(
        () => saved.find((s): s is Extract<SavedInterfaces, { source: 'dashboard' }> => s.source === 'dashboard' && sameQuery(s.query, query)),
        [saved, query],
    );

    // Which part is being chosen: the page gives its column to the chooser until it is confirmed or cancelled.
    const [choosing, setChoosing] = useState<'a' | 'b' | null>(null);
    const stopChoosing = useCallback(() => setChoosing(null), []);
    // Only show the "New interface" picker form when the user clicks "New interface" (or opens a query URL with ?a=).
    const [creating, setCreating] = useState(false);
    const [filterSystem, setFilterSystem] = useState<string>('');
    const [copied, setCopied] = useState(false);
    const copyBlock = () => {
        void navigator.clipboard?.writeText(interfacesQueryBlock(query)).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
        });
    };
    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        return ws
            .filter(w => w.scope !== 'virtual' && Boolean(model?.elements[w.root]))
            .sort((x, y) => Number(y.scope === 'sos') - Number(x.scope === 'sos') || x.name.localeCompare(y.name, undefined, { numeric: true }));
    }, [model]);

    const systemIds = useMemo(() => new Set(realSystems.map(w => w.root)), [realSystems]);
    const partTreeChoices = useMemo<SystemSelectLine[]>(() => {
        if (!model || !index) return [];
        const hasSos = realSystems.some(w => w.scope === 'sos');
        const membership = model.workspaceMembership?.membership ?? {};
        const childrenOf = new Map<string, InterfacePart[]>();
        const hasParentPart = new Set<string>();
        for (const rel of relationshipsOfType(model, 'composes')) {
            const child = index.parts[rel.targetId];
            if (!child || systemIds.has(child.id)) continue;
            if (!index.parts[rel.sourceId] && !systemIds.has(rel.sourceId)) continue;
            (childrenOf.get(rel.sourceId) ?? childrenOf.set(rel.sourceId, []).get(rel.sourceId)!).push(child);
            if (!systemIds.has(rel.sourceId)) hasParentPart.add(child.id);
        }

        const out: SystemSelectLine[] = [];
        const appendParts = (parentId: string, depth: number, seen: Set<string>) => {
            const kids = (childrenOf.get(parentId) ?? [])
                .filter(p => !seen.has(p.id))
                .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
            for (const part of kids) {
                const nextSeen = new Set([...seen, part.id]);
                out.push({
                    key: `${parentId}::${part.id}`,
                    value: part.id,
                    label: part.name,
                    depth,
                    tag: ontologyLabel(model.registries, part.kind),
                });
                appendParts(part.id, depth + 1, nextSeen);
            }
        };

        for (const ws of realSystems) {
            const sysDepth = ws.scope === 'sos' ? 0 : (hasSos ? 1 : 0);
            out.push({
                key: ws.root,
                value: ws.root,
                label: ws.name,
                depth: sysDepth,
                tag: ws.scope === 'sos' ? 'System of Systems' : 'System',
            });
            // Direct composed parts of this system, plus any top-level member parts not already composed under another part.
            const direct = new Set((childrenOf.get(ws.root) ?? []).map(p => p.id));
            const topMembers = Object.values(index.parts)
                .filter(p => p.id !== ws.root && !systemIds.has(p.id) && (membership[p.id]?.includes(ws.root) ?? false) && !hasParentPart.has(p.id) && !direct.has(p.id));
            const allTop = [...(childrenOf.get(ws.root) ?? []), ...topMembers]
                .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
            const seenInSys = new Set<string>([ws.root]);
            for (const part of allTop) {
                if (seenInSys.has(part.id)) continue;
                seenInSys.add(part.id);
                out.push({
                    key: `${ws.root}::${part.id}`,
                    value: part.id,
                    label: part.name,
                    depth: sysDepth + 1,
                    tag: ontologyLabel(model.registries, part.kind),
                });
                appendParts(part.id, sysDepth + 2, seenInSys);
            }
        }
        return out;
    }, [model, index, realSystems, systemIds]);

    const targetSystemId = useMemo(() => {
        if (!model || !a) return undefined;
        if (b) {
            return homeOfView({ elementIds: [a, b] }, model.workspaceMembership) ?? documentSystemFor(model, a);
        }
        return documentSystemFor(model, a) ?? (systemIds.has(a) ? a : undefined);
    }, [model, a, b, systemIds]);
    const targetSystemName = targetSystemId ? (model?.elements[targetSystemId]?.name ?? realSystems.find(w => w.root === targetSystemId)?.name) : undefined;

    const createDocument = () => {
        if (!model) return;
        const id = nextInterfaceDocumentId(documents, dhfSettings.documentNumberingPrefix);
        const title = defaultInterfacesTitle(model, query);
        addDhfDocument({
            id, title, group: INTERFACE_GROUP, templateId: INTERFACE_TEMPLATE, ...(targetSystemId ? { systemId: targetSystemId } : {}),
            content: interfaceDocumentContent(model, query, id, title), createdAt: Date.now(), authors: '', approvers: '',
        });
        setCreating(false);
        setActiveView({ type: 'interfaces', doc: id });
    };
    const select = (page: SavedInterfaces) => {
        setCreating(false);
        if (page.source === 'document') setActiveView({ type: 'interfaces', doc: page.doc.id });
        else setActiveView({ type: 'interfaces', a: page.query.of, ...(page.query.with ? { b: page.query.with } : {}), ...(page.query.ports ? { ports: page.query.ports } : {}) });
    };
    const startNew = (initialPartId?: string) => {
        setCreating(true);
        setActiveView({ type: 'interfaces', ...(initialPartId ? { a: initialPartId } : {}) });
    };
    const backToList = () => {
        setCreating(false);
        setActiveView({ type: 'interfaces' });
    };
    const showComposer = !openDoc && (creating || Boolean(a));
    const systemFilterChoices = useMemo<SystemSelectLine[]>(() => {
        const hasSos = realSystems.some(w => w.scope === 'sos');
        return realSystems.map(w => ({
            key: w.root,
            value: w.root,
            label: w.name,
            depth: w.scope === 'sos' ? 0 : (hasSos ? 1 : 0),
            tag: w.scope === 'sos' ? 'System of Systems' : 'System',
        }));
    }, [realSystems]);

    const SECOND = { label: 'Anything outside it', note: 'every interface across the first part\'s boundary' };
    const stepLabel: React.CSSProperties = {
        fontSize: FONT.xs, fontWeight: 650, color: COLOR.secondary, marginBottom: 4, display: 'block',
    };

    return (
        <div className="flex-1 flex overflow-hidden" style={{ background: COLOR.surfaceAlt }}>
            <InterfacesPanel
                saved={saved} selectedDoc={openDoc?.id} selected={query}
                onSelect={select}
                onNew={() => startNew()}
            />
            {choosing && model && index ? (
                <div style={{ flex: 1, minWidth: 0, minHeight: 0, padding: '24px 32px' }}>
                    <div style={{ maxWidth: 980, height: '100%', margin: '0 auto' }}>
                        <PartChooser
                            key={choosing} index={index} model={model} workspaces={workspaces} family={ports} openAt={headerWorkspace ?? undefined}
                            {...(choosing === 'a'
                                ? { label: 'Part', value: a || undefined, refusal: refuseA }
                                : { label: 'With (optional)', value: b || undefined, refusal: refuseB, none: SECOND })}
                            onCancel={stopChoosing}
                            onConfirm={(id, family) => {
                                setChoosing(null);
                                // A new part keeps only the port types it has a port of: the list offers no others.
                                const part = choosing === 'a' ? id : a;
                                const held = model && part ? new Set(portTypesOfPart(model, part).map(t => t.name)) : null;
                                const kept = held ? portTypeList(family).filter(t => held.has(t)).join(', ') : family;
                                ask({ [choosing]: id ?? '', ports: kept });
                            }}
                        />
                    </div>
                </div>
            ) : (
            <PageFrame title="Interfaces" tone={1}
                about={showComposer
                    ? 'Choose a system (and optionally a component inside it). Add a second system or component to focus on interfaces between the two, then generate an interface document filed under that system.'
                    : 'Interface control documents and boundary interfaces grouped by System of Systems and constituent system.'}
                tools={showComposer ? (
                    <button type="button" className="ui-pill" onClick={backToList}>← All interfaces</button>
                ) : openDoc ? (
                    <>
                        <button type="button" className="ui-pill" onClick={backToList}>← All interfaces</button>
                        <button type="button" className="ui-pill" onClick={() => startNew()}>New interface</button>
                    </>
                ) : (
                    <>
                        {systemFilterChoices.length > 0 && (
                            <SystemSelect
                                tree
                                label="Filter by system"
                                choices={systemFilterChoices}
                                leading={[{ value: '', label: 'All systems' }]}
                                value={filterSystem}
                                onChange={setFilterSystem}
                            />
                        )}
                        <button type="button" className="ui-pill" onClick={() => startNew(filterSystem || undefined)}>New interface</button>
                    </>
                )}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' }}>

                    {showComposer && (model && index ? (
                        <div style={card}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', alignItems: 'start' }}>
                                {/* Step 1: Unified cascading System → Subsystem → Component tree picker */}
                                <div>
                                    <span style={stepLabel}>1. System or component</span>
                                    <SystemSelect
                                        tree
                                        label="System or component"
                                        itemNoun={['part', 'parts']}
                                        searchPlaceholder="Find a system, subsystem, or component…"
                                        leading={[{ value: '', label: 'Choose a system or component…' }]}
                                        choices={partTreeChoices}
                                        value={a}
                                        onChange={next => ask({ a: next, b: next === b ? '' : b, ports: '' })}
                                        style={{ width: '100%' }}
                                    />
                                </div>

                                {/* Step 2: Optional second System → Subsystem → Component tree picker */}
                                <div style={{ opacity: a ? 1 : 0.6 }}>
                                    <span style={stepLabel}>2. Between two (optional)</span>
                                    <SystemSelect
                                        tree
                                        label="Second system or component"
                                        itemNoun={['part', 'parts']}
                                        searchPlaceholder="Find a system, subsystem, or component…"
                                        disabled={!a}
                                        leading={[{ value: '', label: 'Anything outside it' }]}
                                        choices={partTreeChoices.filter(c => c.value !== a)}
                                        value={b}
                                        onChange={next => ask({ b: next === a ? '' : next })}
                                        style={{ width: '100%' }}
                                    />
                                </div>
                            </div>

                            <div style={{ ...toolbar, justifyContent: 'space-between', paddingTop: 4, borderTop: `1px solid ${COLOR.border}` }}>
                                <div style={toolbar}>
                                    {index.portTypes.length > 0 && (
                                        <>
                                            <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.secondary }}>Port type</span>
                                            <PortTypeSelect index={index} model={model} part={a || undefined} value={ports} onChange={next => ask({ ports: next })} />
                                        </>
                                    )}
                                    {a && b && (
                                        <ActionButton onClick={() => ask({ a: b, b: a })} title="Swap the two sides">⇄ Swap</ActionButton>
                                    )}
                                </div>
                                <div style={toolbar}>
                                    <button type="button" style={{ ...linkButton, fontSize: FONT.xs }} onClick={() => setChoosing('a')}>Browse all parts…</button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div style={{ fontSize: FONT.sm, color: COLOR.muted }}>Loading the model…</div>
                    ))}

                    {index && index.layers.length === 0 && (
                        <div style={{ fontSize: FONT.sm, color: COLOR.muted }}>No part in this model holds a port, so there is nothing an interface could join.</div>
                    )}
                    {docId && !openDoc && (
                        <div role="alert" style={{ fontSize: FONT.sm, color: ALERT }}>There is no document {docId}. It may have been deleted.</div>
                    )}
                    {openDoc && !fromDoc && (
                        <div role="alert" style={{ fontSize: FONT.sm, color: CAUTION }}>{openDoc.id} no longer holds a <code>select: interfaces</code> block, so it asks no question here.</div>
                    )}
                    {verdict && !verdict.ok && <div role="alert" style={{ fontSize: FONT.sm, color: ALERT }}>{verdict.reason}</div>}
                    {verdict?.ok && verdict.note === 'no-ports' && (
                        <div style={{ fontSize: FONT.xs, color: COLOR.muted }}>One of these parts holds no port the ontology types interfaces by, so it has nothing to say about which interfaces they can have.</div>
                    )}
                    {wrongFamily.length > 0 && (
                        <div role="alert" style={{ fontSize: FONT.sm, color: CAUTION }}>
                            {wrongFamily.map(f => f.name).join(', ')} joins ports of different families, which the ontology does not allow for an interface.
                        </div>
                    )}

                    {openDoc && model && (
                        <div style={card}>
                            <div style={{ ...toolbar, justifyContent: 'space-between' }}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: FONT.xs, color: COLOR.muted }}>{openDoc.id} · interface document</div>
                                    <div style={{ fontSize: FONT.md, fontWeight: 600, color: COLOR.primary }}>{openDoc.title}</div>
                                </div>
                                <div style={toolbar}>
                                    <ActionButton icon={ControlIcon.edit} onClick={() => setActiveView({ type: 'dhf-document', docId: openDoc.id })}
                                        title="Write the purpose, scope and design notes around the generated section">Edit write-up</ActionButton>
                                    <DocumentExportButton doc={openDoc} model={model} settings={dhfSettings} />
                                </div>
                            </div>
                            <div style={{ fontSize: FONT.xs, color: COLOR.muted }}>
                                On the command line: <code>memo-architect export doc {openDoc.id} -f docx</code> (or <code>pdf</code>, <code>html</code>, <code>md</code>).
                            </div>
                            <style>{css}</style>
                            <MemoMarkdownView className="memo-doc" html={html} model={model} />
                        </div>
                    )}

                    {!openDoc && ready && (!verdict || verdict.ok) && model && (
                        <PortCountsSection key={`${a} ${b}`} model={model} part={a} other={b || undefined} onOpen={id => setActiveView({ type: 'explore', nodeId: id })} />
                    )}

                    {!openDoc && ready && (!verdict || verdict.ok) && model && (
                        <div style={card}>
                            <div style={toolbar}>
                                <ActionButton variant="primary" icon={ControlIcon.plus} disabled={!connected} onClick={createDocument}
                                    title="Generate an interface control document automatically associated with this system's docs">
                                    Generate interface document
                                </ActionButton>
                                {targetSystemName && (
                                    <span style={{ fontSize: FONT.xs, color: COLOR.secondary }}>
                                        Filed under <strong>{targetSystemName}</strong> documents
                                    </span>
                                )}
                                <DocumentExportButton
                                    doc={{
                                        id: 'interfaces-preview',
                                        title: defaultInterfacesTitle(model, query),
                                        group: INTERFACE_GROUP,
                                        templateId: INTERFACE_TEMPLATE,
                                        content: interfaceDocumentContent(model, query, 'interfaces-preview', defaultInterfacesTitle(model, query)),
                                        createdAt: Date.now(),
                                        authors: '',
                                        approvers: '',
                                    }}
                                    model={model}
                                    settings={dhfSettings}
                                />
                                <ActionButton icon={ControlIcon.list} onClick={copyBlock}
                                    title="A memo-query block that puts this section in any document">
                                    {copied ? 'Copied' : 'Copy as memo-query'}
                                </ActionButton>
                                {section && section.count > PREVIEW_LIMIT && (
                                    <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>
                                        The preview describes the first {PREVIEW_LIMIT} of {section.count} ports; a document holds them all.
                                    </span>
                                )}
                            </div>
                            {keptAs.length > 0 && (
                                <div style={{ fontSize: FONT.xs, color: COLOR.secondary }}>
                                    Already kept as {keptAs.map((k, i) => (
                                        <span key={k.doc.id}>{i > 0 ? ', ' : ''}<button type="button" onClick={() => select(k)} style={linkButton}>{k.doc.id}</button></span>
                                    ))}.
                                </div>
                            )}
                            {legacy && (
                                <div style={{ fontSize: FONT.xs, color: COLOR.muted }}>
                                    Saved earlier as the page <button type="button" onClick={() => setActiveView(viewFor(legacy.dashboard.id, legacy.dashboard.scope))} style={linkButton}>{legacy.dashboard.title}</button>.
                                    Create a document to add a write-up and export it.
                                </div>
                            )}
                            {!connected && <div style={{ fontSize: FONT.xs, color: COLOR.muted }}>Connect to the project to keep this as a document.</div>}
                            <style>{css}</style>
                            <MemoMarkdownView className="memo-doc" html={html} model={model} />
                        </div>
                    )}

                    {!openDoc && !docId && !showComposer && model && index && index.layers.length > 0 && (
                        <InterfacesBySystemList
                            model={model}
                            index={index}
                            systems={filterSystem ? realSystems.filter(s => s.root === filterSystem) : realSystems}
                            saved={saved}
                            showUnassigned={!filterSystem}
                            onOpenSaved={select}
                            onNewForSystem={id => startNew(id)}
                        />
                    )}
                </div>
            </PageFrame>
            )}
        </div>
    );
}

/**
 * Default Interfaces home: lists interface documents and boundary interface summaries grouped by
 * System of Systems and constituent System, matching the DHF structure.
 */
function InterfacesBySystemList({ model, index, systems, saved, showUnassigned, onOpenSaved, onNewForSystem }: {
    model: MemoModelDTO;
    index: InterfaceParts;
    systems: readonly { root: string; name: string; scope: string }[];
    saved: readonly SavedInterfaces[];
    showUnassigned: boolean;
    onOpenSaved: (page: SavedInterfaces) => void;
    onNewForSystem: (systemId: string) => void;
}) {
    const { sections, unassigned } = useMemo(() => {
        const wm = model.workspaceMembership;
        const membership = wm?.membership ?? {};
        const defOf = wm?.definitionOf ?? {};
        const byRoot = new Map<string, SavedInterfaces[]>();
        const knownRoots = new Set(systems.map(s => s.root));
        const defToRoot = new Map<string, string>();
        for (const s of systems) {
            if (defOf[s.root]) defToRoot.set(defOf[s.root], s.root);
        }
        const rest: SavedInterfaces[] = [];
        for (const page of saved) {
            const rawHome = interfaceHome(page, wm);
            const resolved = rawHome ? (knownRoots.has(rawHome) ? rawHome : defToRoot.get(rawHome)) : undefined;
            if (resolved) {
                (byRoot.get(resolved) ?? byRoot.set(resolved, []).get(resolved)!).push(page);
            } else {
                rest.push(page);
            }
        }
        const rows = systems.map(w => {
            const boundaryCount = interfacesFor(model, { of: w.root }).length;
            const comps = Object.values(index.parts).filter(p => p.id !== w.root && (membership[p.id]?.includes(w.root) ?? false)).length;
            const docs = (byRoot.get(w.root) ?? []).sort((x, y) => {
                const tx = x.source === 'document' ? x.doc.title : x.dashboard.title;
                const ty = y.source === 'document' ? y.doc.title : y.dashboard.title;
                return tx.localeCompare(ty, undefined, { numeric: true });
            });
            return { ...w, boundaryCount, comps, docs };
        });
        return { sections: rows, unassigned: rest };
    }, [model, index, systems, saved]);

    if (sections.length === 0 && unassigned.length === 0) {
        return <PageEmpty title="No systems yet" text="Add a system with ports, then come back to explore its interfaces." />;
    }
    return (
        <>
            {sections.map(sec => {
                const scopeTag = sec.scope === 'sos' ? 'System of Systems' : 'System';
                const note = `${scopeTag} · ${sec.docs.length} document${sec.docs.length === 1 ? '' : 's'} · ${sec.boundaryCount} boundary interface${sec.boundaryCount === 1 ? '' : 's'}`;
                return (
                    <PageSection key={sec.root} title={sec.name} note={note}>
                        <div className="pf-grid">
                            {sec.docs.map(page => {
                                const id = page.source === 'document' ? page.doc.id : page.dashboard.id;
                                const title = page.source === 'document' ? page.doc.title : page.dashboard.title;
                                const caption = page.source === 'document' ? `${page.doc.id} · Interface document` : 'Saved interface page';
                                return (
                                    <ListRow
                                        key={`${page.source}:${id}`}
                                        icon={GLYPHS.page}
                                        title={title}
                                        caption={caption}
                                        openLabel="Open"
                                        onOpen={() => onOpenSaved(page)}
                                    />
                                );
                            })}
                            {sec.docs.length === 0 && (
                                <ListRow
                                    icon={GLYPHS.element}
                                    title={`No interface documents yet`}
                                    caption={`${sec.boundaryCount} boundary interface${sec.boundaryCount === 1 ? '' : 's'} · ${sec.comps} component${sec.comps === 1 ? '' : 's'} with ports`}
                                    faded
                                    openLabel="New interface"
                                    onOpen={() => onNewForSystem(sec.root)}
                                />
                            )}
                        </div>
                    </PageSection>
                );
            })}
            {showUnassigned && unassigned.length > 0 && (
                <PageSection title="Other interfaces" note={`${unassigned.length} document${unassigned.length === 1 ? '' : 's'}`}>
                    <div className="pf-grid">
                        {unassigned.map(page => {
                            const id = page.source === 'document' ? page.doc.id : page.dashboard.id;
                            const title = page.source === 'document' ? page.doc.title : page.dashboard.title;
                            const caption = page.source === 'document' ? `${page.doc.id} · Interface document` : 'Saved interface page';
                            return (
                                <ListRow
                                    key={`${page.source}:${id}`}
                                    icon={GLYPHS.page}
                                    title={title}
                                    caption={caption}
                                    openLabel="Open"
                                    onOpen={() => onOpenSaved(page)}
                                />
                            );
                        })}
                    </div>
                </PageSection>
            )}
        </>
    );
}
