# Deployment and realization layer

!!! warning "Relationship names change in the next release"
    This page uses the new names. In the published 0.30 packages, `PackagedIn` is
    `BuildsInto`, `DeployedOn` is `DeploysTo`, and `RunsOn` is `DeployedOn`. See the
    [notes for the next release](https://memoarchitect.com/memo/release-notes/next/).

**Realization** is what the software runs on, how it is packaged, and how it is
bound to the platform.

When deciding between Implementation and Realization, ask three questions:

1. **Is it something you write, wire, or put on a bill of materials?** → **Implementation** (hardware parts, ports, interfaces, software modules, processes, threads, subprograms, firmware).
2. **Is it what software executes in or on?** → **Realization** (`ProcessingNode`, `MemoryDevice`, `RuntimeEnvironment`).
3. **Is it a packaged build artifact or a binding onto the platform?** → **Realization** (`SoftwareDeploymentUnit`, `PackagedIn`, `DeployedOn`, `RunsOn`, `MemoryBinding`, `ConnectionBinding`).

This layer joins software to hardware and design to implementation. It is
small, but it is where many review questions are answered: which firmware
image runs on the safety processor, which binary contains a SOUP library, and
whether the logical architecture is fully realized.

![Deployment and realization](../../images/modeling/layer-deployment.svg)

1. **Execution platform** — `ProcessingNode` (`:> AADL::Processor`: CPU, GPU,
   MCU, SoC, FPGA, cloud host), `MemoryDevice` (`:> AADL::Memory`), and
   `RuntimeEnvironment` (`:> AADL::VirtualProcessor`), with concrete subtypes:
   `OperatingSystem` (and optional `OperatingSystemKernel`), `RTOSPartition`,
   `Hypervisor`, `ContainerRuntime`, and `Container`.
2. **Runtime deployment (`RunsOn`)** — binds an executing software element
   (`SoftwareProcess`, `SoftwareThread`, `FirmwareComponent`, `CloudService`) to
   a `RuntimeEnvironment` or directly to a `ProcessingNode`, and recursively binds
   nested environments — for example `SoftwareThread` inside `SoftwareProcess` →
   `Container` → `ContainerRuntime` → `OperatingSystem` (with shared
   `OperatingSystemKernel`) → `ProcessingNode`, alongside host daemons deployed
   directly on the host OS.
3. **Packaging and build deployment** — `SoftwareDeploymentUnit` (and
   `ContainerImage` for OCI images) is a built artifact. `PackagedIn` links a
   software module to it, and `DeployedOn` links it to a `ProcessingNode` with `deploymentKind`
   (native, embedded, containerized, partitioned, cloud-hosted).
4. **Realization** — `RealizedBy` says that a logical element is realized by
   software, hardware or both, so a reviewer can check nothing logical is left
   unrealized.

For timing and data-path arguments, `FlowSpecification` and `EndToEndFlow`
describe a path through the system, and `FlowTraversesBinding`,
`MemoryBinding` (specializing `Deployment_Properties::Actual_Memory_Binding`),
and `ConnectionBinding` record which resources it uses.

## Kinds and relationships

| Element | Kind | Meaning |
|---|---|---|
| `ProcessingNode` | part def | A processor, CPU, GPU, MCU, SoC, FPGA, or cloud server (`:> AADL::Processor`). |
| `MemoryDevice` | part def | Flash, RAM, or persistent storage (`:> AADL::Memory`). |
| `RuntimeEnvironment` | part def | Base execution host (`:> AADL::VirtualProcessor`). |
| `OperatingSystem`, `OperatingSystemKernel` | part def | Host or guest OS and its kernel (scheduling, namespaces, cgroups, drivers). |
| `RTOSPartition`, `Hypervisor` | part def | Partitioned RTOS or virtualization hypervisor. |
| `ContainerRuntime`, `Container` | part def | Container engine/orchestrator and running OCI container instance. |
| `SoftwareDeploymentUnit`, `ContainerImage` | part def | A built, deployable binary, firmware, bitstream, or OCI container image. |
| `FlowSpecification`, `EndToEndFlow` | part def | A specified end-to-end path and its budget. |
| `RunsOn` | allocation def | This runtime component or environment executes on that environment or processor (`:> Actual_Processor_Binding`). |
| `PackagedIn` | allocation def | This module is built into this deployment unit. |
| `DeployedOn` | allocation def | This deployment unit is installed on this node. |
| `RealizedBy` | allocation def | This design element is realized by that implementation. |
| `MemoryBinding`, `ConnectionBinding`, `FlowTraversesBinding` | allocation def | Resource bindings for timing and data-path analysis. |

## Example

```sysml
allocation deviceRealizesPump : RealizedBy allocate gpcaPump to gpcaDevice;
allocation softwareRealizesPump : RealizedBy allocate gpcaPump to gpcaSoftware;

part pumpFirmware : SoftwareDeploymentUnit;
allocation : PackagedIn allocate gpcaSoftware.infusionMgr to pumpFirmware;
allocation : DeployedOn allocate pumpFirmware to mainController;
allocation : RunsOn allocate rtosPartition to mainController;
allocation : RunsOn allocate infusionControlThread to rtosPartition;
```

Opt-in middleware packages reuse these relations unchanged. `RosContainerImage`
and `RosContainerRuntime` specialize `ContainerImage` and `ContainerRuntime`, so
`PackagedIn`, `DeployedOn` and `RunsOn` work identically across bare-metal
firmware, OS processes, and containers. See the [ROS 2 package](../middleware/ros.md).

## In Architect

- **Realization** in **Guided Pathways** shows where the software runs: `DeployedOn`,
  `PackagedIn` and `RunsOn` links, with each processing node inside the part that contains it.
- An **allocation** grid (`alloc`) shows modules against deployment units, or
  deployment units and runtime components against nodes. See [Grid views](../views/grid.md).
- A **network topology** view of the physical viewpoint shows the nodes the
  software deploys to.

## Review checklist

- Is every software module built into exactly the deployment units you expect?
- Is every safety-critical `SoftwareThread` bound via `RunsOn` to a
  `ProcessingNode` (directly or through `RuntimeEnvironment`s)?
- Is every deployment unit deployed on a node, and is every logical component
  realized by something?
