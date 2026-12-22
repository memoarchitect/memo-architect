// Design Review: where the design stands for a review, counted from the model. Requirements verified and satisfied,
// hazards mitigated, test cases that verify something, then what the model holds by layer and its main parts.
// Every kind and link is asked of the ontology (`operationalConforms`), never matched by name.

import { useMemo } from 'react';
import { useModelStore } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import type { MemoModelDTO } from '@engine/browser';
import { relationshipsOfType, operationalConforms } from '@engine/browser';
import { ontologyLabel } from '../lib/ontology-labels';
import * as elementColors from '../lib/element-colors';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { Donut } from '../components/ui/Donut';
import { Bar, Bars, GLYPHS, ListColumn, ListRow, toneOf } from '../components/ui/Cards';
import { SystemArtwork } from './SystemArtwork';
import { STAT_COLOR, statTone } from '../styles/tokens';
import './home-dashboard.css';
import './review-dashboard.css';

/** The model's elements of a kind or of any kind that specializes it, as the ontology states it; definitions left out. */
function elementsOf(model: MemoModelDTO, ...kinds: string[]): MemoModelDTO['elements'][string][] {
    return Object.values(model.elements).filter(el => !el.isDefinition && kinds.some(kind => operationalConforms(model, el.id, kind)));
}

export interface ReviewNumbers {
    requirements: number;
    verified: number;
    satisfied: number;
    hazards: number;
    mitigated: number;
    riskControls: number;
    tests: number;
    testsVerifying: number;
}

/** What the review counts. A requirement is verified by a test case and satisfied by the design; a hazard is mitigated. */
export function reviewNumbers(model: MemoModelDTO): ReviewNumbers {
    const requirements = elementsOf(model, 'MemoRequirementElement');
    const verifiedBy = relationshipsOfType(model, 'verifiedBy');
    const verified = new Set(verifiedBy.map(r => r.sourceId));
    const satisfied = new Set(relationshipsOfType(model, 'satisfiedBy').map(r => r.sourceId));
    const hazards = elementsOf(model, 'Hazard');
    const mitigated = new Set(relationshipsOfType(model, 'mitigates').map(r => r.targetId));
    const tests = elementsOf(model, 'MemoVerificationCase');
    const verifying = new Set(verifiedBy.map(r => r.targetId));
    return {
        requirements: requirements.length,
        verified: requirements.filter(req => verified.has(req.id)).length,
        satisfied: requirements.filter(req => satisfied.has(req.id)).length,
        hazards: hazards.length,
        mitigated: hazards.filter(hazard => mitigated.has(hazard.id)).length,
        riskControls: elementsOf(model, 'RiskControlMeasure').length,
        tests: tests.length,
        testsVerifying: tests.filter(test => verifying.has(test.id)).length,
    };
}

const share = (part: number, whole: number) => whole > 0 ? (part / whole) * 100 : 0;

function CoverageCard({ label, part, whole, empty, onOpen }: {
    label: string; part: number; whole: number; empty: string; onOpen: () => void;
}) {
    const percent = share(part, whole);
    return (
        <button type="button" className="hd-stat rv-cover" onClick={onOpen}>
            <span className="hd-stat-label">{label}</span>
            {whole > 0
                ? <span className="rv-cover-body"><Donut percent={percent} color={STAT_COLOR[statTone(percent)]} label={label} size={76} /><span className="rv-cover-count">{part} of {whole}</span></span>
                : <span className="rv-cover-none">{empty}</span>}
        </button>
    );
}

export function ReviewDashboard() {
    const model = useScopedModel();
    const setActiveView = useModelStore(s => s.setActiveView);
    const completeness = useModelStore(s => s.completeness);
    const numbers = useMemo(() => model ? reviewNumbers(model) : undefined, [model]);
    const parts = useMemo(() => model ? elementsOf(model, 'System', 'LogicalComponent', 'PhysicalElement', 'SoftwareElement').slice(0, 8) : [], [model]);
    const layers = useMemo(() => {
        const counts = new Map<string, number>();
        for (const el of Object.values(model?.elements ?? {})) counts.set(el.layer, (counts.get(el.layer) ?? 0) + 1);
        const label = (id: string) => completeness?.layers.find(layer => layer.layerId === id)?.layerLabel ?? id;
        return [...counts].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, label: label(id), count }));
    }, [model, completeness]);

    if (!model || !numbers) {
        return <PageFrame title="Design review"><PageEmpty title="The model is not loaded yet" /></PageFrame>;
    }
    const trace = () => setActiveView({ type: 'traceability' });
    const widest = Math.max(1, ...layers.map(layer => layer.count));
    const registries = model.registries;

    return (
        <PageFrame title="Design review" tone={1} art={<SystemArtwork compact variant={1} />}
            about="Where the design stands for a review: which requirements are verified and built, which hazards are controlled, and what each test checks.">
            <PageSection title="Coverage" note="Counted from the links in the model">
                <div className="hd-stats rv-covers">
                    <CoverageCard label="Requirements verified by a test" part={numbers.verified} whole={numbers.requirements}
                        empty="No requirements yet" onOpen={trace} />
                    <CoverageCard label="Requirements satisfied by the design" part={numbers.satisfied} whole={numbers.requirements}
                        empty="No requirements yet" onOpen={trace} />
                    <CoverageCard label="Hazards with a control" part={numbers.mitigated} whole={numbers.hazards}
                        empty="No hazards yet" onOpen={() => setActiveView({ type: 'analysis' })} />
                    <CoverageCard label="Test cases that verify a requirement" part={numbers.testsVerifying} whole={numbers.tests}
                        empty="No test cases yet" onOpen={trace} />
                </div>
            </PageSection>

            <PageSection title="What the model holds">
                <div className="hd-stats">
                    {([['Requirements', numbers.requirements], ['Hazards', numbers.hazards], ['Risk controls', numbers.riskControls],
                        ['Test cases', numbers.tests], ['Elements', Object.keys(model.elements).length]] as const).map(([label, value]) =>
                        <div key={label} className="hd-stat"><span className="hd-stat-label">{label}</span><span className="hd-stat-value">{value}</span></div>)}
                </div>
            </PageSection>

            <div className="rv-two">
                <PageSection title="By layer">
                    {layers.length
                        ? <Bars title="Elements">{layers.map(layer =>
                            <Bar key={layer.id} label={layer.label} count={layer.count} share={layer.count / widest} color={elementColors.layerColor(layer.id)} />)}</Bars>
                        : <PageEmpty title="Nothing in the model yet" />}
                </PageSection>
                <PageSection title="Main parts" note={parts.length ? undefined : 'None yet'}>
                    {parts.length > 0 && <ListColumn>{parts.map((el, index) =>
                        <ListRow key={el.id} icon={GLYPHS.element} tone={toneOf(index)} title={el.name} caption={ontologyLabel(registries, el.kind)}
                            onOpen={() => setActiveView({ type: 'element-detail', elementId: el.id })} />)}</ListColumn>}
                </PageSection>
            </div>
        </PageFrame>
    );
}
