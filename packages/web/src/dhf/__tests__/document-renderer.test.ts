// ─── DHF Document Renderer Tests ─────────────────────────────────────────────
//
// Markdown block parsing (tables, lists, paragraphs) and memo directive
// resolution ({{project.*}}, memo-query, approval block).
// ─────────────────────────────────────────────────────────────────────────────

import { describe, it, expect } from 'vitest';
import { renderMarkdownBody, renderDhfDocumentHtml } from '../document-renderer';
import type { DhfDoc, DhfSettings } from '../../store/model-store';
import type { MemoModelDTO } from '@engine/browser';

const settings = (over: Partial<DhfSettings> = {}): DhfSettings => ({
    company: 'Acme Medical', product: 'GPCA Pump', deviceType: 'Infusion pump',
    version: '1.0', phase: 'design', logoUrl: '', compactLogoUrl: '',
    primaryColor: '#1B3A4B', compactMode: false, headerTemplate: '', footerTemplate: '',
    documentNumberingPrefix: 'DOC', ...over,
});

const doc = (over: Partial<DhfDoc> = {}): DhfDoc => ({
    id: 'DOC-UN-001', title: 'User Needs', group: 'Requirements',
    templateId: '21cfr820/user-needs', content: '', createdAt: 0,
    authors: 'Jane Smith | Lead Engineer', approvers: '', ...over,
});

const model = {
    elements: {
        H1: { id: 'H1', name: 'AirInLine', kind: 'Hazard', layer: 'risk' },
        H2: { id: 'H2', name: 'Overdose', kind: 'Hazard', layer: 'risk' },
    },
} as unknown as MemoModelDTO;

// A model with links, for `select: relationships`. Rows are the links; the
// preview has to resolve both ends the way the CLI executor does, or a
// conformance table shows the `empty:` message here and real rows on export.
const relModel = {
    elements: {
        R1: { id: 'R1', name: 'OcclusionDetection', kind: 'Requirement', layer: 'implementation' },
        C1: { id: 'C1', name: 'IEC62304Clause5_2_2', kind: 'StandardClause', layer: 'artifacts' },
    },
    relationships: [
        { id: 'l1', type: 'conformsTo', sourceId: 'R1', sourceEnd: 'a', targetId: 'C1', targetEnd: 'b', file: 'x.sysml' },
    ],
} as unknown as MemoModelDTO;

describe('renderMarkdownBody', () => {
    it('renders a pipe table with header into thead/tbody', () => {
        const html = renderMarkdownBody([
            '| Standard | Notes |',
            '| --- | --- |',
            '| ISO 14971 | Risk management |',
            '| IEC 62304 | Software lifecycle |',
        ].join('\n'));
        expect(html).toContain('<thead><tr><th>Standard</th><th>Notes</th></tr></thead>');
        expect(html).toContain('<td>ISO 14971</td><td>Risk management</td>');
        expect(html).toContain('<td>IEC 62304</td><td>Software lifecycle</td>');
        expect(html).not.toContain('---');
    });

    it('wraps consecutive list items in ul/ol', () => {
        const html = renderMarkdownBody('- alpha\n- beta\n\n1. one\n2. two\n');
        expect(html).toContain('<ul><li>alpha</li><li>beta</li></ul>');
        expect(html).toContain('<ol><li>one</li><li>two</li></ol>');
    });

    it('wraps loose text in paragraphs and applies inline formatting', () => {
        const html = renderMarkdownBody('This is **bold** and `code`.\n\nSecond paragraph.');
        expect(html).toContain('<p>This is <strong>bold</strong> and <code>code</code>.</p>');
        expect(html).toContain('<p>Second paragraph.</p>');
    });

    it('passes raw HTML lines through unchanged', () => {
        const html = renderMarkdownBody('<div class="query-preview">x</div>\n\ntext');
        expect(html).toContain('<div class="query-preview">x</div>');
        expect(html).toContain('<p>text</p>');
    });

    it('renders headings, hr, blockquote and code fences', () => {
        const html = renderMarkdownBody('# Title\n\n---\n\n> quoted\n\n```\nlet x = 1;\n```');
        expect(html).toContain('<h1>Title</h1>');
        expect(html).toContain('<hr>');
        expect(html).toContain('<blockquote>quoted</blockquote>');
        expect(html).toContain('<pre><code>let x = 1;</code></pre>');
    });
});

describe('renderDhfDocumentHtml', () => {
    it('substitutes {{project.*}} values and flags missing ones', () => {
        const html = renderDhfDocumentHtml(
            'Product: {{project.product}} / Phase: {{project.phase}}',
            null, settings({ phase: '' }), doc(),
        );
        expect(html).toContain('GPCA Pump');
        expect(html).toContain('directive-error');
        expect(html).toContain('{{project.phase}}');
    });

    it('executes memo-query blocks against the model', () => {
        const md = '```memo-query\nkind: Hazard\ndisplay: table\n```';
        const html = renderDhfDocumentHtml(md, model, settings(), doc());
        expect(html).toContain('AirInLine');
        expect(html).toContain('Overdose');
        expect(html).toContain('query-preview');
    });

    it('shows a quantity column in the named unit, as the exported document does', () => {
        const withUnits = {
            elements: { C1: { id: 'C1', name: 'Loop', kind: 'SoftwareComponent', layer: 'implementation', attributes: { wcetMs: '1 [s]' } } },
            registries: { relationships: [], kinds: [], unitTable: { prefixes: { milli: 0.001 }, units: { second: { factor: 1, powers: { s: 1 } }, s: { factor: 1, powers: { s: 1 } } }, symbols: { prefixes: {}, units: {} } } },
        } as unknown as MemoModelDTO;
        const md = '```memo-query\nkind: SoftwareComponent\ncolumns: name, wcetMs in milli*second\n```';
        const html = renderDhfDocumentHtml(md, withUnits, settings(), doc());
        expect(html).toContain('<th>wcetMs (milli*second)</th>');
        expect(html).toContain('<td>1000</td>');
    });

    it('writes a graph query as the export does, and says what is wrong with one', () => {
        const render = (query: string) => renderDhfDocumentHtml(`\`\`\`memo-query\nquery: ${query}\n\`\`\``, model, settings(), doc());
        expect(render('MATCH (h:Hazard) RETURN COUNT(h) AS Total')).toContain('<th>Total</th>');
        expect(render('MATCH (h:Hazard) RETURN x.name')).toContain('`x` is not a variable');
    });

    it('shows the groups of a grouped table, as the export does', () => {
        const ports = { elements: {
            pump: { id: 'pump', name: 'Pump', kind: 'Part', construct: 'part', layer: 'logical', attributes: {} },
            flow: { id: 'flow', name: 'flowOut', kind: 'LogicalPort', construct: 'port', owner: 'pump', layer: 'logical', attributes: {} },
        } } as unknown as MemoModelDTO;
        const html = renderDhfDocumentHtml('```memo-query\nkind: LogicalPort\ndisplay: grouped\ngroup_by: component\ncolumns: name\n```', ports, settings(), doc());
        expect(html).toContain('Pump (1)');
        expect(html).toContain('<td>flowOut</td>');
    });

    it('renders memo-query count display', () => {
        const md = '```memo-query\nkind: Hazard\ndisplay: count\nlabel: Total hazards\n```';
        const html = renderDhfDocumentHtml(md, model, settings(), doc());
        expect(html).toContain('<strong>2</strong>');
        expect(html).toContain('Total hazards');
    });

    it('shows 0 for a count of nothing', () => {
        const html = renderDhfDocumentHtml('```memo-query\nkind: Nothing\ndisplay: count\nlabel: Total\n```', model, settings(), doc());
        expect(html).toContain('<strong>0</strong>');
    });

    it('renders a select: relationships block from the link list', () => {
        const md = '```memo-query\nselect: relationships\nkind: conformsTo\n```';
        const html = renderDhfDocumentHtml(md, relModel, settings(), doc());
        expect(html).toContain('OcclusionDetection');
        expect(html).toContain('IEC62304Clause5_2_2');
        expect(html).toContain('conformsTo');
    });

    // The failure that matters: a relationship query run against the element
    // index matches nothing and renders `empty:`, which reads as "this project
    // claims no clauses" rather than "the preview cannot do this".
    it('does not render the empty message for a relationship query with links', () => {
        const md = '```memo-query\nselect: relationships\nkind: conformsTo\nempty: "No compliance traces defined."\n```';
        const html = renderDhfDocumentHtml(md, relModel, settings(), doc());
        expect(html).not.toContain('No compliance traces defined.');
    });

    it('renders the approval block from document authors', () => {
        const md = '{{include:shared/snippets/approval-block.md}}';
        const html = renderDhfDocumentHtml(md, null, settings(), doc());
        expect(html).toContain('Jane Smith');
        expect(html).toContain('Lead Engineer');
        expect(html).toContain('No approvers set');
    });

    it('strips YAML frontmatter', () => {
        const html = renderDhfDocumentHtml('---\nid: X\n---\n\n# Hello', null, settings(), doc());
        expect(html).not.toContain('id: X');
        expect(html).toContain('<h1>Hello</h1>');
    });

    // A relationship-shaped query cannot render until the executor can select
    // relationships. Templates park those behind an HTML comment with a visible
    // TODO; preview must skip them for the same reason the CLI export does, or
    // preview and export disagree about what a document contains.
    it('leaves a memo-query parked inside an HTML comment unrendered', () => {
        const md = [
            '<!-- _[TODO: requires `select: relationships`]_',
            '```memo-query',
            'kind: Hazard',
            'display: count',
            'label: Total hazards',
            '```',
            '-->',
            '',
            '_[TODO: requires `select: relationships`]_',
        ].join('\n');
        const html = renderDhfDocumentHtml(md, model, settings(), doc());
        expect(html).not.toContain('<strong>2</strong>');
        expect(html).toContain('select: relationships');
    });

    it('resolves {{toc}} on export and shows a placeholder in preview', () => {
        const md = '{{toc}}\n\n## Purpose\n\n## Scope';
        const preview = renderDhfDocumentHtml(md, null, settings(), doc());
        expect(preview).toContain('TOC — generated on export');
        const exported = renderDhfDocumentHtml(md, null, settings(), doc(), { resolveToc: true });
        expect(exported).toContain('Table of Contents');
        expect(exported).toContain('Purpose');
    });
});

describe('embeds', () => {
    it('emits one renderer-neutral marker per diagram and widget, with options', async () => {
        const { renderDashboardHtml, EMBED_MARKER_RE, parseEmbedSpec } = await import('../document-renderer');
        const html = renderDashboardHtml(
            '# Page\n\n{{diagram:Pump IBD height=640}}\n\n{{widget:stats}}\n\nText after.',
            null, settings(),
        );
        const parts = html.split(new RegExp(EMBED_MARKER_RE, 'g'));
        expect(parts).toHaveLength(5);
        expect(parseEmbedSpec(parts[1])).toEqual({ kind: 'diagram', ref: 'Pump IBD', options: { height: '640' } });
        expect(parseEmbedSpec(parts[3])).toEqual({ kind: 'widget', ref: 'stats', options: {} });
        expect(parts[4]).toContain('Text after.');
    });

    it('escapes a hostile reference inside the marker', async () => {
        const { renderDashboardHtml, EMBED_MARKER_RE, parseEmbedSpec } = await import('../document-renderer');
        const html = renderDashboardHtml('{{diagram:"><script>x</script>}}', null, settings());
        expect(html).not.toContain('<script>');
        const [, spec] = html.split(new RegExp(EMBED_MARKER_RE, 'g'));
        expect(parseEmbedSpec(spec)?.ref).toContain('<script>');
    });

    it('rejects options a diagram does not take, escaping them in the error', () => {
        const html = renderDhfDocumentHtml('{{diagram:"><img src=x onerror=alert(1)>}}', null, settings(), doc());
        expect(html).not.toContain('<img');
        expect(html).not.toContain('memo-doc-embed');
        expect(html).toContain('directive-error');
        expect(html).toContain('`src=` does not apply to a diagram');
    });

    it('renders embeds as reference notes on export', () => {
        const html = renderDhfDocumentHtml('{{diagram:PumpIbd height=640}}\n\n{{widget:stats}}', null, settings(), doc(), { diagrams: 'note' });
        expect(html).toContain('[Diagram: PumpIbd]');
        expect(html).toContain('[Widget: stats');
        expect(html).not.toContain('memo-doc-embed');
    });
});

describe('dashboard prose', () => {
    it('fills {{model.*}} values inline and flags an unknown key', async () => {
        const { renderDashboardHtml } = await import('../document-renderer');
        const m = { elements: { a: {}, b: {} }, relationships: [{}], diagrams: [{}, {}, {}], viewpoints: [{}], metadata: { modelName: 'Pump' } } as any;
        const html = renderDashboardHtml('**{{model.name}}** has {{model.elements}} elements, {{model.relationships}} relationship, {{model.views}} views, {{model.viewpoints}} viewpoint. {{model.bogus}}', m, settings());
        expect(html).toContain('<strong>Pump</strong> has 2 elements, 1 relationship, 3 views, 1 viewpoint.');
        expect(html).toContain('unknown; use name');
    });

    it('never renders a script or data URL as a link', () => {
        const html = renderMarkdownBody('[bad](javascript:alert(1)) [data](data:text/html,x) [ok](/traceability) [web](https://example.com)');
        expect(html).not.toContain('javascript:');
        expect(html).not.toContain('href="data:');
        expect(html).toContain('<a href="/traceability">ok</a>');
        expect(html).toContain('<a href="https://example.com">web</a>');
    });
});

describe('inline Markdown in a document', () => {
    it('reads nothing inside a code span as emphasis, and no underscore inside a word', () => {
        const html = renderMarkdownBody('`local_ui` port `/store/latest` and /store/notification_state, but _this_ is emphasis.');
        expect(html).toContain('<code>local_ui</code>');
        expect(html).toContain('<code>/store/latest</code>');
        expect(html).toContain('/store/notification_state');
        expect(html).toContain('<em>this</em>');
        expect(html.match(/<em>/g)).toHaveLength(1);
    });
});

describe('an interfaces section on screen', () => {
    // A hub with five interfaces, one to each of five parts.
    const el = (id: string, construct: string, owner?: string) => ({ id, name: id, kind: 'Thing', layer: 'implementation', construct, owner, attributes: {}, file: 'a.sysml' });
    const hubModel = {
        elements: Object.fromEntries([
            el('hub', 'part'),
            ...[1, 2, 3, 4, 5].flatMap(n => [el(`hub::p${n}`, 'port', 'hub'), el(`leaf${n}`, 'part'), el(`leaf${n}::p`, 'port', `leaf${n}`)]),
        ].map(e => [e.id, e])),
        relationships: [1, 2, 3, 4, 5].map(n => ({ id: `i${n}`, type: 'interface', sourceId: `hub::p${n}`, targetId: `leaf${n}::p`, sourceEnd: '', targetEnd: '', file: '' })),
        errors: [],
    } as unknown as MemoModelDTO;
    const block = '```memo-query\nselect: interfaces\nof: hub\ndisplay: table\n```';

    it('describes at most the preview limit and says the export writes them all', () => {
        const html = renderDhfDocumentHtml(block, hubModel, settings(), doc(), { previewLimit: 2 });
        expect(html).toContain('The preview describes the first 2 of these 5 ports; Export writes them all.');
        expect(html).toContain('leaf2');
        expect(html).not.toContain('leaf5');
    });
    it('is whole in an export, which sets no preview limit', () => {
        const html = renderDhfDocumentHtml(block, hubModel, settings(), doc());
        expect(html).not.toContain('The preview describes');
        expect((html.match(/<tr>/g) ?? []).length).toBeGreaterThanOrEqual(6);
    });
});

describe('multi-system and logo directives', () => {
    const sysModel = {
        elements: {
            'systems::InfusionPumpSystem': {
                id: 'systems::InfusionPumpSystem',
                name: 'InfusionPumpSystem',
                shortId: 'SYS-1',
                kind: 'System',
                doc: 'Smart infusion pump',
            },
        },
        relationships: [],
    } as unknown as MemoModelDTO;

    it('resolves {{system.*}} and system-scoped {{project.product}} from doc.systemId', () => {
        const html = renderDhfDocumentHtml(
            'System={{system.name}} ({{system.shortId}}) Product={{project.product}} Logo={{logo}}',
            sysModel,
            settings({ logoUrl: '/assets/branding/logo.png' }),
            doc({ systemId: 'systems::InfusionPumpSystem' }),
        );
        expect(html).toContain('System=InfusionPumpSystem (SYS-1)');
        expect(html).toContain('Product=InfusionPumpSystem');
        expect(html).toContain('<img class="memo-doc-inline-logo" src="/assets/branding/logo.png"');
    });
});

describe('diagram include modes', () => {
    const diagramModel = {
        elements: {
            PumpPart: { id: 'PumpPart', name: 'PumpPart', kind: 'Part', layer: 'logical', doc: 'Main pump assembly' },
            SensorPart: { id: 'SensorPart', name: 'SensorPart', kind: 'Part', layer: 'logical', doc: 'Flow rate sensor' },
        },
        relationships: [],
        diagrams: [
            {
                id: 'view::pump-ibd',
                shortId: 'INT-1',
                name: 'Pump Internal Connections',
                diagramType: 'ibd',
                viewKind: 'interconnection',
                viewpointId: 'VPG-LOG',
                auto: false,
                description: 'Shows internal fluid and signal connections between PumpPart and SensorPart.',
                elementIds: ['PumpPart', 'SensorPart'],
            },
        ],
    } as unknown as MemoModelDTO;

    it('renders description-only without an embed marker', () => {
        const html = renderDhfDocumentHtml('{{diagram:INT-1 include=description}}', diagramModel, settings(), doc());
        expect(html).not.toContain('memo-doc-embed');
        expect(html).toContain('<h4>Pump Internal Connections</h4>');
        expect(html).toContain('Shows internal fluid and signal connections between PumpPart and SensorPart.');
    });

    it('renders diagram + description with include=both', () => {
        const html = renderDhfDocumentHtml('{{diagram:INT-1 include=both}}', diagramModel, settings(), doc());
        expect(html).toContain('data-embed="diagram:INT-1"');
        expect(html).toContain('Shows internal fluid and signal connections between PumpPart and SensorPart.');
    });

    it('renders diagram + description + exposed elements table with include=full', () => {
        const html = renderDhfDocumentHtml('{{diagram:INT-1 include=full}}', diagramModel, settings(), doc());
        expect(html).toContain('data-embed="diagram:INT-1"');
        expect(html).toContain('Shows internal fluid and signal connections');
        expect(html).toContain('<th>Element</th><th>Kind</th><th>Description</th>');
        expect(html).toContain('<td>PumpPart</td><td>Part</td><td>Main pump assembly</td>');
        expect(html).toContain('<td>SensorPart</td><td>Part</td><td>Flow rate sensor</td>');
    });

    it('preserves caption=false on diagram-only embeds', () => {
        const html = renderDhfDocumentHtml('{{diagram:INT-1 caption=false}}', diagramModel, settings(), doc());
        expect(html).toContain('data-embed="diagram:INT-1 caption=false"');
        expect(html).not.toContain('memo-doc-diagram-desc');
    });

    it('renders select: diagram memo-query blocks across modes and validates options', () => {
        const block = (lines: string[]) => renderDhfDocumentHtml(
            ['```memo-query', 'select: diagram', ...lines, '```'].join('\n'),
            diagramModel,
            settings(),
            doc(),
        );

        expect(block(['ref: INT-1'])).toContain('data-embed="diagram:INT-1"');
        expect(block(['ref: INT-1', 'caption: false'])).toContain('data-embed="diagram:INT-1 caption=false"');
        expect(block(['ref: INT-1', 'height: 360'])).toContain('data-embed="diagram:INT-1 height=360"');

        const both = block(['ref: INT-1', 'include: both']);
        expect(both).toContain('data-embed="diagram:INT-1"');
        expect(both).toContain('Shows internal fluid and signal connections between PumpPart and SensorPart.');

        const descOnly = block(['ref: INT-1', 'include: description']);
        expect(descOnly).not.toContain('memo-doc-embed');
        expect(descOnly).toContain('<h4>Pump Internal Connections</h4>');
        expect(descOnly).toContain('Shows internal fluid and signal connections');

        const full = block(['ref: INT-1', 'include: full']);
        expect(full).toContain('data-embed="diagram:INT-1"');
        expect(full).toContain('<td>PumpPart</td><td>Part</td><td>Main pump assembly</td>');

        expect(block([])).toContain('`select: diagram` needs `ref:`');
        expect(block(['ref: INT-1', 'include: bogus'])).toContain('unknown `include: bogus`');
        expect(block(['ref: INT-1', 'where: a == b'])).toContain('`where:` does not apply to `select: diagram`');
        expect(block(['ref: INT-1', 'caption: nope'])).toContain('`caption:` must be true or false');
        expect(block(['ref: VIEW-MISSING', 'include: both'])).toContain('diagram "VIEW-MISSING" not found');
    });

    it('checks {{diagram:…}} options as strictly as the memo-query block', () => {
        const render = (md: string) => renderDhfDocumentHtml(md, diagramModel, settings(), doc());
        expect(render('{{diagram:INT-1 include=bogus}}')).toContain('unknown `include=bogus`');
        expect(render('{{diagram:INT-1 caption=nope}}')).toContain('`caption=` must be true or false');
        expect(render('{{diagram:INT-1 height=-4}}')).toContain('`height=` must be a positive number');
        // Only include, caption and height are options.
        expect(render('{{diagram:INT-1 description=true}}')).toContain('`description=` does not apply to a diagram');
        expect(render('{{diagram:INT-1 frameless=true}}')).toContain('`frameless=` does not apply to a diagram');
        expect(render('{{diagram:VIEW-MISSING include=description}}')).toContain('not found');
    });

    it('reports a view the model does not have in every include mode, the default included', () => {
        const render = (md: string, model: MemoModelDTO | null = diagramModel) => renderDhfDocumentHtml(md, model, settings(), doc());
        expect(render('{{diagram:VIEW-MISSING}}')).toContain('diagram "VIEW-MISSING" not found');
        expect(render('{{diagram:VIEW-MISSING}}')).not.toContain('memo-doc-embed');
        expect(render('```memo-query\nselect: diagram\nref: VIEW-MISSING\n```')).toContain('diagram "VIEW-MISSING" not found');
        // Before the model loads nothing can be checked; the live embed waits for it.
        expect(render('{{diagram:VIEW-MISSING}}', null)).toContain('memo-doc-embed');
    });

    it('lists a description heading in the TOC from either spelling', () => {
        const toc = (body: string) => renderDhfDocumentHtml(`{{toc}}\n\n${body}`, diagramModel, settings(), doc(), { resolveToc: true })
            .split('</h2>')[1]?.split('<h4>')[0] ?? '';
        expect(toc('{{diagram:INT-1 include=description}}')).toContain('Pump Internal Connections');
        expect(toc('```memo-query\nselect: diagram\nref: INT-1\ninclude: description\n```')).toContain('Pump Internal Connections');
    });

    it('writes a description as Markdown, as the command line does', () => {
        const model = {
            ...diagramModel,
            diagrams: [{ ...(diagramModel.diagrams ?? [])[0], description: 'First **bold** part.\n\nSecond paragraph.' }],
        } as MemoModelDTO;
        const html = renderDhfDocumentHtml('{{diagram:INT-1 include=description}}', model, settings(), doc());
        expect(html).toContain('<p>First <strong>bold</strong> part.</p>');
        expect(html).toContain('<p>Second paragraph.</p>');
    });
});
