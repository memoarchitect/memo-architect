import { describe, expect, it } from 'vitest';
import { flattenHardwareBom, generateHardwareBomSysml, parseHardwareBomJson } from '../lib/hardware-bom';

describe('Hardware BOM JSON import', () => {
    it('parses a structured BOM JSON with nested sub-assemblies and emits SysML v2', () => {
        const sample = JSON.stringify({
            title: 'Infusion Pump Hardware',
            items: [
                {
                    name: 'Main Control Board',
                    partNumber: 'PCBA-1001',
                    revision: 'B',
                    supplier: 'Acme Electronics',
                    kind: 'pcb',
                    children: [
                        { name: 'Safety MCU', partNumber: 'MCU-42', supplier: 'Silicon Corp', kind: 'mcu', quantity: 2, referenceDesignator: 'U1' },
                    ],
                },
                { name: 'Power Harness', partNumber: 'CBL-009', kind: 'cable', description: 'Main DC harness' },
            ],
        });

        const parsed = parseHardwareBomJson(sample, 'pump.bom.json');
        expect(parsed.title).toBe('Infusion Pump Hardware');
        expect(parsed.format).toBe('json');
        expect(parsed.totalCount).toBe(3);

        const flat = flattenHardwareBom(parsed.items);
        expect(flat.map(f => [f.name, f.depth, f.kind])).toEqual([
            ['Main Control Board', 0, 'PCB'],
            ['Safety MCU', 1, 'ProcessingNode'],
            ['Power Harness', 0, 'Cable'],
        ]);

        const { fileName, sysml } = generateHardwareBomSysml(parsed, { id: 'infusionPumpSystem', name: 'Infusion Pump' });
        expect(fileName).toBe('bom_infusion_pump_infusion_pump_hardware.sysml');
        expect(sysml).toContain('part Main_Control_Board : PCB {');
        expect(sysml).toContain('attribute :>> partNumber = "PCBA-1001";');
        expect(sysml).toContain('attribute :>> revision = "B";');
        expect(sysml).toContain('part U1_Safety_MCU : ProcessingNode {');
        expect(sysml).toContain('attribute quantity : Integer = 2;');
        expect(sysml).toContain('connection : RealizedBy connect infusionPumpSystem to Infusion_Pump_Hardware;');
    });

    it('parses CycloneDX hardware BOM JSON and top-level JSON arrays', () => {
        const cdx = JSON.stringify({
            bomFormat: 'CycloneDX',
            metadata: { component: { name: 'Generator Chassis' } },
            components: [
                { name: 'Enclosure', 'bom-ref': 'ENC-01', type: 'enclosure', supplier: { name: 'MetalWorks' } },
            ],
        });
        const parsedCdx = parseHardwareBomJson(cdx);
        expect(parsedCdx.format).toBe('cyclonedx');
        expect(parsedCdx.title).toBe('Generator Chassis');
        expect(parsedCdx.items[0]).toMatchObject({ name: 'Enclosure', partNumber: 'ENC-01', kind: 'MechanicalEnclosure', supplier: 'MetalWorks' });

        const arr = JSON.stringify([{ partNumber: 'RES-10K', name: '10k Resistor', qty: 4 }]);
        const parsedArr = parseHardwareBomJson(arr, 'resistors.json');
        expect(parsedArr.title).toBe('resistors');
        expect(parsedArr.items[0]).toMatchObject({ name: '10k Resistor', partNumber: 'RES-10K', quantity: 4, kind: 'HardwareComponent' });
    });

    it('rejects invalid or unrecognized JSON', () => {
        expect(() => parseHardwareBomJson('not json')).toThrow(/not valid JSON/);
        expect(() => parseHardwareBomJson('{}')).toThrow(/Not a recognized hardware BOM JSON/);
        expect(() => parseHardwareBomJson('[]')).toThrow(/no hardware BOM items/);
    });
});
