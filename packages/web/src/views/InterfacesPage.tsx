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
    nextInterfaceDocumentId, sameQuery, savedInterfaces, type InterfacesQuery, type SavedInterfaces,
} from '../lib/interfaces-page';
import { crossFamilyInterfaces, interfaceCompatibility, portFamiliesByPart } from '../lib/interface-compat';
import { INTERFACES_PREVIEW_LIMIT, renderDashboardHtml, renderDhfDocumentHtml } from '../dhf/document-renderer';
import { documentThemeCss } from '../dhf/document-theme';
import { viewFor } from './DashboardPage';
import { InterfacesPanel } from '../components/InterfacesPanel';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { DocumentExportButton } from '../components/DocumentExportButton';
import { PartChooser, PortTypeSelect } from '../components/PartPicker';
import { ActionButton, ControlIcon } from '../components/TraceControls';
import { COLOR, FONT } from '../styles/tokens';
import type { InterfacePart, InterfaceParts, MemoModelDTO } from '@engine/browser';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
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
    const systemOf = useCallback((partId: string): string => {
        if (!partId) return '';
        if (systemIds.has(partId)) return partId;
        return documentSystemFor(model, partId) ?? '';
    }, [model, systemIds]);

    const componentsIn = useCallback((systemId: string): InterfacePart[] => {
        if (!model || !index || !systemId) return [];
        const membership = model.workspaceMembership?.membership ?? {};
        return Object.values(index.parts)
            .filter(part => part.id !== systemId && (membership[part.id]?.includes(systemId) ?? false))
            .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
    }, [model, index]);

    const systemA = systemOf(a);
    const systemB = systemOf(b);
    const componentsA = useMemo(() => componentsIn(systemA), [componentsIn, systemA]);
    const componentsB = useMemo(() => componentsIn(systemB), [componentsIn, systemB]);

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
        setActiveView({ type: 'interfaces', doc: id });
    };
    const select = (page: SavedInterfaces) => {
        if (page.source === 'document') setActiveView({ type: 'interfaces', doc: page.doc.id });
        else setActiveView({ type: 'interfaces', a: page.query.of, ...(page.query.with ? { b: page.query.with } : {}), ...(page.query.ports ? { ports: page.query.ports } : {}) });
    };

    const SECOND = { label: 'Anything outside it', note: 'every interface across the first part\'s boundary' };
    const selectStyle: React.CSSProperties = {
        width: '100%', padding: '8px 10px', borderRadius: 8, border: `1px solid ${COLOR.border}`,
        background: COLOR.surface, color: COLOR.primary, fontSize: FONT.sm, fontFamily: 'inherit',
    };
    const stepLabel: React.CSSProperties = {
        fontSize: FONT.xs, fontWeight: 650, color: COLOR.secondary, marginBottom: 4, display: 'block',
    };

    return (
        <div className="flex-1 flex overflow-hidden" style={{ background: COLOR.surfaceAlt }}>
            <InterfacesPanel
                saved={saved} selectedDoc={openDoc?.id} selected={query}
                onSelect={select}
                onNew={() => setActiveView({ type: 'interfaces' })}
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
                about="Start by choosing a system (and optionally a component inside it). Add a second system or component to focus on interfaces between the two, then generate an interface document filed under that system.">
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' }}>

                    {model && index ? (
                        <div style={card}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', alignItems: 'start' }}>
                                {/* Step 1: First System → Component */}
                                <div style={{ display: 'grid', gap: '10px' }}>
                                    <div>
                                        <label htmlFor="iface-sys-a" style={stepLabel}>1. System</label>
                                        <select
                                            id="iface-sys-a"
                                            style={selectStyle}
                                            value={systemA}
                                            onChange={e => {
                                                const nextSys = e.target.value;
                                                ask({ a: nextSys, b: nextSys === b ? '' : b, ports: '' });
                                            }}
                                        >
                                            <option value="">Choose a system…</option>
                                            {realSystems.map(w => (
                                                <option key={w.root} value={w.root}>{w.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {systemA && (
                                        <div>
                                            <label htmlFor="iface-comp-a" style={stepLabel}>Component (optional)</label>
                                            <select
                                                id="iface-comp-a"
                                                style={selectStyle}
                                                value={a === systemA ? '' : a}
                                                onChange={e => ask({ a: e.target.value || systemA, ports: '' })}
                                            >
                                                <option value="">Whole system ({realSystems.find(w => w.root === systemA)?.name ?? 'System'})</option>
                                                {componentsA.map(part => (
                                                    <option key={part.id} value={part.id}>
                                                        {part.name} · {ontologyLabel(model.registries, part.kind)}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>

                                {/* Step 2: Optional second System → Component */}
                                <div style={{ display: 'grid', gap: '10px', opacity: a ? 1 : 0.6 }}>
                                    <div>
                                        <label htmlFor="iface-sys-b" style={stepLabel}>2. Between two (optional)</label>
                                        <select
                                            id="iface-sys-b"
                                            style={selectStyle}
                                            disabled={!a}
                                            value={systemB}
                                            onChange={e => {
                                                const nextSys = e.target.value;
                                                ask({ b: nextSys === a ? '' : nextSys });
                                            }}
                                        >
                                            <option value="">Anything outside it</option>
                                            {realSystems.map(w => (
                                                <option key={w.root} value={w.root}>{w.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {systemB && (
                                        <div>
                                            <label htmlFor="iface-comp-b" style={stepLabel}>Second component (optional)</label>
                                            <select
                                                id="iface-comp-b"
                                                style={selectStyle}
                                                value={b === systemB ? '' : b}
                                                onChange={e => ask({ b: e.target.value || systemB })}
                                            >
                                                <option value="">Whole system ({realSystems.find(w => w.root === systemB)?.name ?? 'System'})</option>
                                                {componentsB.filter(part => part.id !== a).map(part => (
                                                    <option key={part.id} value={part.id}>
                                                        {part.name} · {ontologyLabel(model.registries, part.kind)}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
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
                    )}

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

                    {!openDoc && !docId && !a && model && index && index.layers.length > 0 && (
                        <InterfacesStart model={model} index={index} systems={realSystems} onOpen={id => ask({ a: id })} />
                    )}
                </div>
            </PageFrame>
            )}
        </div>
    );
}

/**
 * Guided start screen: start from a System (one card per real system), rather than a flat wall of parts.
 */
function InterfacesStart({ model, index, systems, onOpen }: {
    model: MemoModelDTO;
    index: InterfaceParts;
    systems: readonly { root: string; name: string; scope: string }[];
    onOpen: (id: string) => void;
}) {
    const cards = useMemo(() => {
        const membership = model.workspaceMembership?.membership ?? {};
        return systems.map(w => {
            const count = interfacesFor(model, { of: w.root }).length;
            const comps = Object.values(index.parts).filter(p => p.id !== w.root && (membership[p.id]?.includes(w.root) ?? false)).length;
            return { id: w.root, name: w.name, count, comps };
        });
    }, [model, index, systems]);

    if (cards.length === 0) {
        return <PageEmpty title="No systems yet" text="Add a system with ports, then come back to explore its interfaces." />;
    }
    return (
        <PageSection title="Start from a system" note="Choose a system, then narrow to a component if needed">
            <div className="pf-grid">
                {cards.map(({ id, name, count, comps }) => (
                    <ListRow
                        key={id}
                        icon={GLYPHS.element}
                        title={name}
                        caption={`${count} interface${count === 1 ? '' : 's'} · ${comps} component${comps === 1 ? '' : 's'} with ports`}
                        onOpen={() => onOpen(id)}
                    />
                ))}
            </div>
        </PageSection>
    );
}
