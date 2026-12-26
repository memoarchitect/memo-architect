// The documents of one discipline for one system, on that discipline's page: what is written, and what can be started
// from a MEMO template. The rows, the wizard and the words are those of the Documents page (DhfStart).

import { useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { NewDocumentWizard, type NewDocSpec } from '../dhf/NewDocumentWizard';
import { createWorkbenchDocuments } from '../dhf/workbench-documents';
import { systemDocuments } from '../lib/system-documents';
import { PageEmpty, PageSection } from '../components/ui/PageFrame';
import { GLYPHS, ListRow } from '../components/ui/Cards';

export function SystemDocuments({ discipline, systemId, term }: { discipline: string; systemId?: string; term: string }) {
    const model = useModelStore(s => s.model);
    const all = useModelStore(s => s.dhfDocuments);
    const addDhfDocument = useModelStore(s => s.addDhfDocument);
    const setActiveView = useModelStore(s => s.setActiveView);
    const inspect = useModelStore(s => s.inspectElement);
    const prefix = useModelStore(s => s.dhfSettings.documentNumberingPrefix) || 'DOC';
    const writable = useModelStore(s => s.connected && !s.pinned);
    const [starting, setStarting] = useState<string | null>(null);
    const list = useMemo(() => (model && systemId ? systemDocuments(model, all, systemId, discipline) : null), [model, all, systemId, discipline]);

    if (!model || !systemId || !list) return <PageEmpty title="Choose a system" text="Documents belong to one system. Choose it above to see its documents." />;

    const open = (docId: string) => setActiveView({ type: 'dhf-document', docId });
    const create = (specs: NewDocSpec[]) => {
        const created = createWorkbenchDocuments(all, prefix, specs);
        created.forEach(addDhfDocument);
        setStarting(null);
        if (created.length) open(created[0].id);
    };
    const has = (...texts: (string | undefined)[]) => !term || texts.some(text => text?.toLowerCase().includes(term));
    const documents = list.documents.filter(doc => has(doc.title, doc.caption));
    const notStarted = list.notStarted.filter(template => has(template.title, template.standard));
    if (term && !documents.length && !notStarted.length) return <PageEmpty title="No document matches the search." />;

    return (
        <div data-testid="system-documents">
            {(documents.length > 0 || !term) && <PageSection title="Documents" note={String(documents.length)}>
                {documents.length === 0
                    ? <PageEmpty title={`No documents for ${model.elements[systemId]?.name ?? 'this system'} yet`} text="Start one from a template below. It fills its tables from the model." />
                    : <div className="pf-grid">{documents.map(doc => <ListRow key={doc.id} icon={GLYPHS.page} title={doc.title} caption={doc.caption}
                        onOpen={() => (doc.written ? open(doc.id) : inspect(doc.id))} />)}</div>}
            </PageSection>}
            {notStarted.length > 0 && <PageSection title="Not started" note={String(notStarted.length)}>
                <div className="pf-grid">{notStarted.map(template => <ListRow key={template.id} icon={GLYPHS.page} title={template.title} caption={template.standard}
                    faded openLabel="Start" onOpen={writable ? () => setStarting(template.id) : undefined} />)}</div>
            </PageSection>}
            {starting && <NewDocumentWizard initialTemplateId={starting} initialSystemId={systemId} existingDocs={all}
                numberingPrefix={prefix} onCreate={create} onClose={() => setStarting(null)} />}
        </div>
    );
}
