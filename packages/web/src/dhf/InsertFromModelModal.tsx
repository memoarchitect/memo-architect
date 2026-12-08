// ─── Insert Diagram or Interface from Model Modal ─────────────────────────────
//
// Interactive picker for embedding live diagrams (diagram only, diagram with
// caption, diagram + description, description only, or diagram + description +
// exposed elements) and interface specifications (one part's boundary or between
// two parts, optional port-type filter, selectable sections) into any DHF
// document or project template.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import {
    INTERFACES_SECTIONS,
    interfaceParts,
    interfacesDirectiveText,
    interfacesQueryBlock,
    portTypesOfPart,
    diagramDescription,
    diagramDirectiveText,
    diagramQueryBlock,
    DIAGRAM_DEFAULT_HEIGHT,
    type DiagramInclude,
    type InterfacesSection,
    type MemoModelDTO,
} from '@memoarchitect/tools/browser';

type PickerTab = 'diagram' | 'interface';
type DiagramPreset = 'diagram-only' | 'diagram-caption' | 'diagram-both' | 'description-only' | 'diagram-full';

const DIAGRAM_PRESETS: Array<{
    id: DiagramPreset;
    label: string;
    hint: string;
    include: DiagramInclude;
    caption: boolean;
}> = [
    { id: 'diagram-only', label: 'Diagram only', hint: 'Canvas/image without title bar or description', include: 'diagram', caption: false },
    { id: 'diagram-caption', label: 'Diagram with caption', hint: 'Canvas/image with view title', include: 'diagram', caption: true },
    { id: 'diagram-both', label: 'Diagram + description', hint: 'Canvas/image plus authored view description', include: 'both', caption: true },
    { id: 'description-only', label: 'Description only', hint: 'Authored view title & description text without drawing', include: 'description', caption: true },
    { id: 'diagram-full', label: 'Diagram + description + elements', hint: 'Canvas/image, description, and exposed elements table', include: 'full', caption: true },
];

const SECTION_LABELS: Record<InterfacesSection, string> = {
    overview: 'Overview',
    ports: 'Port list',
    'port-details': 'Port details',
    'connected-parts': 'Connected parts',
    characteristics: 'Characteristics',
    gaps: 'Model gaps',
};

const MODAL_BG = {
    position: 'fixed' as const, inset: 0, zIndex: 9999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.4)',
};
const MODAL = {
    background: '#fff', borderRadius: '12px', padding: '20px',
    width: '600px', maxWidth: '94vw', maxHeight: '700px',
    display: 'flex', flexDirection: 'column' as const, gap: '12px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
};

export function InsertFromModelModal({ model, initialTab = 'diagram', onInsert, onClose }: {
    model: MemoModelDTO | null;
    initialTab?: PickerTab;
    onInsert: (markdown: string) => void;
    onClose: () => void;
}) {
    const [tab, setTab] = useState<PickerTab>(initialTab);
    const [syntax, setSyntax] = useState<'query' | 'inline'>('query');

    // ── Diagram tab state ──
    const [diagramQuery, setDiagramQuery] = useState('');
    const diagrams = useMemo(
        () => [...(model?.diagrams ?? [])].sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id)),
        [model],
    );
    const filteredDiagrams = useMemo(() => {
        const q = diagramQuery.trim().toLowerCase();
        if (!q) return diagrams;
        return diagrams.filter(d => {
            const desc = diagramDescription(model, d).toLowerCase();
            return d.name.toLowerCase().includes(q)
                || d.id.toLowerCase().includes(q)
                || (d.shortId?.toLowerCase().includes(q) ?? false)
                || (d.viewKind?.toLowerCase().includes(q) ?? false)
                || desc.includes(q);
        });
    }, [diagrams, diagramQuery, model]);

    const [selectedDiagramId, setSelectedDiagramId] = useState<string>(() => diagrams[0]?.id ?? '');
    // What Insert writes is always a diagram the list shows: the one clicked while the
    // filter keeps it, else the first the filter leaves.
    const activeDiagram = useMemo(
        () => filteredDiagrams.find(d => d.id === selectedDiagramId) ?? filteredDiagrams[0] ?? null,
        [filteredDiagrams, selectedDiagramId],
    );
    const [diagramPreset, setDiagramPreset] = useState<DiagramPreset>('diagram-caption');
    const [diagramHeight, setDiagramHeight] = useState(String(DIAGRAM_DEFAULT_HEIGHT));

    const diagramSnippet = useMemo(() => {
        if (!activeDiagram) return '';
        const preset = DIAGRAM_PRESETS.find(p => p.id === diagramPreset) ?? DIAGRAM_PRESETS[1];
        const parsedHeight = Number(diagramHeight);
        const ref = activeDiagram.shortId || activeDiagram.id;
        const embed = {
            ref,
            include: preset.include,
            caption: preset.caption,
            ...(Number.isFinite(parsedHeight) && parsedHeight > 0 ? { height: parsedHeight } : {}),
        };
        return syntax === 'query' ? diagramQueryBlock(embed) : diagramDirectiveText(embed);
    }, [activeDiagram, diagramPreset, diagramHeight, syntax]);

    // ── Interface tab state ──
    const ifaceIndex = useMemo(() => (model ? interfaceParts(model) : null), [model]);
    const parts = useMemo(
        () => Object.values(ifaceIndex?.parts ?? {}).sort((a, b) => a.name.localeCompare(b.name)),
        [ifaceIndex],
    );
    const [partFilter, setPartFilter] = useState('');
    const filteredParts = useMemo(() => {
        const q = partFilter.trim().toLowerCase();
        if (!q) return parts;
        return parts.filter(p =>
            p.name.toLowerCase().includes(q)
            || p.id.toLowerCase().includes(q)
            || (p.code?.toLowerCase().includes(q) ?? false)
            || p.kind.toLowerCase().includes(q),
        );
    }, [parts, partFilter]);

    const [ofPartId, setOfPartId] = useState<string>(() => parts[0]?.id ?? '');
    // As with diagrams: the part Insert writes is always one the dropdown shows.
    const effectiveOfPartId = useMemo(
        () => (filteredParts.some(p => p.id === ofPartId) ? ofPartId : (filteredParts[0]?.id ?? '')),
        [filteredParts, ofPartId],
    );
    const [withPartId, setWithPartId] = useState<string>('');
    const [portType, setPortType] = useState<string>('');
    const [sections, setSections] = useState<Set<InterfacesSection>>(() => new Set(INTERFACES_SECTIONS));

    const availablePortTypes = useMemo(
        () => (model && effectiveOfPartId ? portTypesOfPart(model, effectiveOfPartId) : []),
        [model, effectiveOfPartId],
    );

    const orderedSections = useMemo(
        () => INTERFACES_SECTIONS.filter(s => sections.has(s)),
        [sections],
    );

    const interfaceSnippet = useMemo(() => {
        if (!effectiveOfPartId) return '';
        const query = {
            of: effectiveOfPartId,
            // A filter can move the part under these choices; keep only those that still apply to it.
            ...(withPartId && withPartId !== effectiveOfPartId ? { with: withPartId } : {}),
            ...(portType && availablePortTypes.some(pt => pt.name === portType) ? { ports: portType } : {}),
        };
        if (syntax === 'inline' && orderedSections.length === INTERFACES_SECTIONS.length) {
            return interfacesDirectiveText(query);
        }
        return interfacesQueryBlock(
            query,
            orderedSections.length === INTERFACES_SECTIONS.length ? {} : { sections: orderedSections },
        );
    }, [effectiveOfPartId, withPartId, portType, availablePortTypes, orderedSections, syntax]);

    function toggleSection(sec: InterfacesSection) {
        setSections(prev => {
            const next = new Set(prev);
            if (next.has(sec)) {
                if (next.size > 1) next.delete(sec);
            } else {
                next.add(sec);
            }
            return next;
        });
    }

    const activeSnippet = tab === 'diagram' ? diagramSnippet : interfaceSnippet;

    return (
        <div style={MODAL_BG} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div style={MODAL}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#1B3A4B', flex: 1 }}>Insert from Model</span>
                    <button type="button" onClick={onClose} aria-label="Close"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', fontSize: '18px', lineHeight: 1 }}>×</button>
                </div>

                {/* Tabs */}
                <div style={{ display: 'flex', borderBottom: '1px solid #E5E7EB', gap: '4px' }}>
                    {(['diagram', 'interface'] as const).map(t => (
                        <button
                            key={t}
                            type="button"
                            role="tab"
                            aria-selected={tab === t}
                            onClick={() => setTab(t)}
                            style={{
                                padding: '7px 14px', border: 'none', background: 'none',
                                fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                                color: tab === t ? '#1B3A4B' : '#9CA3AF',
                                borderBottom: `2px solid ${tab === t ? '#2DD4A8' : 'transparent'}`,
                                marginBottom: '-1px',
                            }}
                        >
                            {t === 'diagram' ? `Diagram (${diagrams.length})` : `Interface (${parts.length})`}
                        </button>
                    ))}
                </div>

                {!model && (
                    <div style={{ fontSize: '12px', color: '#9CA3AF', fontStyle: 'italic', padding: '12px 0' }}>
                        Model is still loading or unavailable.
                    </div>
                )}

                {/* ── Diagram tab ── */}
                {model && tab === 'diagram' && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <input
                            aria-label="Filter diagrams"
                            value={diagramQuery}
                            onChange={e => setDiagramQuery(e.target.value)}
                            placeholder="Search views by name, ID, kind, or description…"
                            style={{
                                padding: '6px 10px', border: '1px solid #E5E7EB', borderRadius: '6px',
                                fontSize: '12px', color: '#1B3A4B', outline: 'none',
                            }}
                        />

                        <div style={{
                            maxHeight: '180px', overflowY: 'auto', border: '1px solid #E5E7EB',
                            borderRadius: '6px', padding: '4px', display: 'flex', flexDirection: 'column', gap: '2px',
                        }}>
                            {filteredDiagrams.length === 0 && (
                                <div style={{ padding: '10px', fontSize: '12px', color: '#9CA3AF', fontStyle: 'italic' }}>
                                    No matching diagrams found.
                                </div>
                            )}
                            {filteredDiagrams.map(d => {
                                const selected = activeDiagram?.id === d.id;
                                const desc = diagramDescription(model, d);
                                return (
                                    <button
                                        key={d.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => setSelectedDiagramId(d.id)}
                                        style={{
                                            display: 'flex', flexDirection: 'column', gap: '2px', width: '100%',
                                            padding: '6px 8px', borderRadius: '5px', border: 'none', textAlign: 'left',
                                            background: selected ? '#ECFDF5' : 'transparent', cursor: 'pointer',
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%' }}>
                                            {d.shortId && (
                                                <span style={{
                                                    fontSize: '10px', fontFamily: 'monospace', fontWeight: 700,
                                                    padding: '1px 5px', borderRadius: '4px',
                                                    background: selected ? '#D1FAE5' : '#F3F4F6', color: '#1B3A4B',
                                                }}>
                                                    {d.shortId}
                                                </span>
                                            )}
                                            <span style={{ fontSize: '12px', fontWeight: 600, color: '#1B3A4B', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {d.name}
                                            </span>
                                            <span style={{ fontSize: '10px', color: '#9CA3AF', whiteSpace: 'nowrap' }}>
                                                {d.viewKind || d.diagramType}
                                            </span>
                                        </div>
                                        {desc && (
                                            <div style={{ fontSize: '11px', color: '#6B7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                                                {desc}
                                            </div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        <div>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B7280', marginBottom: '6px' }}>What to include</div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                {DIAGRAM_PRESETS.map(p => (
                                    <label key={p.id} style={{
                                        display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 8px',
                                        borderRadius: '6px', cursor: 'pointer',
                                        background: diagramPreset === p.id ? '#F0FDF9' : '#F9FAFB',
                                        border: `1px solid ${diagramPreset === p.id ? '#2DD4A8' : '#E5E7EB'}`,
                                    }}>
                                        <input
                                            type="radio"
                                            name="diagram-include"
                                            checked={diagramPreset === p.id}
                                            onChange={() => setDiagramPreset(p.id)}
                                            style={{ accentColor: '#1B3A4B' }}
                                        />
                                        <span style={{ fontSize: '12px', fontWeight: 600, color: '#1B3A4B' }}>{p.label}</span>
                                        <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#6B7280' }}>{p.hint}</span>
                                    </label>
                                ))}
                            </div>
                        </div>

                        {diagramPreset !== 'description-only' && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span>Preview height (px)</span>
                                <input
                                    aria-label="Preview height"
                                    type="number"
                                    min={160}
                                    max={2000}
                                    value={diagramHeight}
                                    onChange={e => setDiagramHeight(e.target.value)}
                                    style={{ width: '90px', padding: '4px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B' }}
                                />
                            </label>
                        )}
                    </div>
                )}

                {/* ── Interface tab ── */}
                {model && tab === 'interface' && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <input
                            aria-label="Filter parts"
                            value={partFilter}
                            onChange={e => setPartFilter(e.target.value)}
                            placeholder="Filter parts by name, code, or kind…"
                            style={{
                                padding: '6px 10px', border: '1px solid #E5E7EB', borderRadius: '6px',
                                fontSize: '12px', color: '#1B3A4B', outline: 'none',
                            }}
                        />

                        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: '#374151' }}>
                            <span style={{ fontWeight: 600 }}>Part (boundary to describe)</span>
                            <select
                                aria-label="Part"
                                value={effectiveOfPartId}
                                onChange={e => { setOfPartId(e.target.value); setPortType(''); }}
                                style={{ padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: '6px', fontSize: '12px', color: '#1B3A4B', background: '#fff' }}
                            >
                                {filteredParts.map(p => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}{p.code ? ` (${p.code})` : ''} — {p.kind} ({p.ports} ports)
                                    </option>
                                ))}
                            </select>
                        </label>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ fontWeight: 600 }}>Connected to (optional)</span>
                                <select
                                    aria-label="Connected to"
                                    value={withPartId}
                                    onChange={e => setWithPartId(e.target.value)}
                                    style={{ padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: '6px', fontSize: '12px', color: '#1B3A4B', background: '#fff' }}
                                >
                                    <option value="">All boundary interfaces</option>
                                    {parts.filter(p => p.id !== effectiveOfPartId).map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </select>
                            </label>

                            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ fontWeight: 600 }}>Port type filter</span>
                                <select
                                    aria-label="Port type filter"
                                    value={portType}
                                    onChange={e => setPortType(e.target.value)}
                                    style={{ padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: '6px', fontSize: '12px', color: '#1B3A4B', background: '#fff' }}
                                >
                                    <option value="">All port types</option>
                                    {availablePortTypes.map(pt => (
                                        <option key={pt.name} value={pt.name}>{pt.label} ({pt.ports})</option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                                <span style={{ fontSize: '11px', fontWeight: 700, color: '#6B7280', flex: 1 }}>Sections to include</span>
                                <button type="button" onClick={() => setSections(new Set(INTERFACES_SECTIONS))}
                                    style={{ background: 'none', border: 'none', fontSize: '11px', color: '#2563EB', cursor: 'pointer', padding: 0 }}>
                                    All
                                </button>
                                <button type="button" onClick={() => setSections(new Set(['overview', 'ports']))}
                                    style={{ background: 'none', border: 'none', fontSize: '11px', color: '#2563EB', cursor: 'pointer', padding: 0 }}>
                                    Summary &amp; ports
                                </button>
                                <button type="button" onClick={() => setSections(new Set(['overview', 'ports', 'port-details']))}
                                    style={{ background: 'none', border: 'none', fontSize: '11px', color: '#2563EB', cursor: 'pointer', padding: 0 }}>
                                    Port details
                                </button>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                                {INTERFACES_SECTIONS.map(sec => (
                                    <label key={sec} style={{
                                        display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 8px',
                                        borderRadius: '5px', border: '1px solid #E5E7EB', background: '#F9FAFB',
                                        fontSize: '12px', color: '#1B3A4B', cursor: 'pointer',
                                    }}>
                                        <input
                                            type="checkbox"
                                            checked={sections.has(sec)}
                                            onChange={() => toggleSection(sec)}
                                            style={{ accentColor: '#1B3A4B' }}
                                        />
                                        {SECTION_LABELS[sec]}
                                    </label>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* Live directive preview + syntax toggle */}
                {activeSnippet && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <span style={{ fontSize: '10px', fontWeight: 700, color: '#6B7280', letterSpacing: '0.04em' }}>Inserted Markdown</span>
                            <div role="group" aria-label="Insert syntax" style={{ display: 'inline-flex', border: '1px solid #E2E8F0', borderRadius: '6px', overflow: 'hidden', background: '#F8FAFC' }}>
                                {([
                                    { id: 'query', label: 'memo-query block' },
                                    { id: 'inline', label: 'Inline {{…}}' },
                                ] as const).map(opt => {
                                    const active = syntax === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setSyntax(opt.id)}
                                            style={{
                                                padding: '2px 8px', border: 'none', fontSize: '11px', cursor: 'pointer',
                                                fontWeight: active ? 600 : 400,
                                                background: active ? '#1B3A4B' : 'transparent',
                                                color: active ? '#fff' : '#4B5563',
                                            }}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        {tab === 'interface' && syntax === 'inline' && orderedSections.length < INTERFACES_SECTIONS.length && (
                            <div style={{ fontSize: '11px', color: '#6B7280' }}>
                                Section filtering uses a <code>memo-query</code> block; select All sections for inline <code>{'{{interfaces:…}}'}</code>.
                            </div>
                        )}
                        <pre style={{
                            margin: 0, padding: '8px 10px', borderRadius: '6px',
                            background: '#F8FAFC', border: '1px solid #E2E8F0',
                            fontSize: '11px', fontFamily: 'monospace', color: '#1B3A4B',
                            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                        }}>
                            <code>{activeSnippet}</code>
                        </pre>
                    </div>
                )}

                {/* Footer */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                    <button type="button" onClick={onClose}
                        style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151' }}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!activeSnippet}
                        onClick={() => { if (activeSnippet) onInsert(activeSnippet); }}
                        style={{
                            padding: '7px 16px', borderRadius: '6px', border: 'none',
                            background: activeSnippet ? '#1B3A4B' : '#E5E7EB',
                            color: activeSnippet ? '#fff' : '#9CA3AF',
                            fontSize: '13px', fontWeight: 600,
                            cursor: activeSnippet ? 'pointer' : 'default',
                        }}
                    >
                        Insert
                    </button>
                </div>
            </div>
        </div>
    );
}
