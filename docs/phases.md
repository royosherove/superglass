# Phases: a drawing as it is today and as it will be

A drawing can name its **phases** in order, for example "Today", "Pilot" and "Scale". Every shape and every
connector **comes in with** a phase and, if it goes, is **gone from** a later one: "gone from Scale" means not
there as of Scale, nor after. One drawing then shows how a factory grows, in place of several drawings that drift
apart. An example: File, "Browse examples", the tab "AI factories", "Ticket to pull request in three phases". It
opens on its first phase: where you are in the Basic interface, and in the view "Phases" in AI factory.

## Add phases

Phases have a view of their own in the AI factory interface, with no key of its own: the tab "Phases", or Factory,
Views, "Phases view", or "Go to Phases" in the list of commands, Ctrl+K (Cmd+K on a Mac).

On a drawing with no phases the view shows a card with one button, "Add phases to this drawing". It makes two
phases, "Today" and "Next", in one step of Undo. What is drawn already is in "Today". "Next" is in hand: it is the
phase shown, and what you draw now comes in with it. On a drawing with no shape, "Today" is in hand. A phase is
the plan, and a shape's "Status" ("Built", "Planned", "Someone else's") is what is true today: neither sets the
other, and a card over the drawing then offers to have the shapes with the status "Planned" come in with "Next".

In the Basic interface, choose Flow, Phases, "Add phases to this drawing"; in the simple UI it is under More,
"Rename, add, move and remove phases". The list of commands, Ctrl+K (Cmd+K on a Mac), has it too. It makes the
same two phases where you are.

## See the drawing as of a phase

In the Basic interface, and in Build, Story, Simulate, Observe and the view "Phases" of AI factory, a drawing with
phases has one window at the top of the drawing, named "Phases". The phase in hand is the same in all of them.

- **The phases by name.** Press a name to take that phase in hand: the drawing is shown, counted and checked as of
  it. What comes in later is not drawn, and neither is what is gone by then. The card that comes when the pointer
  rests on a shape shows only the connectors that this phase has. The two arrows beside the names, "Previous phase"
  and "Next phase", step from phase to phase and stop at the first and at the last.
- **"All phases at once"** shows the drawing as the file has it: every phase is drawn and checked together. Once
  anything is gone from a phase, the old way and the new way are both drawn. A drawing opens with all phases at
  once, except an example with phases that you open from "Browse examples": it opens on its first phase.
- **The phase in hand** is not in the file and not undone: the browser tab keeps it through a reload.
- **What the phase brings**, in one line under the names: "Pilot: 6 new, 1 taken away". The first phase says what
  the drawing starts with: "Today: 5 shapes and 4 connectors". A shape that changes shape, is resized or is
  renamed from a phase on counts as changed there, once: "Pilot: 6 new, 1 taken away, 1 changed". A shape that
  only moves is not counted.
- **The story in hand**, in AI factory. A story belongs to no phase, and a step of it may cross a connector that
  a phase leaves out: the window then says so and names a story that fits, if one does. "Switch to that story"
  takes it, and pressing a phase takes it by itself where no other can be meant.
- **Keys.** While the names have the keyboard, the arrow keys choose a phase and Shift+Enter renames it. "Next
  phase" and "Previous phase" in the list of commands put the keyboard there; Escape gives it back.
- **The x** hides the window in every view, and "Show phases" in the bottom right corner of the drawing brings
  it back. Drag the window by its top to move it; press its top twice to put it back. To move "Show phases" to
  another corner, drag it there, or run the command Put "Show phases" in the next corner: it is in "More", in
  the menu Phases and in the list of commands, Ctrl+K (Cmd+K on a Mac). This browser keeps all of it, for every drawing.

In Bottleneck and Movie every phase is drawn and nothing of phases stands over the drawing. In the Basic interface
the window shows no numbers and no "Roadmap", and Play (Space) sends data only where the phase in hand has a shape
and a connector. In Build, Story, Simulate, Observe and "Phases", with a phase in hand, a run is of the drawing as
of that phase: work starts and travels only where the phase has a shape and a connector, with the numbers that
the phases up to it change. An agent that reads the view is told which phase such a run is of, and a
run that you keep in the app while a phase is in hand is named with it, as in Run 3 (Pilot). An agent that
asks what you are looking at is told the phase in hand and its place as well, as in The phase in hand is
“Pilot”, phase 2 of 3, and where the stage shows every phase all the same, as in Bottleneck and Movie, it is
told that too. In Bottleneck and Movie, and with "All phases at once", a run, a story and the
numbers are of every phase at once. While such a run is on the stage, the status bar says "This run is of all
phases at once." on a drawing where a thing is gone from a phase, a phase changes a number, or a shape is
another shape or stands in another place from a later phase on. While the phase in hand does not have every
shape of a recorded run, the Observe panel says how many are missing and what to press to see the whole run.

## Say when a thing comes and goes

- **Draw it in its phase.** Where the window stands, what you draw while a phase is in hand comes in with that
  phase: a shape, a connector, a block and a copy (Duplicate, Paste, a drag with Alt held, or Option on a Mac). With
  "All phases at once", and in Bottleneck and Movie, what you draw is there from the first phase; a copy
  keeps what its original says. A copy of a shape that is another shape, or stands in another place, from the
  phase in hand on is the shape you see, beside where you see it.
- **Choose for what is selected.** While shapes or connectors are selected, the window shows two fields, "Comes in
  with" and "Gone from" ("it stays": gone from no phase), in place of what the phase brings, its number, "Roadmap"
  and "Present". One choice is one step of Undo for the whole selection, and "Gone from" takes a later phase than
  "Comes in with". What the phase in hand then leaves out is no longer drawn, and a message says where it went.
- **In the options**, in every view, the same two fields are rows: under "About it" for a shape, under "In a run"
  for a connector. In the list of commands, type "shape phase": "Selected shapes come in with a phase..." and
  "Selected shapes are gone from a phase..." put the keyboard on the field.
- **A connector follows its shapes.** It is there only when both its ends are, so one that says nothing of phases
  comes and goes with its shapes. The diagram inside a shape is there only while a shape that holds it is.

## Delete, cut and move

- **Delete with a later phase in hand** leaves what was there in an earlier phase: the thing is gone from the
  phase in hand and stays in the phases before, and a message says so: '"Ticket" is gone from "Scale". It stays in
  earlier phases.' What came in with the phase in hand itself is deleted. Both are one step of Undo.
- **Delete with "All phases at once"** or the first phase in hand, and in Bottleneck and Movie, takes a
  thing out of every phase; where it was drawn in more than one, the message says "from every phase".
- **Cut with a later phase in hand** takes a thing out as Delete does. **Paste** always makes a new thing, which
  comes in with the phase in hand.
- **A move made with a later phase shown counts from that phase on.** Drag a shape, or move it with the arrow
  keys or with the move handle of the 3D view: it stands at the new place in that phase and in every phase after
  it until one gives it another place, and earlier phases keep it where it was. The status bar says so the first
  time: '"Review" moved from "Pilot" on. Earlier phases keep it where it was.' Undo takes the move back. Align,
  Space evenly and the X and Y fields in the options of a shape count from that phase on too. Arrange the
  shapes and Arrange this layer arrange the shapes that you see, each in the zone you see it in, and count from
  that phase on too. The options stay
  open when you press another phase, so you can read or set the place of a shape phase by phase. A zone moves
  from that phase on too and takes along the shapes that the phase draws in it; a shape that is gone by that
  phase stays where it is, and the zone stays on its layer. Copy, Cut, Duplicate and a move to another layer
  take those same shapes with a zone. A move to another layer also takes a shape that is gone by that phase
  and stands in the zone in the first phase, so the earlier phases still show it in its zone. With the first
  phase shown, a zone that you move, on its layer by a drag or the arrow keys or to another layer by a key, a
  menu or Shift and a drag in the 3D view, also takes a shape that stands in the zone and comes in with a
  later phase. To see a shape
  that moves, open the
  example "From one server to two regions" (File, Browse examples, the tab "Cloud") and press "Next phase": the
  server stands in the public subnet on "One server" and in the private subnet from "Balanced" on.
- **Change shape with a later phase shown counts from that phase on.** Choose "Change shape..." or "Change shape
  to": the shape is the new one in that phase and in every phase after it until one makes it another shape, and
  earlier phases keep it as it was. A message says so: 'Review changed to Database from "Pilot" on. Earlier
  phases keep it as it was.' Undo turns it back. Pick the old shape again in that phase and the shape is the
  same in every phase again. A change to or from a zone, or into a picture, shows in every phase.
- **Resize with a later phase shown counts from that phase on.** Pull a handle of the shape, press Make taller
  or Make shorter, choose Make the same size, or type into Width, Depth or Height in the options: the shape has
  that size in that phase and in every phase after it until one gives it another size, and earlier phases keep
  it as it was. The status bar says so the first time: '"Review" resized from "Pilot" on. Earlier phases keep it
  as it was.' Undo takes the resize back. A pull on a side or a corner also moves the middle of the shape, from
  that phase on. The fields show the size of the phase shown. A zone is resized from that phase on like any
  shape. A bar of a Sankey has one size in every phase, and a turn shows in every phase; the status bar says
  that the first time too.
- **Rename with a later phase shown counts from that phase on.** Rename the shape on the stage, or type into
  "Name" in its options: the shape has that name in that phase and in every phase after it until one gives it
  another name, and earlier phases keep the name they had. The status bar says so the first time: '"Second
  look" renamed from "Pilot" on. Earlier phases keep it as it was.' Undo takes the rename back. Both fields show
  the name of the phase shown, and so does the card that comes when the pointer rests on the shape or on a
  connector to it. What "This is" says of such a connector uses that name too. Type the earlier name again in
  that phase and the shape has one name in every phase again. A sticky note, a zone and a connector have one text
  in every phase. The list of commands and "Go to" find the shape by the name of the phase shown and by the name
  it starts with.
- **A shape has one look.** A change of its colours or its lines shows in every phase, and so does a change of
  the name of a zone or of the text of a sticky note. With a later phase in hand the status bar says so the
  first time: '"Review" changed in every phase: looks, zone names and sticky note text do not change by phase.'
- **Take a change of one phase back.** The options of a shape that moves, changes shape, has another size or
  has another name in a later phase say so under "About it", one line for each such phase: 'From "Pilot" on:
  moved.', 'From "Pilot" on: moved and resized.', or 'From "Pilot" on: renamed.' Press "Take it back" beside
  the line: from that phase on the shape is drawn as the phase before draws it. Undo puts the change back.
- **Take changes back for several shapes, or keep them for every phase.** Select the shapes and open the list of
  commands with Ctrl+K (Cmd+K on a Mac), or right-click one of them and open "More". "Take back what changes in
  this phase" draws them, from the phase shown on, as the phase before draws them. "Draw the selected shapes the
  same in every phase" makes every phase draw them as they are shown now. Undo turns either back.
- **A drawing file can give a shape another place from a later phase on.** In the file, add "position" with an
  "x" and a "z" to an entry of the shape's "later", beside "from", the id of the phase:
  `"later": [{ "from": "p_pilot", "position": { "x": 120, "z": 360 } }]`. With that phase shown, and with every
  phase after it until one gives another place, the shape, its name, its frame and its lines are drawn there, on
  the stage and in the pictures of that phase. A connector that ends on such a shape takes the route that the
  app works out while the shape is drawn at that other place; the bend points you made are kept and are drawn
  again in every phase in which the shape stands where it starts. While such a connector is drawn on the route
  of the app, Remove all bend points is not offered for it, and Tidy the connectors asks
  for an earlier phase. "All phases at once" draws it where it
  starts. The handles of such a shape stand where it is drawn.
  A zone may say a place this way too. An older copy of the app takes it off a zone: it says so when it opens
  the file, draws the zone where it starts and leaves the place out of a save.
- **A drawing file can give a shape another size from a later phase on.** In the file, add "size" with a
  "width", a "depth" or a "height", or several of them, to an entry of the shape's "later":
  `"later": [{ "from": "p_pilot", "size": { "width": 120 } }]`. With that phase shown, and with every phase
  after it until one gives another size, the shape is drawn in that size, on the stage and in the pictures of
  that phase. Every earlier phase draws it in the size it starts with, and a measure that the entry leaves out
  stays as it was. An older copy of the app does not know "size" there: it says so when it opens the file, draws
  the shape in the size it starts with in every phase, and a save from it leaves that size out. A resize made
  in the app with that phase shown writes such a size. A zone may say a size this way too. An older copy of the
  app takes it off a zone: it says so when it opens the file, draws the zone in the size it starts with and
  leaves the size out of a save.
- **A drawing file can give a shape another name from a later phase on.** In the file, add "label" to an entry
  of the shape's "later": `"later": [{ "from": "p_pilot", "label": "Second review" }]`. With that phase shown,
  and with every phase after it until one gives another name, the shape has that name, on the stage and in the
  pictures of that phase. Every earlier phase draws the name it starts with. A sticky note and a zone keep one
  text in every phase. An older copy of the app does not know "label" there: it says so when it opens the file,
  draws the name the shape starts with in every phase, and a save from it leaves the other name out. A rename
  made in the app with that phase shown writes such a name.

## Rename, reorder and remove a phase

"Change phases" in the window is a menu: "Add a phase", "Rename this phase", "Move this phase earlier", "Move this
phase later" and "Remove this phase...", and with them "Move the phases' window with the arrow keys". The "+"
beside the names adds a phase after the last one and asks for its name; Escape there takes the new phase back. A
double press on a name renames it.

- A drawing has at most 12 phases, and a name 1 to 40 characters. No two names are alike, letter case aside.
- A move that would leave a thing gone before it comes in is refused, and a message says why.
- **Removing a phase** asks first where its changes go. For "Pilot": 'Merge into "Today"' (the phase before),
  'Merge into "Scale"' (the phase after) or "Keep it"; Enter takes the first way. Merged into the phase before,
  that phase is drawn as the removed one was; every other phase is drawn as it was. What is then in no phase at
  all is deleted, and the question says so before you press: '1 connector is in no other phase and will be
  deleted: "Build to Review".' Where a change of shape will be lost with the phase, the question says that too:
  '1 change of shape will be lost: "Review".' One Undo brings back the phase and everything that was deleted with
  it.

## The roadmap

The roadmap is the drawing read phase by phase. Each phase has a row: what it adds ("New"), what it changes
("Changed"), what it takes away ("Taken away"), and four measures of one simulated run of the drawing as of that
phase: "Done" by the [working day](business-case.md#what-each-row-is), "Lead time", "Cost each" and "Waits most",
the shape where work waits longest. Each number is held against the phase before: "better", "worse" or "the same".

Under "Changed" a phase lists the numbers it changes, every shape that changes shape in it ("Review: changed to
Database"), every shape that is resized from it on ("Build: resized") and every shape that is renamed from it
on, by the name it had before ("Build: renamed"). A shape with several of these is one line: "Build: resized
and renamed".

- In the view "Phases" the table stands in the panel under the drawing: the key Y hides and shows it, and
  "Roadmap" in the window opens it. Press a row to see its phase. Every phase is run with the scenario chosen in
  "Scenario" over the table; a phase in which nothing was done has no numbers and says why.
- The window shows one number of the phase in hand, such as "Done 42 a day, was 16 a day (better)". Press it to
  choose among "Done", "Lead time" and "Cost each".
- From every other view, "Roadmap" in the window or Factory, Phases, "Show the roadmap" opens the table as a
  sheet. "Copy as text" there puts it on the clipboard, to paste into a mail or a document as a table.

## Present and export

- **"Present"** in the window (Shift+5 in the view "Phases"), from two phases on, shows the phases one by one on a
  bare stage, from the phase in hand, or the first when none is: the Right arrow shows the next, the Left
  arrow the one before, Escape ends. A plate names each phase with its place ("2 of 3") and its one number, and
  after the last phase comes the roadmap's table. From Build, Story, Simulate and Observe, Present tells the
  story in hand as of the phase in hand and names the phase in its line; from Bottleneck and Movie it tells it
  with every phase drawn.
- **An export** made with a phase in hand, where the window stands, is of the drawing as of that phase, and its name
  says so: "Ticket to pull request in three phases, as of Pilot.svg". JSON is the file itself, always whole. A
  file of a running view (the results, the story, the trace, the bottleneck, a movie) is of the run on the
  stage: of the phase in hand in Build, Story, Simulate, Observe and "Phases", and of all phases at once in
  Bottleneck and Movie.

## In the file, by command line and by MCP

The phases and the two fields of every shape and connector are part of the drawing's file. So are a phase's
sentence of what it is about and the numbers it changes, as the example's "Scale" gives "Review" six at once: you
write them in the file (the sentence also as `about` of the operation `setPhase`), and the app shows them under
the roadmap's table (the sentence beside the phase's name, the changes under "Changed"). The fields and the rule:
[Phases](ARCHITECTURE.md#430-phases) in ARCHITECTURE.md.

The [outline](api.md#the-outline) names a drawing's phases and says where a zone stands and how large it is
from each later phase on, and which name or kind another shape has from each later phase on; an operation that
puts a shape `in` such a zone warns when the shape lies outside it in a later phase. A run takes a phase:
`--phase` on the
[command line](cli.md#factories-and-scenarios), `phase` on the [MCP server](mcp.md#tools). A picture and an
export take a phase too: `superglass screenshot <diagram> --phase Pilot --out pilot.png`, the same flag on
`superglass export`, `phase` in the options of an export, and `phase` on the tools `screenshot_diagram` and
`export_diagram`. The file shows the drawing as of that phase, like an export made in the app with that phase in
hand. The operations
[`setPhase`](api.md#setphase) and [`removePhase`](api.md#removephase) make, rename, reorder and remove phases, and
`phase` and `until` on a shape or a connector say which phase it comes in with and which it is gone from: through
the API, `superglass apply` and the MCP tool `apply_ops` alike. What an operation draws with neither is there
from the first phase. A change that an operation makes counts in every phase, unless it says `fromPhase`:
[`updateShape`](api.md#updateshape) with that word gives a shape a name, a place, a size or a kind from that phase
on, as you do with the phase shown.
