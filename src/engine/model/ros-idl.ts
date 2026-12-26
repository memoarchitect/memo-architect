/**
 * OMG IDL and ROS 2 `.msg` parser and SysML v2 emitter/exporter.
 *
 * Bridges ROS 2 / PlotJuggler message definitions (`.idl` and `.msg`) with
 * MEMO's `RosMessage` / `DataItem` SysML v2 ontology elements.
 */

export interface RosFieldSpec {
    name: string;
    rawType: string;
    sysmlType: string;
    isArray: boolean;
    arrayLength?: number;
    defaultValue?: string;
    doc?: string;
}

export interface RosMessageSpec {
    name: string;
    rosTypeName: string;
    doc?: string;
    fields: RosFieldSpec[];
}

export interface ParsedRosSchema {
    format: 'idl' | 'msg';
    packageName: string;
    messages: RosMessageSpec[];
}

const PRIMITIVE_TO_SYSML: Record<string, string> = {
    bool: 'Boolean',
    boolean: 'Boolean',
    byte: 'Integer',
    octet: 'Integer',
    char: 'String',
    wchar: 'String',
    int8: 'Integer',
    uint8: 'Integer',
    int16: 'Integer',
    uint16: 'Integer',
    short: 'Integer',
    'unsigned short': 'Integer',
    int32: 'Integer',
    uint32: 'Integer',
    long: 'Integer',
    'unsigned long': 'Integer',
    int64: 'Integer',
    uint64: 'Integer',
    'long long': 'Integer',
    'unsigned long long': 'Integer',
    float32: 'Real',
    float64: 'Real',
    float: 'Real',
    double: 'Real',
    string: 'String',
    wstring: 'String',
};

const SYSML_TO_IDL: Record<string, string> = {
    Boolean: 'boolean',
    Integer: 'int32',
    Natural: 'uint32',
    Real: 'double',
    String: 'string',
};

const SYSML_TO_MSG: Record<string, string> = {
    Boolean: 'bool',
    Integer: 'int32',
    Natural: 'uint32',
    Real: 'float64',
    String: 'string',
};

function mapTypeToSysml(raw: string): string {
    const clean = raw.trim().replace(/^::/, '').replace(/::/g, '/');
    const lower = clean.toLowerCase();
    if (PRIMITIVE_TO_SYSML[lower]) return PRIMITIVE_TO_SYSML[lower];
    const base = clean.includes('/') ? clean.split('/').pop()! : clean;
    if (PRIMITIVE_TO_SYSML[base.toLowerCase()]) return PRIMITIVE_TO_SYSML[base.toLowerCase()];
    return base.replace(/[^a-zA-Z0-9_]/g, '_');
}

export function parseRosMsg(source: string, messageName: string, packageName = 'custom_msgs'): ParsedRosSchema {
    const fields: RosFieldSpec[] = [];
    let pendingDoc: string[] = [];

    for (const rawLine of source.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) {
            pendingDoc = [];
            continue;
        }
        if (line.startsWith('#')) {
            pendingDoc.push(line.replace(/^#+\s*/, ''));
            continue;
        }
        // Split inline comment
        const [codePart, inlineComment] = line.split('#', 2);
        const trimmed = codePart.trim();
        if (!trimmed || trimmed.includes('=')) {
            // Skip constants (e.g. uint8 MODE_IDLE=0)
            pendingDoc = [];
            continue;
        }
        const match = trimmed.match(/^([A-Za-z0-9_\/:]+)(?:\[(\d*)\])?\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(.+))?$/);
        if (!match) continue;
        const [, baseType, arrayLen, name, defaultValue] = match;
        const isArray = trimmed.includes('[');
        const doc = inlineComment?.trim() || (pendingDoc.length > 0 ? pendingDoc.join(' ') : undefined);
        pendingDoc = [];
        fields.push({
            name,
            rawType: isArray ? `${baseType}[${arrayLen ?? ''}]` : baseType,
            sysmlType: mapTypeToSysml(baseType),
            isArray,
            ...(arrayLen ? { arrayLength: Number(arrayLen) } : {}),
            ...(defaultValue ? { defaultValue: defaultValue.trim() } : {}),
            ...(doc ? { doc } : {}),
        });
    }

    return {
        format: 'msg',
        packageName,
        messages: [
            {
                name: messageName,
                rosTypeName: `${packageName}/msg/${messageName}`,
                fields,
            },
        ],
    };
}

export function parseOmgIdl(source: string, fallbackPackage = 'custom_msgs'): ParsedRosSchema {
    const moduleNames: string[] = [];
    const messages: RosMessageSpec[] = [];
    const moduleRegex = /module\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g;
    let m: RegExpExecArray | null;
    while ((m = moduleRegex.exec(source)) !== null) {
        if (m[1] !== 'msg' && m[1] !== 'srv' && m[1] !== 'action') {
            moduleNames.push(m[1]);
        }
    }
    const packageName = moduleNames[0] ?? fallbackPackage;

    const structRegex = /struct\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([\s\S]*?)\}\s*;/g;
    while ((m = structRegex.exec(source)) !== null) {
        const structName = m[1];
        const body = m[2];
        const fields: RosFieldSpec[] = [];

        for (const rawLine of body.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*') || line.startsWith('@')) {
                continue;
            }
            const [stmtPart, commentPart] = line.split('//', 2);
            const stmt = stmtPart.trim().replace(/;$/, '').trim();
            if (!stmt) continue;

            // Handle sequence<T> name or sequence<T, N> name
            const seqMatch = stmt.match(/^sequence\s*<\s*([^,>]+?)(?:\s*,\s*(\d+))?\s*>\s+([A-Za-z_][A-Za-z0-9_]*)$/);
            if (seqMatch) {
                const [, innerType, bound, fieldName] = seqMatch;
                fields.push({
                    name: fieldName,
                    rawType: `sequence<${innerType.trim()}${bound ? `, ${bound}` : ''}>`,
                    sysmlType: mapTypeToSysml(innerType),
                    isArray: true,
                    ...(bound ? { arrayLength: Number(bound) } : {}),
                    ...(commentPart?.trim() ? { doc: commentPart.trim() } : {}),
                });
                continue;
            }

            // Handle fixed array or scalar: unsigned long field[4] or double value
            const fieldMatch = stmt.match(/^((?:unsigned\s+)?(?:long\s+long|[A-Za-z0-9_:]+))\s+([A-Za-z_][A-Za-z0-9_]*)(?:\[(\d+)\])?$/);
            if (fieldMatch) {
                const [, rawType, fieldName, arrLen] = fieldMatch;
                fields.push({
                    name: fieldName,
                    rawType: arrLen ? `${rawType}[${arrLen}]` : rawType,
                    sysmlType: mapTypeToSysml(rawType),
                    isArray: Boolean(arrLen),
                    ...(arrLen ? { arrayLength: Number(arrLen) } : {}),
                    ...(commentPart?.trim() ? { doc: commentPart.trim() } : {}),
                });
            }
        }

        messages.push({
            name: structName,
            rosTypeName: `${packageName}/msg/${structName}`,
            fields,
        });
    }

    return { format: 'idl', packageName, messages };
}

export function parseRosIdl(
    source: string,
    options?: { format?: 'auto' | 'idl' | 'msg'; messageName?: string; packageName?: string },
): ParsedRosSchema {
    const format = options?.format ?? 'auto';
    const isIdl = format === 'idl' || (format === 'auto' && /\bstruct\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/.test(source));
    if (isIdl) {
        return parseOmgIdl(source, options?.packageName ?? 'custom_msgs');
    }
    return parseRosMsg(source, options?.messageName ?? 'CustomMessage', options?.packageName ?? 'custom_msgs');
}

export function emitRosMessagesSysml(
    parsed: ParsedRosSchema,
    options?: { sysmlPackageName?: string; importMiddleware?: boolean },
): string {
    const pkg = options?.sysmlPackageName ?? `${parsed.packageName}_ros_messages`;
    const lines: string[] = [
        `package ${pkg} {`,
        `    private import ScalarValues::*;`,
    ];
    if (options?.importMiddleware !== false) {
        lines.push(`    private import memo_middleware_ros::*;`);
    }
    lines.push('');

    for (const msg of parsed.messages) {
        lines.push(`    item def ${msg.name} specializes RosMessage {`);
        lines.push(`        attribute :>> rosTypeName = "${msg.rosTypeName}";`);
        for (const field of msg.fields) {
            const mult = field.isArray
                ? (field.arrayLength !== undefined ? `[0..${field.arrayLength}]` : '[0..*]')
                : '';
            const docComment = field.doc ? ` // ${field.doc}` : '';
            lines.push(`        attribute ${field.name} : ${field.sysmlType}${mult};${docComment}`);
        }
        lines.push(`    }`);
        lines.push('');
    }
    lines.push('}');
    return lines.join('\n') + '\n';
}

export function exportRosMessageToIdl(msg: RosMessageSpec, packageName = 'custom_msgs'): string {
    const lines: string[] = [
        `module ${packageName} {`,
        `  module msg {`,
        `    struct ${msg.name} {`,
    ];
    for (const field of msg.fields) {
        const idlType = SYSML_TO_IDL[field.sysmlType] ?? field.sysmlType;
        const decl = field.isArray
            ? (field.arrayLength !== undefined ? `sequence<${idlType}, ${field.arrayLength}> ${field.name};` : `sequence<${idlType}> ${field.name};`)
            : `${idlType} ${field.name};`;
        lines.push(`      ${decl}`);
    }
    lines.push(`    };`, `  };`, `};`);
    return lines.join('\n') + '\n';
}

export function exportRosMessageToMsg(msg: RosMessageSpec): string {
    const lines: string[] = [];
    for (const field of msg.fields) {
        const msgType = SYSML_TO_MSG[field.sysmlType] ?? field.sysmlType;
        const suffix = field.isArray ? `[${field.arrayLength ?? ''}]` : '';
        lines.push(`${msgType}${suffix} ${field.name}`);
    }
    return lines.join('\n') + '\n';
}
