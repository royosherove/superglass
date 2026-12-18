# Tests

Kinds of test, from unit to acceptance tests and evals of AI output, and a twin of an outside service to test against.

**When to use it.** When you want to show how a change is proved before it ships, and which kind of check catches which kind of fault. The pipeline that runs
them is in CI/CD.

**How the shapes go together.** From small and fast to whole and slow: unit, integration and end-to-end tests. Smoke tests follow a deployment. Holdout
scenarios are acceptance tests kept from the agent that is graded. A service twin stands in for an outside service.

- Pack `tests`: 12 shapes, all in the category Tests (`superglass catalogue --group Tests`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Tests.
- In the advanced UI: the Library, under Tests.
- From a terminal: `superglass catalogue --pack tests` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept unit-tests`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"unit-tests"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "tests"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Service twin has the same outline: rounded box. Every shape here but Service twin ends as passed or failed when a diagram runs.

- **Unit tests** (`unit-tests`): Fast checks of small pieces in isolation.
  - Also found by: jest vitest.
- **Integration tests** (`integration-tests`): Checks that parts work together.
- **End-to-end tests** (`e2e-tests`): Checks whole user journeys through the running system.
  - Also found by: e2e playwright cypress.
- **Smoke tests** (`smoke-tests`): A quick check that a deployment is alive.
- **Regression tests** (`regression-tests`): Checks that what worked before still works.
- **Contract tests** (`contract-tests`): Checks that services keep their promises to each other.
- **Performance tests** (`performance-tests`): Load, stress and latency checks.
  - Also found by: benchmark.
- **Security tests** (`security-tests`): Penetration, fuzzing and abuse-case checks.
- **Acceptance tests** (`acceptance-tests`): Checks that it does what the customer asked for.
- **Evals** (`evals`): Scored test sets for the quality of AI output.
  - Also found by: evaluation benchmark.
- **Holdout scenarios** (`holdout-scenarios`): Acceptance scenarios kept where the agent that is graded cannot see or edit them.
  - Also found by: hidden held.
- **Service twin** (`service-twin`): A behavioural copy of an outside service, to test against safely.
  - Outline: cloud. Also found by: mock fake stub simulator digital.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
