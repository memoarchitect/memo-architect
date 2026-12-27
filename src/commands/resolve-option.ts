import type { Command } from 'commander';

/**
 * Read an option that is declared on both this command and one above it.
 *
 * `-p, --port` and `--no-open` exist on the program so `--example` can take
 * them, and on `dev` and `dhf preview` so they can too; `--example` and `--list` exist on the
 * program and on `init`. Commander binds the flag on the command
 * line to the program-level declaration, leaving the subcommand holding its
 * own default — which silently pinned `dev --port` to 3000. Prefer whichever
 * declaration the user actually set, falling back to the local default.
 */
export function resolveOption<T>(command: Command, name: string, local: T): T {
    if (command.getOptionValueSource(name) === 'cli') return local;
    for (let above = command.parent; above; above = above.parent) {
        if (above.getOptionValueSource(name) === 'cli') return above.opts()[name] as T;
    }
    return local;
}
