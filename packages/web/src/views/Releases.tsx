// ─── Releases ────────────────────────────────────────────────────────────────────
//
// Choose a system, then a release: its documents (ReleaseDocuments.tsx) and the SOUP it contains (ReleaseSoup.tsx).
// Released versions are shown, and are only read. A release is created, given its documents and released under
// "In preparation". A release can also be opened as a pinned read-only view and compared with the one before it.
// Below, when the model says so: the features each release selects, and the markets a feature is offered in, read
// from the regulated devices: a device covers releases, and a release selects features.
// ─────────────────────────────────────────────────────────────────────────────

import { inferVerification } from '../lib/release-verification';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { defaultReleaseFile, indexKinds, kindConformsTo, type ModelDiffSummary } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { ShownSystem } from '../components/ShownSystem';
import { PageFrame } from '../components/ui/PageFrame';
import { requestReleaseCreate, requestReleaseDiff, sendElementUpdate, sendVersionOpen } from '../store/ws-client';
import { isReleased, releaseRecords, systemReleases, type ReleaseRecordRow, type SystemReleases } from '../lib/releases-view';
import { soupItems, soupOfRelease } from '../lib/soup-view';
import { ReleaseDocuments } from './ReleaseDocuments';
import { ReleaseSoup } from './ReleaseSoup';
import { Segmented } from '../components/ui/Controls';
import { SystemSelect, type SystemSelectLine } from '../components/ui/SystemSelect';
import { useSystemChoices } from '../store/system-choices';
import { variabilityView } from '../lib/variability-view';
import { diffForRole } from '../lib/release-diff-view';
import { featuresByMarket, regulatedDevices } from '../lib/devices-view';
import './design-history.css';
import { COLOR, FONT } from '../styles/tokens';
import { ontologyLabel } from '../lib/ontology-labels';

const STATUS_FALLBACK = ['proposed', 'draft', 'inReview', 'approved', 'released', 'deprecated', 'retired'];

type ReleaseTab = 'documents' | 'soup';
const TABS: readonly { value: ReleaseTab; label: string }[] = [{ value: 'documents', label: 'Documents' }, { value: 'soup', label: 'SOUP' }];
type Stage = 'released' | 'preparation';
const STAGES: readonly { value: Stage; label: string }[] = [{ value: 'released', label: 'Released' }, { value: 'preparation', label: 'In preparation' }];
const option = (record: ReleaseRecordRow) => [record.label, record.revision && `revision ${record.revision}`, record.status !== 'released' && (record.status || 'no status')].filter(Boolean).join(' · ');

export function Releases() {
    const model = useModelStore(s => s.model);
    const validation = useModelStore(s => s.validation);
    const workspace = useModelStore(s => s.workspace);
    const role = useModelStore(s => s.role);
    const roleViews = useModelStore(s => s.methodology?.roleViews);
    const pinned = useModelStore(s => s.pinned);
    const connected = useModelStore(s => s.connected);
    const rows = useMemo(() => (model ? releaseRecords(model, validation, null) : []), [model, validation]);
    const systems = useMemo(() => (model ? systemReleases(model, rows) : []), [model, rows]);
    const workspaces = useSystemChoices({ groups: false });
    const features = useMemo(() => (model ? variabilityView(model, validation, workspace).features : []), [model, validation, workspace]);
    const soup = useMemo(() => (model ? soupItems(model, validation) : []), [model, validation]);
    const devices = useMemo(() => (model ? regulatedDevices(model, workspace) : []), [model, workspace]);
    const [searchParams] = useSearchParams();
    const [diff, setDiff] = useState<{ title: string; summary?: ModelDiffSummary; error?: string; busy?: boolean } | null>(null);
    const [creating, setCreating] = useState(() => searchParams.get('create') === '1');
    const [systemId, setSystemId] = useState<string | null>(() => searchParams.get('system'));
    const [stage, setStage] = useState<Stage>('released');
    /** A release by id, or by the name it was just written under, before the model has it. */
    const [chosen, setChosen] = useState<string | null>(null);
    const [written, setWritten] = useState<string | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [releasing, setReleasing] = useState(false);
    const [tab, setTab] = useState<ReleaseTab>('documents');
    if (!model) return <div style={{ padding: 40, color: COLOR.muted }}>Loading the model…</div>;

    const label = (id: string) => model.elements[id]?.name || id.slice(id.lastIndexOf('::') + 2);
    const names = (ids: string[]) => ids.map(label).join(', ');
    // Every system of the model, as it nests them (a virtual system groups systems and has no release), then any other item (a component) that has releases of its own.
    const named = systems.filter(s => s.systemId !== '');
    const choices: SystemSelectLine[] = [
        ...workspaces,
        ...named.filter(s => !workspaces.some(line => line.value === s.systemId)).map(s => ({ key: s.systemId, value: s.systemId, label: s.systemName, depth: 0 })),
    ];
    // The system working on, until one is chosen here; with neither, the first that has a release.
    const shownId = [systemId, workspace, named.find(s => s.released.length + s.inPreparation.length > 0)?.systemId, choices[0]?.value]
        .find((id): id is string => !!id && choices.some(line => line.value === id));
    const system: SystemReleases | undefined = shownId === undefined ? undefined
        : named.find(s => s.systemId === shownId) ?? { systemId: shownId, systemName: label(shownId), released: [], inPreparation: [] };
    const unnamed = rows.filter(row => !row.item);
    const records = system ? (stage === 'released' ? system.released : system.inPreparation) : [];
    const wanted = records.find(r => r.id === chosen || r.id.endsWith(`::${chosen}`));
    const selected = wanted ?? records[0];
    const byId = new Map(rows.map(r => [r.id, r]));
    const show = (next: Partial<{ system: string; stage: Stage; release: string }>) => {
        if (next.system !== undefined) setSystemId(next.system);
        if (next.stage) setStage(next.stage);
        setChosen(next.release ?? null); setWritten(null); setProblem(null); setDiff(null);
    };
    const pin = (id: string) => {
        const other = byId.get(id);
        return `${other?.label ?? label(id)}${other?.revision ? ` rev ${other.revision}` : ''}${other?.modelCommit ? ` @ ${other.modelCommit.slice(0, 7)}` : ''}`;
    };

    const release = async (record: ReleaseRecordRow) => {
        setProblem(null); setReleasing(true);
        const element = model.elements[record.id];
        const status = element.attributes?.status ?? '';
        const literal = `${status.includes('::') ? status.slice(0, status.lastIndexOf('::') + 2) : 'ElementStatusKind::'}released`;
        try {
            const result = await sendElementUpdate({ ...element, attributes: { ...element.attributes, status: literal } }, element);
            if (!result.success) setProblem(result.error ?? 'The release could not be written.');
            else { show({ stage: 'released', release: record.id }); setWritten(record.label); }
        } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); } finally { setReleasing(false); }
    };

    const market = featuresByMarket(devices, id => byId.get(id)?.features ?? []);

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
        <PageFrame title="Releases" about="The documents of each release of a system, and the SOUP it contains." tools={!pinned && <button type="button" className="ui-pill" data-testid="create-release" disabled={!connected} onClick={() => setCreating(c => !c)}>{creating ? 'Close' : 'Create a release'}</button>}><div data-testid="releases">
            <ShownSystem id={system?.systemId ?? null} />
            {creating && !pinned && <CreateRelease rows={rows} choices={choices} systemId={system?.systemId} features={features.map(f => ({ id: f.id, label: f.label }))}
                onDone={made => { setCreating(false); show({ system: made.itemId, stage: made.released ? 'released' : 'preparation', release: made.name }); setWritten(made.label); }} />}

            {!system && <p className="dh-muted">The model has no system yet. A release is made of a system, so add one first.</p>}
            {unnamed.length > 0 && <p className="dh-problem" data-testid="unnamed-releases">{unnamed.length === 1 ? 'One release does' : `${unnamed.length} releases do`} not say which system {unnamed.length === 1 ? 'it is' : 'they are'} of, so no system lists {unnamed.length === 1 ? 'it' : 'them'}: {unnamed.map(row => row.label).join(', ')}.</p>}
            {system && (
                <div className="dh-choose">
                    <label><span>System</span><SystemSelect label="System" choices={choices} value={system.systemId} onChange={id => show({ system: id })} /></label>
                    <label><span>Release</span>
                        <select data-testid="choose-release" value={selected?.id ?? ''} disabled={records.length === 0} onChange={e => show({ release: e.target.value })}>
                            {records.length === 0 && <option value="">None</option>}
                            {records.map(r => <option key={r.id} value={r.id}>{option(r)}</option>)}
                        </select>
                    </label>
                    <Segmented label="Which releases" options={STAGES} value={stage} onChange={next => show({ stage: next })} />
                </div>
            )}
            {written && !wanted && <p className="dh-muted" role="status">{written} is written. It is shown here when the model has been rebuilt.</p>}
            {system && !selected && (
                <p className="dh-muted" data-testid="no-release">
                    {stage === 'released'
                        ? <>{system.systemName} has no released version yet.{system.inPreparation.length > 0 && <> {system.inPreparation.length} {system.inPreparation.length === 1 ? 'is' : 'are'} <button type="button" className="dh-link" onClick={() => show({ stage: 'preparation' })}>in preparation</button>.</>}</>
                        : <>No release of {system.systemName} is in preparation.{!pinned && ' Create a release to start one.'}</>}
                </p>
            )}
            {system && selected && (
                <section className="dh-release" data-testid="release-history" aria-label={`Design history of ${selected.label}`}>
                    <div className="dh-bar dh-bar--title">
                        <h3>{selected.label}{selected.findings.length > 0 && <span className="dh-finding" title={selected.findings.map(f => `${f.ruleId} ${f.description}`).join('\n')}> ●</span>}</h3>
                        {!pinned && selected.modelCommit && <button type="button" className="dh-button" data-testid="open-release" title="Show the model as it was at this release, read-only" onClick={() => sendVersionOpen({ release: selected.id })}>Open the model</button>}
                        {!pinned && selected.modelCommit && <button type="button" className="dh-button" data-testid="release-changes" onClick={() => compare(selected, 'previous')}>Changes</button>}
                        {!pinned && !isReleased(selected) && <button type="button" className="dh-button" data-testid="mark-released" disabled={!connected || releasing || !selected.modelCommit}
                            title={selected.modelCommit ? 'Its documents can then only be read' : 'A release names the commit it was made from, and this one names none yet'} onClick={() => release(selected)}>{releasing ? 'Writing…' : 'Mark as released'}</button>}
                    </div>
                    <p className="dh-muted" data-testid="release-facts">{[system.systemName, selected.partNumber, selected.revision && `revision ${selected.revision}`, selected.softwareVersion && `software ${selected.softwareVersion}`, selected.codeTag, selected.status || 'no status', selected.modelCommit ? `commit ${selected.modelCommit.slice(0, 7)}` : 'no commit yet'].filter(Boolean).join(' · ')}</p>
                    {([['Made of', selected.contains.map(pin).join('; ')], ['Features', names(selected.features)], ['Implements', names(selected.implements)], ['Verified by', names(selected.verifiedBy)]] as const)
                        .filter(([, value]) => value).map(([title, value]) => <p key={title} className="dh-muted" data-testid="release-fact">{title}: {value}</p>)}
                    {problem && <p className="dh-problem" data-testid="release-problem">{problem}</p>}
                    <Segmented label="What to show of this release" options={TABS} value={tab} onChange={setTab} />
                    {tab === 'documents' && <ReleaseDocuments record={selected} editable={!isReleased(selected)} />}
                    {tab === 'soup' && <ReleaseSoup rows={soupOfRelease(model, soup, selected.id, selected.item?.id)} />}
                </section>
            )}

            {diff && (
                <div data-testid="release-diff" style={{ border: `1px solid ${COLOR.border}`, borderRadius: 8, padding: '12px 16px', margin: '12px 0', maxWidth: 900 }}>
                    <strong>{diff.title}</strong> <button style={button} onClick={() => setDiff(null)}>Close</button>
                    {diff.busy && <p style={{ fontSize: FONT.sm, color: COLOR.muted }}>Building both releases…</p>}
                    {diff.error && <p data-testid="release-diff-error" style={{ fontSize: FONT.sm, color: '#B42318' }}>{diff.error}</p>}
                    {diff.summary && <DiffBody diff={diffForRole(diff.summary, model, role, roleViews)} />}
                </div>
            )}

            {records.some(r => r.features.length > 0) && <>
                <h2 style={section}>Features by release</h2>
                <table data-testid="feature-matrix" style={{ borderCollapse: 'collapse', maxWidth: 1100 }}>
                    <thead><tr><th style={head}>Feature</th>{records.map(r => <th key={r.id} style={head}>{r.label}</th>)}</tr></thead>
                    <tbody>
                        {features.map(feature => (
                            <tr key={feature.id}>
                                <td style={cell}>{feature.label}</td>
                                {records.map(r => <td key={r.id} style={{ ...cell, textAlign: 'center' }}>{r.features.includes(feature.id) ? '✓' : ''}</td>)}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </>}
            {devices.length > 0 && features.length > 0 && <>
                <h2 style={section}>Features by market</h2>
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
                <p style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 18 }}>
                    A feature is offered in a market when a regulated device of that jurisdiction covers a release that selects it.
                </p>
            </>}
        </div></PageFrame>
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

function CreateRelease({ rows, choices, systemId, features, onDone }: {
    rows: ReleaseRecordRow[]; choices: readonly SystemSelectLine[]; /** The system shown, offered first. */ systemId?: string; features: { id: string; label: string }[];
    onDone: (made: { name: string; label: string; itemId: string; released: boolean }) => void;
}) {
    const model = useModelStore(s => s.model)!;
    const kinds = useMemo(() => indexKinds(model.registries?.kinds ?? []), [model]);
    const statuses = model.enumerations?.find(e => e.name === 'ElementStatusKind')?.literals ?? STATUS_FALLBACK;
    const [form, setForm] = useState({ name: '', label: '', itemId: systemId ?? '', partNumber: '', revision: '', softwareVersion: '', codeTag: '', status: 'draft', modelCommit: '' });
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
    const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm(f => ({ ...f, [key]: event.target.value }));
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
            if (result.success) onDone({ name: form.name.trim(), label: form.label.trim() || form.name.trim(), itemId: form.itemId, released: form.status === 'released' });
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
            {field('System', <SystemSelect label="System of the release" choices={choices} value={form.itemId} onChange={itemId => { setForm(f => ({ ...f, itemId })); setExcluded(new Set()); }} style={{ ...input, width: 320, background: COLOR.surface }} />)}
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
