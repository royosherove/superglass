# Workflows

Parts of a workflow: steps by an agent or in code, a wait, a batch, a join, and the durable workflow that holds them.

**When to use it.** When the work runs as a workflow written in code and you want to show which steps are an agent's judgement, which are plain code and where
the work waits.

**How the shapes go together.** A durable workflow is a zone that holds the steps of one workflow. Inside it, put agent steps and steps in code in the order
they run. A wait parks the work, a batch passes items on together, and a join waits for every parallel branch.

- Pack `workflows`: 6 shapes, all in the category Workflows (`superglass catalogue --group Workflows`).
- In the app: the Library, under Workflows.
- From a terminal: `superglass catalogue --pack workflows` prints this page.
- By id: `superglass add-shape <diagram> --concept agent-step`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "agent-step" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same category: [Cloudflare services](../cloudflare/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Agent step** (`agent-step`): A step done by an agent's judgement: its time varies and it uses tokens.
  - Outline: rounded box. Also found in the app by: llm.
- **Step in code** (`code-step`): Ordinary code: the same result every time, no tokens.
  - Outline: rounded box. Also found in the app by: deterministic function.
- **Wait** (`wait`): Parks the work until a time, a message or a person; costs nothing meanwhile.
  - Outline: ellipse. Also found in the app by: sleep delay timer pause.
- **Batch** (`batch`): Collects items and passes them on together.
  - Outline: rounded box. Also found in the app by: buffer.
- **Join** (`join`): Waits for every parallel branch before going on.
  - Outline: diamond. Also found in the app by: barrier gather fan in sync.
- **Durable workflow** (`durable-workflow`): Steps written as code that survive crashes and long waits.
  - Outline: zone, which holds other shapes. Also found in the app by: temporal saga orchestration.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
