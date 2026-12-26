// ─── CycloneDX SBOM parser and SysML v2 emitter ──────────────────────────────
//
// Parses CycloneDX JSON (1.4 / 1.5 / 1.6) into MEMO SoftwareBillOfMaterials +
// SBOMEntry records and emits valid SysML v2. Distinct from IEC 62304 SOUP
// (which tracks direct third-party dependencies with anomaly/risk evaluation).
// ─────────────────────────────────────────────────────────────────────────────

export interface ParsedSbomEntry {
    componentName: string;
    version: string;
    supplier: string;
    licenseExpression: string;
    packageUrl: string;
    checksum: string;
    bomReference: string;
}

export interface ParsedCycloneDxSbom {
    title: string;
    specVersion: string;
    generationTool: string;
    generatedOn: string;
    entries: ParsedSbomEntry[];
}

interface CycloneDxHash { alg?: string; content?: string }
interface CycloneDxLicenseEntry { expression?: string; license?: { id?: string; name?: string } }
interface CycloneDxComponent {
    name?: string;
    group?: string;
    version?: string;
    supplier?: { name?: string };
    publisher?: string;
    author?: string;
    licenses?: CycloneDxLicenseEntry[];
    purl?: string;
    hashes?: CycloneDxHash[];
    'bom-ref'?: string;
}
interface CycloneDxTool { name?: string; version?: string }
interface CycloneDxDoc {
    bomFormat?: string;
    specVersion?: string;
    metadata?: {
        timestamp?: string;
        tools?: CycloneDxTool[] | { components?: CycloneDxTool[]; services?: CycloneDxTool[] };
        component?: { name?: string; version?: string };
    };
    components?: CycloneDxComponent[];
}

function extractTool(tools: NonNullable<CycloneDxDoc['metadata']>['tools']): string {
    if (!tools) return '';
    const list: CycloneDxTool[] = Array.isArray(tools) ? tools : [...(tools.components ?? []), ...(tools.services ?? [])];
    return list
        .map(t => [t.name, t.version].filter(Boolean).join(' '))
        .filter(Boolean)
        .join(', ');
}

function extractLicenses(licenses?: CycloneDxLicenseEntry[]): string {
    if (!Array.isArray(licenses)) return '';
    return licenses
        .map(item => item.expression ?? item.license?.id ?? item.license?.name ?? '')
        .map(s => s.trim())
        .filter(Boolean)
        .join(' AND ');
}

function extractChecksum(hashes?: CycloneDxHash[]): string {
    if (!Array.isArray(hashes) || hashes.length === 0) return '';
    const preferred = hashes.find(h => (h.alg ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '') === 'SHA256') ?? hashes[0];
    if (!preferred?.content) return '';
    return preferred.alg ? `${preferred.alg.toLowerCase()}:${preferred.content}` : preferred.content;
}

export function parseCycloneDxJson(raw: string, fallbackName = 'Imported SBOM'): ParsedCycloneDxSbom {
    let doc: CycloneDxDoc;
    try {
        doc = JSON.parse(raw) as CycloneDxDoc;
    } catch {
        throw new Error('The file is not valid JSON.');
    }
    if (!doc || typeof doc !== 'object') {
        throw new Error('Expected a CycloneDX JSON object.');
    }
    if (doc.bomFormat && doc.bomFormat !== 'CycloneDX') {
        throw new Error(`Unsupported bomFormat "${doc.bomFormat}". Expected "CycloneDX".`);
    }
    if (!doc.bomFormat && !Array.isArray(doc.components)) {
        throw new Error('Not a CycloneDX SBOM: missing "bomFormat": "CycloneDX" and "components".');
    }

    const rootComp = doc.metadata?.component;
    const title = rootComp?.name
        ? `${rootComp.name}${rootComp.version ? ` ${rootComp.version}` : ''} SBOM`
        : fallbackName.replace(/\.(cdx\.)?json$/i, '') || 'Imported SBOM';

    const entries: ParsedSbomEntry[] = (doc.components ?? [])
        .filter(c => c && typeof c.name === 'string' && c.name.trim().length > 0)
        .map(c => {
            const fullName = c.group ? `${c.group}/${c.name}` : c.name!;
            return {
                componentName: fullName.trim(),
                version: (c.version ?? '').trim(),
                supplier: (c.supplier?.name ?? c.publisher ?? c.author ?? '').trim(),
                licenseExpression: extractLicenses(c.licenses),
                packageUrl: (c.purl ?? '').trim(),
                checksum: extractChecksum(c.hashes),
                bomReference: (c['bom-ref'] ?? c.purl ?? `${fullName}@${c.version ?? 'unversioned'}`).trim(),
            };
        });

    return {
        title,
        specVersion: (doc.specVersion ?? '1.5').trim(),
        generationTool: extractTool(doc.metadata?.tools),
        generatedOn: (doc.metadata?.timestamp ?? new Date().toISOString().slice(0, 10)).trim(),
        entries,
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

export function generateSbomSysml(
    parsed: ParsedCycloneDxSbom,
    system?: { id: string; name: string },
): { fileName: string; packageName: string; sysml: string } {
    const slug = toIdentifier(system ? `${system.name}_${parsed.title}` : parsed.title, 'imported_sbom').toLowerCase();
    const packageName = `sbom_${slug}`;
    const billId = toIdentifier(parsed.title, 'importedSbom');
    const fileName = `${packageName}.sysml`;

    const usedNames = new Set<string>();
    const uniqueId = (base: string, idx: number) => {
        let candidate = toIdentifier(base, `entry_${idx + 1}`);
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

    const lines: string[] = [
        `package ${packageName} {`,
        `    private import memo::*;`,
        ``,
        `    part ${billId} : SoftwareBillOfMaterials {`,
        `        @MemoIdentity { :>> label = "${escapeString(parsed.title)}"; }`,
        `        attribute :>> sbomFormat = SbomFormatKind::cycloneDx;`,
        `        attribute :>> specVersion = "${escapeString(parsed.specVersion)}";`,
        ...(parsed.generationTool ? [`        attribute :>> generationTool = "${escapeString(parsed.generationTool)}";`] : []),
        ...(parsed.generatedOn ? [`        attribute :>> generatedOn = "${escapeString(parsed.generatedOn)}";`] : []),
    ];

    parsed.entries.forEach((entry, idx) => {
        const entryId = uniqueId(`${entry.componentName}_${entry.version || idx + 1}`, idx);
        lines.push(`        part ${entryId} : SBOMEntry {`);
        lines.push(`            @MemoIdentity { :>> label = "${escapeString(entry.componentName)}"; }`);
        lines.push(`            attribute :>> componentName = "${escapeString(entry.componentName)}";`);
        if (entry.version) lines.push(`            attribute :>> version = "${escapeString(entry.version)}";`);
        if (entry.supplier) lines.push(`            attribute :>> supplier = "${escapeString(entry.supplier)}";`);
        if (entry.licenseExpression) lines.push(`            attribute :>> licenseExpression = "${escapeString(entry.licenseExpression)}";`);
        if (entry.packageUrl) lines.push(`            attribute :>> packageUrl = "${escapeString(entry.packageUrl)}";`);
        if (entry.checksum) lines.push(`            attribute :>> checksum = "${escapeString(entry.checksum)}";`);
        if (entry.bomReference) lines.push(`            attribute :>> bomReference = "${escapeString(entry.bomReference)}";`);
        lines.push(`        }`);
    });

    lines.push(`    }`);
    if (system) {
        lines.push(`    #InDesignHistoryOf dependency from ${billId} to ${system.id};`);
    }
    lines.push(`}`);
    lines.push(``);

    return { fileName, packageName, sysml: lines.join('\n') };
}
