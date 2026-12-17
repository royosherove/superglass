# Open a file from another diagram tool

Superglass opens a file that was made in another diagram tool as a new diagram. Your file is not changed.
[SECURITY.md](../SECURITY.md#what-superglass-reads-from-a-file-of-another-diagram-tool) says what is read of
such a file.

## Four ways to open one

- **File menu**: choose "Open diagram", or press Ctrl+O (Cmd+O on a Mac), and pick the file. If you do not see
  a File menu, look under "Menu".
- **Drop**: drop the file on the drawing.
- **Command line**: `superglass new --from plan.drawio` makes a new diagram from the file
  ([the command line](cli.md)).
- **Your agent**: over MCP, `create_diagram` with `fromFile` and the path of the file
  ([the MCP server](mcp.md)).

## Formats that open

| Format | File endings | Layout | Largest file that opens |
| --- | --- | --- | --- |
| draw.io | `.drawio`, `.dio`, `.xml` | As in the file | 32 MB, with 1,000 shapes and 1,000 connectors |

### draw.io

A draw.io file opens with its shapes where they stood and the connectors between them.
[Open a draw.io file](draw-io.md) says what you get, what is left out, how a file with several pages opens,
and how the command line or an agent makes one page alone.
