import type { Command } from 'commander';

/**
 * Read an option that is declared on both this command and its parent.
 *
 * `-p, --port` and `--no-open` exist on the program so `--example` can take
 * them, and on `dev` so it can too; `--example` and `--list` exist on the
 * program and on `init`. Commander binds the flag on the command
 * line to the program-level declaration, leaving the subcommand holding its
 * own default — which silently pinned `dev --port` to 3000. Prefer whichever
 * declaration the user actually set, falling back to the local default.
 */
export function resolveOption<T>(command: Command, name: string, local: T): T {
    if (command.getOptionValueSource(name) === 'cli') return local;
    const parent = command.parent;
    if (parent?.getOptionValueSource(name) === 'cli') return parent.opts()[name] as T;
    return local;
}
