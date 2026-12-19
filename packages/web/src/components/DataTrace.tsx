import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MemoModelDTO } from '@engine/browser';
import { dataTraceIndex, queryDataTrace, type TraceRole } from '../lib/data-trace';
import { useWorkspaceModel } from '../store/scoped-model';
import { COLOR, FONT } from '../styles/tokens';
import { ActionButton, ControlIcon, TextAction } from './TraceControls';
import { ElementChip } from './ElementChip';
import { SearchField, Segmented } from './ui/Controls';
import { Sheet, SheetList, SheetRow, Switch } from './ui/Sheet';

export function DataTrace() {
    const model = useWorkspaceModel();
    const [open, setOpen] = useState(false);
    const index = useMemo(() => model && dataTraceIndex(model), [model]);
    if (!model || !index?.steps.length) return null;
    return <>
        <ActionButton icon={ControlIcon.workflow} onClick={() => setOpen(true)}>Trace data</ActionButton>
        {open && createPortal(<TraceResults model={model} index={index} close={() => setOpen(false)} />, document.body)}
    </>;
}

function TraceResults({ model, index, close }: {
    model: MemoModelDTO; index: ReturnType<typeof dataTraceIndex>; close: () => void;
}) {
    const [query, setQuery] = useState(index.choices[0] ?? '');
    const [role, setRole] = useState<TraceRole | 'All'>('All');
    const [ros, setRos] = useState(index.hasNodes);
    const result = queryDataTrace(index, query, role, ros);
    return <Sheet title="Trace data" onClose={close} note="Search by item name or type across this workspace. A match includes its subtypes.">
        <div><SearchField value={query} onChange={setQuery} placeholder="Data item or type" autoFocus /></div>
        <div className="flex flex-wrap gap-3">
            {index.choices.slice(0, 5).map(name => <TextAction key={name} onClick={() => setQuery(name)}>{name}</TextAction>)}
        </div>
        <Segmented<TraceRole | 'All'> label="Function role" value={role} onChange={setRole} options={[
            { value: 'All', label: 'All roles' }, { value: 'Source', label: 'Sources' },
            { value: 'Process', label: 'Processes', title: 'Functions with matching inputs and outputs' },
            { value: 'Sink', label: 'Sinks' },
        ]} />
        {index.hasNodes && <div className="flex items-center justify-between" style={{ fontSize: FONT.sm }}>
            ROS nodes only <Switch label="ROS nodes only" on={ros} onChange={setRos} />
        </div>}
        <div role="status" style={{ fontSize: FONT.md, fontWeight: 700, color: COLOR.primary }}>
            {result.nodes} {ros ? 'ROS ' : ''}{result.nodes === 1 ? 'node' : 'nodes'} · {result.rows.length} {result.rows.length === 1 ? 'function' : 'functions'}
        </div>
        {role === 'Process' && <p className="ui-sheet-note">These functions have both a matching input and a matching output.</p>}
        {!result.rows.length && <p className="ui-sheet-note">No matching transfers. Try a different item or choose All roles.</p>}
        <div style={{ flexShrink: 0 }}>
            <SheetList>
                {result.rows.map(row => <SheetRow key={row.action.id}>
                    <div className="flex flex-col gap-1 min-w-0 w-full" style={{ fontSize: FONT.sm, color: COLOR.secondary }}>
                        <div className="flex items-center justify-between gap-2">
                            <strong>{row.action.name}</strong>
                            <span style={{ color: COLOR.muted, fontSize: FONT.xs }}>{row.status}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                            {row.nodes.map(node => <ElementChip model={model} key={node.id} element={node} />)}
                            {!row.nodes.length && 'Unallocated'}
                        </div>
                        <span>{row.path}</span>
                        {row.within.length > 0 && <span style={{ color: COLOR.muted }}>Carries {row.within.join(' + ')} as a part</span>}
                        {row.partOf.length > 0 && <span style={{ color: COLOR.muted }}>A part of {row.partOf.join(' + ')}</span>}
                        {row.via.length > 0 && <span style={{ color: COLOR.muted }}>Takes {row.via.join(' + ')}</span>}
                        {row.derived && <span style={{ color: COLOR.muted }} title="No flow is written for this link: it is worked out from what the functions take and give">Worked out from types</span>}
                        {row.companion && <span style={{ color: COLOR.muted }}>Also uses {row.companion}</span>}
                        {row.open.length > 0 && <span style={{ color: COLOR.warning }}>Nothing carries {row.open.join(' + ')} from the step on another part</span>}
                        {row.topics.length > 0 && <code style={{ fontSize: FONT.xs, overflowWrap: 'anywhere' }}>{row.topics.join(' · ')}</code>}
                    </div>
                </SheetRow>)}
            </SheetList>
        </div>
    </Sheet>;
}
