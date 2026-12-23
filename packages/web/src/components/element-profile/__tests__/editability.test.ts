import { expect, it } from 'vitest';
import { attributeEditability, isEditable } from '../editability';

it('does not offer an attribute the writer never states', () => {
    expect(isEditable(attributeEditability('usageType'))).toBe(false);
    expect(isEditable(attributeEditability('elementPackage'))).toBe(false);
    expect(isEditable(attributeEditability('patientContact'))).toBe(true);
});
