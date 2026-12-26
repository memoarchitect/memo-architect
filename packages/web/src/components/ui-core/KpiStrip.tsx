// A line of numbers over a page. One that has a list behind it opens it; the one being shown is marked.

import type { ReactNode } from 'react';
import { STAT_COLOR, type StatTone } from '../../styles/tokens';
import './ui-core.css';

export interface Kpi { id: string; label: string; value: ReactNode; /** A few words under it. */ note?: ReactNode; /** How well it stands. */ tone?: StatTone }
export interface KpiStripProps { label: string; items: readonly Kpi[]; selected?: string; /** Which of them open something: all, unless `opens` says otherwise. */ onOpen?: (id: string) => void; opens?: (id: string) => boolean }

export function KpiStrip({ label, items, selected, onOpen, opens = () => true }: KpiStripProps) {
    return <div className="uc-kpis" role="group" aria-label={label}>{items.map(({ id, label: name, value, note, tone }) => {
        const style = tone && { borderTopColor: STAT_COLOR[tone] };
        const body = <><strong>{value}</strong><span>{name}</span>{note && <small>{note}</small>}</>;
        return onOpen && opens(id)
            ? <button key={id} type="button" className="uc-kpi" style={style} aria-pressed={selected === id} onClick={() => onOpen(id)}>{body}</button>
            : <div key={id} className="uc-kpi" style={style}>{body}</div>;
    })}</div>;
}
