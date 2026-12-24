import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { behaviorTreeFileName, behaviorTreeXml, durationToMs } from '../analysis/behavior-tree-xml.js';
import { behaviorTreeSysml, parseXml } from '../analysis/behavior-tree-import.js';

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
        expect(durationToMs(undefined)).toBeUndefined();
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
                    { name: 'goal', direction: 'in', type: 'String' },
                    { name: 'route', direction: 'out', type: 'String' },
                ],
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
        expect(out.xml).toContain('<PlanRoute name="Plan the route"/>');
        expect(out.xml).toContain('<SubTree ID="CallForHelp" name="Ask for help" _autoremap="true"/>');
        expect(out.xml).toContain('<BehaviorTree ID="CallForHelp">');
        expect(out.xml).toContain('<Delay name="Wait two seconds" delay_msec="2000">');
        expect(out.xml).toContain('<TreeNodesModel>');
        expect(out.xml).toContain('<Action ID="PlanRoute" editable="true">');
        expect(out.xml).toContain('<input_port name="goal" type="std::string"/>');
        expect(out.xml).toContain('<output_port name="route" type="std::string"/>');
        expect(out.xml).toContain('<Condition ID="isDocked" editable="true"/>');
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
            el('p::sw', 'BehaviorTreeControlNode', { attributes: { controlKind: 'switchNode' } }),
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
        expect(out.xml).toContain('<Parallel success_count="2" failure_count="1">');
        expect(out.xml).toContain('<Precondition if="battery &gt; 20">');
        expect(out.xml).toContain('<ScriptCondition code="mode == 1"/>');
        expect(out.xml).toContain('<Switch3>');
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
        expect(imported.notes).toEqual([]);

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
        expect(imported.sysml).toContain('ref :>> targetTree = callForHelp;');
        expect(imported.sysml).toContain('attribute :>> delayMs = 2 [s];');
        expect(imported.sysml).toContain('bind findAWayHome.tryThreeTimes.driveHome.planTheRoute.route = route;');
        expect(imported.sysml).toContain('bind findAWayHome.tryThreeTimes.driveHome.followTheRoute.route = route;');
    });

    it('rejects malformed XML and non-root documents', () => {
        expect(() => parseXml('<root><Sequence></root>')).toThrow('unexpected closing tag');
        expect(() => parseXml('<root><Sequence>')).toThrow('unclosed tag');
        expect(() => behaviorTreeSysml('<other/>')).toThrow('Expected <root>');
        expect(() => behaviorTreeSysml('<root BTCPP_format="4"/>')).toThrow('no <BehaviorTree>');
    });
});
