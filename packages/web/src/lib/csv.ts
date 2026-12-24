// Tables as CSV: Excel, Numbers and LibreOffice all open it directly.

export { csvText } from '@engine/browser';

/** Start the download of a CSV file in the browser. */
export function downloadCsv(text: string, filename: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}
