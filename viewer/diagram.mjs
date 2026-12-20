// The drawing of one view, for the viewer.
//
// A view that meMO Architect draws on a canvas (not a browser, grid or
// geometry view) gets a diagram: boxes, frames for boxes that hold others,
// ports, and connectors with their route. When the view saves a layout
// (@MemoLayout* in its body), the drawing is that layout, made absolute:
// a nested box is saved relative to its parent and a port relative to its
// owner. When it saves none, the boxes are placed here, in layers along the
// connectors, and the diagram says so (`authored: false`), because that
// placement is the viewer's, not the model's.
//
// Nodes are the view's own usages, never the definitions they are typed by:
// two parts typed by one definition are two boxes. `link(id)` says which
// element of the export a box opens, if any.

import { DiagramKind, ContextSide, contextRelationTypes } from '@memoarchitect/tools';

const NON_CANVAS = new Set(['browser', 'grid', 'geometry']);

// Which connectors a view of each kind shows when it names no relationship types.
const DEFAULT_TYPES = {
    interconnection: /^(interface|logicalConnector|flow|connect|connection|bind|binding|independentOf)$/i,
    actionflow: /^(succession|flow)$/i,
    statetransition: /^(transition|succession)$/i,
    sequence: /^(message|flow|succession)$/i,
};
const BEHAVIOUR = new Set(['actionflow', 'statetransition', 'sequence']);
const INNER = new Set(['action', 'state', 'use case', 'part', 'occurrence', 'item']);

const PORT = 12;          // drawn port square
const HEAD = 30;          // frame title band
const PAD = 18;           // inside a frame
const GAP_X = 90, GAP_Y = 28;

const r1 = n => Math.round(n * 10) / 10;

export function viewDiagram(d, layout, model, link) {
    const kind = d.viewKind ?? '';
    if (NON_CANVAS.has(kind)) return null;
    if (d.diagramKind === DiagramKind.Context) {
        const subject = d.properties?.subjectElement;
        const members = new Set(d.elementIds);
        if (!subject || !members.has(subject) || !link(subject)) return null;
        const types = contextRelationTypes(model.registries?.relationships);
        const selected = new Set(d.relationshipTypes?.map(t => t.split('::').pop().toLowerCase()));
        const interactions = [];
        for (const edge of model.relationships) {
            const type = edge.type.split('::').pop().toLowerCase();
            if (edge.targetId !== subject || !members.has(edge.sourceId) || !types.has(type)
                || (!selected.has('interactsincontext') && !selected.has(type))) continue;
            const participant = link(edge.sourceId);
            const side = edge.attributes?.contextSide?.split('::').pop().replaceAll("'", '');
            if (participant && Object.values(ContextSide).includes(side))
                interactions.push({ participant, side, label: edge.attributes.interactionLabel ?? '' });
        }
        return { subject: link(subject), interactions };
    }
    const E = model.elements;
    const label = id => {
        const e = E[id];
        return String(e?.name || e?.attributes?.label || e?.shortName || id.split('::').pop()).replace(/^"|"$/g, '');
    };
    const kindOf = id => E[id]?.kind ?? '';
    const isPort = id => E[id]?.construct === 'port';
    const ownerOf = id => E[id]?.owner || (id.includes('::') && E[id.slice(0, id.lastIndexOf('::'))] ? id.slice(0, id.lastIndexOf('::')) : null);

    const types = d.relationshipTypes?.length
        ? new RegExp(`^(${d.relationshipTypes.map(t => t.replace(/[^A-Za-z0-9]/g, '')).join('|')})$`, 'i')
        : DEFAULT_TYPES[kind] ?? null;
    const shown = r => {
        const k = r.type ?? r.kind ?? '';
        return k.toLowerCase() !== 'composes' && (!types || types.test(k));
    };
    const relLabel = r => (r.named && r.shortName ? r.shortName : '') || '';
    // A state transition is an element naming its source and target states,
    // not a relationship: draw it as one, labelled with its trigger.
    const transitions = Object.values(E).filter(e => e.construct === 'transition').flatMap(e => {
        const at = e.attributes ?? {}, owner = ownerOf(e.id);
        // A state named through its parents is a feature chain: modeON.modeIDLE.
        const state = v => owner && `${owner}::${String(v ?? '').replace(/^"|"$/g, '').split('.').join('::')}`;
        const s = state(at.sourceState), t = state(at.targetState);
        if (!E[s] || !E[t]) return [];
        const trig = String(at.trigger ?? at.label ?? '').replace(/^"|"$/g, '');
        return [{ id: e.id, type: 'transition', sourceId: s, targetId: t, named: Boolean(trig), shortName: trig.length > 42 ? `${trig.slice(0, 40)}…` : trig }];
    });
    model = { ...model, relationships: [...model.relationships, ...transitions] };

    return layout && Object.keys(layout.nodes ?? {}).length
        ? authored(d, layout, model, { E, label, kindOf, isPort, ownerOf, shown, relLabel, link })
        : placed(d, model, { E, label, kindOf, isPort, ownerOf, shown, relLabel, link, kind });
}

// ─── A layout the view saves ─────────────────────────────────────────────────
function authored(d, layout, model, h) {
    const L = layout.nodes;
    const abs = new Map();
    const at = id => {
        if (abs.has(id)) return abs.get(id);
        const n = L[id];
        const p = n.parent && L[n.parent] && n.parent !== id ? at(n.parent) : { x: 0, y: 0 };
        const v = { x: p.x + (n.x ?? 0), y: p.y + (n.y ?? 0) };
        abs.set(id, v);
        return v;
    };
    const hasKids = new Set(Object.values(L).map(n => n.parent).filter(Boolean));
    const nodes = [], ports = [];
    for (const [id, n] of Object.entries(L)) {
        const p = at(id);
        // Architect's own shapes: a sequence lifeline (`__lifeline_<subject>`),
        // a sequence section (`__section_<n>`) and a use-case boundary.
        const synthetic = id.startsWith('__');
        const lifeline = id.startsWith('__lifeline_') ? subjectOf(id.slice('__lifeline_'.length), model.elements) : null;
        const role = !synthetic ? (hasKids.has(id) ? 'frame' : 'box') : lifeline !== null ? 'lifeline' : id.startsWith('__section_') ? 'section' : 'boundary';
        nodes.push({
            id, el: lifeline ? h.link(lifeline) : synthetic ? null : h.link(id),
            label: lifeline ? h.label(lifeline) : role === 'lifeline' ? id.slice(11).split('::').pop() : synthetic ? (d.properties?.subjectElement ? h.label(d.properties.subjectElement) : '') : h.label(id),
            kind: lifeline ? h.kindOf(lifeline) : synthetic ? '' : h.kindOf(id),
            x: r1(p.x), y: r1(p.y), w: r1(n.width ?? 180), h: r1(n.height ?? 60),
            frame: role !== 'box', boundary: role === 'boundary', role,
            depth: role === 'section' ? -2 : role === 'lifeline' ? -1 : depthOf(id, L),
        });
        // A saved port is a 32-pixel box straddling its owner's wall.
        for (const [pid, pp] of Object.entries(n.ports ?? {})) {
            ports.push({ id: pid, owner: id, label: h.label(pid), side: pp.side ?? 'left', x: r1(p.x + pp.x + 16), y: r1(p.y + pp.y + 16) });
        }
    }
    const inView = new Set(Object.keys(L));
    const portAt = new Map(ports.map(p => [p.id, p]));
    const nodeOf = id => { let c = id; while (c && !inView.has(c)) c = h.ownerOf(c); return c; };
    const edges = [];
    const drawn = new Set();
    for (const r of model.relationships) {
        const saved = layout.edges?.[r.id];
        const s = r.sourcePortId ?? r.sourceId, t = r.targetPortId ?? r.targetId;
        if (!saved && !h.shown(r)) continue;
        const sn = nodeOf(s), tn = nodeOf(t);
        if (!sn || !tn || sn === tn) continue;
        let points = saved?.points?.length >= 2 ? saved.points.map(p => ({ x: r1(p.x), y: r1(p.y) })) : null;
        if (!points) {
            if (isAncestor(sn, tn, L) || isAncestor(tn, sn, L)) continue;
            points = route(boxOf(nodes, sn), boxOf(nodes, tn), portAt.get(s), portAt.get(t));
        }
        const key = `${r.type}|${sn}|${tn}|${r.id}`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        edges.push({ kind: r.type ?? r.kind ?? '', label: h.relLabel(r), points, dashed: saved?.style === 'dashed' || /allocat|realiz|satisf|verif|trace|deriv/i.test(r.type ?? '') });
    }
    const notes = Object.values(layout.annotations ?? {}).map(a => ({ x: a.x, y: a.y, w: a.width ?? 180, h: a.height ?? 60, text: a.text }));
    return fit({ authored: true, nodes, ports, edges, notes });
}

// A lifeline names its subject by id, or by short name when the id is not one.
const subjectOf = (key, E) => (E[key] ? key : Object.values(E).find(e => e.shortName === key)?.id ?? '');
const depthOf = (id, L) => { let d = 0, c = L[id]; while (c?.parent && L[c.parent] && d < 20) { d++; c = L[c.parent]; } return d; };
const isAncestor = (a, b, L) => { let c = L[b]?.parent; for (let i = 0; c && i < 20; i++) { if (c === a) return true; c = L[c]?.parent; } return false; };
const boxOf = (nodes, id) => nodes.find(n => n.id === id);

// ─── No saved layout: place the boxes here ───────────────────────────────────
function placed(d, model, h) {
    const sel = [...new Set((d.elementIds ?? []).map(id => (h.isPort(id) ? h.ownerOf(id) : id)).filter(Boolean))];
    const ids = new Set(sel);
    // A behaviour view selects the behaviour; what it draws is the steps inside.
    if (BEHAVIOUR.has(h.kind)) {
        const all = Object.values(h.E);
        const childrenOf = id => all.filter(e => h.ownerOf(e.id) === id && INNER.has(e.construct)).map(e => e.id);
        let front = sel;
        for (let depth = 0; depth < 3 && front.length; depth++) {
            const next = front.flatMap(childrenOf).filter(id => !ids.has(id));
            next.forEach(id => ids.add(id));
            front = next;
        }
    }
    if (!ids.size) return null;
    // A usage the view shows beside its own definition, with nothing of its
    // own inside, is that definition: draw it once, as the definition.
    const asDef = new Map();
    const defNamed = new Map([...ids].filter(id => h.E[id]?.isDefinition).map(id => [h.E[id].shortName, id]));
    for (const id of ids) {
        const def = defNamed.get(h.E[id]?.attributes?.usageType);
        if (!def || def === id || h.E[id]?.isDefinition) continue;
        if (![...ids].some(o => o !== id && h.ownerOf(o) === id)) asDef.set(id, def);
    }
    for (const id of asDef.keys()) ids.delete(id);
    // Containment is drawn as nesting only when the view shows it: it names
    // Composes, or names no relationship kinds at all. A view that names other
    // kinds (a trace, an allocation) asks for those connectors, drawn flat.
    const untraced = [];
    const nests = !d.relationshipTypes?.length || d.relationshipTypes.some(t => /^composes$/i.test(t));
    const parentOf = new Map();
    for (const id of ids) {
        let p = h.ownerOf(id);
        while (p && !ids.has(p)) p = h.ownerOf(p);
        parentOf.set(id, nests ? p ?? null : null);
    }
    const nodeOf = id => { let c = id; while (c && !ids.has(c)) c = asDef.get(c) ?? h.ownerOf(c); return c; };
    const under = (a, b) => { let c = parentOf.get(b); while (c) { if (c === a) return true; c = parentOf.get(c); } return false; };

    // Connectors first: they decide the layers and which ports to draw.
    const links = [];
    const seen = new Set();
    for (const r of model.relationships) {
        if (!h.shown(r)) continue;
        const s = r.sourcePortId ?? r.sourceId, t = r.targetPortId ?? r.targetId;
        const sn = nodeOf(s), tn = nodeOf(t);
        if (!sn || !tn || sn === tn) continue;
        // A binding can run from the boundary of a part to a nested port.
        if ((under(sn, tn) || under(tn, sn)) && !(h.isPort(s) && h.isPort(t))) continue;
        const key = `${r.type}|${s}|${t}`;
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({ r, s, t, sn, tn, sp: h.isPort(s) ? s : null, tp: h.isPort(t) ? t : null });
    }

    // Drawn flat, a container that no connector touches was only there to hold the others.
    if (!nests) {
        const touched = new Set(links.flatMap(l => [l.sn, l.tn]));
        const holds = id => [...ids].some(o => { let c = h.ownerOf(o); while (c) { if (c === id) return true; c = h.ownerOf(c); } return false; });
        for (const id of [...ids]) if (!touched.has(id) && holds(id)) { ids.delete(id); parentOf.delete(id); }
        // A trace draws what is traced. Elements no connector touches are
        // left out and counted, so the caption can say what is untraced.
        // A performed step that subsets a drawn element is that element, not a gap.
        const performs = new Set(model.relationships.filter(r => r.type === 'subsets' && touched.has(r.targetId)).map(r => r.sourceId));
        if (links.length) for (const id of [...ids]) if (!touched.has(id)) {
            ids.delete(id); parentOf.delete(id);
            const l = performs.has(id) ? null : h.link(id);
            if (l) untraced.push(l);
        }
    }
    const kids = new Map();
    for (const id of ids) {
        const p = parentOf.get(id);
        if (!kids.has(p)) kids.set(p, []);
        kids.get(p).push(id);
    }
    const portsOf = new Map();
    for (const l of links) {
        for (const [p, n] of [[l.sp, l.sn], [l.tp, l.tn]]) {
            if (!p) continue;
            if (!portsOf.has(n)) portsOf.set(n, new Set());
            portsOf.get(n).add(p);
        }
    }

    const size = new Map(), rel = new Map();
    const leafSize = id => {
        const name = h.label(id), k = humanKind(h.kindOf(id));
        const lines = name.length > 26 ? 2 : 1;
        const w = Math.max(140, Math.min(230, Math.max(Math.min(name.length, 26), k.length + 4) * 7.4 + 36));
        const np = portsOf.get(id)?.size ?? 0;
        return { w: Math.round(w), h: Math.max(lines === 2 ? 72 : 56, (np + 1) * 20) };
    };
    // Lay out one container's children, bottom up.
    const group = parent => {
        const members = kids.get(parent) ?? [];
        for (const m of members) if (kids.has(m)) group(m); else size.set(m, leafSize(m));
        const lift = id => { let c = id; while (c && parentOf.get(c) !== parent) c = parentOf.get(c); return c; };
        const out = new Map(members.map(m => [m, new Set()]));
        for (const l of links) {
            const a = lift(l.sn), b = lift(l.tn);
            if (a && b && a !== b && out.has(a) && out.has(b)) out.get(a).add(b);
        }
        let cols = layers(members, out);
        // Frames side by side along a chain run off the page: wrap them into
        // rows, still in the order the connectors give.
        if (members.some(m => kids.has(m)) && cols.length > 2) {
            const order = cols.flat(), per = Math.ceil(Math.sqrt(order.length));
            cols = [];
            order.forEach((m, i) => { (cols[Math.floor(i / per)] ||= []).push(m); });
        }
        const pos = arrange(cols, size, m => kids.has(m));
        for (const [m, p] of pos.at) rel.set(m, p);
        if (parent != null) {
            const titleW = h.label(parent).length * 7.6 + 40;
            size.set(parent, { w: Math.round(Math.max(pos.w + 2 * PAD, titleW, 180)), h: Math.round(pos.h + HEAD + 2 * PAD) });
        }
        return pos;
    };
    const root = group(null);

    const nodes = [];
    const place = (id, ox, oy, depth) => {
        const p = rel.get(id), s = size.get(id);
        const x = ox + p.x, y = oy + p.y;
        const frame = kids.has(id);
        nodes.push({ id, el: h.link(id), label: h.label(id), kind: h.kindOf(id), x: r1(x), y: r1(y), w: s.w, h: s.h, frame, boundary: false, depth });
        if (frame) for (const k of kids.get(id)) place(k, x + PAD, y + HEAD + PAD, depth + 1);
    };
    for (const id of kids.get(null) ?? []) place(id, 0, 0, 0);

    // Ports sit on the wall that faces the other end of their connector.
    const ports = [], portAt = new Map();
    const center = id => { const n = boxOf(nodes, id); return n.x + n.w / 2; };
    for (const [n, set] of portsOf) {
        const box = boxOf(nodes, n);
        const bySide = { left: [], right: [] };
        for (const p of set) {
            const others = links.filter(l => l.sp === p || l.tp === p).map(l => (l.sp === p ? l.tn : l.sn));
            const outside = others.filter(o => !under(n, o) && !under(o, n));
            const child = others.find(o => under(n, o));
            const parent = others.find(o => under(o, n));
            // The outside connection determines the boundary port side when a port also delegates inward.
            const right = outside.length ? outside.reduce((a, o) => a + center(o), 0) / outside.length >= center(n)
                : child ? center(child) >= center(n) : parent ? center(n) >= center(parent) : true;
            bySide[right ? 'right' : 'left'].push(p);
        }
        for (const side of ['left', 'right']) {
            const list = bySide[side];
            list.forEach((p, i) => {
                const port = { id: p, owner: n, label: h.label(p), side, x: r1(side === 'left' ? box.x : box.x + box.w), y: r1(box.y + (box.h * (i + 1)) / (list.length + 1)) };
                ports.push(port);
                portAt.set(p, port);
            });
        }
    }
    // Connectors between the same two boxes (without ports) run side by side, not on top of each other.
    const pairs = new Map();
    const lane = l => {
        if (l.sp || l.tp) return 0;
        const k = [l.sn, l.tn].sort().join('|'), i = pairs.get(k) ?? 0;
        pairs.set(k, i + 1);
        return i;
    };
    const edges = links.map(l => ({
        kind: l.r.type ?? '', label: h.relLabel(l.r),
        points: route(boxOf(nodes, l.sn), boxOf(nodes, l.tn), portAt.get(l.sp), portAt.get(l.tp), lane(l)),
        dashed: /allocat|realiz|satisf|verif|trace|deriv/i.test(l.r.type ?? ''),
    }));
    return fit({ authored: false, nodes, ports, edges, notes: [], untraced: untraced.length ? untraced : undefined });
}

const humanKind = k => String(k).replace(/([a-z])([A-Z])/g, '$1 $2');

// Longest-path layers over the connectors; a cycle is cut where the walk finds it.
function layers(members, out) {
    const rank = new Map(), state = new Map();
    const visit = m => {
        if (state.get(m) === 2) return rank.get(m);
        if (state.get(m) === 1) return -1;
        state.set(m, 1);
        let r = 0;
        for (const [a, set] of out) if (set.has(m) && a !== m) { const ra = visit(a); if (ra >= 0) r = Math.max(r, ra + 1); }
        state.set(m, 2);
        rank.set(m, r);
        return r;
    };
    members.forEach(visit);
    const linked = members.some(m => out.get(m).size);
    if (!linked) {
        // Nothing connects them: a near-square grid reads better than one tall column.
        const per = Math.max(1, Math.ceil(Math.sqrt(members.length / 1.6)));
        const cols = [];
        members.forEach((m, i) => { const c = Math.floor(i / per); (cols[c] ||= []).push(m); });
        return cols;
    }
    const cols = [];
    for (const m of members) (cols[rank.get(m)] ||= []).push(m);
    // Order each layer by where its predecessors sit, to keep connectors short.
    for (let c = 1; c < cols.length; c++) {
        if (!cols[c]) { cols[c] = []; continue; }
        const prev = new Map((cols[c - 1] ?? []).map((m, i) => [m, i]));
        const bary = m => { const ps = [...prev.keys()].filter(p => out.get(p).has(m)); return ps.length ? ps.reduce((a, p) => a + prev.get(p), 0) / ps.length : 1e9; };
        cols[c].sort((a, b) => bary(a) - bary(b));
    }
    return cols.filter(Boolean);
}

function arrange(cols, size, isFrame = () => false) {
    const at = new Map();
    const heights = cols.map(col => col.reduce((a, m) => a + size.get(m).h, 0) + GAP_Y * (col.length - 1));
    const H = Math.max(0, ...heights);
    let x = 0;
    cols.forEach((col, i) => {
        const w = Math.max(...col.map(m => size.get(m).w));
        let y = (H - heights[i]) / 2;
        for (const m of col) { const s = size.get(m); at.set(m, { x: isFrame(m) ? x : x + (w - s.w) / 2, y }); y += s.h + GAP_Y; }
        x += w + GAP_X;
    });
    return { at, w: Math.max(0, x - GAP_X), h: H };
}

// An orthogonal route from one box (or port) to another.
function route(a, b, pa, pb, lane = 0) {
    if (!a || !b) return [];
    const off = lane ? (lane % 2 ? 1 : -1) * Math.ceil(lane / 2) * 14 : 0;
    const ac = { x: a.x + a.w / 2 + off, y: a.y + a.h / 2 + off }, bc = { x: b.x + b.w / 2 + off, y: b.y + b.h / 2 + off };
    const horizontal = pa || pb || Math.abs(bc.x - ac.x) >= Math.abs(bc.y - ac.y) * 0.6;
    if (horizontal) {
        const right = bc.x >= ac.x;
        const contains = (owner, other) => other.x > owner.x && other.x + other.w < owner.x + owner.w
            && other.y > owner.y && other.y + other.h < owner.y + owner.h;
        const portEdge = (p, owner, other) => {
            const inside = contains(owner, other);
            return p.x + (p.side === 'left' ? -1 : 1) * (inside ? -1 : 1) * PORT / 2;
        };
        const s = pa ? { x: portEdge(pa, a, b), y: pa.y } : { x: right ? a.x + a.w : a.x, y: ac.y };
        const t = pb ? { x: portEdge(pb, b, a), y: pb.y } : { x: right ? b.x : b.x + b.w, y: bc.y };
        // A delegation across a frame follows the gap beside the nested box.
        if (pa && pb && pa.side !== pb.side && (contains(a, b) || contains(b, a))) {
            const child = contains(a, b) ? pb : pa;
            const x = child.x + (child.side === 'left' ? -1 : 1) * (PORT / 2 + 3);
            return [s, { x, y: s.y }, { x, y: t.y }, t];
        }
        if (Math.abs(s.y - t.y) < 1) return [s, t].map(p => ({ x: r1(p.x), y: r1(p.y) }));
        const mx = (s.x + t.x) / 2;
        return [s, { x: mx, y: s.y }, { x: mx, y: t.y }, t].map(p => ({ x: r1(p.x), y: r1(p.y) }));
    }
    const down = bc.y >= ac.y;
    const s = { x: ac.x, y: down ? a.y + a.h : a.y }, t = { x: bc.x, y: down ? b.y : b.y + b.h };
    const my = (s.y + t.y) / 2;
    return [s, { x: s.x, y: my }, { x: t.x, y: my }, t].map(p => ({ x: r1(p.x), y: r1(p.y) }));
}

// Move the drawing to the origin with a margin, and record its size.
function fit(g) {
    const xs = [], ys = [];
    for (const n of [...g.nodes, ...g.notes]) { xs.push(n.x, n.x + n.w); ys.push(n.y, n.y + n.h); }
    for (const p of g.ports) { xs.push(p.x - PORT, p.x + PORT); ys.push(p.y - PORT, p.y + PORT); }
    for (const e of g.edges) for (const p of e.points) { xs.push(p.x); ys.push(p.y); }
    if (!xs.length) return null;
    const M = 24, dx = M - Math.min(...xs), dy = M - Math.min(...ys);
    const mv = o => { o.x = r1(o.x + dx); o.y = r1(o.y + dy); };
    g.nodes.forEach(mv); g.notes.forEach(mv); g.ports.forEach(mv);
    g.edges.forEach(e => e.points.forEach(mv));
    g.nodes.sort((a, b) => a.depth - b.depth);
    g.width = Math.ceil(Math.max(...xs) - Math.min(...xs) + 2 * M);
    g.height = Math.ceil(Math.max(...ys) - Math.min(...ys) + 2 * M);
    return g;
}
