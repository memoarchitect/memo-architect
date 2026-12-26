// Tables as CSV text and back (RFC 4180): Excel, Numbers and LibreOffice all open it directly.

const quote = (value: string | number): string => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The rows as one CSV file. The BOM makes Excel reliably recognize UTF-8 names on all supported hosts; a file for a program goes without. */
export function csvText(rows: readonly (readonly (string | number)[])[], { bom = true } = {}): string {
    return `${bom ? '\uFEFF' : ''}${rows.map(row => row.map(quote).join(',')).join('\r\n')}\r\n`;
}

/** The lines of a CSV file that hold anything. A quoted field can hold commas, quotes and line breaks. Cells pasted from a spreadsheet are separated by tabs. */
export function parseCsvText(text: string, separator = ','): string[][] {
    const lines: string[][] = [];
    let line: string[] = [], field = '', quoted = false;
    const endLine = () => { line.push(field.trim()); field = ''; if (line.length > 1 || line[0]) lines.push(line); line = []; };
    for (let at = 0; at < text.length; at++) {
        const char = text[at];
        if (quoted) {
            if (char !== '"') field += char;
            else if (text[at + 1] === '"') { field += '"'; at++; }
            else quoted = false;
        } else if (char === '"') quoted = true;
        else if (char === separator) { line.push(field.trim()); field = ''; }
        else if (char === '\n' || char === '\r') { if (char === '\r' && text[at + 1] === '\n') at++; endLine(); }
        else field += char;
    }
    if (quoted) throw new Error('A quoted field in the CSV file is never closed.');
    endLine();
    return lines;
}
