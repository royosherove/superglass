# Agents

Agents by lifetime and by job, the runtime that holds one, and named always-on agents such as OpenClaw.

**When to use it.** When it matters which kind of agent does the work: how long it lives, what its job is or which product it is. If any agent will do, see
Flow.

**How the shapes go together.** An agent runtime is a zone that holds one agent. An orchestrator hands work to other agents, and a chief of staff runs them all.
Take a named product where the drawing is about that product: in a run it does what Always-on agent does.

- Pack `agents`: 20 shapes, all in the category Agents (`superglass catalogue --group Agents`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Agents.
- In the advanced UI: the Library, under Agents.
- From a terminal: `superglass catalogue --pack agents` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept ephemeral-agent`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"ephemeral-agent"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "agents"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Agent runtime has the same outline: cloud.

- **Ephemeral agent** (`ephemeral-agent`): Spins up for one task, then goes away.
  - Also found by: temporary worker subagent job.
- **Always-on agent** (`always-on-agent`): Runs all the time and picks up work as it arrives (OpenClaw style).
  - Also found by: daemon persistent background.
- **Orchestrator** (`orchestrator`): Plans the work and hands it out to other agents.
  - Also found by: planner coordinator supervisor router lead.
- **Chief of staff** (`chief-of-staff`): An agent that runs the other agents and keeps the whole factory on course.
  - Also found by: cos manager boss director head supervisor oversees governs runs factory.
- **Agent runtime** (`agent-runtime`): One agent's own isolated runtime: its loop, its state and its session, walled off from the others.
  - Outline: zone, which holds other shapes. Also found by: isolation.
- **Swarm** (`swarm`): Many copies of one agent working in parallel on one goal.
  - Also found by: fleet.
- **Reviewer agent** (`reviewer-agent`): Checks another agent's work, usually in one lane: correctness, security or tests.
  - Ends as approved or changed when a diagram runs.
- **Triage agent** (`triage-agent`): Sorts incoming work: removes duplicates, reproduces, labels, routes or parks.
  - Also found by: intake dedupe sorter.
- **CI fixer** (`ci-fixer-agent`): Follows a pull request, fixes CI failures and answers review comments, up to a limit.
  - Also found by: autofix babysit.
- **Verifier agent** (`verifier-agent`): Proves a change by using the product, and attaches the evidence.
  - Ends as passed or failed when a diagram runs. Also found by: qa tester proof.
- **Watchdog** (`watchdog`): Notices work that is stalled or going the wrong way, and resumes it or tells a person.
  - Also found by: supervisor stuck heartbeat.
- **OpenClaw** (`openclaw`): An open-source assistant on your own computer that you message from your chat apps.
  - OpenClaw is an open-source AI assistant that runs on your own computer, where it can open your files, drive your browser and run your tools. You message it
    from WhatsApp, Telegram, Slack, Discord and other chat apps. Its maker's page: https://openclaw.ai/
- **NVIDIA NemoClaw** (`nemoclaw`): NVIDIA's open stack that runs an agent such as OpenClaw or Hermes inside a sandbox with rules.
  - NVIDIA NemoClaw is an open-source stack that runs an agent such as OpenClaw or Hermes inside an NVIDIA OpenShell sandbox. It adds guided setup, managed
    inference and rules for what the agent may reach. Its maker's page: https://www.nvidia.com/en-us/ai/nemoclaw/
- **NanoClaw** (`nanoclaw`): A small open-source assistant on your own computer, with each agent in its own container.
  - NanoClaw is a small open-source assistant that you run on your own machine; each agent runs in its own container, on the harness you choose. You talk to it
    from Slack, WhatsApp, Telegram, Discord and more, and its scheduled jobs message you back. Its maker's page: https://github.com/nanocoai/nanoclaw
  - Also found by: nanoco.
- **Hermes Agent** (`hermes-agent`): An open-source agent by Nous Research that remembers and writes its own skills.
  - Hermes Agent is an open-source agent by Nous Research that runs on your own server or computer, or on a cloud machine, and is reached from Telegram,
    Discord, Slack, WhatsApp, Signal, email or a terminal. It keeps a memory across sessions, writes skills from what it has done and runs tasks on a schedule.
    Its maker's page: https://github.com/NousResearch/hermes-agent
  - Also found by: nous research.
- **Instinct** (`instinct`): A personal assistant that you text or call, and that checks with you before it buys.
  - Instinct is a personal assistant that you text or call; it connects to your email, calendar and apps and uses a phone and a computer as you would. It lets
    you know if your flight is delayed and checks with you before it buys. Its maker's page: https://instinct.com/
  - Also found by: spear street.
- **Claude Duet** (`claude-duet`): An agent for work by Anthropic that briefs you each morning and works while you are away.
  - Claude Duet is an app by Anthropic in which Claude works as a proactive agent: it sends you a brief each morning, picks up tasks before you ask and keeps
    working while you are away. It uses its own computer in the cloud and is designed to check with you before actions like sending a sensitive message or
    making a payment. Its maker's page: https://claude.com/product/claude-duet
- **Grok Bot** (`grok-bot`): Always-on AI teammates with their own computer that work with you in Slack or Teams.
  - Grok Bot is a team of always-on AI teammates that have their own computer and work in your tools as you do. You work with them in Slack or Teams, and they
    check in when your approval is needed. Its maker's page: https://grok.com/product/bot
- **Meta Muse** (`meta-muse`): A personal AI agent by Meta that you message in its app or in WhatsApp.
  - Meta Muse is the personal AI agent that Meta calls Muse: you give it a goal or a task in the Muse app or in WhatsApp, by message or by voice. It runs on its
    own computer in the cloud, Muse Secure VM, and asks for your approval before it sends an email or makes a purchase. Its maker's page: https://muse.ai/
- **OpenAI dots** (`openai-dots`): An always-on agent by OpenAI with its own cloud computer that you reach in ChatGPT or Slack.
  - OpenAI dots is the always-on agent that OpenAI calls a dot: it has its own cloud computer and works toward your goals in the apps you connect. You reach
    your dot in ChatGPT or Slack. Its maker's page: https://openai.com/index/introducing-dots/

Grok Bot, Meta Muse and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo
files; the pictures of Grok Bot and Meta Muse recall the logos of their makers so that you can tell the products. Superglass is not affiliated with the makers
or endorsed by them. To use a logo that you have the right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
