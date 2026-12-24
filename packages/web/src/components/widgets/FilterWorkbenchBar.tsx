// The line over a page's list: which system, a search where the list has none of its own, filters that count what they
// would leave, how the list is shown, and what can be added. `FilterToolbar` draws it; the form to add something opens
// under it.

import { useState } from 'react';
import type { MemoElement } from '@engine/browser';
import { isStaticViewer } from '../../config/feature-flags';
import type { SystemScope } from '../../hooks/useSystemScopedElements';
import { useModelStore } from '../../store/model-store';
import { NewElementForm } from '../../views/NewElementForm';
import { ViewSwitch } from '../TileViews';
import { FilterToolbar } from '../ui-core';
import { SystemSelect } from '../ui/SystemSelect';
import './widgets.css';

/** A filter: what it is called and what it keeps. */
export interface ElementFilter { id: string; label: string; test: (element: MemoElement) => boolean; title?: string; /** Left out while it would keep nothing. */ hideEmpty?: boolean }

/** Something that can be added: the kinds it may be, all from the ontology. */
export interface AddOffer { label: string; kinds: readonly string[] }

type ViewName = NonNullable<Parameters<typeof ViewSwitch>[0]['views']>[number];

export interface FilterWorkbenchBarProps {
    label: string;
    /** From `useSystemScopedElements`: the systems to choose from, and what the filters count. */
    scope: Pick<SystemScope, 'choices' | 'systemId' | 'setSystem' | 'elements'>;
    systemLabel?: string;
    /** Not shown over an explorer, which has its own. */
    search?: { value: string; onChange: (value: string) => void; placeholder: string };
    filters?: readonly ElementFilter[];
    filter?: string;
    onFilter?: (id: string | undefined) => void;
    view?: { value: ViewName; onChange: (view: ViewName) => void; views?: readonly ViewName[]; labels?: Partial<Record<ViewName, string>> };
    /** Offered only where the model can be written. */
    add?: readonly AddOffer[];
    onAdded?: (elementId: string) => void;
}

/** The elements a filter keeps; all of them without one. */
export const filtered = (elements: readonly MemoElement[], filters: readonly ElementFilter[], id: string | undefined): readonly MemoElement[] => {
    const filter = filters.find(candidate => candidate.id === id);
    return filter ? elements.filter(filter.test) : elements;
};

export function FilterWorkbenchBar({ label, scope, systemLabel = 'System', search, filters = [], filter, onFilter, view, add = [], onAdded }: FilterWorkbenchBarProps) {
    const model = useModelStore(state => state.model);
    const writable = useModelStore(state => state.connected && !state.pinned) && !isStaticViewer();
    const [adding, setAdding] = useState<AddOffer>();
    const pills = filters.map(({ id, label: name, title, test, hideEmpty }) => ({ id, label: name, title, hideEmpty, count: scope.elements.filter(test).length }))
        // The one in use stays, so it can be taken off.
        .filter(({ id, count, hideEmpty }) => count > 0 || !hideEmpty || id === filter);
    return <div className="mw-bar">
        <FilterToolbar label={label}
            picker={scope.choices.length > 0 && <SystemSelect label={systemLabel} choices={scope.choices} value={scope.systemId ?? ''} onChange={scope.setSystem} />}
            search={view?.value === 'explorer' ? undefined : search}
            pills={onFilter && { options: pills, value: filter, onChange: onFilter }}
            end={view && <ViewSwitch {...view} />}
            actions={writable ? add.map(offer => ({ label: offer.label, onClick: () => setAdding(offer) })) : []} />
        {model && writable && adding && <NewElementForm key={adding.label} model={model} kinds={adding.kinds} addLabel={adding.label} inside={scope.systemId} initiallyOpen
            onCreated={id => { setAdding(undefined); onAdded?.(id); }} onCancel={() => setAdding(undefined)} />}
    </div>;
}
