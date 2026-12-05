// The extensions a model uses (ROS 2, Containers, Messaging), as a cut across the explorer's tree.
//
// An extension is not a place in the model. Each of its kinds is placed by the base kind it specializes
// (`RosNode` is a SoftwareComponent, so Implementation; `RosTopicInterface` a SoftwareInterface, so
// Logical), and the explorer lists it there. What an extension gives is a way to see its kinds together:
// a filter on the explorer and a tag on each kind's folder. The registry already gives a project's own
// subtypes their supertype's extension, so `PumpEdgePublisher` counts as ROS 2.

import { useMemo } from 'react';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { useWorkspaceModel } from './scoped-model';

export interface ModelExtension {
    name: string;
    label: string;
    /** Every kind the extension adds, the project's own subtypes included. */
    kinds: string[];
    /** Elements of those kinds in the chosen workspace. */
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

/** The extensions the chosen workspace has elements of, counted in that workspace. */
export function useModelExtensions(): ModelExtension[] {
    const model = useWorkspaceModel();
    return useMemo(() => modelExtensions(model), [model]);
}

/** Whether a kinds filter is exactly one extension's kinds. */
export function isExtensionFilter(extension: ModelExtension, kinds: readonly string[]): boolean {
    return kinds.length === extension.kinds.length && extension.kinds.every(kind => kinds.includes(kind));
}
