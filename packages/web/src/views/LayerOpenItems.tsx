// ─── A layer's open items, each with its fix ─────────────────────────────────
//
// The findings of the rules the layer lists (`layerOpenItems`: the rules its
// steps name, and the others whose subject is of its kinds), in the chosen
// system. Each offers the fix its rule names (`OpenItemFix`).
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import type { MemoModelDTO, ValidationResult, Violation } from '@memoarchitect/tools/browser';
import { layerOpenItems, type LayerRulePlacement } from '../lib/layer-read-view';
import { OpenItemFix, type FixDestination } from './OpenItemFix';
import { COLOR, FONT } from '../styles/tokens';

export function LayerOpenItems({ model, validation, workspace, kinds, placement, canWrite, onOpen, onGo }: {
    model: MemoModelDTO; validation: ValidationResult | null | undefined; workspace: string | null;
    kinds: readonly string[]; placement?: LayerRulePlacement; canWrite: boolean; onOpen: (id: string) => void;
    onGo?: (fix: FixDestination, violation: Violation) => void;
}) {
    const rules = useMemo(() => layerOpenItems(model, validation, workspace ?? '', kinds, placement), [model, validation, workspace, kinds, placement]);
    const [notice, setNotice] = useState<{ error: boolean; message: string }>();
    const count = rules.reduce((sum, rule) => sum + rule.items.length, 0);
    if (!count) return null;
    return <section aria-label="Open items" style={{ padding: '8px 12px', borderBottom: `1px solid ${COLOR.border}`, background: '#fff' }}>
        <details open={count <= 8}>
            <summary style={{ cursor: 'pointer', fontSize: FONT.sm, fontWeight: 600, color: COLOR.primary }}>{count} open {count === 1 ? 'item' : 'items'}</summary>
            {notice && <p role={notice.error ? 'alert' : 'status'} style={{ fontSize: FONT.xs, color: notice.error ? '#B42318' : COLOR.muted, margin: '6px 0' }}>{notice.message}</p>}
            <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>{rules.flatMap(rule => rule.items.map(({ violation }) => {
                const key = `${violation.ruleId}|${violation.elementId}`;
                const subject = model.elements[violation.elementId];
                return <li key={key} data-open-item={key} style={{ padding: '6px 0', borderTop: `1px solid ${COLOR.borderLight}` }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 10, background: violation.severity === 'error' ? '#FDECEA' : '#FFF5E6', color: violation.severity === 'error' ? '#B42318' : '#A35B00' }}>{violation.severity === 'error' ? 'Error' : 'Warning'}</span>
                        <strong style={{ fontSize: FONT.sm }}>{subject?.name ?? violation.elementName}</strong>
                        <span style={{ fontSize: FONT.xs, color: COLOR.secondary }}>{violation.description}</span>
                        <code style={{ fontSize: 11, color: COLOR.faint }}>{violation.ruleId}</code>
                        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <OpenItemFix model={model} violation={violation} canWrite={canWrite} workspace={workspace} onOpen={onOpen} onGo={onGo} onNotice={setNotice} />
                        </span>
                    </div>
                </li>;
            }))}</ul>
        </details>
    </section>;
}
