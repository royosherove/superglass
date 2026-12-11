# Strands

Strands' products as shapes: the harness and its SDK, a box, a shell, evals, a decider, a stash, Labs and the Factory.

- Pack `strands`: 9 shapes, in the categories Harnesses (`superglass catalogue --group Harnesses`), Decisions (`--group Decisions`), Context
  (`--group Context`), Extensions (`--group Extensions`), Tools (`--group Tools`) and Tests (`--group Tests`).
- In the app: the Library, under Strands.
- By id: `superglass add-shape <diagram> --concept strands-factory`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "strands-factory" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same categories: [Context](../context/README.md), [Decisions](../decisions/README.md), [Extensions](../extensions/README.md),
  [Harnesses](../harnesses/README.md), [Kiro](../kiro/README.md), [Tests](../tests/README.md), [Tools](../tools/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Strands Factory** (`strands-factory`): An open source software factory built on Strands: its agents turn issues into tested pull requests.
  - Outline: box. Category: Harnesses. Also found in the app by: software autonomous.
- **Strands Harness** (`strands-harness`): A ready-made agent harness from Strands, with tested defaults.
  - Outline: box. Category: Harnesses.
- **Strands Harness SDK** (`strands-harness-sdk`): A harness of your own built with the Strands Harness SDK: your loop, tools, model and memory.
  - Outline: box. Category: Harnesses.
- **Strands Decider** (`strands-decider`): A Strands decision model that routes, classifies and scores without writing text.
  - Outline: diamond. Category: Decisions.
- **Strands Stash** (`strands-stash`): Memory, knowledge bases and tools mounted as files that an agent reads when it needs them.
  - Outline: sticky note. Category: Context.
- **Strands Labs** (`strands-labs`): An experimental project from Strands Labs, such as a benchmark harness or a harness optimizer.
  - Outline: rounded box. Category: Extensions. Also found in the app by: experimental experiment benchmark.
- **Strands Shell** (`strands-shell`): A virtual shell from Strands that an agent can use safely.
  - Outline: box. Category: Extensions.
- **Strands Evals** (`strands-evals`): Evaluators, detectors, red teaming and simulators that check an agent before it ships.
  - Outline: rounded box. Category: Tests. Ends as passed or failed when a diagram runs.
- **Strands Box** (`strands-box`): A Strands sandbox that limits the files, programs, websites and credentials an agent can reach.
  - Outline: zone, which holds other shapes. Category: Tools.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
