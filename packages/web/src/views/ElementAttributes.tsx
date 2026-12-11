// ─── The element page's Attributes tab ───────────────────────────────────────
//
// Every attribute the element's kind declares or inherits, from the ontology
// (`kindAttributes`), each entered the way its type says (AttributeField),
// required or optional by its multiplicity, with the kind's doc as help and the
// rule findings that read it shown on it. A change is previewed first ("Your
// change": the diff and the compiler's verdict) and saved only when the
// compiler accepts it. Nothing here names a kind.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { kindAttributes, type MemoElement, type MemoModelDTO, type OfferedAttribute, type Violation } from '@memoarchitect/tools/browser';
import { AttributeField } from '../components/element-profile/AttributeField';
import { WritePreviewBlock } from '../components/WritePreviewBlock';
import { previewElementUpdate, type PreviewAnswer } from '../lib/write-preview';
import { confirmDefinitionChange } from '../lib/definition-change';
import { ontologyLabel } from '../lib/ontology-labels';
import { useModelStore } from '../store/model-store';
import { COLOR, FONT } from '../styles/tokens';

const PREVIEW_DELAY_MS = 400;

/** Values the page shows in Identity, or the builder derives: never offered as attributes of the kind. */
const IDENTITY_KEYS = new Set(['label', 'usageType', 'elementPackage']);

/** `responseTime` → `Response time`, the way a label reads; the SysML name stays in the tooltip. */
const humanize = (name: string) => {
    const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
};

const pill = { fontSize: 10, fontWeight: 600, padding: '0 7px', borderRadius: 999, border: '1px solid', lineHeight: '17px', whiteSpace: 'nowrap' } as const;
const tile = { display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 10, border: `1px solid ${COLOR.borderLight}`, background: COLOR.surface, minWidth: 0 } as const;
const tileLabel = { fontSize: 10, fontWeight: 650, letterSpacing: '0.05em', textTransform: 'uppercase', color: COLOR.muted } as const;
const group = { border: `1px solid ${COLOR.borderLight}`, borderRadius: 12, overflow: 'hidden', background: COLOR.surface } as const;
const groupHeader = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', fontSize: FONT.sm, fontWeight: 650, color: COLOR.primary, background: '#FAFCFD' } as const;
const count = { fontSize: 11, fontWeight: 600, color: COLOR.muted, background: COLOR.surfaceAlt, borderRadius: 999, padding: '1px 8px' } as const;

const button = { padding: '5px 12px', borderRadius: 8, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.primary, fontSize: FONT.sm, cursor: 'pointer' } as const;

export function ElementAttributes({ element, model, writable, violations }: {
    element: MemoElement; model: MemoModelDTO; writable: boolean; violations: readonly Violation[];
}) {
    const offered = useMemo(() => kindAttributes(model.registries?.kinds ?? [], element.kind), [model.registries?.kinds, element.kind]);
    const [draft, setDraft] = useState<Record<string, string>>({});
    const [label, setLabel] = useState<string>();
    const [answer, setAnswer] = useState<PreviewAnswer>();
    const [checking, setChecking] = useState(false);
    const [saving, setSaving] = useState(false);
    const generation = useRef(0);
    const changed = Object.keys(draft).length > 0 || (label !== undefined && label !== element.name);

    // A new element, or the same one after a save, starts with no change.
    useEffect(() => { setDraft({}); setLabel(undefined); setAnswer(undefined); }, [element.id]);

    useEffect(() => {
        // While a save is in flight the model changes under the draft; a preview then would quote a stale source.
        if (saving) return;
        if (!changed) { setAnswer(undefined); setChecking(false); return; }
        const mine = ++generation.current;
        setChecking(true);
        const timer = setTimeout(() => {
            void previewElementUpdate(element, { attributes: draft, ...(label !== undefined ? { name: label } : {}) }).then(result => {
                if (generation.current !== mine) return;
                setAnswer(result);
                setChecking(false);
            });
        }, PREVIEW_DELAY_MS);
        return () => clearTimeout(timer);
    }, [draft, label, changed, element, saving]);

    const save = async () => {
        if (!(await confirmDefinitionChange(model, element.id, Object.keys(draft)))) return;
        setSaving(true);
        const store = useModelStore.getState();
        if (label !== undefined && label !== element.name) store.updateElementField(element.id, 'name', label);
        for (const [key, value] of Object.entries(draft)) store.updateElementAttribute(element.id, key, value);
        await store.applyEdit(element.id);
        setSaving(false);
        if (!useModelStore.getState().elementSave) { setDraft({}); setLabel(undefined); }
    };

    const valueOf = (name: string) => draft[name] ?? element.attributes[name] ?? '';
    const findingsOn = (name: string) => violations.filter(violation => violation.attributes?.includes(name));
    const own = offered.filter(item => item.declaredBy === element.kind);
    const inherited = new Map<string, OfferedAttribute[]>();
    for (const item of offered) if (item.declaredBy !== element.kind) inherited.set(item.declaredBy, [...(inherited.get(item.declaredBy) ?? []), item]);
    const declared = new Set(offered.map(item => item.attribute.name));
    const others = Object.entries(element.attributes).filter(([key]) => !declared.has(key) && !IDENTITY_KEYS.has(key));
    const enumerations = model.enumerations;
    const unitTable = model.registries?.unitTable;
    const kindLabel = ontologyLabel(model.registries, element.kind);

    const row = (item: OfferedAttribute) => {
        const { attribute } = item;
        const value = valueOf(attribute.name);
        const findings = findingsOn(attribute.name);
        const several = attribute.multiplicity.upper === null || (attribute.multiplicity.upper ?? 1) > 1;
        const need = item.required ? (value ? 'required' : 'required · not set') : 'optional';
        const needLook = item.required && !value ? { color: '#B42318', background: '#FEF3F2', border: '#FECDCA' }
            : item.required ? { color: '#067647', background: '#ECFDF3', border: '#ABEFC6' }
                : { color: COLOR.muted, background: COLOR.surfaceAlt, border: COLOR.borderLight };
        return <div key={attribute.name} data-attribute={attribute.name} style={{
            display: 'grid', gridTemplateColumns: 'minmax(160px, 28%) minmax(0, 1fr)', gap: 16, padding: '10px 14px', alignItems: 'start',
            borderTop: `1px solid ${COLOR.borderLight}`, background: findings.length ? '#FFFCF5' : undefined,
        }}>
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ color: COLOR.primary, fontSize: FONT.sm, fontWeight: 600, overflowWrap: 'anywhere' }} title={attribute.doc}>{humanize(attribute.name)}</span>
                <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    <span style={{ ...pill, color: needLook.color, background: needLook.background, borderColor: needLook.border }}>{need}</span>
                    {several && <span style={{ ...pill, color: COLOR.muted, background: COLOR.surfaceAlt, borderColor: COLOR.borderLight }}>several</span>}
                </span>
            </div>
            <div style={{ minWidth: 0 }}>
                <AttributeField name={attribute.name} attribute={attribute} value={value} enumerations={enumerations} unitTable={unitTable}
                    disabled={!writable || saving} onChange={next => setDraft(current => {
                        const updated = { ...current };
                        if (next === (element.attributes[attribute.name] ?? '')) delete updated[attribute.name]; else updated[attribute.name] = next;
                        return updated;
                    })} />
                {attribute.doc && <div style={{ color: COLOR.muted, fontSize: 11, marginTop: 4, lineHeight: 1.45 }}>{attribute.doc}</div>}
                {findings.map(finding => <div key={finding.ruleId} role="note" style={{
                    display: 'flex', gap: 6, alignItems: 'baseline', marginTop: 6, padding: '4px 8px', borderRadius: 6, fontSize: 11, lineHeight: 1.45,
                    color: finding.severity === 'error' ? '#B42318' : '#A35B00', background: finding.severity === 'error' ? '#FEF3F2' : '#FFFAEB',
                }}>
                    <span className="font-mono" style={{ fontWeight: 600, flexShrink: 0 }}>{finding.ruleId}</span><span>{finding.description}</span></div>)}
            </div>
        </div>;
    };

    const filled = (items: OfferedAttribute[]) => items.filter(item => valueOf(item.attribute.name)).length;
    // A group opens by itself when it has something to read or to do: a value, a finding, or a required value not set.
    const flagged = (items: OfferedAttribute[]) => items.some(item =>
        findingsOn(item.attribute.name).length > 0 || (item.required && !valueOf(item.attribute.name)));

    return <div aria-label="Attributes" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <section aria-label="Identity" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <label htmlFor="element-label" style={{ ...tile, gridColumn: '1 / -1' }}>
                <span style={tileLabel}>Label</span>
                <input id="element-label" disabled={!writable || saving} value={label ?? element.name} onChange={event => setLabel(event.target.value)}
                    style={{ width: '100%', fontSize: FONT.md, fontWeight: 600, color: COLOR.primary, padding: '6px 10px', border: `1px solid ${COLOR.border}`, borderRadius: 8, background: writable ? COLOR.surface : COLOR.surfaceAlt }} />
            </label>
            <div style={tile}>
                <span style={tileLabel}>SysML name</span>
                <code style={{ fontSize: FONT.sm, color: COLOR.primary, overflowWrap: 'anywhere' }}>{element.shortName ?? element.id.split('::').pop()}</code>
            </div>
            <div style={tile}>
                <span style={tileLabel}>Kind</span>
                <span style={{ fontSize: FONT.sm, color: COLOR.primary, fontWeight: 600 }}>{kindLabel}</span>
            </div>
            <div style={tile}>
                <span style={tileLabel}>Filled</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: FONT.sm, color: COLOR.primary, fontWeight: 600 }}>{filled(offered)} of {offered.length}</span>
                    <span aria-hidden style={{ flex: 1, height: 6, borderRadius: 999, background: COLOR.surfaceAlt, overflow: 'hidden' }}>
                        <span style={{ display: 'block', height: '100%', width: `${offered.length ? (filled(offered) / offered.length) * 100 : 0}%`, background: '#2DD4A8' }} />
                    </span>
                </span>
            </div>
        </section>

        <section style={group}>
            <header style={groupHeader}>
                <span>{kindLabel}</span><span style={{ color: COLOR.faint, fontWeight: 400 }}>the kind declares</span>
                <span style={{ ...count, marginLeft: 'auto' }}>{own.length}</span>
            </header>
            {own.length ? own.map(row) : <p style={{ color: COLOR.faint, fontSize: FONT.sm, margin: 0, padding: '10px 14px', borderTop: `1px solid ${COLOR.borderLight}` }}>The kind declares none of its own.</p>}
        </section>

        {[...inherited].map(([kind, items]) => <details key={kind} style={group} open={filled(items) > 0 || flagged(items) || undefined}>
            <summary style={{ ...groupHeader, cursor: 'pointer', listStyle: 'none' }}>
                <span aria-hidden style={{ color: COLOR.faint, fontSize: 10 }}>▸</span>
                <span>+ {items.length} inherited from {ontologyLabel(model.registries, kind)}</span>
                <span style={{ ...count, marginLeft: 'auto' }}>{filled(items)} set</span>
            </summary>
            {items.map(row)}
        </details>)}

        {others.length > 0 && <details style={group}>
            <summary style={{ ...groupHeader, cursor: 'pointer', listStyle: 'none' }}>
                <span aria-hidden style={{ color: COLOR.faint, fontSize: 10 }}>▸</span>
                <span>{others.length} other {others.length === 1 ? 'value' : 'values'} the kind does not declare</span>
            </summary>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8, padding: '10px 14px', borderTop: `1px solid ${COLOR.borderLight}` }}>
                {others.map(([key, value]) => <div key={key} style={{ ...tile, background: COLOR.surfaceAlt }}>
                    <span style={tileLabel}>{humanize(key)}</span>
                    <code style={{ fontSize: 12, color: COLOR.primary, overflowWrap: 'anywhere' }}>{value}</code>
                </div>)}
            </div>
        </details>}
        {changed && <WritePreviewBlock answer={answer} checking={checking}>
            <button type="button" style={{ ...button, background: COLOR.primary, color: '#fff', border: 0 }} disabled={saving || checking || !(answer?.success && answer.preview?.accepted)} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" style={button} disabled={saving} onClick={() => { setDraft({}); setLabel(undefined); }}>Discard</button>
        </WritePreviewBlock>}
    </div>;
}
