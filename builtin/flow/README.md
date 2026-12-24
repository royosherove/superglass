# Flow

Shapes for any process: steps by people, systems, automation or an AI agent, a decision, a result and a linked diagram.

**When to use it.** When you draw any process and plain steps are enough: who does each step, where the work splits and how it ends. Every other pack says more
about one subject.

**How the shapes go together.** Put the steps in the order of the work, each by who does it: a person, a system, an automation or an AI agent. A decision sends
the work one way or another, and a result ends it. The diagram shape opens another diagram of the workspace.

- Pack `flow`: 8 shapes, all in the category Flow (`superglass catalogue --group Flow`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Flow.
- In the advanced UI: the Library, under Flow.
- From a terminal: `superglass catalogue --pack flow` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept step`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"step"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "flow"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Google Cloud services](../gcp/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Step** (`step`): A step in a flow.
  - Outline: rounded box. Also found by: task activity process action.
- **Human step** (`human-step`): Work done by a person.
  - Outline: rounded box. Label: Person does. Also found by: manual people task.
- **System step** (`system-step`): An artefact or system of record.
  - Outline: rounded box. Label: System. Also found by: record artifact tool ticket.
- **Automation** (`automation`): An automated stage such as CI or a deploy pipeline.
  - Outline: rounded box. Label: Pipeline. Also found by: ci cd build deploy job workflow.
- **Decision** (`decision`): Routes work one way or another.
  - Outline: diamond. Also found by: branch condition if choice rule.
- **AI agent** (`agent`): An AI agent doing the work.
  - Outline: cloud. Label: Agent. Also found by: llm bot assistant copilot.
- **Result** (`result`): An outcome of the flow.
  - Outline: parallelogram. Also found by: output outcome end done.
- **Diagram** (`linked-diagram`): Links to another diagram of this workspace and opens it in a tab.
  - Outline: sticky note.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
