import { RulesEditor } from '../components/RulesEditor';
import { PageFrame } from '../components/ui/PageFrame';

/**
 * The rules a project is checked against, on a page of their own.
 *
 * Part of the regulated workspace, not an advanced surface: each rule says why
 * it exists and which clause of a standard or guidance it enforces, any rule
 * may be tailored on the record, and a project's own rules are written here.
 */
export function RulesWorkspace() {
    return (
        <PageFrame title="Rules" tone={3}
            about="What this project is checked against, and the clause each rule enforces. You may switch off, downgrade or replace any rule; the record of who decided and why is kept.">
            <div className="pf-card"><RulesEditor /></div>
        </PageFrame>
    );
}
