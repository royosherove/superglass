# Extensions

What an agent is given so it can do more: skills, plugins, tools, hooks, standing rules, commands and custom agents.

**When to use it.** When you want to show what an agent was given so that it can do more: the tools it calls, the know-how it loads and the rules it follows.

**How the shapes go together.** A plugin bundles skills, tools and settings. Skills are kept in the skill registry. Where there is a tool gateway, every call to
a tool or an MCP server goes through it. A hook runs by itself at set points. Rules and steering always apply.

- Pack `extensions`: 9 shapes, all in the category Extensions (`superglass catalogue --group Extensions`).
- In the app: the Library, under Extensions.
- From a terminal: `superglass catalogue --pack extensions` prints this page.
- By id: `superglass add-shape <diagram> --concept skill`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "skill" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- A Tool gateway here usually goes with: Tools (`mcp-server`).
- Packs with shapes of the same category: [Kiro](../kiro/README.md), [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Skill** (`skill`): Packaged know-how an agent loads when it needs it.
  - Outline: rounded box.
- **Plugin** (`plugin`): A bundle of skills, tools and settings an agent can install.
  - Outline: rounded box. Also found in the app by: extension addon.
- **Tool or MCP server** (`mcp-server`): A capability agents can call: an MCP server, an API or a CLI.
  - Outline: box. Label: MCP server. Also found in the app by: integration function.
- **Hook** (`hook`): Code that runs by itself at set points in an agent's work.
  - Outline: rounded box.
- **Rules and steering** (`steering`): Standing instructions the agent always follows.
  - Outline: rounded box. Label: Rules. Also found in the app by: instructions guidelines.
- **Command** (`saved-command`): A saved prompt people run by name.
  - Outline: rounded box. Also found in the app by: slash prompt.
- **Custom agent** (`custom-agent`): A named agent with its own instructions and tools.
  - Outline: rounded box. Also found in the app by: persona subagent.
- **Tool gateway** (`tool-gateway`): One governed door to every tool, with tool search in place of loading every description.
  - Outline: hexagon. Also found in the app by: mcp proxy.
- **Skill registry** (`skill-registry`): The shared, versioned library of skills, with review and evals.
  - Outline: cylinder. Also found in the app by: catalog marketplace.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
