# Tests

Kinds of test, from unit to acceptance tests and evals of AI output, and a twin of an outside service to test against.

**When to use it.** When you want to show how a change is proved before it ships, and which kind of check catches which kind of fault. The pipeline that runs
them is in CI/CD.

**How the shapes go together.** From small and fast to whole and slow: unit, integration and end-to-end tests. Smoke tests follow a deployment. Holdout
scenarios are acceptance tests kept from the agent that is graded. A service twin stands in for an outside service.

- Pack `tests`: 12 shapes, all in the category Tests (`superglass catalogue --group Tests`).
- In the app: the Library, under Tests.
- From a terminal: `superglass catalogue --pack tests` prints this page.
- By id: `superglass add-shape <diagram> --concept unit-tests`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "unit-tests" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Service twin has the same outline: rounded box. Every shape here but Service twin ends as passed or failed when a diagram runs.

- **Unit tests** (`unit-tests`): Fast checks of small pieces in isolation.
  - Also found in the app by: jest vitest.
- **Integration tests** (`integration-tests`): Checks that parts work together.
- **End-to-end tests** (`e2e-tests`): Checks whole user journeys through the running system.
  - Also found in the app by: e2e playwright cypress.
- **Smoke tests** (`smoke-tests`): A quick check that a deployment is alive.
- **Regression tests** (`regression-tests`): Checks that what worked before still works.
- **Contract tests** (`contract-tests`): Checks that services keep their promises to each other.
- **Performance tests** (`performance-tests`): Load, stress and latency checks.
  - Also found in the app by: benchmark.
- **Security tests** (`security-tests`): Penetration, fuzzing and abuse-case checks.
- **Acceptance tests** (`acceptance-tests`): Checks that it does what the customer asked for.
- **Evals** (`evals`): Scored test sets for the quality of AI output.
  - Also found in the app by: evaluation benchmark.
- **Holdout scenarios** (`holdout-scenarios`): Acceptance scenarios kept where the agent that is graded cannot see or edit them.
  - Also found in the app by: hidden held.
- **Service twin** (`service-twin`): A behavioural copy of an outside service, to test against safely.
  - Outline: cloud. Also found in the app by: mock fake stub simulator digital.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
