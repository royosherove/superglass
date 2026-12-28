# Abstract bindings

The parts of a software factory with no product named: stations, gates and slots to bind to products later.

**When to use it.** When you design a software factory before you choose its products, or when the drawing must stay true as products change.

**How the shapes go together.** Start with the factory definition. Put the stations in a line from intake to learn, with the spec gate before build, the merge
gate before accept and the deploy gate before release. Add a slot wherever a product will be chosen later.

- Pack `abstract`: 100 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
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
- **Governance and policy** (`abstract-platform-policy-governance`): Rules outside the model that bound what an agent does, and the record of each act.
  - Outline: box. Label: Governance. Also found by: platform guardrails permissions audit compliance controls.
- **Observability and spend** (`abstract-platform-observability-cost`): What each run did and what it cost, task by task, with a cap on the spend.
  - Outline: box. Also found by: platform traces logs telemetry budget dashboards.
- **Build and test check** (`abstract-verify-build-and-unit`): The change compiles and passes lint, static checks and unit tests on a clean machine.
  - Outline: ellipse. Label: Build check. Also found by: verify ci pipeline green.
- **Acceptance scenario check** (`abstract-verify-acceptance-scenarios`): Runs the spec's scenarios against the change, a share of them hidden from the builder.
  - Outline: ellipse. Label: Acceptance check. Also found by: verify holdout held-out examples end-to-end.
- **Preview run check** (`abstract-verify-preview-run`): Uses the change as a user does, in a copy of the system made for it.
  - Outline: ellipse. Label: Preview run. Also found by: verify browser ephemeral smoke.
- **Standards review** (`abstract-verify-standards-review`): A reviewer that did not build the change reads it for breaches of the written standards.
  - Outline: ellipse. Also found by: verify code conventions diff guidelines.
- **Security scan check** (`abstract-verify-security-scan`): Scans the change's code, dependencies, secrets and images, and stops it on a severe finding.
  - Outline: ellipse. Also found by: verify vulnerabilities sast sca.
- **Eval check** (`abstract-verify-eval-suite`): Scored test sets for a change to a prompt, a model, a tool or an agent.
  - Outline: ellipse. Also found by: verify evals benchmark regression quality.
- **Backward compatibility check** (`abstract-verify-compatibility`): The change breaks nothing that uses it: contracts hold and stored data still reads.
  - Outline: ellipse. Label: Compatibility. Also found by: verify api downstream upgrade.
- **Performance check** (`abstract-verify-load-check`): The change is still quick and still fails rarely when many use it at once.
  - Outline: ellipse. Label: Load check. Also found by: verify benchmark peak soak.
- **Release watch** (`abstract-learn-release-watch`): Watches each release for a set time, and a regression opens a fix or a rollback.
  - Outline: ellipse. Also found by: learn monitor bake health canary.
- **Postmortem review** (`abstract-learn-incident-review`): Names the causes of an incident and turns each into a rule, a check or a task.
  - Outline: ellipse. Label: Incident review. Also found by: learn retrospective blameless outage.
- **New eval cases** (`abstract-learn-eval-harvest`): Collects runs, failures and people's corrections as cases that the next changes are tested on.
  - Outline: ellipse. Label: New evals. Also found by: learn harvest traces golden.
- **Memory update** (`abstract-learn-memory-write`): Writes what a run learned about the code and the team where the next run reads it.
  - Outline: ellipse. Also found by: learn lesson note knowledge.
- **Usage and impact** (`abstract-learn-outcome-signal`): Tells whether a shipped change was used and reached the goal it was built for.
  - Outline: ellipse. Label: Impact. Also found by: learn outcome adoption experiment.
- **Autonomy review** (`abstract-learn-lane-scorecard`): Yield and cost of every sort of change: what decides how much agents do alone.
  - Outline: ellipse. Also found by: learn lane reverted level dashboard.
- **Durable store** (`abstract-durable-store`): Keeps files readable for years, survives a lost zone and restores what was overwritten.
  - Outline: rounded box. Also found by: bucket blob backup replication archive.
- **Standing check** (`abstract-invariant`): A rule that a machine checks all the time, and what happens when it breaks.
  - Outline: sticky note. Also found by: invariant guard always constraint watch.
- **Direct request intake** (`abstract-intake-direct-request`): Takes a task handed straight to the factory through its own command, endpoint or form.
  - Outline: ellipse. Label: Direct request. Also found by: cli api button submit manual webhook.
- **Contributed change intake** (`abstract-intake-outside-change`): Takes in a change that someone wrote outside the factory; it goes straight to Verify.
  - Outline: ellipse. Label: Contributed change. Also found by: contribution patch commit push.
- **Service release** (`abstract-release-service-rollout`): Sends a new version of a running service out in watched steps and takes it back if health falls.
  - Outline: ellipse. Also found by: rollout canary rolling shift rollback gradual.
- **Database change release** (`abstract-release-schema-change`): Changes the tables of a live database in safe steps: first add the new, last remove the old.
  - Outline: ellipse. Label: Database change. Also found by: expand contract column backfill.
- **App build release** (`abstract-release-client-build`): Sends a signed app build to testers, through a store's review and out to phones in stages.
  - Outline: ellipse. Label: App build. Also found by: mobile desktop update ota.
- **Package release** (`abstract-release-package-publish`): Adds a versioned package, image or model to a registry that its users install from.
  - Outline: ellipse. Also found by: publish sdk tag semver artifact.
- **Docs release** (`abstract-release-docs-publish`): Builds the documentation from the merged source and sends it online, with a way back.
  - Outline: ellipse. Also found by: publish reference guide portal handbook.
- **Infrastructure release** (`abstract-release-infrastructure-apply`): Applies a reviewed plan of infrastructure changes to an environment and records what
  exists.
  - Outline: ellipse. Label: Infra release. Also found by: provision drift iac declarative.
- **Admission** (`abstract-line-admission`): The one door to the queue of work: merges duplicates, checks spend, ranks, refuses noise.
  - Outline: box. Also found by: line dedupe budget classify gatekeeper spam.
- **Briefing** (`abstract-line-hydration`): The step before an agent starts: collects and screens what its task needs to know.
  - Outline: box. Also found by: line hydration context enrichment prompt.
- **Reply in place** (`abstract-line-reply-in-place`): Sends status, questions and results back to the place the work came from.
  - Outline: box. Label: Reply. Also found by: line notify comment update.
- **Change evidence** (`abstract-line-change-evidence`): The proof that comes with a change: reports, screenshots, clips and scan results.
  - Outline: box. Also found by: line artifacts logs attachments.
- **Stop and ask** (`abstract-line-mid-run-stop`): In the middle of a task the agent stops, asks a person one question and goes on with the answer.
  - Outline: box. Also found by: line pause clarify hold escalate.
- **Rules checkpoint** (`abstract-line-standards-checkpoint`): Applies the team's written rules at set points, each one stopping the work or only reporting.
  - Outline: box. Also found by: line conventions lint enforce shadow.
- **Risk triage** (`abstract-line-risk-router`): Sorts each task and change by risk and sends it to the gates and reviewers that match it.
  - Outline: box. Also found by: line router blast radius tier owner.
- **Code host** (`abstract-source-control`): Where code and specs are versioned, and changes are proposed, reviewed and merged.
  - Outline: hexagon. Also found by: repo repository forge source vcs branches.
- **CI service** (`abstract-ci-build`): Computers that build, test and package each change in isolation and report the result.
  - Outline: hexagon. Also found by: pipeline continuous integration jobs automation.
- **Package registry** (`abstract-artifact-registry`): Keeps built images, packages and model weights with their signatures for build and deploy.
  - Outline: hexagon. Also found by: artifact binaries dependencies repository.
- **Infrastructure as code** (`abstract-iac-provisioning`): A tool that creates the resources written in files and shows each change as a plan first.
  - Outline: hexagon. Label: Infra as code. Also found by: iac declarative apply drift.
- **Disposable environment** (`abstract-preview-envs`): The system set up for one change and taken down after it, with its own URL and data.
  - Outline: hexagon. Also found by: preview ephemeral temporary branch staging.
- **Feature flag service** (`abstract-feature-flags-delivery`): Switches and settings changed while the product runs, to release in steps and to turn back.
  - Outline: hexagon. Also found by: toggle experiment rollout killswitch.
- **Deploy tool** (`abstract-deploy-orchestration`): A tool that places a build in an environment, shifts load to it in steps and promotes or reverts.
  - Outline: hexagon. Also found by: orchestration gitops delivery canary ship.
- **Schema migration** (`abstract-schema-migration`): A tool that changes the shape of a live database in reviewed steps, without long locks.
  - Outline: hexagon. Also found by: columns evolve migrate ddl.
- **Bulk code change** (`abstract-code-transformation`): Applies one change in many places and codebases and follows every pull request to merge.
  - Outline: hexagon. Also found by: refactor rewrite upgrade campaign batch.
- **App distribution** (`abstract-app-distribution`): The channels that get a built app onto phones and desktops: app stores, tester groups, updates.
  - Outline: hexagon. Also found by: mobile signing store releases.
- **API contracts** (`abstract-api-contracts`): Descriptions of endpoints and events that a computer reads, checked for breaking changes.
  - Outline: hexagon. Also found by: specification codegen sdk compatibility idl stubs.
- **Docs portal** (`abstract-docs-publishing`): The site where people and agents read the documentation, rebuilt from its source.
  - Outline: hexagon. Also found by: publishing reference guide developer manual.
- **Review automation** (`abstract-code-review`): A tool that judges each change against written standards, before or instead of a person.
  - Outline: hexagon. Also found by: pull request quality coverage lint.
- **System testing** (`abstract-test-execution`): Runs the built system on real screens and phones, with load and faults, and returns a verdict.
  - Outline: hexagon. Also found by: e2e browser chaos regression emulators.
- **Object store** (`abstract-object-store`): Whole files of any size, each kept under a key and read and written over the web.
  - Outline: hexagon. Also found by: bucket blob backups media archive.
- **Cache service** (`abstract-kv-cache`): Quick answers by key for caches, totals, sessions, call limits and locks.
  - Outline: hexagon. Also found by: hot volatile leaderboard dictionary.
- **NoSQL database** (`abstract-document-nosql`): Records of any shape, or very wide rows, read by key and still quick when there are many.
  - Outline: hexagon. Also found by: widecolumn flexible semistructured entities.
- **Retrieval index** (`abstract-search-vector`): Finds the entries that best match a question, by keyword, by meaning or by both.
  - Outline: hexagon. Also found by: search vector embeddings semantic neighbours.
- **Analytical database** (`abstract-analytical-database`): Answers questions over huge sets of events and business data with SQL.
  - Outline: hexagon. Also found by: bi cube aggregate dashboards.
- **Data pipeline** (`abstract-data-pipelines`): Moves data from one system to another and reshapes it: loads, live changes, results sent back.
  - Outline: hexagon. Also found by: elt cdc stream replication.
- **Realtime sync** (`abstract-realtime-sync`): Keeps every screen in step with shared state, online and offline.
  - Outline: hexagon. Also found by: presence live push sockets broadcast crdt.
- **Backup and restore** (`abstract-backup-recovery`): A second copy of the data, kept apart from the first and tested by restoring it.
  - Outline: hexagon. Also found by: recovery disaster snapshot immutable vault.
- **Data inventory** (`abstract-data-catalog-quality`): Knows which data sets exist, what each is about and whose it is, and tests them against rules.
  - Outline: hexagon. Also found by: quality stewardship profiling lineage.
- **File volume** (`abstract-file-volume`): A file tree or a disk that programs attach and use as ordinary files.
  - Outline: hexagon. Also found by: filesystem shared network folder.
- **App hosting** (`abstract-compute`): Runs the product's code: as a function, a container, a cluster or a virtual machine.
  - Outline: hexagon. Also found by: compute serverless vm workloads paas.
- **Sandbox service** (`abstract-sandbox-service`): Gives an agent a throwaway computer to run untrusted code, a build or a whole session in.
  - Outline: hexagon. Also found by: execution microvm jail ephemeral.
- **Browsing sandbox** (`abstract-browser-sandbox`): A browser, desktop or phone that an agent drives as a person does.
  - Outline: hexagon. Also found by: headless automation gui pointer.
- **Jobs and workflows** (`abstract-jobs-and-workflows`): Runs jobs at set times, and work of many steps that carries on after a crash or a long wait.
  - Outline: hexagon. Also found by: recurring timer durable dag nightly.
- **Media conversion** (`abstract-media-processing`): Turns uploaded images, video and documents into the sizes and formats that the product serves.
  - Outline: hexagon. Also found by: resize transcode thumbnail pdf.
- **GPU capacity** (`abstract-gpu-capacity`): Graphics chips by the hour or booked ahead, for training and for running a model.
  - Outline: hexagon. Also found by: accelerator inference cluster reservation.
- **Coding environment** (`abstract-dev-environments`): A ready computer with the repository, tools and credentials, opened by a person or an agent.
  - Outline: hexagon. Also found by: development devcontainer ide editor toolchain.
- **Model service** (`abstract-model-service`): A model behind an endpoint: text, pictures or sound in, and text, vectors or pictures out.
  - Outline: hexagon. Also found by: llm embeddings rerank speech tokens completion.
- **Model gateway** (`abstract-model-gateway`): One endpoint in front of many model providers, with routing, fallback, spend caps and logs.
  - Outline: hexagon. Also found by: llm proxy failover aggregator.
- **Agent memory** (`abstract-agent-memory`): What an agent keeps from session to session: instructions, preferences, facts and past events.
  - Outline: hexagon. Also found by: recall persistent checkpoints history.
- **Agent evaluation** (`abstract-agent-evaluation`): Scores prompts and agents before release, and records and scores each step in production.
  - Outline: hexagon. Also found by: llm experiments observability feedback.
- **Code-writing agent** (`abstract-code-writing-agent`): A worker that reads a repository, edits it, runs programs and hands back a commit.
  - Outline: hexagon. Also found by: developer programmer pair assistant autonomous.
- **Agent framework** (`abstract-agent-framework`): The loop a team builds its own agents on: model calls, tools, sub-agents and state.
  - Outline: hexagon. Also found by: sdk runtime harness toolkit.
- **Company knowledge** (`abstract-company-knowledge`): An index of what the organisation knows, for agents to ask: code, documents, chats and decisions.
  - Outline: hexagon. Also found by: graph wiki search workplace.
- **Web search** (`abstract-web-search`): Searches the open web for an agent and returns the text of each page with its address.
  - Outline: hexagon. Also found by: scrape fetch citations crawl.
- **Document parsing** (`abstract-document-parsing`): Turns PDFs, scans and office files into clean text, with sections and tables kept.
  - Outline: hexagon. Also found by: extract markdown invoice ocr.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
