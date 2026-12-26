// The constraints SPECTRA's CSV volume states for its tables, as a check: there is no public tool to read a file with.
// It shows that the tables agree with each other. That they agree with the model is for the tests to compare.

import type { SpectraTable, SpectraTableName } from './spectra.js';

/** Every broken constraint, by table. Empty when the tables hold together. */
export function spectraProblems(tables: readonly SpectraTable[]): { table: string; text: string }[] {
    const broken: { table: string; text: string }[] = [];
    const rows = (name: SpectraTableName) => tables.find(table => table.name === name)?.rows ?? [];
    const names = (...of: SpectraTableName[]) => of.flatMap(name => rows(name).map(row => row.Name));
    const parts = (value: string | undefined) => (value ?? '').split(';').map(item => item.trim()).filter(Boolean);
    for (const { name, columns, rows: own } of tables) {
        if (columns.includes('Name')) {
            const seen = own.map(row => row.Name.toLowerCase());
            for (const value of seen) if (!value || seen.filter(other => other === value).length > 1) broken.push({ table: name, text: `the name "${value}" is not unique` });
        }
        for (const row of own) for (const column of Object.keys(row)) if (!columns.includes(column)) broken.push({ table: name, text: `no column ${column}` });
    }
    const refer = (name: SpectraTableName, column: string, ...targets: SpectraTableName[]) => {
        const known = names(...targets);
        for (const row of rows(name)) for (const value of parts(row[column])) {
            const count = known.filter(other => other === value).length;
            if (count !== 1) broken.push({ table: name, text: `${column}: "${value}" matches ${count} rows` });
        }
    };
    refer('Units', 'Section', 'Sections'); refer('Units', 'Subsystem', 'Subsystems'); refer('Units', 'Parent', 'Units');
    refer('Assemblies', 'Nodes unique', 'Units', 'Assemblies'); refer('Assemblies', 'Nodes shared', 'Units', 'Assemblies');
    refer('Artifacts', 'Unit', 'Units'); refer('Artifacts', 'Supplier', 'Agents');
    refer('Datastores', 'Unit', 'Units'); refer('Datastores', 'Datatype', 'Datatypes');
    refer('Channels', 'Units', 'Units');
    for (const column of ['From', 'To']) refer('Exchanges', column, 'Units');
    refer('Exchanges', 'Datatype', 'Datatypes'); refer('Exchanges', 'Channel', 'Channels');
    refer('Functions', 'Parent', 'Functions'); refer('Attackers', 'Accesses', 'Units');

    const internal = new Map(rows('Units').map(row => [row.Name, row.isInternal === 'true']));
    const flag = (name: SpectraTableName, row: Record<string, string>, column: string, value: boolean) => {
        if ((row[column] === 'true') !== value) broken.push({ table: name, text: `${column}: "${row.Name ?? `${row.From} to ${row.To}`}" should be ${value}` });
    };
    const exchanges = rows('Exchanges');
    for (const row of exchanges) {
        const from = internal.get(row.From)!, to = internal.get(row.To)!;
        flag('Exchanges', row, 'isInternal', from && to); flag('Exchanges', row, 'isBoundary', from !== to); flag('Exchanges', row, 'isInput', !from && to);
    }
    for (const row of rows('Channels')) flag('Channels', row, 'isBoundary', new Set(parts(row.Units).map(unit => internal.get(unit))).size > 1);
    for (const row of rows('Datatypes')) {
        const of = exchanges.filter(exchange => exchange.Datatype === row.Name);
        flag('Datatypes', row, 'isInput', of.some(exchange => exchange.isInput === 'true'));
        flag('Datatypes', row, 'isOutput', of.some(exchange => internal.get(exchange.From)! && !internal.get(exchange.To)!));
        flag('Datatypes', row, 'isStored', rows('Datastores').some(store => store.Datatype === row.Name));
    }
    for (const row of rows('Datastores')) flag('Datastores', row, 'isInternal', internal.get(row.Unit)!);
    return broken;
}
