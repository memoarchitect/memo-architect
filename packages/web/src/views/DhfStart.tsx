// What the documents page opens on when no document is open: the documents a design history file is expected to
// hold, by category, each either written (it opens) or not started (it starts one from its MEMO template). The
// categories and templates are the ones the ontology ships (dhf/dhf-groups.ts), not a list kept here.

import { useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { DHF_GROUPS, type DhfTemplate } from '../dhf/dhf-groups';
import { NewDocumentWizard, type NewDocSpec } from '../dhf/NewDocumentWizard';
import { createWorkbenchDocuments } from '../dhf/workbench-documents';
import { PageFrame, PageSection } from '../components/ui/PageFrame';
import { GLYPHS, ListRow, toneOf } from '../components/ui/Cards';

export function DhfStart({ onSettings }: { onSettings: () => void }) {
    const documents = useModelStore(s => s.dhfDocuments);
    const addDhfDocument = useModelStore(s => s.addDhfDocument);
    const setActiveView = useModelStore(s => s.setActiveView);
    const settings = useModelStore(s => s.dhfSettings);
    const connected = useModelStore(s => s.connected);
    const [wizard, setWizard] = useState<{ groupId?: string } | null>(null);

    const byTemplate = useMemo(() => {
        const found = new Map<string, string[]>();
        for (const doc of documents) found.set(doc.templateId, [...(found.get(doc.templateId) ?? []), doc.id]);
        return found;
    }, [documents]);
    const expected = DHF_GROUPS.flatMap(group => group.templates).length;
    const written = DHF_GROUPS.flatMap(group => group.templates).filter(template => byTemplate.has(template.id)).length;

    const create = (specs: NewDocSpec[]) => {
        const created = createWorkbenchDocuments(documents, settings.documentNumberingPrefix || 'DOC', specs);
        created.forEach(addDhfDocument);
        if (created.length) setActiveView({ type: 'dhf-document', docId: created[0].id });
        setWizard(null);
    };
    const caption = (template: DhfTemplate) => {
        const ids = byTemplate.get(template.id);
        return [ids ? `Written: ${ids.join(', ')}` : 'Not started', template.standard].filter(Boolean).join(' · ');
    };

    return (
        <PageFrame title="Documents" tone={1}
            about={`The documents a design history file is expected to hold, and where each stands: ${written} of ${expected} written. A document is written from its template and fills its tables from the model.`}
            tools={<>
                <button type="button" className="ui-pill" disabled={!connected} onClick={() => setWizard({})}>New document</button>
                <button type="button" className="ui-pill" onClick={onSettings}>Document settings</button>
            </>}>
            {DHF_GROUPS.filter(group => group.templates.length > 0).map(group => (
                <PageSection key={group.id} title={group.label}>
                    <div className="pf-grid">{group.templates.map((template, i) => {
                        const ids = byTemplate.get(template.id);
                        return <ListRow key={template.id} icon={GLYPHS.page} tone={toneOf(i)} title={template.title} caption={caption(template)} faded={!ids} openLabel={ids ? 'Open' : 'Start'}
                            onOpen={ids ? () => setActiveView({ type: 'dhf-document', docId: ids[0] }) : connected ? () => setWizard({ groupId: group.id }) : undefined} />;
                    })}</div>
                </PageSection>
            ))}
            {wizard && (
                <NewDocumentWizard initialGroupId={wizard.groupId} existingDocs={documents}
                    numberingPrefix={settings.documentNumberingPrefix || 'DOC'} onCreate={create} onClose={() => setWizard(null)} />
            )}
        </PageFrame>
    );
}
