import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compilerConfigured, withExample } from '@memoarchitect/tools/testing';
import { parseXml, type XmlNode } from '../../../engine/index.js';
import { exportBehaviorTreeCommand, importBehaviorTreeCommand } from '../behavior-tree.js';

const MODEL = `package robot_bt {
    private import memo::*;
    private import ScalarValues::*;

    part planner : LogicalComponent {
        action returnToDock : BehaviorTree {
            @MemoIdentity { :>> label = "Return to dock"; }
            attribute :>> treeId = "ReturnToDock";

            action chooseWay : BehaviorTreeControlNode {
                @MemoIdentity { :>> label = "Find a way home"; }
                attribute :>> controlKind = BehaviorTreeControlKind::fallback;

                action isDocked : BehaviorTreeConditionNode { @MemoIdentity { :>> label = "On the dock?"; } }

                action tryThreeTimes : BehaviorTreeDecoratorNode {
                    @MemoIdentity { :>> label = "Try three times"; }
                    attribute :>> decoratorKind = BehaviorTreeDecoratorKind::retryUntilSuccessful;
                    attribute :>> numAttempts = 3;

                    action planRoute : BehaviorTreeActionNode {
                        @MemoIdentity { :>> label = "Plan the route"; }
                        in goal : String = "dock";
                        out route : String;
                    }
                }

                action askForHelp : BehaviorTreeSubTree {
                    @MemoIdentity { :>> label = "Ask for help"; }
                    attribute :>> subTreeId = "CallForHelp";
                    ref :>> targetTree = callForHelp;
                }
            }
        }

        action callForHelp : BehaviorTree {
            @MemoIdentity { :>> label = "Call for help"; }
            attribute :>> treeId = "CallForHelp";

            action waitAMoment : BehaviorTreeDecoratorNode {
                @MemoIdentity { :>> label = "Wait two seconds"; }
                attribute :>> decoratorKind = BehaviorTreeDecoratorKind::delay;
                attribute :>> delayMs = 2 [s];
                action playSound : BehaviorTreeActionNode { @MemoIdentity { :>> label = "Play a sound"; } }
            }
        }
    }
}
`;

const said = () => {
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args) => { out.push(args.join(' ')); });
    return out;
};

const project = <T>(use: (root: string) => Promise<T>) =>
    withExample({ 'model/catalog/robot_bt.sysml': MODEL }, (_, root) => use(root));

describe.runIf(compilerConfigured)('memo-architect export behavior-tree', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('exports a behavior tree and its referenced subtree to BehaviorTree.CPP 4.11 XML', () => project(async dir => {
        const out = said();
        const output = join(dir, 'return-to-dock.xml');

        await expect(exportBehaviorTreeCommand({ dir, output })).rejects.toThrow('Say which behavior tree');

        await exportBehaviorTreeCommand({ dir, tree: 'ReturnToDock', output });
        const xml = readFileSync(output, 'utf8');
        expect(xml).toContain('<root BTCPP_format="4" main_tree_to_execute="ReturnToDock">');
        expect(xml).toContain('<BehaviorTree ID="ReturnToDock">');
        expect(xml).toContain('<BehaviorTree ID="CallForHelp">');
        expect(xml).toContain('<RetryUntilSuccessful name="Try three times" num_attempts="3">');
        expect(xml).toContain('<Delay name="Wait two seconds" delay_msec="2000">');
        expect(xml).toContain('<SubTree ID="CallForHelp" name="Ask for help"/>');
        expect(xml).toContain('<input_port name="goal" type="std::string"/>');
        expect(xml).toContain('<output_port name="route" type="std::string"/>');
        expect(out.join('\n')).toContain('Exported ReturnToDock (2 trees, 7 nodes)');

        await expect(exportBehaviorTreeCommand({ dir, tree: 'ReturnToDock', output })).rejects.toThrow('already there');
    }), 240_000);

    it('imports BehaviorTree.CPP 4.11 XML into a compiling SysML file and round-trips exported XML', () => project(async dir => {
        const out = said();
        const xmlFile = join(dir, 'exported.xml');
        await exportBehaviorTreeCommand({ dir, tree: 'ReturnToDock', output: xmlFile });

        const dryOut = join(dir, 'model/catalog/imported_bt.sysml');
        await importBehaviorTreeCommand(xmlFile, { dir, output: dryOut, package: 'bt_roundtrip', dryRun: true });
        expect(existsSync(dryOut)).toBe(false);

        out.length = 0;
        await importBehaviorTreeCommand(xmlFile, { dir, output: dryOut, package: 'bt_roundtrip' });
        expect(existsSync(dryOut)).toBe(true);
        const sysml = readFileSync(dryOut, 'utf8');
        expect(sysml).toContain('package bt_roundtrip {');
        expect(sysml).toContain('action returnToDock : BehaviorTree {');
        expect(sysml).toContain('ref :>> targetTree = bt_roundtrip::callForHelp;');
        expect(sysml).toContain('attribute :>> delayMs = 2 [s];');
        expect(out.join('\n')).toContain('It compiles with this project.');

        // Also test importing an XML with blackboard bindings.
        const bbXml = join(dir, 'patrol.xml');
        writeFileSync(bbXml, `<?xml version="1.0" encoding="UTF-8"?>
<root BTCPP_format="4" main_tree_to_execute="Patrol">
  <BehaviorTree ID="Patrol">
    <Sequence name="Patrol loop">
      <PickGoal name="Pick goal" target="{waypoint}"/>
      <MoveTo name="Move to goal" target="{waypoint}"/>
    </Sequence>
  </BehaviorTree>
  <TreeNodesModel>
    <Action ID="PickGoal"><output_port name="target" type="std::string"/></Action>
    <Action ID="MoveTo"><input_port name="target" type="std::string"/></Action>
  </TreeNodesModel>
</root>`);
        const bbOut = join(dir, 'model/catalog/patrol_bt.sysml');
        await importBehaviorTreeCommand(bbXml, { dir, output: bbOut, package: 'bt_patrol' });
        const patrolSysml = readFileSync(bbOut, 'utf8');
        expect(patrolSysml).toContain('attribute waypoint : String;');
        expect(patrolSysml).toContain('bind patrolLoop.pickGoal.target = waypoint;');
        expect(patrolSysml).toContain('bind patrolLoop.moveToGoal.target = waypoint;');
    }), 240_000);

    // `{=}` is short for the entry with the port's own name, so it comes back as that name.
    it('brings a tree with every kind of port back as it was', () => project(async dir => {
        said();
        const file = join(dir, 'rich.xml');
        writeFileSync(file, RICH);
        await importBehaviorTreeCommand(file, { dir, output: join(dir, 'model/catalog/rich.sysml'), package: 'rich' });
        const back = join(dir, 'back.xml');
        await exportBehaviorTreeCommand({ dir, tree: 'Main', output: back });
        const content = ({ tag, attrs, children }: XmlNode): unknown => ({ tag, attrs, children: children.map(content) });
        expect(content(parseXml(readFileSync(back, 'utf8')))).toEqual(content(parseXml(RICH.replace('{=}', '{start}'))));
    }), 240_000);
});

const RICH = `<?xml version="1.0"?>
<root BTCPP_format="4" main_tree_to_execute="Main">
  <BehaviorTree ID="Main">
    <Sequence>
      <Script code="n := 3; msg := 'it&apos;s &lt;ok&gt;'"/>
      <Switch2 name="By mode" variable="{mode}" case_1="1" case_2="&quot;two&quot;">
        <Go to="a\\b" in="{route}" start="{=}"/>
        <Stop/>
        <Go to="" in="{route}"/>
      </Switch2>
      <RetryUntilSuccessful num_attempts="-1"><Go to="x"/></RetryUntilSuccessful>
      <RetryUntilSuccessful name="Again" num_attempts="{n}"><Ready level="0.5" on="true"/></RetryUntilSuccessful>
      <Timeout msec="1250"><Sleep msec="100"/></Timeout>
      <Delay delay_msec="{wait time}"><AlwaysSuccess/></Delay>
      <LoopInt queue="1;2;3" value="{item}" if_empty="FAILURE"><SetBlackboard output_key="last" value="{item}"/></LoopInt>
      <Precondition if="n &gt; 1" else="SKIPPED"><ScriptCondition code="n == 2"/></Precondition>
      <Parallel success_count="2" failure_count="{n}"><Stop/><Stop name="Stop twice"/></Parallel>
      <Vote quorum="2"><Twice><Stop/></Twice><SubTree ID="Help" _autoremap="true" who="nurse" where="{route}"/></Vote>
      <SubTree ID="Help" name="help"/>
    </Sequence>
  </BehaviorTree>
  <BehaviorTree ID="Help">
    <Stop/>
  </BehaviorTree>
  <TreeNodesModel>
    <Action ID="Go">
      <input_port name="to" type="std::string"/>
      <inout_port name="in" type="std::string"/>
      <output_port name="start" type="std::string"/>
    </Action>
    <Condition ID="Ready">
      <input_port name="level" type="double"/>
      <input_port name="on" type="bool"/>
    </Condition>
    <Action ID="Stop"/>
    <Decorator ID="Twice"/>
    <Control ID="Vote">
      <input_port name="quorum" type="int"/>
    </Control>
  </TreeNodesModel>
</root>
`;
