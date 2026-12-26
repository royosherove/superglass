# Triggers

What starts a run: a message, a new ticket, a schedule, a webhook, a code push, a failed build, an alarm, a manual run.

**When to use it.** When you want to show what starts a run: an event, a set time or a person. For the ticket or the pull request itself, as a piece of work,
see Work and code.

**How the shapes go together.** A trigger comes first: connect it to what it starts. Take the plain trigger where no other fits. A listener reads an event
stream and turns its events into signals. A monitor watches for one condition and wakes an agent when it fires.

- Pack `triggers`: 18 shapes, all in the category Triggers (`superglass catalogue --group Triggers`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Triggers.
- In the advanced UI: the Library, under Triggers.
- From a terminal: `superglass catalogue --pack triggers` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept trigger`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"trigger"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "triggers"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A trigger here usually goes with: Agent (`agent`), Guardrail (`guardrail`). An Event stream here usually goes with: Listener (`listener`).
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Google Cloud services](../gcp/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Event stream and Listener has the same outline: ellipse. Every shape here but Listener starts work when a diagram runs.

- **Trigger** (`trigger`): Anything that starts a run.
  - Also found by: start kick off.
- **Webhook** (`webhook`): Another system calls a URL and the run starts.
  - Also found by: http callback.
- **Schedule or routine** (`schedule`): Runs at set times: a cron job or a daily routine.
  - Label: Schedule. Also found by: cron timer nightly.
- **Chat message** (`chat-message`): Someone asks in a channel or mentions the agent.
  - Also found by: mention.
- **New ticket** (`new-ticket`): An issue or task is created or assigned.
  - Also found by: issue jira.
- **Pull request event** (`pr-event`): A pull request is opened, updated or commented on.
  - Label: PR event. Also found by: review.
- **Code push** (`code-push`): A commit lands on a branch.
  - Also found by: commit git.
- **Failed build** (`failed-build`): A pipeline or a test run fails.
  - Also found by: ci broken red.
- **Alarm** (`alarm`): Monitoring raises an alarm or an incident opens.
  - Also found by: alert incident pager.
- **Incoming email** (`incoming-email`): A message arrives in a mailbox the agent watches.
  - Also found by: mail inbox.
- **Event or queue message** (`event-message`): A message arrives on a queue or an event bus.
  - Label: Event. Also found by: kafka sqs bus.
- **File change** (`file-change`): A file or a document is added or changed.
  - Also found by: upload watch.
- **API call** (`api-call`): Another program calls the agent directly.
  - Also found by: request invoke.
- **Manual run** (`manual-run`): A person starts it by hand.
- **Handoff from an agent** (`agent-handoff`): Another agent hands work over.
  - Label: Agent handoff.
- **Event stream** (`event-stream`): A live feed from outside: a WebSocket, a Kafka topic, database changes, a mailbox.
  - Outline: pipe. Also found by: cdc firehose sse.
- **Listener** (`listener`): Subscribes to a stream and turns events into signals; an agent can write one on the spot.
  - Outline: hexagon. Also found by: subscriber consumer watcher.
- **Monitor** (`monitor`): A watch for one condition, often urgent and for a limited time, that wakes an agent when it fires.
  - Also found by: alert poll.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
