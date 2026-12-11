# Icon tiles

Coloured tiles with a bold symbol, in the manner of cloud architecture icons.

An icon set changes how the shapes of a diagram look. A diagram has one set at a time. Switching it redraws every shape and keeps every name, line and place. A
shape's size can change with its picture: run `superglass check <diagram>` afterwards.

- Its id is `tiles`. A new diagram starts with this set.
- In the app: the Library, "Icon set".
- From a terminal: `superglass catalogue --theme tiles` lists every shape at the size this set draws it.
- To switch a diagram to it: `echo '[{"op":"setSettings","shapeTheme":"tiles"}]' | superglass apply <diagram> -` ([setSettings](../../docs/api.md#setsettings)).

## What it draws

- It has a picture of its own for 216 shapes, one file a shape: `iconSet/<shape id>.svg`.
- No set has a picture of a zone: a zone looks the same in every set. A shape that its pack's page calls a plain outline is drawn as that outline, with its
  name. A shape that stands for an AWS service, or for a part of one, is drawn with AWS's own icon of that service: the file that the folder holds for it is not
  shown.
- Every other shape is drawn with the set's picture of the shape most like it. By pack: 1 of Flow.

What a shape means is on the page of its pack: [The packs](../README.md#the-packs).

<!-- Made from this set's files (superglass-pack.json, iconSet/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
