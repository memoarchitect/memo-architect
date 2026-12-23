import { useLocation, useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { exploreRoots } from '../lib/hierarchy-explore';
import { WorkbenchToolbar } from './WorkbenchToolbar';
import { OPEN_AI_CHAT } from './FloatingAiChat';
import { systemOnPage } from '../view-routes';
import { useShownSystem } from './ShownSystem';
import { isFeatureEnabled } from '../config/feature-flags';

export interface UnifiedTopBarProps {
    problemsOpen: boolean;
    onToggleProblems: () => void;
}

export function UnifiedTopBar({ problemsOpen, onToggleProblems }: UnifiedTopBarProps) {
    const model = useModelStore(s => s.model);
    const { pathname, search } = useLocation();
    const chosen = useModelStore(s => s.workspace);
    const shown = useShownSystem(s => s.id);
    const workspace = shown === undefined ? systemOnPage(pathname, search, chosen) : shown;
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const validation = useModelStore(s => s.validation);
    const completeness = useModelStore(s => s.completeness);
    const navigate = useNavigate();
    const violationCount = validation?.violations?.length ?? 0;
    const completenessPct = typeof completeness?.overall === 'number' ? Math.round(completeness.overall) : null;

    const activePart = (() => {
        if (!model) return null;
        if (workspace && model.elements[workspace]) {
            const el = model.elements[workspace];
            return { id: el.id, name: el.name || el.id };
        }
        const root = exploreRoots(model)[0];
        if (root) return { id: root.targetId, name: root.name };
        return null;
    })();

    return (
        <WorkbenchToolbar health={<>
            <button type="button" className="us-action us-health" onClick={onToggleProblems}
                title="Validation problems and completeness" aria-expanded={problemsOpen}>
                <ShieldSvg />
                {completenessPct !== null && <span>{completenessPct}%</span>}
                {violationCount > 0 && <span className="us-badge-warn">{violationCount}</span>}
            </button>
            {/* The model assistant opens from the header, so nothing floats over a page's own buttons. */}
            {isFeatureEnabled('ai-tools') && (
                <button type="button" className="us-action" onClick={() => window.dispatchEvent(new Event(OPEN_AI_CHAT))}
                    title="Ask the model assistant" aria-label="Ask the model assistant">
                    <ChatSvg />
                </button>
            )}
        </>}>
            {activePart && (
                <button type="button" className="us-part" title={`${activePart.name} — Part home`}
                    onClick={() => {
                        setActiveMode('dashboard');
                        setActiveView({ type: 'explore', nodeId: activePart.id });
                        navigate(`/explore?node=${encodeURIComponent(activePart.id)}`);
                    }}>
                    {activePart.name}
                </button>
            )}
        </WorkbenchToolbar>
    );
}

function ShieldSvg() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" />
            <path d="m9 12 2 2 4-4" />
        </svg>
    );
}

function ChatSvg() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
    );
}
