// The companion viewer's export: any MEMO model, written for the viewer.
//
// `memo view` calls exportViewer(). It reads each model the way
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
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentFolders } from '@memoarchitect/tools';
import { buildProjectSnapshot, modelViewLayouts } from '../lib/engine/index.js';
import { readBook } from '../lib/engine/model/book-page.js';
import { sharedBookPages } from '../lib/engine/server/dashboard-store.js';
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

/** The findings by severity, as `memo validate` reports them. */
export function countFindings(validation) {
    const n = severity => (validation?.violations ?? []).filter(v => v.severity === severity).length;
    return { errors: n('error'), warnings: n('warning'), infos: n('info') };
}

/** Why a project that compiled to nothing did: its compiler errors, by file and line. */
function emptyModelMessage(root, snapshot) {
    const errors = (snapshot.diagnostics ?? []).filter(d => d.severity === 'error');
    const at = d => [d.file && relative(root, d.file), d.range?.start?.line].filter(x => x != null && x !== '').join(':');
    const list = errors.slice(0, 5).map(d => `\n    ${at(d) || d.provider}: ${d.message}`).join('');
    const more = errors.length > 5 ? `\n    and ${errors.length - 5} more` : '';
    return `${basename(root)}: the model is empty, so nothing was exported (compiler: ${snapshot.lowering}).`
        + (errors.length ? list + more : ' The compiler reported no error; check `include` in memo.package.yaml.');
}

/** The Git commit the project was read at, marked when its files differ from it. Undefined outside Git. */
function gitCommit(root) {
    const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    try {
        return git('rev-parse', '--short=10', 'HEAD') + (git('status', '--porcelain', '--', '.') ? '+changes' : '');
    } catch { return undefined; }
}

/**
 * The address of each element in the viewer: the ID its author gave it (`HZ-001`), which a rename keeps, else its
 * UUID. An ID that two elements share addresses neither.
 */
export function addressKeys(elements) {
    const count = new Map();
    for (const e of elements) count.set(e.displayId, (count.get(e.displayId) ?? 0) + 1);
    return new Map(elements.map(e => [e.id,
        e.displayId && count.get(e.displayId) === 1 && /^[\w.-]+$/.test(e.displayId) ? e.displayId : e.uuid]));
}

/** The project's own books, with only the chapters and views the model still has. */
export function exportBooks(pages, viewpoints, diagrams, warn = console.warn) {
    const viewpointIds = new Set(viewpoints.map(p => p.id)), viewIds = new Set(diagrams.map(d => d.id));
    return pages.map(readBook).filter(Boolean).map(book => {
        const missing = [];
        const keep = (ids, known) => [...new Set(ids)].filter(id => known.has(id) || (missing.push(id), false));
        const chapters = keep(book.chapters, viewpointIds)
            .map(id => ({ viewpoint: id, views: keep(book.sections?.[id] ?? [], viewIds) }))
            .filter(c => c.views.length);
        if (missing.length) warn(`${book.title}: not in the model, left out of the book: ${missing.join(', ')}`);
        return { id: book.id.replace(/^viewpoint-book-/, ''), title: book.title, chapters, glossary: book.glossary, references: book.references };
    }).filter(b => b.chapters.length);
}

// Keep source references useful offline without publishing checkout or installation paths.
// Only rewrite compiler metadata. A label, document or link can contain arbitrary text.
function portableSources(root) {
    const roots = [[root, ''], ...contentFolders('.').map(folder => [folder, `${JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).name}/`])];
    return (key, value) => {
        if (typeof value !== 'string' || !['sourceUri', 'sourceFile', 'file'].includes(key)) return value;
        const file = value.startsWith('file:') ? fileURLToPath(value) : value;
        if (!isAbsolute(file) && !file.startsWith('..' + sep) && !file.startsWith('../')) return value;
        const absolute = resolve(root, file);
        for (const [base, prefix] of roots) {
            const path = relative(base, absolute);
            if (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)) {
                return prefix + path.split(sep).join('/');
            }
        }
        return basename(file);
    };
}

async function exportModel(dir, outDir) {
    const root = realpathSync(dir);
    // Read before the compile, which may add new elements to memo.identity.yaml.
    const commit = gitCommit(root);
    const snapshot = await buildProjectSnapshot(root);
    if (!Object.keys(snapshot.model.elements).length) throw new Error(emptyModelMessage(root, snapshot));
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

    const keys = addressKeys(all);

    const element = e => {
        const a = {};
        for (const [k, v] of Object.entries(e.attributes ?? {})) {
            if (!NOISE.test(k) && v !== '' && v != null && typeof v !== 'object') a[k] = plainValue(v);
        }
        const text = e.doc || e.attributes?.responsibility || e.attributes?.shortDescription
            || e.attributes?.systemBoundaryDescription || e.attributes?.description || '';
        return {
            id: e.id,
            key: keys.get(e.id),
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
    const layouts = modelViewLayouts(snapshot.projectRoot, model);

    const names = v => String(v ?? '').replace(/[()]/g, '').split(',').map(x => x.trim()).filter(Boolean);
    const humanName = n => n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase());
    const shortIndex = new Map();
    for (const e of all) if (e.shortName && !shortIndex.has(e.shortName)) shortIndex.set(e.shortName, e);
    const byShort = n => shortIndex.get(n.split('::').pop());

    const binding = all.find(e => e.kind === 'ModelMethodBinding');
    const name = binding?.attributes?.modelName?.replace(/^"|"$/g, '') || snapshot.config?.name || basename(root);
    const slug = (snapshot.config?.name || basename(root)).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
    const data = {
        format: 'memo-viewer/3',
        slug,
        name,
        generatedAt: new Date().toISOString(),
        validation: countFindings(snapshot.validation),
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
                // As memo-tools resolves them: a library viewpoint has no element here, its stakeholders come from the library.
                stakeholders: (p.stakeholders?.length ? p.stakeholders : names(at.memoStakeholders)).map(n => byShort(n)?.name || humanName(n)),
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
    // What Architect's canvas reads to draw the views, as a static build carries it, with each view's stored layout.
    data.canvas = { model, validation: snapshot.validation, completeness: snapshot.completeness, layouts };
    data.picture = picture(root, data.elements);
    data.books = exportBooks(sharedBookPages(root), viewpoints, diagrams);
    // The same content gives the same revision, whenever and wherever it is exported.
    // The time each export ran, here and in the validation, is no part of the content.
    const { generatedAt, ...content } = data;
    content.canvas = { ...data.canvas, validation: { ...data.canvas.validation, timestamp: undefined } };
    const portable = portableSources(root);
    data.revision = { content: createHash('sha256').update(JSON.stringify(content, portable)).digest('hex').slice(0, 12), ...(commit && { commit }) };
    const file = resolve(outDir, `${slug}.js`);
    writeFileSync(file, `// Exported by memo view from ${basename(root)}. Do not edit.\n(window.MEMO_MODELS = window.MEMO_MODELS || {})[${JSON.stringify(slug)}] = ${JSON.stringify(data, portable)};\n`);
    return { name, slug, file, elements: data.elements.length, relationships: rels.length, views: data.views.length };
}

/**
 * Export each project folder for the viewer into `out`: the viewer page, and
 * models/<name>.js per project plus models/index.js listing every model there.
 * Returns the models written, for the caller to report. Throws, after writing the
 * others, when a project compiles to an empty model.
 */
export async function exportViewer({ out, projects }) {
    const outDir = resolve(out);
    const modelsDir = resolve(outDir, 'models');
    mkdirSync(modelsDir, { recursive: true });
    const written = [];
    const failed = [];
    for (const dir of projects) {
        try { written.push(await exportModel(dir, modelsDir)); }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error), name = basename(resolve(dir));
            failed.push(message.startsWith(`${name}: `) ? message : `${name}: ${message}`);
        }
    }
    // The viewer loads models/index.js, which loads every exported model.
    const files = readdirSync(modelsDir).filter(f => f.endsWith('.js') && f !== 'index.js').sort();
    writeFileSync(resolve(modelsDir, 'index.js'),
        `// Generated by memo view: the exported models the viewer lists.\n` +
        files.map(f => `document.write('<script src="models/${f}"><\\/script>');`).join('\n') + '\n');
    // The built viewer: one page with its modules and styles folded in (viewer/vite.config.ts).
    const page = resolve(here, '../dist-viewer/index.html');
    if (!existsSync(page)) throw new Error('The viewer is not built. Run pnpm run build:viewer first.');
    copyFileSync(page, resolve(outDir, 'index.html'));
    // The models that compiled are written; one that did not still fails the command.
    if (failed.length) throw Object.assign(new Error(`Not every model could be exported.\n  ${failed.join('\n  ')}`), { name: 'ViewerExportError' });
    return written;
}
