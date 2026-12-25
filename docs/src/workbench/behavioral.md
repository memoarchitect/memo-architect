# Behavioral

The **Behavioral** group captures *why* the device exists, *how* clinicians and operators use it, *what* functions it must perform, and *which* capabilities and product features it delivers.

## Apps in Behavioral

| App | Route | What it does |
|---|---|---|
| **Context** | `/context` | System context diagrams showing external actors, neighboring systems, care settings, and boundary exchanges. |
| **Clinical Procedures** | `/clinical` | Clinical workflows, patient/clinician scenarios, and anatomical targets spanning the System of Systems. |
| **Operational** | `/operational` | Operational use cases, actors, operational steps, and exchanges across operational entities. |
| **Functional** | `/functional` | Functional decomposition, action flows, data flows, and allocation of functions to systems and components. |
| **Functions** | `/functions` | Focused hierarchical view of `SystemFunction` trees, inputs/outputs, and system allocations. |
| **Capabilities** | `/capabilities` | Operational capabilities (`OperationalCapability`), required by `IntendedUse` (`RequiresCapability`), enabling `UseCase`s (`EnablesUseCase`), and realized by systems (`#RealizesCapability`). |
| **Features** | `/features` | Product features (`ProductFeature`) with value proposition, target users, success measures, and links to realizing systems/variants (`#RealizesFeature`), release selections (`#SelectsFeature`), and curated views (`#ShowsView`). |

## Linking Capabilities & Features to Systems

In SysML v2, capabilities and features connect directly to systems and components via typed dependencies:

```sysml
#RealizesCapability dependency from mySystem to myOperationalCapability;
#RealizesFeature dependency from mySystem::variantA to myProductFeature;
#SelectsFeature dependency from myRelease to myProductFeature;
```

See [Modeling › Operational](../modeling/layers/operational.md), [Functional](../modeling/layers/functional.md), and [Variability](../modeling/layers/variability.md) for full SysML v2 syntax.
