import { useState } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { SearchField } from '../components/ui/Controls';

type Element = MemoModelDTO['elements'][string];
const SHOWN = 7;

/** Find one of many functions by typing: a short list of matches, each with where it is in the tree. */
export function FunctionPicker({ label, functions, where, disabled, none = 'No function by that name.', onPick, onNew, newLabel }: {
    label: string; functions: readonly Element[]; where: (id: string) => string; disabled?: boolean; none?: string;
    onPick: (id: string) => void;
    /** Offers what was typed as a new function. */
    onNew?: (name: string) => void; newLabel?: (name: string) => string;
}) {
    const [query, setQuery] = useState('');
    const words = query.trim().toLowerCase();
    const matches = words ? functions.filter(fn => `${fn.name} ${where(fn.id)}`.toLowerCase().includes(words))
        .sort((a, b) => Number(!a.name.toLowerCase().includes(words)) - Number(!b.name.toLowerCase().includes(words))) : [];
    const choose = (work: () => void) => { setQuery(''); work(); };
    return <div className="fm-picker">
        <SearchField value={query} onChange={setQuery} placeholder={label} label={label}
            onKeyDown={event => { if (event.key === 'Escape') setQuery(''); if (event.key === 'Enter') { event.preventDefault(); if (matches[0] && !disabled) choose(() => onPick(matches[0].id)); } }} />
        {words && <div className="fm-menu">
            {matches.slice(0, SHOWN).map(fn => <button key={fn.id} type="button" disabled={disabled} onClick={() => choose(() => onPick(fn.id))}>{fn.name}<small>{where(fn.id)}</small></button>)}
            {matches.length > SHOWN && <p>{matches.length - SHOWN} more. Keep typing.</p>}
            {!matches.length && <p>{none}</p>}
            {onNew && <button type="button" disabled={disabled} onClick={() => choose(() => onNew(query.trim()))}>{newLabel ? newLabel(query.trim()) : `Add “${query.trim()}”`}</button>}
        </div>}
    </div>;
}
