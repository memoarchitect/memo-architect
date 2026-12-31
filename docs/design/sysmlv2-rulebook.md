# SysML v2 Rule Book — for MEMO ontology authors

**Status:** Normative for every `.sysml` file in `ontology/**` and `projects/**`.
**Date:** 2026-04-24.
**Source corpus studied:**
- `Systems-Modeling/SysML-v2-Release` — `sysml/src/training/` (42 numbered topics), `sysml/src/examples/` (Vehicle, Camera, Flashlight, Cause-and-Effect, Requirements, Mass Roll-up, Metadata, Geometry, Variability, Views, Analysis, Interaction, etc.), `sysml/src/validation/` (executable conformance models 01–18).
- `GfSE/SysML-v2-Models` — `models/SE_Models/` (Drone, ForestFireDetectionSystemModel, VehicleModel, lawnmowerPackage, Fischertechnik, EIT_System_Use_Cases, HVAC, Internet, MPLE, Stopwatch, Metamodel) and `models/example_EveOnlineMiningFrigate/` (Domain, LogicalArchitecture, UseCases — full multi-file system model).
- `hugoormo/FiBo2SysMLv2` — production-grade SysML v2 ontology library (FIBO Foundations, Business Entities, Business Processes, Corporate Actions, FBC, Derivatives, Indices, Loans, Market Data, Securities) + Sysand build/publish toolchain + paper "From an AI-Assisted SysMLv2 Model to a Domain-Integrated Reference Architecture" (Hugo Ormo, NTT DATA). Critical reference for ontology-as-library practice, CI aggregator pattern, `.kpar` packaging.
- DeepWiki §7 (cross-check on package layout and example patterns).
- `feedback/` package locally (medical-device shape).

This rule book extracts what those models do **consistently** and turns the patterns into rules MEMO ontology authors must follow. Each rule cites at least one source model so the rule is auditable. Rules are grouped by concern, numbered, and tagged for lint enforcement (`memo lint --rule <id>`).

---

## 0. Rule taxonomy

| Group | Prefix | What it covers |
|---|---|---|
| Packaging | **P** | files, packages, imports, visibility |
| Naming & IDs | **N** | identifiers, id literals, casing |
| Definition / Usage | **D** | def vs usage split, specialisation, redefines |
| Structure | **S** | parts, attributes, items, multiplicity |
| Interfaces | **I** | port def, interface def, conjugation, flow |
| Behaviour | **B** | actions, states, transitions |
| Requirements & Verification | **R** | requirement def, satisfy, verification def |
| Constraints | **C** | constraint def, assert / assume / require |
| Metadata & Stereotypes | **M** | metadata def, `#tag`, semantic metadata, library extensions |
| Views & Viewpoints | **V** | concern, viewpoint, view def, expose, render, filter |
| Allocation & Trace | **A** | allocation def, allocate, dependency, satisfy/derive/refine |
| Cause & Effect | **CE** | causation, multicausation, occurrence |
| Documentation | **DC** | doc strings, comments, language |
| Quantities & Units | **Q** | ISQ, SI, MeasurementReferences, dimensional values |
| Library hygiene | **L** | `library package`, abstract usages, semantic metadata extension |

---

## 1. Packaging rules (P)

### P1 · One namespace per file, declared as **nested** packages. File name = trailing namespace segment.
**Source:** every OMG training file (`Package Example.sysml` declares `package 'Package Example'`), every GfSE model file (`Domain.sysml` declares `package Domain`). Standard SysML v2 / KerML allows only a **single-identifier** name in a package *declaration* — qualified names (`::`) are for *references*, never declarations.
**MEMO rule:** filename `risk.sysml` → nest the namespace:
```sysml
package memo {
    package arch {
        package risk { … }
    }
}
```
The trailing segment (`risk`) is the content-bearing leaf. Do **not** write `package memo::arch::risk { … }` — that flat-qualified form is a former MEMO grammar extension that external SysML v2 tools (sysand, SysIDE, SysON) reject, making the ontology non-portable. The model builder reconstructs the full FQN (`memo::arch::risk`) from the nesting, so addressing and imports are unchanged. Wrapper packages (`memo`, `memo::arch`) are legitimately shared across files; only the leaf must be unique. No two leaf packages in one file.
**Why:** EE-5 portability gate — `memo/scripts/build-kpar.sh` builds the ontology with an external tool and fails if any declaration is non-portable. Enforced by conformance test `EE-5: no qualified names in package declarations`.
**Lint:** P1.

### P2 · Use `private import` by default; `public import` only at intentional re-export boundaries.
**Source:** OMG `VehicleDefinitions.sysml`:
```sysml
private import ScalarValues::*;
private import ISQ::*;
private import SI::*;
```
OMG `VehicleUsages.sysml` re-exports `VehicleDefinitions`:
```sysml
public import VehicleDefinitions::*;
```
**MEMO rule:** library files (`memo::core::*`, `memo::profile::viewpoints::core`, `memo::profile::views::core`) `public import` what they want to re-export. Every other file `private import`s. The "private private" form (`private import Definitions::* { … }`) from validation `1a-Parts Tree.sysml` is allowed when an inner package wants to firewall imports.
**Lint:** P2.

### P3 · Library packages use `library package`, not plain `package`.
**Source:** OMG `Model Library Example.sysml`:
```sysml
library package 'Model Library Example' { … abstract occurrence def Situation; … }
```
And `Semantic Metadata Example.sysml`.
**MEMO rule:** `memo::core::*`, `memo::profile::viewpoints::core`, `memo::profile::views::core`, `memo::profile::rules` declare `library package`. Domain-extension packages (`memo::arch::*`, `memo::process::*`) are plain `package`. Project models (`memo::projects::*`) are plain `package`.
**Lint:** P3.

### P4 · `alias` legitimises a synonym, never a hidden mutation.
**Source:** OMG `Package Example.sysml`:
```sysml
public alias Car for Automobile;
alias Torque for ISQ::TorqueValue;
```
**MEMO rule:** use `alias` only for backwards-compatibility shims during the `md::*` → `memo::*` migration. Tag every alias with a `// DEPRECATED — remove by P5` comment. Aliases ship in transition window only.

### P5 · Filesystem path encodes namespace one-to-one.
**Source:** OMG repo: `examples/Vehicle Example/VehicleDefinitions.sysml` ↔ `package VehicleDefinitions`. GfSE: `models/SE_Models/ForestFireDetectionSystemModel.sysml` ↔ `package ForestFireDetectionSystemModel`.
**MEMO rule:** `ontology/<dimension>/<segment>/<file>.sysml` maps to a matching `memo::<dimension>::...` package namespace. The dimension-first layout in [../architecture/platform.md](../architecture/platform.md) is the canonical path convention.
**Lint:** P5.

---

## 2. Naming & ID rules (N)

### N1 · Use unquoted identifiers when the name is a single CamelCase or camelCase token.
**Source:** OMG `VehicleDefinitions.sysml` uses `Vehicle`, `AxleAssembly`, `frontAxle`. Validation `8-Requirements.sysml` uses unquoted `MassLimitationRequirement`.
**MEMO rule:** part definitions = `PascalCase` (`Hazard`, `RiskControlMeasure`); part usages = `camelCase` (`fluidOverInfusion`); enums = `PascalCase` with `Kind` suffix (`ConcernKind`). Don't quote what doesn't need quoting.

### N2 · Use single-quoted strings only when the name contains spaces or punctuation.
**Source:** OMG `'Part Definition Example'`, `'Generate Torque'`, `'1a-Parts Tree'`. GfSE `'Market Leader'` for #systemObjective.
**MEMO rule:** prefer unquoted. Single-quote only if the human-readable label contains a space or starts with a digit.

### N3 · Stable id literal in angle brackets.
**Source:** OMG `Requirement Definitions.sysml`:
```sysml
requirement def <'1'> VehicleMassLimitationRequirement :> MassLimitationRequirement { … }
```
And cascades: `<'UR1.1'>`, `<'URI1.2.1'>` in `HSUVRequirements.sysml`.
**MEMO rule:** every requirement, hazard, mitigation, document section uses `<'<KIND>-<DOMAIN>-<NNN>'>` (e.g. `<'HAZ-INF-001'>`, `<'REQ-PUMP-014'>`, `<'CFR-820.10-c-001'>`). MEMO id format is decided once; lint enforces the regex.
**Lint:** N3.

### N4 · Single source of truth for `id` — angle-bracket form preferred over a separate `attribute id`.
**Source:** OMG uses angle-bracket `<'…'>` everywhere; the feedback package uses `attribute id = "…"` because feedback was hand-rolled. SysML v2 spec assigns the angle-bracket value to the `id` reserved attribute.
**MEMO rule:** prefer `<'…'>`. Where `id` already exists as a regular `attribute id : String`, keep it during the transition; convert to angle-bracket form by P5.

---

## 3. Definition / Usage rules (D)

### D1 · Ownership is decided by source origin, not by construct kind.
**Source:** OMG `VehicleDefinitions.sysml` defines `part def Vehicle`; `VehicleUsages.sysml` declares `part vehicle_C1 : Vehicle`. Same shape across every example — but the split there is a *file organisation* convention, not a prohibition on downstream definitions.

**MEMO rule:** a project MAY declare its own definitions. `action def ProjectAction` written in project source is a project-owned definition: editable, hot-reloaded, and never treated as ontology content. The same declaration inside a resolved ontology, extension, or methodology package is reusable content: read-only, and a change to it requires a runtime restart.

What decides which is the **resolved dependency root the file sits under** — never the construct kind, the filename, or the directory. A project-local definition that specialises an ontology kind is normal modelling, not a violation; what it may not do is *redefine* an ontology definition's identity, which is a name-uniqueness question (see §18.6 of the native design: a name must resolve to exactly one type).

> **Superseded 2026-08-02 (design §18.2 deliverable 7).** D1 previously read
> "project files (`memo::projects::*`) MUST contain only usages, never new
> `… def`s of an ontology kind." That contradicted the native design's
> acceptance criterion that adding `action def ProjectAction` to project source
> creates an editable project definition without triggering an ontology restart,
> and it named namespaces (`memo::arch::*`, `memo::process::*`) that the lean
> rearchitecture removed.

**Lint:** D1 — flags a project definition whose name collides with a resolved one, not a project definition as such.

### D2 · Specialise with `:>` (subsetting kind), redefine with `redefines`, bind with `:>>`.
**Source:** OMG `Requirement Definitions.sysml`:
```sysml
requirement def <'1'> VehicleMassLimitationRequirement :> MassLimitationRequirement { … }
```
Validation `1a-Parts Tree.sysml`:
```sysml
attribute mass redefines Vehicle::mass = 1750 [kg]
```
Validation `8-Requirements.sysml`:
```sysml
attribute :>> mass = 2000 [kg];
```
**MEMO rule:**
- `:>` for type specialisation (`part def CyberHazard :> Hazard`).
- `redefines` to override a feature inherited from the def.
- `:>>` for binding a feature to a concrete value or another reference.
**Lint:** D2.

### D3 · Multiplicity uses `[…]` after the type. Use `[2]` for fixed, `[1..*]` for ranges, `[*]` for unbounded, `[2] ordered` when sequence matters.
**Source:** OMG `VehicleUsages.sysml` `part lugbolt: Lugbolt[4..5]`. Validation `1a-Parts Tree.sysml` `part frontWheel: Wheel[2] ordered`. GfSE Domain.sysml `part asteroid : Asteroid [1..*]`.
**MEMO rule:** state multiplicity explicitly when ≠ 1. Use `ordered` whenever rank matters (verification step ordering, action succession, port lanes).
**Lint:** D3.

### D4 · Use `subsets` to introduce a named sub-collection without redefining.
**Source:** OMG `VehicleUsages.sysml`:
```sysml
part leftFrontWheel subsets frontWheel = frontWheel#(1);
```
**MEMO rule:** when you need a name for the n-th of a multiplicity, use `subsets … = X#(n)`. Avoid duplicating the part.

### D5 · `ref part` for cross-references; `part` for owned (composite) parts.
**Source:** OMG `Part Definition Example.sysml`:
```sysml
part eng : Engine;       // owned (composite)
ref part driver : Person; // referenced (not owned)
```
GfSE Domain.sysml uses `ref part pilotPod : PilotPod [1..*];` for shared pods.
**MEMO rule:** in `memo::arch::*` definitions, model "X is part of Y" as `part`, "X uses Y" as `ref part`. A Hazard does not own a Mitigation — it `ref part`s a Mitigation. A System owns its Subsystems — `part`.
**Lint:** D5.

---

## 4. Structure rules (S)

### S1 · `attribute def` defines a value type; `item def` defines a flowing item; `part def` defines a structural component.
**Source:** OMG `Part Definition Example.sysml` (`attribute def VehicleStatus`); `Action Definition Example.sysml` (`item def Scene; item def Image`); GfSE Domain.sysml mixes all three.
**MEMO rule:** values that flow between ports are `item def` (e.g. `item def TherapyCommand`, `item def TelemetryFrame`). Pure parameters are `attribute`. Structural model elements are `part`. Don't confuse the three.

### S2 · Attributes typed against the OMG ISQ + SI libraries when physical.
**Source:** OMG `Requirement Definitions.sysml`:
```sysml
private import ISQ::*;
private import SI::*;
attribute massActual: MassValue;
```
Validation `1a-Parts Tree.sysml`:
```sysml
attribute mass :> ISQ::mass;
```
GfSE Domain.sysml uses `attribute warpSpeed : Real // AU/s` — i.e. a free-form unit comment, which is an anti-pattern.
**MEMO rule:** when a quantity has SI units, type it against `ISQ::*` (`MassValue`, `LengthValue`, `TimeValue`, `EnergyValue`, `TemperatureValue`) or use the `:>` form `attribute flowRate :> ISQ::volume / ISQ::time`. `Real` plus a unit comment is forbidden in MEMO.
**Lint:** Q1 (see §13).

### S3 · Boolean flags use `Boolean`; counts use `Integer`; identifiers use `String`. Derived sums use `NumericalFunctions::sum`.
**Source:** OMG `Constraint Assertions-1.sysml` `sum(partMasses) <= massLimit`.

### S4 · Containment hierarchy mirrors physical hierarchy.
**Source:** validation `1a-Parts Tree.sysml`:
```sysml
part vehicle1 {
    part frontAxleAssembly {
        part frontAxle: Axle;
        part frontWheel: Wheel[2] ordered;
    }
}
```
**MEMO rule:** a Subsystem nested inside a System part means physical containment. Use `ref part` for "associated with but not contained in" relationships.

---

## 5. Interface rules (I)

### I1 · `port def` declares a typed connection point with directional `in` / `out` items and possible `attribute`s.
**Source:** OMG `Port Example.sysml`:
```sysml
port def FuelOutPort {
    attribute temperature : Temp;
    out item fuelSupply : Fuel;
    in item fuelReturn : Fuel;
}
```
**MEMO rule:** every flow into/out of a part goes through a `port def`. Don't model flows on bare attributes.

### I2 · Conjugate ports with `~`.
**Source:** OMG `VehicleUsages.sysml` `port drive: ~DriveIF;`. `Flashlight Example.sysml` `port onOffCmdPort: ~OnOffCmdPort;`.
**MEMO rule:** the consumer side of a directed flow uses `~`. Don't define mirror-image port types.

### I3 · `interface def` declares the contract; `interface … connect` instantiates it between two specific ports.
**Source:** OMG `Interface Example.sysml`:
```sysml
interface def FuelInterface {
    end supplierPort : FuelOutPort;
    end consumerPort : FuelInPort;
}
interface : FuelInterface connect
    supplierPort ::> tankAssy.fuelTankPort to
    consumerPort ::> eng.engineFuelPort;
```
And `VehicleDefinitions.sysml` puts `flow` declarations inside the `interface def`:
```sysml
interface def Mounting {
    end axleMount: AxleMountIF;
    end hub: WheelHubIF;
    flow axleMount.transferredTorque to hub.appliedTorque;
}
```
**MEMO rule:** flows declared inside `interface def` are part of the contract; flows declared inside an instantiated `interface … connect` are case-specific.

### I4 · Use `flow` to declare an item movement; use `succession flow` to declare ordering.
**Source:** OMG `Flashlight Example.sysml` uses `succession flow onOffCmdFlow from sendOnOffCmd.onOffCmd to produceDirectedLight.onOffCmd;` (action layer) and `flow of Ore from asteroidOrePort.ore to shipOrePort.ore;` (interface layer in GfSE Domain.sysml).

---

## 6. Behaviour rules (B)

### B1 · Actions defined with `action def`, used with `action`, with `in` / `out` parameters.
**Source:** OMG `Action Definition Example.sysml`:
```sysml
action def Focus { in scene : Scene; out image : Image; }
action def TakePicture { in scene; out picture;
    action focus: Focus { in scene; out image; }
    flow from focus.image to shoot.image;
    action shoot: Shoot { in image; out picture; }
}
```
**MEMO rule:** behaviour is action; never overload "behaviour" onto attributes. Use `in`/`out` parameter forms for data flow between actions.

### B2 · States via `state def`, transitions named, `accept <signal>` triggers transitions.
**Source:** OMG `State Definition Example-1.sysml`:
```sysml
state def VehicleStates {
    first start then off;
    transition off_to_starting first off accept VehicleStartSignal then starting;
}
```
**MEMO rule:** every state machine has a named first state. Transitions are named. Trigger items are `attribute def …Signal`.

### B3 · Action allocation onto parts via `perform`.
**Source:** OMG `Allocation Definition Example.sysml`:
```sysml
part torqueGenerator : TorqueGenerator {
    perform providePower.generateTorque;
}
```
**MEMO rule:** "this part performs that action" uses `perform`. Don't copy actions into parts; allocate them.

---

## 7. Requirements & Verification rules (R)

### R1 · Requirement definitions carry text via `doc /* … */`, parameters as `attribute`, formal predicates as `require constraint { … }`.
**Source:** OMG `Requirement Definitions.sysml`:
```sysml
requirement def MassLimitationRequirement {
    doc /* The actual mass shall be less than or equal to the required mass. */
    attribute massActual: MassValue;
    attribute massReqd: MassValue;
    require constraint { massActual <= massReqd }
}
```
**MEMO rule:** the requirement *text* is the `doc` string. Non-`doc` body adds parameters and formal predicates only.

### R2 · `subject` binds the requirement to a model element.
**Source:** OMG `Requirement Definitions.sysml` `subject vehicle : Vehicle;`. Validation `8-Requirements.sysml` cascades subjects through grouped requirements.
**MEMO rule:** every concrete requirement usage has a `subject` bound to a Hazard, Function, Component, Interface, or Port.

### R3 · Compose requirements with `requirement <name> : <BaseDef>` containing nested `requirement` usages.
**Source:** OMG `HSUVRequirements.sysml`:
```sysml
requirement <'UR1.1'> Load: FunctionalRequirementCheck {
    requirement Passengers; requirement FuelCapacity; requirement Cargo;
}
```
**MEMO rule:** model requirement hierarchies as nested usages. Don't fake them with naming conventions like `REQ-1.1`.

### R4 · `assume constraint` for preconditions, `require constraint` for the obligation, `assert constraint` for design assertions.
**Source:** OMG `Requirement Definitions.sysml`:
```sysml
assume constraint { vehicle.fuelMass > 0[kg] }
```
Validation `8-Requirements.sysml`:
```sysml
assume constraint fuelConstraint { … vehicle.fuelLevel >= vehicle.fuelTankCapacity }
```
And OMG `Constraint Assertions-1.sysml`:
```sysml
assert constraint massConstraint : MassConstraint { in partMasses = (…); in massLimit = 2500[kg]; }
```
**MEMO rule:** use the right keyword. `require` ≠ `assume` ≠ `assert`. Auditors look for this distinction.

### R5 · Satisfaction with `satisfy <Requirement> by <usage>;`.
**Source:** OMG validation `8-Requirements.sysml`:
```sysml
satisfy 'vehicle1-c1 Specification' by vehicle1_c1;
```
**MEMO rule:** every requirement-to-design link is a `satisfy` element. Don't use bare metadata or comments.

### R6 · Verification cases use `verification def` with `objective` and `verify`.
**Source:** OMG `Verification Case Definition Example.sysml`:
```sysml
verification def VehicleMassTest {
    subject testVehicle : Vehicle;
    objective vehicleMassVerificationObjective {
        verify vehicleMassRequirement;
    }
    action collectData { … }
    action processData { … }
    action evaluateData { out verdict : VerdictKind = PassIf(vehicleMassRequirement(…)); }
    return verdict : VerdictKind = evaluateData.verdict;
}
```
**MEMO rule:** every IEC 62304 software unit, integration, and system test is a `verification def` with `objective` + `verify` + an action chain that returns a `VerdictKind`. No prose-only verification.

### R7 · Verdict via `VerificationCases::VerdictKind`. Don't roll your own enum.
**Source:** same file imports `VerificationCases::*` to get `PassIf` and `VerdictKind`.

---

## 8. Constraint rules (C)

### C1 · Standalone constraint definitions in `constraint def`; instantiated and tied with `assert constraint <name> : <Def> { in … = …; }`.
**Source:** OMG `Constraint Assertions-1.sysml` (full pattern reproduced under R4).
**MEMO rule:** for shared formal predicates (e.g. `MassConstraint`, `RiskAcceptabilityConstraint`), define once and assert per-part with `in` bindings.

### C2 · Boolean expressions use `and`, `or`, `not` (keywords, not symbolic).
**Source:** OMG validation `11b-Safety and Security Feature Views.sysml`:
```sysml
filter @Safety and (as Safety).isMandatory;
```

### C3 · Numeric expressions use SI literals: `2500[SI::kg]`, `0.0[N * m]`.
**Source:** OMG `Verification Case Definition Example.sysml` `massActual <= 2500[SI::kg]`. `VehicleUsages.sysml` `T1 = 10.0 [N * m];`.
**MEMO rule:** always units in `[…]`. The unit type is part of the value.

---

## 9. Metadata & stereotype rules (M)

### M1 · Define stereotypes with `metadata def`.
**Source:** OMG `Metadata Example-1.sysml`:
```sysml
metadata def SafetyFeature;
metadata def SecurityFeature {
    :> annotatedElement : SysML::PartDefinition;
    :> annotatedElement : SysML::PartUsage;
}
```
**MEMO rule:** any cross-cutting tag (Safety, Security, ESSENTIAL_PERFORMANCE, SOUP, IEC62304_CLASS_B, IEC62304_CLASS_C, IFU, USERNEED) is a `metadata def`, not an attribute.

### M2 · Apply metadata as `metadata <Tag> about <part1>, <part2>;` (long form) or inline `@Tag` (short form).
**Source:** OMG `Metadata Example-1.sysml`:
```sysml
metadata SafetyFeature about
    vehicle::interior::seatBelt,
    vehicle::interior::driverAirBag,
    vehicle::bodyAssy::bumper;
```
Validation `11b-Safety and Security Feature Views.sysml` short form:
```sysml
part seatBelt[2] {@Safety{isMandatory = true;}}
```
**MEMO rule:** use long form for bulk tagging from a central place; short form for tightly-coupled tag at the point of declaration.

### M3 · Hash-prefixed user keywords are reserved for **registered** stereotypes.
**Source:** OMG `User Keyword Example.sysml`:
```sysml
#scenario def DeviceFailure {
    #cause 'battery old' { … }
    #causation connect 'battery old' to 'power low';
}
```
And GfSE `Domain.sysml` `#mop`, `#moe` — Measure of Performance / Effectiveness from SYSMOD library.
**MEMO rule:** every `#tag` MEMO uses must be defined as `metadata def <tag> :> SemanticMetadata { :>> baseType = <usages> meta SysML::Usage; }` in `memo::core::stereotypes` (per OMG `Semantic Metadata Example.sysml`). No ad-hoc `#tag`s.
**Lint:** M3.

### M4 · Stereotype kind taxonomy (`#system`, `#systemObjective`, `#mop`, `#moe`, `#mof`, `#cause`, `#effect`, `#causation`, `#multicausation`, `#scenario`, `#situation`, `#failure`).
**Source:** GfSE Drone + Forest Fire models (SYSMOD library), OMG Cause and Effect examples.
**MEMO rule:** MEMO ships its own `memo::core::stereotypes` with: `#hazard`, `#hazardousSituation`, `#harm`, `#mitigation`, `#riskControl`, `#residualRisk`, `#designInput`, `#designOutput`, `#userNeed`, `#essentialPerformance`, `#soup`, `#sbomComponent`, `#cve`, `#trustBoundary`, `#asset`, `#threat`, `#vulnerability`, `#cyberRisk`, `#privacyImpact`, `#dpia`, `#useCaseClinical`, `#capa`, `#designReview`, `#sw62304ClassB`, `#sw62304ClassC`, `#essentialPerformance60601`. All registered as `SemanticMetadata` extensions.

---

## 10. View & Viewpoint rules (V)

### V1 · `concern` declares a stakeholder concern with `subject` and `stakeholder`.
**Source:** OMG `Viewpoint Example.sysml`:
```sysml
concern 'system breakdown' {
    doc /* … */
    subject;
    stakeholder se : 'Systems Engineer';
    stakeholder ivv : 'IV&V';
}
```
**MEMO rule:** stakeholders typed (`Regulator`, `ClinicalEngineer`, `SafetyEngineer`, `SoftwareLead`, `CISO`, `DPO`, `Reviewer`).

### V2 · `viewpoint` frames concerns and may carry `require constraint` describing what the view must show.
**Source:** OMG `Viewpoint Example.sysml`:
```sysml
viewpoint 'system structure perspective' {
    frame 'system breakdown';
    frame 'modularity';
    require constraint { doc /* A system structure view shall show … */ }
}
```
**MEMO rule:** every MEMO viewpoint (in `memo::profile::viewpoints::default_viewpoints`) frames at least one concern.

### V3 · `view def` defines a view kind; `view` instantiates one.
**Source:** OMG `Views Example.sysml`:
```sysml
view def 'Part Structure View' {
    satisfy 'system structure perspective';
    filter @SysML::PartUsage;
}
view 'vehicle structure view' : 'Part Structure View' {
    expose vehicle::**;
    render asTreeDiagram;
}
```
**MEMO rule:** MEMO `DiagramView : View` and `DocumentBackedView : View` are view definitions. Every concrete view in `memo::profile::views::*` is a `view <id> : DiagramView { … }` with one view per file.

### V4 · `expose` selects exposed elements via path expressions; `**` recurses; `[…]` filters.
**Source:** OMG `Views Example.sysml`:
```sysml
expose vehicle::**;
expose vehicle::**[@Safety];
expose vehicle::**[not (@Safety)];
```
Validation `11b-Safety and Security Feature Views.sysml`:
```sysml
expose vehicle::**[@Safety and (as Safety).isMandatory];
```
**MEMO rule:** prefer `expose` path expressions when the slice is structural (descendants of a part). Use the MEMO-specific `selectionQuery : ViewSelectionQuery` (a `part`) for cross-cutting slices that go beyond what `expose` can express. Both forms are legal; pick the simpler one per view.

### V5 · `render` selects a presentation: `asTreeDiagram`, `asElementTable`, `asTextualNotation`, `asTextualNotationTable`.
**Source:** OMG `Views Example.sysml` defines `rendering asTextualNotationTable :> asElementTable { … }` to compose new renderings from existing ones.
**MEMO rule:** MEMO renderings extend the `Views::*` library renderings. Every MEMO `DiagramView.diagramType` (bdd, ibd, afd, matrix, bowtie, fta, stpa, table, tree, heatmap, pkg) maps to a named `rendering` part in `memo::profile::views::renderings`. Don't invent string keys without a backing `rendering` def.

### V6 · `filter` predicates over metadata.
**Source:** OMG validation `11b-Safety and Security Feature Views.sysml`:
```sysml
view def SafetyFeatureView { filter @Safety; render asTreeDiagram; }
```
**MEMO rule:** built-in metadata predicates over MEMO stereotypes (`@hazard`, `@mitigation`, `@essentialPerformance`, `@iec62304ClassC`, etc.) compose with `and`/`or`/`not`. Any non-metadata filter goes in `selectionExpression`.

---

## 11. Allocation & traceability rules (A)

### A1 · `allocation def` typed; `allocation … allocate <src> to <tgt>;` instantiates.
**Source:** OMG `Allocation Definition Example.sysml`:
```sysml
allocation def LogicalToPhysical { end logical : LogicalElement; end physical : PhysicalElement; }
allocation torqueGenAlloc : LogicalToPhysical allocate torqueGenerator to powerTrain;
```
**MEMO rule:** use `allocation def` for logical→physical, function→component, requirement→test mappings. Don't conflate with `connection def` (which is for runtime data flow) or `interface def` (which is for ports).

### A2 · `satisfy` for requirement→design; `verify` (inside `verification def`) for design→test; reserve `derive` and `refine` for textual relationships.
**Source:** OMG `Verification Case Definition Example.sysml`, validation `8-Requirements.sysml`.
**MEMO rule:** the four core links — Mitigates, Satisfies, Verifies, Allocates — each have a precise SysML keyword (or `connection def`) backing. Don't model them as plain comments.

### A3 · `connection def` for relationships that can carry attributes (e.g. `Causation`, `Mitigates`).
**Source:** OMG `Model Library Example.sysml`:
```sysml
abstract connection def Causation :> Occurrences::HappensBefore {
    end [*] ref cause : Situation;
    end [*] ref effect : Situation;
}
```
**MEMO rule:** MEMO `Mitigates`, `DerivesFrom`, `Realises` are `connection def`s in `memo::core::relationships`, with attributes (e.g. `attribute mitigationStrength : RuleStrengthKind`).

---

## 12. Cause & Effect rules (CE)

### CE1 · Cause and effect modelled with `event occurrence` and `connection def Causation`.
**Source:** OMG `MedicalDeviceFailure.sysml` (medical-relevant!):
```sysml
part medicalDevice {
    part battery {
        event occurrence depleted;
        event occurrence cannotBeCharged;
    }
    event occurrence deviceFails;
    ref patient {
        event occurrence therapyDelayed;
    }
    #multicausation connection {
        end #cause ::> battery.depleted;
        end #cause ::> battery.cannotBeCharged;
        end #effect ::> deviceFails;
    }
    #causation connect deviceFails to patient.therapyDelayed;
}
```
**MEMO rule:** MEMO Hazard chains use the same shape. Bowtie diagrams are visualised cause-effect graphs; FTA is a multicausation tree.

### CE2 · Probability/severity attached as attributes on the cause / failure parts.
**Source:** OMG `Model Library Example.sysml`:
```sysml
abstract occurrence def Cause { attribute probability : Real; }
abstract occurrence def Failure { attribute severity : Level; }
```
**MEMO rule:** ISO 14971 severity/probability live on the `Hazard` and `HazardousSituation` parts as attributes; MEMO does not invent a parallel risk-scoring mechanism.

---

## 13. Quantities & Units rules (Q)

### Q1 · No bare `Real` for physical quantities.
**Source:** OMG corpus uses `:> ISQ::mass`, `MassValue`, etc. GfSE `Domain.sysml` violation: `attribute warpSpeed : Real // AU/s`. The comment-as-unit anti-pattern is a real-world leak.
**MEMO rule:** every physical quantity is `:> ISQ::<dimension>` or typed as a Quantity-library type (`MassValue`, `LengthValue`, …). `Real` reserved for dimensionless ratios.
**Lint:** Q1.

### Q2 · Compound units inline: `[N * m]`, `[ml / h]`, `[bpm]`.
**Source:** OMG `VehicleUsages.sysml` `T1 = 10.0 [N * m];`.

### Q3 · Use `MeasurementReferences` for non-SI scales (e.g. NYHA class, Glasgow Coma Scale, AAMI risk acceptability).
**Source:** OMG imports `MeasurementReferences::*` in `VehicleDefinitions.sysml`.
**MEMO rule:** clinical scales register as `MeasurementReferences` extensions in `memo::core::clinical_scales`.

---

## 14. Library hygiene rules (L)

### L1 · `library package` for reusable libraries; `abstract` usages for slots downstream files specialise.
**Source:** OMG `Model Library Example.sysml`:
```sysml
library package 'Model Library Example' {
    abstract occurrence def Situation;
    abstract occurrence situations : Situation[*] nonunique;
    abstract occurrence def Cause { attribute probability : Real; }
    abstract occurrence causes : Cause[*] nonunique :> situations;
}
```
**MEMO rule:** `memo::core::*` declares `library package` and uses `abstract` on the usage slots that downstream `memo::arch::*` and project models bind concrete versions to. Don't put concrete usages in a library.

### L2 · Pair every domain library with a Semantic Metadata file that exposes it as user keywords.
**Source:** OMG ships `Model Library Example` together with `Semantic Metadata Example`:
```sysml
metadata def situation :> SemanticMetadata {
    :>> baseType = situations meta SysML::Usage;
}
```
And the `User Keyword Example` then uses `#situation`, `#cause`, etc.
**MEMO rule:** for every part-def library MEMO ships, a sibling file `<lib>_metadata.sysml` registers `#tag` keywords. This is what makes `#hazard`, `#mitigation`, `#essentialPerformance` legitimate user-keyword extensions rather than freeform tags.
**Lint:** L2.

### L3 · `nonunique` on multi-end abstract usages — element identity is positional.
**Source:** OMG `Model Library Example.sysml` `abstract occurrence situations : Situation[*] nonunique;`.
**MEMO rule:** abstract occurrence collections in `memo::core::*` are `nonunique`. Don't impose uniqueness at the library layer.

---

## 15. Documentation rules (DC)

### DC1 · `doc /* … */` immediately after the element header, before any nested member.
**Source:** every OMG and GfSE file. Example from GfSE `Domain.sysml`:
```sysml
#moe minimumProfit : Real {
    doc /* Definition: …
         * Relevance: …
         * Optimization: …
         */
}
```
**MEMO rule:** use multi-line `doc` for non-trivial elements; one-line `doc` only when the doc literally fits on one line. Comments (`//` and `/* */`) are for code-author notes, not for design rationale.

### DC2 · Separators are blank lines, not banner-style `// === …` blocks.
**Source:** OMG corpus is consistently terse. GfSE Domain.sysml uses `// VALUES`, `// PARTS` block comments — borderline acceptable.
**MEMO rule:** banners allowed only as single-line `// PART DEFINITIONS` markers between sections, and only for files >200 lines.

---

## 16. Rule book → MEMO architecture mapping

| Rule | Maps to platform.md |
|---|---|
| P1, P2, P5 | §2 R1 R2 R8 |
| P3, L1, L3 | §5.1 (`memo::core::*` is a library) |
| L2, M3, M4 | §5.1 (`memo::core::stereotypes`) — newly proposed sibling package |
| N3, N4 | §2 R4 (id format) |
| D1 | §7 (source-ownership: the resolved root a file sits under decides ownership) |
| D5 | §1 principle 4 (def/usage split) |
| Q1, S2, Q3 | §2 R5 (units) |
| I1, I2, I3, I4 | §2 R6 (ports + ExchangeItem); fresh-arch P7 (Ports/IBD phase) |
| R1–R7 | DHF compiler (B11) needs satisfy/verify chains for ISO 14971 + IEC 62304 |
| V1–V6 | §5.3 (one-view-per-file uses these forms) |
| A1–A3 | §5.1 (`memo::core::relationships`) |
| CE1, CE2 | §6 §10.2 (Risk views — bowtie / FTA) |

The platform.md already names these patterns; this rule book is the authoritative how-to.

---

## 17. Lint catalogue summary (machine-checkable)

```
P1   one package per file, name ↔ filename
P2   private import default
P3   library packages declare `library package`
P5   filesystem path ↔ namespace
N3   id literal in <'…'> with format <KIND>-<DOMAIN>-<NNN>
D1   project definition whose name collides with a resolved one
D2   :> for specialise, redefines for override, :>> for bind
D3   explicit multiplicity when ≠ 1
D5   ref part for non-owned references
Q1   no bare Real for physical quantities
M3   every #tag must be a registered metadata def :> SemanticMetadata
L2   every part-def library has a sibling Semantic Metadata file
```

`memo lint --rule <id>` runs each. CI gates the full set on every PR that touches `ontology/**` or `projects/**`.

---

## 18. Worked end-to-end MEMO example

Below: a single Hazard kind, fully compliant with all rules above. Copy-and-paste skeleton for new ontology authors.

> **Note on package syntax in the examples below.** For brevity these snippets write the
> namespace as `library package memo::arch::risk { … }`. Per **P1**, the actual authored form
> **nests** the segments — `package memo { package arch { library package risk { … } } }` —
> because the strict grammar rejects qualified package *declarations*. The body content is
> identical; only the wrapping differs.

### 18.1 Library package — `memo::arch::risk` (definitions + abstract usages)

```sysml
// ontology/arch/risk.sysml
library package memo::arch::risk {
    private import memo::core::elements::*;
    private import memo::core::enumerations::*;
    private import memo::core::relationships::*;
    private import ScalarValues::*;
    private import ISQ::*;

    part def HazardousSituation :> MemoPart {
        attribute exposureFrequency : Real;        // dimensionless rate per use
    }

    part def Hazard :> MemoPart {
        doc /* An actual or potential source of harm — ISO 14971:2019 §3.4.
             * Severity is a property of the hazard's worst-case Harm,
             * not of the Hazard itself. */

        attribute initialSeverity     : SeverityKind;
        attribute initialProbability  : ProbabilityKind;
        attribute residualSeverity    : SeverityKind;
        attribute residualProbability : ProbabilityKind;

        ref part hazardousSituation : HazardousSituation [1..*];
        ref part associatedHarm     : Harm              [1..*];
    }

    part def Harm :> MemoPart {
        attribute severity : SeverityKind;
    }

    part def Mitigation :> MemoPart {
        doc /* A risk-control measure per ISO 14971 §7. */
    }

    abstract part hazards    : Hazard    [*] nonunique;
    abstract part mitigations: Mitigation[*] nonunique;
}
```

### 18.2 Sibling stereotype file — `memo::arch::risk::stereotypes`

```sysml
// ontology/arch/risk_metadata.sysml
library package memo::arch::risk::stereotypes {
    private import memo::arch::risk::*;
    private import Metaobjects::SemanticMetadata;

    metadata def hazard      :> SemanticMetadata { :>> baseType = hazards     meta SysML::Usage; }
    metadata def mitigation  :> SemanticMetadata { :>> baseType = mitigations meta SysML::Usage; }
}
```

### 18.3 Project usage — `memo::projects::infusion_pump::risk`

```sysml
// projects/infusion-pump/sysml/risk.sysml
package memo::projects::infusion_pump::risk {
    private import memo::arch::risk::*;
    private import memo::arch::risk::stereotypes::*;
    private import memo::core::enumerations::*;

    #hazard <'HAZ-INF-001'> fluidOverInfusion : Hazard {
        doc /* Excessive fluid delivered to the patient because of a runaway
             * pump motor. Worst-case harm: fluid overload, hypertension, death. */

        :>> initialSeverity     = SeverityKind::catastrophic;
        :>> initialProbability  = ProbabilityKind::occasional;
        :>> residualSeverity    = SeverityKind::catastrophic;
        :>> residualProbability = ProbabilityKind::improbable;
    }

    #mitigation <'MIT-INF-001'> motorWatchdogTimer : Mitigation {
        doc /* A 100 ms watchdog timer halts pump motor on lost heartbeat. */
    }

    connection : Mitigates connect motorWatchdogTimer to fluidOverInfusion;
}
```

### 18.4 View — `memo::profile::views::risk::matrix`

```sysml
// ontology/profile/views/risk/risk_matrix.sysml
package memo::profile::views::risk::matrix {
    private import memo::profile::views::core::*;
    private import memo::profile::viewpoints::default_viewpoints::*;
    private import memo::arch::risk::stereotypes::*;

    view def RiskMatrixView :> DiagramView {
        attribute :>> diagramType = "matrix";
        attribute :>> presentationKind = { PresentationKind::riskTable };
        filter @hazard or @mitigation;
        render asMatrix;
    }

    view <'VIEW-RISK-MATRIX'> riskMatrixView : RiskMatrixView {
        expose memo::projects::**[@hazard or @mitigation];
        viewpoint :>> riskViewpoint;
    }
}
```

Compliance summary for §18: P1 P2 P3 P5 N3 D1 D2 D3 D5 I1 I3 R1 V3 V4 V6 M1 M3 M4 L2 Q1 — all rules satisfied. Use this skeleton for every new ontology layer + project usage pair.

---

## 19. What the corpus does NOT support — and MEMO must therefore add

Studied corpus deliberately omits:

| Concern | OMG / GfSE coverage | MEMO must add |
|---|---|---|
| Regulatory clause traceability (ISO 14971 §6.3 → element) | none — corpus is generic | `memo::process::compliance::<standard>` parts as `:> StandardClause` with `attribute clauseRef` |
| Lifecycle on every part | only on documents | `attribute lifecycleState : LifecycleStateKind` on `MemoPart` |
| Post-market (PMS, vigilance, FSCA) | none | `memo::process::pms` package |
| SBOM | none | `memo::arch::sbom` package |
| Privacy (DPIA depth) | none | `memo::arch::privacy` package |
| Usability per IEC 62366-1 | none | `memo::arch::usability` package |
| Clinical evidence chain | partial (Requirements only) | `memo::arch::clinical_evidence` with `IntendedUseClaim → ClinicalQuestion → Study → Endpoint → Evidence` chain |

These seven packages form the current domain coverage. The rule book defines
how to author their SysML consistently; the ontology owns their domain content.

---

## 20. Cross-check with deepwiki §7 (example-models page)

deepwiki summary (already fetched) calls out: library imports, definition/usage pattern, stereotyped relationships (`#causation`, `#derivation`), metadata application (`@CausationMetadata`), part-then-usage layout, and that examples use standard libraries across multiple files. Every one of these is captured by rules above (P2, D1, M2, M3, M4, P5, L1). No conflict; rule book is consistent with deepwiki guidance and adds enforcement detail.

---

## 21. Maintenance

Owner: ontology reviewer. Update process:
1. Find a missing pattern in OMG release > 2026.x, GfSE main, or FiBO2SysMLv2 main.
2. Add a numbered rule with source citation (`Source: <file>:<lines>`).
3. If the rule is lint-checkable, add to §17.
4. Update §18 worked example if the rule changes the canonical skeleton.
5. Bump `memo::manifest::release.sysmlRulebookVersion`.

---
