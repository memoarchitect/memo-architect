import { useMemo, useRef, useState } from 'react';
import { renderMarkdownBody } from '../dhf/document-renderer';
import { COLOR, FONT, RADIUS } from '../styles/tokens';
import { ActionButton } from './TraceControls';
import { SearchField } from './ui/Controls';

export interface MarkdownDescriptionProps {
    value: string;
    writable: boolean;
    onSave: (next: string) => void;
    diagrams?: { name: string; href: string; id: string }[];
}

/** The model's native documentation. Only the Markdown renderer supplies HTML. */
export function MarkdownDescription({ value, writable, onSave, diagrams }: MarkdownDescriptionProps) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(value);
    const [picking, setPicking] = useState(false);
    const [query, setQuery] = useState('');
    const editor = useRef<HTMLTextAreaElement>(null);
    const html = useMemo(() => renderMarkdownBody(value, { allowHtml: false }), [value]);
    function insert(text: string) {
        const input = editor.current;
        if (!input) return;
        input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
        setDraft(input.value);
        setPicking(false);
        input.focus();
    }
    const matches = picking && diagrams ? diagrams.filter(d =>
        (d.name + ' ' + d.id).toLowerCase().includes(query.trim().toLowerCase())) : [];
    if (editing && writable) return <div className="flex flex-col gap-2">
        <textarea aria-label="Description (markdown)" value={draft} ref={editor} onChange={e => setDraft(e.target.value)} autoFocus
            placeholder="Use ## for a section heading, then add paragraphs, lists or diagram links."
            style={{ width: '100%', minHeight: 200, padding: 10, border: '1px solid ' + COLOR.border, borderRadius: RADIUS.sm,
                fontFamily: 'ui-monospace, Menlo, monospace', color: COLOR.primary, fontSize: FONT.sm }} />
        <div className="flex flex-wrap gap-2">
            <ActionButton variant="primary" disabled={draft.includes('*/')} onClick={() => { onSave(draft); setEditing(false); }}>Save</ActionButton>
            <ActionButton onClick={() => setEditing(false)}>Cancel</ActionButton>
            <ActionButton onClick={() => insert(draft ? '\n\n## ' : '## ')}>Add section</ActionButton>
            {!!diagrams?.length && <ActionButton onClick={() => { setQuery(''); setPicking(!picking); }}>Link diagram</ActionButton>}
        </div>
        {draft.includes('*/') && <span role="alert">Remove the SysML comment terminator */ before saving.</span>}
        {picking && <div className="flex flex-col gap-2">
            <div><SearchField value={query} onChange={setQuery} placeholder="Find a diagram" autoFocus /></div>
            <div className="flex flex-col items-start gap-1" style={{ maxHeight: 210, overflowY: 'auto' }}>
                {matches.slice(0, 60).map(d => <ActionButton key={d.href} onClick={() =>
                    insert('[' + d.name.replace(/[\[\]]/g, '') + '](' + d.href.replaceAll(')', '%29') + ')')}>
                    {d.name} · {d.id}
                </ActionButton>)}
                {!matches.length && 'No diagrams match this search.'}
            </div>
        </div>}
    </div>;
    return <div>
        <style>{MARKDOWN_CSS}</style>
        {value.trim() ? <div className="el-md" dangerouslySetInnerHTML={{ __html: html }} /> :
            !diagrams && <div style={{ color: COLOR.faint, fontSize: FONT.md }}>No description yet.</div>}
        {writable && <div className="mt-2">
            <ActionButton onClick={() => { setDraft(value); setEditing(true); setPicking(false); }}>
                {diagrams ? (value.trim() ? 'Edit overview' : 'Add overview') : 'Edit description'}
            </ActionButton>
        </div>}
    </div>;
}

const MARKDOWN_CSS = `
.el-md{font-size:${FONT.md};line-height:1.6;color:${COLOR.secondary};overflow-wrap:anywhere;overflow-x:auto}
.el-md :is(h1,h2,h3,h4,h5,h6){color:${COLOR.primary};font-weight:650;margin:16px 0 6px}
.el-md>:first-child{margin-top:0}
.el-md h1,.el-md h2{font-size:1.25em}.el-md h3{font-size:1.1em}
.el-md p{margin:0 0 10px}
.el-md ul{list-style:disc;padding-left:22px;margin:0 0 10px}.el-md ol{list-style:decimal;padding-left:22px;margin:0 0 10px}
.el-md code{background:${COLOR.surfaceAlt};padding:1px 5px;border-radius:4px;font-size:${FONT.sm}}
.el-md pre{background:${COLOR.surfaceAlt};padding:10px 12px;border-radius:${RADIUS.sm};overflow:auto}
.el-md a{color:var(--color-text-link, ${COLOR.primary});text-decoration:underline;text-underline-offset:3px}
.el-md table{border-collapse:collapse}.el-md th,.el-md td{border:1px solid ${COLOR.border};padding:4px 8px}
`;
