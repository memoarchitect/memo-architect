// The name an imported record gets. On its own, so the browser can use it without Node.
import { textualName } from '@memoarchitect/tools/browser';

/**
 * The MEMO name for a source id: lowerCamelCase, a basic name (SysML-textual-bnf.kebnf:22),
 * not a reserved word. `REQ-CS-01` is `reqCs01`.
 */
export function deriveElementName(sourceId: string): string {
    const words = sourceId.split(/[^A-Za-z0-9]+/).filter(Boolean);
    let name = words
        .map((w, i) => {
            const lower = w.toLowerCase();
            return i === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join('');
    if (name === '') name = 'imported';
    if (/^[0-9]/.test(name)) name = `item${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    // Only a reserved word needs quotes here.
    if (textualName(name) !== name) name = `${name}Record`;
    return name;
}
