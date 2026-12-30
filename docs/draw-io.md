# Open a draw.io file

Superglass opens a draw.io file as a new diagram: its shapes stand where they stood, in their own shape and
colours, with the connectors between them and their labels. A file with several pages opens as one diagram for
each page. Your draw.io file is not changed.

## Four ways to open one

- **File menu**: choose "Open diagram", or press Ctrl+O (Cmd+O on a Mac), and pick the file. In the simple UI,
  the File menu is under "Menu".
- **Drop**: drop the file on the drawing. Superglass converts it at once, and a progress bar shows the name of
  the file and how far the conversion is.
- **Command line**: `superglass new --from-drawio plan.drawio`. Add `--dry-run` to look first: nothing is
  made. Add `--as-shapes` to open every page as shapes and connectors, also a page that is drawn as a Sankey,
  or `--as-sankey` to open as a Sankey also a page whose wide connectors do not add up as a flow.
  [cli.md](cli.md) has the options.
- **AI agent**: the MCP tool `create_diagram` takes `fromDrawio` with the `path` of a `.drawio`, `.dio` or
  `.xml` file, and `asShapes: true` to open every page as shapes and connectors, or `asSankey: true` to open
  as a Sankey also a page whose wide connectors do not add up as a flow. [mcp.md](mcp.md) has the call.

## An SVG picture with the drawing inside

draw.io can save a drawing as an SVG picture that carries the draw.io file inside. Drop such a picture on the
drawing by itself, or pick it with "Open diagram", and Superglass opens the drawing in a tab of its own. The
message says that the picture carried a drawing. In the dialog of "Open diagram", choose to see all files to
find an `.svg` file.

To add the picture itself, hold Alt (Option on a Mac) while you drop it: you get a flat picture. Or run "Add
artwork from an SVG file" from the list of commands: you get the picture as a shape. A picture that you
drop together with other files is added as a picture too, and so is one whose drawing cannot be opened: it
is then read whole, like any SVG picture. A picture that is not saved in UTF-8 is never opened as a drawing.
The command line and the MCP tool do not open such a picture.

## What you get

- In the app, the diagram opens in a tab of its own. When you save it, Superglass writes a new file.
- A file with several pages opens each page in a tab of its own, named like the page, with the first page in
  front. A page without a name of its own is named like the file, with its number. Superglass reads the first
  12 pages and opens them while there is room for another tab (100 tabs at most). A message says how many pages
  opened and which did not.
- The command line makes a diagram for each page and saves them with your other diagrams. Add
  `--page 2`, or the name of a page, to make that page alone. The agent's tool does the same, with `page`.
- Superglass reads a page whether draw.io saved it plain or compressed.
- A shape opens as the Superglass shape of the same kind: a box, an ellipse, a diamond, a cylinder, a hexagon,
  a parallelogram, a note, a cloud, a person or free text. A swimlane opens as a zone, and so does any shape
  that holds other shapes. A dashed rectangle with no fill opens as a dashed zone in the colour of its line,
  and text with a fill or an outline opens as a small box in those colours.
- The signs of a threat model open as shapes of the pack Threat modelling: a data store drawn as two lines,
  a dashed trust boundary line, and the AND and OR nodes of an attack tree.
  Only on a page with one of these signs do the plain shapes open as shapes of the pack too: a circle as a
  Process, a double circle as a Multi-process, a rectangle as an External entity (an Attack step beside an AND
  or an OR node), a dashed frame with no fill as a Trust boundary, and a small text in the yellow, green or red
  of the draw.io shape library as a mark. A fill colour you chose yourself is kept. On any other page a circle
  stays a circle and a dashed frame stays a dashed zone, whatever its colour.
- On a page that is read as a threat model, a rectangle with nothing on it but marks stays a rectangle. Each
  mark stands just above or below it, at the corner where it was drawn, and is grouped with it, so the mark
  moves with its shape. A legend table opens as one Legend with a text for each row, whether it is drawn as
  a list of stacked rows or as an HTML table in one text. The id of a row opens as a chip beside its text
  where the table has the colours of a mark, or where a mark on the page shows one of its ids; otherwise the
  id is plain text. A legend has 30 rows at most, its row of headings among them, not counting its name: a
  longer table is not opened as a Legend and stays one text, or stacked rows.
- Where draw.io fills a label from the data of a shape or a connector, with a placeholder such as `%name%`,
  the label shows the value: the shape's own, or that of a group or a layer that it stands in and that the
  file writes before it. A placeholder that finds no value stays as written. A name that draw.io fills in by
  itself, such as the date or the page, is left out. A file whose labels show more than 4 MB of values in all
  keeps the placeholders after them as written.
- An icon of an AWS, Azure or Google Cloud service opens as Superglass's own shape of that service, when
  Superglass has one with the same name. This also holds for an icon that the file draws as a picture from
  draw.io's Azure or Google Cloud library, and for the names that those libraries use for a service that
  Superglass has: `Function Apps` opens as Azure Functions. A cloud icon with a general name, such as a database
  or a queue, opens as Superglass's general shape of that name. The frame of a cloud group opens as a zone.
- Shapes keep their fill, line and text colours, bold and italic text, and a text size of 8 or more. Connectors
  keep their label with its text colour and background, their colour and their arrowheads, and stay dashed if
  they were dashed. A thick connector
  stays thick, up to a width of 100, and a curved one stays curved. A see-through connector stays see-through,
  but never fainter than one fifth. A filled connector gets the colour of its fill, or of its outline if the
  fill is black, white, grey or too dark to read. A connector that is not tied to a shape at both ends is left
  out.
- A page that is drawn as a Sankey with wide connectors opens as a Sankey when the connectors have no
  arrowheads, nothing else is drawn on the page, the connectors do not lead round in a circle, and every shape
  with connectors coming in and going out gives out as much as it takes in, within 15 percent: each amount is
  the width of its connector, and a connector that ends on nothing gets a bar there with its label. The shapes
  are laid out anew as bars, and a label on a connector between two shapes is left out. Every Sankey that
  opens from wide connectors is drawn in the usual style, Ribbons. For flat bands with a fine edge, as in
  draw.io, right-click a bar or a band and choose Sankey, Style, Paper.
- If you wanted such a page as it was drawn, press "Open as shapes instead" in the message: the page opens as
  shapes and connectors in a new tab beside the Sankey. Where the strip of tabs is full the new tab takes the
  place of the Sankey, and File, Reopen previous diagram brings the Sankey back. A connector of the Sankey
  that ends on no shape is left out of the shapes, and the message says how many were. On the command line,
  `--as-shapes` opens every page as shapes and connectors, and so does `asShapes: true` in `create_diagram`.
- A page of wide connectors with no arrowheads and nothing else on it opens as shapes and connectors where
  the connectors lead round in a circle, where a shape gives out more or less than it takes in, or where no
  shape both takes in and gives out.
- Where such a page is nearly a Sankey, the message says why it did not open as one and offers it. That is a
  page whose connectors lead round in a circle while every shape is even, or a page where at every shape
  what comes in and what goes out differ by no more than 24 percent of the larger of the two. Press "Open as
  a Sankey instead" in the message to open the page as a Sankey in a new tab; a connector that leads back is
  then drawn as a band that goes back. Where the strip of tabs is full the Sankey takes the place of the
  shapes, and File, Reopen previous diagram brings them back. A page that is further from a Sankey, such as
  a network map of thick lines, opens with no word about a Sankey.
- On the command line `--as-sankey` opens any page of such wide connectors as a Sankey, and so does
  `asSankey: true` in `create_diagram`. The answer about a page that is nearly a Sankey ends with how to ask.
  A page without such wide connectors is never a Sankey, and the two choices do not go together.
- A page that only looks like a Sankey, with pipes drawn from loose pieces that touch and no amounts
  anywhere, opens as the drawing it is. The message says why: "Page 1 is a drawing of a Sankey made of loose
  pieces. It holds no amounts, so it opened as a drawing." The command line and `create_diagram` say the
  same under the line of the page. No Sankey is offered for such a page: the file holds no flows to make
  one from.
- Either button is offered for the draw.io file that was opened last, while the tab of its page stands open
  and until the browser page is reloaded. After that, open the file again.
- A shape that is turned by 90, 180 or 270 degrees opens turned the same way. A turn by any other angle is left
  out, and free text and the shapes of cloud services are not turned.
- Three exceptions for colours: a colour that Superglass cannot read is replaced by its own; a black, white or
  grey connector, free text or label background gets Superglass's own colour, so that you can read it on a dark
  background; and a text colour that does not read against the fill of its shape, against the background of its
  label on a connector, or against the canvas for free text and a connector, is replaced by Superglass's own.
  Black, white or grey words of a connector's label that has no background of its own open in Superglass's
  colour. A label that draw.io keeps as a piece of its own on a connector opens in Superglass's colours.
- Each way says what was left out, such as other icons and pictures: the app in a message, the command line
  and the agent in their answer.

[SECURITY.md](../SECURITY.md#what-superglass-reads-from-a-drawio-file) lists what is read and every limit.
