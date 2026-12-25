// ─── Hardware BOM JSON parser and SysML v2 emitter ───────────────────────────
//
// Parses hardware Bill of Materials JSON (generic ERP/PLM/ECAD JSON arrays or
// objects, as well as CycloneDX hardware BOM JSON) into MEMO HardwareAssembly /
// HardwareComponent SysML v2 declarations ready to save under `model/bom/`.
// ─────────────────────────────────────────────────────────────────────────────

export interface ParsedHardwareBomItem {
    name: string;
    partNumber: string;
    revision: string;
    supplier: string;
    quantity: number;
    kind: string;
    referenceDesignator: string;
    description: string;
    children: ParsedHardwareBomItem[];
}

export interface ParsedHardwareBom {
    title: string;
    format: 'cyclonedx' | 'json';
    items: ParsedHardwareBomItem[];
    totalCount: number;
}

const KNOWN_KINDS: Record<string, string> = {
    hardwareassembly: 'HardwareAssembly',
    assembly: 'HardwareAssembly',
    subassembly: 'PhysicalSubassembly',
    physicalsubassembly: 'PhysicalSubassembly',
    hardwaresystem: 'HardwareSystem',
    hardwaresubsystem: 'HardwareSubsystem',
    hardwarecomponent: 'HardwareComponent',
    component: 'HardwareComponent',
    electroniccomponent: 'ElectronicComponent',
    electronic: 'ElectronicComponent',
    electronics: 'ElectronicComponent',
    pcb: 'PCB',
    pcba: 'PCB',
    board: 'PCB',
    cable: 'Cable',
    harness: 'Cable',
    connector: 'Connector',
    enclosure: 'MechanicalEnclosure',
    mechanicalenclosure: 'MechanicalEnclosure',
    mechanical: 'MechanicalComponent',
    mechanicalcomponent: 'MechanicalComponent',
    processingnode: 'ProcessingNode',
    processor: 'ProcessingNode',
    cpu: 'ProcessingNode',
    mcu: 'ProcessingNode',
    memorydevice: 'MemoryDevice',
    memory: 'MemoryDevice',
    sensor: 'Sensor',
    actuator: 'Actuator',
    powersupply: 'PowerSupply',
    power: 'PowerSupply',
};

function mapKind(raw: unknown, hasChildren: boolean): string {
    if (typeof raw === 'string' && raw.trim()) {
        const key = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (KNOWN_KINDS[key]) return KNOWN_KINDS[key];
    }
    return hasChildren ? 'HardwareAssembly' : 'HardwareComponent';
}

function pickString(obj: Record<string, unknown>, keys: readonly string[]): string {
    for (const key of keys) {
        const val = obj[key];
        if (typeof val === 'string' && val.trim()) return val.trim();
        if (typeof val === 'number' && Number.isFinite(val)) return String(val);
        if (val && typeof val === 'object' && 'name' in (val as Record<string, unknown>)) {
            const nested = (val as Record<string, unknown>).name;
            if (typeof nested === 'string' && nested.trim()) return nested.trim();
        }
    }
    return '';
}

function pickQuantity(obj: Record<string, unknown>): number {
    for (const key of ['quantity', 'qty', 'count', 'amount']) {
        const val = obj[key];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val);
        if (typeof val === 'string' && val.trim()) {
            const parsed = Number(val.trim());
            if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
        }
    }
    // CycloneDX properties fallback: [{ name: "quantity", value: "2" }]
    if (Array.isArray(obj.properties)) {
        for (const prop of obj.properties) {
            if (prop && typeof prop === 'object') {
                const p = prop as Record<string, unknown>;
                if (typeof p.name === 'string' && /^(qty|quantity)$/i.test(p.name.trim())) {
                    const parsed = Number(String(p.value ?? '').trim());
                    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
                }
            }
        }
    }
    return 1;
}

function parseItems(rawList: unknown[]): ParsedHardwareBomItem[] {
    const out: ParsedHardwareBomItem[] = [];
    for (const entry of rawList) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const obj = entry as Record<string, unknown>;
        const rawChildren = Array.isArray(obj.children) ? obj.children
            : Array.isArray(obj.parts) ? obj.parts
            : Array.isArray(obj.items) ? obj.items
            : Array.isArray(obj.components) ? obj.components
            : [];
        const children = parseItems(rawChildren);
        const name = pickString(obj, ['name', 'partName', 'part_name', 'title', 'label', 'componentName'])
            || pickString(obj, ['partNumber', 'part_number', 'pn', 'mpn', 'sku', 'id']);
        if (!name) continue;
        out.push({
            name,
            partNumber: pickString(obj, ['partNumber', 'part_number', 'pn', 'mpn', 'manufacturerPartNumber', 'sku', 'bom-ref']),
            revision: pickString(obj, ['revision', 'rev', 'version']),
            supplier: pickString(obj, ['supplier', 'manufacturer', 'vendor', 'publisher']),
            quantity: pickQuantity(obj),
            kind: mapKind(obj.kind ?? obj.category ?? obj.type, children.length > 0),
            referenceDesignator: pickString(obj, ['referenceDesignator', 'reference_designator', 'designator', 'refdes', 'refDes']),
            description: pickString(obj, ['description', 'doc', 'notes', 'summary']),
            children,
        });
    }
    return out;
}

function countItems(items: readonly ParsedHardwareBomItem[]): number {
    return items.reduce((sum, item) => sum + 1 + countItems(item.children), 0);
}

/** Flatten nested BOM items for table preview with parent context. */
export interface FlatHardwareBomItem extends ParsedHardwareBomItem {
    path: string;
    parentName: string;
    depth: number;
}

export function flattenHardwareBom(items: readonly ParsedHardwareBomItem[], parentName = '', depth = 0): FlatHardwareBomItem[] {
    const out: FlatHardwareBomItem[] = [];
    items.forEach((item, idx) => {
        const path = parentName ? `${parentName}/${item.name}#${idx}` : `${item.name}#${idx}`;
        out.push({ ...item, path, parentName, depth });
        if (item.children.length > 0) {
            out.push(...flattenHardwareBom(item.children, item.name, depth + 1));
        }
    });
    return out;
}

export function parseHardwareBomJson(raw: string, fallbackName = 'Imported BOM'): ParsedHardwareBom {
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        throw new Error('The selected file is not valid JSON.');
    }

    const cleanFallback = fallbackName.replace(/\.(bom|cdx)?\.json$/i, '').replace(/\.json$/i, '') || 'Imported BOM';

    if (Array.isArray(data)) {
        const items = parseItems(data);
        if (items.length === 0) throw new Error('JSON array contains no hardware BOM items (expected objects with "name" or "partNumber").');
        return { title: cleanFallback, format: 'json', items, totalCount: countItems(items) };
    }

    if (!data || typeof data !== 'object') {
        throw new Error('Expected a hardware BOM JSON object or array.');
    }

    const obj = data as Record<string, unknown>;
    const isCycloneDx = obj.bomFormat === 'CycloneDX';
    const rawList = Array.isArray(obj.items) ? obj.items
        : Array.isArray(obj.parts) ? obj.parts
        : Array.isArray(obj.bom) ? obj.bom
        : Array.isArray(obj.components) ? obj.components
        : null;

    if (!rawList) {
        throw new Error('Not a recognized hardware BOM JSON: expected an array or an object with "items", "parts", "bom", or "components".');
    }

    const items = parseItems(rawList);
    if (items.length === 0) {
        throw new Error('No hardware parts found in the selected JSON file.');
    }

    const meta = (obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : undefined) as Record<string, unknown> | undefined;
    const metaComp = (meta?.component && typeof meta.component === 'object' ? meta.component : undefined) as Record<string, unknown> | undefined;
    const title = pickString(obj, ['title', 'name', 'assembly', 'product'])
        || (metaComp ? pickString(metaComp, ['name', 'title']) : '')
        || cleanFallback;

    return {
        title,
        format: isCycloneDx ? 'cyclonedx' : 'json',
        items,
        totalCount: countItems(items),
    };
}

function toIdentifier(raw: string, fallback: string): string {
    const cleaned = raw.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!cleaned) return fallback;
    return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function escapeString(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function escapeDoc(value: string): string {
    return value.replace(/\*\//g, '* /').replace(/\r?\n/g, ' ').trim();
}

export function generateHardwareBomSysml(
    parsed: ParsedHardwareBom,
    system?: { id: string; name: string },
): { fileName: string; packageName: string; sysml: string } {
    const slug = toIdentifier(system ? `${system.name}_${parsed.title}` : parsed.title, 'imported_bom').toLowerCase();
    const packageName = `bom_${slug}`;
    const rootId = toIdentifier(parsed.title, 'importedBom');
    const fileName = `${packageName}.sysml`;

    const lines: string[] = [
        `package ${packageName} {`,
        `    private import memo::*;`,
        `    private import ScalarValues::*;`,
        ``,
        `    part ${rootId} : HardwareAssembly {`,
        `        @MemoIdentity { :>> label = "${escapeString(parsed.title)}"; }`,
    ];

    const emitItems = (items: readonly ParsedHardwareBomItem[], indent: string) => {
        const usedNames = new Set<string>();
        const uniqueId = (base: string, idx: number) => {
            const candidate = toIdentifier(base, `part_${idx + 1}`);
            if (!usedNames.has(candidate)) {
                usedNames.add(candidate);
                return candidate;
            }
            let n = 2;
            while (usedNames.has(`${candidate}_${n}`)) n++;
            const next = `${candidate}_${n}`;
            usedNames.add(next);
            return next;
        };

        items.forEach((item, idx) => {
            const partId = uniqueId(item.referenceDesignator ? `${item.referenceDesignator}_${item.name}` : item.name, idx);
            lines.push(`${indent}part ${partId} : ${item.kind} {`);
            lines.push(`${indent}    @MemoIdentity { :>> label = "${escapeString(item.name)}"; }`);
            if (item.description) lines.push(`${indent}    doc /* ${escapeDoc(item.description)} */`);
            if (item.partNumber) lines.push(`${indent}    attribute :>> partNumber = "${escapeString(item.partNumber)}";`);
            if (item.revision) lines.push(`${indent}    attribute :>> revision = "${escapeString(item.revision)}";`);
            if (item.supplier) lines.push(`${indent}    attribute supplier : String = "${escapeString(item.supplier)}";`);
            if (item.quantity > 1) lines.push(`${indent}    attribute quantity : Integer = ${item.quantity};`);
            if (item.referenceDesignator) lines.push(`${indent}    attribute referenceDesignator : String = "${escapeString(item.referenceDesignator)}";`);
            if (item.children.length > 0) emitItems(item.children, `${indent}    `);
            lines.push(`${indent}}`);
        });
    };

    emitItems(parsed.items, '        ');
    lines.push(`    }`);
    if (system) {
        lines.push(`    connection : RealizedBy connect ${system.id} to ${rootId};`);
    }
    lines.push(`}`);
    lines.push(``);

    return { fileName, packageName, sysml: lines.join('\n') };
}
