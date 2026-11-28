// ─── Choosing an enum attribute's value ──────────────────────────────────────
//
// An enum attribute is written fully qualified (`UIElementFormKind::panel`), so its value names the enum. Offering
// that enum's literals instead of free text keeps an edit from writing a literal the enum does not have, which the
// compiler then refuses as invalid SysML. The literals come from the model's enumerations, never from a list here.

import { enumLiteralValue, type MemoModelDTO } from '@memoarchitect/tools/browser';

/**
 * The values an attribute may take when its current value is a literal of a known enum, each fully qualified and a
 * keyword literal quoted (`NeedKind::'stakeholder'`), as the source must write it.
 */
export function enumChoices(value: string, enumerations: MemoModelDTO['enumerations']): string[] | null {
    const name = /^([A-Za-z_]\w*)::/.exec(value.trim())?.[1];
    if (!name) return null;
    const enumeration = enumerations?.find(entry => entry.name === name);
    if (!enumeration || enumeration.literals.length === 0) return null;
    return enumeration.literals.map(literal => enumLiteralValue(enumeration.name, literal));
}
