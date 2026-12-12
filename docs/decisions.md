# Decisions on the drawing

A decision is a record on the drawing: what was decided, why, what else was considered and what follows. It is
written the moment a room agrees, at the shape it is about, without leaving the keyboard, and it is still there,
under the same number, in what is mailed afterwards.

## Writing one

1. Select the shape (or several shapes and connectors; with nothing selected the decision is about the whole
   drawing).
2. Press Ctrl+K (Cmd+K on a Mac), type "add a decision", Enter. ("decision" alone finds it too, under the shape "Decision" and
   the kind "Decision model".)
3. The keyboard is in "What was decided". Type it, Tab, type why, Ctrl+Enter (Cmd+Enter on a Mac).

Tab walks the form in the order of the page: What was decided, Why, What else was considered (an option and why
not, as many as eight), What follows, State, Decided by, On, About. Tab stops at fields alone, so a sentence typed
after a Tab always lands in a field: in an option, Enter goes on to the next option (a new row once this one says
something; the button "Add another" does the same for a pointer), and Backspace in an empty option removes it. An
option removed by its "x" leaves the keyboard in the option before; if it had words, "Option 2 removed. Put it
back" stands under the options and one Ctrl+Z (Cmd+Z on a Mac) in the form puts it back, until you type on. Ctrl+Enter saves from
anywhere in the dialog, a button of its foot and the "x" too. The message "D1 saved" goes when the save is undone.
Esc, Cancel and a press beside the dialog change nothing. One save is one undo step. Words you typed are never left in
silence: Esc, the "x" and a press beside the dialog first ask "Save or cancel your changes" (with "Discard them");
pressed a second time they close without saving, and going on writing answers the question. With nothing typed
Esc closes at once.

Other ways in: the fold "Decisions" of the Design tab ("Add a decision…" at its foot), and the button "Add a
decision" in the list.

## Reading them

- **The tag.** In Build of AI factory a shape that a decision names wears a small tag, "D1" ("D1 +2" where three
  decisions name it). It is filled for "Decided" and outlined for "Proposed"; a shape whose decisions were all
  replaced wears none. At 100 per cent and nearer it has its full size; zoomed out it shrinks with its shape, as a
  start or end flag does, and where its letters could no longer be read it is a plain plate in the same colour.
  It stands beside the shape's lower left corner, else beside its upper right, and never on a name, a flag, a
  breakpoint, a warning mark, a wait's sign, a line under a shape, another shape, the marker of what is selected,
  a bar of the page, the chip of a diagram inside or the cloud of a shape that stands for something on AWS: where
  neither place is clear it is not drawn at that zoom. In 3D a selected shape wears none. A press on a tag opens
  the list at its record. There is no tag on a connector, none for the whole drawing, none in the other views,
  none in Basic and none in an exported picture.
- **The card.** Pointing at a shape or a connector that a decision names shows its card, in every view and in
  Basic: "D1 Decided: …", the first lines of why, and "Considered: …". The card opened whole (the one "More"
  opens, and the one a shape gone to shows in front of a room) shows every record in full; while presenting its
  words have the audience's size and nothing in it is pressed.
- **The list.** Ctrl+K, "Decisions…": every decision of the drawing. Type to narrow it by any word of a record.
  The arrows choose a row, Enter goes to what the record is about (it opens the diagram inside where the shape
  stands there) and closes. Opened this way it is the list alone, as high as the dialog (fifteen rows in a window
  720 px high). "Read or edit" on the row in hand opens its form under the list, which is then three rows:
  change it and press Ctrl+Enter, and the whole list is back. Opened at a record (a tag, a row of the fold) or
  for a new decision, the form is open from the start.
- **The fold.** The Design tab has a fold "Decisions (n)", closed at first. With a shape or a connector selected
  it names the decisions about it, and where there is one it stands above "In a run", in view without scrolling
  in a window 720 px high; with none it stands under "In a run". With nothing selected it names the drawing's
  first five and "All decisions…". In Basic it is there only where the drawing has a decision.
- **As text.** "Copy all as text" in the list, or "Copy the decisions as text" from Ctrl+K: the register (a line
  a record) and every record in full, as plain lines ready for a mail; where a part has several lines, those
  after the first are set in. No id is in it.

## The rules

- **The number is given once and never used again.** A new record takes one more than the highest number ever
  given in the drawing; deleting a record lowers nothing. "D4" in a document mailed last week is D4 today. A
  number has fifteen digits at the most: a drawing that has given D999999999999999 takes no new decision, from
  the Decisions window or from an agent, and says so.
- **Three states.** "Decided" (a new record: the room agreed), "Proposed", "Replaced" (with the record that
  replaced it: the list says "(replaced by D2)").
- **A decision outlives its shape.** When the shape is deleted the record stays and says "{name}, a shape that is
  no longer in the drawing". Undo brings the shape back and the record names it again.
- **It follows the shape.** A rename shows in the record. Wrapping the shape, unwrapping it and "Move into" take
  the record along into the diagram inside and out. Where an unwrap or a move must
  give the shape a new id (the diagram it arrives in already has a shape of that id), the record names the
  shape under its new id. "Put in…" moves no shape to another
  diagram and changes nothing of a decision.
- **A copy has no decision.** Paste and Duplicate carry none. After a cut and a paste the record says "no longer
  in the drawing": select the pasted shape, open the record and press "Add the selected shapes".
- **Limits.** 200 decisions a drawing; 140 characters for what was decided; 1,200 each for why and what follows;
  eight things considered (140 characters, and 400 for why not); 24 shapes and connectors a decision; 80
  characters for who decided. The dialog says which limit is passed and does not save; a file that passes one is
  shortened when it is opened, with one message.

## In the file

A drawing that never had a decision is saved with no `decisions` part. Otherwise the file holds one more part
beside `explanations`:

    "decisions": {
      "given": 2,
      "records": [
        { "id": "dec_k3x9q2ab", "number": 2, "title": "Every model is reached through one gateway",
          "state": "decided", "why": "…", "considered": [{ "what": "…", "why": "…" }], "follows": "…",
          "about": [{ "node": "n_llm_gateway", "name": "LLM gateway" }], "by": "…", "on": "2026-11-27" }
      ]
    }

`given` is the highest number ever given; it stays when every record is deleted (`"records": []`). Where a
file's `given` is no whole number up to 999999999999999, opening the file says so and takes the highest number
of a decision that it read; a record whose own number is past it is left out, and that is said too. An entry of
`about` names a shape (`node`) or a connector (`edge`), with `diagram` for one in a diagram inside, and keeps the
name the item had.

**An older build of the app** (before this part) opens such a file, says "1 problem was repaired: Ignored the
unknown property "decisions" on the diagram", and does not carry the decisions: a file saved from there has none.

## For an agent

An agent, a script and the command line write a decision with the operation `setDecision` and take one away
with `removeDecision` ([the API](api.md#setdecision)): thin doors on the model's own edits, through the same
reader as the dialog. What they send is kept as words. A part that is longer than a record keeps is refused
where a file is shortened, and so is a part that holds a mark that nobody sees (a zero-width letter, a mark that
turns the direction of the writing); the dialog and a file do not refuse such a mark. The outline of a drawing
lists its decisions with their tags, a line each: the tag, the state, what was decided and what it is about.
