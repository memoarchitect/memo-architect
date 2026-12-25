# Software

The **Software** tools cover IEC 62304 software architecture, UI screen layouts, third-party SOUP compliance, cybersecurity, and CycloneDX SBOMs.

---

## 1. Software Architecture (`/software`)

**What it is:** SoS- and system-scoped view of `SoftwareSystem`, `SoftwareModule`, `RuntimeEnvironment`, and `SoftwareDeploymentUnit` elements.

![Software Architecture](../images/screenshots/software-architecture.png)

**Step-by-step:**
1. Choose a **System** (or `All systems`) from the header dropdown.
2. Inspect each software system's modules, what logical subsystems they realize, and which runtime/deployment unit packages them.
3. Click **Open Implementation** to jump directly into the Implementation pathway, or click any module to inspect its ports, requirements, and tests.

---

## 2. SOUP Management (`/soup`)

**What it is:** IEC 62304 SOUP library and per-system compliance workbench (§5.3.3, §7.1.3, §8.1.2).

![SOUP Workbench](../images/screenshots/soup-workbench.png)

**Step-by-step:**
1. Switch between **SOUP library** (every `SOUPSoftwareModule` across the model) and **SOUP in a system**.
2. In **SOUP in a system**, pick the System of Systems or any constituent System from the tree dropdown (all systems are listed, including those with `0 SOUP` or `no release` yet).
3. Use **By SOUP**, **SOUP requirements**, **SOUP defects**, **Traceability**, **Risk & segregation**, and **DHF documents** tabs to close compliance gaps.
4. Use **Add SOUP** or **Add SOUP version** to declare new third-party dependencies directly in SysML v2.

---

## 3. UI Screens (`/ui-screens`)

**What it is:** Screen capture reader and interactive region editor linking visual controls (`UIElement`) to requirements and functions (IEC 62366-1).

**Step-by-step:**
1. Use the sidebar **System** dropdown to switch between every system/software unit that defines UI screens.
2. Click any numbered callout on a screen capture to inspect its `UIElement` properties, `NavigatesTo` links, and traced requirements.
3. Click **Edit screen** to upload captures (`PNG`/`JPEG`/`WebP`), run **Detect regions** (with **Accept All** / **Reject All**), or draw regions manually.

---

## 4. Cybersecurity (`/cybersecurity`) & SBOM (`/sbom`)

- **Cybersecurity (`/cybersecurity`):** Manage assets, threat models, security controls, and SPECTRA/IEC 81001-5-1 documentation.
- **SBOM (`/sbom`):** Select a target **System**, click **Import CycloneDX SBOM** to preview CycloneDX 1.4/1.5/1.6 JSON, and save directly to `model/sbom/`. See [SBOM Import Guide](../cli/import/sbom.md).
