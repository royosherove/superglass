# Open Factory Spec

The parts of a software factory in the words of the Open Factory Spec: stages, gates, workers, automations and runners.

**When to use it.** When a software factory is written down as Open Factory Spec files, by your team or by others. For a skill, see Extensions; for a
repository, Work and code.

**How the shapes go together.** Automations start work. A blueprint runs from Start through stages to End, and a stage may wait at a human gate. Each stage
names its worker; workers run on runners. Scorers grade finished work; benchmarks replay tasks to compare models.

- Pack `open-factory`: 12 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Open Factory Spec.
- From a terminal: `superglass catalogue --pack open-factory` prints this page.
- By id: `superglass add-shape <diagram> --concept open-factory-configuration`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "open-factory-configuration" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md), [C4 model](../c4/README.md),
  [Cloud](../cloud/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Factory configuration** (`open-factory-configuration`): The factory's name, its repositories and what every worker starts with.
  - Outline: sticky note. Label: Factory. Also found in the app by: repositories definition.
- **Blueprint stage** (`open-factory-stage`): One step of a blueprint: the work a worker does before the task moves on.
  - Outline: rounded box. Label: Stage. Also found in the app by: step.
- **Human gate** (`open-factory-gate`): Where a stage waits for a person's answer before the task moves on.
  - Outline: hexagon. Also found in the app by: blueprint approval.
- **Blueprint start** (`open-factory-start`): Where a task comes into a blueprint.
  - Outline: ellipse. Label: Start.
- **Blueprint end** (`open-factory-end`): Where a task leaves a blueprint.
  - Outline: ellipse. Label: End.
- **Foreman** (`open-factory-foreman`): The one worker that takes tasks in by default and hands work to the others.
  - Outline: cloud.
- **Factory worker** (`open-factory-worker`): An agent of a factory with its own prompt, model and skills.
  - Outline: cloud. Label: Worker. Also found in the app by: agent.
- **Factory automation** (`open-factory-automation`): Sends work to the foreman, a worker or a stage when its trigger fires.
  - Outline: ellipse. Label: Automation. Also found in the app by: trigger event cron.
- **Webhook source** (`open-factory-webhook`): An outside system that sends events to automations, checked against a secret.
  - Outline: pipe. Label: Webhook.
- **Factory runner** (`open-factory-runner`): The sandbox a worker runs in: its operating system, image and size.
  - Outline: box. Label: Runner. Also found in the app by: sandbox.
- **Scorer** (`open-factory-scorer`): A judge that grades finished work against a rubric.
  - Outline: rounded box. Also found in the app by: rubric.
- **Factory benchmark** (`open-factory-benchmark`): A suite of tasks that are run again to compare models and setups.
  - Outline: box. Label: Benchmark. Also found in the app by: suite.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
