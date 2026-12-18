# Agent processes

What an agent does as it works: plan, call tools, reflect, tidy its memory, start sub-agents, hand off and ask people.

**When to use it.** When you want to show what happens inside one agent's run, step by step. If it is enough to show that an agent does the work, see Agents or
Flow.

**How the shapes go together.** An agent loop is the whole cycle. To show its parts, put planning, tool call and reflection in that order. A handoff passes the
work on; when the agent must ask a person, it waits. Memory consolidation and dreaming come after the run.

- Pack `agent-processes`: 13 shapes, all in the category Agent processes (`superglass catalogue --group "Agent processes"`). `--group` lists a whole category,
  from every pack.
- In the simple UI: the button "Shape…", under Agent processes.
- In the advanced UI: the Library, under Agent processes.
- From a terminal: `superglass catalogue --pack agent-processes` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept agent-loop`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"agent-loop"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "agent-processes"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Session has the same outline: ellipse.

- **Agent loop** (`agent-loop`): Think, act, look at the result, repeat until the job is done.
  - Also found by: react cycle.
- **Planning** (`planning`): Breaks a goal into steps before acting.
- **Tool call** (`tool-call`): Calls a tool and reads what comes back.
  - Also found by: function calling.
- **Reflection** (`reflection`): Checks its own work and tries again when it falls short.
  - Also found by: critique retry.
- **Self-learning loop** (`self-learning-loop`): Studies its own results and updates its skills, rules or memory.
- **Dreaming** (`dreaming`): Off-hours replay of past work to consolidate memory and find better ways.
- **Memory consolidation** (`memory-consolidation`): Turns what happened into lasting memory.
- **Context compaction** (`context-compaction`): Summarises a long conversation to make room for more.
  - Label: Compaction. Also found by: summary compact.
- **Spawn sub-agents** (`spawn-sub-agents`): Starts helper agents to work in parallel.
  - Also found by: subagents fan out workers.
- **Handoff** (`handoff`): Passes the work to another agent or to a person.
  - Also found by: delegate transfer escalate.
- **Session** (`agent-session`): The agent's own record of one run: every model turn and every tool call.
  - Outline: box. Also found by: transcript log trace.
- **Post to conversation** (`post-message`): The agent tells people something, through a tool call.
  - Also found by: reply say announce.
- **Ask a person** (`ask-person`): The agent raises a question or an approval request and waits.
  - Also found by: escalate.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
