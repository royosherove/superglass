# Tools

Where agents' work waits, runs and is scored: a work queue, a sandbox, traces and evals, a stage of a software factory.

**When to use it.** When you want to show where an agent's work waits, where it runs and where it is scored. The tools that an agent calls are in Extensions.

**How the shapes go together.** A factory stage is a zone around one stage of the work. A sandbox is a zone around the agent that runs code in it. E2B is a box
that the agent is joined to by a line. A work queue comes before an agent, and traces and evals score its runs.

- Pack `tools`: 6 shapes, all in the category Tools (`superglass catalogue --group Tools`).
- In the app: the Library, under Tools.
- From a terminal: `superglass catalogue --pack tools` prints this page.
- By id: `superglass add-shape <diagram> --concept work-queue`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "work-queue" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Work queue** (`work-queue`): Tickets or tasks waiting for an agent.
  - Outline: pipe. Also found in the app by: backlog jobs issues.
- **Traces and evals** (`traces`): Where runs are recorded and scored.
  - Outline: box. Label: Traces. Also found in the app by: observability logs telemetry.
- **Sandbox** (`sandbox`): An isolated workspace where an agent runs code.
  - Outline: zone, which holds other shapes. Also found in the app by: container vm.
- **E2B** (`e2b`): An isolated workspace on E2B where an agent runs code.
  - Outline: box. Takes no part when a diagram runs.
- **Docker Sandboxes** (`docker-sandboxes`): An isolated workspace on your own machine where an agent runs code, in Docker Sandboxes.
  - Outline: box. Takes no part when a diagram runs.
- **Factory stage** (`factory-stage`): One stage of the factory: plan, build, verify or ship.
  - Outline: zone, which holds other shapes. Label: Stage. Also found in the app by: phase lane step.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
