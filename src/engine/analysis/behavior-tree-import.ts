// ─── BehaviorTree.CPP 4.11 XML import ────────────────────────────────────────
//
// Reads a BehaviorTree.CPP 4 (`BTCPP_format="4"`, `bt4.xsd`) XML file and generates a standalone SysML v2 package
// using MEMO's `BehaviorTree*` definitions. Browser-safe and zero-dependency.
// ─────────────────────────────────────────────────────────────────────────────

import { BTCPP_SCHEMA, CONTROL_TO_TAG, DECORATOR_TO_TAG } from './behavior-tree-xml.js';

export interface XmlNode {
    tag: string;
    attrs: Record<string, string>;
    children: XmlNode[];
}

export interface BehaviorTreeImportOptions {
    packageName?: string;
    comments?: readonly string[];
}

export interface BehaviorTreeImportResult {
    packageName: string;
    trees: string[];
    nodes: number;
    sysml: string;
    notes: string[];
}

const TAG_TO_CONTROL: Record<string, string> = {
    ...Object.fromEntries(Object.entries(CONTROL_TO_TAG).map(([k, v]) => [v, k])),
    Switch2: 'switchNode',
    Switch3: 'switchNode',
    Switch4: 'switchNode',
    Switch5: 'switchNode',
    Switch6: 'switchNode',
};

const TAG_TO_DECORATOR: Record<string, string> = {
    ...Object.fromEntries(Object.entries(DECORATOR_TO_TAG).map(([k, v]) => [v, k])),
    LoopString: 'loopNode',
    LoopInt: 'loopNode',
    LoopDouble: 'loopNode',
    LoopBool: 'loopNode',
};

const SYSML_KEYWORDS = new Set([
    'action', 'attribute', 'bind', 'connection', 'def', 'doc', 'else', 'enum', 'expose', 'false', 'flow', 'for',
    'from', 'if', 'import', 'in', 'inout', 'interface', 'item', 'metadata', 'out', 'package', 'part', 'perform',
    'port', 'private', 'public', 'ref', 'return', 'state', 'subject', 'then', 'to', 'transition', 'true', 'view',
    'viewpoint', 'while',
]);

const META_ATTRS = new Set([
    'ID', 'name', '_autoremap', '_description', '_skipIf', '_while', '_onSuccess', '_onFailure', '_onHalted',
    '_post', '_failureIf', '_successIf',
]);

const CONTROL_ATTRS = new Set(['success_count', 'failure_count', 'max_failures', 'variable', 'case_1', 'case_2', 'case_3', 'case_4', 'case_5', 'case_6']);
const DECORATOR_ATTRS = new Set(['num_cycles', 'num_attempts', 'msec', 'delay_msec', 'if', 'else', 'then_skip', 'queue', 'value', 'entry']);

function unescapeXml(raw: string): string {
    return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
        if (entity === 'amp') return '&';
        if (entity === 'lt') return '<';
        if (entity === 'gt') return '>';
        if (entity === 'quot') return '"';
        if (entity === 'apos') return "'";
        if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
        return String.fromCodePoint(parseInt(entity.slice(1), 10));
    });
}

/** Minimal strict XML parser for BehaviorTree.CPP files (elements, attributes, comments, declarations). */
export function parseXml(text: string): XmlNode {
    const cleaned = text
        .replace(/^\uFEFF/, '')
        .replace(/<\?[\s\S]*?\?>/g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<!DOCTYPE[^>]*>/gi, '');

    const stack: XmlNode[] = [];
    let root: XmlNode | undefined;
    const tagRe = /<(\/?)([A-Za-z_][A-Za-z0-9_.:-]*)((?:\s+[A-Za-z_][A-Za-z0-9_.:-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
    const attrRe = /([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

    let match: RegExpExecArray | null;
    while ((match = tagRe.exec(cleaned)) !== null) {
        const [, closing, tag, attrText, selfClosing] = match;
        if (closing) {
            const top = stack.pop();
            if (!top || top.tag !== tag) {
                throw new Error(`Malformed XML: unexpected closing tag </${tag}>${top ? ` (expected </${top.tag}>)` : ''}.`);
            }
            continue;
        }
        const attrs: Record<string, string> = {};
        let a: RegExpExecArray | null;
        attrRe.lastIndex = 0;
        while ((a = attrRe.exec(attrText)) !== null) {
            attrs[a[1]] = unescapeXml(a[2] ?? a[3] ?? '');
        }
        const node: XmlNode = { tag, attrs, children: [] };
        if (stack.length > 0) stack[stack.length - 1].children.push(node);
        else if (!root) root = node;
        else throw new Error(`Malformed XML: multiple root elements (<${root.tag}> and <${tag}>).`);
        if (!selfClosing) stack.push(node);
    }

    if (stack.length > 0) throw new Error(`Malformed XML: unclosed tag <${stack[stack.length - 1].tag}>.`);
    if (!root) throw new Error('Malformed XML: no root element found.');
    return root;
}

function toCamelIdent(raw: string, fallback: string): string {
    const words = raw
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[^A-Za-z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!words.length) return fallback;
    let ident = words
        .map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1)))
        .join('');
    if (/^[0-9]/.test(ident)) ident = `${fallback}${ident}`;
    if (SYSML_KEYWORDS.has(ident)) ident = `${ident}Node`;
    return ident;
}

function uniqueIdent(base: string, used: Set<string>): string {
    let candidate = base;
    for (let n = 2; used.has(candidate); n++) candidate = `${base}${n}`;
    used.add(candidate);
    return candidate;
}

function quote(value: string): string {
    return JSON.stringify(value);
}

function cppTypeToSysml(cppType: string | undefined): string {
    if (!cppType) return 'String';
    const norm = cppType.trim().toLowerCase();
    if (norm === 'int' || norm === 'int32_t' || norm === 'int64_t' || norm === 'uint32_t' || norm === 'unsigned' || norm === 'long' || norm === 'size_t') return 'Integer';
    if (norm === 'double' || norm === 'float') return 'Real';
    if (norm === 'bool' || norm === 'boolean') return 'Boolean';
    return 'String';
}

interface DeclaredPort {
    name: string;
    direction: 'in' | 'out' | 'inout';
    type: string;
    defaultValue?: string;
}

interface DeclaredNodeModel {
    kind: 'Action' | 'Condition' | 'Control' | 'Decorator' | 'SubTree';
    ports: Map<string, DeclaredPort>;
}

function parseTreeNodesModel(root: XmlNode): Map<string, DeclaredNodeModel> {
    const models = new Map<string, DeclaredNodeModel>();
    for (const child of root.children) {
        if (child.tag !== 'TreeNodesModel') continue;
        for (const entry of child.children) {
            const kind = entry.tag;
            if (kind !== 'Action' && kind !== 'Condition' && kind !== 'Control' && kind !== 'Decorator' && kind !== 'SubTree') continue;
            const id = entry.attrs.ID;
            if (!id) continue;
            const ports = new Map<string, DeclaredPort>();
            for (const p of entry.children) {
                if (p.tag !== 'input_port' && p.tag !== 'output_port' && p.tag !== 'inout_port') continue;
                const name = p.attrs.name;
                if (!name) continue;
                ports.set(name, {
                    name,
                    direction: p.tag === 'output_port' ? 'out' : p.tag === 'inout_port' ? 'inout' : 'in',
                    type: cppTypeToSysml(p.attrs.type),
                    defaultValue: p.attrs.default,
                });
            }
            models.set(id, { kind, ports });
        }
    }
    return models;
}

interface BlackboardUse {
    key: string;
    ident: string;
    type: string;
}

function parseIntAttr(raw: string | undefined): number | undefined {
    if (raw === undefined || raw === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) : undefined;
}

function sysmlLiteral(value: string, type: string): string | undefined {
    if (type === 'Integer') {
        const n = parseIntAttr(value);
        return n !== undefined ? String(n) : undefined;
    }
    if (type === 'Real') {
        const n = Number(value);
        return Number.isFinite(n) ? String(n) : undefined;
    }
    if (type === 'Boolean') {
        const lower = value.trim().toLowerCase();
        if (lower === 'true' || lower === 'false') return lower;
        return undefined;
    }
    return quote(value);
}

/**
 * Convert a BehaviorTree.CPP 4.11 XML string into a MEMO SysML v2 package.
 */
export function behaviorTreeSysml(xmlText: string, options: BehaviorTreeImportOptions = {}): BehaviorTreeImportResult {
    const root = parseXml(xmlText);
    if (root.tag !== 'root') {
        throw new Error(`Expected <root> element, found <${root.tag}>.`);
    }
    const notes: string[] = [];
    const format = root.attrs.BTCPP_format;
    if (format && format !== '4') {
        notes.push(`XML declares BTCPP_format="${format}"; MEMO targets ${BTCPP_SCHEMA}.`);
    }
    for (const child of root.children) {
        if (child.tag === 'include') {
            notes.push(`Skipped <include path="${child.attrs.path ?? ''}"/>: import included files separately.`);
        }
    }

    const btElements = root.children.filter(c => c.tag === 'BehaviorTree');
    if (btElements.length === 0) {
        throw new Error('The XML file contains no <BehaviorTree> elements.');
    }

    const declaredModels = parseTreeNodesModel(root);
    const packageName = options.packageName || 'imported_behavior_trees';

    // Pre-assign unique SysML names for every tree so SubTree nodes can bind `ref :>> targetTree`.
    const treeIdents = new Map<string, string>();
    const usedTreeIdents = new Set<string>();
    const treeList: { id: string; ident: string; node: XmlNode }[] = [];
    for (let i = 0; i < btElements.length; i++) {
        const node = btElements[i];
        const id = node.attrs.ID || `Tree${i + 1}`;
        const ident = uniqueIdent(toCamelIdent(id, `tree${i + 1}`), usedTreeIdents);
        treeIdents.set(id, ident);
        treeList.push({ id, ident, node });
    }

    const lines: string[] = [];
    for (const comment of options.comments ?? []) lines.push(`// ${comment}`);
    lines.push(`package ${packageName} {`);
    lines.push('    private import memo::*;');
    lines.push('    private import ScalarValues::*;');
    lines.push('');

    let totalNodes = 0;

    for (const { id: treeId, ident: treeIdent, node: btNode } of treeList) {
        const blackboard = new Map<string, BlackboardUse>();
        const usedBbIdents = new Set<string>();
        const bindings: { path: string; bbIdent: string }[] = [];

        const recordBlackboard = (key: string, type: string): string => {
            const existing = blackboard.get(key);
            if (existing) return existing.ident;
            const bbIdent = uniqueIdent(toCamelIdent(key, 'entry'), usedBbIdents);
            blackboard.set(key, { key, ident: bbIdent, type });
            return bbIdent;
        };

        const emitNode = (xml: XmlNode, siblingNames: Set<string>, pathPrefix: string[], indent: string): string[] => {
            totalNodes += 1;
            const out: string[] = [];
            const rawTag = xml.tag;
            const displayLabel = xml.attrs.name;

            // Determine MEMO kind & registration name.
            let memoKind: string;
            let regName: string | undefined;
            const bodyLines: string[] = [];
            let skipAttrs = META_ATTRS;

            if (rawTag === 'SubTree') {
                memoKind = 'BehaviorTreeSubTree';
                const subId = xml.attrs.ID || 'SubTree';
                bodyLines.push(`attribute :>> subTreeId = ${quote(subId)};`);
                if (xml.attrs._autoremap === 'true') bodyLines.push('attribute :>> autoRemap = true;');
                const targetIdent = treeIdents.get(subId);
                if (targetIdent) bodyLines.push(`ref :>> targetTree = ${targetIdent};`);
            } else if (rawTag === 'Control' || TAG_TO_CONTROL[rawTag]) {
                memoKind = 'BehaviorTreeControlNode';
                skipAttrs = new Set([...META_ATTRS, ...CONTROL_ATTRS]);
                const tagOrId = rawTag === 'Control' ? (xml.attrs.ID || 'Sequence') : rawTag;
                const controlKind = TAG_TO_CONTROL[tagOrId] ?? 'sequence';
                if (!TAG_TO_CONTROL[tagOrId]) notes.push(`${treeId}: unknown control "${tagOrId}" imported as sequence.`);
                bodyLines.push(`attribute :>> controlKind = BehaviorTreeControlKind::${controlKind};`);
                const succ = parseIntAttr(xml.attrs.success_count);
                if (succ !== undefined) bodyLines.push(`attribute :>> successThreshold = ${succ};`);
                const fail = parseIntAttr(xml.attrs.failure_count ?? xml.attrs.max_failures);
                if (fail !== undefined) bodyLines.push(`attribute :>> failureThreshold = ${fail};`);
            } else if (rawTag === 'Decorator' || TAG_TO_DECORATOR[rawTag]) {
                memoKind = 'BehaviorTreeDecoratorNode';
                skipAttrs = new Set([...META_ATTRS, ...DECORATOR_ATTRS]);
                const tagOrId = rawTag === 'Decorator' ? (xml.attrs.ID || 'Inverter') : rawTag;
                const decoratorKind = TAG_TO_DECORATOR[tagOrId] ?? 'inverter';
                if (!TAG_TO_DECORATOR[tagOrId]) notes.push(`${treeId}: unknown decorator "${tagOrId}" imported as inverter.`);
                bodyLines.push(`attribute :>> decoratorKind = BehaviorTreeDecoratorKind::${decoratorKind};`);
                const cycles = parseIntAttr(xml.attrs.num_cycles);
                if (cycles !== undefined) bodyLines.push(`attribute :>> numCycles = ${cycles};`);
                const attempts = parseIntAttr(xml.attrs.num_attempts);
                if (attempts !== undefined) bodyLines.push(`attribute :>> numAttempts = ${attempts};`);
                const timeoutMs = parseIntAttr(xml.attrs.msec);
                if (timeoutMs !== undefined) bodyLines.push(`attribute :>> timeoutMs = ${timeoutMs / 1000} [s];`);
                const delayMs = parseIntAttr(xml.attrs.delay_msec);
                if (delayMs !== undefined) bodyLines.push(`attribute :>> delayMs = ${delayMs / 1000} [s];`);
                if (xml.attrs.if) bodyLines.push(`attribute :>> conditionScript = ${quote(xml.attrs.if)};`);
            } else if (rawTag === 'ScriptCondition') {
                memoKind = 'BehaviorTreeConditionNode';
                skipAttrs = new Set([...META_ATTRS, 'code']);
                if (xml.attrs.code) bodyLines.push(`attribute :>> conditionExpression = ${quote(xml.attrs.code)};`);
            } else if (rawTag === 'Condition' || declaredModels.get(rawTag)?.kind === 'Condition') {
                memoKind = 'BehaviorTreeConditionNode';
                regName = rawTag === 'Condition' ? xml.attrs.ID : rawTag;
                skipAttrs = new Set([...META_ATTRS, 'code']);
                if (xml.attrs.code) bodyLines.push(`attribute :>> conditionExpression = ${quote(xml.attrs.code)};`);
            } else {
                memoKind = 'BehaviorTreeActionNode';
                regName = rawTag === 'Action' ? xml.attrs.ID : rawTag;
            }

            const baseName = displayLabel || regName || xml.attrs.ID || rawTag;
            const nodeIdent = uniqueIdent(toCamelIdent(baseName, 'node'), siblingNames);
            const nodePath = [...pathPrefix, nodeIdent];

            const headerBody: string[] = [];
            if (displayLabel) headerBody.push(`@MemoIdentity { :>> label = ${quote(displayLabel)}; }`);
            if (regName && regName !== nodeIdent && (memoKind === 'BehaviorTreeActionNode' || memoKind === 'BehaviorTreeConditionNode')) {
                headerBody.push(`attribute :>> registrationName = ${quote(regName)};`);
            }

            // Collect ports from TreeNodesModel + XML attributes on this node.
            const modelKey = rawTag === 'SubTree' ? xml.attrs.ID : (regName ?? rawTag);
            const declaredPorts = modelKey ? declaredModels.get(modelKey)?.ports : undefined;
            const portDecls = new Map<string, { direction: 'in' | 'out' | 'inout'; type: string; literalValue?: string }>();
            const usedPortIdents = new Set<string>();

            if (declaredPorts) {
                for (const p of declaredPorts.values()) {
                    const pIdent = uniqueIdent(toCamelIdent(p.name, 'port'), usedPortIdents);
                    portDecls.set(pIdent, { direction: p.direction, type: p.type });
                }
            }

            for (const [attrKey, attrVal] of Object.entries(xml.attrs)) {
                if (skipAttrs.has(attrKey)) continue;
                if (attrKey.startsWith('_')) {
                    notes.push(`${treeId}/${nodeIdent}: attribute "${attrKey}" is not represented in MEMO.`);
                    continue;
                }
                const declared = declaredPorts?.get(attrKey);
                const pType = declared?.type ?? 'String';
                const pDir = declared?.direction ?? 'in';
                const pIdent = toCamelIdent(attrKey, 'port');
                const bbMatch = attrVal.match(/^\{([^{}]+)\}$/);
                if (bbMatch) {
                    const bbKey = bbMatch[1].replace(/^=/, '').trim() || attrKey;
                    const bbIdent = recordBlackboard(bbKey, pType);
                    if (!portDecls.has(pIdent)) portDecls.set(pIdent, { direction: pDir, type: pType });
                    bindings.push({ path: [...nodePath, pIdent].join('.'), bbIdent });
                } else {
                    const lit = sysmlLiteral(attrVal, pType);
                    portDecls.set(pIdent, { direction: pDir, type: pType, literalValue: lit });
                }
            }

            const portLines = [...portDecls.entries()].map(([pName, p]) =>
                `${p.direction} ${pName} : ${p.type}${p.literalValue !== undefined ? ` = ${p.literalValue}` : ''};`,
            );

            const childNames = new Set<string>();
            const childLines = xml.children.flatMap(child => emitNode(child, childNames, nodePath, `${indent}    `));
            const allBody = [...headerBody, ...bodyLines, ...portLines];

            if (allBody.length === 0 && childLines.length === 0) {
                out.push(`${indent}action ${nodeIdent} : ${memoKind};`);
            } else {
                out.push(`${indent}action ${nodeIdent} : ${memoKind} {`);
                for (const line of allBody) out.push(`${indent}    ${line}`);
                for (const line of childLines) out.push(line);
                out.push(`${indent}}`);
            }
            return out;
        };

        const childNames = new Set<string>();
        const nodeLines = btNode.children.flatMap(child => emitNode(child, childNames, [], '        '));

        lines.push(`    action ${treeIdent} : BehaviorTree {`);
        lines.push(`        @MemoIdentity { :>> label = ${quote(treeId)}; }`);
        lines.push(`        attribute :>> treeId = ${quote(treeId)};`);
        for (const bb of blackboard.values()) {
            lines.push(`        attribute ${bb.ident} : ${bb.type};`);
        }
        if (nodeLines.length > 0) lines.push('');
        lines.push(...nodeLines);
        if (bindings.length > 0) {
            lines.push('');
            for (const b of bindings) lines.push(`        bind ${b.path} = ${b.bbIdent};`);
        }
        lines.push('    }');
        lines.push('');
    }

    lines.push('}', '');

    return {
        packageName,
        trees: treeList.map(t => t.id),
        nodes: totalNodes,
        sysml: lines.join('\n'),
        notes,
    };
}
