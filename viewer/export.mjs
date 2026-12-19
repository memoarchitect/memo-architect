// The companion viewer's export: any MEMO model, written for the viewer.
//
// `memo-architect view` calls exportViewer(). It reads each model the way
// Architect does (buildProjectSnapshot from ../lib/engine/index.js), writes
// <out>/models/<name>.js, rewrites <out>/models/index.js so the viewer lists
// every model exported there, and puts the viewer page beside them. The export
// knows nothing about a particular model: it keeps the elements, their
// containment, layers and documentation, the relationships between them, and
// the model's own views and viewpoints.
//
// A model folder may also hold a picture of the device (picture.svg, .png,
// .jpg or .webp) and picture.json, which places callouts on it:
//   { "callouts": [ { "element": "<provided ID or name>", "x": 24, "y": 30 } ] }
// x and y are percentages of the picture's width and height.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProjectSnapshot, loadViewLayouts, portKeyCodec, savedNodeIdResolver } from '../lib/engine/index.js';
import { viewDiagram } from './diagram.mjs';

const here = dirname(fileURLToPath(import.meta.url));

// Attributes that only restate identity or tooling and add nothing for a reader.
const NOISE = /^(usageType|isReference|label|providedId|selectionQuery\..*|expose|viewpointDefinition)$/;
const plainValue = v => String(v).replace(/^[A-Za-z]+Kind::/, '').replace(/^"|"$/g, '');

const MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
function picture(root, els) {
    const ext = Object.keys(MIME).find(x => existsSync(resolve(root, `picture.${x}`)));
    if (!ext) return null;
    const src = `data:${MIME[ext]};base64,${readFileSync(resolve(root, `picture.${ext}`)).toString('base64')}`;
    const spec = existsSync(resolve(root, 'picture.json')) ? JSON.parse(readFileSync(resolve(root, 'picture.json'), 'utf8')) : {};
    const callouts = [];
    for (const c of spec.callouts ?? []) {
        const e = els.find(x => x.ref === c.element) ?? els.find(x => x.name === c.element);
        if (!e) { console.warn(`picture.json: no element "${c.element}"; callout skipped`); continue; }
        callouts.push({ element: e.id, x: Number(c.x), y: Number(c.y) });
    }
    return { src, callouts };
}

async function exportModel(dir, outDir) {
    const root = resolve(dir);
    const snapshot = await buildProjectSnapshot(root);
    const { elements, relationships, diagrams = [], viewpoints = [] } = snapshot.model;
    const all = Object.values(elements);
    // Some nested usages (actions inside a scenario, for one) come without an
    // owner; their qualified name still says what holds them.
    for (const e of all) {
        if (e.owner) continue;
        const parent = e.id.includes('::') ? e.id.slice(0, e.id.lastIndexOf('::')) : null;
        if (parent && elements[parent]) e.owner = parent;
    }

    // Ports are connection points, not things a reader looks up: a relationship
    // that ends on a port is shown on the port's owner.
    const isPort = e => e.construct === 'port';
    const ownerOf = id => { let e = elements[id]; while (e && isPort(e)) e = elements[e.owner]; return e?.id; };

    // A usage typed by one of the model's own definitions, with nothing inside
    // it, is the same thing as that definition: show the definition once.
    const defs = new Map(all.filter(e => e.isDefinition).map(e => [e.shortName, e.id]));
    const hasChildren = new Set(all.map(e => e.owner));
    const alias = new Map();
    for (const e of all) {
        const def = defs.get(e.attributes?.usageType);
        if (!e.isDefinition && def && def !== e.id && !hasChildren.has(e.id)) alias.set(e.id, def);
    }
    const canon = id => alias.get(ownerOf(id)) ?? ownerOf(id);
    const kept = all.filter(e => !isPort(e) && !alias.has(e.id));
    const keptIds = new Set(kept.map(e => e.id));

    const element = e => {
        const a = {};
        for (const [k, v] of Object.entries(e.attributes ?? {})) {
            if (!NOISE.test(k) && v !== '' && v != null && typeof v !== 'object') a[k] = plainValue(v);
        }
        const text = e.doc || e.attributes?.responsibility || e.attributes?.shortDescription
            || e.attributes?.systemBoundaryDescription || e.attributes?.description || '';
        return {
            id: e.id,
            name: e.name || e.attributes?.label || e.shortName,
            kind: e.kind,
            construct: e.construct,
            layer: e.layer || 'unknown',
            owner: keptIds.has(e.owner) ? e.owner : null,
            text: plainValue(text),
            ref: e.displayId || e.attributes?.providedId || '',
            file: e.file,
            def: Boolean(e.isDefinition),
            attrs: a,
        };
    };

    const seen = new Set();
    const rels = [];
    for (const r of relationships) {
        const kind = r.kind ?? r.type;
        if (kind === 'composes') continue; // containment is already the owner
        const s = canon(r.sourcePortId ?? r.sourceId), t = canon(r.targetPortId ?? r.targetId);
        if (!keptIds.has(s) || !keptIds.has(t) || s === t) continue;
        const key = `${kind}|${s}|${t}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rels.push({ kind, source: s, target: t, name: r.named ? r.shortName : '' });
    }

    const model = snapshot.model;
    const layouts = loadViewLayouts(snapshot.projectRoot, diagrams, id => savedNodeIdResolver(model)(id), portKeyCodec(model));

    const names = v => String(v ?? '').replace(/[()]/g, '').split(',').map(x => x.trim()).filter(Boolean);
    const humanName = n => n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase());
    const shortIndex = new Map();
    for (const e of all) if (e.shortName && !shortIndex.has(e.shortName)) shortIndex.set(e.shortName, e);
    const byShort = n => shortIndex.get(n.split('::').pop());

    const binding = all.find(e => e.kind === 'ModelMethodBinding');
    const name = binding?.attributes?.modelName?.replace(/^"|"$/g, '') || snapshot.config?.name || basename(root);
    const slug = (snapshot.config?.name || basename(root)).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
    const v = snapshot.validation ?? {};
    const data = {
        format: 'memo-viewer/1',
        slug,
        name,
        generatedAt: new Date().toISOString(),
        validation: { errors: v.errors?.length ?? 0, warnings: v.warnings?.length ?? 0 },
        elements: kept.map(element),
        relationships: rels,
        // A viewpoint the project orders (explorerOrder) is a chapter of the
        // viewer's book; the views that conform to it are its sections.
        // ISO/IEC/IEEE 42010: who the viewpoint is written for, and the concerns it frames.
        viewpoints: viewpoints.map(p => {
            const el = elements[p.elementId] ?? {}, at = el.attributes ?? {};
            const order = p.explorerOrder ?? at.explorerOrder;
            return {
                id: p.id, name: p.label ?? p.name ?? p.id, description: p.description ?? at.shortDescription ?? '',
                purpose: at.purpose ?? '', doc: el.doc ?? '', group: p.group ?? at.group ?? '',
                order: order == null || order === '' ? null : Number(order),
                stakeholders: names(at.memoStakeholders).map(n => byShort(n)?.name || humanName(n)),
                concerns: names(at.framedConcerns).map(n => {
                    const c = byShort(n);
                    return { name: c?.name || humanName(n), text: plainValue(c?.doc ?? ''), ref: c?.displayId || c?.attributes?.providedId || '', kind: c?.kind ?? '' };
                }),
            };
        }),
        // A canvas view also carries its drawing: the layout saved in the view
        // when the model has one (read the way meMO Architect reads it), else
        // a placement made here, which the viewer says is not the model's.
        views: diagrams.map(d => ({
            id: d.elementId ?? d.id, ref: d.id, name: d.name, description: d.description ?? '',
            doc: plainValue(elements[d.elementId]?.doc ?? ''),
            viewpoint: d.viewpointId ?? '', kind: d.viewKind ?? d.diagramType ?? '',
            diagramKind: d.diagramKind, diagramType: d.diagramType, relationshipTypes: d.relationshipTypes,
            presentation: String(d.properties?.presentationKind ?? '').replace(/^.*::/, '').replace(/[()\s]/g, ''),
            elements: [...new Set((d.elementIds ?? []).map(canon))].filter(id => keptIds.has(id)),
            diagram: viewDiagram(d, layouts[d.id], snapshot.model, id => (keptIds.has(canon(id)) ? canon(id) : null)),
        })),
    };
    data.picture = picture(root, data.elements);
    const file = resolve(outDir, `${slug}.js`);
    writeFileSync(file, `// Exported by memo-architect view from ${basename(root)}. Do not edit.\n(window.MEMO_MODELS = window.MEMO_MODELS || {})[${JSON.stringify(slug)}] = ${JSON.stringify(data)};\n`);
    return { name, slug, file, elements: data.elements.length, relationships: rels.length, views: data.views.length };
}

/**
 * Export each project folder for the viewer into `out`: the viewer page, and
 * models/<name>.js per project plus models/index.js listing every model there.
 * Returns the models written, for the caller to report.
 */
export async function exportViewer({ out, projects }) {
    const outDir = resolve(out);
    const modelsDir = resolve(outDir, 'models');
    mkdirSync(modelsDir, { recursive: true });
    const written = [];
    for (const dir of projects) written.push(await exportModel(dir, modelsDir));
    // The viewer loads models/index.js, which loads every exported model.
    const files = readdirSync(modelsDir).filter(f => f.endsWith('.js') && f !== 'index.js').sort();
    writeFileSync(resolve(modelsDir, 'index.js'),
        `// Generated by memo-architect view: the exported models the viewer lists.\n` +
        files.map(f => `document.write('<script src="models/${f}"><\\/script>');`).join('\n') + '\n');
    copyFileSync(resolve(here, 'index.html'), resolve(outDir, 'index.html'));
    return written;
}
