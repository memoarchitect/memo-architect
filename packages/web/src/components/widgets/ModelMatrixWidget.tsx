// Two matrices of model elements: risks by severity and probability, before and after control, and what of one kind is
// linked to what of another. `MatrixGrid` draws both.

import { useMemo, useState } from 'react';
import { toModelType, type MemoElement, type MemoModelDTO, type MemoRelationship } from '@engine/browser';
import { defaultContainmentTypes } from '../../analysis/dsm-hierarchy';
import { ontologyLabel } from '../../lib/ontology-labels';
import { valueText } from '../../lib/soup-view';
import { traceLinks } from '../../lib/trace-axis';
import { useModelStore } from '../../store/model-store';
import { STAT_COLOR } from '../../styles/tokens';
import { MatrixGrid, type MatrixAxis } from '../ui-core';
import { Segmented } from '../ui/Controls';
import './widgets.css';

export type RiskStage = 'initial' | 'residual';

interface RiskMatrixProps {
    matrix: 'risk';
    label?: string;
    risks: readonly MemoElement[];
    /** The estimates shown, when the page keeps it. */
    stage?: RiskStage;
    onStage?: (stage: RiskStage) => void;
    /** Opens the risks in a cell. */
    onOpen?: (risks: readonly MemoElement[]) => void;
}

interface TraceMatrixProps {
    matrix: 'trace';
    label: string;
    /** What the rows and the columns are: `Requirements`, `Tests`. */
    rowLabel: string;
    columnLabel: string;
    rows: readonly MemoElement[];
    columns: readonly MemoElement[];
    /** The relationships that count, in either direction; any but containment when left out. */
    linkTypes?: readonly string[];
    onOpen?: (row: MemoElement, column: MemoElement) => void;
}

export type ModelMatrixWidgetProps = RiskMatrixProps | TraceMatrixProps;

/** Every cell is drawn, so a matrix larger than this is asked to be narrowed. The traceability page builds larger ones. */
export const MATRIX_MAX_CELLS = 4_000;

const words = (member: string) => { const text = valueText(member).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1); };
const memberOf = (value: string | undefined) => value?.split('::').pop()?.trim() || undefined;

export interface RiskGrid {
    /** The scales, lowest first, as the model declares them. */
    severities: readonly string[];
    probabilities: readonly string[];
    at: (severity: string, probability: string) => MemoElement[];
    /** Risks with no estimate, or one that is not on the scale. */
    unplaced: MemoElement[];
    /** Risks shown after control at the estimate made before it, because no other is recorded. */
    carried: MemoElement[];
}

/** The scale these values are on: the enumeration they name, else the ontology's own. */
function scaleOf(model: MemoModelDTO, values: readonly (string | undefined)[], usual: string): readonly string[] {
    const named = values.find(value => value?.includes('::'))?.split('::').at(-2);
    const find = (name: string | undefined) => model.enumerations?.find(entry => entry.name === name)?.literals;
    return find(named) ?? find(usual) ?? [];
}

export function riskGrid(model: MemoModelDTO, risks: readonly MemoElement[], stage: RiskStage): RiskGrid {
    const estimate = (risk: MemoElement, of: 'severity' | 'probability') => {
        const before = risk.attributes?.[`${of}Estimate`], after = risk.attributes?.[of === 'severity' ? 'residualSeverityEstimate' : 'residualProbabilityEstimate'];
        return { value: stage === 'residual' && after ? after : before, carried: stage === 'residual' && !after };
    };
    const read = risks.map(risk => ({ risk, severity: estimate(risk, 'severity'), probability: estimate(risk, 'probability') }));
    const severities = scaleOf(model, read.map(({ severity }) => severity.value), 'SeverityKind');
    const probabilities = scaleOf(model, read.map(({ probability }) => probability.value), 'ProbabilityKind');
    const on = (scale: readonly string[], value: string | undefined) => scale.find(member => member.toLowerCase() === memberOf(value)?.toLowerCase());
    const cells = new Map<string, MemoElement[]>(), unplaced: MemoElement[] = [], carried: MemoElement[] = [];
    for (const { risk, severity, probability } of read) {
        const row = on(severities, severity.value), column = on(probabilities, probability.value);
        if (!row || !column) { unplaced.push(risk); continue; }
        if (severity.carried && probability.carried) carried.push(risk);
        const key = `${row}|${column}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(risk);
    }
    return { severities, probabilities, at: (severity, probability) => cells.get(`${severity}|${probability}`) ?? [], unplaced, carried };
}

/** A cell's score, and its colour: severity from 1 and probability from 0, added, as the risk page scores them. */
export function riskScore(severity: number, probability: number): { score: number; color: string } {
    const score = severity + 1 + probability;
    return { score, color: score > 7 ? STAT_COLOR.bad : score >= 6 ? STAT_COLOR.warn : STAT_COLOR.good };
}

const several = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function RiskMatrix({ model, label = 'Risk matrix', risks, stage, onStage, onOpen }: RiskMatrixProps & { model: MemoModelDTO }) {
    const [own, setOwn] = useState<RiskStage>('initial');
    const [open, setOpen] = useState<{ row: string; column: string }>();
    const shown = stage ?? own;
    const grid = useMemo(() => riskGrid(model, risks, shown), [model, risks, shown]);
    if (!grid.severities.length || !grid.probabilities.length) return <p className="uc-empty" role="status">The model declares no scale of severity and probability.</p>;
    return <div className="mw-matrix">
        <Segmented label="Matrix score stage" value={shown} onChange={next => { setOwn(next); setOpen(undefined); onStage?.(next); }}
            options={[{ value: 'initial', label: 'Initial (pre-control)' }, { value: 'residual', label: 'Residual (post-control)' }]} />
        <MatrixGrid label={label} selected={open}
            rows={{ label: 'Severity', entries: grid.severities.map(id => ({ id, label: words(id) })).reverse() }}
            columns={{ label: 'Probability', entries: grid.probabilities.map(id => ({ id, label: words(id) })) }}
            cell={(severity, probability) => {
                const { score, color } = riskScore(grid.severities.indexOf(severity), grid.probabilities.indexOf(probability));
                return { items: grid.at(severity, probability), color, note: `score ${score}` };
            }}
            onOpen={onOpen && ((items, row, column) => { setOpen({ row, column }); onOpen(items); })}
            legend={<p className="mw-note">
                The colour is the score, severity and probability added. Whether a risk is acceptable is recorded on the risk.
                {grid.unplaced.length > 0 && <> {several(grid.unplaced.length, 'risk has', 'risks have')} no estimate on these scales
                    {onOpen ? <>: <button type="button" className="uc-link" onClick={() => { setOpen(undefined); onOpen(grid.unplaced); }}>show</button>.</> : '.'}</>}
                {grid.carried.length > 0 && <> {several(grid.carried.length, 'risk has', 'risks have')} no residual estimate and {grid.carried.length === 1 ? 'stands' : 'stand'} at the initial one.</>}
            </p>} />
    </div>;
}

const axis = (label: string, elements: readonly MemoElement[]): MatrixAxis =>
    ({ label, entries: elements.map(({ id, displayId, shortId, name }) => ({ id, label: displayId ?? shortId ?? name, title: name })) });

function TraceMatrix({ model, label, rowLabel, columnLabel, rows, columns, linkTypes, onOpen }: TraceMatrixProps & { model: MemoModelDTO }) {
    const cells = rows.length * columns.length, tooMany = cells > MATRIX_MAX_CELLS;
    const { between, unlinked } = useMemo(() => {
        const found = new Map<string, MemoRelationship[]>();
        if (tooMany) return { between: found, unlinked: 0 };
        const wanted = new Set(linkTypes?.map(toModelType)), containment = new Set(defaultContainmentTypes(model));
        const types = [...new Set(model.relationships.map(({ type }) => type))].filter(type => wanted.has(toModelType(type)));
        const { byRow } = linkTypes && types.length === 0 ? { byRow: new Map<string, string[]>() } : traceLinks(model, rows.map(({ id }) => id), columns.map(({ id }) => id), types);
        for (const [row, linked] of byRow) for (const column of linked) found.set(`${row}|${column}`, []);
        for (const link of model.relationships) {
            if (containment.has(link.type) || (types.length > 0 && !types.includes(link.type))) continue;
            found.get(`${link.sourceId}|${link.targetId}`)?.push(link);
            found.get(`${link.targetId}|${link.sourceId}`)?.push(link);
        }
        return { between: found, unlinked: rows.filter(({ id }) => !byRow.has(id)).length };
    }, [model, rows, columns, linkTypes, tooMany]);
    if (rows.length === 0 || columns.length === 0) return <p className="uc-empty" role="status">There are no {(rows.length === 0 ? rowLabel : columnLabel).toLowerCase()} to trace.</p>;
    if (tooMany) return <p className="uc-empty" role="status">{`${rows.length.toLocaleString('en')} rows × ${columns.length.toLocaleString('en')} columns is more than the ${MATRIX_MAX_CELLS.toLocaleString('en')} cells this matrix draws. Narrow the rows or the columns.`}</p>;
    return <MatrixGrid label={label} rows={axis(rowLabel, rows)} columns={axis(columnLabel, columns)}
        cell={(row, column) => {
            const links = between.get(`${row}|${column}`);
            return links && { items: links, note: [...new Set(links.map(({ type }) => ontologyLabel(model.registries, type)))].join(', ') };
        }}
        onOpen={onOpen && ((_, row, column) => onOpen(model.elements[row], model.elements[column]))}
        legend={<p className="mw-note">{unlinked === 0 ? 'Every row has a link.' : `${unlinked} of ${several(rows.length, 'row has', 'rows have')} no link.`}</p>} />;
}

export function ModelMatrixWidget(props: ModelMatrixWidgetProps) {
    const model = useModelStore(state => state.model);
    if (!model) return null;
    return props.matrix === 'risk' ? <RiskMatrix {...props} model={model} /> : <TraceMatrix {...props} model={model} />;
}
