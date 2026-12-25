# Behavioral

The **Behavioral** tools let you define and review the device boundary, clinical/operational workflows, system functions, operational capabilities, and product features.

---

## 1. System Context (`/context`)

**What it is:** Interactive system boundary view showing external actors, neighboring systems, and care settings around a chosen system.

![System Context](../images/screenshots/behavioral-context.png)

**Step-by-step:**
1. Pick the target **System** from the top-right dropdown.
2. Switch between **Tiles**, **Table**, and **Diagram** views using the toolbar buttons.
3. Click **Save a context diagram** to persist a `SystemContext` view in SysML v2 so it can be embedded in Viewpoint Books and DHF documents.

---

## 2. Functions & Functional Workbench (`/functions`, `/functional`)

**What it is:** Hierarchical `SystemFunction` tree manager, functional flow viewer, and function-to-system allocation workbench.

![Functions Workbench](../images/screenshots/behavioral-functions.png)

**Step-by-step:**
1. Open **Behavioral → Functions** (`/functions`) and select your **System**.
2. Use the **Tree**, **Traces**, **List**, and **Visual** toggles to inspect function breakdowns, inputs/outputs, and coverage.
3. Allocate loose function trees directly to a system or subsystem—MEMO writes the native `allocate` relation into SysML without copying elements.

---

## 3. Clinical Procedures & Operational (`/clinical`, `/operational`)

- **Clinical Procedures (`/clinical`):** Lists procedures grouped by specialization (`:>`), showing performers, instruments, target anatomy, steps, and clinical scenarios.
- **Operational (`/operational`):** Walks through `OperationalUseCase`s, workflows, scenarios, and actor exchanges.

---

## 4. Capabilities & Features (`/capabilities`, `/features`)

- **Capabilities (`/capabilities`):** Shows `OperationalCapability` elements required by `IntendedUse` (`RequiresCapability`), enabling `UseCase`s (`EnablesUseCase`), and realized by systems (`#RealizesCapability`).
- **Features (`/features`):** Shows `ProductFeature` cards (value proposition, target users, success measures) linked to realizing systems/variants (`#RealizesFeature`), releases (`#SelectsFeature`), and curated views (`#ShowsView`).

```sysml
#RealizesCapability dependency from mySystem to myOperationalCapability;
#RealizesFeature dependency from mySystem::variantA to myProductFeature;
```
