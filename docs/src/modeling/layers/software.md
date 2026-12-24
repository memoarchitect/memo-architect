# Software layer

**Implementation** is what the system is built out of — hardware parts,
software modules, runtime components, and their interfaces.

When deciding between Implementation and Realization, ask three questions:

1. **Is it something you write, wire, or put on a bill of materials?** → **Implementation**.
2. **Is it what software executes in or on?** → **Realization** (`ProcessingNode`, `MemoryDevice`, `RuntimeEnvironment`).
3. **Is it a packaged build artifact or a binding onto the platform?** → **Realization** (`SoftwareDeploymentUnit`, `PackagedIn`, `DeployedOn`, `RunsOn`).

The software side of Implementation follows SEI's two separate trees for the
same code. The **module (structural) view** is the IEC 62304 decomposition into
`SoftwareSystem`, `SoftwareModule` (items and units), and `SoftwareSubprogram`
(`:> AADL::Subprogram`), with safety classes and third-party code. The
**component-and-connector (runtime) view** is the set of executing components —
`SoftwareProcess` (`:> AADL::Process`), `SoftwareThread` (`:> AADL::Thread`),
and `FirmwareComponent` — with AADL timing properties (`Period`, `Deadline`,
`Execution_Time`, `Priority`, `Dispatch_Protocol`).

![Software layer](../../images/modeling/layer-software.svg)

1. **Software system** — `SoftwareSystem`, the root of the IEC 62304
   decomposition, with its `safetyClass` (A, B or C).
2. **Software items, units, and subprograms** — `SoftwareModule` parts
   (`moduleKind` says item or unit) and `SoftwareSubprogram` for callable
   routines. Each module has a responsibility, a safety class, and ports.
3. **SOUP and SBOM** — `SOUPSoftwareModule` and `OTSSoftwareModule` record
   third-party code. `DependsOnSoup` says who depends on it, and a
   `SoftwareBillOfMaterials` holds `SBOMEntry` records for the cybersecurity
   layer to monitor.
4. **Runtime components** — `SoftwareProcess` (protected address space),
   `SoftwareThread` (schedulable execution unit with AADL timing properties and
   `calledSubprograms`), and `FirmwareComponent` (bare-metal or FPGA image
   logic), all specializing `SoftwareComponent :> AADL::Component`. A
   `#refinement` dependency ties a runtime component to the module it runs.

The same layer holds data and configuration (`Algorithm`, `DataModel`,
`ConfigurationArtifact`, `DataItem`), software interfaces (`SoftwarePort`,
`SoftwareDataPort` / `DataPort`, `SoftwareEventPort` / `EventPort`,
`SoftwareEventDataPort` / `EventDataPort`, `SoftwareInterface`,
`DataInterface`, `ComponentExchange`), and the user interface (`UserInterface`,
`UIElement`, `UIState`, `UIEvent`, `UIAction`, `InteractionFlow`).

!!! tip "Opt-in middleware & extensions"
    AADL execution kinds (`SoftwareProcess`, `SoftwareThread`,
    `SoftwareSubprogram`) and cloud types (`CloudService`, `CloudDataStore`) are
    built directly into the base ontology. For publish/subscribe messaging and
    ROS 2 nodes, import an opt-in [middleware package](../middleware/ros.md).

## Kinds

| Kind | Use it for |
|---|---|
| `SoftwareSystem`, `SoftwareSubsystem` | The IEC 62304 software system, and a part of it with its own boundary. |
| `SoftwareModule`, `SoftwareSubprogram` | Software items, units (`moduleKind`), and callable subprograms. |
| `SOUPSoftwareModule`, `OTSSoftwareModule` | Third-party or off-the-shelf code. |
| `APICall` | A call to the API of a SOUP item. The component function allocated to the item performs it. |
| `SoftwareBillOfMaterials`, `SBOMEntry` | The SBOM and its entries. |
| `SoftwareProcess`, `SoftwareThread`, `FirmwareComponent` | Executing runtime components (`SoftwareComponent` subclasses). |
| `CloudService`, `CloudDataStore` | Networked services and managed data stores (`SoftwareComponent` subclasses). |
| `SoftwarePort`, `SoftwareDataPort`, `SoftwareEventPort`, `SoftwareEventDataPort`, `SoftwareInterface`, `ComponentExchange` | Software interaction points and their connections. |
| `Algorithm`, `DataModel`, `ConfigurationArtifact` | Design content a review needs to see. |
| `UserInterface`, `UIElement`, `UIState`, `UIAction` | The user interface, screen by screen. |

## Relationships

| Relationship | Meaning |
|---|---|
| Part ownership (native) | This module is part of that item or system. |
| `DependsOnSoup` | This component depends on this SOUP item. |
| `CallsVersion` | This API call was checked against this version of the SOUP item. |
| `interface` / `connect` (native) | These software ports are connected. |
| `satisfy` (native) | This module satisfies this software requirement. |
| `#refinement dependency` (native) | This runtime component refines this module. |
| `PackagedIn` | This module is built into that deployment unit (see [Deployment](deployment.md)). |

## Example

```sysml
part gpcaSoftware : SoftwareSystem {
    part infusionMgr : SoftwareModule {
        @MemoIdentity { :>> providedId = "SW-005"; :>> label = "Infusion_Manager"; }
        attribute :>> responsibility = "Handle drug infusion commands and therapy parameters.";
        attribute :>> safetyClass = SafetyClassKind::C;
        in port portImAlarmIn : SoftwarePort {
            attribute :>> portKind = InterfaceKind::notification;
        }
    }
}
```

## In Architect

- **Apps & Tools › Software** shows each software system with its parts, and the runtime
  environments and deployment units that carry it.
- **Apps & Tools › SOUP** lists the SOUP library and the SOUP in each system, with its requirements,
  defects, traceability, and risk and segregation. **SBOM** imports a CycloneDX file and shows the
  entries of a system.
- A **software architecture view** is either a [general view](../views/general.md)
  of the module tree or an [interconnection view](../views/interconnection.md)
  of runtime components and their ports.
- **Apps & Tools › UI Screens** reads each screen and its regions, cut out of the
  capture with their descriptions. **Edit screen** maps screenshots to `UIElement`s:
  detect regions, label and describe them and accept them into the model.
- **Apps & Tools › Documents** generates the IEC 62304 software documents from this
  layer.

## Review checklist

- Does every software item and unit have a safety class, and does it match the
  hazards it contributes to?
- Is every SOUP item listed with a version, a known-anomaly review and an SBOM
  entry?
- Are runtime timing properties stated where a requirement depends on them?
