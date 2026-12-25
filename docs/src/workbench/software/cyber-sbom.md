<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#6D28D9"><svg viewBox="0 0 24 24"><path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/></svg></span><h1>Cybersecurity &amp; SBOM <span class="memo-route-pill">/cybersecurity</span> <span class="memo-route-pill">/sbom</span></h1></div>

## Cybersecurity (`/cybersecurity`)

Manages **IEC 81001-5-1** and **FDA premarket cybersecurity** artifacts: cybersecurity assets, attack surfaces, `CyberThreat` scenarios, `SecurityControl` mitigations, and OMG **SPECTRA** threat/data-flow tables (`memo-architect export spectra` / `import spectra`).

## Software Bill of Materials — SBOM (`/sbom`)

Tracks declared `SoftwareBillOfMaterials` and `SBOMEntry` inventory records per system (distinct from `/soup`, which tracks direct IEC 62304 third-party dependencies and anomaly evaluations).

### Importing CycloneDX JSON

1. Open **Software → SBOM** (`/sbom`) and select the target **System**.
2. Click **Import CycloneDX SBOM** and choose a CycloneDX 1.4, 1.5, or 1.6 `.json` / `.cdx.json` file.
3. Inspect the parsed component preview table (`componentName`, `version`, `supplier`, `licenseExpression`, `packageUrl`, `checksum`) and click **Save** to write valid SysML v2 under `model/sbom/`.

See [SBOM (CycloneDX JSON) Format](../../cli/import/sbom.md) for the full field mapping.
