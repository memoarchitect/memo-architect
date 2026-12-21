import { useState } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { SearchField } from '../components/ui/Controls';

type Element = MemoModelDTO['elements'][string];
const SHOWN = 6;

/**
 * One field to add something: typing finds what the model already has, and offers the typed name as a new one of each
 * kind it may be. With nothing typed it lists the first of what is there.
 */
export function NamePicker({ label, items, nameOf, noteOf, kinds, disabled, onPick, onNew, onCancel }: {
    label: string; items: readonly Element[]; nameOf: (item: Element) => string; noteOf?: (item: Element) => string | undefined;
    /** What a new one may be: the kind, and how it reads after the name ("as a user"). */
    kinds: readonly { kind: string; as: string }[]; disabled?: boolean;
    onPick: (id: string) => void; onNew: (kind: string, name: string) => void; onCancel: () => void;
}) {
    const [query, setQuery] = useState('');
    const typed = query.trim();
    const matches = items.filter(item => nameOf(item).toLowerCase().includes(typed.toLowerCase()));
    const exact = items.some(item => nameOf(item).toLowerCase() === typed.toLowerCase());
    return <div className="fm-picker cx-picker" role="group" aria-label={label} onKeyDown={event => { if (event.key === 'Escape') onCancel(); }}>
        <SearchField autoFocus value={query} onChange={setQuery} placeholder="Type a name" label={label} />
        <div className="fm-menu">
            {matches.slice(0, SHOWN).map(item => <button key={item.id} type="button" disabled={disabled} onClick={() => onPick(item.id)}>{nameOf(item)}{noteOf?.(item) && <small>{noteOf(item)}</small>}</button>)}
            {matches.length > SHOWN && <p>{matches.length - SHOWN} more. Type to narrow them.</p>}
            {!typed && !items.length && <p>Nothing in the model to choose from. Type a name to add one.</p>}
            {typed && !exact && kinds.map(({ kind, as }) => <button key={kind} type="button" className="cx-new" disabled={disabled} onClick={() => onNew(kind, typed)}>+ Add “{typed}”{as && ` ${as}`}</button>)}
        </div>
        <button type="button" className="op-link" disabled={disabled} onClick={onCancel}>Cancel</button>
    </div>;
}
