# Use case and context views

Two general views describe the device from outside. A **use case view** shows
what actors want to achieve with it; a **context view** shows the device as a
black box in its surroundings, with what it exchanges.

![Use case and context views](../../images/modeling/view-usecase-context.svg)

## Use case view

Declare a `MemoUseCaseView`.

1. **System boundary** — the rectangle is the subject of the use cases, usually
   the system of interest. Use cases sit inside it; actors stand outside.
2. **Use cases** — each ellipse is a `ClinicalUseCase` or `OperationalUseCase`:
   what an actor wants done, named from the actor's point of view. A dashed «include» arrow means one
   use case always includes another; «extend» means it sometimes does.
3. **Actors** — stick figures are `User`s (or other participants). A line from
   an actor to a use case means the actor takes part in it.

A use case view is a map of what people want done, not a description of behavior. Each use case
is realized by workflows and scenarios in the
[operational layer](../layers/operational.md), and drawn as an
[action flow](action-flow.md).

## Context view

Declare a `MemoContextView` and set `subjectElement` to a single part usage.
Expose that subject and the external participants. Include `InteractsInContext`
in the relationship selection. Each interaction runs from a participant to
the subject. Its `contextSide` identifies an actor, external system,
environment or constraint. Use `interactionLabel` to explain the interaction.

For example, a clinician can program a device through several interfaces.
One context interaction can describe that responsibility. The ports and
connections belong in an [internal block diagram](interconnection.md).

Architect checks the declared view type, subject and relationships.
A title containing “context” cannot turn a free-form graph into a context view.

## Related

- [Context layer](../layers/context.md) — users, use contexts and intended use.
- [Operational layer](../layers/operational.md) — use cases, workflows and scenarios.
- **Apps & Tools › Clinical Procedures** and **Operational** — the use cases of each level, with their workflows and scenarios.
