// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import { MemoMarkdownView, preprocessMemoWidgetFences } from '../../components/memo-markdown/MemoMarkdownView';
import { renderDashboardHtml } from '../../dhf/document-renderer';
import { useModelStore, type DhfSettings } from '../../store/model-store';
import { renderer, type Rendered } from '../../test-support/render';
import { stubCanvasBrowserApis } from '../../test-support/canvas-browser-apis';
import {
    listPresentations,
    MemoWidgetBlock,
    modelWidgetRegistry,
    parseMemoWidgetBlock,
    parsePresentationYaml,
    registerPresentation,
    registerYamlPresentation,
    unregisterPresentation,
} from '../model-widgets';
import { WidgetInsertDialog } from '../WidgetInsertDialog';

function el(id: string, kind: string, name: string, extra: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        name,
        shortId: extra.shortId ?? id.toUpperCase(),
        kind,
        construct: 'part',
        file: 'test.sysml',
        layer: extra.layer ?? 'logical',
        package: extra.package ?? 'InfusionPump',
        doc: extra.doc ?? '',
        isDefinition: false,
        attributes: extra.attributes ?? {},
        ...extra,
    };
}

function rel(type: string, sourceId: string, targetId: string): MemoRelationship {
    return { id: `${type}-${sourceId}-${targetId}`, type, sourceId, targetId, sourceEnd: 'source', targetEnd: 'target', file: 'test.sysml' };
}

function buildModel(): MemoModelDTO {
    const elements: Record<string, MemoElement> = {
        sys_pump: el('sys_pump', 'System', 'InfusionPumpSystem', { shortId: 'SYS-1' }),
        req_sw_1: el('req_sw_1', 'Requirement', 'Flow Rate Calculation', {
            shortId: 'REQ-SW-01',
            doc: 'Calculates bolus flow rate.',
            attributes: { requirementType: 'RequirementType::software', providedId: 'REQ-SW-01' },
        }),
        req_sw_2: el('req_sw_2', 'Requirement', 'Occlusion Alarm', {
            shortId: 'REQ-SW-02',
            doc: 'Triggers occlusion alarm within 2 seconds.',
            attributes: { requirementType: 'RequirementType::software', providedId: 'REQ-SW-02' },
        }),
        ver_1: el('ver_1', 'VerificationCase', 'Flow Rate Test', { shortId: 'TC-01' }),
        risk_1: el('risk_1', 'Risk', 'Over-infusion', {
            shortId: 'RSK-01',
            attributes: {
                providedId: 'RSK-01',
                acceptability: 'AcceptabilityKind::unacceptable',
                severityEstimate: 'SeverityKind::critical',
                probabilityEstimate: 'ProbabilityKind::occasional',
                rbm: 'High',
                ram: 'Medium',
            },
        }),
        risk_2: el('risk_2', 'Risk', 'Delayed alert', {
            shortId: 'RSK-02',
            attributes: {
                providedId: 'RSK-02',
                acceptability: 'AcceptabilityKind::alarp',
                severityEstimate: 'SeverityKind::serious',
                probabilityEstimate: 'ProbabilityKind::remote',
                rbm: 'Medium',
                ram: 'Low',
            },
        }),
        ctrl_1: el('ctrl_1', 'RiskControl', 'Flow Sensor Guard', { shortId: 'RC-01' }),
        fm_hw_1: el('fm_hw_1', 'FailureMode', 'Motor Driver Short', {
            shortId: 'FM-HW-01',
            attributes: { providedId: 'FM-HW-01', discipline: 'hardware', rpn: '45', acceptability: 'unacceptable' },
        }),
    };

    const relationships: MemoRelationship[] = [
        rel('VerifiedBy', 'req_sw_1', 'ver_1'),
        rel('Mitigates', 'ctrl_1', 'risk_2'),
    ];

    return {
        metadata: { modelName: 'InfusionPumpTestModel' },
        elements,
        relationships,
        diagrams: [],
        viewpoints: [],
        enumerations: [
            { name: 'SeverityKind', literals: ['negligible', 'minor', 'serious', 'critical', 'catastrophic'] },
            { name: 'ProbabilityKind', literals: ['improbable', 'remote', 'occasional', 'probable', 'frequent'] },
        ],
        registries: {
            kinds: [
                { name: 'System', layer: 'logical' },
                { name: 'Requirement', layer: 'logical' },
                { name: 'VerificationCase', layer: 'logical' },
                { name: 'Risk', layer: 'logical' },
                { name: 'RiskControl', layer: 'logical' },
                { name: 'FailureMode', layer: 'logical' },
            ],
            relationships: [
                { name: 'VerifiedBy' },
                { name: 'Mitigates' },
            ],
        },
        workspaceMembership: {
            workspaces: [{ root: 'sys_pump', name: 'InfusionPumpSystem', scope: 'system' }],
            home: {
                sys_pump: 'sys_pump',
                req_sw_1: 'sys_pump',
                req_sw_2: 'sys_pump',
                ver_1: 'sys_pump',
                risk_1: 'sys_pump',
                risk_2: 'sys_pump',
                ctrl_1: 'sys_pump',
                fm_hw_1: 'sys_pump',
            },
            membership: {
                req_sw_1: ['sys_pump'],
                req_sw_2: ['sys_pump'],
                ver_1: ['sys_pump'],
                risk_1: ['sys_pump'],
                risk_2: ['sys_pump'],
                fm_hw_1: ['sys_pump'],
            },
        },
    } as unknown as MemoModelDTO;
}

const DEFAULT_SETTINGS = {
    company: 'Acme Med',
    productName: 'InfusionPump',
    deviceType: 'Infusion Pump',
    version: '1.0',
    phase: 'Verification',
    logoUrl: '',
    compactLogoUrl: '',
    documentNumberingPrefix: 'DOC',
} as unknown as DhfSettings;

let page: Rendered;
const model = buildModel();
const show = (node: ReactNode) => page.show(<MemoryRouter>{node}</MemoryRouter>);

beforeEach(() => {
    page = renderer();
    stubCanvasBrowserApis();
    Element.prototype.scrollIntoView ??= () => undefined;
    useModelStore.setState(useModelStore.getInitialState(), true);
    useModelStore.setState({ model, connected: true, pinned: null } as never);
});

afterEach(() => {
    page.close();
    useModelStore.setState(useModelStore.getInitialState(), true);
    unregisterPresentation('hw-dfmea-sheet');
    unregisterPresentation('custom-card-grid');
    vi.unstubAllGlobals();
});

describe('model-widgets', () => {
    it('parses and renders a KPI strip widget with live counts', () => {
        const block = [
            'view: kpi',
            'title: Safety Metrics',
            'items:',
            '  - label: Unmitigated Risks',
            '    query: Risk where unmitigated',
            '    tone: danger',
            '  - label: Unverified SW Specs',
            '    query: Requirement where type=software and unverified',
            '    tone: warning',
        ].join('\n');

        show(<MemoWidgetBlock rawBlock={block} model={model} systemId="sys_pump" />);

        const text = page.container.textContent ?? '';
        expect(text).toContain('Safety Metrics');
        expect(text).toContain('Unmitigated Risks');
        expect(text).toContain('Unverified SW Specs');
        const values = [...page.container.querySelectorAll('.uc-kpi strong')].map(n => n.textContent);
        expect(values).toEqual(['1', '1']);
    });

    it('renders a sheet widget with columns and grouped headers', () => {
        const block = [
            'view: sheet',
            'title: Elevated Risks',
            'query: Risk where acceptability in (alarp, unacceptable)',
            'columns: [providedId, name, rbm, ram, acceptability]',
            'groupHeaders:',
            '  - label: Identification',
            '    columns: [providedId, name]',
            '  - label: Risk Evaluation',
            '    columns: [rbm, ram, acceptability]',
        ].join('\n');

        show(<MemoWidgetBlock rawBlock={block} model={model} systemId="sys_pump" />);

        const text = page.container.textContent ?? '';
        expect(text).toContain('Elevated Risks');
        expect(text).toContain('Identification');
        expect(text).toContain('Risk Evaluation');
        expect(text).toContain('Over-infusion');
        expect(text).toContain('Delayed alert');
    });

    it('renders an explorer widget with ModelExplorerList and ElementInspector', async () => {
        const block = [
            'view: explorer',
            'title: Software Requirements',
            'query: Requirement where type=software',
        ].join('\n');

        show(<MemoWidgetBlock rawBlock={block} model={model} systemId="sys_pump" />);

        // Explorer starts in package-folder mode with the first element selected in the inspector
        expect(page.container.textContent).toContain('Software Requirements');
        expect(page.container.textContent).toContain('InfusionPump');
        expect(page.container.textContent).toContain('Calculates bolus flow rate.');

        // Expand the InfusionPump folder to reveal both software requirements
        const folderItem = page.container.querySelector<HTMLElement>('[role="treeitem"]');
        expect(folderItem).toBeTruthy();
        await act(async () => { folderItem!.click(); });

        const expandedText = page.container.textContent ?? '';
        expect(expandedText).toContain('Flow Rate Calculation');
        expect(expandedText).toContain('Occlusion Alarm');
    });

    it('renders bars and donut widgets grouped by a field', () => {
        const barsBlock = [
            'view: bars',
            'title: Risks by Acceptability',
            'query: Risk',
            'groupBy: acceptability',
        ].join('\n');

        show(<MemoWidgetBlock rawBlock={barsBlock} model={model} systemId="sys_pump" />);
        expect(page.container.textContent).toContain('Risks by Acceptability');
        expect(page.container.textContent).toContain('Alarp');
        expect(page.container.textContent).toContain('Unacceptable');

        const donutBlock = [
            'view: donut',
            'title: Risk Share',
            'query: Risk',
            'groupBy: acceptability',
        ].join('\n');
        show(<MemoWidgetBlock rawBlock={donutBlock} model={model} systemId="sys_pump" />);
        expect(page.container.querySelectorAll('.ui-donut').length).toBe(2);
    });

    it('renders risk and trace matrix widgets', () => {
        const riskMatrix = [
            'view: matrix',
            'title: System Risk Matrix',
            'query: Risk',
        ].join('\n');
        show(<MemoWidgetBlock rawBlock={riskMatrix} model={model} systemId="sys_pump" />);
        expect(page.container.textContent).toContain('System Risk Matrix');
        expect(page.container.textContent).toContain('Initial (pre-control)');

        const traceMatrix = [
            'view: matrix',
            'title: Requirement Verification Matrix',
            'matrixMode: trace',
            'rows: Requirement',
            'cols: VerificationCase',
            'relation: VerifiedBy',
        ].join('\n');
        show(<MemoWidgetBlock rawBlock={traceMatrix} model={model} systemId="sys_pump" />);
        expect(page.container.textContent).toContain('Requirement Verification Matrix');
        expect(page.container.textContent).toContain('REQ-SW-01');
        expect(page.container.textContent).toContain('TC-01');
    });

    it('supports declarative YAML presentation presets via registerYamlPresentation', () => {
        const yaml = [
            'name: hw-dfmea-sheet',
            'label: HW dFMEA Sheet',
            'extends: sheet',
            'title: Hardware dFMEA',
            'columns: [providedId, name, discipline, rpn, acceptability]',
            'groupHeaders:',
            '  - label: Failure Mode',
            '    columns: [providedId, name]',
            '  - label: Assessment',
            '    columns: [discipline, rpn, acceptability]',
            'badgeRules:',
            '  acceptability:',
            '    unacceptable: bad',
        ].join('\n');

        const parsed = parsePresentationYaml(yaml);
        expect(parsed.name).toBe('hw-dfmea-sheet');
        expect(parsed.extends).toBe('sheet');
        expect(parsed.groupHeaders).toHaveLength(2);

        registerYamlPresentation(yaml);
        expect(listPresentations().some(p => p.type === 'hw-dfmea-sheet')).toBe(true);

        const widgetBlock = [
            'view: hw-dfmea-sheet',
            'query: FailureMode where discipline=hardware and rpn >= 20',
        ].join('\n');
        show(<MemoWidgetBlock rawBlock={widgetBlock} model={model} systemId="sys_pump" />);
        const text = page.container.textContent ?? '';
        expect(text).toContain('Hardware dFMEA');
        expect(text).toContain('Motor Driver Short');
        expect(text).toContain('45');
    });

    it('supports code-level custom presentation plugins via registerPresentation', () => {
        registerPresentation({
            type: 'custom-card-grid',
            label: 'Custom Card Grid',
            icon: '❖',
            optionsSchema: [{ key: 'density', label: 'Density', type: 'select', options: ['compact', 'comfortable'] }],
            render: ({ elements, spec }) => (
                <div data-testid="custom-plugin" data-density={spec.options.density ?? 'default'}>
                    {elements.map(e => <span key={e.id}>{e.name}</span>)}
                </div>
            ),
        });

        expect(listPresentations().some(p => p.type === 'custom-card-grid')).toBe(true);

        const block = [
            'view: custom-card-grid',
            'title: Custom Cards',
            'query: Risk',
            'density: compact',
        ].join('\n');
        show(<MemoWidgetBlock rawBlock={block} model={model} systemId="sys_pump" />);
        const pluginEl = page.container.querySelector('[data-testid="custom-plugin"]');
        expect(pluginEl).toBeTruthy();
        expect(pluginEl?.getAttribute('data-density')).toBe('compact');
        expect(pluginEl?.textContent).toContain('Over-infusion');
    });

    it('renders fenced ```memo-widget``` blocks end-to-end through MemoMarkdownView', () => {
        const md = [
            '# Safety Board',
            '',
            '```memo-widget',
            'view: kpi',
            'title: Board KPIs',
            'items:',
            '  - label: Open Risks',
            '    query: Risk where unmitigated',
            '    tone: danger',
            '```',
        ].join('\n');

        const html = renderDashboardHtml(preprocessMemoWidgetFences(md), model, DEFAULT_SETTINGS);
        const widgets = modelWidgetRegistry(model, 'sys_pump');
        show(<MemoMarkdownView html={html} model={model} widgets={widgets} />);

        const text = page.container.textContent ?? '';
        expect(text).toContain('Safety Board');
        expect(text).toContain('Board KPIs');
        expect(text).toContain('Open Risks');
    });

    it('WidgetInsertDialog shows live query preview and inserts a formatted memo-widget block', async () => {
        const onInsert = vi.fn();
        const onClose = vi.fn();
        show(<WidgetInsertDialog model={model} systemId="sys_pump" onInsert={onInsert} onClose={onClose} />);

        // Default query is "Requirement" -> 2 requirements in sys_pump
        expect(page.container.textContent).toContain('2 matching elements');

        const insertBtn = [...page.container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Insert widget');
        expect(insertBtn).toBeTruthy();
        await act(async () => { insertBtn!.click(); });

        expect(onInsert).toHaveBeenCalledTimes(1);
        const inserted = onInsert.mock.calls[0][0] as string;
        expect(inserted).toContain('```memo-widget');
        expect(inserted).toContain('view: sheet');
        expect(inserted).toContain('query: Requirement');
        expect(parseMemoWidgetBlock(inserted.replace(/```memo-widget\n|```/g, '')).view).toBe('sheet');
    });
});
