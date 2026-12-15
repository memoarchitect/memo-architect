// ─── SOUP on the Releases page ───────────────────────────────────────────────
//
// Two sections: which version of each SOUP item a product release contains, and the list of SOUP items with
// their versions and the software that uses them. What they show is computed in lib/soup-view.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, type CSSProperties } from 'react';
import type { SoupFact, SoupFinding, SoupItemRow, SoupLink, SoupReleaseColumn } from '../lib/soup-view';
import { ChevronIcon } from '../components/ui/ChevronIcon';
import { COLOR, FONT } from '../styles/tokens';
import './release-soup.css';

/** More names than this fold behind their count. */
const FOLD_OVER = 4;

export interface ReleaseSoupProps {
    items: readonly SoupItemRow[];
    releases: readonly SoupReleaseColumn[];
    /** The page's own table and heading styles, so these sections read as the ones beside them. */
    styles: { section: CSSProperties; head: CSSProperties; cell: CSSProperties };
}

export function ReleaseSoup({ items, releases, styles: { section, head, cell } }: ReleaseSoupProps) {
    const muted = { fontSize: FONT.sm, color: COLOR.muted };
    return (
        <>
            <h2 style={section}>SOUP by release</h2>
            {releases.length === 0 ? <p style={muted}>{items.length === 0 ? 'The model lists no SOUP.' : 'No release contains a SOUP version yet.'}</p> : (
                <table data-testid="soup-matrix" style={{ borderCollapse: 'collapse', maxWidth: 1100 }}>
                    <thead><tr><th style={head}>SOUP</th>{releases.map(r => <th key={r.id} style={head}>{r.name}</th>)}</tr></thead>
                    <tbody>
                        {items.map(item => (
                            <tr key={item.id}>
                                <td style={cell}>{item.name}</td>
                                {releases.map(r => <td key={r.id} style={cell}>{r.revisions.get(item.id)?.join(', ') ?? '—'}</td>)}
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            <h2 style={section}>SOUP list</h2>
            {items.length === 0 ? <p style={muted}>The model lists no SOUP.</p> : (
                <table data-testid="soup-list" style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 1100 }}>
                    <thead><tr>{['SOUP', 'Versions', 'Software that uses it', 'Modules that use it'].map(h => <th key={h} style={head}>{h}</th>)}</tr></thead>
                    <tbody>
                        {items.map(item => (
                            <tr key={item.id} data-testid="soup-row">
                                <td style={{ ...cell, maxWidth: 320 }}>{item.name}<Findings findings={item.findings} /><Facts facts={item.facts} /></td>
                                <td style={cell}>
                                    {item.versions.length === 0 ? '—' : item.versions.map(version => (
                                        <div key={version.id} className="release-soup-version">
                                            {version.revision}{version.status && ` · ${version.status}`}<Findings findings={version.findings} />
                                            <Facts facts={version.facts} />
                                        </div>
                                    ))}
                                </td>
                                <td style={cell}><Names links={item.software} noun="software items" of={item.name} /></td>
                                <td style={cell}><Names links={item.modules} noun="modules" of={item.name} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </>
    );
}

function Findings({ findings }: { findings: SoupFinding[] }) {
    if (findings.length === 0) return null;
    return <span style={{ color: COLOR.warning }} title={findings.map(f => `${f.ruleId} ${f.description}`).join('\n')}> ⚠ {findings.length}</span>;
}

function Facts({ facts }: { facts: SoupFact[] }) {
    if (facts.length === 0) return null;
    return <dl className="release-soup-facts" style={{ fontSize: FONT.xs, color: COLOR.muted }}>{facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>;
}

function Names({ links, noun, of }: { links: SoupLink[]; noun: string; of: string }) {
    const [open, setOpen] = useState(false);
    if (links.length === 0) return <>—</>;
    const list = <ul className="release-soup-names">{links.map(link => <li key={link.id}>{link.name}</li>)}</ul>;
    if (links.length <= FOLD_OVER) return list;
    return (
        <>
            <button type="button" className="release-soup-fold" aria-expanded={open} aria-label={`${links.length} ${noun} that use ${of}`} onClick={() => setOpen(o => !o)}>
                <ChevronIcon expanded={open} />{links.length} {noun}
            </button>
            {open && list}
        </>
    );
}
