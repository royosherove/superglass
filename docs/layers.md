# Layers: how a thing goes to another layer

A layer holds a part of a drawing. Press 3 for the "3D view": each layer is a sheet there, and the sheets
stand on floors, one above the other. Two layers can also share a floor. To split a layer in two, select
some of its shapes, right-click the name of the layer on the drawing and choose "Split layer". The shapes
go to a new layer beside it. In the advanced UI ("Change to advanced UI" in the status bar) the row of a
layer in the Layers panel has the same menu.

## To the layer beside: drag it onto that sheet

The layer sheets must show in the "3D view": "Show layer sheets", Alt+U (Option+U on a Mac), switches
them on and off. In the simple UI the button "Sheets" in the status bar does the same. Drag a shape, a
zone or a group until the middle of the shape or zone you hold is over the sheet of the layer beside. It
joins that layer while you still hold it. A zone takes the shapes that stand in it, and a group goes
whole.

- Hold Ctrl (Cmd on a Mac) to keep it on its own layer while you drag. Press the key after the drag has
  begun: a zone that you begin to drag with the key down leaves its shapes behind.
- Press Esc before you let go, and it is back where it was. After you let go, one Undo takes it back.
- A layer that the drag leaves empty is removed when you let go. One Undo brings the layer back, and a
  second Undo puts the thing back on it.

## To a floor above or below: Shift

In the "3D view", hold Shift and drag a shape up or down. The other selected shapes go with it. The
status bar says where it will land: let go to move it there. Two keys do the same for what is selected:
Shift+] is "Move selection to the layer above" and Shift+[ is "Move selection to the layer below". Where
no layer is above or below, the app adds one.
Where every layer of that floor keeps a size of its own, as the two halves of "Split layer" do, and the
shape would land beside all of their sheets, on open ground, the app adds a new layer there for it, on
that floor. The status bar says so before you let go. Undo takes the layer and the move back; where the
move left its old layer empty, the first Undo brings that layer back and the second takes the new one.

## By its name, where no sheet shows

In the "2D view", the key 2, a drag leaves a thing on its layer. In the "3D view" with the layer sheets
off, a plain drag does too, and Shift and a drag up or down still works. Shift+] and Shift+[ work in
every view. You can also pick the layer by its name:

- Right-click a shape, open "More" and choose "Move to layer", then pick the layer.
- Select one shape: the bar over it has the button "Move to layer", a picture of stacked sheets whose
  name shows when the pointer rests on it. Press it and pick the layer.
- Right-click a shape and choose "Options…": the tab "Place" has the row "On layer".
- Select the shapes, right-click the name of a layer in the "3D view" and choose "Move selection here".
  In the advanced UI the menu of a layer's row in the Layers panel has it too.

## Layers that hide one another in the "2D view"

Shapes that stand one over the other in 3D hide each other from above. A drawing can show its layers one
below the other in the "2D view", in flat pictures, SVG, PDF and slides, the top layer first, each with its
name on the left. "Layer 1" has none until you rename it. The "3D view" stays as it is. Choose "Lay the
layers apart in the flat view" in the list of commands or the settings of the diagram, or type
`echo '[{"op":"setSettings","layersApart":true}]' | superglass apply <diagram> -`. `false` takes it back.
While it is on you can go on drawing: a shape stays on its layer wherever you drag it, a new one lands on
the layer you point at, which the status bar names, and a connector between two layers can be bent for this
view alone. For one picture: `superglass screenshot <diagram> --view 2d --layers-apart --out flat.png`.

## Where a drag leaves the layer as it is

- Over a layer beside that is hidden or locked, the thing stays on its layer. Of a locked layer the
  status bar says that it "is locked".
- In the "Top view", the key 4, Shift and a drag up or down do not take a thing to a floor above or
  below: tilt the view first. The app says "From above a drag cannot change the layer." the first time,
  and names Shift+] and Shift+[ instead.

## What the status bar says

Select a shape in the "3D view". With a layer beside its own, it says "Drag it onto the sheet beside to
move it to that layer.", and the advanced UI adds the way by Shift: "Hold Shift and drag up or down to
move it to another layer." Of a zone it says "Drag it onto the sheet beside and its shapes go with it."
With no layer beside, the simple UI and the advanced UI both say the way by Shift. Where the simple UI
cuts the line short, rest the pointer on it to read it whole.

While you hold a thing over the sheet of the layer beside, the status bar names the layer it is on now
and the key that keeps it on its old layer, and ends with "Esc puts it back."

## Agents and programs

An agent or a program moves shapes to a layer with the operation [`moveToLayer`](api.md#movetolayer) of
[api.md](api.md).
