# Sankey diagrams

A Sankey diagram shows where amounts go: bars with bands between them, each band as wide as its amount.

## Make one

Copy three columns of a spreadsheet (from, to, amount) and paste them onto the drawing. You get a bar for
each name and a band for each row. Rows typed with commas work too:

```
Harvest, Mill, 90
Harvest, Seed, 10
Mill, Bakery, 70
Mill, Feed, 20
```

- Rows with tabs or semicolons work as well, with a decimal comma too (1,5), and so does a Markdown table.
- The message after the paste offers to paste the table as text instead. Undo takes the Sankey away.
- "Add a Sankey" in the list of commands, Ctrl+K (Cmd+K on a Mac), adds a small one to begin with, or one
  from a table you copied. "Browse examples" in the File menu has a tab "Sankey". In the simple UI the
  File menu is under "Menu".

## Change the amounts

- Select a band and press Enter, or double-click it, and type a new amount.
- Right-click a bar or a band and choose "Options…". The tab "Amounts" has the amounts of that one bar or
  band. Press "Whole Sankey" there for every amount and for the field "Unit": what is counted, such as $
  or TWh.
- "Sankey: edit the amounts" in the list of commands opens the same tab for the selected bar or band.
- In the rows of "Amounts", Up and Down go from one amount to the next, and Enter keeps what you typed
  and goes one row down. Tab leaves the rows.
- A screen reader tells how many rows "Amounts" has, and reads the new sums of what is selected after an
  amount changes.
- For the whole Sankey, "Raw table" shows every band as a line of from, to and amount. Change the lines
  and press "Apply": nothing changes before that.
- Paste a table while a Sankey is selected: its amounts change, new rows add bars and bands, the rest stays.

## Move a bar, make it taller

- Drag a bar, or move it with the arrow keys: its bands follow.
- A Sankey lays its bars where their bands run level: a bar that you move stays where you put it, and the
  other bars settle around it.
- A bar that you let go right beside where the Sankey would put it goes back to the Sankey.
- In the 3D view a selected bar has a handle that makes it taller or shorter. The commands "Make taller"
  and "Make shorter" do the same.
- The length of a bar is its amount: change the amount to change the length.

## Bend a band

A selected band has a round dot at its middle. Drag the dot across the flow to bend the band: a small
label says how far. The band stops where it would lose its width. Double-click the dot to straighten it.
After you let go of the dot, the arrow keys that point across the flow move the bend one grid step, five
with Shift, and Delete straightens the band. An agent bends a band with `bow` of
[`updateConnector`](api.md#updateconnector): a number bends it, `0` or `null` straightens it.

## Right-click a bar or a band

The row "Sankey" holds "Style" (Ribbons or Paper), "Colours" (Drawing colours, By meaning or One colour) and:

- "Steps down in 3D": each column stands one step lower than the one before it.
- "Tidy the order": puts the bars of each column in an order in which fewer bands cross.
- "Copy as a table": rows of from, to and amount, to paste into a sheet.
- "Select the whole Sankey".

A band has three more rows: "Amount", "This band goes back" and "Make it a plain connector". A bent band
has a fourth: "Straighten this band".

## Play it

"Play data flow" in the list of commands sends dots along the bands by their amounts, and a line says what
one dot stands for and how long a round takes. It plays in Basic: in AI factory, click "Basic" first.

## Open one from another tool

A draw.io page drawn as a Sankey and a Mermaid Sankey file open as a Sankey: [draw-io.md](draw-io.md) and
[import.md](import.md) say when.

## Save it

- "Save diagram" in the File menu writes the diagram file. It keeps the amounts, the unit, the style, the
  colours and what you did by hand: where a bar stands, how tall it is and how a band bends.
- A long column whose bars an agent placed, or a text, opens as the same drawing every time: for such a
  Sankey the file also says, for each bar that was placed, whether the bar stands at that place.
- A Sankey saved as an SVG, PDF or PowerPoint file looks as it does on the canvas.

A script uses `superglass sankey` ([cli.md](cli.md)), an agent the operation `setSankey` ([api.md](api.md)).
