# Export: formats and options

What each format gives, every option, pictures for slides and videos.

## Export options

`superglass export <diagram> --format <fmt> --out <file>` · tool `export_diagram { id, format, path?, options? }` ·
`POST /api/diagrams/<id>/export` with `{ "format", "options" }`.

| Format | Made | What you get |
| --- | --- | --- |
| `json` | in Node | the `.superglass.json` document |
| `svg` | in Node | the diagram from above, as vector artwork with real text |
| `pptx` | in Node (in the app with `includeView`) | an editable deck: title, the whole diagram, a slide per layer, a section per sub-diagram |
| `pdf` | in the app | pages: a picture of the 3D view, the whole diagram, a page per layer |
| `png`, `jpeg`, `webp` | in the app | a picture of the stage |
| `mp4`, `webm`, `gif` | in the app | a clip: camera move and / or data flow; with `--what recording --script <file>` / `what: "recording"` and `script` in the options, a video made by a script (below). Which clips show packets: `connector-operations.md` |
| `glb` | in the app | the 3D model |
| `md` | in Node | text of an AI factory, with `--what` / `what`: `story`, `results`, `trace`, `factory`, `bottleneck` or `document` (see `factories.md`), or `recording` for the list of the recordings that the server keeps of the drawing |
| `yaml` | in Node | the definition file of the drawing, with `--what definition` / `"what": "definition"` in the options of the route or as `what` of `export_diagram` |

"In the app" means headless Chromium runs the built web app: it needs Chromium and, in a checkout from source,
`npm run build`; `superglass doctor` says what is missing and the line that adds it. The first such export takes a couple of seconds.

| CLI flag | Option | Applies to | |
| --- | --- | --- | --- |
| `--view 2d\|3d` | `mode` | pictures, video | the flat view from above, or 3D (default). A camera is of the 3D view: for the flat picture leave it out |
| `--camera <name>` | `view`, or `camera` | pictures, video | `iso` (default), `top`, `front`, `side`, `clearest` (from where the fewest shapes, names and labels are hidden; the answer says which view, with the `saveView` that keeps it), or a saved view's name or id; the picture is fitted to the whole diagram as that camera sees it |
| `--width`, `--height` | `width`, `height` | pictures, video | pixels (pictures default 3200 x 2000, video 1920 x 1080, a gif 960 x 540): the frame in which the fitted picture is centred. `--height auto`: the height that fits the drawing (pictures of a whole diagram) |
| `--scale <n>` | `scale` | pictures | a multiple of the 1600 x 1000 stage (default 2) |
| `--background <c>` | `background` | all | `document` (default), `transparent`, or a colour; a transparent picture is inked for a light page, so for a dark page give its colour |
| `--theme dark\|light` | `theme` | pictures | nothing in the file: it keeps the colours of the drawing (`"palette": "dark"` or a `"background"` in `setSettings` turns them) |
| `--in <g1>` | `diagram` | all | export the diagram inside a shape, by its id or its name |
| `--[no-]include-inside` | `includeSubDiagrams` | pptx, pdf | a section per sub-diagram (default on) |
| `--[no-]include-view` | `includeView` | pptx, pdf | open with a picture of the 3D view, from `--camera` (pdf: on; pptx: off) |
| `--[no-]per-layer` | `perLayer` | pptx, pdf | a slide or page per layer (default on) |
| `--[no-]layers-apart` | `layersApart` | the flat view, svg, pdf, pptx | draw each layer below the one above it in this one file, or each where its shapes stand (default: as the diagram is set) |
| `--duration`, `--fps` | `duration`, `fps` | video | seconds; frames per second |
| `--option key=value` | anything else | | `quality=0.9`, `pageSize=a4`, `embedFont=false`, `padding=40`, `viewport.width=1200`, `settle=1500`, `title="Q3 review"`, `layerNames=false`, `runNumbers=false` (a story that says only what the drawing says: no times, waits or costs of the run) |

A deck with the diagram alone: `--no-per-layer` (`perLayer: false`) leaves out the slides per layer and
`--no-include-inside` (`includeSubDiagrams: false`) the sections of the diagrams inside shapes; with both, the file
is the title slide and the slide of the whole diagram (a diagram too large to read on one slide is followed by its
parts). Add `--option slideTitles=false` (`slideTitles: false`) and the deck has no title slide and no title on a
slide: with all three, the first slide holds the objects of the whole diagram and nothing else, each where it
stands in the deck with titles. Where the whole diagram is on one slide, the slide of each layer shows its shapes at the same place and
size as on that slide, so objects copied from the layer slides onto one slide line up as the steps of a build; the
slides of the layers leave out the connectors between two layers. A connector between two shapes that stand one
over the other on two layers has no line seen from above: the slide of the whole diagram, the PDF and the SVG draw
it as a short line at the upper shape that ends at the name of the other shape's layer, an object named like every
connector.
Every object of a slide is named after the label of its shape (`Orders`; a name that stands apart from its
shape is `Orders (caption)`); a connector is `Orders to Billing`, and its label is an object of its own,
`Label: paid`: its line is then two objects, `Orders to Billing (before the label)` and `Orders to Billing (after
the label)`. A connector with a bend is its line and a short line of the same name with `(end)` or `(start)`
that carries the arrowhead; an icon is a picture, so set its colours before the export. Text on a slide is the
`fontSize` of its shape times the scale of the slide, in points; the diagram is fitted into the slide, and the
usual names of a small diagram come out at 14 points.

`superglass export <diagram> --format pptx --option fontFace=Calibri` · tool `export_diagram` with `options: { "fontFace": "Calibri" }`: all text of the deck is set in that font instead of the font of its brand, or Arial Narrow. The slides are laid out for Arial Narrow, so a wider font may take more lines for a name.

**A picture for a slide.** One command, with no view saved first: `superglass export <diagram> --out slide.png --option projection=orthographic --width 1920 --height 1080 --background transparent` / tool `export_diagram { id, format: "png", options: { projection: "orthographic", width: 1920, height: 1080, background: "transparent" } }`. The picture is fitted to the whole diagram; sheets that are hidden (`setSettings` with `showLayerPlanes: false`) still keep their room in it. Add `--option layerNames=false`, or `"layerNames": false` in the options of the tool, to leave the names of the layers out: the picture then closes in on the shapes. **Pictures that must lie on each other** (a diagram, and the same diagram with parts taken out): name the shapes of each picture with `--only "<a>,<b>"` / `options: { only: ["<a>", "<b>"] }` (the tool `screenshot_diagram` takes `only` too) and keep the size and the camera the same: each shape stands where the picture of the whole diagram has it, and the diagram is not changed. For pictures that differ in more than their shapes: one saved view (`show-the-view.md` says how to save one), `--camera <its name>` and `--option framing=view` / `options: { view: "<its name>", framing: "view" }`, because a fitted picture follows what is in it. With `framing=view` nothing is fitted: the picture is that view as it is saved, so give the view a `zoom` under 1 (try 0.75 first) until the largest picture is whole. **A change for one export** (larger names) goes on a file copy, never on the diagram that a person has open: `superglass export <diagram> --format json --out <a folder outside the workspace>/work.superglass.json`, then `superglass apply <that path> ops.json`, then `superglass export <that path> --out slide.png --option projection=orthographic --width 1920 --height 1080`. The pictures kept in the workspace's store and the diagrams that a shape links to stay with the workspace: a picture of the copy draws a stored picture as a card that says "File not here", and the export names the file.

**The video of a kept recording.** `superglass export <diagram> --what recording --out take.mp4` / tool `export_diagram { id, format: "mp4", what: "recording" }` films the recording made last, or the one that `--option take=<name>` (`options: { "take": "<name>" }`) names; `--what recording --format md` lists them. The video shows what the pointer brought up: the highlight, the card with its notes and links, and the moving dots of what it was on; `--option hover=false` (`hover: false`) leaves these out. Three options add to it, each `true` or `false` and off where it is left out: `--option pointer=true` (`pointer: true`) draws an arrow where the pointer was, with a ring at each press; `--option canvasTools=true` (`canvasTools: true`) draws the grid, the outline and the handles of what was selected, and, in the 3D view, the view cube and the frame of the layer in hand; `--option labels=true` (`labels: true`) writes the name of the phase and the title of a chosen command on a panel at the bottom. Any other export refuses one of them that is `true`, by its name; `labels` is also the text of a 3D model (`glb`).

**A video made by a script.** A program makes a video of a drawing with nobody at the screen and no tab open: `superglass export <diagram> --what recording --script walk.json --out walk.mp4` (`--script -` reads the steps from what is piped in) / tool `export_diagram { id, format: "mp4", what: "recording", options: { script: [ … ] } }`. The script is a list of timed steps:

```json
[
  { "at": 0, "actions": [{ "type": "view", "mode": "3d", "preset": "iso", "fit": "all" }] },
  { "at": 2, "actions": [{ "type": "focusLayers", "layers": ["kitchen"] }] },
  { "at": 4, "actions": [{ "type": "showOnly", "shapes": ["oven", "rack"] }, { "type": "view", "fit": ["oven", "rack"] }] },
  { "at": 6, "actions": [{ "type": "showAll" }, { "type": "focusLayers", "layers": [] }, { "type": "view", "mode": "2d" }] }
]
```

`at` is the second of the video at which a step happens, and `actions` are view commands of six kinds: `view`, `showOnly`, `showAll`, `focusLayers`, `openDiagram` and `closeDiagram`. A step can go into the diagram inside a shape (`openDiagram`) and come back out (`closeDiagram`), each as a cut. Name shapes and layers by their ids. Under `Wrote`, the answer says: `The film is of a recording that this script made: 7.0 s, 4 steps. It is not kept.` The video cuts from one step to the next: the camera does not fly and shapes do not slide, and it shows no pointer and no data flow. The drawing is not changed and no recording is kept. A video is 120 seconds at the most, 60 seconds as a gif; a script holds 120 steps and 2 MB of text at the most. For a video in the size of a slide, 1920 × 1080 pixels, add `--option viewport.width=1920 --option viewport.height=1080` / `viewport: { width: 1920, height: 1080 }` in `options`, beside `script`. It needs a running server on this computer with the app built and Chromium; with `--dir` and no server it is refused. Every bound and every refusal: `docs/api.md`, "A video made by a script".
