# Flow

Shapes for any process: steps by people, systems, automation or an AI agent, a decision, a result and a linked diagram.

- Pack `flow`: 8 shapes, all in the category Flow (`superglass catalogue --group Flow`).
- In the app: the Library, under Flow.
- By id: `superglass add-shape <diagram> --concept step`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "step" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Step** (`step`): A step in a flow.
  - Outline: rounded box. Also found in the app by: task activity process action.
- **Human step** (`human-step`): Work done by a person.
  - Outline: rounded box. Label: Person does. Also found in the app by: manual people task.
- **System step** (`system-step`): An artefact or system of record.
  - Outline: rounded box. Label: System. Also found in the app by: record artifact tool ticket.
- **Automation** (`automation`): An automated stage such as CI or a deploy pipeline.
  - Outline: rounded box. Label: Pipeline. Also found in the app by: ci cd build deploy job workflow.
- **Decision** (`decision`): Routes work one way or another.
  - Outline: diamond. Also found in the app by: branch condition if choice rule.
- **AI agent** (`agent`): An AI agent doing the work.
  - Outline: cloud. Label: Agent. Also found in the app by: llm bot assistant copilot.
- **Result** (`result`): An outcome of the flow.
  - Outline: parallelogram. Also found in the app by: output outcome end done.
- **Diagram** (`linked-diagram`): Links to another diagram of this workspace and opens it in a tab.
  - Outline: sticky note.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
