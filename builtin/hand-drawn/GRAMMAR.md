# Hand-drawn: how to read its pictures

Hand-drawn shows every concept shape as a small pen drawing: a pale shape with dark lines that wobble a little.

- **The picture** is the one that [Pictograms](../pictograms/README.md) has for the same shape, drawn again with a pen.
- **The fill** is pale: the Pictogram's colour, mixed most of the way to white.
- **The lines** are one dark ink, `#16181d`. On a dark canvas the lines around a picture are drawn in the app's light
  ink, `#f5f7fb`, so the picture keeps its outline. The lines inside it stay dark.
- **The outline of the main shape** is drawn twice, the way a hand goes over a line. A picture with many parts has one
  line, which keeps its file small.
- **No two lines are alike, and each stays as it is**: a picture looks the same every time and on every computer.

Boxes, zones, connectors and names look as they do in every other set.

## Where the pictures come from

A script draws them. Nobody edits them by hand.

    node scripts/themes/hand-drawn.mjs

It reads each picture in `builtin/pictograms/iconSet/`, draws it again with the app's pen (`src/freehand`), checks the
whole set and writes `iconSet/` and `superglass-pack.json`. Run twice, it writes the same files. After a change to a
Pictogram or to the pen, run it again, then `npx vitest run src/art/kept.test.ts -u`.
