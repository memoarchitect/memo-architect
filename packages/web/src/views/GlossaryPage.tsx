import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkspaceModel } from '../store/scoped-model';
import { buildGlossaryAndAcronyms, glossaryToMarkdown } from '../lib/glossary-index';
import { COLOR, FONT } from '../styles/tokens';

type Tab = 'glossary' | 'acronyms';

export function GlossaryPage() {
    const model = useWorkspaceModel();
    const navigate = useNavigate();
    const [tab, setTab] = useState<Tab>('glossary');
    const [query, setQuery] = useState('');
    const [layerFilter, setLayerFilter] = useState('all');
    const [letterFilter, setLetterFilter] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const { glossary, acronyms, layers } = useMemo(() => {
        const list = model ? Object.values(model.elements) : [];
        return buildGlossaryAndAcronyms(list);
    }, [model]);

    const q = query.trim().toLowerCase();

    const filteredGlossary = useMemo(() => glossary.filter(item => {
        if (layerFilter !== 'all' && item.layer !== layerFilter) return false;
        if (letterFilter && item.letter !== letterFilter) return false;
        if (!q) return true;
        return item.term.toLowerCase().includes(q)
            || item.definition.toLowerCase().includes(q)
            || item.kind.toLowerCase().includes(q)
            || (item.shortId ?? '').toLowerCase().includes(q);
    }), [glossary, layerFilter, letterFilter, q]);

    const filteredAcronyms = useMemo(() => acronyms.filter(item => {
        if (!q) return true;
        return item.acronym.toLowerCase().includes(q)
            || item.expansion.toLowerCase().includes(q)
            || item.occurrences.some(o => o.name.toLowerCase().includes(q));
    }), [acronyms, q]);

    const availableLetters = useMemo(() => {
        const set = new Set(glossary.map(g => g.letter));
        return Array.from(set).sort();
    }, [glossary]);

    const openElement = (item: { id: string; shortId?: string; idFamily?: string }) => {
        navigate(`/catalog/${encodeURIComponent(item.idFamily ?? '_')}/${encodeURIComponent(item.shortId ?? item.id)}`);
    };

    const copyMarkdown = async () => {
        const md = glossaryToMarkdown(filteredGlossary, filteredAcronyms);
        try {
            await navigator.clipboard.writeText(md);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // clipboard unavailable
        }
    };

    return (
        <div style={{ flex: 1, overflowY: 'auto', background: '#FAFBF9', padding: '24px 32px' }}>
            <div style={{ maxWidth: 1120, margin: '0 auto', display: 'grid', gap: 18 }}>
                <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                    <div>
                        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: COLOR.primary }}>
                            Glossary &amp; Acronyms
                        </h1>
                        <p style={{ margin: '4px 0 0', fontSize: 13, color: COLOR.muted }}>
                            Ubiquitous language and abbreviations extracted live from the active model ({glossary.length} terms · {acronyms.length} acronyms).
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => void copyMarkdown()}
                        style={{
                            border: `1px solid ${COLOR.border}`, borderRadius: 8, padding: '7px 14px',
                            background: '#FFFFFF', color: COLOR.primary, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                        }}
                    >
                        {copied ? 'Copied Markdown ✓' : 'Copy as Markdown'}
                    </button>
                </header>

                {/* Tabs + Search + Layer filter */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'inline-flex', background: '#ECEEEB', borderRadius: 8, padding: 3, gap: 3 }}>
                        <button
                            type="button"
                            onClick={() => setTab('glossary')}
                            style={{
                                border: 0, borderRadius: 6, padding: '6px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                background: tab === 'glossary' ? '#FFFFFF' : 'transparent',
                                color: tab === 'glossary' ? COLOR.primary : COLOR.muted,
                                boxShadow: tab === 'glossary' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                            }}
                        >
                            Glossary ({filteredGlossary.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('acronyms')}
                            style={{
                                border: 0, borderRadius: 6, padding: '6px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                background: tab === 'acronyms' ? '#FFFFFF' : 'transparent',
                                color: tab === 'acronyms' ? COLOR.primary : COLOR.muted,
                                boxShadow: tab === 'acronyms' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                            }}
                        >
                            Acronyms ({filteredAcronyms.length})
                        </button>
                    </div>

                    <input
                        type="search"
                        aria-label="Filter glossary and acronyms"
                        placeholder={tab === 'glossary' ? 'Search terms, definitions, kinds…' : 'Search acronyms or expansions…'}
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        style={{
                            flex: 1, minWidth: 220, maxWidth: 380, padding: '7px 12px', borderRadius: 8,
                            border: `1px solid ${COLOR.border}`, fontSize: 13, background: '#FFFFFF', color: COLOR.primary,
                        }}
                    />

                    {tab === 'glossary' && (
                        <select
                            aria-label="Filter by layer"
                            value={layerFilter}
                            onChange={e => setLayerFilter(e.target.value)}
                            style={{
                                padding: '7px 10px', borderRadius: 8, border: `1px solid ${COLOR.border}`,
                                fontSize: 12, background: '#FFFFFF', color: COLOR.primary,
                            }}
                        >
                            <option value="all">All layers</option>
                            {layers.map(l => <option key={l} value={l}>{l}</option>)}
                        </select>
                    )}
                </div>

                {/* A-Z jump bar for Glossary */}
                {tab === 'glossary' && availableLetters.length > 1 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        <button
                            type="button"
                            onClick={() => setLetterFilter(null)}
                            style={{
                                border: `1px solid ${letterFilter === null ? '#0F766E' : COLOR.border}`,
                                borderRadius: 5, padding: '3px 8px', fontSize: 11, fontWeight: 600, cursor: 'pointer',
                                background: letterFilter === null ? '#F0FDFA' : '#FFFFFF',
                                color: letterFilter === null ? '#0F766E' : COLOR.secondary,
                            }}
                        >
                            All
                        </button>
                        {availableLetters.map(letter => (
                            <button
                                key={letter}
                                type="button"
                                onClick={() => setLetterFilter(letter === letterFilter ? null : letter)}
                                style={{
                                    border: `1px solid ${letterFilter === letter ? '#0F766E' : COLOR.border}`,
                                    borderRadius: 5, padding: '3px 7px', fontSize: 11, fontWeight: 600, cursor: 'pointer',
                                    background: letterFilter === letter ? '#F0FDFA' : '#FFFFFF',
                                    color: letterFilter === letter ? '#0F766E' : COLOR.secondary,
                                }}
                            >
                                {letter}
                            </button>
                        ))}
                    </div>
                )}

                {/* Content table */}
                {tab === 'glossary' ? (
                    <div style={{ background: '#FFFFFF', border: `1px solid ${COLOR.border}`, borderRadius: 10, overflow: 'hidden' }}>
                        {filteredGlossary.length === 0 ? (
                            <p style={{ padding: 24, margin: 0, fontSize: 13, color: COLOR.muted }}>No glossary terms match your filter.</p>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                                <thead>
                                    <tr style={{ background: '#F7F8F6', borderBottom: `1px solid ${COLOR.border}`, textAlign: 'left', fontSize: 11, color: COLOR.muted, textTransform: 'uppercase' }}>
                                        <th style={{ padding: '10px 14px', width: '24%' }}>Term</th>
                                        <th style={{ padding: '10px 14px', width: '15%' }}>Kind</th>
                                        <th style={{ padding: '10px 14px', width: '12%' }}>Layer</th>
                                        <th style={{ padding: '10px 14px' }}>Definition</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredGlossary.slice(0, 300).map(item => (
                                        <tr key={item.id} style={{ borderBottom: '1px solid #F1F2F0', verticalAlign: 'top' }}>
                                            <td style={{ padding: '10px 14px', fontWeight: 600 }}>
                                                <button
                                                    type="button"
                                                    onClick={() => openElement(item)}
                                                    style={{
                                                        border: 0, background: 'none', padding: 0, textAlign: 'left',
                                                        color: '#0F766E', fontWeight: 600, cursor: 'pointer', fontSize: 13,
                                                    }}
                                                >
                                                    {item.term}
                                                </button>
                                                {item.shortId && (
                                                    <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 2 }}>{item.shortId}</div>
                                                )}
                                            </td>
                                            <td style={{ padding: '10px 14px', fontSize: 12, color: COLOR.secondary }}>{item.kind}</td>
                                            <td style={{ padding: '10px 14px', fontSize: 12, color: COLOR.muted }}>{item.layer}</td>
                                            <td style={{ padding: '10px 14px', color: COLOR.primary, lineHeight: 1.5 }}>{item.definition || '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                ) : (
                    <div style={{ background: '#FFFFFF', border: `1px solid ${COLOR.border}`, borderRadius: 10, overflow: 'hidden' }}>
                        {filteredAcronyms.length === 0 ? (
                            <p style={{ padding: 24, margin: 0, fontSize: 13, color: COLOR.muted }}>No acronyms match your filter.</p>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                                <thead>
                                    <tr style={{ background: '#F7F8F6', borderBottom: `1px solid ${COLOR.border}`, textAlign: 'left', fontSize: 11, color: COLOR.muted, textTransform: 'uppercase' }}>
                                        <th style={{ padding: '10px 14px', width: '14%' }}>Acronym</th>
                                        <th style={{ padding: '10px 14px', width: '34%' }}>Expansion</th>
                                        <th style={{ padding: '10px 14px' }}>Referenced in model</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredAcronyms.map(item => (
                                        <tr key={item.acronym} style={{ borderBottom: '1px solid #F1F2F0', verticalAlign: 'top' }}>
                                            <td style={{ padding: '10px 14px', fontWeight: 700, color: COLOR.primary, fontFamily: 'monospace' }}>
                                                {item.acronym}
                                            </td>
                                            <td style={{ padding: '10px 14px', color: item.expansion ? COLOR.primary : COLOR.muted }}>
                                                {item.expansion || '—'}
                                            </td>
                                            <td style={{ padding: '10px 14px' }}>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                                    {item.occurrences.slice(0, 6).map(occ => (
                                                        <button
                                                            key={occ.id}
                                                            type="button"
                                                            onClick={() => openElement(occ)}
                                                            style={{
                                                                border: `1px solid ${COLOR.border}`, borderRadius: 6, padding: '2px 8px',
                                                                background: '#F9FAFB', color: '#0F766E', fontSize: 11, cursor: 'pointer',
                                                            }}
                                                        >
                                                            {occ.name}
                                                        </button>
                                                    ))}
                                                    {item.occurrences.length > 6 && (
                                                        <span style={{ fontSize: 11, color: COLOR.muted, alignSelf: 'center' }}>
                                                            +{item.occurrences.length - 6} more
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
