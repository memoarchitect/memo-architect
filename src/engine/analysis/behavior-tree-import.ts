// ─── A BehaviorTree.CPP 4 XML file as SysML ──────────────────────────────────
//
// Writes the trees of a file as a package of MEMO behavior trees. Every node is kept, in the order it is ticked. A port
// is a parameter of its node, unless MEMO has an attribute for it, and a blackboard entry is an attribute of its tree that
// ports are bound to. What MEMO has no place for is named in `notes` and at the top of the package. A file that is not
// BehaviorTree.CPP 4, or whose nodes cannot be told apart, is refused.
// ─────────────────────────────────────────────────────────────────────────────

import { textualName } from '@memoarchitect/tools/browser';
import {
    BTCPP_FORMAT, BUILT_IN_LEAVES, BUILT_IN_PORT_TYPES, CPP_TO_SYSML, LOOP_TAGS, PORT_ATTRIBUTES, RESERVED_TAGS, SWITCH_TAGS,
    TAG_TO_CONTROL, TAG_TO_DECORATOR, identifierOf, noteList,
} from './behavior-tree-format.js';

export interface XmlNode {
    tag: string;
    attrs: Record<string, string>;
    children: XmlNode[];
    /** The text directly inside, trimmed. */
    text: string;
}

export interface BehaviorTreeSysmlOptions {
    packageName?: string;
    comments?: readonly string[];
}

export interface BehaviorTreeImportResult {
    packageName: string;
    trees: string[];
    nodes: number;
    sysml: string;
    /** What the file says and the package does not, and what had to be assumed. */
    notes: string[];
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (raw: string) => raw.replace(/&([^;&\s]*;?)/g, (whole, name: string) => {
    const entity = name.endsWith(';') ? name.slice(0, -1) : '';
    const code = /^#x[0-9a-fA-F]+$/.test(entity) ? parseInt(entity.slice(2), 16) : /^#\d+$/.test(entity) ? Number(entity.slice(1)) : undefined;
    if (code !== undefined && code > 0 && code <= 0x10FFFF) return String.fromCodePoint(code);
    if (!(entity in ENTITIES)) throw new Error(`Malformed XML: ${whole} is not an entity XML has.`);
    return ENTITIES[entity];
});

/** Elements, attributes and text. Anything else than well-formed XML without a DOCTYPE is refused, never skipped. */
export function parseXml(source: string): XmlNode {
    const text = source.replace(/^\uFEFF/, '');
    const name = '[\\p{L}_][\\p{L}\\p{N}_.:-]*';
    const token = new RegExp(`<!--[\\s\\S]*?-->|<\\?[\\s\\S]*?\\?>|<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|<(/?)(${name})((?:\\s+${name}\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*)\\s*(/?)>|([^<]+)`, 'uy');
    const attribute = new RegExp(`(${name})\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'gu');
    const open: XmlNode[] = [];
    let root: XmlNode | undefined;
    while (token.lastIndex < text.length) {
        const at = token.lastIndex, match = token.exec(text);
        const line = () => text.slice(0, at).split('\n').length;
        if (!match) {
            if (/^<!DOCTYPE/i.test(text.slice(at, at + 9))) throw new Error('The file has a DOCTYPE, which is not read. Remove it.');
            throw new Error(`Malformed XML at line ${line()}.`);
        }
        const [, cdata, closing, tag, attributes, empty, characters] = match, inside = open.at(-1);
        if (cdata !== undefined || characters !== undefined) {
            const said = cdata ?? unescapeXml(characters);
            if (!said.trim()) continue;
            if (!inside) throw new Error(`Malformed XML at line ${line()}: text outside the root element.`);
            inside.text = `${inside.text} ${said.trim()}`.trim();
        } else if (closing) {
            if (inside?.tag !== tag) throw new Error(`Malformed XML at line ${line()}: unexpected closing tag </${tag}>${inside ? `, expected </${inside.tag}>` : ''}.`);
            open.pop();
        } else if (tag) {
            const node: XmlNode = { tag, attrs: {}, children: [], text: '' };
            for (const [, key, double, single] of attributes.matchAll(attribute)) {
                if (Object.hasOwn(node.attrs, key)) throw new Error(`Malformed XML at line ${line()}: <${tag}> has ${key} twice.`);
                node.attrs[key] = unescapeXml(double ?? single);
            }
            if (inside) inside.children.push(node);
            else if (root) throw new Error(`Malformed XML at line ${line()}: a second root element <${tag}>.`);
            else root = node;
            if (!empty) open.push(node);
        }
    }
    if (open.length) throw new Error(`Malformed XML: unclosed tag <${open.at(-1)!.tag}>.`);
    if (!root) throw new Error('Malformed XML: no root element found.');
    return root;
}

interface DeclaredNode { word: string; ports: Map<string, { direction: 'in' | 'out' | 'inout'; type: string }> }
interface Port { direction: 'in' | 'out' | 'inout'; type: string; value?: string }

const quote = (value: string) => JSON.stringify(value);
const WHOLE = /^[+-]?\d+$/;
/** A value as SysML writes it for the type; undefined when it is not one of that type. */
const literalOf = (value: string, type: string): string | undefined => {
    if (type === 'Integer') return WHOLE.test(value.trim()) ? String(Number(value)) : undefined;
    if (type === 'Real') return value.trim() && Number.isFinite(Number(value)) ? String(Number(value)) : undefined;
    if (type === 'Boolean') return ({ true: 'true', 1: 'true', false: 'false', 0: 'false' } as Record<string, string>)[value.trim().toLowerCase()];
    return quote(value);
};
/** Names every action has already, so none of these can be a node's. */
const TAKEN = ['start', 'done', 'self', 'this', 'that', 'treeId', 'tickRate', 'registrationName', 'targetTree', 'subactions'];

/** A BehaviorTree.CPP 4 XML file as a SysML package. */
export function behaviorTreeSysml(xmlText: string, options: BehaviorTreeSysmlOptions = {}): BehaviorTreeImportResult {
    const root = parseXml(xmlText), notes = noteList(), refused: string[] = [];
    if (root.tag !== 'root') throw new Error(`Expected <root> element, found <${root.tag}>.`);
    const format = root.attrs.BTCPP_format;
    if (format !== undefined && format !== BTCPP_FORMAT) throw new Error(`The file is BehaviorTree.CPP format ${format}, and only format ${BTCPP_FORMAT} is read. BehaviorTree.CPP has a converter from format 3.`);
    if (format === undefined) notes.add(`The file does not state BTCPP_format. It was read as format ${BTCPP_FORMAT}`);
    const elements = root.children.filter(child => child.tag === 'BehaviorTree');
    if (!elements.length) throw new Error('The XML file contains no <BehaviorTree> elements.');
    if (/<!--/.test(xmlText)) notes.add('Not imported: the XML comments');

    // The project's own nodes, and what their ports are.
    const declared = new Map<string, DeclaredNode>();
    for (const child of root.children) {
        if (child.tag === 'include') notes.add('Not imported: the file it includes. Import that file by itself', child.attrs.path ?? child.attrs.ros_pkg ?? 'without a path');
        else if (child.tag !== 'BehaviorTree' && child.tag !== 'TreeNodesModel') notes.add('Not imported: an element BehaviorTree.CPP does not have', `<${child.tag}>`);
        if (child.tag !== 'TreeNodesModel') continue;
        for (const { tag: word, attrs: { ID: id }, children } of child.children) {
            // The library's own nodes may be listed too; they are known without it.
            if (!id || (RESERVED_TAGS.has(id) && word !== 'SubTree')) continue;
            if (!['Action', 'Condition', 'Control', 'Decorator', 'SubTree'].includes(word)) { refused.push(`TreeNodesModel: <${word} ID="${id}"> is not a kind of node.`); continue; }
            const ports: DeclaredNode['ports'] = new Map();
            for (const { tag, attrs, text } of children) {
                const direction = ({ input_port: 'in', output_port: 'out', inout_port: 'inout' } as const)[tag];
                if (tag === 'description' || (direction && text)) notes.add('Not imported: the description in TreeNodesModel of', direction ? `${id}.${attrs.name}` : id);
                else if (!direction) notes.add('Not imported: an element of TreeNodesModel BehaviorTree.CPP does not have', `${id} <${tag}>`);
                if (!direction || !attrs.name) continue;
                const type = CPP_TO_SYSML.get(attrs.type ?? '');
                if (!type) notes.add('Read as String, because MEMO does not have the type or the file does not state it', `${id}.${attrs.name}${attrs.type ? ` (${attrs.type})` : ''}`);
                if (attrs.default !== undefined) notes.add('Not imported: the default value of the port', `${id}.${attrs.name} (${attrs.default})`);
                ports.set(attrs.name, { direction, type: type ?? 'String' });
            }
            declared.set(id, { word, ports });
        }
    }

    const unique = (base: string, used: Set<string>) => {
        let name = base;
        for (let n = 2; used.has(name); n++) name = `${base}${n}`;
        used.add(name);
        return name;
    };
    const packageName = options.packageName || 'imported_behavior_trees';
    const treeNames = new Map<string, string>(), usedTrees = new Set<string>();
    for (const [i, { attrs }] of elements.entries()) {
        const id = attrs.ID ?? `Tree${i + 1}`;
        if (attrs.ID === undefined) notes.add('The tree has no ID, and was given one', id);
        if (treeNames.has(id)) refused.push(`Two trees have the ID ${id}.`);
        else treeNames.set(id, unique(identifierOf(id, 'tree'), usedTrees));
    }
    const main = root.attrs.main_tree_to_execute;
    if (main !== undefined && (elements.length > 1 || !treeNames.has(main))) notes.add('Not imported: which tree is the main one', main);

    const body: string[] = [];
    let nodes = 0;
    for (const [i, tree] of elements.entries()) {
        const treeId = tree.attrs.ID ?? `Tree${i + 1}`;
        if (tree.children.length !== 1) refused.push(`${treeId}: a tree has one root node, and this one has ${tree.children.length}.`);
        for (const name of Object.keys(tree.attrs)) if (name !== 'ID') notes.add(`Not imported: ${name} of`, treeId);
        const entries = new Map<string, Set<string>>(), binds: string[] = [];
        // The entries and the root node are named in one body, so a node gives way to an entry, whose name ports use.
        const keys = new Set(TAKEN);
        const collect = ({ attrs, children }: XmlNode) => {
            for (const [name, value] of Object.entries(attrs)) { const key = entryOf(name, value); if (key !== undefined) keys.add(key); }
            children.forEach(collect);
        };
        tree.children.forEach(collect);

        const write = (node: XmlNode, siblings: Set<string>, above: readonly string[], indent: string): string[] => {
            nodes += 1;
            const { attrs, children } = node;
            const explicit = ['Action', 'Condition', 'Control', 'Decorator'].includes(node.tag);
            const id = explicit ? attrs.ID ?? '' : node.tag, own = declared.get(node.tag === 'SubTree' ? attrs.ID ?? '' : id);
            const place = `${treeId}/${attrs.name || id}`;
            if (explicit && !id) refused.push(`${place}: <${node.tag}> has no ID.`);
            const control = TAG_TO_CONTROL.get(id), decorator = TAG_TO_DECORATOR.get(id), kind = control ?? decorator;
            const word = node.tag === 'SubTree' ? 'SubTree' : control ? 'Control' : decorator ? 'Decorator' : BUILT_IN_LEAVES.has(id) ? 'Action' : id === 'ScriptCondition' ? 'Condition'
                : explicit ? node.tag : own?.word ?? (children.length ? '' : 'Action');
            if (!word) refused.push(`${place}: the file does not say whether ${id} is a control node or a decorator. Add it to TreeNodesModel.`);
            if (!own && !kind && !explicit && word === 'Action' && !BUILT_IN_LEAVES.has(id)) notes.add('Read as an action, and its ports as inputs, because TreeNodesModel does not list the node', id);
            if (word === 'Decorator' && children.length !== 1) refused.push(`${place}: a decorator has one child, and this one has ${children.length}.`);
            if (word !== 'Decorator' && word !== 'Control' && word && children.length) refused.push(`${place}: only a control node or a decorator has children.`);
            const cases = SWITCH_TAGS.indexOf(id as typeof SWITCH_TAGS[number]);
            if (cases >= 0 && children.length !== cases + 3) refused.push(`${place}: ${id} has ${cases + 3} children, its cases and a default, and this one has ${children.length}.`);
            if (node.text) notes.add('Not imported: the text inside the node', place);

            const name = unique(identifierOf(attrs.name || (word === 'SubTree' ? attrs.ID ?? '' : id), 'node'), siblings), path = [...above, name];
            const lines: string[] = [];
            if (attrs.name) lines.push(`@MemoIdentity { :>> label = ${quote(attrs.name)}; }`);
            const state = (attribute: string, value: string) => lines.push(`attribute :>> ${attribute} = ${value};`);
            if (control) state('controlKind', `BehaviorTreeControlKind::${control}`);
            if (decorator) state('decoratorKind', `BehaviorTreeDecoratorKind::${decorator}`);
            if (word === 'SubTree') {
                const target = treeNames.get(attrs.ID ?? '');
                if (!attrs.ID) refused.push(`${place}: <SubTree> has no ID.`);
                state('subTreeId', quote(attrs.ID ?? ''));
                if (target) lines.push(`ref :>> targetTree = ${textualName(packageName)}::${textualName(target)};`);
                else notes.add('The file does not have the tree this subtree runs', `${place} (${attrs.ID})`);
            } else if (id !== 'ScriptCondition' && (!kind || LOOP_TAGS.includes(id as typeof LOOP_TAGS[number])) && id !== name) state('registrationName', quote(id));

            const ports = new Map<string, Port>(own?.ports);
            for (const [port, value] of Object.entries(attrs)) {
                if (port === 'name' || port === 'ID') continue;
                if (port === '_autoremap' && word === 'SubTree' && literalOf(value, 'Boolean')) { state('autoRemap', literalOf(value, 'Boolean')!); continue; }
                if (port.startsWith('_') || port.includes(':')) { notes.add(`Not imported: ${port}="${value}" of`, place); continue; }
                if (id === 'ScriptCondition' && port === 'code') { state('conditionExpression', quote(value)); continue; }
                const attribute = PORT_ATTRIBUTES[kind ?? '']?.[port];
                if (attribute?.type === 'string') { state(attribute.attribute, quote(value)); continue; }
                if (attribute && WHOLE.test(value.trim())) {
                    state(attribute.attribute, attribute.type === 'duration' ? `${Number(value) / 1000} [s]` : String(Number(value)));
                    continue;
                }
                const known = own?.ports.get(port), library = !own && RESERVED_TAGS.has(id) && word !== 'SubTree';
                let type = known?.type ?? (library ? BUILT_IN_PORT_TYPES[port] : undefined) ?? 'String';
                const direction = known?.direction ?? (word === 'SubTree' ? 'inout'
                    : (kind === 'loopNode' && port === 'value') || (id === 'SetBlackboard' && port === 'output_key') ? 'out' : 'in');
                if (own && !known && word !== 'SubTree') notes.add('Read as an input, because TreeNodesModel does not list the port', `${id}.${port}`);
                const key = entryOf(port, value);
                if (key !== undefined) {
                    entries.set(key, (entries.get(key) ?? new Set()).add(type));
                    binds.push(`bind ${[...path, port].map(textualName).join('.')} = ${textualName(key)};`);
                    ports.set(port, { direction, type });
                    continue;
                }
                if (literalOf(value, type) === undefined) {
                    notes.add('Read as String, because the value is not one of the type of the port', `${place}.${port} (${value})`);
                    type = 'String';
                }
                ports.set(port, { direction, type, value: literalOf(value, type) });
            }
            for (const [port, { direction, type, value }] of ports) lines.push(`${direction} ${textualName(port)} : ${type}${value === undefined ? '' : ` = ${value}`};`);
            const within = new Set([...TAKEN, ...ports.keys()]);
            return [
                `${indent}action ${textualName(name)} : ${NODE_KINDS[word] ?? 'BehaviorTreeNode'} {`,
                ...lines.map(line => `${indent}    ${line}`),
                ...children.flatMap(child => write(child, within, path, `${indent}    `)),
                `${indent}}`,
            ];
        };
        const written = tree.children.flatMap(child => write(child, keys, [], '        '));
        body.push('', `    action ${textualName(treeNames.get(treeId) ?? 'tree')} : BehaviorTree {`, `        @MemoIdentity { :>> label = ${quote(treeId)}; }`, `        attribute :>> treeId = ${quote(treeId)};`);
        for (const [key, types] of entries) {
            const type = [...types].find(one => one !== 'String') ?? 'String';
            if (types.size > 1) notes.add('Ports of different types use one blackboard entry', `${treeId}.${key} (${[...types].join(', ')}; written as ${type})`);
            body.push(`        attribute ${textualName(key)} : ${type};`);
        }
        body.push('', ...written, ...binds.length ? ['', ...binds.map(bind => `        ${bind}`)] : [], '    }');
    }
    if (refused.length) throw new Error(`The file cannot be imported:\n${refused.map(line => `  ${line}`).join('\n')}`);

    const said = notes.lines();
    const comments = [...options.comments ?? [], ...said].map(line => `// ${line.replace(/\s+/g, ' ')}`);
    return {
        packageName, trees: [...treeNames.keys()], nodes, notes: said,
        sysml: [...comments, `package ${textualName(packageName)} {`, '    private import memo::*;', '    private import ScalarValues::*;', ...body, '}', ''].join('\n'),
    };
}

const NODE_KINDS: Readonly<Record<string, string>> = {
    Action: 'BehaviorTreeActionNode', Condition: 'BehaviorTreeConditionNode', Control: 'BehaviorTreeControlNode',
    Decorator: 'BehaviorTreeDecoratorNode', SubTree: 'BehaviorTreeSubTree',
};

/** The blackboard entry a port's value names: `{key}`, or `{=}` for the entry with the name of the port. */
function entryOf(port: string, value: string): string | undefined {
    const key = port.startsWith('_') ? undefined : value.trim().match(/^\{([^{}]+)\}$/)?.[1].trim();
    return key === '=' ? port : key || undefined;
}
