# Many diagrams: one recipe

For more than three diagrams, or diagrams inside shapes. Do the steps in this order, and stop where one fails.

**With tools alone** (MCP) the steps are the same and the batches too: `get_catalogue {search}`, `create_diagram {name, id, ops}`, `apply_ops {id, ops}` for the look, `check_diagram {id}`, `screenshot_diagram {id, view: "3d"}` and once more with `diagram: "g1"` for the inside of a shape, `set_scenario` for a story, `open_in_browser {id, launch: false}` for the address. For all of them in one call give `ids: "all"` in place of `id`: `check_diagram`, `apply_ops` with the `fix` that it names, `screenshot_diagram` with `everyLevel: true` (one picture of 20; `from` asks for the next), `export_diagram`, `embed_diagram` with `offline: true` (one page in `exports/`).

1. **Get ready.** In a shell script, a function and not a variable, so that it works in every shell. Where `superglass` is not on the PATH, put the command that `LOCAL.md` gives in its place:

   ```bash
   set -e                                 # stop at the first command that fails
   sg() { superglass "$@"; }
   sg doctor || [ $? -eq 5 ]              # where Pictures says no, run the lines it gives. 5: the app is not running yet
   sg start --no-open --no-connect
   ```
2. **Choose the shapes** for the whole job at once, all in one call: `sg catalogue --search "<word>" --search "<word>"`. Keep a list of the ids that you will use.
3. **One file of operations a diagram**, named by its id in lower case: `orders.ops.json`. Give layers, shapes, connectors and the diagrams inside shapes an `id` of your own. An `id` is used once in its diagram: two diagrams may each have a `db`. The id of a diagram is used once in the whole drawing.

   ```json
   [
     { "op": "addLayer", "id": "shop", "name": "Shop" },
     { "op": "addLayer", "id": "data", "name": "Data", "where": "below" },
     { "op": "addShape", "id": "web", "concept": "client", "label": "Web shop", "layer": "shop" },
     { "op": "addShape", "id": "orders", "concept": "service", "label": "Orders", "layer": "shop" },
     { "op": "addShape", "id": "returns", "concept": "service", "label": "Returns", "layer": "shop" },
     { "op": "addShape", "id": "db", "concept": "database", "label": "Orders DB", "layer": "data" },
     { "op": "connect", "id": "places", "from": "web", "to": "orders", "label": "places" },
     { "op": "connect", "from": "web", "to": "returns" },
     { "op": "connect", "from": "orders", "to": "db", "label": "writes" },
     { "op": "createSubDiagram", "shape": "orders", "name": "Inside Orders" },
     { "op": "updateLayer", "layer": "Layer 1", "name": "Steps", "diagram": "Inside Orders" },
     { "op": "addShape", "id": "take", "concept": "function", "label": "Take order", "diagram": "Inside Orders" },
     { "op": "addShape", "id": "reserve", "concept": "function", "label": "Reserve bike", "diagram": "Inside Orders" },
     { "op": "connect", "from": "take", "to": "reserve", "diagram": "Inside Orders" },
     { "op": "linkSubDiagram", "shapes": ["returns"], "to": "Inside Orders" },
     { "op": "layout", "diagram": "Inside Orders" },
     { "op": "layout" }
   ]
   ```

   - A new inner diagram has one empty layer, `Layer 1`: rename it and use it, as here. Where the batch adds layers of its own to that diagram, `Layer 1` goes by itself.
   - `linkSubDiagram` lets a second shape open the same inner diagram, drawn once. A shape that leads to another diagram of the workspace is `"concept": "linked-diagram"` with `"linkedDiagram": "returns"`, the id of that diagram.
   - **Large diagrams that hold small ones**: make the small ones first, each as a diagram of the workspace. Then put a copy of each into the large one: `{ "op": "insertDiagram", "from": "returns", "shape": "returns", "id": "inside-returns" }`, after the `addShape` of that shape. The copy brings every level, picture and explanation. Its shapes keep their ids: change one with `"diagram": "inside-returns"`. Never write the shapes of a small diagram again. `sg new --from-ops <folder>` makes a folder of both in the right order. After a change in the small one, send `{ "op": "updateFromOriginal" }` to the large one: what was changed in the copy stays.
   - What the colours mean: `{ "op": "addLegend", "colours": { "#2f7d5b": "We build it", "smoke": "We buy it" }, "everywhere": true }`, last in `style.json`: a legend in every diagram, with the line styles below where there are two or more. Sent again, it takes its own place.
4. **One file for the look**, `style.json`, for every diagram and every level of it:

   ```json
   [
     { "op": "setSettings", "shapeTheme": "hand-drawn", "background": "#fdf9ec" },
     { "op": "updateWhere", "shapes": { "family": "Architecture" }, "set": { "style": { "fill": "#2f7d5b" } }, "everywhere": true }
   ]
   ```
   - **The same look on every diagram**: style ONE this way, look at it in 2D and in 3D, and take the brand from it: `superglass brand from orders --as crumb` (tool: `save_brand {id, from}`). The answer says what it took and what it left. For all the others `style.json` is then one line, `[{ "op": "setSettings", "brand": "crumb" }]`, or make each with `superglass new … --brand crumb`. It reaches every level, and shapes that you add later come in it. After a change to the first one, take the brand again with `--replace` (no undo): the answer names the diagrams to lay it on again.
   - Colours of a company that you know already: write the brand yourself. Its form: `change-and-look.md`, "Your own colours".
5. **Finish ONE diagram** before you write the others:

   ```bash
   sg new "Orders" --id orders --from-ops orders.ops.json
   sg apply orders style.json
   sg check orders --json > orders.check.json || [ $? -eq 4 ]    # 4: it found something
   sg screenshot orders --view 2d --out orders-2d.png
   sg screenshot orders --view 3d --out orders-3d.png
   sg screenshot orders --in g1 --view 3d --out orders-g1-3d.png
   ```

   Look at all three pictures. What is wrong here is wrong in every diagram that you make after it. With more than one diagram inside, `sg screenshot orders --every-level --sheet --out orders-all.png` shows them all in one picture. Where large diagrams hold small ones, finish one small one first, then one large one with its copies.
6. **Then all of them**, with one command for the folder that holds the files of operations:

   ```bash
   sg new --from-ops . --replace          # each orders.ops.json makes the diagram orders
   for f in *.ops.json; do sg apply "${f%.ops.json}" style.json; done
   ```

   It tries every file before it makes the first diagram. Where one is refused it makes nothing and says what is wrong with each: mend those files and type the same line again. A diagram that was made this way is changed in its file of operations, not beside it: the next run would replace the change.
7. **Check them all in one command**: `sg check --all` gives a line for each and names what was not read. A script reads `sg check --all --json`: `results` holds an answer for each diagram. Then **fix** them: `--fix` cures most of it on every level of each and moves no shape: a connector through a shape or along another, a label on a shape, an empty `Layer 1`. Exit 4 says that something is left.

   ```bash
   sg check --all --fix --json > check.json || [ $? -eq 4 ]
   ```

   For what is left read the `findings` of each entry of `results`: `kind`, `shapes`, `connectors` and `diagram` (left out for the main one). A label that is too long: put the long text into `explanation`. Shapes that overlap, or a connector with no clear way: move a shape. If a script makes the diagram, put the `fix` as the last line of its file of operations.
   Then **look at them all in one picture**: `sg screenshot --all --every-level --sheet --out all.png`. The name and the id stand under each; the next 20 are in `all-2.png` (a file of that name is replaced). Take the ones that look empty, crowded or cut off by themselves.
8. **Stories last**: `sg scenario orders "One order" --from orders.story.json --strict` (`factories.md` says what the file holds). With `--strict` a story that would leave a warning is not written: mend what the answer lists and type the line again.
9. **Hand them over.** One page with every diagram live, which opens with no internet: `sg embed --all --offline -o gallery.html`. Tell the person to keep the two files beside it, and that the page holds every diagram whole, also notes, decisions, kept runs, hidden layers and the files of a factory folder. Then the address of each (`sg open orders --print`) and what the check still says.

**A 3D picture that reads well.** Layers hide each other when they stand close. For a picture on a slide or a page:
- **The view**: `--camera clearest` (tool: `camera: "clearest"`) tries ten views and takes the one from which the fewest shapes, names and labels are hidden; the answer says which, with the `saveView` that keeps it. `sg check orders` (tool: `check_diagram`) says beforehand whether that view helps. One of your own: `{ "op": "saveView", "name": "Overview", "position": [220, 766, 604], "target": [0, 0, 0], "projection": "orthographic", "start": true }`, 20 degrees round and 50 up. The picture is fitted to the drawing, so these numbers suit any size.
- **Names that lie flat**, all in one direction: `sg screenshot orders --view 3d --camera clearest --labels flat --out orders-3d.png` (tool: `camera`, `labels: "flat"`).
- **Room between the layers**: `"layerSpacing": 300` in `setSettings` for one row of shapes a layer, 700 for two. The rule: 1.2 times the depth of the deepest layer.
- **Room between the shapes**: a `layout` of the whole diagram takes wider gaps where 3D would hide something, if you send no `spacing`. By hand: places 360 apart along `x` and 280 along `z`, and each layer 180 further along `x` than the one above. A line that goes down then passes beside the names.
- **The words**: `"shapeFontSize": 22, "connectorFontSize": 20` in `setSettings`; 30 and 28 where three layers stand 700 apart. The names of the layers: `"layerFontSize": 28`. The answer of a picture, whatever its camera, says when names of shapes or words on connectors are too small to read, and the size, the view or the part to take instead.

**Many pictures.** To look at them, all in one: `sg screenshot --all --every-level --sheet --out all.png` (step 7). A file for each, to keep or to hand over: `sg screenshot --all --every-level --view 3d --out pictures-3d`. It names each file as it is done (`orders.png`, and `orders--g1-inside-orders.png` for the diagram inside), goes on after one that fails and says at the end which were not made. It draws up to four at a time, so do not run several of these commands side by side. Give the flat view a folder of its own.
