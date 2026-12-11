# Harnesses

The programs that an agent runs in: named products for the terminal, the desktop and the editor, and general ones.

**When to use it.** When you want to show the program that an agent runs in: a coding agent in a terminal, an editor, a desktop app or a cloud session.

**How the shapes go together.** Take a named product where the drawing is about that product. Take IDE, terminal agent or cloud agent session where any such
program would do. Kiro and Strands have packs of their own.

- Pack `harnesses`: 13 shapes, all in the category Harnesses (`superglass catalogue --group Harnesses`).
- In the app: the Library, under Harnesses.
- From a terminal: `superglass catalogue --pack harnesses` prints this page.
- By id: `superglass add-shape <diagram> --concept claude-code`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "claude-code" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same category: [Kiro](../kiro/README.md), [Strands](../strands/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here has the same outline: box.

- **Claude Code** (`claude-code`): Claude as a coding agent in the terminal, IDE, desktop or web.
  - Also found in the app by: anthropic.
- **Claude Desktop** (`claude-desktop`): The Claude desktop app.
  - Also found in the app by: anthropic.
- **ChatGPT Desktop** (`chatgpt-desktop`): The ChatGPT desktop app.
  - Also found in the app by: openai gpt.
- **Codex CLI** (`codex-cli`): OpenAI Codex as a coding agent in the terminal.
  - Also found in the app by: openai.
- **DeepSeek harness** (`deepseek-harness`): A coding harness driving DeepSeek models.
- **Gemini CLI** (`gemini-cli`): Gemini as a coding agent in the terminal.
  - Also found in the app by: google.
- **Cursor** (`cursor`): Agentic coding in the Cursor editor.
- **VS Code with Copilot** (`vscode-copilot`): GitHub Copilot agents inside VS Code.
  - Label: VS Code + Copilot. Also found in the app by: github microsoft.
- **Windsurf** (`windsurf`): Agentic coding in the Windsurf editor.
- **OpenCode** (`opencode`): An open-source coding agent for the terminal.
- **IDE** (`ide`): Any editor with an agent built in.
  - Also found in the app by: editor.
- **Terminal agent** (`terminal-agent`): Any coding agent that runs in a terminal.
  - Label: CLI agent. Also found in the app by: shell command line.
- **Cloud agent session** (`cloud-session`): An agent working in a hosted sandbox, away from anyone's laptop.
  - Label: Cloud session.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
