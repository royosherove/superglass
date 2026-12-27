# Abstract bindings

The parts of a software factory with no product named: stations, gates and slots to bind to products later.

**When to use it.** When you design a software factory before you choose its products, or when the drawing must stay true as products change.

**How the shapes go together.** Start with the factory definition. Put the stations in a line from intake to learn, with the spec gate before build, the merge
gate before accept and the deploy gate before release. Add a slot wherever a product will be chosen later.

- Pack `abstract`: 28 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Abstract bindings.
- In the advanced UI: the Library, under Abstract bindings.
- From a terminal: `superglass catalogue --pack abstract` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept abstract-definition`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"abstract-definition"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "abstract"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Architecture](../architecture/README.md), [Azure services](../azure/README.md), [C4 model](../c4/README.md),
  [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md),
  [Data platforms](../data-platforms/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Incident response](../incident/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md), [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Factory definition** (`abstract-definition`): A card with the factory's name and the rules that hold for every slot.
  - Outline: sticky note. Label: Definition. Also found by: head constraints revision header.
- **Slot** (`abstract-slot`): A place in a factory that says what is needed and names no product.
  - Outline: hexagon. Also found by: need requirement placeholder.
- **Intake station** (`abstract-station-intake`): Where work enters the factory from several sources at once and becomes tasks.
  - Outline: rounded box. Label: Intake. Also found by: inbox triage ticket request backlog sources issue.
- **Specify station** (`abstract-station-specify`): Where a task gets a clear scope and acceptance criteria that a machine can run.
  - Outline: rounded box. Label: Specify. Also found by: spec plan requirements acceptance criteria scenarios scope refine.
- **Build station** (`abstract-station-build`): Where an agent writes the change in an isolated workspace and escalates when it fails.
  - Outline: rounded box. Label: Build. Also found by: code implement branch worktree coding retry escalate develop.
- **Verify station** (`abstract-station-verify`): Where several checks in parallel test a change against its acceptance criteria.
  - Outline: rounded box. Label: Verify. Also found by: test scan evidence acceptance preview quality verdict ci.
- **Accept station** (`abstract-station-accept`): Where a change that passed the merge gate lands on the main branch, one at a time.
  - Outline: rounded box. Label: Accept. Also found by: merge pull request main branch land.
- **Release station** (`abstract-station-release`): Where a merged change is deployed to its target and reaches its users.
  - Outline: rounded box. Label: Release. Also found by: deploy rollout canary ship production promote publish launch.
- **Learn station** (`abstract-station-learn`): Where signals and failures become new rules, eval cases, memory entries and tasks.
  - Outline: rounded box. Label: Learn. Also found by: feedback incident review postmortem lessons evals scorecard improve retro.
- **Spec gate** (`abstract-gate-spec`): Decides whether a spec is ready to build, by a person, a rule, or a person for exceptions.
  - Outline: diamond. Also found by: approval plan review sign-off scope approve.
- **Merge gate** (`abstract-gate-merge`): Decides whether a change may merge, by a person, a rule, or a person for exceptions.
  - Outline: diamond. Also found by: approval code review pull branch protection auto-merge approve.
- **Deploy gate** (`abstract-gate-deploy`): Decides whether a release may reach production and more users, by a person or a rule.
  - Outline: diamond. Also found by: approval release production promote canary freeze approve.
- **Binding-change gate** (`abstract-gate-binding-change`): Decides if the product bound to a slot may change or a gate may be relaxed, depending on the risk.
  - Outline: diamond. Label: Binding gate. Also found by: rebind provider vendor approval cut-over swap.
- **Production action gate** (`abstract-gate-production-action`): Decides whether an agent may act on a running system: roll back, restart or flip a flag.
  - Outline: diamond. Label: Ops gate. Also found by: runbook rollback flag incident on-call mitigation operate.
- **Issue tracker intake** (`abstract-intake-issue-tracker`): Takes in tickets that were assigned or labelled for the factory, each one only once.
  - Outline: ellipse. Label: Issue tracker. Also found by: backlog board story kanban bug task.
- **Production alarm intake** (`abstract-intake-production-signal`): Turns alarms, new errors and failed deploys of the running system into tasks, one per
  fault.
  - Outline: ellipse. Label: Production alarm. Also found by: alert incident outage monitoring on-call pager.
- **Customer feedback intake** (`abstract-intake-customer-voice`): Takes in support tickets and feature requests in customers' own words, each screened first.
  - Outline: ellipse. Label: Customer feedback. Also found by: voice complaint ask bug.
- **Human request intake** (`abstract-intake-product-owner`): Takes what someone wrote in chat or in a document, if that person may ask for work here.
  - Outline: ellipse. Label: Human request. Also found by: mention idea message team.
- **Failing check intake** (`abstract-intake-test-finding`): Raises a task for a fault that the factory's own checks find: a red main branch, a flaky test.
  - Outline: ellipse. Label: Failing check. Also found by: regression broken build scan.
- **Scheduled intake** (`abstract-intake-schedule`): Starts routine work by a timetable, with no request from anyone, once the last run ended.
  - Outline: ellipse. Label: Scheduled work. Also found by: nightly weekly recurring maintenance timer.
- **Review comment intake** (`abstract-intake-review-comment`): Takes in a reviewer's comments on a change that the factory opened, up to a limit of rounds.
  - Outline: ellipse. Label: Review comment. Also found by: feedback pull request rework revision.
- **Package update intake** (`abstract-intake-dependency-feed`): Takes in new versions and security fixes of the packages that the code uses.
  - Outline: ellipse. Label: Package update. Also found by: feed upgrade bump vulnerability patch.
- **Agent handoff intake** (`abstract-intake-agent-handoff`): Takes work that another agent or assistant hands over through a tool or an agent protocol.
  - Outline: ellipse. Also found by: hand-off delegate transfer request.
- **Orchestration** (`abstract-platform-orchestration`): Takes each task from station to station as one run that outlasts crashes and long waits.
  - Outline: box. Also found by: platform workflow engine durable scheduler queue.
- **Context and memory** (`abstract-platform-context-memory`): Hands an agent what its task needs to know and keeps what earlier runs learned.
  - Outline: box. Also found by: platform knowledge wiki index retrieval instructions.
- **Isolated runtime** (`abstract-platform-isolated-runtime`): Throwaway computers that agent work runs in, each a code workspace or a browser of its own.
  - Outline: box. Also found by: platform sandbox container isolation egress microvm.
- **Access and identity** (`abstract-platform-models-tools-identity`): Each agent reaches its model and each tool it may use with a short-lived identity of its
  own.
  - Outline: box. Also found by: platform gateway llm credentials tokens roles secrets.
- **Observability and spend** (`abstract-platform-observability-cost`): What each run did and what it cost, task by task, with a cap on the spend.
  - Outline: box. Also found by: platform traces logs telemetry budget dashboards.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
