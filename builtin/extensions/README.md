# Extensions

What an agent is given so it can do more: skills, plugins, tools, hooks, standing rules, commands and custom agents.

**When to use it.** When you want to show what an agent was given so that it can do more: the tools it calls, the know-how it loads and the rules it follows.

**How the shapes go together.** A plugin bundles skills, tools and settings. Skills are kept in the skill registry. Where there is a tool gateway, every call to
a tool or an MCP server goes through it. A hook runs by itself at set points. Rules and steering always apply.

- Pack `extensions`: 9 shapes, all in the category Extensions (`superglass catalogue --group Extensions`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Extensions.
- In the advanced UI: the Library, under Extensions.
- From a terminal: `superglass catalogue --pack extensions` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept skill`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"skill"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "extensions"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- A Tool gateway here usually goes with: Tools (`mcp-server`). An MCP server here usually goes with: Tool gateway in front (`tool-gateway`).
- Packs with shapes of the same category: [Kiro](../kiro/README.md), [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Skill** (`skill`): Packaged know-how an agent loads when it needs it.
  - Outline: rounded box.
- **Plugin** (`plugin`): A bundle of skills, tools and settings an agent can install.
  - Outline: rounded box. Also found by: extension addon.
- **Tool or MCP server** (`mcp-server`): A capability agents can call: an MCP server, an API or a CLI.
  - Outline: box. Label: MCP server. Also found by: integration function.
- **Hook** (`hook`): Code that runs by itself at set points in an agent's work.
  - Outline: rounded box.
- **Rules and steering** (`steering`): Standing instructions the agent always follows.
  - Outline: rounded box. Label: Rules. Also found by: instructions guidelines.
- **Command** (`saved-command`): A saved prompt people run by name.
  - Outline: rounded box. Also found by: slash prompt.
- **Custom agent** (`custom-agent`): A named agent with its own instructions and tools.
  - Outline: rounded box. Also found by: persona subagent.
- **Tool gateway** (`tool-gateway`): One governed door to every tool, with tool search in place of loading every description.
  - Outline: hexagon. Also found by: mcp proxy.
- **Skill registry** (`skill-registry`): The shared, versioned library of skills, with review and evals.
  - Outline: cylinder. Also found by: catalog marketplace.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
