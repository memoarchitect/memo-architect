import type { DhfDoc } from '../store/model-store';
import type { NewDocSpec } from './NewDocumentWizard';
import { disciplinesOf, getBuiltInTemplate } from './built-in-templates';
import { stripFrontmatterBlock } from './template-utils';

export function nextDocumentId(existing: readonly Pick<DhfDoc, 'id'>[], prefix: string, category: string) {
    const used = new Set(existing.map(doc => doc.id));
    let number = 1;
    const id = () => `${prefix}-${category}-${String(number).padStart(3, '0')}`;
    while (used.has(id())) number++;
    return id();
}

/** Used by both the project workbench and the scoped Documents page. */
export function createWorkbenchDocuments(existing: DhfDoc[], prefix: string, specs: NewDocSpec[]): DhfDoc[] {
    const created: DhfDoc[] = [];
    for (const spec of specs) {
        const id = nextDocumentId([...existing, ...created], prefix, spec.prefix);
        const body = stripFrontmatterBlock(spec.content ?? getBuiltInTemplate(spec.templateId) ?? `# ${spec.title}\n`);
        // A document from a project template says itself which discipline it is of: only MEMO's templates are looked up.
        const disciplines = spec.content ? disciplinesOf(spec.content) : [];
        const content = `---\nid: ${id}\ntitle: ${JSON.stringify(spec.title)}\ntemplate: ${JSON.stringify(spec.templateId)}\ndhf: ${spec.dhf ?? true}\n${disciplines.length ? `disciplines: ${JSON.stringify(disciplines)}\n` : ''}---\n\n${body}`;
        created.push({
            id, title: spec.title, group: spec.groupLabel, templateId: spec.templateId,
            systemId: spec.systemId, versionId: spec.versionId, content, createdAt: Date.now(), authors: '', approvers: '',
        });
    }
    return created;
}
