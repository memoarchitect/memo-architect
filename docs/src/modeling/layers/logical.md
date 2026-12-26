# Logical layer

**The question:** which implementation-neutral parts carry the device's
responsibilities, and how do they talk to each other?

The logical architecture decomposes the system into components that own
responsibilities, without yet deciding whether each becomes software, hardware
or both. It is where you argue independence and fault containment, before a
technology choice makes that argument harder to change.

![Logical layer](../../images/modeling/layer-logical.svg)

1. **System** — the root of the logical decomposition. A `SystemOfSystems` can
   group several systems.
2. **Subsystems and logical components** — `Subsystem` and `LogicalComponent`
   parts, each with a stated `responsibility`, `decompositionLevel` and, where it
   matters, a `safetyPartition`.
3. **Isolation boundaries** — `IsolationBoundary` and `FaultContainmentRegion`
   mark where a fault must stop.
4. **Independence** — `IndependentOf` records that two channels must not share a
   failure cause, which a safety argument (and a reviewer) can then check.
5. **Interfaces** — each component exposes `LogicalPort`s, connected by
   `LogicalInterface`s that carry `LogicalExchangeItem`s. See the
   [logical interconnection view](../views/interconnection.md#logical-interconnection).

## States and behavior trees

A component performs its functions, and a state machine or a behavior tree declared
in the same component decides when each one runs.

- A `StateMachine` holds `MemoState`s and native transitions. In a state, `entry`, `do`
  and `exit` name the functions it invokes. A state never performs a function itself.
- A `BehaviorTree` has one root node, with control, decorator, action, condition and
  subtree nodes. An action or condition node invokes a function.
- `InvokesFunction` is the link from a state or a node to the function.
- `ModeConfiguration` names the state that is active in a selectable configuration.

## Kinds

| Kind | Use it for |
|---|---|
| `SystemOfSystems`, `System`, `Subsystem` | The decomposition hierarchy. |
| `LogicalComponent` | A responsibility-owning part. |
| `Layer` | An SEI Layered Style tier grouping logical, software, or hardware elements via `InLayer` without taking ownership. |
| `LogicalPort` | Interaction points on a logical component. |
| `LogicalInterface` | The connection type between two logical ports. |
| `LogicalExchangeItem` | What travels over a logical interface. |
| `LogicalTransfer` | A flow of an exchange item. |
| `ComponentContainer` | Components grouped on a stated basis, such as one enclosure. |
| `StateMachine`, `MemoState`, `ModeConfiguration` | The states of a component, and the active one in a configuration. |
| `BehaviorTree` and its nodes | A tree that decides which function runs next. |
| `IsolationBoundary`, `FaultContainmentRegion` | Where faults are contained. |
| `DesignDecision` | A recorded choice between alternatives. |

## Relationships

| Relationship | Meaning |
|---|---|
| Part ownership (native) | This component is part of that one. |
| `LogicalConnector` | This component sends content of a `contentKind` (command, data, energy) to that one. |
| `interface … connect … to …` (native) | These two ports are joined by a typed interface. |
| `IndependentOf` | These two channels must not share a failure cause. |
| `allocate` (native) | This component owns this function. |
| `InvokesFunction` | This state or tree node invokes this function. |
| `#GroupedIn` | This component belongs to that container, and keeps its parent. |
| `RealizedBy` | This logical element is realized by software or hardware. |
| `InLayer`, `AllowedToUse` | Places a logical, software, or physical component into a `Layer`, and states permitted dependencies between layers. |

## Example

```sysml
part gpcaPump : System {
    part lcTherapyControl : LogicalComponent {
        @MemoIdentity { :>> providedId = "LC-001"; :>> label = "TherapyControlSubsystem"; }
        attribute :>> responsibility = "Owns therapy state, prescription execution, and dose limiting.";
        attribute :>> safetyPartition = "safety-critical partition";
    }
    part lcSafetyMonitoring : LogicalComponent {
        @MemoIdentity { :>> providedId = "LC-002"; :>> label = "SafetyMonitoringSubsystem"; }
        attribute :>> responsibility = "Detects exceptional conditions and drives the pump to a safe state.";
    }
    connection : LogicalConnector
        connect sourceComponent ::> lcTherapyControl
        to targetComponent ::> lcDrugDelivery {
        attribute :>> contentKind = FlowContentKind::command;
    }
}
```

## In Architect

- **Logical** in **Guided Pathways** opens on the layer's **read view** for the chosen system:
  its logical parts nested as the model owns them, with no ports. Boxes start
  folded; open one in place to see its parts, and the links move to the parts
  that send and receive. A link between parts inside folded boxes is drawn
  between the boxes you can see. Above the drawing are the layer's **open
  items**, by rule, each with its status (met, partly met, not met). A logical
  component that belongs to no system is listed there with **Place under**,
  which moves its declaration into the part you choose. Nothing else on the
  read view changes the model.
- Its **Edit** view is where responsibilities and authored views are
  worked on.
- **Apps & Tools › Logical** lists the systems, subsystems, components and containers.
- A **state machine diagram** (`stm`) is a
  [state transition view](../views/state-transition.md).
- A **block definition diagram** (`bdd`) of the logical decomposition is a
  [general view](../views/general.md).
- A **logical IBD** (`ibd`) shows ports, interfaces and exchanges. See
  [Interconnection views](../views/interconnection.md).
- **Apps & Tools › Interfaces** lists every interface between two parts you pick,
  of any kind or layer. `memo-architect interfaces <a> <b>` does the same from a
  terminal.
- **Apps & Tools › Design Structure Matrix** shows dependencies between
  components. See [Grid views](../views/grid.md).

## Review checklist

- Does every logical component have a one-sentence responsibility?
- Is every safety function allocated to a component inside the right isolation
  boundary?
- Are independence claims modeled with `IndependentOf`, not only written in prose?
