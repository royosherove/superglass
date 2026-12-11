# Kiro

Kiro's interfaces as shapes: the IDE, the CLI, web and mobile sessions, a crew, Kiro inside other editors and a Power.

- Pack `kiro`: 9 shapes, in the categories Harnesses (`superglass catalogue --group Harnesses`) and Extensions (`--group Extensions`).
- In the app: the Library, under Kiro.
- By id: `superglass add-shape <diagram> --concept kiro-ide`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "kiro-ide" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same categories: [Extensions](../extensions/README.md), [Harnesses](../harnesses/README.md), [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Kiro Power has the same outline: box.

- **Kiro IDE** (`kiro-ide`): Agentic coding in the Kiro IDE.
  - Category: Harnesses.
- **Kiro CLI** (`kiro-cli`): Kiro agents in the terminal.
  - Category: Harnesses.
- **Kiro web session** (`kiro-web`): A Kiro agent session running in the browser.
  - Category: Harnesses.
- **Kiro Mobile** (`kiro-mobile`): Kiro cloud sessions followed and steered on a phone.
  - Category: Harnesses.
- **Kiro Crew** (`kiro-crew`): A standing team of Kiro agents that watches for work and acts on it.
  - Category: Harnesses.
- **Kiro for VS Code** (`kiro-vscode`): Kiro as an extension inside VS Code.
  - Category: Harnesses.
- **Kiro in an ACP editor** (`kiro-acp`): Kiro inside JetBrains, Zed or another editor, over the Agent Client Protocol.
  - Category: Harnesses. Label: Kiro ACP editor.
- **Kiro headless** (`kiro-headless`): Kiro CLI run without a person, in a CI/CD pipeline or an automation script.
  - Category: Harnesses. Also found in the app by: ci cd pipeline automation.
- **Kiro Power** (`kiro-power`): A Kiro Power: tools and know-how packaged together and loaded on demand.
  - Outline: rounded box. Category: Extensions.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
