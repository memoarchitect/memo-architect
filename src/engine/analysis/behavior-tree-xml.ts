// ─── A behavior tree as BehaviorTree.CPP 4 XML ───────────────────────────────
//
// Writes a tree of the model, and every tree its subtrees reach, as one file that `bt4.xsd` accepts. What the format has
// no place for is named in `notes`. A tree the format cannot express at all is refused, with everything that is wrong.
// ─────────────────────────────────────────────────────────────────────────────

import { relationshipsOfType, type ActionParameter, type MemoElement, type MemoModelDTO } from '@memoarchitect/tools/browser';
import { behaviorTrees, type BehaviorTreeStep } from './behavior-tree.js';
import {
    BTCPP_FORMAT, BUILT_IN_LEAVES, CONTROL_TO_TAG, DECORATOR_TO_TAG, LOOP_TAGS, PORT_ATTRIBUTES, REQUIRED_PORTS, RESERVED_TAGS,
    SWITCH_TAGS, SYSML_TO_CPP, identifierOf, isPortName, noteList,
} from './behavior-tree-format.js';

export interface BehaviorTreeXmlExport {
    /** The `ID` of the tree that is run. */
    mainTreeId: string;
    /** The `ID` of every tree in the file, the main tree first. */
    trees: string[];
    nodes: number;
    xml: string;
    /** What the model says and the file does not. */
    notes: string[];
}

const MILLISECONDS: Readonly<Record<string, number>> = {
    ms: 1, 'milli*s': 1, millisecond: 1, s: 1000, second: 1000, min: 60_000, minute: 60_000, h: 3_600_000, hour: 3_600_000,
    us: 0.001, 'micro*s': 0.001, microsecond: 0.001,
};

/** A duration as whole milliseconds; undefined when its unit is not known or it is not a whole number of them. */
export function durationToMs(raw: string | undefined): number | undefined {
    const match = raw?.trim().match(/^([^\s[]+)(?:\s*\[(?:SI::)?([^\]]+)\])?$/);
    const factor = match ? MILLISECONDS[(match[2] ?? 'ms').trim()] : undefined;
    if (!match || factor === undefined) return undefined;
    const exact = Number(match[1]) * factor, whole = Math.round(exact);
    return Math.abs(exact - whole) < 1e-6 ? whole : undefined;
}

/** The file name an exported tree gets when none is given. */
export function behaviorTreeFileName(mainTreeId: string): string {
    const slug = mainTreeId.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    return `${slug || 'behavior-tree'}.xml`;
}

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;', '\n': '&#10;', '\r': '&#13;', '\t': '&#9;' };
const attributesText = (attributes: Iterable<readonly [string, string]>) =>
    [...attributes].map(([key, value]) => ` ${key}="${value.replace(/[&"<>\n\r\t]/g, c => ESCAPES[c])}"`).join('');

const treeIdOf = (tree: MemoElement) => tree.attributes.treeId || tree.shortName || tree.name;
const literal = (value: string | undefined) => value?.replace(/^.*::/, '') || undefined;
/** The two parts of a qualified name: its owner, and its own name without the quotes SysML writes it in. */
const splitName = (qualified: string): [string, string] => {
    const own = qualified.match(/'(?:[^'\\]|\\.)*'$|[^:]*$/)![0];
    return [qualified.slice(0, -own.length - 2), own.startsWith("'") ? own.slice(1, -1).replace(/\\(.)/g, '$1') : own];
};

/** What the builder records about any action, and the label, which is the node's `name`. */
const NOT_CONTENT = new Set(['behaviorKind', 'actionType', 'usageType', 'subsets', 'label', 'name', 'registrationName']);

interface NodeModel { word: string; ports: Map<string, ActionParameter> }

/** Export a behavior tree and the trees its subtrees run. Without an id, the model's one tree. */
export function behaviorTreeXml(model: MemoModelDTO, treeElementId?: string): BehaviorTreeXmlExport {
    const source = behaviorTrees(model);
    const main = treeElementId !== undefined ? model.elements[treeElementId] : source.trees.length === 1 ? source.trees[0] : undefined;
    if (!main || !source.is(main, 'BehaviorTree')) {
        throw new Error(treeElementId !== undefined ? `Element "${treeElementId}" is not a BehaviorTree.`
            : source.trees.length ? 'The model has several behavior trees; specify one.' : 'The model has no behavior trees to export.');
    }
    const notes = noteList(), refused: string[] = [];
    const lost = (what: string, place: string) => notes.add(`Not in the file, which has no place for it: ${what} of`, place);

    /** An element and what it takes its content from: the definition that types it, and what that specializes. */
    const lineage = (element: MemoElement): MemoElement[] => {
        const out: MemoElement[] = [];
        for (let at: MemoElement | undefined = element; at && !out.includes(at);) {
            out.push(at);
            const above: string | undefined = at.isDefinition ? at.specializes?.[0] : at.typedBy;
            at = above ? model.elements[above] : undefined;
        }
        return out;
    };
    const attributesOf = (element: MemoElement): Record<string, string> => Object.assign({}, ...lineage(element).reverse().map(e => e.attributes));
    /** Its ports, each with what it is given: a value, or `{key}` for the blackboard entry it is bound to. */
    const portsOf = (element: MemoElement, tree: MemoElement) => {
        const line = lineage(element).reverse(), trees = lineage(tree).map(e => e.id);
        const ports = new Map<string, ActionParameter & { given?: string }>();
        for (const at of line) {
            for (const parameter of at.parameters ?? []) {
                const inherited = ports.get(parameter.name);
                ports.set(parameter.name, { ...inherited, ...parameter, given: parameter.value ?? inherited?.given });
            }
            for (const [name, feature] of Object.entries(at.parameterBindings ?? {})) {
                const port = ports.get(name), [owner, key] = splitName(feature);
                if (!port) continue;
                if (trees.includes(owner)) port.given = `{${key}}`;
                else notes.add('Not in the file: a port is bound to a feature that is not an attribute of its tree', `${element.shortName}.${name}`);
            }
        }
        return ports;
    };

    const models = new Map<string, NodeModel>();
    let nodes = 0;

    const write = (step: BehaviorTreeStep, tree: MemoElement, used: Set<string>, indent: string): string[] => {
        nodes += 1;
        const { element, children } = step, place = element.shortName ?? element.name;
        const attributes = attributesOf(element), ports = portsOf(element, tree);
        const registered = attributes.registrationName || place;
        const written = new Set<string>(), out = new Map<string, string>();
        let tag = registered, word = '', kind: string | undefined;

        if (source.is(element, 'BehaviorTreeControlNode')) {
            kind = literal(attributes.controlKind);
            if (kind === 'switchNode') {
                tag = SWITCH_TAGS[children.length - 3];
                if (!tag) refused.push(`${place}: a switch has 2 to 6 cases and a default, so 3 to 7 children, and this one has ${children.length}.`);
            } else if (kind) tag = CONTROL_TO_TAG[kind];
            else if (attributes.registrationName) word = 'Control';
            else refused.push(`${place}: state its controlKind, or its registrationName for a control node of your own.`);
            written.add('controlKind');
        } else if (source.is(element, 'BehaviorTreeDecoratorNode')) {
            kind = literal(attributes.decoratorKind);
            if (kind === 'loopNode') {
                tag = LOOP_TAGS.find(name => name === attributes.registrationName) ?? LOOP_TAGS[0];
                if (tag !== attributes.registrationName) notes.add('Written as LoopString. State LoopInt, LoopDouble or LoopBool as registrationName for another queue', place);
            } else if (kind) tag = DECORATOR_TO_TAG[kind];
            else if (attributes.registrationName) word = 'Decorator';
            else refused.push(`${place}: state its decoratorKind, or its registrationName for a decorator of your own.`);
            if (children.length !== 1) refused.push(`${place}: a decorator has one child, and this one has ${children.length}.`);
            written.add('decoratorKind');
        } else if (source.is(element, 'BehaviorTreeSubTree')) {
            const target = source.treeOf(element);
            const id = target ? treeIdOf(target) : attributes.subTreeId || attributes.targetTree;
            tag = 'SubTree';
            if (!id) refused.push(`${place}: state the tree it runs, as subTreeId or targetTree.`);
            else if (!target) notes.add('The model does not have the tree this subtree runs, so the file does not either', `${place} (${id})`);
            else if (attributes.subTreeId && attributes.subTreeId !== id) notes.add(`subTreeId names no tree, so the ID of targetTree is written`, place);
            out.set('ID', id ?? '');
            if (attributes.autoRemap !== undefined) out.set('_autoremap', attributes.autoRemap);
            for (const name of ['subTreeId', 'targetTree', 'autoRemap']) written.add(name);
            for (const port of ports.values()) if (port.direction !== 'inout') lost('the direction of the port', `${place}.${port.name}`);
        } else if (source.is(element, 'BehaviorTreeConditionNode')) {
            if (attributes.conditionExpression && !attributes.registrationName && !ports.size) {
                tag = 'ScriptCondition';
                out.set('code', attributes.conditionExpression);
                written.add('conditionExpression');
            } else word = 'Condition';
        } else if (!BUILT_IN_LEAVES.has(registered)) word = 'Action';

        // A node of the project's own is written by its name, and listed with its ports.
        if (word) {
            if (RESERVED_TAGS.has(tag)) refused.push(`${place}: "${tag}" is a name of BehaviorTree.CPP's own. State another registrationName.`);
            else if (!/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(tag)) refused.push(`${place}: "${tag}" is not a name BehaviorTree.CPP accepts for a node. State another registrationName.`);
            const known = models.get(tag) ?? { word, ports: new Map() };
            if (known.word !== word) refused.push(`${place}: "${tag}" is a ${known.word} and a ${word}. Give one of them another registrationName.`);
            for (const port of ports.values()) if (!known.ports.has(port.name) && isPortName(port.name)) known.ports.set(port.name, port);
            models.set(tag, known);
        }
        if (children.length && !source.is(element, 'BehaviorTreeControlNode') && !source.is(element, 'BehaviorTreeDecoratorNode')) {
            refused.push(`${place}: only a control node or a decorator has children.`);
        }

        for (const [port, { attribute, type }] of Object.entries(PORT_ATTRIBUTES[kind ?? ''] ?? {})) {
            const value = attributes[attribute];
            if (value === undefined || value === '') continue;
            written.add(attribute);
            const text = type === 'duration' ? durationToMs(value)?.toString() : value;
            if (text === undefined) refused.push(`${place}: ${attribute} is ${value}, which is not a whole number of milliseconds.`);
            else out.set(port, text);
        }
        for (const { name, given, type } of ports.values()) {
            if (given === undefined) continue;
            if (!isPortName(name)) notes.add('Not in the file: BehaviorTree.CPP does not accept the name of the port', `${place}.${name}`);
            else if (given === '' && type !== 'String') notes.add('Not in the file: the value of a port is an expression, not a plain value', `${place}.${name}`);
            else if (out.has(name)) notes.add('Not in the file: an attribute of the node already states the port', `${place}.${name}`);
            else out.set(name, given);
            if (given.startsWith('{')) used.add(given.slice(1, -1));
        }
        for (const port of REQUIRED_PORTS[tag] ?? []) if (!out.has(port)) {
            const attribute = PORT_ATTRIBUTES[kind ?? '']?.[port]?.attribute;
            refused.push(`${place}: ${tag} needs ${attribute ? `${attribute}, or a value for the port ${port}` : `a value for the port ${port}`}.`);
        }
        for (const [name, value] of Object.entries(attributes)) if (!NOT_CONTENT.has(name) && !written.has(name) && value !== '' && !value.startsWith('<')) lost(name, place);
        if (element.doc) lost('the description', place);

        // A usage named after its tag has no name of its own.
        const label = attributes.label || (element.name !== element.shortName ? element.name : '')
            || (tag !== place && place.replace(/\d+$/, '') !== identifierOf(out.get('ID') ?? tag ?? '', 'node') ? place : '');
        const text = attributesText([...(out.has('ID') ? [['ID', out.get('ID')!] as const] : []), ...(label ? [['name', label] as const] : []), ...[...out].filter(([name]) => name !== 'ID')]);
        return children.length
            ? [`${indent}<${tag}${text}>`, ...children.flatMap(child => write(child, tree, used, `${indent}  `)), `${indent}</${tag}>`]
            : [`${indent}<${tag}${text}/>`];
    };

    const lines: string[] = [], ids: string[] = [], reached = [main];
    const drawn = new Set<string>();
    for (const tree of reached) {
        const id = treeIdOf(tree), step = source.read(tree.id)!;
        if (ids.includes(id)) refused.push(`${tree.id}: another tree in the file has the treeId ${id} too.`);
        if (step.children.length !== 1) refused.push(`${id}: a tree has one root node, and this one has ${step.children.length}.`);
        ids.push(id);
        const used = new Set<string>();
        lines.push(`  <BehaviorTree${attributesText([['ID', id]])}>`, ...step.children.flatMap(child => write(child, tree, used, '    ')), '  </BehaviorTree>');
        for (const [name, value] of Object.entries(attributesOf(tree))) {
            if (NOT_CONTENT.has(name) || name === 'treeId' || value === '') continue;
            // An entry is in the file where a port names it.
            if (!value.startsWith('<')) lost(name, id);
            else if (!used.has(name)) notes.add('Not in the file: a blackboard entry that no port is bound to', `${id}.${name}`);
        }
        if (tree.doc) lost('the description', id);
        const visit = (at: BehaviorTreeStep) => {
            drawn.add(at.element.id);
            const target = source.is(at.element, 'BehaviorTreeSubTree') ? source.treeOf(at.element) : undefined;
            if (target && !reached.includes(target)) reached.push(target);
            at.children.forEach(visit);
        };
        visit(step);
    }
    for (const { sourceId } of relationshipsOfType(model, 'invokesFunction')) {
        if (drawn.has(sourceId)) lost('the function it invokes', model.elements[sourceId]?.shortName ?? sourceId);
    }
    if (refused.length) throw new Error(`BehaviorTree.CPP cannot express this tree:\n${refused.map(line => `  ${line}`).join('\n')}`);

    if (models.size) {
        lines.push('  <TreeNodesModel>');
        for (const [id, { word, ports }] of [...models].sort(([a], [b]) => a.localeCompare(b))) {
            const listed = [...ports.values()].map(port => {
                const type = SYSML_TO_CPP[port.type];
                if (!type) notes.add(`The type ${port.type} is left out, because BehaviorTree.CPP does not have it`, `${id}.${port.name}`);
                return `      <${port.direction === 'in' ? 'input' : port.direction === 'out' ? 'output' : 'inout'}_port${attributesText([['name', port.name], ...(type ? [['type', type] as const] : [])])}/>`;
            });
            const open = `    <${word}${attributesText([['ID', id]])}`;
            lines.push(...listed.length ? [`${open}>`, ...listed, `    </${word}>`] : [`${open}/>`]);
        }
        lines.push('  </TreeNodesModel>');
    }
    return {
        mainTreeId: ids[0], trees: ids, nodes, notes: notes.lines(),
        xml: ['<?xml version="1.0" encoding="UTF-8"?>', `<root${attributesText([['BTCPP_format', BTCPP_FORMAT], ['main_tree_to_execute', ids[0]]])}>`, ...lines, '</root>', ''].join('\n'),
    };
}
