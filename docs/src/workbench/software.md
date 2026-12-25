# Software

The **Software** group covers IEC 62304 software architecture, user interface screens, third-party SOUP dependencies, cybersecurity, and Software Bills of Materials (SBOM).

## Apps in Software

| App | Route | What it does |
|---|---|---|
| **Software** | `/software` | SoS- and system-scoped software architecture (`SoftwareSystem`, `SoftwareModule`, `RuntimeEnvironment`, `SoftwareDeploymentUnit`). |
| **UI Screens** | `/ui-screens` | Visual screen captures (`ScreenCapture`), `UIElement` region callouts, automatic region detection (with Accept/Reject All), and control-to-requirement traceability across all systems. |
| **SOUP** | `/soup` | IEC 62304 SOUP library and per-system SOUP compliance view (shipped versions, SOUP requirements & verification, supplier anomalies, risk/segregation, and SOUP DHF docs). |
| **Cybersecurity** | `/cybersecurity` | Threat models, assets, attack surfaces, security controls, and IEC 81001-5-1 / FDA cybersecurity documentation. |
| **SBOM** | `/sbom` | Declared `SoftwareBillOfMaterials` and `SBOMEntry` inventory per system with built-in **CycloneDX JSON** import. |

## Software Architecture (`/software`)

![Software Architecture](../images/screenshots/software-architecture.png)

## SOUP Management (`/soup`)

![SOUP Workbench](../images/screenshots/soup-workbench.png)

- Select the **System of Systems** or any constituent **System** in the tree dropdown (including systems with `0 SOUP` or `no release` yet) to inspect pinned versions, verification evidence, and anomaly evaluations.

## SBOM & CycloneDX Import (`/sbom`)

Click **Import CycloneDX SBOM** on `/sbom` to parse CycloneDX 1.4/1.5/1.6 JSON, preview components, and save directly into `model/sbom/`.
