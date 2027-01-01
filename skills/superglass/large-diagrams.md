# Large diagrams, and diagrams inside shapes

What a large diagram needs, by command, tool and operation; what a layout and a check answer; and the operations for a diagram inside a shape.

## What an agent needs for a large diagram

| Need | Command line | MCP tool | Operation / API |
| --- | --- | --- | --- |
| What is wrong with the picture, in words | `superglass check <diagram>` (exit 4 when something is); `--in g2` for one diagram alone; `superglass check --all`, or several ids, for many in one answer (`--json`: `results`, one for each). `--json` gives each finding its `cures` | `check_diagram` (`diagram`) | `GET /api/diagrams/:id/check` (`?diagram=g2`) |
| What the drawing shows as a threat model | `superglass threats <diagram>` (exit 4 when something is worth fixing) | `get_threat_model` (`only`) | `GET /api/diagrams/:id/threat-model` |
| Take back a change (the last 50 states; no redo) | `superglass undo <diagram>` | `undo_change` | `POST /api/diagrams/:id/undo` |
| Try without changing, or without making (`new`) | `new --dry-run`, `apply --dry-run`, `layout --dry-run` | `dryRun: true` | `POST …/ops?dryRun=1`; `"dryRun": true` in `POST /api/diagrams` |
| Write only what leaves no warning (what a layout leaves is for the check) | `new`, `apply`, `scenario … --from` with `--strict` | `strict: true` on `create_diagram`, `apply_ops`, `set_scenario` | `POST …/ops?strict=1`; `"strict": true` in `POST /api/diagrams` |
| Put a shape in a zone | `add-shape --zone <zone>` | `add_shapes` `in` | `addShape` / `updateShape` `"in"` (`null` takes it out) |
| Change many shapes at once | | | `updateShape` `"shapes": [..]` or `"shapes": "all"` |
| Say on a shape or a connector what it is for (the words its card shows) | `superglass apply` | `add_shapes`, `connect_shapes`, `apply_ops` | `"explanation"` on `addShape`, `updateShape`, `connect`, `updateConnector` (`null` takes it off; facts and notes show on no card) |
| Change everything that matches a rule | `superglass apply` | `update_where` | `updateWhere` `{ shapes \| connectors, set, everywhere? }`: the result has `matched` and `ids` |
| Turn a shape into another concept | `superglass apply` | `apply_ops`, `update_where` | `updateShape` / `updateWhere` `"concept"`: drawn as the theme draws it |
| Write the same drawing as a C4 model, as a threat model or in plain shapes, and back | `superglass apply` | `apply_ops` | `setNotation` `"to"`: `c4`, `threat`, `plain`, `none` |
| The pictures the diagram is drawn with | `superglass apply`; sizes: `catalogue --theme` | `apply_ops`; sizes: `get_catalogue {id}` | `setSettings` `"shapeTheme"`: `tiles`, `notation`, `schematic`, `slate`, `pictograms`, `silhouettes`, `factory-floor`, `hand-drawn`, `classic` |
| A picture of your own for a shape | `add-shape --svg <file> [--standing]` | `add_shapes` `artSvg` | `addShape` `"artSvg"`: SVG text, a `viewBox` and plain filled shapes; to change it later, `updateShape` `"artSvg"` (the shape keeps its connectors and its steps) |
| Move a connector end | `superglass apply` | `apply_ops` | `updateConnector` `"from"` / `"to"` (another shape), `"fromOffset"` / `"toOffset"` (-1 … 1 along a side n, s, e, w) |
| What the person is looking at; changing it | `superglass view <diagram> …` | `get_view`, `select`, `show_only`, `show_all`, `focus_layers`, `set_view`, `open_inner_diagram`, `close_inner_diagram`, `say` | `GET` / `POST /api/diagrams/:id/ui` |
| Route a connector | `connect --from-side --to-side --waypoints`, `update-connector` | `connect_shapes` `fromSide` `toSide` | `connect` / `updateConnector` |
| A diagram inside a shape | `superglass explode <diagram> <shape>` | `apply_ops` | `createSubDiagram` |
| A copy of a diagram that exists, inside a shape | `superglass explode <diagram> <shape> --from <diagram or file>`, `superglass apply` | `apply_ops`, `create_diagram` `ops` | `insertDiagram` |
| Bring such a copy up to date from its original | `superglass apply`; every diagram of the workspace: `superglass apply --all` | `apply_ops` | `updateFromOriginal` |
| Which shape inside a connector goes in at or comes out of | `connect --to-inside --from-inside`, `update-connector` | `connect_shapes` `toInside` `fromInside` | `connect` / `updateConnector` `"toInside"` / `"fromInside"` (`null` takes it off) |
| Unwrap a shape: its diagram inside comes back out | `superglass apply` | `apply_ops` | `unwrapShape` |
| Group shapes of one layer, or ungroup them | `superglass apply` | `apply_ops` | `groupShapes`, `ungroupShapes` |
| Line shapes up or space them evenly | `superglass apply` | `apply_ops` | `alignShapes` |
| Rename a layer | `superglass rename-layer <diagram> <layer> <name>` | `apply_ops` | `updateLayer` |
| Arrange a tidy diagram anyway | `layout --force` | `layout_diagram` `force` | `layout` `"force": true` |
| Arrange some shapes alone | `layout --shapes a,b` | `layout_diagram` `shapes` | `layout` `"shapes": ["a", "b"]` |
| Cure what the check finds, with no shape moved | `superglass check <diagram> --fix` (or `--all --fix`; `--dry-run` only says what it would do) | `apply_ops` | `fix`, with `"everywhere": true` for every diagram. A person: Fix lines and layers in the list of commands, for the diagram that is open |
| Tidy the connectors alone, all of them or the ones named | `superglass apply` | `apply_ops` | `layout` `"connectorsOnly": true`, with `"connectors": [ids]` for those alone |
| Read layers that lie over one another in the flat view | `superglass apply`; for one picture `screenshot --view 2d --layers-apart` | `apply_ops`; `screenshot_diagram` `layersApart` | `setSettings` `"layersApart": true`, and `layout` then stands each shape over its partner on the layer below; export option `layersApart` |
| One layer, or a close-up | `screenshot --layer`, `--shapes a,b`, `export --layer` | `screenshot_diagram` `layer`, `shapes` | export options `layer`, `shapes` |
| Labels facing the camera in a picture | `screenshot --labels billboard` (default) | `labels` | export option `labelMode`; the name under a picture shape still lies (one too small to read is drawn again facing the screen) unless its own `style` says `"labelMode": "billboard"`; a name whose tag would cover a text, a sticky note or the label of an earlier shape is plain words on or beside its shape; a shape whose `style` sets its own `labelMode` keeps it |
| Every name lying as the diagram has it, none on a tag | `screenshot --labels flat` | `labels` `"flat"` | export option `labelMode`: `flat`; it also lays the name of a shape that sets its own `labelMode`. `document` is the diagram as it is set, and such a shape keeps its own |
| Close in on a step of a scenario | `screenshot --scenario … --beat n --shapes a,b` | `screenshot_diagram` `scenario`, `beat`, `shapes` | export options `scenario`, `beat`, `shapes` |
| Stop the server | `superglass stop` | | |

`layout` answers with `findings` (how many things the check still finds; left out when a layout with `shapes`
gave up finding room: run the check), `rerouted` (connectors it gave sides to; with `connectorsOnly` the connectors that the tidy changed, with the counts in `say`), `bent` (connectors it gave bend points round a shape), `labelsMoved` (connectors whose words it moved along the line, off a shape or away from other words), `spacing` (the wider gaps it took where the usual ones hid something in 3D), `sidesReset` (connectors whose sides went back to automatic: set them again with `updateConnector`) and `kept: true` when it left a tidy diagram alone. The findings are `overlap`, `stacked` (shapes of different
layers on top of each other in 2D: where layers lie over one another the check says first how many of its findings come from
that, and the one operation that cures them, `setSettings` with `"layersApart": true`), `through`, `shared`, `label`, `words-over` (two labels on each other), `empty-zone`, `tight-label` (a label the app
cannot fit on its shape even at its smallest letters), `name-covered` (a shape covers the name written under
another: its sentence ends in the move that uncovers it), `loop` (a connector that doubles back, crosses itself or
goes round its own end: its sentence ends in the operation that straightens it, or says what else to do where that
operation brings something else to fix; `layout` straightens those of the
shapes that it arranges and does not count the rest) and
`crowded-loop` (a loop that has no room beside another loop at a shape the two share, or that cannot be seen: its
sentence says which shape to move; `layout` does not count it either) and `sankey-crowded` (a column of a Sankey
holds more bars than its frame has room to name; `layout` does not count it). `superglass check` / `check_diagram` also
finds `empty-layer` on every level: the first layer of a diagram, `Layer 1`, left empty stands as a blank sheet in 3D,
and the sentence ends in the operation that removes it. It finds `name-unread` too: a name whose `textColor` cannot be told
from what it stands on (a contrast under 3), with the operation that lets the app choose; `fix` leaves it, since a colour
is yours to choose. The batch that gives such a colour says it at once, in its warnings. And it finds `copy-behind`: a copy
inside a shape whose original has changed, with the `updateFromOriginal` that brings it up to date (`fix` leaves it). A Sankey with bars that take in and send on unequal amounts,
a layer that you named with nothing on it yet and an empty diagram inside a shape are notes under `Noted, nothing to fix:`,
not findings. So is what is hard to read. In 3D: a shape more than half behind another, a name or the words of a connector
that a shape hides, words on an arrowhead, a line through a name, and names of two layers that run into each other. In both
views: two connector labels that read as one. In the flat view: a label that nearly touches something. Each note says what
gives room; one about a label ends in the operation to send where its line has a free place. 3D is judged from the start
view, or from the usual one where the diagram has none: what another view hides only a picture shows.

Sizes for placing by hand: `superglass catalogue --all` and `get_catalogue` list every kind (width x depth x height) and
every concept (width x depth, and its colour) as a new shape of it is made; `superglass outline` says where each shape
is.

## Diagrams inside shapes: the operations

`!` marks a required field. The rules of every batch: `shape-operations.md`, "Operations".

| `op` | Fields |
| --- | --- |
| `createSubDiagram` | `shape`!, `name`, `id` (a new, empty diagram; returns its id; `created: false` when the shape already had one) |
| `insertDiagram` | `shape`!, then `from` (the id or the file name of a diagram of the workspace) or `document` (a whole drawing, for one that is not in the workspace), `name` (left out: the name of the original), `id` (of the diagram inside), `replace` (`true`: takes the place of a diagram with shapes that the shape has already; an empty one gives way without it), `phase` (which phase of the original is copied, by its name), `with` (`["stories", "decisions"]`, or one of the two: they come along, told of the copy). Puts a copy of that diagram inside the shape, with every diagram inside it, its pictures and its explanations. `id` in the result is the diagram inside, `ids` are the diagrams further in; the shapes keep the ids they have in the original. Its movies stay in the original, and without `with` its stories and decisions too; `say` counts them |
| `updateFromOriginal` | `shape` or `shapes` (that open the copies) or `from` (the id of an original: every copy of it), or `diagram` (that copy); none of them: every copy in the drawing. `overwrite` (`true`: takes the original for what was changed here too), `looks` (`"original"`: its places and looks too). Copies that `insertDiagram` made take what their originals have now. What was changed here stays, and a warning names what was changed in both. Stories and decisions are left as they are. `"live": true`, here or in `insertDiagram`: the copy follows its original by itself while nothing in it is changed here; `false` ends that |
| `linkSubDiagram` | `shape` or `shapes`, `to`! (a sub-diagram, or `null` to unlink; one nobody points at is removed) |
| `wrapShapes` | `shapes`! (two or more, by id or label), `concept` or `kind` (what the new shape is; default: a rounded box), `label`, `layer` (the one of their layers it stands on; default: the one that holds most of them), `id`. They and the connectors between them become the diagram inside one new shape; connectors to other shapes end at it, each saying the shape it led to (`toInside`, `fromInside`); a loop between two of them goes inside with them, and one with a single end among them is let go and counted |
| `unwrapShape` | `shape`! (one with a diagram inside that no other shape opens). The reverse of `wrapShapes`: the diagram inside comes back onto the diagram the shape stands on, each connector that ended at the shape ends at the shape inside it said, the scenarios follow, and the shape goes. The result lists the shapes that came out and says what was done, as the app's toast does: where the connectors that said no shape inside end and start now, and "1 story has steps that cannot happen now" where a scenario's story went through the shape in one step and has none for what came out; the loops inside come out with their shapes |
| `moveInto` | `shapes`! (one or more, by id or label), `into`! (the shape that they go into, on the same diagram; it gets a diagram inside where it has none). The connectors between them go with them; a connector to a shape that stays ends at `into` and says the shape inside (`toInside`, `fromInside`); the scenarios follow; a loop between two of them goes inside too, and one to another shape is let go. `ids` are the shapes as they are called inside, and `say` names the diagram, the connectors that now end elsewhere or went, and each id that is another one inside. A zone opens no diagram: to put a shape in a zone, `updateShape` with `in` |
