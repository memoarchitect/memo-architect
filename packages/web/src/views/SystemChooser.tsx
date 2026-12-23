import { useMemo, useState } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { AddTile } from '../components/ui/PageTiles';
import { SearchField } from '../components/ui/Controls';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import { loadSavedImage, resolveElementImageUrl } from '../lib/explore-images';
import { createSystem } from '../lib/named-part';
import type { ScopeNode, ScopeTree } from '../lib/pathways';
import { NamePicker } from './NamePicker';
import { SystemArtwork } from './SystemArtwork';
import './explore-landing.css';
import '../components/ui/cards.css';
import './operational-pages.css';
import './functional-map.css';
import './context-page.css';

type Card = { root: string; name: string; scope?: ScopeNode['scope']; children?: number };
const PER_ROW = 4.25;
const SEARCHED_FROM = 9;
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** A system's picture: the one chosen for it on Home, the model's, or an illustration. */
export function SystemPicture({ model, id, index }: { model: MemoModelDTO; id: string; index: number }) {
    const image = loadSavedImage(id) ?? resolveElementImageUrl(model, id);
    return image ? <img src={image} alt="" loading="lazy" /> : <SystemArtwork compact variant={index} />;
}

/**
 * The systems as pictures, to choose the one to work on. A system of systems is a row of the systems in it; systems
 * that stand alone share a row, and so do the ones other people build.
 */
export function SystemChooser({ model, tree, purpose, current, canWrite, onChoose, back }: {
    model: MemoModelDTO; tree: ScopeTree; purpose: string; current?: string | null; canWrite: boolean;
    onChoose: (root: string) => void; back?: { label: string; onBack: () => void };
}) {
    const [query, setQuery] = useState('');
    const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
    const [adding, setAdding] = useState(false);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const rows = useMemo(() => {
        const card = (node: ScopeNode): Card => ({ root: node.root, name: node.name, scope: node.scope, children: node.children.length });
        const inside = (node: ScopeNode): Card[] => node.children.flatMap(child => [card(child), ...inside(child)]);
        const wholes = tree.roots.filter(node => node.children.length);
        const alone = tree.roots.filter(node => !node.children.length).map(card);
        return [
            ...wholes.map(node => ({ id: node.root, title: node.name, cards: [card(node), ...new Map(inside(node).map(item => [item.root, item])).values()] })),
            { id: 'alone', title: wholes.length ? 'Other systems' : 'Systems', cards: alone },
            { id: 'external', title: 'Built by others', cards: tree.external as Card[] },
        ];
    }, [tree]);
    const total = new Set(rows.flatMap(row => row.cards.map(card => card.root))).size;
    const words = query.trim().toLowerCase();
    const shown = rows.map(row => ({ ...row, cards: row.cards.filter(card => !words || card.name.toLowerCase().includes(words)) }));
    const caption = (card: Card) => card.scope === 'sos' ? `The whole · ${many(card.children ?? 0, 'system')}`
        : card.scope === 'virtual' ? `A group of ${many(card.children ?? 0, 'system')}` : card.children ? `${many(card.children, 'system')} inside` : undefined;
    const add = async (name: string) => {
        setBusy(true);
        setProblem('');
        try { onChoose(await createSystem(name, model.elements[tree.roots[0]?.root ?? '']?.file)); }
        catch (error) { setProblem(error instanceof Error ? error.message : String(error)); setBusy(false); }
    };
    return <section aria-label="Choose a system"><div className="el-page op-page fm-page">
        {back && <button type="button" className="op-link" onClick={back.onBack}>← {back.label}</button>}
        <header className="op-hero">
            <div><h2>{total ? 'Which system?' : 'Start with your system'}</h2><p>{purpose}</p></div>
            <span className="op-hero-art ui-tone-1"><SystemArtwork compact variant={1} /></span>
        </header>
        {total >= SEARCHED_FROM && <div className="op-tools"><SearchField value={query} onChange={setQuery} placeholder="Find a system" /></div>}
        {problem && <p role="alert" className="fm-notice">{problem}</p>}
        {shown.map(row => (row.cards.length > 0 || (row.id === 'alone' && canWrite && !words)) && <Shelf key={row.id} title={row.title} note={row.cards.length ? String(row.cards.length) : undefined}
            open={!folded.has(row.id)} onToggle={() => setFolded(previous => { const next = new Set(previous); if (!next.delete(row.id)) next.add(row.id); return next; })}>
            <Rail label={row.title} per={PER_ROW}>
                {row.cards.map((card, index) => <button key={card.root} type="button" className="el-system op-card" aria-pressed={current === card.root} disabled={busy} onClick={() => onChoose(card.root)}>
                    <span className={`el-cover ui-tone-${toneOf(index)}`}><SystemPicture model={model} id={card.root} index={index} /></span>
                    <strong>{card.name}</strong>{caption(card) && <small>{caption(card)}</small>}
                </button>)}
                {row.id === 'alone' && canWrite && !words && <AddTile label="Add a system" onAdd={() => setAdding(true)} />}
            </Rail>
            {row.id === 'alone' && adding && <NamePicker label="Name the new system" items={[]} nameOf={item => item.name} kinds={[{ kind: 'System', as: '' }]} disabled={busy}
                onPick={onChoose} onNew={(_kind, name) => void add(name)} onCancel={() => setAdding(false)} />}
        </Shelf>)}
        {words && !shown.some(row => row.cards.length) && <p className="op-note">No system by that name.</p>}
    </div></section>;
}
