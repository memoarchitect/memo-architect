// A small neutral model with one thing for each diagram adapter to read. `patrol-cart.json` beside it is what the
// compiler and stage 2 make of this file; `fixture.test.ts` fails when the two no longer agree.
package patrol_cart {
    private import memo::*;
    private import ScalarValues::*;

    // ─── Structure: BDD and IBD ───
    part def Tyre specializes LogicalComponent { @MemoIdentity { :>> label = "Rubber tyre"; } }
    part def WheelSet specializes LogicalComponent {
        @MemoIdentity { :>> label = "Wheel set"; }
        part tyre : Tyre { @MemoIdentity { :>> label = "Tyre"; } }
    }
    part spareWheels : WheelSet { @MemoIdentity { :>> label = "Spare wheels"; } }
    part cart : LogicalComponent {
        @MemoIdentity { :>> label = "Patrol cart"; }
        in port chargeIn : DataPort { in item payload : MemoItem; }
        part battery : LogicalComponent {
            @MemoIdentity { :>> label = "Battery pack"; }
            in port cellIn : DataPort { in item payload : MemoItem; }
            out port powerOut : DataPort { out item payload : MemoItem; }
        }
        part drive : LogicalComponent {
            @MemoIdentity { :>> label = "Drive unit"; }
            in port powerIn : DataPort { in item payload : MemoItem; }
            part motor : LogicalComponent { @MemoIdentity { :>> label = "Motor"; } }
        }
        bind chargeIn = battery.cellIn;
        flow batteryToDrive from battery.powerOut to drive.powerIn;
    }

    // ─── Activity ───
    action patrol : SystemFunction {
        @MemoIdentity { :>> label = "Patrol"; }
        action plan : SystemFunction { @MemoIdentity { :>> label = "Plan route"; } out item route : MemoItem; }
        decide clear;
        action move : SystemFunction { @MemoIdentity { :>> label = "Move"; } in item route : MemoItem; }
        action wait : SystemFunction { @MemoIdentity { :>> label = "Wait"; } }
        flow routeFlow of MemoItem from plan.route to move.route;
        succession first start then plan;
        succession first plan then clear;
        succession first clear if true then move;
        succession first clear if false then wait;
        succession first move then done;
    }

    allocate patrol.plan to cart;
    allocate patrol.move to cart.drive;

    // ─── State machines: both have a state called docked ───
    state doorModes : StateMachine {
        @MemoIdentity { :>> label = "Door modes"; }
        state docked : MemoState { attribute :>> stateKind = StateKind::mode; @MemoIdentity { :>> label = "Door latched"; } }
        state open : MemoState { attribute :>> stateKind = StateKind::mode; @MemoIdentity { :>> label = "Door open"; } }
        transition tOpen first docked then open { @MemoIdentity { :>> label = "open"; } @TransitionRecord { :>> trigger = "handlePulled"; } }
    }
    state cartModes : StateMachine {
        @MemoIdentity { :>> label = "Cart modes"; }
        state docked : MemoState { attribute :>> stateKind = StateKind::mode; @MemoIdentity { :>> label = "Docked"; } }
        state active : MemoState {
            attribute :>> stateKind = StateKind::mode; @MemoIdentity { :>> label = "Active"; }
            state driving : MemoState { attribute :>> stateKind = StateKind::mode; @MemoIdentity { :>> label = "Driving"; } }
            state holding : MemoState { attribute :>> stateKind = StateKind::mode; @MemoIdentity { :>> label = "Holding"; } }
            transition tHold first driving then holding { @MemoIdentity { :>> label = "hold"; } @TransitionRecord { :>> trigger = "obstacleSeen"; } }
        }
        transition tLeave first docked then active { @MemoIdentity { :>> label = "leave"; } @TransitionRecord { :>> trigger = "patrolDue"; } }
    }

    // ─── Behavior tree: the declared order of children is the order they are ticked in ───
    action def RetryNode specializes BehaviorTreeDecoratorNode {
        @MemoIdentity { :>> label = "Retry node"; }
    }
    action dockTree : BehaviorTree {
        @MemoIdentity { :>> label = "Dock tree"; }
        attribute :>> treeId = "Dock";
        action chooseWay : BehaviorTreeControlNode {
            @MemoIdentity { :>> label = "Choose a way to dock"; }
            attribute :>> registrationName = "ChooseWay";
            attribute :>> controlKind = BehaviorTreeControlKind::fallback;
            action isDocked : BehaviorTreeConditionNode {
                @MemoIdentity { :>> label = "Is docked"; }
                attribute :>> registrationName = "IsDocked";
                attribute :>> conditionExpression = "docked";
            }
            action tryAgain : RetryNode {
                @MemoIdentity { :>> label = "Try again"; }
                attribute :>> registrationName = "RetryUntilSuccessful";
                attribute :>> decoratorKind = BehaviorTreeDecoratorKind::retryUntilSuccessful;
                attribute :>> numAttempts = 3;
                action approach : BehaviorTreeActionNode {
                    @MemoIdentity { :>> label = "Approach the dock"; }
                    attribute :>> registrationName = "ApproachDock";
                }
            }
            action askForHelp : BehaviorTreeSubTree {
                @MemoIdentity { :>> label = "Ask for help"; }
                attribute :>> registrationName = "SubTree";
                attribute :>> subTreeId = "Help";
            }
        }
    }
    connection : InvokesFunction connect dockTree.chooseWay.tryAgain.approach to patrol.move;

    // ─── Context ───
    part cartSystem : OperationalEntity {
        @MemoIdentity { :>> label = "Patrol cart system"; }
        attribute :>> entityKind = OperationalEntityKind::device;
    }
    part guard : User { @MemoIdentity { :>> label = "Guard"; } }
    part gateway : OperationalEntity {
        @MemoIdentity { :>> label = "Site gateway"; }
        attribute :>> entityKind = OperationalEntityKind::externalSystem;
    }
    connection guardToCart : InteractsInContext connect guard to cartSystem {
        attribute :>> interactionLabel = "Sets the patrol";
    }
    connection gatewayToCart : InteractsInContext connect gateway to cartSystem {
        attribute :>> interactionLabel = "Opens doors";
    }

    // ─── Risk ───
    item hzRunaway : Hazard { @MemoIdentity { :>> label = "Cart does not stop"; } }
    item hsCrowd : HazardousSituation { @MemoIdentity { :>> label = "Cart moves among people"; } }
    item hmImpact : Harm { @MemoIdentity { :>> label = "Impact injury"; } }
    part rcBrake : RiskControlMeasure { @MemoIdentity { :>> label = "Spring brake"; } }
    connection : TracesRisk connect hzRunaway to hsCrowd;
    connection : LeadsToHarm connect hsCrowd to hmImpact;
    connection : Mitigates connect rcBrake to hzRunaway;
}
