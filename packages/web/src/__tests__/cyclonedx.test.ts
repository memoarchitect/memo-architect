import { describe, expect, it } from 'vitest';
import { generateSbomSysml, parseCycloneDxJson } from '../lib/cyclonedx';

describe('CycloneDX SBOM import', () => {
    const sample = JSON.stringify({
        bomFormat: 'CycloneDX',
        specVersion: '1.5',
        metadata: {
            timestamp: '2026-12-23T10:00:00Z',
            tools: { components: [{ name: 'syft', version: '1.14.0' }] },
            component: { name: 'InfusionPumpFirmware', version: '2.1.0' },
        },
        components: [
            {
                type: 'library',
                name: 'mbedtls',
                version: '3.6.0',
                supplier: { name: 'TrustedFirmware' },
                licenses: [{ expression: 'Apache-2.0 OR GPL-2.0-or-later' }],
                purl: 'pkg:generic/mbedtls@3.6.0',
                hashes: [
                    { alg: 'MD5', content: 'abc123' },
                    { alg: 'SHA-256', content: 'deadbeef01' },
                ],
                'bom-ref': 'pkg:generic/mbedtls@3.6.0',
            },
            {
                type: 'library',
                group: 'org.example',
                name: 'zlib',
                version: '1.3.1',
                publisher: 'Example Vendor',
                licenses: [{ license: { id: 'Zlib' } }],
                purl: 'pkg:generic/zlib@1.3.1',
            },
        ],
    });

    it('parses CycloneDX metadata and component properties', () => {
        const parsed = parseCycloneDxJson(sample);
        expect(parsed.title).toBe('InfusionPumpFirmware 2.1.0 SBOM');
        expect(parsed.specVersion).toBe('1.5');
        expect(parsed.generationTool).toBe('syft 1.14.0');
        expect(parsed.generatedOn).toBe('2026-12-23T10:00:00Z');
        expect(parsed.entries).toHaveLength(2);
        expect(parsed.entries[0]).toEqual({
            componentName: 'mbedtls',
            version: '3.6.0',
            supplier: 'TrustedFirmware',
            licenseExpression: 'Apache-2.0 OR GPL-2.0-or-later',
            packageUrl: 'pkg:generic/mbedtls@3.6.0',
            checksum: 'sha-256:deadbeef01',
            bomReference: 'pkg:generic/mbedtls@3.6.0',
        });
        expect(parsed.entries[1].componentName).toBe('org.example/zlib');
        expect(parsed.entries[1].supplier).toBe('Example Vendor');
        expect(parsed.entries[1].licenseExpression).toBe('Zlib');
    });

    it('emits valid SysML v2 SoftwareBillOfMaterials with SBOMEntry parts and optional System link', () => {
        const parsed = parseCycloneDxJson(sample);
        const { fileName, sysml } = generateSbomSysml(parsed, { id: 'systems::InfusionPump', name: 'Infusion Pump' });
        expect(fileName).toBe('sbom_infusion_pump_infusionpumpfirmware_2_1_0_sbom.sysml');
        expect(sysml).toContain('part InfusionPumpFirmware_2_1_0_SBOM : SoftwareBillOfMaterials {');
        expect(sysml).toContain('attribute :>> sbomFormat = SbomFormatKind::cycloneDx;');
        expect(sysml).toContain('attribute :>> specVersion = "1.5";');
        expect(sysml).toContain('part mbedtls_3_6_0 : SBOMEntry {');
        expect(sysml).toContain('attribute :>> packageUrl = "pkg:generic/mbedtls@3.6.0";');
        expect(sysml).toContain('attribute :>> checksum = "sha-256:deadbeef01";');
        expect(sysml).toContain('#InDesignHistoryOf dependency from InfusionPumpFirmware_2_1_0_SBOM to systems::InfusionPump;');
    });

    it('rejects non-CycloneDX JSON', () => {
        expect(() => parseCycloneDxJson('{ "bomFormat": "SPDX" }')).toThrow(/Unsupported bomFormat/);
        expect(() => parseCycloneDxJson('not json')).toThrow(/not valid JSON/);
    });
});
