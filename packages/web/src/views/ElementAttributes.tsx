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
        return <div key={attribute.name} data-attribute={attribute.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 30%) minmax(0, 1fr)', gap: 14, padding: '7px 0', borderBottom: `1px solid ${COLOR.borderLight}` }}>
            <div style={{ minWidth: 0 }}>
                <div style={{ color: COLOR.secondary, fontSize: FONT.sm, fontWeight: 600 }} title={attribute.doc}>{attribute.name}</div>
                <div style={{ color: COLOR.faint, fontSize: 11 }}>{item.required ? (value ? 'required' : 'required · not set') : 'optional'}
                    {attribute.multiplicity.upper === null || (attribute.multiplicity.upper ?? 1) > 1 ? ' · several' : ''}</div>
            </div>
            <div style={{ minWidth: 0 }}>
                <AttributeField name={attribute.name} attribute={attribute} value={value} enumerations={enumerations} unitTable={unitTable}
                    disabled={!writable || saving} onChange={next => setDraft(current => {
                        const updated = { ...current };
                        if (next === (element.attributes[attribute.name] ?? '')) delete updated[attribute.name]; else updated[attribute.name] = next;
                        return updated;
                    })} />
                {attribute.doc && <div style={{ color: COLOR.muted, fontSize: 11, marginTop: 2 }}>{attribute.doc}</div>}
                {findings.map(finding => <div key={finding.ruleId} role="note" style={{ color: finding.severity === 'error' ? '#B42318' : '#A35B00', fontSize: 11, marginTop: 2 }}>
                    {finding.ruleId}: {finding.description}</div>)}
            </div>
        </div>;
    };

    return <div aria-label="Attributes">
        <section style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: FONT.sm, color: COLOR.primary, margin: '0 0 6px' }}>Identity</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 30%) minmax(0, 1fr)', gap: 14, alignItems: 'center', padding: '4px 0' }}>
                <label htmlFor="element-label" style={{ color: COLOR.secondary, fontSize: FONT.sm, fontWeight: 600 }}>Label</label>
                <input id="element-label" disabled={!writable || saving} value={label ?? element.name} onChange={event => setLabel(event.target.value)}
                    style={{ width: '100%', fontSize: FONT.sm, padding: '4px 6px', border: `1px solid ${COLOR.border}`, borderRadius: 6 }} />
                <span style={{ color: COLOR.secondary, fontSize: FONT.sm, fontWeight: 600 }}>SysML name</span>
                <code style={{ fontSize: FONT.sm, color: COLOR.primary }}>{element.shortName ?? element.id.split('::').pop()}</code>
            </div>
        </section>
        <section>
            <h3 style={{ fontSize: FONT.sm, color: COLOR.primary, margin: '0 0 6px' }}>{kindLabel} attributes <span style={{ color: COLOR.faint, fontWeight: 400 }}>the kind declares</span></h3>
            {own.length ? own.map(row) : <p style={{ color: COLOR.faint, fontSize: FONT.sm, margin: 0 }}>The kind declares none of its own.</p>}
        </section>
        {[...inherited].map(([kind, items]) => <details key={kind} style={{ marginTop: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: FONT.sm, color: COLOR.secondary }}>+ {items.length} inherited from {ontologyLabel(model.registries, kind)}</summary>
            {items.map(row)}
        </details>)}
        {others.length > 0 && <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: FONT.sm, color: COLOR.secondary }}>{others.length} other {others.length === 1 ? 'value' : 'values'} the kind does not declare</summary>
            {others.map(([key, value]) => <div key={key} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 30%) minmax(0, 1fr)', gap: 14, padding: '5px 0', fontSize: FONT.sm }}>
                <span style={{ color: COLOR.secondary }}>{key}</span><code style={{ color: COLOR.primary, overflowWrap: 'anywhere' }}>{value}</code></div>)}
        </details>}
        {changed && <WritePreviewBlock answer={answer} checking={checking}>
            <button type="button" style={{ ...button, background: COLOR.primary, color: '#fff', border: 0 }} disabled={saving || checking || !(answer?.success && answer.preview?.accepted)} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" style={button} disabled={saving} onClick={() => { setDraft({}); setLabel(undefined); }}>Discard</button>
        </WritePreviewBlock>}
    </div>;
}
