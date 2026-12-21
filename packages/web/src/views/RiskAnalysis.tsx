import { useMemo, useState } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { ElementChip } from '../components/ElementChip';
import { Segmented } from '../components/ui/Controls';
import { riskAnalysis } from '../lib/risk-analysis';
import { COLOR, FONT } from '../styles/tokens';
import { NewElementForm } from './NewElementForm';

export function RiskAnalysis({ model, workspace, kinds, canWrite, onOpen }: {
    model: MemoModelDTO; workspace: string | null; kinds: readonly string[]; canWrite: boolean; onOpen: (id: string) => void;
}) {
    const groups = useMemo(() => riskAnalysis(model, workspace, kinds), [model, workspace, kinds]);
    const [selected, setSelected] = useState(groups[0].label);
    const group = groups.find(entry => entry.label === selected)!;
    return <section aria-label="Risk analysis" className="p-4 flex flex-col gap-3" style={{ background: COLOR.surface, fontSize: FONT.md }}>
        <h1 className="font-bold text-xl">Risk analysis · ISO 14971</h1>
        <Segmented label="Risk analysis stages" wrap value={selected} onChange={setSelected}
            options={groups.map(entry => ({ value: entry.label, label: `${entry.label} (${entry.rows.length})` }))} />
        {canWrite && group.kinds.length > 0 && <div>
            <NewElementForm key={selected} model={model} inside={workspace ?? undefined} kinds={group.kinds}
                addLabel="Add element" onCreated={onOpen} />
        </div>}
        {group.rows.length ? <table className="text-left">
            <thead><tr><th>{selected}</th><th>Linked elements</th></tr></thead>
            <tbody>{group.rows.map(({ element, estimate, related }) => <tr key={element.id} style={{ borderTop: `1px solid ${COLOR.border}` }}>
                <td className="py-2 pr-3"><ElementChip element={element} model={model} onClick={() => onOpen(element.id)}>{estimate}</ElementChip></td>
                <td><div className="flex flex-wrap gap-1">{related.length ? related.map(peer =>
                    <ElementChip key={peer.id} model={model} element={peer} onClick={() => onOpen(peer.id)} />) : 'No links'}</div></td>
            </tr>)}</tbody>
        </table> : <p style={{ color: COLOR.muted }}>No entries in this scope. Choose another system or stage.</p>}
    </section>;
}
