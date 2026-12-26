# Strands

Strands' products as shapes: the harness and its SDK, a box, a shell, evals, a decider, a stash, Labs and the Factory.

**When to use it.** When the drawing is about Strands: an agent or a software factory built from its parts. For the harness of another maker, see Harnesses.

**How the shapes go together.** A Strands Box is a zone: a harness inside it can reach only what the box allows. An agent reads from a Strands Stash and works
in a Strands Shell. A Strands Decider routes and scores work. Strands Evals check an agent before it ships.

- Pack `strands`: 9 shapes, in the categories Harnesses (`superglass catalogue --group Harnesses`), Decisions (`--group Decisions`), Context
  (`--group Context`), Extensions (`--group Extensions`), Tools (`--group Tools`) and Tests (`--group Tests`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Strands.
- In the advanced UI: the Library, under Strands.
- From a terminal: `superglass catalogue --pack strands` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept strands-factory`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"strands-factory"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "strands"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same categories: [Azure services](../azure/README.md), [Context](../context/README.md), [Decisions](../decisions/README.md),
  [Extensions](../extensions/README.md), [Harnesses](../harnesses/README.md), [Kiro](../kiro/README.md), [Tests](../tests/README.md),
  [Tools](../tools/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Strands Factory** (`strands-factory`): An open source software factory built on Strands: its agents turn issues into tested pull requests.
  - Outline: box. Category: Harnesses. Also found by: software autonomous.
- **Strands Harness** (`strands-harness`): A ready-made agent harness from Strands, with tested defaults.
  - Outline: box. Category: Harnesses.
- **Strands Harness SDK** (`strands-harness-sdk`): A harness of your own built with the Strands Harness SDK: your loop, tools, model and memory.
  - Outline: box. Category: Harnesses.
- **Strands Decider** (`strands-decider`): A Strands decision model that routes, classifies and scores without writing text.
  - Outline: diamond. Category: Decisions.
- **Strands Stash** (`strands-stash`): Memory, knowledge bases and tools mounted as files that an agent reads when it needs them.
  - Outline: sticky note. Category: Context.
- **Strands Labs** (`strands-labs`): An experimental project from Strands Labs, such as a benchmark harness or a harness optimizer.
  - Outline: rounded box. Category: Extensions. Also found by: experimental experiment benchmark.
- **Strands Shell** (`strands-shell`): A virtual shell from Strands that an agent can use safely.
  - Outline: box. Category: Extensions.
- **Strands Evals** (`strands-evals`): Evaluators, detectors, red teaming and simulators that check an agent before it ships.
  - Outline: rounded box. Category: Tests. Ends as passed or failed when a diagram runs.
- **Strands Box** (`strands-box`): A Strands sandbox that limits the files, programs, websites and credentials an agent can reach.
  - Outline: zone, which holds other shapes. Category: Tools.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
