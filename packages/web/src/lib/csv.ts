// Tables as CSV: Excel, Numbers and LibreOffice all open it directly.

function csvCell(value: unknown): string {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Serialize a header row and data rows as RFC-4180 CSV text. */
export function csvText(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
    const lines = [headers.map(csvCell).join(',')];
    for (const row of rows) lines.push(row.map(csvCell).join(','));
    return `${lines.join('\r\n')}\r\n`;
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
