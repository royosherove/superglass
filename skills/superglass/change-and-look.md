# Change a diagram that exists, and its look

One rule for many shapes, the settings of the whole drawing, your own colours and logo, a dark look, another notation and a legend.

## Changing a diagram that exists

Read it first (`superglass outline <diagram>` / `get_diagram`): the first lines name the shape theme, and every id in
it can be used.

- **Many things by a rule** ("make the databases teal", "turn the agents on the Workers layer into always-on
  agents", "dash every connector into a queue"): **one `updateWhere`**, not an `updateShape` per shape. It says how
  many matched; `--dry-run` / `dryRun` shows that without changing anything.

  ```json
  { "op": "updateWhere", "shapes": { "concept": "database" }, "set": { "style": { "fill": "teal" } } }
  { "op": "updateWhere", "shapes": { "family": "Agents", "layer": "Workers" }, "set": { "concept": "always-on-agent" } }
  { "op": "updateWhere", "connectors": { "to": { "concept": "queue" } }, "set": { "style": { "dash": "dashed" } } }
  { "op": "updateWhere", "shapes": { "kind": "zone", "labelMatches": "account" }, "set": { "concept": "aws-account" } }
  ```

  The last one turns every zone whose label holds "account" into the zone AWS account in one call: each keeps
  its label, size, colour and place, and the shapes in it stay.

  Of a rule's fields (the row of `updateWhere` lists them): `family` is a catalogue section, `does` who works there
  (`"agent"`, `"code"`, `"person"`, `"system"`), `labelMatches` a regular expression (no look-around, no back
  reference), `means` one word or a list. `"everywhere": true` covers every sub-diagram too.
- **`state` on a shape and `means` on a connector** are kept in the file, read by the rules above and by the
  view's show-only (`state`), and said in the outline. A state is drawn: the shape wears a small mark at its
  bottom left on the stage, in a picture of it and in SVG and PDF (dashes for planned, a dot for built, a dot
  with a tick for tested, an open ring for open, a dot with a bar for closed, a square on its point for any
  other word), so a word such as "(planned)" can move out of a label into `state`. Zoomed far out the mark is
  left out. SVG, PDF, slides and the 3D model file carry it. `means` is drawn: a connector that says
  `"trusts"` is a double line on the stage, in pictures and movies of it, in a saved SVG and PDF and on
  slides (a new one is laid as a relation is, dashed with its arrowhead, and one that gets the word later
  keeps its look), so a trust line keeps its label. The 3D model file draws it as two thin tubes.
- **The look of the whole diagram**: the shape theme. `{ "op": "setSettings", "shapeTheme": "classic" }` (or
  `tiles`, `notation`, `schematic`, `slate`, `pictograms`, `silhouettes`, `factory-floor`, `hand-drawn`) restyles every concept shape and nothing else.
  A set that draws lines by hand says so in the answer; no shape or connector changes in the file.
  A dark or a neon look of all its colours: `{ "op": "setSettings", "palette": "dark" }` (or `neon`). The answer
  counts what turned and how many colours of your own became automatic. A shape that is added or pasted and a
  block that is inserted while the look stands come in the look; set it again only to take in shapes copied in
  an older version of the app. `none` brings back every colour that the look turned and nobody changed since.
- **Your own colours** on the whole drawing, in every diagram: one `brand`, not a rule for each kind of shape.
  `{ "op": "setSettings", "brand": { "format": "superglass-brand", "version": 1, "name": "Crumb & Kettle",
  "colours": { "plum": "#4a1d3f", "oat": "#f7f1e5" }, "settings": { "background": "oat" },
  "shapes": [{ "where": {}, "style": { "fill": "plum" } }, { "where": { "kind": "zone" }, "style": { "stroke": "plum" } }],
  "connectors": { "color": "plum" }, "layers": { "color": "plum" } } }`. A later rule wins; `where` takes `concept`,
  `kind`, `family`, `state` and `not`. A colour that was chosen for a shape stays, and the answer names it. What
  later operations add comes in the brand. `"brand": "none"` takes it off.
  To use it on several diagrams keep it in the workspace: `superglass brand from <diagram> --as crumb` takes it from
  one that looks right, `superglass brand add crumb.json` keeps one that you wrote (tool: `save_brand`), and then
  `"brand": "crumb"` lays it. `superglass brand` lists the brands, `brand show <id>` prints one, `brand remove <id>`
  removes one for good. `brand font <id> <file.ttf>` keeps the company's font with the brand; the words of the diagram are drawn in it, also in its SVG, PDF and pictures. `superglass new … --brand crumb` makes a diagram in it.
  A logo: `superglass brand add crumb.json --logo logo.svg --replace`, then `{ "op": "addShape", "artSvg": "brand:logo" }`
  on a drawing that wears the brand.
- **A picture of your own** for a shape (`artSvg`): to change it, `updateShape` with `artSvg`: the shape keeps its
  id, its connectors and its steps. Removing it and adding another under the same id in ONE batch is refused (an id that a batch removed stays in use until the
  batch has ended): send the new shape in a second batch; the old one's connectors and steps went with it.

## Rules, look, notation and legend: the operations

`!` marks a required field. The rules of every batch: `shape-operations.md`, "Operations".

| `op` | Fields |
| --- | --- |
| `updateWhere` | `shapes` `{concept, kind, family, does, layer, label ("*db"), labelMatches, fill (a shape with a gradient is found by the middle of its two colours), in, connected, hasSubDiagram, locked, state, among, not}` or `connectors` `{label, labelMatches, from, to, touches, routing, dash, color, crossLayer, means, not}` (every field must hold; a list means any of its values; `{}` is everything), `set`! (shapes: `kind`, `concept`, `size`, `style` (`glow` lays one glow on each, `null` or `0` takes it off; on connectors too; `picture` fills the plain shapes and the zones and passes over the others, which the answer counts), `lift`, `rotation`, `flow`, `factory`, `mark`, `locked`, `state`, `accountId`, `layer`, `startPoint`, `endPoint`, `phase`, `until`; connectors: `label`, `means`, `routing`, `fromSide`, `toSide`, `fromOffset`, `toOffset`, `style`, `flow`, `factory`, `phase`, `until`), `everywhere: true` (every diagram of the document). Returns `matched` and `ids` |
| `setSettings` | `background` (with `diagram` and no other setting: of that sub-diagram alone; `null` takes it off), `layerSpacing` (0 to 2000; 0 flattens the stack), `showLayerPlanes`, `showGrid`, `showShadows`, `gridSize`, `snapToGrid`, `gridColor` (`#` and three or six hex digits; `null`: the usual colour), `gridStyle`: `lines` \| `dots` \| `scanlines` (`null`: lines), `bundles`: `true` \| `false` (three or more curved connectors of one colour, width and dash between the same two zones or shapes run side by side; where none is drawn the answer says why), `layersApart`: `true` \| `false` (the flat view draws each layer below the one above it, its name left of its row, so shapes placed one above another for 3D do not hide each other there; nothing is moved), `explains`: `true` \| `false` (the drawing explains and nobody runs it: no finding about running it is listed, a story still plays), `labelMode`: `flat` \| `billboard`, `shapeTheme`: `tiles` \| `notation` \| `schematic` \| `slate` \| `pictograms` \| `silhouettes` \| `factory-floor` \| `hand-drawn` \| `classic` (the pictures concept shapes are drawn with; switching restyles them all), `brand`: the brand as an object \| `none` (your own colours on the whole drawing and on what later operations add: "Your own colours" above), `palette`: `dark` \| `neon` \| `none` (the whole drawing in a dark or a neon look; `none` brings back every colour that the look turned and nobody changed since), `dimLevel`: `auto` \| 0.1 to 0.9 (how far the rest steps back while a step of a scenario is lit; `auto` reckons it from the background; 0.25 is what every drawing had before), `connectorFontSize`: 1 to 1000 (the size of the label of every connector that says none of its own; `null` goes back to 13), `shapeFontSize`: 6 to 200 (the size of the text on the shapes of the drawing, as the size of the name on a plain box; every text on every shape gets larger or smaller by the same share; `null` goes back to 15), `layerFontSize`: 1 to 1000 (the size of the names of the layers beside their sheets in 3D; `null` goes back to 14), `backgroundPicture`: the id of a file of the drawing \| the card an upload answered \| `null` (the picture of the canvas, a PNG, JPEG, GIF or WebP; it repeats over the canvas colour; `null` takes it off), `backgroundPictureTile`: 5 to 100,000 (the width of one tile of the canvas picture, 40 where none is said; alone it changes the tiles of the picture that stands), `backgroundFrom`, `backgroundTo`, `backgroundDirection`: `down` \| `right` \| `up` \| `left` (a gradient of the canvas from the first colour into the second, both sent together; the direction alone turns it; `backgroundTo`: `null` takes it off; it is sent without `background`, which is then the colour between the two, written by the app; under the look Dark or Neon it waits: `palette`: `none` in an operation before), `sim` `{speed, maxPackets, seed, showCounters}` |
| `setNotation` | `to`!: `c4` \| `threat` \| `plain` \| `aws` \| `none`, `map` `{"schedule": "c4-container"}` (what the shapes that were the first become, by catalogue ids, up to 200), `diagram` (that one alone, `"root"` for the main one; left out: every diagram). Writes the same drawing as a C4 model, a threat model or plain shapes; `aws` gives back what was an AWS service, `none` gives every shape back what it was. Names, places, connectors, stories and runs stay. The result names up to 8 shapes that have no counterpart and stay as they are, and counts the rest |
| `addLegend` | `colours`: `{"#2f7d5b": "We bake it", "smoke": "We buy it"}` (what each fill means, in your words: 12 at the most), `rows`: `[{"connector": {"from": "Oven", "to": "Till"}, "words": "By hand"}, {"badge": "Oven", "words": "Next year"}, {"shape": "Till", "words": "A till"}]` (the line of a connector, the badge of a shape, a small picture of a shape: 12 at the most; left out: those of the legend that stands stay; `[]` takes them out), `connectors` (beside `colours` or `rows` the connector styles are listed where two or more are in use and no row shows a line; `false` leaves them out, `true` lists them in any case; with neither field they are the legend), `everywhere` (`true`: one legend in every diagram that has something to list, without `rows`, `layer` and `at`), `layer` (the layer it stands on; default: the ground layer, or the lowest layer with something on it while the ground is the empty first layer), `at`: `{x, z}` (the top left corner of its zone; default: where the legend that stands has it, else under everything the diagram holds, at its left edge). Lays a zone named Legend with a sample and a line of words for each colour and each of `rows`, then for each connector style in use, the most worn first, 30 styles at the most, all ordinary shapes. The words lie flat beside their samples and are as large as the names of the shapes. The result lists them (`ids`: the zone, then the sample and the text of each row), says each row, and names a colour that no shape wears. It follows no restyle: send `addLegend` again, with `colours`, and the legend it laid before is replaced in its place (the zone is found by its id, `legend-1` …; what a person added in it stays) |
| `rename` | `name`! (the document, or the sub-diagram named by `diagram`) |
