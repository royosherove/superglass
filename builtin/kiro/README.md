# Kiro

Kiro's interfaces as shapes: the IDE, the CLI, web and mobile sessions, a crew, Kiro inside other editors and a Power.

**When to use it.** When the drawing is about Kiro: which of its interfaces a person or a pipeline works through. For other coding agents, see Harnesses.

**How the shapes go together.** Take the shape of the interface where the work is done: the IDE, the CLI, a web session or Kiro inside another editor. Kiro
headless is the CLI with no person at it. A Kiro Power is not an interface: it is what an agent loads.

- Pack `kiro`: 9 shapes, in the categories Harnesses (`superglass catalogue --group Harnesses`) and Extensions (`--group Extensions`). `--group` lists a whole
  category, from every pack.
- In the simple UI: the button "Shape…", under Kiro.
- In the advanced UI: the Library, under Kiro.
- From a terminal: `superglass catalogue --pack kiro` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept kiro-ide`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>` makes
  one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"kiro-ide"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "kiro"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same categories: [Extensions](../extensions/README.md), [Harnesses](../harnesses/README.md), [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Kiro Power has the same outline: box. Every shape here but Kiro Power is in the category Harnesses.

- **Kiro IDE** (`kiro-ide`): Agentic coding in the Kiro IDE.
- **Kiro CLI** (`kiro-cli`): Kiro agents in the terminal.
- **Kiro web session** (`kiro-web`): A Kiro agent session running in the browser.
- **Kiro Mobile** (`kiro-mobile`): Kiro cloud sessions followed and steered on a phone.
- **Kiro Crew** (`kiro-crew`): A standing team of Kiro agents that watches for work and acts on it.
- **Kiro for VS Code** (`kiro-vscode`): Kiro as an extension inside VS Code.
- **Kiro in an ACP editor** (`kiro-acp`): Kiro inside JetBrains, Zed or another editor, over the Agent Client Protocol.
  - Label: Kiro ACP editor.
- **Kiro headless** (`kiro-headless`): Kiro CLI run without a person, in a CI/CD pipeline or an automation script.
  - Also found by: ci cd pipeline automation.
- **Kiro Power** (`kiro-power`): A Kiro Power: tools and know-how packaged together and loaded on demand.
  - Outline: rounded box. Category: Extensions.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
