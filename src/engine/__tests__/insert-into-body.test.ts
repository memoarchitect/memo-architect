import { describe, expect, it } from 'vitest';
import { insertIntoBody } from '../server/package-source.js';

describe('insertIntoBody', () => {
    it('expands a one-line body cleanly without mixed indentation or column-0 closing brace', () => {
        const source = 'package p {\n    part def ControllerTemplate specializes LogicalComponent { part worker : SoftwareComponent; }\n}\n';
        const start = source.indexOf('part def');
        const bodyStart = source.indexOf('{', start) + 1;
        const bodyEnd = source.indexOf('}', bodyStart);
        const updated = insertIntoBody(
            source,
            { qualifiedName: 'p::ControllerTemplate', name: 'ControllerTemplate', isPackage: false, start, end: bodyEnd + 1, bodyStart, bodyEnd },
            'allocate fn to worker;',
        );
        expect(updated).toBe(
            'package p {\n'
            + '    part def ControllerTemplate specializes LogicalComponent {\n'
            + '        part worker : SoftwareComponent;\n'
            + '        allocate fn to worker;\n'
            + '    }\n'
            + '}\n',
        );
    });
});
