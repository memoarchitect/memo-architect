import type { DiagramDTO } from '@engine/browser';

/** A nested system view is drawn from the model alone: it stores a part and a structure, and has no layout. */
export const isNestedSystemView = (diagram?: Pick<DiagramDTO, 'diagramType'> | null): boolean => diagram?.diagramType === 'nested';
