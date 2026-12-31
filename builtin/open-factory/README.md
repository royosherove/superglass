# Open Factory Spec

The parts of a software factory in the words of the Open Factory Spec: stages, gates, workers, automations and runners.

**When to use it.** When a software factory is written down as Open Factory Spec files, by your team or by others. For a skill, see Extensions; for a
repository, Work and code.

**How the shapes go together.** A blueprint runs from Start through stages to End. Draw a line from a stage to its worker and its human gate, from a worker to
its runner, from a webhook to its automation, and from an automation to Start or, with no blueprint, to a worker.

- Pack `open-factory`: 12 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Open Factory Spec.
- In the advanced UI: the Library, under Open Factory Spec.
- From a terminal: `superglass catalogue --pack open-factory` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept open-factory-configuration`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal:
  `echo '[{"op":"addShape","concept":"open-factory-configuration"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "open-factory"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A Foreman or a Factory worker here usually goes with: Runner (`open-factory-runner`), Automation (`open-factory-automation`). A Blueprint stage here usually
  goes with: Worker (`open-factory-worker`), Human gate (`open-factory-gate`).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Incident response](../incident/README.md), [Network](../network/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Factory configuration** (`open-factory-configuration`): The factory's name, its repositories and what every worker starts with.
  - Outline: sticky note. Label: Factory. Takes no part when a diagram runs. Also found by: repositories definition.
- **Blueprint stage** (`open-factory-stage`): One step of a blueprint: the work a worker does before the task moves on.
  - Outline: rounded box. Label: Stage. Also found by: step.
- **Human gate** (`open-factory-gate`): Where a stage waits for a person's answer before the task moves on.
  - Outline: hexagon. Also found by: blueprint approval.
- **Blueprint start** (`open-factory-start`): Where a task comes into a blueprint.
  - Outline: ellipse. Label: Start.
- **Blueprint end** (`open-factory-end`): Where a task leaves a blueprint.
  - Outline: ellipse. Label: End.
- **Foreman** (`open-factory-foreman`): The one worker that takes tasks in by default and hands work to the others.
  - Outline: cloud.
- **Factory worker** (`open-factory-worker`): An agent of a factory with its own prompt, model and skills.
  - Outline: cloud. Label: Worker. Also found by: agent.
- **Factory automation** (`open-factory-automation`): Sends work to the foreman, a worker or a stage when its trigger fires.
  - Outline: ellipse. Label: Automation. Starts work when a diagram runs. Also found by: trigger event cron.
- **Webhook source** (`open-factory-webhook`): Sends events from outside, checked against a secret; joined to an automation, it starts no work itself.
  - Outline: pipe. Label: Webhook. Starts work when a diagram runs.
- **Factory runner** (`open-factory-runner`): The sandbox a worker runs in: its operating system, image and size.
  - Outline: box. Label: Runner. Also found by: sandbox.
- **Scorer** (`open-factory-scorer`): A judge that grades finished work against a rubric.
  - Outline: rounded box. Takes no part when a diagram runs. Also found by: rubric.
- **Factory benchmark** (`open-factory-benchmark`): A suite of tasks that are run again to compare models and setups.
  - Outline: box. Label: Benchmark. Takes no part when a diagram runs. Also found by: suite.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
