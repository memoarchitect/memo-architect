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
import { interfaceParts, interfacesDocument, interfacesFor, interfacesQueryBlock, portTypeList, portTypesOfPart } from '@engine/browser';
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
import { PartChooser, PartField, PortTypeSelect, layerName } from '../components/PartPicker';
import { ActionButton, ControlIcon } from '../components/TraceControls';
import { COLOR, FONT } from '../styles/tokens';
import type { InterfacePart, InterfaceParts, MemoModelDTO } from '@engine/browser';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { GLYPHS, ListRow, toneOf } from '../components/ui/Cards';
import { ontologyLabel } from '../lib/ontology-labels';
import './interfaces-page.css';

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
    const createDocument = () => {
        if (!model) return;
        const id = nextInterfaceDocumentId(documents, dhfSettings.documentNumberingPrefix);
        const title = defaultInterfacesTitle(model, query);
        const system = documentSystemFor(model, a);
        addDhfDocument({
            id, title, group: INTERFACE_GROUP, templateId: INTERFACE_TEMPLATE, ...(system ? { systemId: system } : {}),
            content: interfaceDocumentContent(model, query, id, title), createdAt: Date.now(), authors: '', approvers: '',
        });
        setActiveView({ type: 'interfaces', doc: id });
    };
    const select = (page: SavedInterfaces) => {
        if (page.source === 'document') setActiveView({ type: 'interfaces', doc: page.doc.id });
        else setActiveView({ type: 'interfaces', a: page.query.of, ...(page.query.with ? { b: page.query.with } : {}), ...(page.query.ports ? { ports: page.query.ports } : {}) });
    };

    const SECOND = { label: 'Anything outside it', note: 'every interface across the first part\'s boundary' };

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
                about="Choose a part to see its ports: what each carries, which way, and what it connects to. Choose a second part to keep only the ports that connect the two.">
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' }}>

                    {model && index ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', gap: '10px', alignItems: 'center' }}>
                            <PartField label="Part" value={a || undefined} index={index} model={model} onOpen={() => setChoosing('a')} />
                            <button
                                type="button" aria-label="Swap the two parts" title={b ? 'Swap the two parts' : 'Choose a second part to swap'}
                                disabled={!a || !b} onClick={() => ask({ a: b, b: a })}
                                style={{ width: 32, height: 32, borderRadius: 16, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.muted, cursor: a && b ? 'pointer' : 'default', opacity: a && b ? 1 : 0.5 }}
                            >⇄</button>
                            <PartField label="With (optional)" value={b || undefined} index={index} model={model} disabled={!a} none={SECOND}
                                onOpen={() => setChoosing('b')} />
                        </div>
                    ) : (
                        <div style={{ fontSize: FONT.sm, color: COLOR.muted }}>Loading the model…</div>
                    )}

                    {index && index.portTypes.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.secondary }}>Port type</span>
                            <PortTypeSelect index={index} model={model ?? undefined} part={a || undefined} value={ports} onChange={next => ask({ ports: next })} />
                        </div>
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
                                    title="A document with your own write-up around this section, exportable to Word and PDF">
                                    Create interface document
                                </ActionButton>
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
                        <InterfacesStart model={model} index={index} onOpen={id => ask({ a: id })} />
                    )}
                </div>
            </PageFrame>
            )}
        </div>
    );
}

/** The parts with the most interfaces at the top of each layer, held to this many a layer so the page opens at once. */
const START_PARTS = 12;

/**
 * What the page shows before a part is chosen: per layer, its top parts and the parts directly under them, the ones
 * crossed by the most interfaces first, so the page opens on the model's interfaces rather than on an empty question.
 */
function InterfacesStart({ model, index, onOpen }: { model: MemoModelDTO; index: InterfaceParts; onOpen: (id: string) => void }) {
    const completeness = useModelStore(s => s.completeness);
    const layers = useMemo(() => index.layers.map(({ layer, roots }) => {
        const near = [...roots, ...roots.flatMap(root => index.parts[root]?.children ?? [])];
        const parts = near.map(id => ({ part: index.parts[id], count: interfacesFor(model, { of: id }).length }))
            .filter((entry): entry is { part: InterfacePart; count: number } => Boolean(entry.part) && entry.count > 0)
            .sort((x, y) => y.count - x.count || x.part.name.localeCompare(y.part.name))
            .slice(0, START_PARTS);
        const label = completeness?.layers.find(l => l.layerId === layer)?.layerLabel ?? layerName(layer);
        return { layer, label, parts };
    }).filter(entry => entry.parts.length > 0), [model, index, completeness]);

    if (layers.length === 0) {
        return <PageEmpty title="No interfaces yet" text="No part's ports are connected to another part yet. Connect two ports in an architecture view, then come back." />;
    }
    return <>{layers.map(({ layer, label, parts }) => (
        <PageSection key={layer} title={label} note="The parts most interfaces cross">
            <div className="if-start">{parts.map(({ part, count }, i) =>
                <ListRow key={part.id} icon={GLYPHS.element} tone={toneOf(i)} title={part.name}
                    caption={`${count} interface${count === 1 ? '' : 's'} · ${ontologyLabel(model.registries, part.kind)}`} onOpen={() => onOpen(part.id)} />)}
            </div>
        </PageSection>
    ))}</>;
}
