# The design document

The design document is made from the drawing: what the factory is, layer by layer and shape by shape, its
scenarios with their numbers, what the check found, and the decisions. It is ONE file a client opens in a
browser, with the pictures inside it. Nothing in it is typed anywhere but on the drawing, so when the drawing
changes, one press makes the document true again.

## Making it

- **One press.** Ctrl+K (Cmd+K on a Mac), type "design document", Enter. The file `<drawing> - design document.html` is saved,
  and a message says what was saved ("Saved the design document as one file (HTML): 8 sections, 2 scenarios
  run."). The first row of the list is "Save the design document". After "Save as text (Markdown)" in the
  dialog, this browser's one press saves the text until the HTML is saved from the dialog again: the row then
  says "Its text alone (Markdown), with no picture", and so does the message.
- **With a first page of your own.** The row under it, "Design document…" (type it whole, or one Arrow down),
  Enter. The keyboard is in "Prepared for". Type who the document is for, Tab, who prepared it, Tab, an
  introduction. Enter in a field saves the file. These three are kept in the drawing's file (one undo step);
  Esc, the "x" and a press beside the dialog change nothing. Where you typed words that the drawing does not
  hold yet they ask once: "Discard them", go on writing, or press again to close without them.
  An agent or a script fills the same three with the operation [`setFactory`](api.md#setfactory) (`cover`).
- **From the decisions.** "Decisions…" has the button "Design document…" at its foot.

Both commands are there in AI factory and in Basic. They have no key of their own.

The dialog also has:

- **The sections as tick boxes.** A section that is unticked is left out of the file. The boxes are this
  session's; the file keeps none of it.
- **One line of what the document will hold and what it lacks**: "42 shapes on 4 layers and 38 in 3 diagrams
  inside, 2 scenarios, 1 decision, nothing to fix. 59 shapes have nothing written on them."
- **How it begins**: its first forty lines, as they will read.
- **Save as one file (HTML)** (Enter), **Print…**, Ctrl+P (Cmd+P on a Mac) while the dialog is open,
  **Save as text (Markdown)** and **Copy as text**. A save closes the dialog; Print and Copy leave it open.
  The one press saves in the format saved last from the dialog in this browser (HTML at first), with every
  section.

## A PDF

"Print…" opens the browser's print window on the document (no new window is opened; the app's own window is
not what is printed). Choose "Save as PDF" there. The pages are upright A4; a layer begins a page; a shape's block is not broken over two pages; the page
leaves no room for the browser's own head and foot.

## What is in it

| Section | What it says |
| --- | --- |
| The title | The drawing's name, "Design document", the day, and "Prepared for … by …" where typed |
| In short | Your introduction; how many layers, shapes and connectors; where work starts and ends; one row for each scenario (work, result, lead time, done, cost); what the check found, counted; the decisions, counted; how many shapes run on usual numbers |
| At a glance | The drawing from above; the layers from the top down with their shapes; where a shape has a state, the states counted in one line ("States: planned (12), built (5)"); what each kind of shape is, in one sentence, for a reader who never saw the app |
| Layer by layer | Each layer with its picture. A shape that has something written about it gets a heading of its own: its explanation, its facts, the numbers set for a run, its decisions. The others share one line, "Also on this layer: …". A shape that has a state is named with it: "Coding agent (planned)". An account zone that has an account id is named with that too: "Payments (planned, account id 123456789012)", and in the pictures the id stands under the zone's name, as on the stage |
| Diagrams inside | Each diagram inside a shape, once, told the same way |
| Threat model | Only where the drawing has a trust boundary. How many trust boundaries, shapes and flows were read; the levels of trust, the least trusted first, where the layers of the drawing are levels, with a line of its own for each diagram inside a shape that shows levels (3 at the most, then a count of the rest); each boundary with the shapes and the boundaries inside it (a boundary drawn as a line says that it has no inside); each flow that crosses a boundary or goes across a line, with the words on it, how it moves between the levels (it falls into more trust, climbs out or stays on its level) and its decisions; and what to look at, in the sentences of [`superglass threats`](cli.md). A drawing that is [not read as a threat model](api.md#get-apidiagramsidthreat-model) has the heading and the one sentence that says so |
| Scenarios | Each scenario: its story, then "What the simulation says" in the words Simulate says them, and its what-ifs by name |
| What the check found | What is to fix, each with its ways out; ideas; what was accepted as intended; or "Nothing to fix." |
| Decisions | Every decision in full (see [decisions](decisions.md)) |
| How this document was made | The drawing, the day, each scenario's run, what the numbers cannot tell, what is not in the document |

A section, a table or a line with nothing to say is left out: a drawing with no scenario has no table and no
section "Scenarios"; a drawing with no trust boundary has no section "Threat model"; a drawing in which no shape takes part in a run says
nothing of a check; a drawing in which nothing says how work runs says so in one line, with no scenario and
nothing of a check. Made in Basic, where nothing runs, a drawing that holds no scenario of its own is told as
what is drawn ("The drawing at a glance"), with nothing of a check. A scenario that cannot be run says why in one line and shows no figure. Eight scenarios are
run at the most; more are named.

On a drawing with phases the document says which phase it is of, under its title and in short. Made in the Basic interface, or in Build, Story, Simulate, Observe or the view Phases, with
a phase in hand in the phases' window, it is of the drawing as of that phase: its counts, its pictures and every
scenario's figures, which are the roadmap's figures for that phase. Made with "All phases at once", or in a view
whose stage shows every phase (Bottleneck and Movie), it draws every phase together, lists what each phase brings, and gives each
scenario a row a phase with the roadmap's figures of that phase. A drawing with no phases says none of this.

No code name of the app is in the document: a shape is said by its name and its kind by its plain name.

## What it does not do

- It is for reading and printing. It is not a Word file, and is not tried in Word.
- It holds no picture in 3D, no trace of single pieces of work, and it runs no what-if.
- The text (Markdown) holds no picture.
- A picture too wide for its smallest word to be read at the page's width (11 px on a screen) is shown in
  parts, from the left, each sharing a stretch with the next. A picture of a whole drawing whose layers follow
  it stands whole as an overview: its names are read in the layers' pictures. In print a word of a picture is
  about a fifth smaller than on a screen.
- "The design document" is not an entry of File, Export…, and there is no `superglass document`, no command of
  its own: its text is handed out by an export, by the API, the command line and MCP alike (`document` as `md`:
  [the API's page](api.md#exports)). The API and the command line name it as the app names its file; MCP writes
  it as `exports/<the diagram's id>-document.md`. The file with its pictures inside is the app's alone.
