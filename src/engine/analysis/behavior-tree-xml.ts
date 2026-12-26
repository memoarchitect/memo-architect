// ─── BehaviorTree.CPP 4.11 XML export ────────────────────────────────────────
//
// Writes one or more MEMO behavior trees as a BehaviorTree.CPP 4 (`BTCPP_format="4"`) XML file, following the
// 4.11.0 `bt4.xsd` schema. Core MEMO stays independent of BehaviorTree.CPP: this only translates the model's
// `BehaviorTree*` elements to XML.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { behaviorTrees, type BehaviorTreeStep, type BehaviorTrees } from './behavior-tree.js';

export const BTCPP_FORMAT = '4';
export const BTCPP_SCHEMA = 'BehaviorTree.CPP 4.11 (bt4.xsd)';

/** MEMO `BehaviorTreeControlKind` literal → BehaviorTree.CPP 4 XML tag. */
export const CONTROL_TO_TAG: Record<string, string> = {
    sequence: 'Sequence',
    asyncSequence: 'AsyncSequence',
    reactiveSequence: 'ReactiveSequence',
    sequenceWithMemory: 'SequenceWithMemory',
    fallback: 'Fallback',
    asyncFallback: 'AsyncFallback',
    reactiveFallback: 'ReactiveFallback',
    parallelNode: 'Parallel',
    parallelAll: 'ParallelAll',
    ifThenElse: 'IfThenElse',
    whileDoElse: 'WhileDoElse',
    switchNode: 'Switch2',
    tryCatch: 'TryCatch',
    finallyNode: 'Finally',
};

/** MEMO `BehaviorTreeDecoratorKind` literal → BehaviorTree.CPP 4 XML tag. */
export const DECORATOR_TO_TAG: Record<string, string> = {
    inverter: 'Inverter',
    forceSuccess: 'ForceSuccess',
    forceFailure: 'ForceFailure',
    repeat: 'Repeat',
    retryUntilSuccessful: 'RetryUntilSuccessful',
    keepRunningUntilFailure: 'KeepRunningUntilFailure',
    timeout: 'Timeout',
    delay: 'Delay',
    runOnce: 'RunOnce',
    precondition: 'Precondition',
    loopNode: 'LoopString',
    skipUnlessUpdated: 'SkipUnlessUpdated',
    waitValueUpdate: 'WaitValueUpdate',
};

const RESERVED_TAGS = new Set<string>([
    ...Object.values(CONTROL_TO_TAG),
    ...Object.values(DECORATOR_TO_TAG),
    'Switch3', 'Switch4', 'Switch5', 'Switch6',
    'LoopInt', 'LoopDouble', 'LoopBool',
    'SubTree', 'Action', 'Condition', 'Control', 'Decorator',
    'Script', 'ScriptCondition', 'AlwaysSuccess', 'AlwaysFailure',
    'BehaviorTree', 'TreeNodesModel', 'root', 'include',
]);

const SYSML_TYPE_TO_CPP: Record<string, string> = {
    String: 'std::string',
    Integer: 'int',
    Real: 'double',
    Boolean: 'bool',
};

const XML_NAME = /^[A-Za-z_][A-Za-z0-9._-]*$/;

const literal = (value: string | undefined): string | undefined => value?.replace(/^.*::/, '') || undefined;

const escapeAttr = (value: string): string => value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

/** Parse a SysML duration string (e.g. `"2 [second]"`, `"500 [ms]"`, `"250"`) into integer milliseconds. */
export function durationToMs(raw: string | undefined): number | undefined {
    if (!raw) return undefined;
    const match = raw.trim().match(/^(-?\d+(?:\.\d+)?)(?:\s*\[([^\]]+)\])?/);
    if (!match) return undefined;
    const amount = Number(match[1]);
    if (!Number.isFinite(amount)) return undefined;
    const unit = (match[2] ?? 'ms').trim().toLowerCase();
    if (unit === 's' || unit === 'sec' || unit === 'second' || unit === 'seconds') return Math.round(amount * 1000);
    if (unit === 'min' || unit === 'minute' || unit === 'minutes') return Math.round(amount * 60_000);
    if (unit === 'h' || unit === 'hr' || unit === 'hour' || unit === 'hours') return Math.round(amount * 3_600_000);
    if (unit === 'us' || unit === 'µs' || unit === 'microsecond' || unit === 'microseconds') return Math.round(amount / 1000);
    return Math.round(amount);
}

export interface BehaviorTreeXmlExport {
    /** The main tree's BehaviorTree.CPP `ID`. */
    mainTreeId: string;
    /** Every `<BehaviorTree ID="...">` written to the file, main tree first. */
    trees: string[];
    /** Total behavior tree nodes serialized across all exported trees. */
    nodes: number;
    /** The formatted BehaviorTree.CPP 4 XML text. */
    xml: string;
    /** Anything the model left unstated or that could not be represented directly. */
    notes: string[];
}

interface ModelPort {
    name: string;
    direction: 'in' | 'out' | 'inout';
    type?: string;
}

interface NodeModelEntry {
    kind: 'Action' | 'Condition' | 'SubTree';
    id: string;
    ports: Map<string, ModelPort>;
}

const treeIdentifier = (tree: MemoElement): string => tree.attributes.treeId || tree.shortName || tree.name;

const leafRegistration = (element: MemoElement): string => element.attributes.registrationName || element.shortName || element.name;

/** Slugged default filename for an exported behavior tree XML file. */
export function behaviorTreeFileName(mainTreeId: string): string {
    const slug = mainTreeId
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase();
    return `${slug || 'behavior-tree'}.xml`;
}

function formatAttrs(attrs: readonly [string, string | undefined][]): string {
    return attrs
        .filter((pair): pair is [string, string] => pair[1] !== undefined && pair[1] !== '')
        .map(([key, value]) => ` ${key}="${escapeAttr(value)}"`)
        .join('');
}

function recordNodeModel(
    models: Map<string, NodeModelEntry>,
    kind: NodeModelEntry['kind'],
    id: string,
    element: MemoElement,
): void {
    const key = `${kind}:${id}`;
    let entry = models.get(key);
    if (!entry) {
        entry = { kind, id, ports: new Map() };
        models.set(key, entry);
    }
    for (const param of element.parameters ?? []) {
        const direction = param.direction === 'out' || param.direction === 'inout' ? param.direction : 'in';
        if (!entry.ports.has(param.name)) {
            entry.ports.set(param.name, {
                name: param.name,
                direction,
                type: param.type ? (SYSML_TYPE_TO_CPP[param.type] ?? param.type) : undefined,
            });
        }
    }
}

/** Collect bindings from a node's parameters to tree blackboard entries, if present as `bind` relationships. */
function bindingsOf(model: MemoModelDTO): Map<string, Map<string, string>> {
    const out = new Map<string, Map<string, string>>();
    const add = (nodeId: string, port: string, bbKey: string) => {
        let map = out.get(nodeId);
        if (!map) { map = new Map(); out.set(nodeId, map); }
        map.set(port, bbKey);
    };
    for (const rel of model.relationships) {
        if (rel.type !== 'bind' && rel.type !== 'binding') continue;
        // Expect `...::node::port` bound to `...::tree::bbKey` (in either direction).
        const split = (id: string) => {
            const idx = id.lastIndexOf('::');
            return idx > 0 ? { parent: id.slice(0, idx), leaf: id.slice(idx + 2) } : undefined;
        };
        const a = split(rel.sourceId), b = split(rel.targetId);
        if (!a || !b) continue;
        const aEl = model.elements[a.parent], bEl = model.elements[b.parent];
        if (aEl && bEl) {
            if (bEl.kind === 'BehaviorTree') add(a.parent, a.leaf, b.leaf);
            else if (aEl.kind === 'BehaviorTree') add(b.parent, b.leaf, a.leaf);
        }
    }
    return out;
}

function serializeStep(
    step: BehaviorTreeStep,
    trees: BehaviorTrees,
    bindings: Map<string, Map<string, string>>,
    models: Map<string, NodeModelEntry>,
    notes: string[],
    indent: string,
    counter: { count: number },
): string[] {
    counter.count += 1;
    const { element, children } = step;
    const attrs = element.attributes ?? {};
    const nodeBindings = bindings.get(element.id);
    const portAttrs = (): [string, string][] => (element.parameters ?? []).flatMap(param => {
        const bound = nodeBindings?.get(param.name);
        return bound ? [[param.name, `{${bound}}`]] : [];
    });

    let tag: string;
    const xmlAttrs: [string, string | undefined][] = [];

    if (trees.is(element, 'BehaviorTreeControlNode')) {
        const kind = literal(attrs.controlKind);
        if (kind === 'switchNode') {
            const cases = Math.min(6, Math.max(2, children.length > 1 ? children.length - 1 : 2));
            tag = `Switch${cases}`;
        } else {
            tag = (kind && CONTROL_TO_TAG[kind]) || 'Sequence';
            if (!kind || !CONTROL_TO_TAG[kind]) notes.push(`${element.shortName}: controlKind "${kind ?? ''}" defaulted to Sequence.`);
        }
        if (element.name && element.name !== tag && element.name !== element.shortName) xmlAttrs.push(['name', element.name]);
        if (kind === 'parallelNode') {
            if (attrs.successThreshold) xmlAttrs.push(['success_count', attrs.successThreshold]);
            if (attrs.failureThreshold) xmlAttrs.push(['failure_count', attrs.failureThreshold]);
        } else if (kind === 'parallelAll' && attrs.failureThreshold) {
            xmlAttrs.push(['max_failures', attrs.failureThreshold]);
        }
    } else if (trees.is(element, 'BehaviorTreeDecoratorNode')) {
        const kind = literal(attrs.decoratorKind);
        tag = (kind && DECORATOR_TO_TAG[kind]) || 'Inverter';
        if (!kind || !DECORATOR_TO_TAG[kind]) notes.push(`${element.shortName}: decoratorKind "${kind ?? ''}" defaulted to Inverter.`);
        if (element.name && element.name !== tag && element.name !== element.shortName) xmlAttrs.push(['name', element.name]);
        if (kind === 'repeat' && attrs.numCycles) xmlAttrs.push(['num_cycles', attrs.numCycles]);
        if (kind === 'retryUntilSuccessful' && attrs.numAttempts) xmlAttrs.push(['num_attempts', attrs.numAttempts]);
        if (kind === 'timeout') {
            const ms = durationToMs(attrs.timeoutMs);
            if (ms !== undefined) xmlAttrs.push(['msec', String(ms)]);
        }
        if (kind === 'delay') {
            const ms = durationToMs(attrs.delayMs);
            if (ms !== undefined) xmlAttrs.push(['delay_msec', String(ms)]);
        }
        if (kind === 'precondition' && attrs.conditionScript) xmlAttrs.push(['if', attrs.conditionScript]);
    } else if (trees.is(element, 'BehaviorTreeSubTree')) {
        const target = trees.treeOf(element);
        const subId = attrs.subTreeId || (target ? treeIdentifier(target) : element.shortName) || element.name;
        tag = 'SubTree';
        xmlAttrs.push(['ID', subId]);
        if (element.name && element.name !== subId && element.name !== element.shortName) xmlAttrs.push(['name', element.name]);
        if (attrs.autoRemap === 'true') xmlAttrs.push(['_autoremap', 'true']);
        xmlAttrs.push(...portAttrs());
        if ((element.parameters ?? []).length > 0) recordNodeModel(models, 'SubTree', subId, element);
    } else if (trees.is(element, 'BehaviorTreeConditionNode')) {
        const reg = leafRegistration(element);
        if (attrs.conditionExpression && !attrs.registrationName && !(element.parameters ?? []).length) {
            tag = 'ScriptCondition';
            if (element.name && element.name !== element.shortName) xmlAttrs.push(['name', element.name]);
            xmlAttrs.push(['code', attrs.conditionExpression]);
        } else {
            const useShortTag = XML_NAME.test(reg) && !RESERVED_TAGS.has(reg);
            tag = useShortTag ? reg : 'Condition';
            if (!useShortTag) xmlAttrs.push(['ID', reg]);
            if (element.name && element.name !== reg) xmlAttrs.push(['name', element.name]);
            if (attrs.conditionExpression) xmlAttrs.push(['code', attrs.conditionExpression]);
            xmlAttrs.push(...portAttrs());
            recordNodeModel(models, 'Condition', reg, element);
        }
    } else {
        // BehaviorTreeActionNode (or any other BehaviorTreeNode subtype).
        const reg = leafRegistration(element);
        const useShortTag = XML_NAME.test(reg) && !RESERVED_TAGS.has(reg);
        tag = useShortTag ? reg : 'Action';
        if (!useShortTag) xmlAttrs.push(['ID', reg]);
        if (element.name && element.name !== reg) xmlAttrs.push(['name', element.name]);
        xmlAttrs.push(...portAttrs());
        recordNodeModel(models, 'Action', reg, element);
    }

    const attrText = formatAttrs(xmlAttrs);
    if (children.length === 0) return [`${indent}<${tag}${attrText}/>`];
    return [
        `${indent}<${tag}${attrText}>`,
        ...children.flatMap(child => serializeStep(child, trees, bindings, models, notes, `${indent}  `, counter)),
        `${indent}</${tag}>`,
    ];
}

function serializeTreeNodesModel(models: Map<string, NodeModelEntry>): string[] {
    if (models.size === 0) return [];
    const entries = [...models.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
    const lines = ['  <TreeNodesModel>'];
    for (const entry of entries) {
        const ports = [...entry.ports.values()];
        if (ports.length === 0) {
            lines.push(`    <${entry.kind} ID="${escapeAttr(entry.id)}" editable="true"/>`);
            continue;
        }
        lines.push(`    <${entry.kind} ID="${escapeAttr(entry.id)}" editable="true">`);
        for (const port of ports) {
            const portTag = port.direction === 'out' ? 'output_port' : port.direction === 'inout' ? 'inout_port' : 'input_port';
            lines.push(`      <${portTag}${formatAttrs([['name', port.name], ['type', port.type]])}/>`);
        }
        lines.push(`    </${entry.kind}>`);
    }
    lines.push('  </TreeNodesModel>');
    return lines;
}

/**
 * Export one behavior tree (and any subtrees it references) to BehaviorTree.CPP 4.11 XML.
 * When `treeElementId` is omitted and the model has only one tree, exports that tree.
 */
export function behaviorTreeXml(model: MemoModelDTO, treeElementId?: string): BehaviorTreeXmlExport {
    const bt = behaviorTrees(model);
    const rootTree = treeElementId
        ? model.elements[treeElementId]
        : (bt.trees.length === 1 ? bt.trees[0] : undefined);
    if (!rootTree || !bt.is(rootTree, 'BehaviorTree')) {
        throw new Error(treeElementId
            ? `Element "${treeElementId}" is not a BehaviorTree.`
            : (bt.trees.length === 0 ? 'The model has no behavior trees to export.' : 'The model has several behavior trees; specify one.'));
    }

    // Walk reachable trees starting from rootTree (main tree first, then referenced subtrees in encounter order).
    const queue: MemoElement[] = [rootTree];
    const visited = new Set<string>([rootTree.id]);
    const stepsByTree: { tree: MemoElement; step: BehaviorTreeStep }[] = [];
    const notes: string[] = [];

    while (queue.length > 0) {
        const current = queue.shift()!;
        const step = bt.read(current.id);
        if (!step) continue;
        stepsByTree.push({ tree: current, step });
        const walk = (node: BehaviorTreeStep) => {
            if (bt.is(node.element, 'BehaviorTreeSubTree')) {
                const target = bt.treeOf(node.element);
                if (target && !visited.has(target.id)) {
                    visited.add(target.id);
                    queue.push(target);
                } else if (!target) {
                    notes.push(`${node.element.shortName}: subtree target "${node.element.attributes.subTreeId ?? node.element.attributes.targetTree ?? ''}" is not in the model.`);
                }
            }
            for (const child of node.children) walk(child);
        };
        walk(step);
    }

    const bindings = bindingsOf(model);
    const models = new Map<string, NodeModelEntry>();
    const counter = { count: 0 };
    const mainTreeId = treeIdentifier(rootTree);
    const exportedTrees: string[] = [];
    const lines: string[] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<root BTCPP_format="${BTCPP_FORMAT}" main_tree_to_execute="${escapeAttr(mainTreeId)}">`,
    ];

    for (const { tree, step } of stepsByTree) {
        const id = treeIdentifier(tree);
        exportedTrees.push(id);
        if (step.children.length === 0) {
            notes.push(`${id}: behavior tree has no root node.`);
            lines.push(`  <BehaviorTree ID="${escapeAttr(id)}"/>`);
            continue;
        }
        if (step.children.length > 1) {
            notes.push(`${id}: behavior tree has ${step.children.length} top-level nodes; BehaviorTree.CPP expects 1 root node.`);
        }
        lines.push(`  <BehaviorTree ID="${escapeAttr(id)}">`);
        for (const child of step.children) {
            lines.push(...serializeStep(child, bt, bindings, models, notes, '    ', counter));
        }
        lines.push('  </BehaviorTree>');
    }

    lines.push(...serializeTreeNodesModel(models));
    lines.push('</root>', '');

    return { mainTreeId, trees: exportedTrees, nodes: counter.count, xml: lines.join('\n'), notes };
}
