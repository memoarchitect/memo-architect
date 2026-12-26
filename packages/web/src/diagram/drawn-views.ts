import { DIAGRAM_NOTATIONS, type DiagramDTO } from '@engine/browser';

type Typed = Pick<DiagramDTO, 'diagramType'> | null | undefined;
const fromSubject = new Set(DIAGRAM_NOTATIONS.filter(notation => notation.fromSubject).map(notation => notation.diagramType as string));

/** A view drawn from the element it names, each time, such as a nested system or a behavior tree: it has no layout to store. */
export const isDrawnFromSubject = (diagram: Typed): boolean => diagram != null && fromSubject.has(diagram.diagramType);
