# SBOM Import (CycloneDX JSON)

Import **CycloneDX 1.4, 1.5, or 1.6 JSON** files into `SoftwareBillOfMaterials` and `SBOMEntry` SysML v2 declarations under `model/sbom/`.

## Expected JSON Schema

| CycloneDX Field | Maps to MEMO Attribute | Notes |
|---|---|---|
| `bomFormat` | `sbomFormat` | Must be `"CycloneDX"`. |
| `specVersion` | `specVersion` | Defaults to `"1.5"` if omitted. |
| `metadata.component.name` | Bill title (`@MemoIdentity label`) | Falls back to file name if absent. |
| `metadata.timestamp` | `generatedOn` | ISO date string. |
| `components[].name` | `componentName` | Combined with `group` if present. |
| `components[].version` | `version` | Component version string. |
| `components[].supplier.name` | `supplier` | Also reads `publisher` / `author`. |
| `components[].licenses` | `licenseExpression` | SPDX expression or license ID/name. |
| `components[].purl` | `packageUrl` | Package URL (`pkg:...`). |
| `components[].hashes[0]` | `checksum` | Formatted as `<alg>:<content>`. |
| `components[].bom-ref` | `bomReference` | Unique component reference. |

## Example File (`pump-firmware.cdx.json`)

```json
{
  "bomFormat": "CycloneDX",
  "specVersion": "1.5",
  "metadata": {
    "timestamp": "2026-01-15T10:00:00Z",
    "component": { "name": "Pump Controller Firmware" }
  },
  "components": [
    {
      "bom-ref": "pkg:generic/openssl@3.0.13",
      "name": "openssl",
      "version": "3.0.13",
      "supplier": { "name": "OpenSSL Software Foundation" },
      "licenses": [{ "license": { "id": "Apache-2.0" } }],
      "purl": "pkg:generic/openssl@3.0.13",
      "hashes": [{ "alg": "SHA-256", "content": "e3b0c442..." }]
    }
  ]
}
```

## How to Import

1. Open **Software → SBOM** (`/sbom`) in MEMO Architect.
2. Select the target **System** in the top picker (links the SBOM via `#InDesignHistoryOf`).
3. Click **Import CycloneDX SBOM**, select your `.json` / `.cdx.json` file, inspect the preview table, and click **Save**.
4. Architect writes `model/sbom/sbom_<system>_<name>.sysml` and recompiles the model automatically.
