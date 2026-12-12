// `memo-architect open`: one command that asks how to open the project.
//
// The three ways are the commands themselves, so nothing here opens anything:
//   dev        `memo-architect dev`              the workbench, editing the model
//   read-only  `memo-architect dev --read-only`  the workbench, refusing every change
//   viewer     `memo-architect view`             the companion viewer, a book of the model
// From a terminal it asks; otherwise (a script, a launch configuration) --mode
// must say which, because there is no one to ask.

export const OPEN_MODES = ['dev', 'read-only', 'viewer'] as const;
export type OpenMode = typeof OPEN_MODES[number];

const DESCRIPTIONS: Record<OpenMode, string> = {
    dev: 'Architect, to edit the model (memo-architect dev)',
    'read-only': 'Architect, read-only: browse everything, change nothing (memo-architect dev --read-only)',
    viewer: 'The viewer: the model as a book to read (memo-architect view)',
};

export function parseOpenMode(value: string): OpenMode {
    const mode = OPEN_MODES.find(m => m === value.trim().toLowerCase());
    if (!mode) throw new OpenModeError(`Unknown mode "${value}". Choose one of: ${OPEN_MODES.join(', ')}.`);
    return mode;
}

export class OpenModeError extends Error {}

/** The answer to the prompt: a number from the list, or a mode's name. */
export function modeFromAnswer(answer: string): OpenMode | undefined {
    const text = answer.trim().toLowerCase();
    if (!text) return 'dev';
    const index = Number.parseInt(text, 10);
    if (String(index) === text) return OPEN_MODES[index - 1];
    return OPEN_MODES.find(m => m === text);
}

export async function chooseOpenMode(
    given: string | undefined,
    io: { interactive: boolean; ask(question: string): Promise<string> },
): Promise<OpenMode> {
    if (given !== undefined) return parseOpenMode(given);
    if (!io.interactive) {
        throw new OpenModeError(`No terminal to ask how to open the project. Pass --mode ${OPEN_MODES.join('|')}.`);
    }
    const menu = OPEN_MODES.map((m, i) => `  ${i + 1}. ${DESCRIPTIONS[m]}`).join('\n');
    for (;;) {
        const mode = modeFromAnswer(await io.ask(`How do you want to open this project?\n${menu}\nChoose 1-${OPEN_MODES.length} [1]: `));
        if (mode) return mode;
        console.log(`Answer 1-${OPEN_MODES.length}, or one of: ${OPEN_MODES.join(', ')}.`);
    }
}

/**
 * Ask on the terminal, as many times as it takes. Answers are read as a queue of
 * lines, so one typed ahead of its question is kept rather than dropped.
 */
export async function askOnTerminal<T>(use: (ask: (question: string) => Promise<string>) => Promise<T>): Promise<T> {
    const { createInterface } = await import('node:readline');
    const readline = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    const lines = readline[Symbol.asyncIterator]();
    try {
        return await use(async question => {
            process.stdout.write(question);
            const next = await lines.next();
            return next.done ? '' : next.value;
        });
    } finally { readline.close(); }
}
