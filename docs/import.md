# Open a file from another diagram tool

Superglass opens a file that was made in another diagram tool as a new diagram. Your file is not changed.
A factory definition file is Superglass's own file, saved by the command "Save the definition as a file".
[SECURITY.md](../SECURITY.md#what-superglass-reads-from-a-file-of-another-diagram-tool) says what is read of
such a file.

## Four ways to open one

- **File menu**: choose "Open diagram", or press Ctrl+O (Cmd+O on a Mac), and pick the file. If you do not see
  a File menu, look under "Menu".
- **Drop**: drop the file on the drawing. If you drop several, each opens in a tab of its own
  ([Drop several diagrams at once](#drop-several-diagrams-at-once)).
- **Command line**: `superglass new --from plan.drawio` makes a new diagram from the file
  ([the command line](cli.md)).
- **Your agent**: over MCP, `create_diagram` with `fromFile` and the path of the file
  ([the MCP server](mcp.md)).

## Drop several diagrams at once

Drop several diagram files together, saved from Superglass or from another tool. They open one after
another, each in a tab of its own, and the last one is in front. If the tab in front is empty and unchanged,
the first file takes it. One message says how many were opened, and which files were not and why.

- A file that cannot be opened does not stop the ones after it.
- If a diagram is open in a tab already, that tab comes to the front as it is.
- When every tab is taken, the other files are not opened: close a tab and drop them again. No diagram that is
  open is replaced.
- Pictures, 3D models and other files that you drop together with diagrams are left out, and so is a recorded
  run. Drop them by themselves.
- Press Esc to stop before the next file.

"Any file…" in the Insert menu takes several files in the same way.

## Formats that open

| Format | File endings | Layout | Largest file that opens |
| --- | --- | --- | --- |
| draw.io | `.drawio`, `.dio`, `.xml` | As in the file | 32 MB, with 1,000 shapes and 1,000 connectors |
| Mermaid | `.mmd`, `.mermaid` | Laid out by Superglass | 1 MB, with 1,000 shapes and 1,000 connectors |
| DOT | `.gv`, `.dot` | As in the file, or laid out by Superglass | 8 MB, with 1,000 shapes and zones and 1,000 connectors |
| PlantUML | `.puml`, `.plantuml`, `.pu`, `.iuml` | Laid out by Superglass | 2 MB, with 1,000 shapes and 1,000 connectors |
| D2 | `.d2` | Laid out by Superglass | 4 MB, with 1,000 shapes and 1,000 connectors |
| Excalidraw | `.excalidraw` | As in the file | 32 MB, with 1,000 shapes and 1,000 connectors |
| Gliffy | `.gliffy` | As in the file | 32 MB, with 1,000 shapes and 1,000 connectors |
| Markdown | `.md`, `.markdown` | Laid out by Superglass | 4 MB, with 1,000 shapes and 1,000 connectors |
| factory definition | `.definition.yaml`, `.yaml` | As in the file | 6 MB, with 1,000 shapes and 1,000 connectors |

Where Superglass lays the diagram out, it also tidies the connectors and moves their words off the shapes, to a place
clear of other lines and arrowheads where there is one. A very large diagram is laid out and left at that.

### draw.io

A draw.io file opens with its shapes where they stood and the connectors between them.
[Open a draw.io file](draw-io.md) says what you get, what is left out, how a file with several pages opens,
and how the command line or an agent makes one page alone. An SVG picture that draw.io saved with the
drawing inside opens as that drawing when you drop it by itself or pick it with "Open diagram".

### Mermaid

A Mermaid flowchart opens: a file that begins with `flowchart` or `graph`. Each node becomes a shape, each
subgraph a zone, and each link a connector with its words. A Mermaid file does not say where its shapes
stand, so Superglass lays the diagram out, in its own colours. A very large flowchart is laid out as a grid
of equal cells.

Styles, classes, `click` links, icons and pictures are left out. The message after opening says how many.

A Mermaid state diagram opens too: a file that begins with `stateDiagram` or `stateDiagram-v2`. It needs at
least one transition, one state with a description (`Idle : waits for work`) or one state written with
`state`: a file of single words under that first line is not opened, and the message says what it needs.
Each state becomes a rounded box, a state that holds other states a zone, a choice a diamond, the start a
small dot, the end a small dot with a ring, and each transition a connector with its words. Notes are left
out, and the message after opening says how many.

Mermaid entity relationship and class diagrams open too: a file that begins with `erDiagram` or
`classDiagram` or `classDiagram-v2`. Each entity or class becomes one box, with its attributes, fields and
methods as lines under its name, and each relationship a connector with its words. A line stays as it is
written, so a type such as `List<String>` keeps its angle brackets. A box keeps its first lines, and the
message after opening says how many boxes were cut short. The numbers at the ends of a class relation
(`"*"`, `"many"`) are not drawn, and the message says how many relations had them. A `subgraph` of an entity
diagram is not drawn as a group: its entities are boxes like the others.

A Mermaid architecture diagram opens too: a file that begins with `architecture` or `architecture-beta`.
Each group becomes a zone, each service a shape and each junction a small dot: a `database` or a `disk` is a
cylinder, a `cloud` or the `internet` a cloud, and any other service a box. Each edge becomes a connector, on
the sides of its shapes that the file names (`quay:R -- L:ledger`) where they fit the layout. The icon of a
group is left out, and the message after opening says how many.

A Mermaid Sankey opens too: a file that begins with `sankey` or `sankey-beta`. Each name becomes a bar and
each row a band with its amount. A row that cannot be read is left out, and the message after opening says
how many.

A Mermaid sequence diagram opens too, as a drawing of who talks to whom: each participant is a shape, one
connector runs from each sender to each of its receivers, and the messages in their order are a story that
Play walks. Its notes and the heads of its blocks are steps of that story too, each a caption at its shape.

A Mermaid mind map opens too: a file that begins with `mindmap`. Each line becomes a shape, joined by a plain
line to its parent: the nearest line above it that is set in less. A line of words alone is a rounded box,
`id[words]` a box, `id(words)` a rounded box, `id((words))` an ellipse, `id{{words}}` a hexagon and
`id)words(` a cloud; `id))words((` is a plain box. The icon and the classes of a node are left out, and the
message after opening says how many.

A Mermaid block diagram opens too: a file that begins with `block` or `block-beta`. Each block becomes a
shape, by the same bracket forms as in a flowchart, a block that holds other blocks a zone, a block arrow a
plain box with its words, and each edge a connector with its words. Superglass lays the blocks out itself, so
the columns, the widths and the empty cells of the file are not kept, and the message after opening says how
many such hints it left out.

A Mermaid C4 diagram opens too: a file that begins with `C4Context`, `C4Container`, `C4Component`,
`C4Dynamic` or `C4Deployment`. It opens with the C4 shapes of Superglass: a person, a system, a container, a
component, a database and a queue each become their shape, with the name, the kind and the description as
lines, a boundary and a deployment node become a zone, and each relation a connector with its words. The
title line is not kept: the diagram is named after its file. Styles, tags, sprites, links and the layout
settings are left out, and the message after opening says how many.

Other kinds of Mermaid diagram do not open. Git graphs, Gantt charts and pie charts do not open. If you drop
such a file on the drawing, it is kept as a file.

### DOT

A DOT file of Graphviz opens as shapes and connectors. Each node is a shape with its label, each edge is a
connector with its label, arrowheads and dashes, and each cluster is a zone. A record or a table keeps its
words, one field or row to a line. When every node says its place (`pos`), as in the output of Graphviz's
layout programs, the shapes stand where the file puts them, at its sizes, and Superglass draws the
connectors between them. A cluster is then a zone at its own box in the file (`bb`), and a cluster that
has no box of its own is left out. So is a cluster whose box cannot be read; the message after opening
counts both. A size that cannot be used (zero, a negative number, a word, a number that is too long to
read) is left to Superglass: the shape gets its usual size, and the message after opening counts it.
Superglass lays the file out itself, and the message after opening says that the places
were left out, in four cases: a node lies very far from the rest; the box of a cluster lies very far
from the rest; all nodes say the same place; a place is written too long to be read. In the first
three, a file that is too wide to lay out opens at the places of the file, as far as they fit on one
drawing. Any other graph Superglass lays out itself, to the right or downwards
as the file asks, with each cluster as a zone around its nodes. Only the first graph of a file opens.
Colours, fonts, pictures, ports and links are left out, and a shape that Superglass does not have becomes a
plain box. An attribute of a node that is not one of Graphviz's own is not read: the message after opening
counts those shapes together with the links, as details.

### PlantUML

A PlantUML file opens when it holds a component, deployment, use case, class, object or entity relationship
diagram. The file does not say where its shapes stand, so Superglass lays them out. Groups become zones. A
class or an entity becomes one box, with its fields and methods as lines under its name, also when the file
declares it more than once. Notes, colours and text styles are left out, except the notes of a sequence
diagram.

If the file holds several diagrams, the first one that begins with `@startuml` opens. A `.puml` or `.plantuml`
file with no `@startuml` line is read as one diagram. A `.pu` or `.iuml` file opens only when it begins with
`@startuml`, and an agent's tool takes only `.puml` and `.plantuml` files.

A state diagram opens too: each state becomes a rounded box with its description under its name, a state that
holds other states a zone, a choice a diamond, the start a small dot and the end a small dot with a ring.
A sequence diagram opens as a drawing of who talks to whom, and its messages in their order are a story that
Play walks. Its notes, the heads of its blocks and its dividers are steps of that story too. A file is a
sequence diagram when it has messages and declares only participants: with
`participant`, `actor`, `boundary`, `control`, `entity`, `database`, `collections` or `queue`, or not at all.
An actor becomes a person; any other participant is a box. One connector runs from each sender to each of its
receivers however many messages they exchange, so a long file of messages opens too.
Activity diagrams are not opened yet.
A C4 file that draws with the C4 macros, such as `Person`, `Container` and
`Rel`, opens with the C4 shapes of Superglass: the included library is not read, and a file that draws only
with other macros is not opened. A C4 sequence file opens too, as a drawing of its shapes and relations: what
stands between a boundary and `Boundary_End()` is inside that boundary. The rows of `AddProperty` become lines
under the next shape. Tags, styles, the legend and layout hints are left out.
A file that declares any other shape (`component Shop`) opens as a plain drawing. So does one whose arrows
are not written as plain messages (`<->`, `--|>`, `..>`, an arrow with a colour or with a circle at its end)
or whose messages name a participant in quotes that no line declares, unless a line of it is one that only
a sequence diagram has: `participant`, `activate`, `autonumber`, `alt`, `loop` or a divider between `==`
signs. A class, component or state diagram that holds such a line is not opened.

### D2

A D2 file opens with its shapes, its containers as zones and the connections between them. A D2 file does not
say where a shape stands, so Superglass lays the diagram out. A table or a class opens as one box, with its
rows or its fields and methods as lines under its name, and a block of text as plain text. Icons, styles,
imports of other files, the rows of a long table past its first lines and every board but the first are left
out, and the message says how many. A file is D2 when its name ends in `.d2`: D2 text has no first words that
tell it, so text from a pipe is not read as D2. The ending is all that tells it: any text file named `.d2` is
read as D2, and its lines can become the labels of shapes. A file with a zero byte in its first kilobyte is
not text, and is not read as D2.

### Excalidraw

An Excalidraw drawing opens with its boxes, ellipses, diamonds, sticky notes, text, frames and arrows where
they stood. A frame becomes a zone, and so does a box with other shapes inside it. An arrow that is not
attached but ends at one shape is connected to that shape. Colours are not kept, and a picture becomes a
plain box. Where more than half of its shapes and arrows have rough lines, the drawing opens in the icon set
Hand-drawn, which draws lines by hand; a drawing with clean lines opens in the usual icon set. Lines, drawings
by hand and arrows that end on no shape are left out, and the message says how many. Data that a shape
carries under `customData` is not read: the message counts those shapes together with the links, as details.

### Gliffy

A Gliffy file opens with its shapes where they stood, on the layers of the file, with the connectors between
them. A class or an entity becomes one box with its rows as lines of text. A box that holds other shapes
becomes a zone. A Gliffy diagram that was saved from a wiki page may have no file ending: drop it on the
drawing. An agent's tool takes a file whose name ends in `.gliffy`. A key of a shape that is not one of Gliffy's
own is not read: the message after opening counts those shapes together with the links, as details.

### Markdown

A Markdown file opens when one of its fenced code blocks holds a diagram: a block tagged `mermaid`, `dot`,
`graphviz`, `plantuml`, `puml` or `d2`. Superglass tries the first eight such blocks in their order. The
first of them that opens becomes the diagram, and it is read as a file of its own format is. If the file holds
several such blocks, the message after opening says which one opened.

Choose the file in "Open diagram", or drop it on the drawing by itself. A Markdown file that you drop with no
diagram that opens, or one that you drop together with pictures or other files, is kept as a file. Together
with diagrams it opens too, if it holds one. If you choose a file
with no diagram that opens in "Open diagram", nothing is opened.

The command line and an agent's tool do not look for fenced blocks. The command line reads a file that ends
in `.md` or `.markdown` only when the file is itself a diagram by its first bytes, such as a Mermaid file
under that name, and reads it as that diagram. The agent's tool takes no path that ends so.

### factory definition

A factory definition file is the file that the command "Save the definition as a file" writes. Its name ends
in `.definition.yaml`. It opens again as a drawing in a tab of its own: the card, the line of stations and
gates, the forms, the platform, the product and the standing checks.

To try it, open a drawing of a factory and run "Save the definition as a file". Then open the saved file:
choose it in "Open diagram", drop it on the drawing by itself, run `superglass new --from` with it, or let
your agent call `create_diagram` with `fromFile`. An agent's tool takes a file whose name ends in
`.definition.yaml`. A file that you drop together with pictures or other files is kept as a file; together
with diagrams it opens too. A file that you drop while you hold Alt is kept as a file.

Saving the opened drawing again writes the file as it was, where Superglass wrote the file and nothing was
left out. The drawing is named as the `name` line of the file says, and the answer of
`superglass new --from` repeats that name. If the file had no `name` line, the drawing is named after the
file, and the file saved again gains that line.

The constraints, the preferences and the values of the scopes of a file open as facts of the card, and what
a slot states differently for one of those values opens as a fact of that slot. Each standing check opens as
a shape of its own on a layer named Standing checks, below the others. A file saved again holds them. A part
that could not be drawn is counted in the message after opening.

You can change the file by hand. Keep it as Superglass writes it: blanks and no tabs before a line, two
blanks for each level, each key once in its place, each text on one line, and no anchor, alias or tag of
YAML. A file that breaks one of these is not opened, and the message names what is wrong and the line where
it stands. The table above says how many shapes open at the most, counting the card, the slots and the
forms: a larger drawing saves a file that does not open again.

## Files that do not open

Superglass never opens a file whose name ends in one of the endings below, and makes no diagram from it,
whatever is in the file. To tell what a file is that you choose, drop or name, it looks only at the first
1,024 bytes of the file. If they show what the file is, it tells you:

| File | File endings |
| --- | --- |
| A Visio drawing | `.vsdx`, `.vsdm`, `.vstx`, `.vstm` |
| A file in Visio's old file format | `.vsd`, `.vst`, `.vss`, `.vdx` |
| A Lucid import file | `.lucid` |
| A Lucid backup | `.laf` |

Otherwise it says only that the file is not one it opens. `superglass new --from-drawio` reads nothing of
such a file, so it never says what the file is. A pipe with such a name that you hand to
`superglass new --from` is read as any pipe is, past its first 1,024 bytes, and no diagram is made.

For a Visio drawing it also tells you a way that works: draw.io opens `.vsdx` files, and a `.drawio` file
saved there opens in Superglass. For a Lucid import file or a Lucid backup it tells you this way: copy the
diagram in Lucidchart, paste it into draw.io, save it there as a `.drawio` file and open that.

If you drop such a file on the drawing, it is kept as a file. "Open diagram", the command line and an
agent's tool make no diagram. For the command line and an agent's tool, a link counts as such a file when
its own name or the name of the file it leads to ends in one of them.
