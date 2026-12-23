// The public page of a security identifier. A link is only followed when it is clicked: nothing here fetches one.

export function identifierUrl(identifier: string | undefined): string | undefined {
    const id = identifier?.trim().toUpperCase() ?? '';
    if (/^CVE-\d{4}-\d+$/.test(id)) return `https://www.cve.org/CVERecord?id=${id}`;
    const numbered = /^(CWE|CAPEC)-(\d+)$/.exec(id);
    if (numbered) return `https://${numbered[1].toLowerCase()}.mitre.org/data/definitions/${numbered[2]}.html`;
    const technique = /^(T\d{4})(?:\.(\d{3}))?$/.exec(id);
    if (technique) return `https://attack.mitre.org/techniques/${technique[1]}/${technique[2] ? `${technique[2]}/` : ''}`;
    return undefined;
}
