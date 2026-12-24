// Tables as CSV: Excel, Numbers and LibreOffice all open it directly.

function quote(value: string | number): string {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The rows as one CSV file. The BOM makes Excel reliably recognize UTF-8 names on all supported hosts; a file for a program goes without. */
export function csvText(rows: readonly (readonly (string | number)[])[], { bom = true } = {}): string {
    return `${bom ? '\uFEFF' : ''}${rows.map(row => row.map(quote).join(',')).join('\r\n')}\r\n`;
}

/** Start the download of a CSV file in the browser. */
export function downloadCsv(text: string, filename: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}
