# Extensions

The base MEMO ontology includes AADL execution kinds (`SoftwareProcess`,
`SoftwareThread`, `ProcessingNode`, `OperatingSystem`, `OperatingSystemKernel`,
`Container`, `ContainerRuntime`, `ContainerImage`, `CloudService`,
`CloudDataStore`, `RunsOn`), as well as opt-in middleware packages for
[Messaging](../middleware/messaging.md) and [ROS 2](../middleware/ros.md).

When a project needs domain vocabulary outside the core ontology—surgical
procedure workflows or human anatomy—it imports an **extension**.

![How extensions relate to the base ontology](../../images/modeling/ext-overview.svg)

## What an extension is

An extension is a plain SysML package that **specializes base kinds**. It adds
no new metaclass and no parallel relationship set:

- Its definitions specialize base definitions (`ClinicalProcedure :> ClinicalUseCase`),
  so every rule, view and relationship that applies to the base kind applies to them.
- Its definition names start with the extension's prefix (`Clinical…`, `Anatomy…`),
  so two extensions can never collide.
- It is used through one **facade** package, `memo_extension_<name>`, that
  publicly imports everything the extension ships and every extension it builds
  on. `clinical`, for example, brings in `anatomy`.
- Relationships come from native SysML first—ports, interfaces, flows,
  allocations. An extension that does need a new relationship specializes a base
  MEMO relationship.

## The extensions that ship

| Extension | Adds | Builds on | Page |
|---|---|---|---|
| `clinical` | Clinical procedure workflows, instruments, indications, and endpoints | `anatomy` | [Clinical](clinical.md) |
| `anatomy` | Human anatomy generated from the Foundational Model of Anatomy (FMA) | — | [Anatomy](anatomy.md) |
| `messaging` | Publish/subscribe topics, brokers, and message contracts | — | [Messaging](../middleware/messaging.md) |
| `ros` | ROS 2 nodes, topics, services, actions, and IDL/msg generation | `messaging` | [ROS 2](../middleware/ros.md) |
| `template` | The skeleton to copy when writing your own extension | — | [Write your own](authoring.md) |

## Use an extension in a project

`clinical`, `anatomy` and `risk-analysis` are packages of their own. Install the
one you need, from npm or, in a project that uses Sysand, from Sysand:

```bash
memo install @memoarchitect/extension-clinical
```

It becomes a dependency in `package.json` (or `.project.json`), and nothing is
copied into the project. Messaging and ROS 2 are part of the ontology and need no
installation.

Then add one public import of the facade to the package that declares your project's
method binding (by default `model/methodology/project.sysml`):

```sysml
package surgical_closure_workflow_project {
    public import memo_extension_clinical::*;

    part projectBinding : ModelMethodBinding {
        ref :>> selectedMethodology = mdDefaultDefinition;
    }
}
```

That single line both makes the extension's definitions visible and **selects**
its packages for the model, because a public import passes its members on. A
private import only makes names visible and selects nothing.

Then use the extension's kinds in your catalog files exactly as you use base
kinds.

In Architect, **Settings › Model › Methodology** shows the extensions the model
uses. Changing which extensions a project imports changes the vocabulary, so
Architect asks you to restart it rather than reloading in place.

!!! tip "See extensions and middleware in complete models"
    The bundled `gastric-bypass-variants` example uses `clinical` and
    `anatomy`. For publish/subscribe messaging and ROS 2, see the opt-in
    [ROS 2](../middleware/ros.md) package demonstrated by
    `memo --example ros-mobile-robot`.
