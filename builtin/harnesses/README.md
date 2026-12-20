# Harnesses

The programs that an agent runs in: named products for the terminal, the desktop and the editor, and general ones.

**When to use it.** When you want to show the program that an agent runs in: a coding agent in a terminal, an editor, a desktop app or a cloud session.

**How the shapes go together.** Take a named product where the drawing is about that product. Take IDE, terminal agent or cloud agent session where any such
program would do. Kiro and Strands have packs of their own.

- Pack `harnesses`: 13 shapes, all in the category Harnesses (`superglass catalogue --group Harnesses`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Harnesses.
- In the advanced UI: the Library, under Harnesses.
- From a terminal: `superglass catalogue --pack harnesses` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept claude-code`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"claude-code"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "harnesses"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- An agent here usually goes with: Memory (`long-term-memory`), Sandbox (`sandbox`), a trigger (`trigger`), Model (`model`), Tools (`mcp-server`).
- Packs with shapes of the same category: [Kiro](../kiro/README.md), [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here has the same outline: box.

- **Claude Code** (`claude-code`): Claude as a coding agent in the terminal, IDE, desktop or web.
  - Also found by: anthropic.
- **Claude Desktop** (`claude-desktop`): The Claude desktop app.
  - Also found by: anthropic.
- **ChatGPT Desktop** (`chatgpt-desktop`): The ChatGPT desktop app.
  - Also found by: openai gpt.
- **Codex CLI** (`codex-cli`): OpenAI Codex as a coding agent in the terminal.
  - Also found by: openai.
- **DeepSeek harness** (`deepseek-harness`): A coding harness driving DeepSeek models.
- **Gemini CLI** (`gemini-cli`): Gemini as a coding agent in the terminal.
  - Also found by: google.
- **Cursor** (`cursor`): Agentic coding in the Cursor editor.
- **VS Code with Copilot** (`vscode-copilot`): GitHub Copilot agents inside VS Code.
  - Label: VS Code + Copilot. Also found by: github microsoft.
- **Windsurf** (`windsurf`): Agentic coding in the Windsurf editor.
- **OpenCode** (`opencode`): An open-source coding agent for the terminal.
- **IDE** (`ide`): Any editor with an agent built in.
  - Also found by: editor.
- **Terminal agent** (`terminal-agent`): Any coding agent that runs in a terminal.
  - Label: CLI agent. Also found by: shell command line.
- **Cloud agent session** (`cloud-session`): An agent working in a hosted sandbox, away from anyone's laptop.
  - Label: Cloud session.

Claude Code and the other product names and logos belong to their owners. The shapes in this pack are Superglass's own drawings, not the makers' logo files; the
pictures of Claude Code, Gemini CLI, ChatGPT Desktop and VS Code with Copilot recall the logos so that you can tell the products. Superglass is not affiliated
with the makers or endorsed by them. To use a logo that you have the right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
