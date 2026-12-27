// ─── What BehaviorTree.CPP 4 XML and MEMO call the same thing ────────────────
//
// One table for both directions: the export writes from it and the import reads by it. The tags, their ports and which
// of these are required are those of `bt4.xsd`, BehaviorTree.CPP 4.11.
// ─────────────────────────────────────────────────────────────────────────────

export const BTCPP_FORMAT = '4';
export const BTCPP_SCHEMA = 'BehaviorTree.CPP 4.11 (bt4.xsd)';

/** `BehaviorTreeControlKind` literal to tag. `switchNode` is `Switch2` to `Switch6`, by the number of its cases. */
export const CONTROL_TO_TAG: Readonly<Record<string, string>> = {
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
    tryCatch: 'TryCatch',
    finallyNode: 'Finally',
};

/** `BehaviorTreeDecoratorKind` literal to tag. `loopNode` is one of `LOOP_TAGS`, by the type of its queue. */
export const DECORATOR_TO_TAG: Readonly<Record<string, string>> = {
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
    skipUnlessUpdated: 'SkipUnlessUpdated',
    waitValueUpdate: 'WaitValueUpdate',
};

export const SWITCH_TAGS = ['Switch2', 'Switch3', 'Switch4', 'Switch5', 'Switch6'] as const;
export const LOOP_TAGS = ['LoopString', 'LoopInt', 'LoopDouble', 'LoopBool'] as const;

const inverse = (table: Readonly<Record<string, string>>) => Object.entries(table).map(([kind, tag]) => [tag, kind] as const);
export const TAG_TO_CONTROL: ReadonlyMap<string, string> = new Map([
    ...inverse(CONTROL_TO_TAG), ...SWITCH_TAGS.map(tag => [tag, 'switchNode'] as const),
    // The name BehaviorTree.CPP 4 still accepts for it.
    ['SequenceStar', 'sequenceWithMemory'],
]);
export const TAG_TO_DECORATOR: ReadonlyMap<string, string> = new Map([
    ...inverse(DECORATOR_TO_TAG), ...LOOP_TAGS.map(tag => [tag, 'loopNode'] as const),
]);

/** The leaves BehaviorTree.CPP brings itself. MEMO holds one as an action node registered under this name. */
export const BUILT_IN_LEAVES: ReadonlySet<string> = new Set([
    'AlwaysFailure', 'AlwaysSuccess', 'Script', 'SetBlackboard', 'Sleep', 'UnsetBlackboard', 'WasEntryUpdated',
]);

/** Tags that cannot name a node of the project's own. */
export const RESERVED_TAGS: ReadonlySet<string> = new Set([
    ...TAG_TO_CONTROL.keys(), ...TAG_TO_DECORATOR.keys(), ...BUILT_IN_LEAVES, 'ScriptCondition',
    'Action', 'Condition', 'Control', 'Decorator', 'SubTree', 'BehaviorTree', 'TreeNodesModel', 'root', 'Root', 'include',
]);

/** The ports MEMO has an attribute for, by node kind. Every other port is a parameter of the node, under its own name. */
export const PORT_ATTRIBUTES: Readonly<Record<string, Readonly<Record<string, { attribute: string; type: 'integer' | 'duration' | 'string' }>>>> = {
    parallelNode: { success_count: { attribute: 'successThreshold', type: 'integer' }, failure_count: { attribute: 'failureThreshold', type: 'integer' } },
    parallelAll: { max_failures: { attribute: 'failureThreshold', type: 'integer' } },
    repeat: { num_cycles: { attribute: 'numCycles', type: 'integer' } },
    retryUntilSuccessful: { num_attempts: { attribute: 'numAttempts', type: 'integer' } },
    timeout: { msec: { attribute: 'timeoutMs', type: 'duration' } },
    delay: { delay_msec: { attribute: 'delayMs', type: 'duration' } },
    precondition: { if: { attribute: 'conditionScript', type: 'string' } },
};

const loop = ['queue', 'value'];
/** The ports `bt4.xsd` requires. */
export const REQUIRED_PORTS: Readonly<Record<string, readonly string[]>> = {
    Delay: ['delay_msec'], Precondition: ['if'], Repeat: ['num_cycles'], RetryUntilSuccessful: ['num_attempts'],
    Script: ['code'], SetBlackboard: ['output_key', 'value'], SkipUnlessUpdated: ['entry'], Sleep: ['msec'], Timeout: ['msec'],
    UnsetBlackboard: ['key'], WaitValueUpdate: ['entry'], WasEntryUpdated: ['entry'],
    ...Object.fromEntries(LOOP_TAGS.map(tag => [tag, loop])),
    ...Object.fromEntries(SWITCH_TAGS.map((tag, i) => [tag, ['variable', ...Array.from({ length: i + 2 }, (_, n) => `case_${n + 1}`)]])),
};

/** The ports of the library's own nodes that are not text. */
export const BUILT_IN_PORT_TYPES: Readonly<Record<string, string>> = {
    success_count: 'Integer', failure_count: 'Integer', max_failures: 'Integer', num_cycles: 'Integer', num_attempts: 'Integer',
    msec: 'Integer', delay_msec: 'Integer', halt_timeout_msec: 'Integer', then_skip: 'Boolean', catch_on_halt: 'Boolean',
};

export const SYSML_TO_CPP: Readonly<Record<string, string>> = { String: 'std::string', Integer: 'int', Real: 'double', Boolean: 'bool' };
export const CPP_TO_SYSML: ReadonlyMap<string, string> = new Map([...inverse(SYSML_TO_CPP), ['string', 'String']]);

/** What an XML file can say about a node and MEMO has no place for: the pre and postconditions, and Groot's description. */
export const UNSUPPORTED_ATTRIBUTES = [
    '_failureIf', '_onlyIf', '_onStart', '_skipIf', '_successIf', '_while',
    '_onSuccess', '_onFailure', '_onHalted', '_post', '_description',
] as const;

/** A port name BehaviorTree.CPP accepts, which is also an XML attribute name. */
export const isPortName = (name: string) => /^[\p{L}][\p{L}\p{N}_-]*$/u.test(name) && name !== 'ID' && name !== 'name';

/** The name an element gets when the file gives it none. */
export function identifierOf(raw: string, fallback: string): string {
    const words = raw.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const name = words.map((word, i) => (i ? word[0].toUpperCase() : word[0].toLowerCase()) + word.slice(1)).join('');
    return !name ? fallback : /^\d/.test(name) ? `${fallback}${name}` : name;
}

/** Notes said once each, with the places they are about. */
export function noteList() {
    const places = new Map<string, string[]>();
    return {
        add: (note: string, place?: string) => {
            const at = places.get(note) ?? [];
            if (place !== undefined && !at.includes(place)) at.push(place);
            places.set(note, at);
        },
        lines: () => [...places].map(([note, at]) => at.length ? `${note}: ${at.join(', ')}.` : `${note}.`),
    };
}
