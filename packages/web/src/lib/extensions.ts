// The extensions a model uses (ROS 2, Containers, Messaging): what the registry says about them, as plain
// values a view can show. Pure: arguments in, value out (docs/design/frontend-architecture.md, Controller).
//
// An extension is not a place in the model. Each of its kinds is placed by the base kind it specializes
// (`RosNode` is a SoftwareComponent, so Implementation; `RosTopicInterface` a SoftwareInterface, so
// Logical), and the explorer lists it there. What an extension gives is a way to see its kinds together:
// a filter on the explorer and a tag on each kind's folder. The registry already gives a project's own
// subtypes their supertype's extension, so `PumpEdgePublisher` counts as ROS 2.

import type { KindDefinitionDTO, MemoModelDTO } from '@memoarchitect/tools/browser';

export interface ModelExtension {
    name: string;
    label: string;
    /** Every kind the extension adds, the project's own subtypes included. */
    kinds: string[];
    /** Elements of those kinds in the model given. */
    count: number;
}

/** The extensions with at least one element in this model, in the order the registry declares them. */
export function modelExtensions(model: MemoModelDTO | null): ModelExtension[] {
    const used = new Map<string, ModelExtension>();
    const byKind = new Map<string, ModelExtension>();
    for (const kind of model?.registries?.kinds ?? []) {
        if (!kind.extension) continue;
        let entry = used.get(kind.extension.name);
        if (!entry) used.set(kind.extension.name, entry = { name: kind.extension.name, label: kind.extension.label, kinds: [], count: 0 });
        entry.kinds.push(kind.name);
        byKind.set(kind.name, entry);
    }
    for (const element of Object.values(model?.elements ?? {})) {
        const entry = byKind.get(element.kind);
        if (entry) entry.count++;
    }
    return [...used.values()].filter(entry => entry.count > 0);
}

/** Whether a kinds filter holds all of one extension's kinds. */
export function includesExtension(kindsOf: readonly string[], filter: ReadonlySet<string>): boolean {
    return filter.size > 0 && kindsOf.every(kind => filter.has(kind));
}

/** The kinds filter with one extension's kinds added, or removed if they were all there. */
export function toggleExtension(kindsOf: readonly string[], filter: ReadonlySet<string>): string[] {
    const next = new Set(filter);
    if (includesExtension(kindsOf, filter)) for (const kind of kindsOf) next.delete(kind);
    else for (const kind of kindsOf) next.add(kind);
    return [...next];
}

/** The label of the extension a kind belongs to (`ROS 2` for `RosNode` and the project's own ROS subtypes), if any. */
export function kindExtensionTag(kind: string, kinds: readonly KindDefinitionDTO[]): string | undefined {
    return kinds.find(definition => definition.name === kind)?.extension?.label;
}
