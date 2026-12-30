# Read a diagram: the outline

What each line of the outline says, and what to send to change it.

## Reading a diagram: the outline

`superglass outline <diagram>` · tool `get_diagram { id }`:

```
Diagram "Checkout" (document d_9w851231)
3 layers, 8 shapes, 7 connectors, 1 sub-diagram
Settings: shape theme tiles, background #0f2440, grid size 20, layer spacing 240
Phases: none. To add one, apply the operation setPhase with a "name".

Layer "Clients" (l2) top, 2 shapes
  n1 "Shopper" [user, actor] at -40,-280
    -> n2 "Web shop" (e1)
  n2 "Web shop" [client, roundedBox] at 200,-280
    -> n3 "API gateway" on "Services" (e2 "HTTPS")
Layer "Services" (l3) 2 shapes
  n3 "API gateway" [gateway, hexagon] at 200,-20
    -> n4 "Orders" (e3 "place order")
  n4 "Orders" [service, roundedBox] at 480,-20, explodes into g1
    -> n7 "Orders DB" on "Data" (e7 "SQL", dashed)
Layer "Data" (l4) ground, 1 shape
  n7 "Orders DB" [database, cylinder] at 480,280
Saved views: "Overview" (v1)

Sub-diagram "Inside Orders" (g1), opened from n4 "Orders"
  Layer "Layer 1" (l5) ground, 1 shape
    n9 "Validate" [function, roundedBox] at 0,0
```

Layers from the top down. A shape line is `id "label" [concept, kind] at x,z`, then `label as markdown` for a
sticky note that reads as Markdown, then only what differs from a
fresh shape of its sort (`size`, `fill`, `dashed`, `corner brackets`, `title on a tab`, `floor opacity 0.6`, `frame opacity 0.3`, `title opacity 0.4`, `name floats` or `name lies flat`, `lift`, `rotated`, `locked`, `state "<word>"`, `start point` or `no start point`, `end point` or `no end point`, `account id "<id>"`, `explodes into <id>`, `marks what leaves it (…)`). A shape of a
group says `in group u1` on its line. Under it, one `->`
line per connector that starts there: the target, `on "<layer>"` when it is on another layer, then the connector's
id, label and anything unusual (`dashed`, `curved`, `no arrowheads`, `arrows both ways`, another end by its name: `dot at its end`, `bar at its start`; `no data flow`). A
connector that says a shape inside names it after the end it belongs to: `-> n5 "CI pipeline" (goes in at "Lint") (e1)`,
`(comes out of "Failed build") -> n2 "Coding agent" (e9 "failed")`.
Every id shown can be used in an operation.

To change a look that a line says, send its field. The field has the name of the word, unless another stands in
brackets after it.

| Line of | Word (field) | Sent in |
| --- | --- | --- |
| a shape | `fill`, `outline colour` (`stroke`), `outline width` (`strokeWidth`), `text colour` (`textColor`), `mark colour` (`markColor`), `text size` (`fontSize`), `bold`, `italic`, `font`, `opacity`, `glow`, `corner radius` (`radius`) | `style` of `addShape` and `updateShape` |
| a shape, in the brackets after `data flow` | `role`, `rate`, `delay`, `routing` | `flow` of `addShape` and `updateShape` |
| a connector | `colour` (`color`), `width`, `opacity`, `text size` (`fontSize`), `font`, `text colour` (`textColor`), `text background` (`textBackground`), `glow`, `movement` (`animate`), `text plate` (`textPlate`) | `style` of `connect` and `updateConnector` |
| a connector | `2 bends` (`waypoints`), `label at 0.3 along` (`labelAlong`) | `connect` and `updateConnector` |
| a layer | `colour` (`color`) | `addLayer` and `updateLayer` |
| a loop | `colour` (`color`) | `addLoop` and `updateLoop` |
| a saved view | `camera at` (`position`), `looks at` (`target`), `orthographic` (`projection`), `zoom` | `saveView` |

A line that says `dashed` or `dotted`, of a shape or of a connector, has that word as the `dash` of its `style`.
A line of a shape that says `name floats` or `name lies flat` has `"billboard"` or `"flat"` as the `labelMode` of its `style`, whatever the diagram says for the other shapes: send `"labelMode": null` in its `style` and the name follows the diagram again.
A line of a shape that says `prompt "$"` has that sign as the `prompt` of its `style`: the first line of its label that is not empty begins with it once the label is typed or sent. Send `"prompt": null` in its `style` to take the prompt off, and the sign with it where it stands alone or has a space behind it. A line that says `inks "shell"` has that word as the `inks` of its `style`: its label is coloured like the lines of a shell. A line that says `inks "code"` has that word there: the comments, the quoted texts and the numbers of its label each have a colour of their own. Send `"inks": null` to draw it in one colour again.
A line of a shape that says `corners cut` tells that the `corner` of the `style` of the shape says cut in the drawing file: a box, a rounded box or a zone that has a corner radius is drawn with its corners cut straight instead of round, and no other shape draws a cut.
A line of a connector that says `movement march` has dashes that travel while the drawing is open in the app, and one that says `movement pulse` has a glow that breathes: send `"animate": "march"` in its `style` to make a dashed or dotted line move, `"animate": "pulse"` to make the glow of a glowing line breathe, and `"still"` or `null` to stop it; a solid line that says `march` and a line with no glow that says `pulse` keep the word and stand still.

A line `Sub-diagram` that ends with `background #14202e` is of a diagram with a colour of its own: `setSettings` takes its id as `diagram` beside `background`.

The settings on the line `Settings:`, and what to send to `setSettings` for each:

| The line says | Send |
| --- | --- |
| `shape theme classic` | `"shapeTheme": "classic"` |
| `background #ffffff` | `"background": "#ffffff"` |
| `grid size 40` | `"gridSize": 40` |
| `layer spacing 320` | `"layerSpacing": 320` |
| `layer sheets hidden` | `"showLayerPlanes": false` |
| `grid hidden` | `"showGrid": false` |
| `shadows on` | `"showShadows": true` |
| `snapping off` | `"snapToGrid": false` |
| `grid colour #3d6dff` | `"gridColor": "#3d6dff"` |
| `grid style dots` | `"gridStyle": "dots"` |
| `names float above the shapes` | `"labelMode": "billboard"` |
| `while a step is lit the rest stays at 0.25` | `"dimLevel": 0.25` |
| `text size on connectors 16` | `"connectorFontSize": 16` |
| `text size on shapes 18` | `"shapeFontSize": 18` |
| `text size on layer names 28` | `"layerFontSize": 28` |
| `look dark` | `"palette": "dark"` |
| `brand "Crumb & Kettle"` | `"brand": { "format": "superglass-brand", "version": 1, "name": "Crumb & Kettle" }` |
| `curved connectors bundled` | `"bundles": true` |
| `flat view: each layer below the one above it` | `"layersApart": true` |
| `explains and does not run` | `"explains": true` |
| `data flow speed 1.5` | `"sim": { "speed": 1.5 }` |
| `packets at most 800` | `"sim": { "maxPackets": 800 }` |
| `seed 7` | `"sim": { "seed": 7 }` |
| `packet counters shown` | `"sim": { "showCounters": true }` |

Where the canvas draws a gradient, the line `Settings:` says it right after the background, as in `canvas gradient #204060 into #e0c080 rightward`: the first colour runs into the second `downward`, `rightward`, `upward` or `leftward`, and the background is the middle of the two colours.

A name in quotation marks, in the outline and in the descriptions of a factory and of a scenario, stands whole and
on one line, as JSON writes a text: read it as JSON and it is the name, except that a line break, a tab or a run of
blanks is said as one plain blank and blanks at a name's ends are not said; a mark that is not seen is written as a
backslash, `u` and four digits. Only the label of a sticky note that says `label as markdown` keeps its line breaks
(`\n`) and blanks: read as JSON it is the label to the letter, ready to change and send back as `label`. The line of a shape inside (`goes in at`, `comes out of`) says a label cut after 48
letters, with the shape's id beside it where two shapes inside read alike. The rest: `docs/api.md`, "The outline".
