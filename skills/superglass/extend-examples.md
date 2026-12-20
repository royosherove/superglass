# Examples of what can be added

One row for each example that comes with Superglass. What each thing is and the steps to make one: `extend.md`.

With no terminal, you explain and offer: the person types the commands.

A path starts at the folder of Superglass, on the machine where it runs. A copy installed from npm has no `src/`.

| Example | Of what | What it shows | Its files | How to get it |
| --- | --- | --- | --- | --- |
| Chalk board | Pack | An icon set to try a pack with: chalk lines on a green board. | `examples/packs/chalk` | It comes with Superglass. Copy the folder, change the copy and check it: `superglass pack check <folder>` |
| Hello pack | Pack | Three icons and two shapes to try a pack with. | `examples/packs/hello` | It comes with Superglass. Copy the folder, change the copy and check it: `superglass pack check <folder>` |
| Icon tiles | Icon set | Coloured tiles with a bold symbol, in the manner of cloud architecture icons. | `builtin/tiles/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"tiles"}` |
| Notation | Icon set | The outline says who or what, the colour which side of the factory, a white sign which one. | `builtin/notation/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"notation"}` |
| Schematic | Icon set | Outlined frames and line symbols in one pen weight; the pen's colour says who does the work. | `builtin/schematic/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"schematic"}` |
| Slate | Icon set | Slate tiles. Corners: thing, activity, rule. Band colour: whose work; its cut: piece, queue, store. | `builtin/slate/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"slate"}` |
| Pictograms | Icon set | Every concept is its own bold little picture. | `builtin/pictograms/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"pictograms"}` |
| Factory floor | Icon set | The concepts as equipment on a factory floor: robots, operators, machines and stations. | `builtin/factory-floor/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"factory-floor"}` |
| Silhouettes | Icon set | Each family has an outline of its own; the name sits on the shape. | `builtin/silhouettes/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"silhouettes"}` |
| Hand-drawn | Icon set | Drawn by hand: pictures, shapes and connectors. | `builtin/hand-drawn/iconSet` | It comes with Superglass. This operation puts it on a diagram: `{"op":"setSettings","shapeTheme":"hand-drawn"}` |
| Blueprint grammar | Icon set | White lines on blue, every concept from a grammar. | `src/extend/icons/examples/blueprint-grammar.superglass-ext.json` | In the app: File, Extensions, "Try an example". |
| Blueprint pictures | Icon set | Twelve pictures in white lines on blue, and no grammar. | `src/extend/icons/examples/blueprint-pictures.superglass-ext.json` | In the app: File, Extensions, "Try an example". |
| Blueprint | Icon set | White lines on blue. | `src/extend/icons/examples/blueprint.superglass-ext.json` | In the app: File, Extensions, "Try an example". |
| Gate before production | Rule | An agent should not write to production with no gate before it. | `src/extend/rule/examples/gate-before-production.superglass-ext.json` | In the app: File, Extensions, "Try an example". |
| Costs | View | What each shape costs in a run. | `src/extend/view/examples/costs.superglass-ext.json` | In the app: File, Extensions, "Try an example". |

- 32 packs of shapes come with Superglass: every folder of builtin/ that has shapes/, each with its page, README.md.
- More packs to install, and a template for a pack of your own: https://github.com/royosherove/superglass-extra-shapes. To see them listed, the person types: `superglass pack install royosherove/superglass-extra-shapes`
