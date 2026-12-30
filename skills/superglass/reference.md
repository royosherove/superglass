# Superglass reference: which page to open

Each page is short enough to read whole. From a shell: `superglass skill show <page>`. With tools alone: the resource of that name.

| Open | For |
| --- | --- |
| `run-and-commands.md` | Start the app, where a command works, every command with its options, exit codes, `--json`, and several agents on one diagram. |
| `mcp-tools.md` | Every MCP tool with its arguments and what it answers, and the agent chat of the app. |
| `shape-operations.md` | How a list of operations is written (the rules of every batch), then every field of a shape and of a layer. |
| `connector-operations.md` | Connectors and their routes, Sankey diagrams and `layout`: every field, how a line looks and moves, and the measures for placing by hand. |
| `change-and-look.md` | Change many shapes by one rule, the settings of the drawing, your own colours, font and logo, a dark look, another notation, a legend. |
| `large-diagrams.md` | What a large diagram needs, by command, tool and operation; what `layout` and `check` answer; diagrams inside shapes and copies of a diagram. |
| `shape-catalogue.md` | The sizes of the kinds, the ids of the concepts and of AWS's services, and a shape of your own that stands in 3D (`parts`). |
| `read-an-outline.md` | What each line of `outline` and `get_diagram` says, and the field to send to change it. |
| `show-the-view.md` | Show something to the person without changing the diagram: select, zoom, layers, a presentation, a saved view. |
| `phases-and-movies.md` | Phases, scenarios, stories, movies and decisions: what each is and what makes it. |
| `factories.md` | A diagram as a factory that runs: its rules, commands and fields, many runs at once, a recorded run. |
| `run-a-factory.md` | One worked example from the drawing to the verdict, what is left to fix, and a story inside a shape. |
| `factory-definition.md` | What each place of a software factory needs, with no product chosen, drawn and saved as a file. |
| `export-options.md` | Every format and option of an export, pictures for slides, and videos. |

Many diagrams, or diagrams inside shapes, from start to end: `big-job.md`. A diagram that a person has open: `connect.md`. A live diagram in a web page: `embed.md`.

## Which page has an operation

| Page | Operations |
| --- | --- |
| `shape-operations.md` | `addLayer` `updateLayer` `removeLayer` `mergeLayers` `splitLayer` `addShape` `updateShape` `removeShape` `moveToLayer` `copyShapes` `groupShapes` `ungroupShapes` `alignShapes` |
| `connector-operations.md` | `connect` `updateConnector` `removeConnector` `addLoop` `updateLoop` `removeLoop` `setSankey` `removeSankey` `layout` `fix` |
| `change-and-look.md` | `updateWhere` `addLegend` `setSettings` `setNotation` `rename` |
| `large-diagrams.md` | `createSubDiagram` `insertDiagram` `updateFromOriginal` `linkSubDiagram` `wrapShapes` `unwrapShape` `moveInto` |
| `show-the-view.md` | `saveView` `removeView` |
| `phases-and-movies.md` | `setMovie` `removeMovie` `setFactory` `markIntended` `setDecision` `removeDecision` `setPhase` `removePhase` |
| `factories.md` | `setScenario` `removeScenario` `adoptWhatIf` `setWorkKind` `removeWorkKind` |

One operation alone, with its fields and an example: `superglass apply --help <its name>`, or tool `get_catalogue {operation: "<its name>"}`.
