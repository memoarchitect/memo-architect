import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { behaviorTreeFileName, behaviorTreeXml, durationToMs } from '../analysis/behavior-tree-xml.js';
import { behaviorTreeSysml, parseXml } from '../analysis/behavior-tree-import.js';
import { UNSUPPORTED_ATTRIBUTES } from '../analysis/behavior-tree-format.js';

const KINDS = [
    { name: 'BehaviorTree', superType: 'MemoAction' },
    { name: 'BehaviorTreeNode', superType: 'MemoAction' },
    { name: 'BehaviorTreeControlNode', superType: 'BehaviorTreeNode' },
    { name: 'BehaviorTreeDecoratorNode', superType: 'BehaviorTreeNode' },
    { name: 'BehaviorTreeActionNode', superType: 'BehaviorTreeNode' },
    { name: 'BehaviorTreeConditionNode', superType: 'BehaviorTreeNode' },
    { name: 'BehaviorTreeSubTree', superType: 'BehaviorTreeNode' },
];

function el(id: string, kind: string, overrides: Partial<MemoElement> = {}): MemoElement {
    const shortName = id.slice(id.lastIndexOf('::') + 2);
    return {
        id, shortName, name: shortName, kind, isDefinition: false,
        attributes: {}, parameters: [], ...overrides,
    } as MemoElement;
}

function modelOf(elements: MemoElement[], edges: [string, string, string?][]): MemoModelDTO {
    return {
        elements: Object.fromEntries(elements.map(e => [e.id, e])),
        relationships: edges.map(([sourceId, targetId, type = 'composes'], i) => ({ id: `r${i}`, type, sourceId, targetId })),
        registries: { kinds: KINDS },
    } as unknown as MemoModelDTO;
}

describe('durationToMs', () => {
    it('converts seconds, milliseconds, minutes and bare numbers', () => {
        expect(durationToMs('2 [second]')).toBe(2000);
        expect(durationToMs('1.5 [s]')).toBe(1500);
        expect(durationToMs('250 [ms]')).toBe(250);
        expect(durationToMs('1 [min]')).toBe(60_000);
        expect(durationToMs('500')).toBe(500);
        expect(durationToMs('40 [milli*s]')).toBe(40);
        expect(durationToMs(undefined)).toBeUndefined();
        expect(durationToMs('1 [day]')).toBeUndefined();
        expect(durationToMs('0.0005 [s]')).toBeUndefined();
    });
});

describe('behaviorTreeFileName', () => {
    it('turns CamelCase and spaces into a clean .xml filename', () => {
        expect(behaviorTreeFileName('ReturnToDock')).toBe('return-to-dock.xml');
        expect(behaviorTreeFileName('Call For Help')).toBe('call-for-help.xml');
    });
});

describe('behaviorTreeXml export', () => {
    it('exports a tree, its referenced subtree, decorator limits, and TreeNodesModel ports', () => {
        const model = modelOf([
            el('p::returnToDock', 'BehaviorTree', { name: 'Return to dock', attributes: { treeId: 'ReturnToDock' } }),
            el('p::chooseWay', 'BehaviorTreeControlNode', { name: 'Find a way home', attributes: { controlKind: 'BehaviorTreeControlKind::fallback' } }),
            el('p::isDocked', 'BehaviorTreeConditionNode', { name: 'On the dock?' }),
            el('p::tryThreeTimes', 'BehaviorTreeDecoratorNode', {
                name: 'Try three times',
                attributes: { decoratorKind: 'BehaviorTreeDecoratorKind::retryUntilSuccessful', numAttempts: '3' },
            }),
            el('p::planRoute', 'BehaviorTreeActionNode', {
                name: 'Plan the route',
                attributes: { registrationName: 'PlanRoute' },
                parameters: [
                    { name: 'goal', direction: 'in', type: 'String', value: 'dock' },
                    { name: 'route', direction: 'out', type: 'String' },
                ],
                parameterBindings: { route: 'p::returnToDock::route' },
            }),
            el('p::askForHelp', 'BehaviorTreeSubTree', {
                name: 'Ask for help',
                attributes: { subTreeId: 'CallForHelp', autoRemap: 'true' },
            }),
            el('p::callForHelp', 'BehaviorTree', { name: 'Call for help', attributes: { treeId: 'CallForHelp' } }),
            el('p::waitAMoment', 'BehaviorTreeDecoratorNode', {
                name: 'Wait two seconds',
                attributes: { decoratorKind: 'BehaviorTreeDecoratorKind::delay', delayMs: '2 [second]' },
            }),
            el('p::playSound', 'BehaviorTreeActionNode', { name: 'Play a sound' }),
        ], [
            ['p::returnToDock', 'p::chooseWay'],
            ['p::chooseWay', 'p::isDocked'],
            ['p::chooseWay', 'p::tryThreeTimes'],
            ['p::tryThreeTimes', 'p::planRoute'],
            ['p::chooseWay', 'p::askForHelp'],
            ['p::callForHelp', 'p::waitAMoment'],
            ['p::waitAMoment', 'p::playSound'],
        ]);

        const out = behaviorTreeXml(model, 'p::returnToDock');
        expect(out.mainTreeId).toBe('ReturnToDock');
        expect(out.trees).toEqual(['ReturnToDock', 'CallForHelp']);
        expect(out.nodes).toBe(7);
        expect(out.notes).toEqual([]);

        expect(out.xml).toContain('<root BTCPP_format="4" main_tree_to_execute="ReturnToDock">');
        expect(out.xml).toContain('<BehaviorTree ID="ReturnToDock">');
        expect(out.xml).toContain('<Fallback name="Find a way home">');
        expect(out.xml).toContain('<isDocked name="On the dock?"/>');
        expect(out.xml).toContain('<RetryUntilSuccessful name="Try three times" num_attempts="3">');
        expect(out.xml).toContain('<PlanRoute name="Plan the route" goal="dock" route="{route}"/>');
        expect(out.xml).toContain('<SubTree ID="CallForHelp" name="Ask for help" _autoremap="true"/>');
        expect(out.xml).toContain('<BehaviorTree ID="CallForHelp">');
        expect(out.xml).toContain('<Delay name="Wait two seconds" delay_msec="2000">');
        expect(out.xml).toContain('<TreeNodesModel>');
        expect(out.xml).toContain('<Action ID="PlanRoute">');
        expect(out.xml).toContain('<input_port name="goal" type="std::string"/>');
        expect(out.xml).toContain('<output_port name="route" type="std::string"/>');
        expect(out.xml).toContain('<Condition ID="isDocked"/>');
    });

    it('maps Parallel thresholds, Precondition script, ScriptCondition, and Switch case count', () => {
        const model = modelOf([
            el('p::main', 'BehaviorTree', { attributes: { treeId: 'Main' } }),
            el('p::par', 'BehaviorTreeControlNode', {
                attributes: { controlKind: 'parallelNode', successThreshold: '2', failureThreshold: '1' },
            }),
            el('p::guard', 'BehaviorTreeDecoratorNode', {
                attributes: { decoratorKind: 'precondition', conditionScript: 'battery > 20' },
            }),
            el('p::check', 'BehaviorTreeConditionNode', {
                attributes: { conditionExpression: 'mode == 1' },
            }),
            el('p::sw', 'BehaviorTreeControlNode', {
                attributes: { controlKind: 'switchNode' },
                parameters: ['variable', 'case_1', 'case_2', 'case_3'].map(name => ({ name, direction: 'in', type: 'String', value: name })),
            }),
            el('p::a', 'BehaviorTreeActionNode'),
            el('p::b', 'BehaviorTreeActionNode'),
            el('p::c', 'BehaviorTreeActionNode'),
            el('p::d', 'BehaviorTreeActionNode'),
        ], [
            ['p::main', 'p::par'],
            ['p::par', 'p::guard'],
            ['p::guard', 'p::check'],
            ['p::par', 'p::sw'],
            ['p::sw', 'p::a'],
            ['p::sw', 'p::b'],
            ['p::sw', 'p::c'],
            ['p::sw', 'p::d'],
        ]);

        const out = behaviorTreeXml(model);
        expect(out.xml).toContain('<Parallel name="par" success_count="2" failure_count="1">');
        expect(out.xml).toContain('<Precondition name="guard" if="battery &gt; 20">');
        expect(out.xml).toContain('<ScriptCondition name="check" code="mode == 1"/>');
        expect(out.xml).toContain('<Switch3 name="sw" variable="variable" case_1="case_1" case_2="case_2" case_3="case_3">');
    });

    it('names what the file has no place for', () => {
        const model = modelOf([
            el('p::main', 'BehaviorTree', { attributes: { treeId: 'Main', tickRate: '10 [Hz]', spare: '<String>' } }),
            el('p::act', 'BehaviorTreeActionNode', {
                doc: 'Drives.', attributes: { isAsync: 'true' },
                parameters: [{ name: '_x', direction: 'in', type: 'String', value: 'a' }, { name: 'pose', direction: 'in', type: 'Pose' }, { name: 'from', direction: 'in', type: 'String' }],
                parameterBindings: { from: 'p::other::out' },
            }),
            el('p::fnDrive', 'SystemFunction'),
        ], [['p::main', 'p::act'], ['p::act', 'p::fnDrive', 'invokesFunction']]);
        const said = behaviorTreeXml(model).notes.join('\n');
        for (const what of ['tickRate of: Main', 'isAsync of: act', 'the description of: act', 'the function it invokes of: act', 'Main.spare', 'act._x', 'act.from', 'The type Pose is left out']) expect(said).toContain(what);
    });

    it('refuses a tree the format cannot express, and says everything that is wrong', () => {
        const model = modelOf([
            el('p::main', 'BehaviorTree'), el('p::some', 'BehaviorTreeControlNode'),
            el('p::wait', 'BehaviorTreeDecoratorNode', { attributes: { decoratorKind: 'delay' } }),
            el('p::Sequence', 'BehaviorTreeActionNode'),
        ], [['p::main', 'p::some'], ['p::some', 'p::wait'], ['p::some', 'p::Sequence']]);
        for (const what of ['some: state its controlKind', 'wait: a decorator has one child', 'wait: Delay needs delayMs', '"Sequence" is a name of']) expect(() => behaviorTreeXml(model)).toThrow(what);
    });
});

describe('behaviorTreeSysml import', () => {
    it('imports BehaviorTree.CPP 4 XML with controls, decorators, subtrees, ports, and blackboard bindings', () => {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<root BTCPP_format="4" main_tree_to_execute="ReturnToDock">
  <BehaviorTree ID="ReturnToDock">
    <Fallback name="Find a way home">
      <IsDocked name="On the dock?"/>
      <RetryUntilSuccessful name="Try three times" num_attempts="3">
        <Sequence name="Drive home">
          <PlanRoute name="Plan the route" goal="dock" route="{route}"/>
          <FollowRoute name="Follow the route" route="{route}"/>
        </Sequence>
      </RetryUntilSuccessful>
      <SubTree ID="CallForHelp" name="Ask for help" _autoremap="true"/>
    </Fallback>
  </BehaviorTree>
  <BehaviorTree ID="CallForHelp">
    <Delay name="Wait two seconds" delay_msec="2000">
      <PlaySound name="Play a sound"/>
    </Delay>
  </BehaviorTree>
  <TreeNodesModel>
    <Condition ID="IsDocked"/>
    <Action ID="PlaySound"/>
    <Action ID="PlanRoute">
      <input_port name="goal" type="std::string"/>
      <output_port name="route" type="std::string"/>
    </Action>
    <Action ID="FollowRoute">
      <input_port name="route" type="std::string"/>
    </Action>
  </TreeNodesModel>
</root>`;

        const imported = behaviorTreeSysml(xml, { packageName: 'bt_dock' });
        expect(imported.packageName).toBe('bt_dock');
        expect(imported.trees).toEqual(['ReturnToDock', 'CallForHelp']);
        expect(imported.nodes).toBe(9);
        expect(imported.notes).toEqual(['Not imported: which tree is the main one: ReturnToDock.']);

        expect(imported.sysml).toContain('package bt_dock {');
        expect(imported.sysml).toContain('action returnToDock : BehaviorTree {');
        expect(imported.sysml).toContain('attribute :>> treeId = "ReturnToDock";');
        expect(imported.sysml).toContain('attribute route : String;');
        expect(imported.sysml).toContain('attribute :>> controlKind = BehaviorTreeControlKind::fallback;');
        expect(imported.sysml).toContain('action onTheDock : BehaviorTreeConditionNode {');
        expect(imported.sysml).toContain('attribute :>> registrationName = "IsDocked";');
        expect(imported.sysml).toContain('attribute :>> decoratorKind = BehaviorTreeDecoratorKind::retryUntilSuccessful;');
        expect(imported.sysml).toContain('attribute :>> numAttempts = 3;');
        expect(imported.sysml).toContain('in goal : String = "dock";');
        expect(imported.sysml).toContain('out route : String;');
        expect(imported.sysml).toContain('attribute :>> subTreeId = "CallForHelp";');
        expect(imported.sysml).toContain('attribute :>> autoRemap = true;');
        expect(imported.sysml).toContain('ref :>> targetTree = bt_dock::callForHelp;');
        expect(imported.sysml).toContain('attribute :>> delayMs = 2 [s];');
        expect(imported.sysml).toContain('bind findAWayHome.tryThreeTimes.driveHome.planTheRoute.route = route;');
        expect(imported.sysml).toContain('bind findAWayHome.tryThreeTimes.driveHome.followTheRoute.route = route;');
    });

    it('rejects malformed XML and non-root documents', () => {
        expect(() => parseXml('<root><Sequence></root>')).toThrow('unexpected closing tag');
        expect(() => parseXml('<root><Sequence>')).toThrow('unclosed tag');
        expect(() => parseXml('<root a=b/>')).toThrow('Malformed XML at line 1');
        expect(() => parseXml('<root>&nbsp;</root>')).toThrow('&nbsp;');
        expect(() => parseXml('<!DOCTYPE root><root/>')).toThrow('DOCTYPE');
        expect(() => behaviorTreeSysml('<root BTCPP_format="3"><BehaviorTree ID="A"><B/></BehaviorTree></root>')).toThrow('only format 4 is read');
        expect(() => behaviorTreeSysml('<other/>')).toThrow('Expected <root>');
        expect(() => behaviorTreeSysml('<root BTCPP_format="4"/>')).toThrow('no <BehaviorTree>');
    });

    const tree = (body: string, models = '') => behaviorTreeSysml(`<root BTCPP_format="4"><BehaviorTree ID="T">${body}</BehaviorTree>${models}</root>`);

    it('names every attribute MEMO has no place for, in the notes and in the file', () => {
        for (const attribute of UNSUPPORTED_ATTRIBUTES) {
            const { notes, sysml } = tree(`<Go ${attribute}="x"/>`);
            expect(notes.join()).toContain(`Not imported: ${attribute}="x" of: T/Go.`);
            expect(sysml).toContain(`// Not imported: ${attribute}`);
        }
    });

    it('keeps a control node or decorator it does not know under its own name, and refuses one it cannot tell', () => {
        const { sysml } = tree('<Vote quorum="2"><A/><B/><A/></Vote>', '<TreeNodesModel><Control ID="Vote"><input_port name="quorum" type="int"/></Control></TreeNodesModel>');
        expect(sysml).toContain('action vote : BehaviorTreeControlNode {');
        expect(sysml).toContain('registrationName = "Vote"');
        expect(sysml).toContain('in quorum : Integer = 2;');
        expect(sysml).not.toContain('controlKind');
        expect(sysml.match(/action (a|b|a2) :/g)).toEqual(['action a :', 'action b :', 'action a2 :']);
        expect(() => tree('<Vote><A/><B/></Vote>')).toThrow('does not say whether Vote is a control node or a decorator');
        expect(() => tree('<Inverter><A/><B/></Inverter>')).toThrow('a decorator has one child');
    });
});
