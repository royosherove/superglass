# Tools

Where agents' work waits, runs and is scored: a work queue, a sandbox, traces and evals, a stage of a software factory.

**When to use it.** When you want to show where an agent's work waits, where it runs and where it is scored. The tools that an agent calls are in Extensions.

**How the shapes go together.** A factory stage is a zone around one stage of the work. A sandbox is a zone around the agent that runs code in it. E2B is a box
that the agent is joined to by a line. A work queue comes before an agent, and traces and evals score its runs.

- Pack `tools`: 6 shapes, all in the category Tools (`superglass catalogue --group Tools`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Tools.
- In the advanced UI: the Library, under Tools.
- From a terminal: `superglass catalogue --pack tools` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept work-queue`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"work-queue"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "tools"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Work queue** (`work-queue`): Tickets or tasks waiting for an agent.
  - Outline: pipe. Also found by: backlog jobs issues.
- **Traces and evals** (`traces`): Where runs are recorded and scored.
  - Outline: box. Label: Traces. Also found by: observability logs telemetry.
- **Sandbox** (`sandbox`): An isolated workspace where an agent runs code.
  - Outline: zone, which holds other shapes. Also found by: container vm.
- **E2B** (`e2b`): An isolated workspace on E2B where an agent runs code.
  - Outline: box. Takes no part when a diagram runs.
- **Docker Sandboxes** (`docker-sandboxes`): An isolated workspace on your own machine where an agent runs code, in Docker Sandboxes.
  - Outline: box. Takes no part when a diagram runs.
- **Factory stage** (`factory-stage`): One stage of the factory: plan, build, verify or ship.
  - Outline: zone, which holds other shapes. Label: Stage. Also found by: phase lane step.

E2B and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo files; the picture
of E2B recalls the logo so that you can tell the product. Superglass is not affiliated with the makers or endorsed by them. To use a logo that you have the
right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
