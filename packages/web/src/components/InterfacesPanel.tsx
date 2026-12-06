// ─── The saved interface pages ────────────────────────────────────────────────
//
// The panel on the left of the Interfaces page, in the place and the manner of the traceability matrices: what
// has been saved, and + New for a fresh pair. A saved page is a dashboard whose body is an `{{interfaces:A | B}}`
// directive; the panel lists them by who sees them (Shared is committed, Only me is not) and opens one by
// putting its two parts back in the page.

import type { DashboardScope } from '@memoarchitect/tools/browser';
import { SCOPE_LABEL } from '../dashboard/dashboards';
import type { SavedInterfaces } from '../lib/interfaces-page';
import { useState } from 'react';
import { ExplorerTreeRow } from './ExplorerTreeRow';
import { ExplorerFolderRow } from './ExplorerFolderRow';
import { ExplorerShell, NewButton } from './ExplorerShell';
import { usePlaceName } from '../navigation/place-name';
import { COLOR, FONT } from '../styles/tokens';

const SCOPES: DashboardScope[] = ['shared', 'user'];

export function InterfacesPanel({ saved, selected, onSelect, onNew }: {
    saved: readonly SavedInterfaces[];
    /** The pair the page is showing, so its saved page is marked. */
    selected: { a: string; b: string };
    onSelect: (page: SavedInterfaces) => void;
    onNew: () => void;
}) {
    const place = usePlaceName('Interfaces');
    const [folded, setFolded] = useState<Set<DashboardScope>>(new Set());
    return (
        <ExplorerShell
            title={place}
            label="Interface pages"
            actions={<NewButton label="New interface page" onClick={onNew} title="Choose a new pair of parts" />}
        >
            <div role="tree" aria-label="Saved interface pages" style={{ overflow: 'auto', flex: 1, padding: '4px 0' }}>
                {saved.length === 0 && (
                    <div style={{ padding: '10px 12px', fontSize: FONT.xs, color: COLOR.faint }}>
                        Nothing saved yet. Choose two parts and use Save to keep the pair as a markdown page.
                    </div>
                )}
                {SCOPES.map(scope => {
                    const pages = saved.filter(page => page.dashboard.scope === scope);
                    if (pages.length === 0) return null;
                    return (
                        <div key={scope}>
                            <ExplorerFolderRow
                                id={`scope:${scope}`}
                                heading
                                label={SCOPE_LABEL[scope]}
                                count={pages.length}
                                countColor={COLOR.muted}
                                expanded={!folded.has(scope)}
                                onToggle={() => setFolded(current => {
                                    const next = new Set(current);
                                    if (!next.delete(scope)) next.add(scope);
                                    return next;
                                })}
                            />
                            {!folded.has(scope) && pages.map(page => (
                                <ExplorerTreeRow
                                    key={page.dashboard.id}
                                    id={page.dashboard.id}
                                    label={page.dashboard.title}
                                    title={page.dashboard.path}
                                    depth={1}
                                    hasChildren={false}
                                    expanded={false}
                                    selected={page.a === selected.a && page.b === selected.b}
                                    onClick={() => onSelect(page)}
                                />
                            ))}
                        </div>
                    );
                })}
            </div>
        </ExplorerShell>
    );
}
