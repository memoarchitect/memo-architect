# General views

Several diagram families share the general presentation. Choose
`MemoGeneralView` when you want a free-form graph. For a hierarchy, use a
tree definition. For a system boundary, use a [context view](use-case-and-context.md#context-view).

## Functional tree

A `MemoFunctionalTreeView` shows how a function decomposes into subfunctions.
Link the system to its root function with `FunctionalRoot` and select the
functions and their `Composes` relationships. Open **Behavior → Functional tree**
to inspect the hierarchy. To follow execution order, open
[Functional flows](action-flow.md) instead.

## Block definition diagram

![General view](../../images/modeling/view-general.svg)

1. **Blocks** are definitions (or usages): the «stereotype» is the MEMO kind,
   the bold name is the element.
2. **Composition** — a line with a filled diamond at the owner means "is made
   of". The role name and multiplicity (`infusion [1]`) sit at the part end. In
   SysML this is a part usage inside the owner's definition.
3. **Specialization** — a hollow triangle points to the more general definition
   (`:>` in SysML). Here a project's `OcclusionSensor` specializes MEMO's
   `Sensor` kind, so it inherits every attribute and rule of a sensor.
4. **Compartments** list attributes and their types, when the review needs them.

A BDD shows **what things are and what they are made of**. It deliberately says
nothing about signal direction; draw an [interconnection view](interconnection.md)
for that.

## Relationship graphs

Requirements, risk-chain and threat-model diagrams use the same general view to
show typed relationships as labelled dashed arrows: `DerivesFrom` between needs
and requirements, `TracesRisk` and `Mitigates` along a risk chain, `Exploits`
and `ThreatenedBy` in a threat model. The figures on the
[Requirements](../layers/requirements.md), [Risk](../layers/risk.md) and
[Cybersecurity](../layers/cybersecurity.md) pages are drawn this way.

## In Architect

- Block definition diagrams and functional trees open with the root and its
  immediate children visible by default. Use **Tree** to follow branches,
  **Nested** to see containment, or **Table** to inspect expandable rows.
- A system, subsystem or system of systems can include hardware and software
  components in the same decomposition. A warning indicates an incompatible
  selection of element kinds.
- A view selects what it shows with `expose` and a selection query (element
  kinds and layers to include). Views can also select declared relationship
  types such as `verifiedBy`, `derivesFrom` and `realizes`.

```sysml
view logicalArchitectureView : MemoBlockDefinitionView {
    @MemoIdentity { :>> providedId = "VIEW-LOG-001"; :>> label = "LogicalArchitectureView"; }
    ref :>> viewpointDefinition = logicalArchitectureViewpoint;
    expose memo_examples_gpca_pump_gpca_architecture::gpcaPump::**;
}
```
