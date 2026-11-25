// ─── A read view's Edit panel ────────────────────────────────────────────────
//
// What a selected box can be changed by, beside the canvas, so a selection never
// resizes or moves the drawing: its name (the declared name follows it), its
// ports' names, where it is held (Move to…, or a drop onto another box) and
// Delete, which lists what goes with the part before anything is written.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from 'react';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { useModelStore } from '../store/model-store';
import { promptDialog } from '../components/AppDialogs';
import { deletionScope, moveTargets, ownedPorts, type DeletionScope, type LayerTree } from '../lib/layer-read-view';
import { ontologyLabel } from '../lib/ontology-labels';
import { renameElement, renamedId } from './templates/rename-element';

type Say = (message: { text: string; error?: boolean }) => void;

export function LayerEditPanel({ model, tree, selected, frameName, frameIsSystem, onSelect, onMove, say }: {
    model: MemoModelDTO;
    tree: LayerTree;
    selected: MemoElement;
    /** What the frame is called on the drawing: the system's name, not its definition's. */
    frameName: string;
    /** The frame is the system (one tree), not a family root, which is changed here like any part. */
    frameIsSystem: boolean;
    onSelect: (id: string | undefined) => void;
    onMove: (elementId: string, partId: string) => Promise<void>;
    say: Say;
}) {
    const deleteModelElement = useModelStore(s => s.deleteModelElement);
    const [name, setName] = useState(selected.name);
    const [busy, setBusy] = useState<string>();
    const [deleting, setDeleting] = useState<DeletionScope>();
    const nameOf = (id: string) => id === tree.frameId && frameIsSystem ? frameName : model.elements[id]?.name ?? id.split('::').pop() ?? id;
    const declared = renamedId(model.elements, selected.id, name)?.split('::').pop();
    const ports = ownedPorts(model, selected.id);
    const targets = moveTargets(tree, selected.id);
    const isFrame = frameIsSystem && selected.id === tree.frameId;

    const rename = async (element: MemoElement, label: string) => {
        if (!label.trim() || label.trim() === element.name) return;
        setBusy(`rename:${element.id}`);
        try {
            const outcome = await renameElement(element.id, label.trim());
            if ('error' in outcome) { say({ text: outcome.error, error: true }); setName(selected.name); return; }
            if (element.id === selected.id) onSelect(outcome.id);
            say({ text: outcome.warning ? `Renamed to ${label.trim()}. ${outcome.warning}` : `Renamed to ${label.trim()}.`, error: Boolean(outcome.warning) });
        } finally {
            setBusy(undefined);
        }
    };
    const renamePort = async (port: MemoElement) => {
        const label = await promptDialog({ title: `Rename ${port.name}`, label: 'Name', initial: port.name, confirmLabel: 'Rename',
            message: 'The declared name follows the name, and every reference to the port is rewritten.' });
        if (label) await rename(port, label);
    };
    const remove = async () => {
        setBusy('delete');
        try {
            const outcome = await deleteModelElement(selected.id);
            if (!outcome.success) { say({ text: outcome.error ?? 'The part could not be deleted.', error: true }); return; }
            setDeleting(undefined);
            onSelect(undefined);
            say({ text: `Deleted ${selected.name}.` });
        } finally {
            setBusy(undefined);
        }
    };
    const total = deleting ? 1 + deleting.parts.length + deleting.ports.length + deleting.links.length : 0;

    return <div className="layer-edit-panel">
        <form className="layer-edit-field" onSubmit={event => { event.preventDefault(); void rename(selected, name); }}>
            <label htmlFor="layer-edit-name">Name</label>
            <input id="layer-edit-name" value={name} disabled={busy !== undefined || isFrame} onChange={event => setName(event.target.value)} />
            {isFrame ? <span className="layer-edit-hint">The system is renamed on its own page.</span>
                : <span className="layer-edit-hint">{declared ? <>Written as <code>{declared}</code>; every reference follows. Enter saves.</> : 'A name needs a letter or a digit.'}</span>}
        </form>
        {ports.length > 0 && <section aria-label="Ports" className="layer-edit-section">
            <h3>Ports ({ports.length})</h3>
            <ul>{ports.map(port => <li key={port.id}>
                <span>{port.name}{port.portSpec?.type ? ` : ${port.portSpec.isConjugated ? '~' : ''}${port.portSpec.type.split('::').pop()}` : ''}</span>
                <button type="button" className="layer-edit-link" disabled={busy !== undefined} onClick={() => void renamePort(port)}>Rename</button>
            </li>)}</ul>
        </section>}
        {!isFrame && <div className="layer-edit-actions">
            <label className="layer-edit-move">Move to{' '}
                <select value="" disabled={busy !== undefined || targets.length === 0} aria-label={`Move ${selected.name} to`}
                    onChange={async event => {
                        const target = event.target.value;
                        if (!target) return;
                        setBusy('move');
                        try { await onMove(selected.id, target); } finally { setBusy(undefined); }
                    }}>
                    <option value="">{targets.length ? 'Choose a part…' : 'Nowhere else in this tree'}</option>
                    {targets.map(part => <option key={part.id} value={part.id}>{nameOf(part.id)}</option>)}
                </select>
            </label>
            <button type="button" className="pathway-button layer-edit-delete" disabled={busy !== undefined}
                onClick={() => setDeleting(deletionScope(model, selected.id))}>Delete…</button>
        </div>}
        {busy === 'move' && <p role="status" className="layer-edit-hint">Moving {selected.name}…</p>}
        {deleting && <div className="layer-edit-backdrop">
            <div role="dialog" aria-modal="true" aria-labelledby="layer-edit-delete-title" className="layer-edit-dialog">
                <h2 id="layer-edit-delete-title">Delete {selected.name}?</h2>
                <p>{total > 1 ? 'These go with it. ' : ''}Nothing is written until you press Delete; the result is compiled first, and nothing changes if it would not compile.</p>
                {total > 1 && <dl>
                    {deleting.parts.length > 0 && <><dt>Parts inside it ({deleting.parts.length})</dt>
                        {deleting.parts.map(part => <dd key={part.id}>{part.name} «{ontologyLabel(model.registries, part.kind)}»</dd>)}</>}
                    {deleting.ports.length > 0 && <><dt>Ports ({deleting.ports.length})</dt>
                        {deleting.ports.map(port => <dd key={port.id}>{nameOf(port.owner ?? '')}.{port.name}</dd>)}</>}
                    {deleting.links.length > 0 && <><dt>Links that name them ({deleting.links.length})</dt>
                        {deleting.links.map(link => <dd key={link.id}>{nameOf(link.sourceId)} → {nameOf(link.targetId)} · {ontologyLabel(model.registries, link.type).toLowerCase()}</dd>)}</>}
                </dl>}
                <div className="layer-edit-dialog-buttons">
                    <button type="button" className="pathway-button" disabled={busy === 'delete'} onClick={() => setDeleting(undefined)}>Cancel</button>
                    <button type="button" className="pathway-button layer-edit-danger" disabled={busy === 'delete'} onClick={() => void remove()}>
                        {busy === 'delete' ? 'Deleting…' : total > 1 ? `Delete ${total} items` : 'Delete'}</button>
                </div>
            </div>
        </div>}
    </div>;
}
