// ─── Design History ──────────────────────────────────────────────────────────
//
// The releases of each system, and the design history of the chosen one: its list of documents
// (ReleaseDocuments.tsx), the SOUP it contains (ReleaseSoup.tsx) and the releases, features and evidence it
// records. A release can be created, opened as a pinned read-only view, and compared with the one before it.
// Below: which features each release selects, and the markets a feature is offered in, read from the regulated
// devices: a device covers releases, and a release selects features.
// ─────────────────────────────────────────────────────────────────────────────

import { inferVerification } from '../lib/release-verification';
import { useMemo, useState } from 'react';
import { defaultReleaseFile, indexKinds, kindConformsTo, type ModelDiffSummary } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { requestReleaseCreate, requestReleaseDiff, sendVersionOpen } from '../store/ws-client';
import { releaseRecords, releasesByItem, type ReleaseRecordRow } from '../lib/releases-view';
import { soupItems, soupOfRelease } from '../lib/soup-view';
import { ReleaseDocuments } from './ReleaseDocuments';
import { ReleaseSoup } from './ReleaseSoup';
import { Segmented } from '../components/ui/Controls';
import { variabilityView } from '../lib/variability-view';
import { diffForRole } from '../lib/release-diff-view';
import { featuresByMarket, regulatedDevices } from '../lib/devices-view';
import './design-history.css';
import { COLOR, FONT } from '../styles/tokens';
import { ontologyLabel } from '../lib/ontology-labels';

const STATUS_FALLBACK = ['proposed', 'draft', 'inReview', 'approved', 'released', 'deprecated', 'retired'];

type ReleaseTab = 'documents' | 'soup' | 'contents';
const TABS: readonly { value: ReleaseTab; label: string }[] = [{ value: 'documents', label: 'Documents' }, { value: 'soup', label: 'SOUP' }, { value: 'contents', label: 'Contents' }];

export function Releases() {
    const model = useModelStore(s => s.model);
    const validation = useModelStore(s => s.validation);
    const workspace = useModelStore(s => s.workspace);
    const role = useModelStore(s => s.role);
    const roleViews = useModelStore(s => s.methodology?.roleViews);
    const pinned = useModelStore(s => s.pinned);
    const connected = useModelStore(s => s.connected);
    const rows = useMemo(() => (model ? releaseRecords(model, validation, workspace) : []), [model, validation, workspace]);
    const groups = useMemo(() => releasesByItem(rows), [rows]);
    const features = useMemo(() => (model ? variabilityView(model, validation, workspace).features : []), [model, validation, workspace]);
    const soup = useMemo(() => (model ? soupItems(model, validation) : []), [model, validation]);
    const devices = useMemo(() => (model ? regulatedDevices(model, workspace) : []), [model, workspace]);
    const [diff, setDiff] = useState<{ title: string; summary?: ModelDiffSummary; error?: string; busy?: boolean } | null>(null);
    const [creating, setCreating] = useState(false);
    const [chosen, setChosen] = useState<string | null>(null);
    const [tab, setTab] = useState<ReleaseTab>('documents');
    if (!model) return <div style={{ padding: 40, color: COLOR.muted }}>Loading the model…</div>;

    const label = (id: string) => model.elements[id]?.name || id.slice(id.lastIndexOf('::') + 2);
    const names = (ids: string[]) => (ids.length === 0 ? '—' : ids.map(label).join(', '));
    // The newest release of the first system until one is chosen.
    const selected = rows.find(r => r.id === chosen) ?? groups[0]?.records[groups[0].records.length - 1];
    const byId = new Map(rows.map(r => [r.id, r]));

    const compare = async (record: ReleaseRecordRow, against: string) => {
        setDiff({ title: `${record.label}: what changed`, busy: true });
        try {
            const result = await requestReleaseDiff(record.id, against);
            if (result.error || !result.diff) setDiff({ title: `${record.label}: what changed`, error: result.error ?? 'No answer.' });
            else setDiff({ title: `${result.after?.label} since ${result.before?.label}${result.previous ? ' (the previous release)' : ''}`, summary: result.diff });
        } catch (error) {
            setDiff({ title: `${record.label}: what changed`, error: error instanceof Error ? error.message : String(error) });
        }
    };

    const cell = { padding: '6px 10px', fontSize: FONT.sm, textAlign: 'left' as const, borderBottom: `1px solid ${COLOR.borderLight}`, verticalAlign: 'top' as const };
    const head = { ...cell, color: COLOR.muted, fontWeight: 600, fontSize: FONT.xs };
    const section = { fontSize: 16, fontWeight: 700, margin: '28px 0 8px' };
    const button = { fontSize: FONT.xs, padding: '2px 8px', borderRadius: 6, border: `1px solid ${COLOR.border}`, background: '#fff', cursor: 'pointer' };

    return (
        <div data-testid="releases" style={{ flex: 1, overflow: 'auto', padding: '32px 40px', color: COLOR.primary, minHeight: 0 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
                <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 6px' }}>Design History</h1>
                {!pinned && <button style={button} data-testid="create-release" disabled={!connected} onClick={() => setCreating(c => !c)}>{creating ? 'Close' : 'Create a release'}</button>}
            </div>
            <p style={{ fontSize: FONT.sm, color: COLOR.muted, margin: '0 0 6px', maxWidth: 780 }}>
                Each release of a system has a design history: the list of its documents, and the document it has for each. A document
                can be built by MEMO from the model, or written and held elsewhere and recorded here by its revision and link.
            </p>
            {creating && !pinned && <CreateRelease rows={rows} features={features.map(f => ({ id: f.id, label: f.label }))} onDone={() => setCreating(false)} />}

            {groups.length === 0 && <p style={{ fontSize: FONT.sm, color: COLOR.muted }}>No release yet. Create one to start its design history.</p>}
            {groups.map(group => (
                <div key={group.itemId || 'none'} data-testid="release-group" style={{ marginBottom: 18 }}>
                    <h2 style={{ fontSize: 16, fontWeight: 700, margin: '18px 0 4px' }}>{group.itemName}</h2>
                    <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 1100 }}>
                        <thead><tr>{['Release', 'Part number', 'Revision', 'Software', 'Status', 'Commit', ''].map(h => <th key={h} style={head}>{h}</th>)}</tr></thead>
                        <tbody>
                            {group.records.map(record => (
                                <tr key={record.id} data-testid="release-row" style={record.id === selected?.id ? { background: COLOR.surfaceAlt } : undefined}>
                                    <td style={cell}><button type="button" className="dh-select" aria-pressed={record.id === selected?.id} data-testid={`select-${record.label}`} onClick={() => setChosen(record.id)}>{record.label}</button>{record.findings.length > 0 && <span title={record.findings.map(f => `${f.ruleId} ${f.description}`).join('\n')} style={{ color: '#B42318', marginLeft: 6 }}>●</span>}</td>
                                    <td style={cell}>{record.partNumber || '—'}</td>
                                    <td style={cell}>{record.revision || '—'}</td>
                                    <td style={cell}>{[record.softwareVersion, record.codeTag].filter(Boolean).join(' · ') || '—'}</td>
                                    <td style={cell}>{record.status || 'no status'}</td>
                                    <td style={{ ...cell, fontFamily: 'ui-monospace, Menlo, monospace' }}>{record.modelCommit.slice(0, 7) || '—'}</td>
                                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                                        {!pinned && record.modelCommit && <button style={button} data-testid={`open-${record.label}`} onClick={() => sendVersionOpen({ release: record.id })}>Open</button>}{' '}
                                        {!pinned && record.modelCommit && <button style={button} data-testid={`changes-${record.label}`} onClick={() => compare(record, 'previous')}>Changes</button>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {selected && group.records.includes(selected) && (
                        <section className="dh-release" data-testid="release-history" aria-label={`Design history of ${selected.label}`}>
                            <h3>{selected.label}</h3>
                            <p className="dh-muted">{[group.itemName, selected.partNumber, selected.revision && `revision ${selected.revision}`, selected.status || 'no status', selected.modelCommit ? `commit ${selected.modelCommit.slice(0, 7)}` : 'no commit yet'].filter(Boolean).join(' · ')}</p>
                            <Segmented label="What to show of this release" options={TABS} value={tab} onChange={setTab} />
                            {tab === 'documents' && <ReleaseDocuments record={selected} />}
                            {tab === 'soup' && <ReleaseSoup rows={soupOfRelease(model, soup, selected.id, selected.item?.id)} />}
                            {tab === 'contents' && (
                                <dl className="dh-contents" data-testid="release-contents">
                                    <dt>Contains</dt><dd>{selected.contains.length === 0 ? '—' : selected.contains.map(id => {
                                        const pin = byId.get(id);
                                        return `${pin?.label ?? label(id)}${pin?.revision ? ` rev ${pin.revision}` : ''}${pin?.modelCommit ? ` @ ${pin.modelCommit.slice(0, 7)}` : ''}`;
                                    }).join('; ')}</dd>
                                    <dt>Selects</dt><dd>{names(selected.features)}</dd>
                                    <dt>Implements</dt><dd>{names(selected.implements)}</dd>
                                    <dt>Verified by</dt><dd>{names(selected.verifiedBy)}</dd>
                                </dl>
                            )}
                        </section>
                    )}
                </div>
            ))}

            {diff && (
                <div data-testid="release-diff" style={{ border: `1px solid ${COLOR.border}`, borderRadius: 8, padding: '12px 16px', margin: '12px 0', maxWidth: 900 }}>
                    <strong>{diff.title}</strong> <button style={button} onClick={() => setDiff(null)}>Close</button>
                    {diff.busy && <p style={{ fontSize: FONT.sm, color: COLOR.muted }}>Building both releases…</p>}
                    {diff.error && <p data-testid="release-diff-error" style={{ fontSize: FONT.sm, color: '#B42318' }}>{diff.error}</p>}
                    {diff.summary && <DiffBody diff={diffForRole(diff.summary, model, role, roleViews)} />}
                </div>
            )}

            <h2 style={section}>Features by release</h2>
            {features.length === 0 || rows.length === 0 ? <p style={{ fontSize: FONT.sm, color: COLOR.muted }}>No features or no releases.</p> : (
                <table data-testid="feature-matrix" style={{ borderCollapse: 'collapse', maxWidth: 1100 }}>
                    <thead><tr><th style={head}>Feature</th>{rows.map(r => <th key={r.id} style={head}>{r.label}</th>)}</tr></thead>
                    <tbody>
                        {features.map(feature => (
                            <tr key={feature.id}>
                                <td style={cell}>{feature.label}</td>
                                {rows.map(r => <td key={r.id} style={{ ...cell, textAlign: 'center' }}>{r.features.includes(feature.id) ? '✓' : ''}</td>)}
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <h2 style={section}>Features by market</h2>
            {(() => {
                const market = featuresByMarket(devices, id => byId.get(id)?.features ?? []);
                if (devices.length === 0 || features.length === 0) return <p style={{ fontSize: FONT.sm, color: COLOR.muted }}>No regulated device covers a release yet, so no feature has a market.</p>;
                return (
                    <table data-testid="market-matrix" style={{ borderCollapse: 'collapse', maxWidth: 1100 }}>
                        <thead><tr><th style={head}>Feature</th>{market.jurisdictions.map(j => <th key={j} style={head}>{j}</th>)}</tr></thead>
                        <tbody>
                            {features.map(feature => (
                                <tr key={feature.id}>
                                    <td style={cell}>{feature.label}</td>
                                    {market.jurisdictions.map(j => <td key={j} style={{ ...cell, textAlign: 'center' }}>{market.offered.get(feature.id)?.has(j) ? '✓' : ''}</td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                );
            })()}
            <p style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 18 }}>
                A feature is offered in a market when a regulated device of that jurisdiction covers a release that selects it.
            </p>
        </div>
    );
}

function DiffBody({ diff: { diff, hidden } }: { diff: { diff: ModelDiffSummary; hidden: number } }) {
    const list = (title: string, items: string[]) => items.length === 0 ? null : (
        <div style={{ margin: '6px 0' }}><div style={{ fontSize: FONT.xs, color: COLOR.muted, fontWeight: 600 }}>{title} ({items.length})</div>
            <ul style={{ margin: '2px 0', paddingLeft: 18, fontSize: FONT.sm }}>{items.map(item => <li key={item}>{item}</li>)}</ul></div>
    );
    const empty = diff.added.length + diff.removed.length + diff.changed.length + diff.addedRels.length + diff.removedRels.length + diff.changedRels.length === 0;
    return (
        <div>
            {empty && <p style={{ fontSize: FONT.sm, color: COLOR.muted }}>Nothing changed{hidden > 0 ? ' that this role sees' : ''}.</p>}
            {list('Added', diff.added.map(e => `${e.name} (${e.kind})`))}
            {list('Removed', diff.removed.map(e => `${e.name} (${e.kind})`))}
            {list('Changed', diff.changed.map(e => `${e.name} (${e.kind}): ${e.changes.join(', ')}`))}
            {list('Links changed', diff.changedRels.map(r => `${r.source} ${ontologyLabel(useModelStore.getState().model?.registries, r.type)} ${r.target}: ${r.changes.join(', ')}`))}
            {list('Links added', diff.addedRels.map(r => `${r.source} ${ontologyLabel(useModelStore.getState().model?.registries, r.type)} ${r.target}`))}
            {list('Links removed', diff.removedRels.map(r => `${r.source} ${ontologyLabel(useModelStore.getState().model?.registries, r.type)} ${r.target}`))}
            {hidden > 0 && <p style={{ fontSize: FONT.xs, color: COLOR.muted }}>{hidden} change(s) are outside this role's viewpoints.</p>}
        </div>
    );
}

function CreateRelease({ rows, features, onDone }: { rows: ReleaseRecordRow[]; features: { id: string; label: string }[]; onDone: () => void }) {
    const model = useModelStore(s => s.model)!;
    const kinds = useMemo(() => indexKinds(model.registries?.kinds ?? []), [model]);
    const items = useMemo(() => Object.values(model.elements).filter(e => e.isDefinition && !kindConformsTo(e.kind, 'ReleaseRecord', kinds))
        .sort((a, b) => a.name.localeCompare(b.name)), [model, kinds]);
    const statuses = model.enumerations?.find(e => e.name === 'ElementStatusKind')?.literals ?? STATUS_FALLBACK;
    const [form, setForm] = useState({ name: '', label: '', itemId: '', partNumber: '', revision: '', softwareVersion: '', codeTag: '', status: 'draft', modelCommit: '' });
    const [picked, setPicked] = useState<{ contains: string[]; implements: string[]; features: string[]; verifiedBy: string[] }>({ contains: [], implements: [], features: [], verifiedBy: [] });
    // What verifies the release is inferred from the item's requirements, not picked from every case.
    const inferred = useMemo(
        () => (form.itemId
            ? inferVerification(model, form.itemId, kind => kindConformsTo(kind, 'Requirement', kinds), kind => kindConformsTo(kind, 'VerificationCase', kinds))
            : null),
        [model, kinds, form.itemId]);
    const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
    const [showCases, setShowCases] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const itemFile = model.elements[form.itemId]?.file;
    const file = defaultReleaseFile({ recordFiles: rows.map(r => model.elements[r.id]?.file ?? ''), itemFile });
    const toggle = (key: keyof typeof picked, id: string) =>
        setPicked(p => ({ ...p, [key]: p[key].includes(id) ? p[key].filter(x => x !== id) : [...p[key], id] }));
    const set = (key: keyof typeof form) => (event: { target: { value: string } }) => {
        setForm(f => ({ ...f, [key]: event.target.value }));
        if (key === 'itemId') setExcluded(new Set());
    };
    const input = { fontSize: FONT.sm, padding: '3px 6px', border: `1px solid ${COLOR.border}`, borderRadius: 6, width: 220 };
    const field = (name: string, control: JSX.Element) => <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: FONT.sm, margin: '4px 0' }}><span style={{ width: 130, color: COLOR.muted }}>{name}</span>{control}</label>;
    const checks = (title: string, key: keyof typeof picked, options: { id: string; label: string }[]) => options.length === 0 ? null : (
        <div style={{ margin: '6px 0' }}>
            <div style={{ fontSize: FONT.xs, color: COLOR.muted, fontWeight: 600 }}>{title}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                {options.map(o => <label key={o.id} style={{ fontSize: FONT.sm }}><input type="checkbox" checked={picked[key].includes(o.id)} onChange={() => toggle(key, o.id)} /> {o.label}</label>)}
            </div>
        </div>
    );
    const submit = async () => {
        setBusy(true);
        setMessage(null);
        try {
            const result = await requestReleaseCreate({
                name: form.name.trim(), label: form.label.trim() || undefined, itemId: form.itemId, partNumber: form.partNumber.trim(), revision: form.revision.trim(),
                softwareVersion: form.softwareVersion.trim() || undefined, codeTag: form.codeTag.trim() || undefined, status: form.status,
                modelCommit: form.modelCommit.trim() || undefined, ...picked,
                verifiedBy: (inferred?.caseIds ?? []).filter(id => !excluded.has(id)), file,
            });
            if (result.success) onDone();
            else setMessage(result.error ?? 'The release could not be written.');
        } catch (error) {
            setMessage(error instanceof Error ? error.message : String(error));
        } finally {
            setBusy(false);
        }
    };
    return (
        <div data-testid="create-release-form" style={{ border: `1px solid ${COLOR.border}`, borderRadius: 8, padding: '12px 16px', margin: '12px 0', maxWidth: 760 }}>
            <strong>Create a release</strong>
            {field('Item', <select data-testid="release-item" value={form.itemId} onChange={set('itemId')} style={input}><option value="">Choose the item…</option>{items.map(i => <option key={i.id} value={i.id}>{i.name} ({i.kind})</option>)}</select>)}
            {field('Name', <input data-testid="release-name" value={form.name} onChange={set('name')} placeholder="relPumpD" style={input} />)}
            {field('Label', <input value={form.label} onChange={set('label')} placeholder="Pump rev D" style={input} />)}
            {field('Part number', <input data-testid="release-pn" value={form.partNumber} onChange={set('partNumber')} style={input} />)}
            {field('Revision', <input data-testid="release-revision" value={form.revision} onChange={set('revision')} style={input} />)}
            {field('Software version', <input value={form.softwareVersion} onChange={set('softwareVersion')} placeholder="software only" style={input} />)}
            {field('Code tag', <input value={form.codeTag} onChange={set('codeTag')} placeholder="software only" style={input} />)}
            {field('Status', <select value={form.status} onChange={set('status')} style={input}>{statuses.map(s => <option key={s} value={s}>{s}</option>)}</select>)}
            {field('Commit', <input value={form.modelCommit} onChange={set('modelCommit')} placeholder="HEAD (refused if the tree has uncommitted changes)" style={input} />)}
            {checks('Features it selects', 'features', features)}
            {checks('Releases it contains', 'contains', rows.map(r => ({ id: r.id, label: r.label })))}
            {checks('Interface releases it implements', 'implements', rows.map(r => ({ id: r.id, label: r.label })))}
            {inferred && (
                <div data-testid="release-verified-by" style={{ margin: '8px 0', padding: '8px 10px', borderRadius: 6, background: COLOR.surfaceAlt, fontSize: FONT.sm }}>
                    <div style={{ fontSize: FONT.xs, color: COLOR.muted, fontWeight: 600 }}>Verified by</div>
                    {!inferred.known ? (
                        <div style={{ color: COLOR.muted }}>Cannot be inferred: this item is not a system or system of systems whose requirements the model knows.</div>
                    ) : (
                        <>
                            <div>
                                <strong>{inferred.caseIds.length - excluded.size}</strong> verification case{inferred.caseIds.length - excluded.size === 1 ? '' : 's'}, from the {inferred.requirementCount.toLocaleString()} requirement{inferred.requirementCount === 1 ? '' : 's'} this item carries.
                                {inferred.uncoveredRequirementIds.length > 0 && (
                                    <span style={{ color: '#B45309' }}> {inferred.uncoveredRequirementIds.length.toLocaleString()} requirement{inferred.uncoveredRequirementIds.length === 1 ? ' has' : 's have'} no verification case.</span>
                                )}
                            </div>
                            {inferred.caseIds.length > 0 && (
                                <button type="button" onClick={() => setShowCases(open => !open)} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: COLOR.accentDark, fontSize: FONT.xs, fontWeight: 600 }}>
                                    {showCases ? 'Hide the cases' : 'Show the cases, to leave one out'}
                                </button>
                            )}
                            {showCases && (
                                <ul style={{ margin: '4px 0 0', padding: 0, listStyle: 'none', maxHeight: 160, overflow: 'auto' }}>
                                    {inferred.caseIds.map(id => (
                                        <li key={id}><label style={{ fontSize: FONT.xs }}>
                                            <input type="checkbox" checked={!excluded.has(id)} onChange={() => setExcluded(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; })} /> {model.elements[id]?.name ?? id}
                                        </label></li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}
                </div>
            )}
            <div style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '8px 0' }}>Written to {file}: never into a system folder, which is checked out at the commit this record pins.</div>
            <button style={{ fontSize: FONT.sm, padding: '4px 14px', borderRadius: 6, border: 'none', background: COLOR.primary, color: '#fff', cursor: 'pointer' }}
                data-testid="release-submit" disabled={busy || !form.itemId || !form.name || !form.partNumber || !form.revision} onClick={submit}>
                {busy ? 'Writing…' : 'Create'}
            </button>
            {message && <p data-testid="release-create-error" style={{ fontSize: FONT.xs, color: '#B42318', whiteSpace: 'pre-wrap' }}>{message}</p>}
        </div>
    );
}
