# Agents

Agents by lifetime and by job, the runtime that holds one, and named always-on agents such as OpenClaw.

**When to use it.** When it matters which kind of agent does the work: how long it lives, what its job is or which product it is. If any agent will do, see
Flow.

**How the shapes go together.** An agent runtime is a zone that holds one agent with its own state. An orchestrator hands work to other agents, and a chief of
staff runs them all. A reviewer agent checks another agent's work. A watchdog looks for work that has stalled.

- Pack `agents`: 16 shapes, all in the category Agents (`superglass catalogue --group Agents`).
- In the app: the Library, under Agents.
- From a terminal: `superglass catalogue --pack agents` prints this page.
- By id: `superglass add-shape <diagram> --concept ephemeral-agent`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "ephemeral-agent" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Agent runtime has the same outline: cloud.

- **Ephemeral agent** (`ephemeral-agent`): Spins up for one task, then goes away.
  - Also found in the app by: temporary worker subagent job.
- **Always-on agent** (`always-on-agent`): Runs all the time and picks up work as it arrives (OpenClaw style).
  - Also found in the app by: daemon persistent background.
- **Orchestrator** (`orchestrator`): Plans the work and hands it out to other agents.
  - Also found in the app by: planner coordinator supervisor router lead.
- **Chief of staff** (`chief-of-staff`): An agent that runs the other agents and keeps the whole factory on course.
  - Also found in the app by: cos manager boss director head supervisor oversees governs runs factory.
- **Agent runtime** (`agent-runtime`): One agent's own isolated runtime: its loop, its state and its session, walled off from the others.
  - Outline: zone, which holds other shapes. Also found in the app by: isolation.
- **Swarm** (`swarm`): Many copies of one agent working in parallel on one goal.
  - Also found in the app by: fleet.
- **Reviewer agent** (`reviewer-agent`): Checks another agent's work, usually in one lane: correctness, security or tests.
  - Ends as approved or changed when a diagram runs.
- **Triage agent** (`triage-agent`): Sorts incoming work: removes duplicates, reproduces, labels, routes or parks.
  - Also found in the app by: intake dedupe sorter.
- **CI fixer** (`ci-fixer-agent`): Follows a pull request, fixes CI failures and answers review comments, up to a limit.
  - Also found in the app by: autofix babysit.
- **Verifier agent** (`verifier-agent`): Proves a change by using the product, and attaches the evidence.
  - Ends as passed or failed when a diagram runs. Also found in the app by: qa tester proof.
- **Watchdog** (`watchdog`): Notices work that is stalled or going the wrong way, and resumes it or tells a person.
  - Also found in the app by: supervisor stuck heartbeat.
- **OpenClaw** (`openclaw`): An open-source assistant on your own computer that you message from your chat apps.
  - OpenClaw is an open-source AI assistant that runs on your own computer, where it can open your files, drive your browser and run your tools. You message it
    from WhatsApp, Telegram, Slack, Discord and other chat apps. Its maker's page: https://openclaw.ai/
- **NVIDIA NemoClaw** (`nemoclaw`): NVIDIA's open stack that runs an agent such as OpenClaw or Hermes inside a sandbox with rules.
  - NVIDIA NemoClaw is an open-source stack that runs an agent such as OpenClaw or Hermes inside an NVIDIA OpenShell sandbox. It adds guided setup, managed
    inference and rules for what the agent may reach. Its maker's page: https://www.nvidia.com/en-us/ai/nemoclaw/
- **NanoClaw** (`nanoclaw`): A small open-source assistant on your own computer; each agent runs in a container of its own.
  - NanoClaw is a small open-source assistant that you run on your own machine; each agent runs in its own container, on the harness you choose. You talk to it
    from Slack, WhatsApp, Telegram, Discord and more, and its scheduled jobs message you back. Its maker's page: https://github.com/nanocoai/nanoclaw
  - Also found in the app by: nanoco.
- **Hermes Agent** (`hermes-agent`): An open-source agent by Nous Research that remembers, writes its own skills and runs scheduled tasks.
  - Hermes Agent is an open-source agent by Nous Research that runs on your own server or computer, or on a cloud machine, and is reached from Telegram,
    Discord, Slack, WhatsApp, Signal, email or a terminal. It keeps a memory across sessions, writes skills from what it has done and runs tasks on a schedule.
    Its maker's page: https://github.com/NousResearch/hermes-agent
  - Also found in the app by: nous research.
- **Instinct** (`instinct`): A personal assistant that you text or call; it acts in your apps and checks with you before it buys.
  - Instinct is a personal assistant that you text or call; it connects to your email, calendar and apps and uses a phone and a computer as you would. It lets
    you know if your flight is delayed and checks with you before it buys. Its maker's page: https://instinct.com/
  - Also found in the app by: spear street.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
