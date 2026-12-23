// ─── One attribute, entered the way its type says ────────────────────────────
//
// The input for an attribute is chosen from the ontology's schema for it
// (`KindAttributeDTO`), never from its name: an enumeration is a pick list
// written fully qualified (`SeverityKind::critical`, a keyword literal quoted),
// a Boolean is Yes / No / not stated, a quantity is a number and a unit
// (`100 [milli*s]`) whose units are the library's units of the same dimension,
// a number is a number, anything else is text. Used by the element page and the
// properties panel alike, so a value is entered one way everywhere. An
// enumeration attribute that holds several values is a set of check boxes.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from 'react';
import { enumLiteralOf, enumLiteralValue, type KindAttributeDTO, type MemoModelDTO, type UnitTableDTO } from '@engine/browser';
import { COLOR, FONT } from '../../styles/tokens';

const QUANTITY = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*\[([^\]]+)\]\s*$/;

const control = { width: '100%', minWidth: 0, fontSize: FONT.sm, padding: '4px 6px', border: `1px solid ${COLOR.border}`, borderRadius: 6, background: COLOR.surface, color: COLOR.primary } as const;

const STORAGE_UNITS = new Set(['B', 'byte', 'bit', 'o', 'octet']);

/** The units a quantity may be written in: every unit of the library with the attribute's dimension, by symbol. */
export function unitsFor(attribute: KindAttributeDTO, unitTable: UnitTableDTO | undefined): string[] {
    const powers = attribute.quantity?.powers;
    if (!powers || !unitTable) return attribute.quantity ? [attribute.quantity.unit] : [];
    const same = (other: Record<string, number>) => {
        const keys = new Set([...Object.keys(powers), ...Object.keys(other)]);
        return [...keys].every(key => (powers[key] ?? 0) === (other[key] ?? 0));
    };
    const symbols = unitTable.symbols?.units ?? {};
    const names = Object.entries(unitTable.units).filter(([, unit]) => !unit.offset && same(unit.powers)).map(([name]) => symbols[name] ?? name);
    const reference = attribute.quantity!.unit;
    // The reference unit first, then its common decimal multiples as the examples write them, then the rest.
    // Storage is counted in whole bytes or bits, so its multiples only go up.
    const multiples = STORAGE_UNITS.has(reference.replace(/^.*\*/, '')) ? ['kilo', 'mega', 'giga'] : ['milli', 'micro', 'kilo'];
    const prefixed = multiples.filter(prefix => unitTable.prefixes[prefix] !== undefined).map(prefix => `${prefix}*${reference}`);
    return [...new Set([reference, ...prefixed, ...names])];
}

export function AttributeField({ name, attribute, value, onChange, enumerations, unitTable, disabled, label }: {
    name: string;
    /** The ontology's schema for it; absent for a value the element states that its kind does not declare. */
    attribute?: KindAttributeDTO;
    value: string;
    /** The new value as SysML writes it; `''` leaves the attribute unstated. */
    onChange: (next: string) => void;
    enumerations: MemoModelDTO['enumerations'];
    unitTable?: UnitTableDTO;
    disabled?: boolean;
    label?: string;
}) {
    const aria = label ?? name;
    const enumeration = useMemo(() => attribute?.valueKind === 'enum'
        ? enumerations?.find(entry => entry.name === attribute.type?.split('::').pop()) : undefined, [attribute, enumerations]);

    const upper = attribute?.multiplicity?.upper;
    if (attribute?.valueKind === 'enum' && enumeration && (upper === null || (upper ?? 1) > 1)) {
        const chosen = value.replace(/^\s*\(|\)\s*$/g, '').split(',').map(item => enumLiteralOf(item.trim())).filter((literal): literal is string => !!literal);
        const write = (literals: string[]) => {
            const written = enumeration.literals.filter(literal => literals.includes(literal)).map(literal => enumLiteralValue(enumeration.name, literal));
            onChange(written.length > 1 ? `(${written.join(', ')})` : written[0] ?? '');
        };
        return <span role="group" aria-label={aria} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: FONT.sm }}>
            {enumeration.literals.map(literal => <label key={literal} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                <input type="checkbox" disabled={disabled} checked={chosen.includes(literal)}
                    onChange={event => write(event.target.checked ? [...chosen, literal] : chosen.filter(other => other !== literal))} />
                {literal}
            </label>)}
        </span>;
    }
    if (attribute?.valueKind === 'enum' && enumeration) {
        const current = enumLiteralOf(value);
        return <select aria-label={aria} disabled={disabled} style={control}
            value={current !== undefined && enumeration.literals.includes(current) ? enumLiteralValue(enumeration.name, current) : value ? '__other' : ''}
            onChange={event => onChange(event.target.value)}>
            <option value="">not set</option>
            {value && (current === undefined || !enumeration.literals.includes(current)) && <option value="__other" disabled>{value}</option>}
            {enumeration.literals.map(literal => <option key={literal} value={enumLiteralValue(enumeration.name, literal)}>{literal}</option>)}
        </select>;
    }
    if (attribute?.valueKind === 'boolean') {
        return <select aria-label={aria} disabled={disabled} style={control} value={value === 'true' || value === 'false' ? value : ''}
            onChange={event => onChange(event.target.value)}>
            <option value="">not stated</option><option value="true">Yes</option><option value="false">No</option>
        </select>;
    }
    if (attribute?.valueKind === 'quantity') {
        const match = QUANTITY.exec(value);
        const number = match?.[1] ?? '';
        const unit = match?.[2] ?? attribute.quantity?.unit ?? '';
        const units = unitsFor(attribute, unitTable);
        const listId = `units-${name}`;
        const write = (n: string, u: string) => onChange(n.trim() === '' ? '' : `${n.trim()} [${u.trim() || attribute.quantity?.unit || ''}]`);
        return <span style={{ display: 'flex', gap: 6 }}>
            <input aria-label={aria} type="number" step="any" disabled={disabled} style={{ ...control, flex: 2 }} value={number} placeholder="number"
                onChange={event => write(event.target.value, unit)} />
            <input aria-label={`${aria} unit`} disabled={disabled} style={{ ...control, flex: 1 }} value={unit} list={listId}
                onChange={event => write(number, event.target.value)} />
            <datalist id={listId}>{units.map(option => <option key={option} value={option} />)}</datalist>
        </span>;
    }
    if (attribute?.valueKind === 'integer' || attribute?.valueKind === 'real') {
        return <input aria-label={aria} type="number" step={attribute.valueKind === 'integer' ? 1 : 'any'} disabled={disabled} style={control}
            value={value} onChange={event => onChange(event.target.value)} />;
    }
    return <input aria-label={aria} disabled={disabled} style={control} value={value} placeholder="not set" onChange={event => onChange(event.target.value)} />;
}
