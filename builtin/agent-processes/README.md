# Agent processes

What an agent does as it works: plan, call tools, reflect, tidy its memory, start sub-agents, hand off and ask people.

**When to use it.** When you want to show what happens inside one agent's run, step by step. If it is enough to show that an agent does the work, see Agents or
Flow.

**How the shapes go together.** An agent loop is the whole cycle. To show its parts, put planning, tool call and reflection in that order. A handoff passes the
work on; when the agent must ask a person, it waits. Memory consolidation and dreaming come after the run.

- Pack `agent-processes`: 13 shapes, all in the category Agent processes (`superglass catalogue --group "Agent processes"`).
- In the app: the Library, under Agent processes.
- From a terminal: `superglass catalogue --pack agent-processes` prints this page.
- By id: `superglass add-shape <diagram> --concept agent-loop`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "agent-loop" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Session has the same outline: ellipse.

- **Agent loop** (`agent-loop`): Think, act, look at the result, repeat until the job is done.
  - Also found in the app by: react cycle.
- **Planning** (`planning`): Breaks a goal into steps before acting.
- **Tool call** (`tool-call`): Calls a tool and reads what comes back.
  - Also found in the app by: function calling.
- **Reflection** (`reflection`): Checks its own work and tries again when it falls short.
  - Also found in the app by: critique retry.
- **Self-learning loop** (`self-learning-loop`): Studies its own results and updates its skills, rules or memory.
- **Dreaming** (`dreaming`): Off-hours replay of past work to consolidate memory and find better ways.
- **Memory consolidation** (`memory-consolidation`): Turns what happened into lasting memory.
- **Context compaction** (`context-compaction`): Summarises a long conversation to make room for more.
  - Label: Compaction. Also found in the app by: summary compact.
- **Spawn sub-agents** (`spawn-sub-agents`): Starts helper agents to work in parallel.
  - Also found in the app by: subagents fan out workers.
- **Handoff** (`handoff`): Passes the work to another agent or to a person.
  - Also found in the app by: delegate transfer escalate.
- **Session** (`agent-session`): The agent's own record of one run: every model turn and every tool call.
  - Outline: box. Also found in the app by: transcript log trace.
- **Post to conversation** (`post-message`): The agent tells people something, through a tool call.
  - Also found in the app by: reply say announce.
- **Ask a person** (`ask-person`): The agent raises a question or an approval request and waits.
  - Also found in the app by: escalate.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
