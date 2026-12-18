# Abstract bindings

The parts of a software factory with no product named: stations, gates and slots to bind to products later.

**When to use it.** When you design a software factory before you choose its products, or when the drawing must stay true as products change.

**How the shapes go together.** Start with the factory definition. Put the stations in a line from intake to learn, with the spec gate before build, the merge
gate before accept and the deploy gate before release. Add a slot wherever a product will be chosen later.

- Pack `abstract`: 14 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Abstract bindings.
- From a terminal: `superglass catalogue --pack abstract` prints this page.
- By id: `superglass add-shape <diagram> --concept abstract-definition`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "abstract-definition" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Architecture](../architecture/README.md), [Azure services](../azure/README.md), [C4 model](../c4/README.md),
  [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md), [Data platforms](../data-platforms/README.md),
  [Google Cloud services](../gcp/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md), [Threat modelling](../threat/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Factory definition** (`abstract-definition`): A card with the factory's name and the rules that hold for every slot.
  - Outline: sticky note. Label: Definition. Also found in the app by: head constraints revision header.
- **Slot** (`abstract-slot`): A place in a factory that says what is needed and names no product.
  - Outline: hexagon. Also found in the app by: need requirement placeholder.
- **Intake station** (`abstract-station-intake`): Where work enters the factory from several sources at once and becomes tasks.
  - Outline: rounded box. Label: Intake. Also found in the app by: inbox triage ticket request backlog sources issue.
- **Specify station** (`abstract-station-specify`): Where a task gets a clear scope and acceptance criteria that a machine can run.
  - Outline: rounded box. Label: Specify. Also found in the app by: spec plan requirements acceptance criteria scenarios scope refine.
- **Build station** (`abstract-station-build`): Where an agent writes the change in an isolated workspace and escalates when it fails.
  - Outline: rounded box. Label: Build. Also found in the app by: code implement branch worktree coding retry escalate develop.
- **Verify station** (`abstract-station-verify`): Where several checks in parallel test a change against its acceptance criteria.
  - Outline: rounded box. Label: Verify. Also found in the app by: test scan evidence acceptance preview quality verdict ci.
- **Accept station** (`abstract-station-accept`): Where a change that passed the merge gate lands on the main branch, one at a time.
  - Outline: rounded box. Label: Accept. Also found in the app by: merge pull request main branch land.
- **Release station** (`abstract-station-release`): Where a merged change is deployed to its target and reaches its users.
  - Outline: rounded box. Label: Release. Also found in the app by: deploy rollout canary ship production promote publish launch.
- **Learn station** (`abstract-station-learn`): Where signals and failures become new rules, eval cases, memory entries and tasks.
  - Outline: rounded box. Label: Learn. Also found in the app by: feedback incident review postmortem lessons evals scorecard improve retro.
- **Spec gate** (`abstract-gate-spec`): Decides whether a spec is ready to build, by a person, a rule, or a person for exceptions.
  - Outline: diamond. Also found in the app by: approval plan review sign-off scope approve.
- **Merge gate** (`abstract-gate-merge`): Decides whether a change may merge, by a person, a rule, or a person for exceptions.
  - Outline: diamond. Also found in the app by: approval code review pull branch protection auto-merge approve.
- **Deploy gate** (`abstract-gate-deploy`): Decides whether a release may reach production and more users, by a person or a rule.
  - Outline: diamond. Also found in the app by: approval release production promote canary freeze approve.
- **Binding-change gate** (`abstract-gate-binding-change`): Decides if the product bound to a slot may change or a gate may be relaxed, depending on the risk.
  - Outline: diamond. Label: Binding gate. Also found in the app by: rebind provider vendor approval cut-over swap.
- **Production action gate** (`abstract-gate-production-action`): Decides whether an agent may act on a running system: roll back, restart or flip a flag.
  - Outline: diamond. Label: Ops gate. Also found in the app by: runbook rollback flag incident on-call mitigation operate.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
