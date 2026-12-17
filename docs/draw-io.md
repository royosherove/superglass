# Open a draw.io file

Superglass opens a draw.io file as a new diagram: its shapes become boxes where they stood, with the connectors
between them and their labels, in Superglass's own colours. Your draw.io file is not changed.

## Four ways to open one

- **File menu**: choose "Open diagram", or press Ctrl+O (Cmd+O on a Mac), and pick the file. In the simple UI,
  the File menu is under "Menu".
- **Drop**: drop the file on the drawing. Superglass converts it at once, and a progress bar shows the name of
  the file and how far the conversion is.
- **Command line**: `superglass new --from-drawio plan.drawio`. Add `--dry-run` to look first: nothing is
  made. [cli.md](cli.md) has the options.
- **AI agent**: the MCP tool `create_diagram` takes `fromDrawio` with the `path` of a `.drawio`, `.dio` or
  `.xml` file. [mcp.md](mcp.md) has the call.

## What you get

- In the app, the diagram opens in a tab of its own. When you save it, Superglass writes a new file.
- The command line and the agent save the new diagram with your other diagrams.
- Superglass reads the first page of the file, whether draw.io saved it plain or compressed.
- Each way says what was left out, such as icons and pictures: the app in a message, the command line and the
  agent in their answer.

[SECURITY.md](../SECURITY.md#what-superglass-reads-from-a-drawio-file) lists what is read and every limit.
