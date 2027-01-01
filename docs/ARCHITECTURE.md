# Superglass architecture and module contracts

Superglass is one model of a diagram (`src/model/`) with four ways in: the page (`src/`), the server
(`server/`), the command line (`cli/`) and the MCP server (`mcp/`). The model and what stands on it
(`src/geometry/`, `src/api/`, the engine in `src/factory/`) are pure: they run in a browser and in Node
alike. To see what the product does, read the [README](../README.md); to send a change, follow
[CONTRIBUTING.md](../CONTRIBUTING.md).

- [The model](#the-model)
- [The folders](#the-folders)
- [The rules a change keeps](#the-rules-a-change-keeps)
- [The product's name](#the-products-name)
- [1. Stack and rules](#1-stack-and-rules)
- [2. Model and coordinates](#2-model-and-coordinates)
- [3. Modules and file ownership](#3-modules-and-file-ownership)
- [4. Contracts between modules](#4-contracts-between-modules):
  [4.1 Scene bridge](#41-scene-bridge-srcscenebridgets-foundation);
  [4.2 Scene conventions](#42-scene-conventions-everything-inside-the-canvas);
  [4.3 The two views](#43-the-two-views);
  [4.4 Pointer map](#44-pointer-map-interaction--stage-implement-chrome-documents-it);
  [4.5 Simulation](#45-simulation-srcsim-flow-module); [4.6 Export](#46-export-srcexport);
  [4.7 Persistence and samples](#47-persistence-and-samples);
  [4.8 Clipboard and images](#48-clipboard-and-images-commands-module);
  [4.9 Layers on the stage](#49-layers-on-the-stage-diving-through-layers-3d-view-name-tags-sheets-the-carry-the-layer-in-hand);
  [4.10 Exploding a shape into its own diagram](#410-exploding-a-shape-into-its-own-diagram);
  [4.11 Automation: API, CLI, MCP server, agent skill](#411-automation-api-cli-mcp-server-agent-skill);
  [4.12 Glyphs](#412-glyphs); [4.13 Artwork shapes](#413-artwork-shapes-kind-art);
  [4.14 Connector ends](#414-connector-ends-any-point-on-any-side);
  [4.15 Things arriving and leaving](#415-things-arriving-and-leaving);
  [4.16 Agent chat](#416-agent-chat-building-with-an-agent); [4.17 Show only](#417-show-only);
  [4.18 The tool rail](#418-the-tool-rail-factory-families-first); [4.19 Debug handle](#419-debug-handle);
  [4.20 The AI factory interface](#420-the-ai-factory-interface);
  [4.21 Extensions](#421-extensions-what-is-added-to-the-app-is-data); [4.22 Tutorials](#422-tutorials);
  [4.23 Readable names](#423-readable-names);
  [4.24 What work waits for, and the Bottleneck view](#424-what-work-waits-for-and-the-bottleneck-view);
  [4.25 Many lucks](#425-many-lucks); [4.26 Recorded runs](#426-recorded-runs-a-trace-file-becomes-a-run);
  [4.27 The canvas](#427-the-canvas-its-menu-its-colour-and-the-start-view);
  [4.28 The modes of the window](#428-the-modes-of-the-window-full-screen-present-distraction-free-build);
  [4.29 The card that says what a shape is](#429-the-card-that-says-what-a-shape-is);
  [4.30 Phases](#430-phases); [4.31 Patterns, the gallery and blocks](#431-patterns-the-gallery-and-blocks);
  [4.32 Decisions on the drawing](#432-decisions-on-the-drawing);
  [4.33 The design document](#433-the-design-document);
  [4.34 Teams, the hand-offs between them, and lanes](#434-teams-the-hand-offs-between-them-and-lanes);
  [4.35 The business case](#435-the-business-case)
- [5. Interface language](#5-interface-language)
- [6. Commands and keyboard map](#6-commands-and-keyboard-map)
- [7. What tests share](#7-what-tests-share)

## The model

A document (`ArchDocument` in `src/model/types.ts`) holds a diagram: layers from the bottom up, shapes
(`nodes`), connectors (`edges`) and saved views. A shape can open a diagram of its own (`explodesTo`): the
document keeps those in `diagrams`, and the layers, shapes, connectors and views at its top are always
those of the diagram that is open on the stage. A shape, a connector and the document can each carry
`factory`: what the shape does and what the connector is in a run, and the document's scenarios.

- **A file** is the whole document as JSON. `parseDocument` of `src/model/validate.ts` reads what comes from
  outside: it repairs what it can and refuses what is no document. From this version on it keeps a property that
  it does not know on the style of a shape or of a connector, on a connector, on a loop, on a layer, on a saved
  view, on a diagram inside a shape and in the settings: a short text of one line, free of marks that no person
  sees, a number or true or false, under a name of letters and digits that begins with a letter (`LIMITS` has
  the bounds). What comes back is the value:
  `serializeDocument` writes it as it writes every value, after the properties that it knows and in the order of
  the names. `parseDocument` answers the names of what it kept (`kept`), and the command line says the first 50
  of them in one line (with `--json`: in the list `keptProperties`) and counts the rest (`keptNamed`) when it
  shows such a drawing, checks it, applies operations to it or makes a starter repository from it.
  `serializeDocument` writes the same text for the same document.
- **A program** changes a document by a list of operations: `applyOps(doc, ops)` of `src/api/ops.ts` applies
  all of them or none, and leaves the document that it was handed as it was.
- **The page** changes it through the actions of `useDoc` (`src/store/docStore.ts`), which keeps the undo
  steps. `useUI` (`src/store/uiStore.ts`) holds what is selected and shown, and is no part of undo.
- **The app** has two interfaces (`appMode` in `useUI`): AI factory, the default, and Basic, plain
  diagramming with a data flow. AI factory has seven views of the same stage: Build, Story, Simulate,
  Observe, Bottleneck, Movie and Phases.
- **A run** is worked out by the engine (`src/factory/engine/`), which is seeded: `readFactory` reads the
  drawing as a factory, `simulate` works a scenario out, `readRun` reads the record.
- **In space** the world is Y up and a layer is a horizontal plane.
  [2. Model and coordinates](#2-model-and-coordinates) has the coordinates, the catalogue and the stores.

## The folders

- `src/model/`: the document's types, the catalogue's defaults, the reader and the writer of a file.
- `src/geometry/`: the outline of a shape and the routes of the connectors.
- `src/api/`: the operations, a document as text for a language model, the catalogue as data.
- `src/factory/`: a drawing as a factory: the engine, the pure half of each view, and the runtime that plays
  a run on the stage.
- `src/store/`: the page's stores.
- `src/scene/`: the stage, drawn with three.js: shapes, connectors, layers, the camera and the pointer.
- `src/ui/`: the window around the stage: bars, panels and dialogs. `src/ui/kit/` holds the components that
  they are built from ([ui-kit.md](ui-kit.md)).
- `src/commands/`: the registry, and the app's commands with their keys. Many features and views under
  `src/ui/` keep their own commands in a `commands.ts` beside them.
- `src/export/`: pictures, clips, SVG, PDF, PowerPoint, 3D files and text.
- `src/persistence/` and `src/remote/`: opening and saving a drawing, with the copy that the browser keeps;
  the page's side of the server.
- `src/extend/`, `src/packs/`, `src/art/` and `src/glyphs/`: extensions, packs, artwork and line icons.
- `src/samples/` and `src/tutorials/`: the built-in examples and the tutorials.
- `src/sim/`, `src/app/` and `src/styles/`: the data flow of the Basic interface, the app's start, and the
  style sheets with their tokens.
- Most of the other folders of `src/` hold the pure rules of one feature (`src/find/`, `src/lanes/`,
  `src/patterns/`): each of those is a row of `src/layering.test.ts`.
- `server/`: the local server: a workspace folder with one file a diagram, the HTTP API over it, the events
  that it sends to open pages, the pictures and clips that it makes in a browser with no window, and the
  chat's agent (`agent/`).
- `cli/`: the command line: `commands/` holds every command, and `host/` is `start` and `doctor`.
- `mcp/`: the MCP server: its tools send operations to a server over the HTTP API.
- `skills/`: the skill that teaches an agent the MCP tools and the command line.
- `builtin/`: the packs that come with the app: the catalogue's shapes, one small file a shape, and the icon
  sets. [builtin/README.md](../builtin/README.md) says what each holds and how to add one.
- `scripts/`: the tools, among them the two guards, the makers of the icon sets and the walks of the app in
  a browser. `tc.mjs` type-checks `src/` and shows the errors under the paths that it is given; `shot.mjs`
  starts the app in a browser with no window and saves a picture of it (`npm run shot -- --out <file>`).
- `e2e/`: the browser tests. A unit test stands beside the code that it holds.
- `docs/`: the pages, which [docs/README.md](README.md) lists.
- `examples/` holds a pack to copy, and `public/` the page's icon.

[3. Modules and file ownership](#3-modules-and-file-ownership) is the table of the modules, with the files
of each.

## The rules a change keeps

`npm run check` runs the type check, the linter, the guard, the unit tests and the server's tests; a pull
request runs them too, with the build and the browser tests that walk every part of the app once
(`npm run e2e:smoke`). `npm test -- src/<path>` runs the unit tests under one path, and
`npm run test:server -- <path>` those under `server/`, `cli/` and `mcp/`. `npm run test:without-aws` runs a
short list of unit tests in a copy of the app without the folder `builtin/aws`: run it when you change what the
app does where that folder is not there.
[1. Stack and rules](#1-stack-and-rules) names the compiler's flags that bite. What the tests and the guard
hold:

- **Which folder may import which** is one table, `src/layering.test.ts`. `src/model/`, `src/geometry/`,
  `src/api/` and each folder of `src/factory/` may import nothing that stands on a screen or holds a
  browser's stores, and `server/`, `cli/` and `mcp/` nothing that only a browser runs. The table names each
  crossing that stands today: a new one fails its row, and so does a named one that is gone.
- **A command** that [6. Commands and keyboard map](#6-commands-and-keyboard-map) names is in the registry,
  and each default key is the one in the table of the same test, `src/commands/defs/registration.test.ts`.
- **No two modules of a folder** have names that differ only in capital letters, which a Mac's file system
  does not tell apart: `src/moduleNames.test.ts`.
- **The browser's storage** is asked through `src/store/browserMemory.ts`: under `src`, only that file, the
  practice session, the tests and their helpers name it (`src/store/browserMemory.sources.test.ts`).
- **No tracked file** holds what looks private: a home folder, an account number, a mailbox, a key, a
  bucket. `scripts/public-guard.mjs` is the first half of `npm run guard`.
- **The product's name** is declared once, in `src/name.mjs`: code takes it from there and never types its
  letters. `scripts/name-guard.mjs` is the second half of the guard, and when the guard fails, it names
  each place and says what to do there. [The product's name](#the-products-name) says how the name is declared and
  how it is changed.
- **In a Markdown page** a link leads to a file that the repository holds (`src/publicGuard.test.ts`) and to
  a heading that is there (`src/nameGuard.test.ts`), and a line that types the app's own command after `npx`
  says in which folder it is typed (`src/whereNpxIsTyped.test.ts`).
- **Other people's licences** stand in `THIRD-PARTY-NOTICES.md` to the letter, and
  `src/thirdPartyNotices.test.ts` holds them to their sources.

Product principles, in priority order:

1. **Simple.** Drawing a box-and-arrow diagram must take no thought: click to drop, drag to move, drag from a
   connection dot to connect, double-click for a shape's options, Shift+Enter to rename, a floating toolbar for colour. Nothing modal, nothing fiddly.
2. **3D is one key away** and never gets in the way of (1). Everything is a real 3D object in both views.
3. **Keyboard for everything.** Every action is a command in the registry with a shortcut; the palette (⌘K) and
   the cheat sheet (?) expose them all. Tooltips and menus show the shortcut.
4. **Honest, quiet interface.** The stage is the hero. Chrome is compact and flat. Copy is plain, sentence case.

## The product's name

The name is declared once, in `src/name.mjs`, as three words: the name as a person reads it, its article, and
the command. Code takes the name from there (`NAME.display` in a sentence, `NAME.command` in a line to type;
the file lists the other forms) and does not type its letters. The word inside the spellings that files and
other programs know, such as the folder in a person's home, is declared beside the name, as `TECH`: code takes
such a spelling from there, and a page, a comment and a test write it with today's word. On a branch that was
started before a rename, `npm run name` with no options replaces the old names that are still there with the
current ones; `--dry` prints what it would change and writes nothing. The comment at the top of
`scripts/name-write.mjs` explains the rest.

To change the product's name, the technical word (`TECH` in `src/name.mjs`), or both:

1. `npm run name -- --to "<display name>" --command <command> --article <a|an> --word <technical word> --dry`
   prints what would change and writes nothing. To keep the technical word, leave out `--word`. To keep the
   name, leave out `--to`, `--command` and `--article`.
2. Run the same command without `--dry`. It writes the new words into `src/name.mjs`, keeps the old words
   there, so that the files and settings that people made under the old words still work, and replaces the old
   names with the new ones wherever docs, comments, tests and data files contain them. It renames no file and
   changes nothing outside the repository folder.
3. The command prints a list under the heading "By hand, after this, in this order:". Do what the list says,
   in that order. If you changed the technical word, the list says: run the `git mv` commands that it prints,
   change the old word to the new one in the lines of code that it points to, and add one entry to
   `docs/changelog.md` that lists the new names.
4. Run `npm run check`.

---

## 1. Stack and rules

- Vite 8, React 19, TypeScript 7 (strict). three.js r187 through `@react-three/fiber` v9 and `@react-three/drei` v10.
- State: `zustand` v5 (+ `immer` for document edits). Icons: `lucide-react`. Export: `pptxgenjs`, `jspdf`,
  `svg2pdf.js`, `mediabunny` (MP4/WebM via WebCodecs), `gifenc`, three's `GLTFExporter`.
- **Do not add dependencies.** Where one is essential, the pull request says why.
- Several of these are very recent major versions. **Check the installed package's typings / README in
  `node_modules` before using an API.**
- TypeScript flags that bite: `verbatimModuleSyntax` (use `import type` for types), `erasableSyntaxOnly` (no
  `enum`, no constructor parameter properties, no namespaces), `noUnusedLocals`, `noUnusedParameters`.
- No TODOs or stubs. No `console.log` left behind (console.error for real failures is fine).
- Comments explain *why* / contracts, not what the next line does.

URL options: `?sample=<id>` (start from a built-in example), `?mode=2d|3d`, `?theme=dark|light`, `?ui=0` (stage only),
`?kit=1` (UI kit gallery), `?shell=lean|full` (the simple UI, UI-v2, or the advanced one, for this load and never
kept; with no such word the page starts in the interface that this browser chose last; a browser that keeps
nothing of the app, a first run, starts in the simple UI and keeps that choice at once (at a plain address on an
empty diagram of its own: `initPersistence`, below), and one that has used
the app and chose neither stays in the classic one, `startShell` of `src/store/shellChoice.ts`; a tutorial's
page is always in the classic one; a page that starts in the simple UI asks for its two lines as `boot()` learns the
choice and is first drawn when they have come, `src/main.tsx`). The page opens in the interface that this browser
chose last, AI factory where it has chosen none (§4.20); `?app=basic` or `?app=factory` chooses for one load
and is not remembered, so anything that is about Basic is checked with `?app=basic`.
In AI factory the address also takes `?view=build|story|simulate|observe|bottleneck|movie|phases` (or the
id of a view that was added, §4.21), `?scenario=<id or name>`,
`?beat=<n>` (a step, 0 the first) or `?at=<seconds>` (a moment of the run), `?play=1` and `?lens=<id>` (what
the shapes show; `?overlay=` is read as the same). `src/app/boot.ts` reads them, with `?part=`, `?whatif=`
and `?present=1`. `?tutorial=<id>` (with `&task=<n>`) opens a practice session with that tutorial in hand
(§4.22).

---

## 2. Model and coordinates

Read `src/model/types.ts` first: it is the vocabulary of the whole app.

- World space is three.js-style, **Y up**. One unit ≈ one diagram pixel (a typical box is 160 × 80).
- Each **layer** is a horizontal plane at `layerElevation(doc, layerId)` (`model/layers.ts`, which answers from
  the one rule, `model/layerRoom.ts`): the lowest layer stands where the Spread alone puts it and every other layer
  AT LEAST `settings.layerSpacing` over the one beneath, more where a shape beneath reaches higher (its lift plus
  how tall it stands, plus 24 of air; in proportion under a Spread of 80, nothing at 0). The ground layer stands at
  Y = 0 while no layer under it needs more than the Spread. Nothing of it is stored. `doc.layers` is ordered
  bottom → top. `lookAt` of `api/ops.ts` (the ready-made looks of `saveView`) frames from the lowest layer's
  height to the top layer's plus 60, as `layerHeights` answers for the batch's own working copy.
- A shape is drawn at `swollenScale(standing, pulse, grow)` (`scene/nodes/constants.ts`): a pulse scales it up by
  `pulseBump(standing)` (`PULSE_BUMP`, 4.5 per cent, up to 266 tall) and an arrival grows it from `ARRIVE_FROM`
  to its size with an overshoot of 2.8 per cent; whatever swells it, both at once too, lifts its top by no more
  than `PULSE_RISE_MOST`, 12 units, so that it stays under the sheet of the layer that made room for it (24
  clear, `ROOM_AIR`).
- A 2D diagram maps onto a layer as x → world X, y (down the screen) → world Z. In the Top view a layer looks exactly
  like the 2D diagram.
- A node has `position {x, z}` (footprint centre on its layer plane), `lift` (extra elevation of its base),
  `size {width (X), depth (Z), height (Y)}`, `rotation` (degrees, clockwise seen from above; three.js
  `rotation.y = nodeRotationY(node)`), a `kind` (shape) and a `style`.
- Shapes of one layer can be a **group**: each wears the same `groupId`. `model/group.ts` alone reads that field.
  To it a group is the shapes of one layer of one diagram that wear the same word, two or more; the same word on
  another layer or in another diagram is another group. A word that makes no group is taken off (`settleGroups`)
  in three places: where a file is read, after every step of the document's store (in the diagrams whose shapes
  that step changed) and at the end of a batch of operations. Copies never join the group of their originals: copies made together out of one group wear one new
  word, and a lone copy wears none (`layCopies` of `model/copy.ts`). An agent groups and ungroups by the operations
  `groupShapes` and `ungroupShapes` (`api/ops.ts`), which call that file and hold no rule of their own. An agent
  lines shapes up and spaces them evenly by the operation `alignShapes`, which calls the recipe that the commands
  of Arrange call (`model/lineUp.ts`) and holds no rule of its own. What of a
  group the selection holds (a whole group, one shape of a group, or neither) is asked in one place, `groupHeld` of
  `ui/groups/held.ts`: the status line, the title of Properties and the frame of a group among the handles read its
  answer. The commands that line shapes up ask `blocksOf` of `model/group.ts`, which says which blocks the selected
  shapes make.
- Compass names for sides: `n` = −Z, `s` = +Z, `w` = −X, `e` = +X, `up` = +Y, `down` = −Y.
- Colours may be `'auto'`: resolve with `model/colors.ts` (`resolveTextColor`, `resolveStroke`, `resolveEdgeColor`,
  `resolvePacketColor`, `inkFor`). Scene selection / hover colours: `selectionColor(bg)`, `hoverColor(bg)`.
- Shape catalogue and defaults: `model/defaults.ts` (`KINDS`, `CONCEPTS`, `PALETTE`, `LINE_COLORS`, `BACKGROUNDS`,
  `createNode`, `createEdge`, `resolveNodeSim`, `resolveEdgeFlow`). No shape of the catalogue is written there:
  each is a file of a pack in `builtin/`, and `CONCEPTS` is those files in the order they say (§4.21, "Packs").
- The lists a field's value is chosen from: `model/choices.ts` (`SIDES`, `DASHES`, `ARROW_HEADS`, `DOERS`,
  `LINK_ROLES`, … : thirty-two). Each is written as a record of the members of a string union of `types.ts`,
  so the compiler holds it complete: a member added to a union does not compile until its list has it, and
  neither does a list that names a value its union lacks. Whoever reads outside data asks a list whether a
  value is allowed (the validator, the clipboard's reader, the flat export's last check, the flow's topology).
  **Write no second list of a union's members.** One place has its own: `src/api/ops.ts` writes the
  lists the API's catalogue publishes (`SIDES`, `DASHES`, `ARROW_HEADS`, `DOERS`, …) out again, in the same
  order.
- Pure maths: `model/geometry.ts` (`nodeBaseY`, `nodeTopY`, `edgeAttachY`, `footprintCorners`, `footprintBounds`,
  `sheetRect`, `contentBounds`, `shapeBoxes`, `rotateLocal`, `snap`, …). The boxes of many shapes are asked
  together (`shapeBoxes`), so that the layers' heights are asked once for them all.
- Footprint outlines for every kind: `geometry/outline.ts` (`footprintOutline`, `footprintPath`, `outlineExit`,
  `pointInOutline`, `personIcon`, `cornerRadius`, …). **The single source of truth for a shape's silhouette**: the 3D
  extrusion, the outline stroke, connector anchoring and the 2D exporters all use it. A box, a rounded box and a zone
  whose style says a `radius` have corners of that radius, at most half their short side, and the floor, the wall
  and the dashes of a zone go round it. Where the style also says `corner` with the value `cut`, the corners are
  cut straight on the stage, a chord where the arc was, by the radius that the shape would draw round.
  `cornerDrawn` of `model/radiusWord.ts` answers both for a shape, and `cornerHanded` beside it hands the answer
  on as the builders take it (the radius as a number, or one kept pair for a cut): `nodeFootprint` and the stage
  ask it, and `cornerRadius`, `footprintOutline` and
  the builders of `geometry/shapes3d.ts` (`nodeParts`, `bodyOutlines`, `outlineLoops`, `flatTop`) take the answer as
  their last argument. With nothing handed in each answers the corners of the kind. The saved SVG, PDF and deck
  hand what `cornerHanded` answers and draw a cut where one is drawn:
  `export/flat/build.ts` asks once for each shape, and the
  flat shape carries the answer (`FlatShape.radius`) to its symbol, its pen line and its slide.
  The 3D model file hands what `cornerHanded` answers to `nodeParts`, and the small model of a diagram inside
  a shape is made with it.
  A zone whose style says `frame: "brackets"` draws four corner brackets in the place of its wall: `zoneFrame` of
  `model/zoneWords.ts`, the one place that reads the word, answers what a zone draws there (its dashes, its dots
  or its brackets), the stage hands that answer down as the one argument where the dash went (`nodeParts`,
  `zoneWalled`, `outlinePasses`, `lineByHand`), and `zoneBrackets` and `zoneFrameDrawn` of `geometry/zoneWall.ts`
  say where each bracket begins and ends and how far in from the outline the floor is free of the frame. An arm
  of a bracket is measured along the outline from the middle of its corner: on a corner cut straight that is the
  middle of the chord, so the bracket goes round the cut along it.
  A person lays the word by the fourth picture, "Corner brackets", of the row "Dashes" of the Design tab or by
  `style.zoneDash`, which goes round four. The zone has lists of its own, each the three entries of a connector
  and the brackets behind them (`ZONE_OUTLINES` of `ui/inspector/options.ts`, `ZONE_DASH_OPTIONS` of
  `dashChoices.tsx`, `ZONE_DASH_CYCLE` of `commands/styleOps.ts`), so the row, the bar and the command of a
  connector keep three. One writer, `setZoneDash` of `ui/inspector/edits.ts`, lays brackets or a dash on every
  selected zone through the hands of `zoneWords.ts` in one undo step, and makes no step where no style changes.
  An operation lays the word by `frame` in the style of a shape: `readFrame` and `layFrame` of `look/fields.ts`,
  through `withFrameSaid` of `model/zoneWords.ts`, the one helper over `withFrame` and `withZoneDash`; the outline
  says `corner brackets`. The other word of the table, `titleAs`, comes in by the same reader (`readZoneWord`
  behind `readFrame` and `readTitleAs`) and is laid by `layTitleAs` through `withTitleAs`; it moves no other word
  of the style, and the outline says `title on a tab`.
  A zone whose style says `fillOpacity`, `strokeOpacity` or `labelOpacity`, each a number from 0 to 1, is answered
  by `zoneStrengths` of `model/zoneStrengths.ts`, the one place that reads the three: the stage paints the floor as
  strong as the first says, in the place of `opacity`, and the wall, the line, the dashes, dots or brackets and the
  tab under the title (`zoneTabStrength` of `geometry/zoneWall.ts`) at the share that the second says, and the
  words of the title at the share that the third says (`titleWords` of `scene/nodes/NodeLabel.tsx`, handed to
  the readable names as `SmallName.words`, beside the strength and never in it, so the tab keeps its own). A
  saved file asks the same leaf: the flat diagram of
  `export/flat/build.ts`, which an SVG, a PDF and a slide of a deck are drawn from, and the 3D model of
  `export/glb.ts` paint the floor and what stands round it at those strengths, leave out a frame whose share is
  0, and write a drawing that says none of the words as if the leaf were not there. The flat diagram says the
  share of the title on its label (`FlatLabel.strength`, set only under 1): the SVG writes it as the
  `fill-opacity` of the text and the PDF follows, a slide says it as the transparency of the text, the model
  paints the label with a material of that opacity (`titleShareDrawn` of the leaf), and at 0 none of them
  writes the words of the title. A saved PNG is the picture of the stage.
  A person lays the three words by the rows "Floor", "Frame" and "Title" that unfold under the row
  "Opacity" of the Design tab while every selected shape is a zone (`ui/inspector/ZoneStrengthRows.tsx`, folded
  and unfolded by `zoneStrengthsFold.ts`): each slider writes through `withZoneStrength` of the leaf and `restyle`
  of `ui/shapeColours/write.ts`, a whole drag in one undo step, and "Remove" takes all three words off.
  While a selected shape is a box, a rounded box or a zone (`answersRadius`), the Design tab shows the row "Corner
  radius" after "Border", over a zone after "Dashes" (`src/ui/inspector/CornerRadiusRow.tsx`, mounted by
  `ShapeColours`): the number that
  the file holds or, where it says none, the corner of the kind, "Mixed" where the shapes differ, and "Remove"
  while one says a radius, each in one undo step through `withRadius` on the shapes of those kinds alone;
  between the two a pair of pictures chooses round or cut corners, one undo step a press, through `withCorner`
  and `withRoundCorner` of `model/radiusWord.ts`; `corner` in the style of `addShape`, `updateShape` and
  `updateWhere` goes through `withCorner` alone (`readCorner` of `look/fields.ts`), and its round takes any word off;
  after a 0 that left a plain rounded box round, one line under the row names the shape with square corners,
  and after a 0 that left a zone round the line says the number that gives a zone square corners.
- Connector routes: `geometry/routing.ts` → `getRoutes(doc): Map<edgeId, RoutedEdge>` (memoised per document
  object, for the pictures its shapes have: when a set of pictures or official pictures come under a document
  that stays, the shapes whose picture is another are made anew (`shapeOf`, `picturesCount`), the lists, the
  plans that end on them and the routes of that drawing follow, and a drawing none of whose pictures changed
  keeps its Map) and `routeEdge(doc, edge)`. `RoutedEdge` is defined in `geometry/routeTypes.ts`. Scene, simulation and
  exporters all use the same routes. While shapes are dragged, the route of a connector whose two shapes move
  together is moved with them, no further than a millionth of a unit from the route worked out again
  (`dragOfShapes`); when the drag ends the routes are worked out again. After a drag that moved more than 200
  routes the stage has them worked out, and its lines made anew, 50 at a time, one part before each frame
  (`scene/routesInParts.ts`); whoever asks `getRoutes` in between gets every route at once. While the drag is held the stage puts a
  shape that only moved where the document has it, and a connector that moved with its two shapes where the
  router has its route, without rendering either again (`scene/shapesMoved.ts`, `EdgesView`). Exporters and the API ask `exactRoutes`,
  which never returns a moved route. Where a drawing says `settings.bundles`, `getRoutes` answers the router's Map
  with the cables laid (`geometry/bundles.ts`, `withCables`): three or more curved connectors of one look between
  the same two zones or shapes run side by side on one trunk, each still the route of its own connector. Two
  lanes lie apart by half the room of each of their strands and a clearance; a connector drawn as two lines takes
  the whole of its pair (`widthInLane` of `model/lineAtRest.ts`). A drawing that does not say it, or lays no
  cable, gets the router's own Map, the same object.

### Stores

- `useDoc` (`store/docStore.ts`): the document + undo history (the last `HISTORY_LIMIT` steps, 200). All edits
  go through its actions or `apply(recipe)`. **Gestures** (drags, sliders, scrubbing) must be wrapped in
  `begin()` … `commit()` so they become one undo step (`cancel()` to abort; a cancelled gesture leaves the
  unsaved mark as it was; a gesture that ends with the document saying what it said at `begin()` ends as a
  cancelled one). Undo and redo do nothing while a gesture is open. A gesture that only shows what its
  release would do says so (`previewHeld`): while it is open, what the browser keeps and what is sent to a file
  is the document of before it (`keptNow`), so nothing of a preview outlives a drag that is dropped. `rebaseGesture(doc)` makes the
  open gesture count as begun on `doc` (for remote changes gliding in, §4.15). `historyStep()` tells a store
  listener that the change it is called for is an undo or a redo. Never mutate `doc` in place. A step through
  the history leaves what is not an edit as it is (`keepWatching`): how the data flow is watched (its speed,
  the counters) and the runs that were kept to compare with (`doc.factory.kept`, §4.20). The server's
  `Workspace.undo` keeps the kept runs the same way.
- `useUI` (`store/uiStore.ts`): selection, tool, view mode, dialogs, toasts, gesture, etc. Not undoable.
  `appMode` and `factoryView` say which interface is up and which view of the AI factory is open, `scenarioId`
  the scenario in hand, `lens` what the shapes show in each view (§4.20).
  `placing` is what the place tool will drop (`PlacingSpec`; `keep` makes it stay armed, §4.18).
  `renamingDiagram` / `setRenamingDiagram`: the name of the open inner diagram is being edited in the
  breadcrumb. `dive` and `reveal` are remembered across reloads, like the theme. `toast` says the same thing
  once while it is still up.
- `store/selectors.ts`: hooks (`useSelectedNodes`, …) and imperative accessors (`selectedNodes()`, …).
- `store/sync.ts` keeps selection and the active layer valid after any document change. It lets go of what is
  selected or edited on a layer that a change (undo, redo, the API, an agent) hid or locked; shapes that arrive
  while "show only" is on join the shown set (§4.17).
- `store/browserMemory.ts`: the one door to what the browser remembers between visits (`readItem`, `writeItem`,
  `removeItem`) and for one tab (`readTabItem`, `writeTabItem`), with typed readers over it (`savedSwitch` /
  `saveSwitch`, `savedChoice`, `savedNumber`, `saveText`, `savedFields` / `saveJson`, `savedTabJson` /
  `saveTabJson`). Nothing in it throws: storage that is blocked, full or missing gives an empty read and a
  write that says how it went (`WriteResult`). It imports the name's declaration alone (`src/name.mjs`), so the
  stores read it as persistence does
  (which passes the door on beside its keys, `persistence/storage.ts`), and it asks for the browser's storage
  anew at every call: a test puts its own in its place (`store/testkit.ts`), and a practice session answers
  for it (§4.22). It also says whose key a stored key is (`declaredKey`: a listener of the storage's event and
  a row that names a key ask it), reads, writes and removes by a key as it is stored (`readStoredItem`,
  `writeStoredItem`, `removeStoredItem`), says whether the storage is there at all (`storageIsThere`), and
  hands a store the two storages in a storage's shape (`localMemory`, `tabMemory`). A key is made by
  `browserKey`, of the prefix that `src/name.mjs` declares and the key's own part: no file types a key's first
  word. A key is stored under the word in use (`storedKey`): the newest word of the declaration that a key of
  the browser's local storage begins with, or the word that is written where no key begins with any. Where the
  local storage holds no key of the app, the door looks at the keys of the tab's own storage in the same way
  before it uses the written word: the app can remove a browser's last key itself (it moves a kept drawing to
  the recent diagrams when there is no room for two copies), and a tab that keeps a drawing has a key of its
  own, so the browser stays on its word. The door
  asks at every call and keeps nothing, so every tab of a browser is on one word, and a browser whose keys are
  of an earlier word alone reads and writes those: nothing is copied or moved from one word's keys to
  another's. Where the local storage holds keys of two words, File, Recent diagrams also lists the drawings that
  lie under the keys of a word that is not in use (`wordsNotInUse`, asked by `persistence/otherWords.ts`): that
  word's kept drawing, the rows of its recent diagrams and its previous drawing, each as a kept copy is listed,
  and none beside a copy of the same drawing that the list of the word in use holds. A press on such a row opens
  the drawing as it lies there and leaves the key as it is; the open drawing is then kept under the word in use,
  as every open drawing is. "Clear this list" removes the key of such a row where the drawing can be had again.
  Where the word in use knows no file for a drawing, Save looks in the list of opened files of a word that is
  not in use (`fileNotedByOtherWords`) and proposes the drawing's name with the ending of the file named there,
  so that the drawing keeps one file. No other part of the app reads, writes or removes what lies under a key of
  a word that is not in use. The two databases that the browser keeps for the app are opened under the word in
  use too, asked at every opening: the pictures that did not fit a kept drawing (`persistence/pictures.ts`,
  named by `wordInUse`) and the handles of the files of recent diagrams (`persistence/handles.ts`, named as a
  key is and opened under `storedKey` of it). So a drawing's pictures lie under the word that its text lies
  under. A drawing that is opened from a row of another word gets its pictures from that word's database
  (`wordOf` tells the word of a stored key). The channel on which a tab says that it opened a tutorial
  (`tutorials/address.ts`) and the id by which a file dialog finds the folder used last (`persistence/files.ts`)
  are named with the word in use too.
- In React components select narrow slices (`useDoc((s) => s.doc.layers)`) to avoid needless re-renders.

---

## 3. Modules and file ownership

| Module | Owns | Provides |
| --- | --- | --- |
| foundation | `src/model/*` (except `validate.ts`), `src/art/*` (except `importSvg.ts`), `src/glyphs/*`, `src/store/*`, `src/commands/registry.ts`, `src/scene/bridge.ts`, `src/scene/SceneCanvas.tsx`, `src/scene/fonts.ts`, `src/scene/layerDive.ts`, `src/scene/diagramTransition.ts`, `src/geometry/outline.ts`, `src/geometry/routeTypes.ts`, `src/App.tsx`, `src/main.tsx`, `src/app/boot.ts`, `src/styles/{tokens,base,shell}.css`, `scripts/*` | everything in section 2 |
| ui-kit | `src/ui/kit/*`, `src/styles/kit.css`, `docs/ui-kit.md` | all UI primitives; read `docs/ui-kit.md` |
| stage | `src/scene/Stage.tsx`, `src/scene/stage/*`, `src/scene/LayerSheets.tsx` | camera rig (`bridge.camera`), lights, background, view cube, layer sheets + grid |
| nodes | `src/scene/NodesView.tsx`, `src/scene/nodes/*`, `src/geometry/shapes3d.ts` | node meshes, outlines, labels |
| edges | `src/geometry/routing.ts`, `src/geometry/path.ts`, `src/scene/EdgesView.tsx`, `src/scene/edges/*` | router, connector meshes, arrowheads, edge labels |
| interaction | `src/scene/interaction/*` (incl. `InteractionOverlay.tsx`), `src/scene/InteractionLayer.tsx` | pointer behaviour: select, move, marquee, connect, place, snapping + guides, connection dots, placement ghost, cursors |
| handles | `src/scene/handles/*` | `<Handles />`: resize / rotate / lift / height handles, axis gizmo, connector end + bend handles, the handles on the two ends of a picked loop and the squares that set its width |
| overlay | `src/scene/SceneOverlay.tsx`, `src/scene/overlay/*` | inline label editor, context menu (in AI factory it leads with other entries, §4.20), dropping image / document files on the stage, first-run hints, the show-only bar (§4.17) |
| chrome | `src/ui/TopBar.tsx`, `src/ui/StatusBar.tsx`, `src/ui/ViewBar.tsx`, `src/ui/Toasts.tsx`, `src/ui/chrome/*` | menu bar, document title, view controls, status bar, toasts |
| rail-layers | `src/ui/ToolRail.tsx`, `src/ui/LayersPanel.tsx`, `src/ui/rail/*`, `src/ui/layers/*` | tool rail + shape / concept library, layers panel |
| inspector | `src/ui/Inspector.tsx`, `src/ui/SelectionToolbar.tsx`, `src/ui/inspector/*` | properties panel, floating selection toolbar |
| commands | `src/commands/defs/*`, `src/commands/*.ts` (except registry.ts), `src/commands/palette/*`, `src/commands/cheatsheet/*`, `src/ui/CommandPalette.tsx`, `src/ui/ShortcutsDialog.tsx` | the commands that no feature or view keeps beside itself (section 6), clipboard (native copy / cut / paste events), `addImageFromFile`, align / distribute, the palette and the cheat sheet, each with what it lists as data (`palette/model.ts`, `cheatsheet/model.ts`); `defs/standIns.ts` is what stands in for persistence, export and the stage's interaction while a unit test registers the commands and runs them |
| flow | `src/sim/*`, `src/scene/PacketsView.tsx`, `src/scene/flow/*`, `src/ui/FlowBar.tsx`, `docs/live-feed.md` | simulation engine, packets, node pulses, transport bar, live feed |
| export-2d | `src/export/svg.ts`, `src/export/pptx.ts`, `src/export/pdf.ts`, `src/export/text.ts`, `src/export/flat/*`, `src/export/story/slides.ts` | vector SVG, editable PPTX, PDF |
| export-3d | `src/export/index.ts`, `src/export/capture.ts`, `src/export/image.ts`, `src/export/video.ts`, `src/export/glb.ts`, `src/export/download.ts`, `src/export/ExportDialog.tsx`, `src/export/dialog/*`, `src/export/story/capture.ts` | image / video / GIF / GLB export, the export dialog, `exportDiagram` orchestration |
| persistence | `src/model/validate.ts`, `src/persistence/*` | load / save / autosave, document validation; `practice.ts` is the practice session a tutorial runs in, which keeps nothing (§4.22) |
| samples, the reference | `src/samples/factory/agentPlatform.ts`, `lineToFinish.ts`, `src/samples/index.ts`, `src/samples/browser/*`, `src/ui/ExamplesDialog.tsx` | the reference drawing "Agent platform 2027" and "A line to finish"; the registry of examples and the examples browser (§4.7) |
| samples, the others | the other files of `src/samples/*` | the other built-in example diagrams, and the kit and the builder they are drawn with (§4.7) |
| agent-runner | `server/agent/*`, `docs/agent.md` | the agent chat's server side: harnesses, chats, turns, the event stream (§4.16) |
| agent-chat | `src/ui/agent/*`, `src/ui/SidePanel.tsx`, `src/remote/agent.ts`, `src/styles/agent.css` | the side panel's tabs and the chat with an agent (§4.16) |
| automation | `src/api/*`, `src/remote/*` (except `agent.ts`), `server/*` (except `agent/`), `cli/*`, `mcp/*`, `skills/*`, `docs/api.md`, `docs/cli.md`, `docs/mcp.md` | operation vocabulary, local server + REST API, CLI, MCP server, agent skill, browser sync (§4.11) |
| factory-core | for the AI factory, these of the foundation's files: `src/model/types.ts`, `src/model/defaults.ts`, `src/art/registry.ts`, `src/store/*`, `src/scene/liveChanges.ts`, `src/app/boot.ts`, `src/App.tsx` | the model's types, the stores and the app's start, as the AI factory needs them (§4.20) |
| engine-defaults | `src/model/factory.ts`, `src/factory/engine/graph.ts`, `src/factory/engine/problems.ts` | what a shape and a connector do in a run when nobody has said: the kinds of work, the usual values by family and by concept, the resolvers; `readFactory`, `checkScenario`, and what would not run (§4.20) |
| engine-rules | `src/factory/engine/simulate.ts`, `told.ts`, `toldSteps.ts`, `passedOver.ts`, `pinned.test.ts` | `simulate`: the rules of a run and the told path; `toldSteps.ts` is how the steps of a told story are read against the drawing, written once for the engine's story and its ways on and for Story's recording and captions (a leaf: it imports types and nothing else); `passedOver.ts` the steps of a story that the engine passes over when it tells it, asked before a step is offered or added; the one file in which numbers of a run are pinned (§4.20) |
| engine, shared | `src/factory/engine/types.ts`, `index.ts`, `testcases.ts`, `testkit.ts`, `chance.ts`, `readingOrder.ts` | the engine's public types and its face; the fixtures every view tests on and the small factories the engine's own tests are written with; the draws of chance, which belong to the piece of work; the reading order of a diagram, written once (`inReadingOrder`) for the graph, the advice and the picker of a way in or out (§4.20) |
| engine-reading | `src/factory/engine/reader.ts`, `measures.ts`, `names.ts` | `readRun`: the picture at a moment, the beats, the totals, the measures; the names of what a run leaves behind (§4.20) |
| runtime-store | `src/factory/runStore.ts`, `src/factory/index.ts`, `src/factory/testkit.ts` | `useRun`: the run on the stage, when it is worked out again, what it is compared with; `testkit.ts` is a stand-in engine for the runtime's own tests, and no view's test uses it (§4.20) |
| runtime-playback | `src/factory/playback.ts`, `src/factory/stage.ts` | the one clock, and what the scene reads each frame: `stagePicture`, `stationLook`, `connectorLook` (§4.20) |
| runtime-words | `src/factory/words/*` | how a time, a sum of money, a count, the name of a piece of work and a difference are said, in every view; pure, the server imports it (§4.20) |
| factory-stage, text | `src/scene/factory/Caption.tsx`, `Callouts.tsx`, `plate.ts`, `plateLayout.ts`, `platePaint.ts`, `LegendPlate.tsx`, `stageText.ts` | a run on the stage, in words: the caption, the callouts, the plates they are painted on, and where each text was drawn in the last frame, for the others to keep off (§4.20) |
| factory-stage, marks | `src/scene/factory/StationBadges.tsx`, `badgeRules.ts`, `badgePaint.ts`, `ConnectorTags.tsx`, `tagRules.ts`, `RunItems.tsx`, `itemMeshes.ts`, `itemBuffers.ts`, `RunView.tsx` | a run on the stage, in marks: the work, what the shapes show (the line under a shape, the badge of a lens, the mark at its corner) and the tags of a connector, each with its pure rules beside it (§4.20) |
| factory-stage, shared | `src/scene/factory/RunDriver.tsx`, `frame.ts`, `itemPlaces.ts`, `atlasCells.ts`, `marks.ts` | what every part of a run on the stage stands on: the one frame callback that moves the playhead, the frame a run is drawn in (the stage's or an export's), where a piece of work is drawn now, the cells of the work's atlas, and the small line drawings a run prints (§4.20) |
| factory-shell | `src/ui/factory/*.tsx`, `*.ts` and `*.css` except `slots.ts`; none of the folders in it | the strip, the interface switch, the view tabs, the scenario picker, the playback bar, the dock, the card on the stage, the legend and the welcome card; the list of views (`viewList.ts`, the one registry of the views' rows, and `views.ts`, which registers the seven) and entering and leaving a view (`lifecycle.ts`) (§4.20) |
| factory-lenses | `src/factory/lenses/*` | the lenses: what each puts on the shapes, what it lights, what it reads from the drawing (§4.20) |
| factory-advice | `src/factory/advice/*` | what is wrong with a drawing, a sentence for each finding, with its fixes (§4.20); `rulebook.ts` is the rules of a drawing that are in force, as one list (`rulesInForce`): the six the app ships are its first rows, put in by the call that a rule added later comes in by (`registerRule`), and the list of what to fix runs every row; `shipped.ts` names the six by code and short name, a leaf that imports no code; `rulebook.testkit.ts` is for tests alone |
| factory-findings | `src/factory/findings/*` | what is worth a look in a run, a sentence for each finding (§4.20) |
| view-build, panel | `src/factory/build/*`, `src/ui/factory/build/panel/*` | "In a run": what a shape and a connector do in a run, as rows of the properties panel (§4.20) |
| view-build, dock | `src/ui/factory/build/*` except `panel/`, `src/ui/factory/rules/*` | the Build view: its dock "To fix", its card on the stage, its commands (§4.20); `rules/` holds the tab's taker of a rule added from a file (`index.ts`, with `take.test.ts`: §4.21) and `buildAsksAgain.test.ts`: with the real stores, Build's list has a rule's row the moment the rule comes into the rulebook and is as it was the moment the rule goes, the drawing unchanged, and a rule that came while Basic was open has its row as soon as AI factory is back |
| view-story, pure | `src/factory/story/*`, `src/factory/engine/ways.ts` | a story's steps and their sentences; the ways on from a step, which are the engine's by contract and Story's to write (§4.20) |
| view-story, telling | `src/ui/factory/story/*`, `src/scene/factory/director.ts`, `director.testkit.ts` | the Story view (§4.20); `director.ts` is the story's camera: one pose for each step, planned for the whole story at once, and the pose for any playhead between two steps; pure (no React, no store); the view's `telling.ts` reads it, and so does the camera's path of a movie (`src/scene/movie/path.ts`); `director.testkit.ts` is what the tests of that camera look through |
| view-simulate, pure | `src/factory/simulate/*` | the verdict of a run, what-ifs, the results in words (§4.20) |
| view-simulate, card | `src/ui/factory/simulate/*` | the Simulate view (§4.20) |
| view-observe, pure | `src/factory/observe/*` | a run read as a trace: its rows, their sentences, the log of a shape (§4.20) |
| view-observe, dock | `src/ui/factory/observe/*` | the Observe view (§4.20) |
| theme-art | `scripts/gen-tiles.mjs`, `src/art/tile.ts`, `builtin/tiles/iconSet/<id>.svg` | a picture in the Icon tiles theme for every part of a factory, and the tile a part falls back to where a theme has drawn none (§4.13) |
| the walk | `scripts/walk-factory.mjs`, `scripts/walk-factory-views.mjs`, `scripts/walk-factory.d.mts`, `scripts/lib/drawn.mjs`, `e2e/factory-walk.spec.ts` | the walk of the AI factory: the reference drawing taken through its views by keyboard alone in the real app, with a picture of every step; its second half holds that five views of one diagram feel like one; `drawn.mjs` asks the browser whether a page's stage is drawn in software and says what a walk allows a bound of time for there (twice the bound, and the walk says so), one rule for every walk |
| app shell | `src/app/factoryViews.ts`, `narrowWindow.ts`, `sidePanelWidth.ts`, `src/scene/stageSurface.ts`, `src/ui/Boundary.tsx` | what the app's frame is made with beside `boot.ts`: the loader of the views of AI factory, each on its own (§4.20); the window in which the side panel gives way to the stage, and how wide the panel is (§4.16); facts about the stage as an element of the page (§4.1); `Boundary`, which keeps a crash in one region of the app from blanking the rest |
| browser memory | `src/store/browserMemory.ts`, `src/store/testkit.ts` | the one door to what the browser remembers between visits and for one tab, with the typed readers over it; `testkit.ts` is for the tests of it (section 2, Stores) |
| the model's choices | `src/model/choices.ts` | the lists a field's value is chosen from, each the members of a string union of `types.ts` (section 2) |
| the filter "which shapes" | `src/model/shapeFilter.ts`, `src/api/filterRead.ts`, `src/api/conceptNamed.ts` | the app's one filter and its reader (§4.11); `conceptNamed.ts` is the concept a written id or name means, in the catalogue and in AWS's set (`findConcept`), for the operations and for the reader of a filter |
| which folder may import which | `src/layering.test.ts`, `src/testing/*` | the one table of which folder may import which, and the test that holds it ([The rules a change keeps](#the-rules-a-change-keeps)): the move that cures a crossing deletes its line there. `src/testing/imports.ts` is the one reader of what a source file imports (`importsOf`): it reads the text and loads nothing, for that test and for the few that hold more of a file than a folder's rule; `windowPackages.ts` names the packages that draw the window (`WINDOW_PACKAGES`), which no pure folder imports; `sample/` holds the files the reader is tried on |
| extensions | `src/extend/*.ts`, `src/ui/extend/*`, `docs/extensions.md` | an extension is one small file of data that the app reads and never runs: the one door every extension comes through, the registry of kinds, the takers, the shelf that keeps what was offered and added, File, Extensions and the card that asks (§4.21, each with its file); `examples.ts` reads the examples a kind ships from a folder of its files, one way for every kind, and `listing.ts` is a row of what the app knows of extensions as a script, the dialog and the card read it (`Listed`). `docs/extensions.md` says how to make an extension |
| extensions, a view | `src/extend/view/*`, `src/ui/factory/added/*` | the kind `view`: a view of AI factory described as data, with its check, its vocabulary and the one pure step from a description and a run to what is drawn; the one host that turns a description into a row of the strip and the places every view has (§4.21) |
| extensions, icon sets | `src/extend/icons/*`, `src/art/check.ts`, `grammar.ts`, `frames.ts`, `signGlyphs.ts`, `signs.json` | the kind `icons`: a set of pictures for the shapes, which the app's menu, list of commands and panels call an icon set. Its check, its grammar, its taker, the papers a set had and the set at rest are in §4.21, each with its file (the shared table of signs, `signs.json`, in §4.13). In `src/extend/icons`, `kind.ts` is the kind's row, small and in the first download; `contract.ts` the contract of a set's content in words; `work.ts` what reads a set's content and says what it adds, loaded with the first use of the kind; `handOver.ts` how a set of the shelf reaches the registry of shape themes (`src/art/registry.ts`); `shows.ts` what a set would show, for an agent's try; `diagrams.ts` the diagrams a document holds; in `src/art`, `signGlyphs.ts` (generated) the signs the app's own glyph set has no drawing for |
| extensions, icon sets in the window | `src/ui/extend/icons/*` | the tab's part of the kind `icons`: the sheet on which an offered set is looked at, the set a drawing is in while that set is away, and the plate that offers "Repaint this drawing" (§4.21, "Icon sets in the window"). `index.ts` is what loads with the first set; `sheetHost.tsx` where the sheet stands, and `sheet.css` its looks; `PaperPlate.tsx`, `paperPlateHost.tsx` and `plate.css` the plate, and `stageParts.ts` the parts of the screen it keeps off; `awayTelling.ts` tells a person once for a diagram that Icon tiles stand in for a set that is away; `stepTelling.ts` the one sentence at a step to another shape theme out of a set this app does not have; `sets.ts` the sets a chooser of shape themes lists for a drawing, kept current; `atEveryChange.ts` calls a look at every change of the drawing, of the sets and of the shelf; `ownRoot.ts` a small root of its own at the end of the page, for what belongs to no part of the app's own tree |
| extensions, for a server and a program | `server/extensions.ts`, `server/folderKeeper.ts`, `src/api/extensions.ts`, `src/api/agentLabel.mjs`, `src/api/agentLabel.d.mts`, `cli/commands/extend.ts`, `mcp/extend.ts`, `skills/superglass/extensions.md` | the workspace's shelf and the ways to it from outside the window: the server's keeper of one extension a file and its routes, the calls over those routes with every sentence an answer says, the label an agent asks under, `superglass extension` and the agent's four tools (§4.21, "Kept with the project" and "For an agent and at a terminal", each with its file); `skills/superglass/extensions.md` is the skill's page for adding to the app itself |
| extensions, a rule | `src/extend/rule/*`, `src/extend/shapes/*`, `src/factory/advice/described.ts`, `src/factory/shapesWhere.ts`, `src/ui/factory/arrival.ts` | the kind `rule`: a rule of a drawing as data, which Build's list "To fix" runs beside the six the app ships. Its check, what is said of a rule, its taker, the reader of a described rule (`described.ts`) and the line at its arrival (`arrival.ts`) are in §4.21 ("A rule from a file"), each with its file. In `src/extend/rule`, `kind.ts` is the kind's row, small and in the first download, with what loads its work; `types.ts` a rule's content once it is read; `vocabulary.ts` the lists the check and every sentence about a rule are made from; `contract.ts` the contract of a rule's content in words; `work.ts` the check and the card's sentence, loaded with the first use of the kind; in `src/extend/shapes`, which is how an extension says "which shapes", `fields.ts` is the fields of the app's one filter that something added may use, and the ones it may not, each with why, and `said.ts` a filter in a person's words, where it is simple enough for a few; `shapesWhere.ts` is the shapes of a whole document that a filter names |
| the walk of the extensions | `scripts/walk-extend.mjs`, `e2e/extend.spec.ts` | the one path from a sentence in the chat to a new tab, carried out by real keys and the real pointer in the running app with a stand-in agent in a model's place; and, as a browser test with no server and no agent, a view that is added as a person sees it: offered, added, switched off and on, taken out and put back, a faulty file refused, and Basic the same picture before and after |
| tutorials | `src/tutorials/*`, `src/ui/tutorials/*` | a tutorial is a table of tasks a person is led through in the real app, on a practice drawing: the table of tutorials and the lessons, the engine that sees each task done, and the card, the ring, the list, the offer of a first run and the commands (§4.22) |
| the walk of the tutorials | `scripts/walk-tutorials.mjs`, `scripts/walk-tutorials.d.mts`, `scripts/lib/tutorials-*.mjs`, `scripts/record-tutorial-clips.mjs`, `scripts/walk-tutor-agent.mjs`, `e2e/tutorials-walk.spec.ts` | every task of every tutorial carried out by real keys in the running app, and the steps that hold that a tutorial costs nobody their work (§4.22); `record-tutorial-clips.mjs` makes the clips of the tutorials, for every task a small film of that task being done in the real app, in each theme: `lib/tutorials-clip-film.mjs` holds the film's form and the rule of which part of the window it shows, with no import, and `lib/tutorials-clip.mjs` the parts of the recorder that touch a page; `walk-tutor-agent.mjs` is the walk of "Ask the agent" on a tutorial's card, with a stand-in agent in a model's place |
| names | `src/scene/names/*` | a shape's readable name: where its name would be too small to read on screen it is drawn once more at the least size of read words, facing the screen, where it has room (§4.23) |
| waits | `src/factory/waits/*`, `src/scene/factory/WaitSigns.tsx`, `WaitTies.tsx`, `waitRules.ts`, `waitPaint.ts`, `waitSource.ts` | what work waits for: the one reader that says, from a run's record and the drawing, where work stands still, why, and what it waits for at the end of its chain; the rule that finds the bottleneck; the signs and the ties the stage draws of it |
| view-bottleneck | `src/factory/bottleneck/*`, `src/ui/factory/bottleneck/*`, `scripts/walk-bottleneck.mjs` | the Bottleneck view: the playbook of thirty things to try, each asked of a run, "Prove it" and the rows of the dock "Tried" as its pure half; its card, side tab, dock and commands; its own walk |
| lucks | `src/factory/lucks/*`, `src/ui/factory/lucks/*` | many lucks at once: the load of a scenario worked out under forty lucks beside the stage, the count a verdict says how often it holds with, and which luck is on the stage |
| traces | `src/factory/traces/*`, `src/ui/factory/traces/*`, `docs/traces.md` | recorded runs: the text of a trace file becomes a run like any other (`FactoryRun` with `source: 'recorded'`); the door "Open a recorded run…" and its table of names |
| inside | `src/model/insideEnds.ts`, `src/scene/inside/*`, `src/ui/inside/*` | the ways in and out of a diagram inside a shape: the shape inside that an end of a connector says (`EdgeEnd.inside`) and the place on that shape's outline where its arrow stands when a person put it there (`EdgeEnd.insideAt`), the end marks and the rim arrows the stage draws of it, and the lists that set it |
| diagrams in tabs | `src/docTabs/*`, `src/ui/docTabs/*` | several diagrams open at once, each in a tab: the pure rules of the strip, of where an opening lands and of what is remembered beyond the page; the strip, its commands and the keeper of what a tab holds while it is not in front (§4.7) |
| a linked diagram | `src/model/linkedDiagram.ts`, `src/model/linkAddress.ts`, `src/scene/linkFollower.ts`, `src/ui/docTabs/linked.ts`, `src/ui/linkedDiagram/*`, `src/ui/linked/*`, `src/remote/linked.ts`, `server/linked.ts`, `server/outside.ts` | the Diagram shape, which links to another diagram by a path in the workspace or by an https address: the one reader of a link, who follows it, the question a person is asked before an address is downloaded, and the server's one way out to an address that a request names (§4.10) |
| kept recordings | `server/recordings.ts`, `server/recordingsRoute.ts`, `server/keptFolder.ts`, `server/recordingsOfDrawing.ts` | the folder `.recordings` of a workspace, where the server keeps recordings of the canvas: each as the bytes that came, under a name that the server makes, with a small head beside it (the drawing's name, when it was made, its length, and the weight as the server counted it); 100 recordings, 50 MB each and 500 MB together, and nothing is removed until one is forgotten; the four addresses `POST /api/recordings/keep`, `list`, `read` and `forget`, which answer only the app's own page (`pressRefusal` of `server/ownPage.ts`); the page asks `keep`, `list` and `forget` in one file, `src/record/takesKept.ts`, which reads every answer field by field and has a take written as bytes by a worker (`src/record/takesKept.worker.ts`), and `src/record/keptTakeBounds.ts` holds what the server and the page both read: the folder's name, the weight of a head and the letters of a name; the server counts the bytes of a recording as they arrive and never reads what it holds; `server/keptFolder.ts` has what every folder that the server keeps in a workspace needs: made for this user alone and out of git, each file written through a temporary name, read to a bound and never through a link, and counted; `server/recordingsOfDrawing.ts` says which recordings are of a drawing and writes their list as text for the door of exports |
| factory folders in the app | `server/factoryDoor.ts`, `src/ui/openFactory/*` | the folder `open-factory` of a workspace, which a person makes to copy factory folders into (the server makes none), and the two addresses `GET /api/open-factory` and `POST /api/open-factory/:name/open` that list the factory folders copied there and draw one by the reader of the command line (`cli/factoryFolder.ts`), taking no path, following no link and writing nothing; the window File, Open a factory folder, which asks them, cleans and bounds every word that comes back and opens the drawing in a tab through the reader of a file; its command stands in no list of commands, and its row of the File menu is the one entry that bears `thoughHidden` |
| packs | `builtin/*`, `src/packs/*`, `src/art/shippedSets.ts`, `src/model/runRow.ts`, `src/model/simRow.ts`, `src/model/kept/*`, `src/art/kept/*`, `scripts/shape-files.mjs`, `src/extend/packs/*`, `server/packs.ts` | folders that bring shapes and icon sets: the packs that come with the app, which hold every shape of the catalogue and every icon set; their one loader and the one reader of a shape's file; the kept lists that hold the catalogue as it is; and a pack a person copies into a workspace, read by the server (§4.21, "Packs") |
| wrap | `src/model/wrap.ts`, `src/model/unwrap.ts`, `src/ui/wrap/*` | "Wrap the selection in a new shape" and "Unwrap this shape": a plan first, so that a dialog can say beforehand what would be done, then the edit; the dialog and the two commands |
| connectors | `src/ui/connectors/*` | connectors in a person's hand: "Tidy the connectors" and "Arrange the shapes" (`arrange/`; a plan that may take long is reckoned beside the page), the commands of a connector's bend points and the rule that no gesture leaves a right-angled connector looping back on itself (`handling/`), the look that follows what a connector is in a run, a bar as an end and where a label stands along its line (`look/`) |
| live AWS | `src/aws/live/*`, `src/scene/aws/live/*`, `src/ui/aws/bar/*`, `docs/live-aws.md` | what an AWS account says, live: read as text with bounds, held until a request is whole, played hop by hop through the page's own live event (`src/aws/live`); the plate, the red ring and the undrawn hop on the stage (`src/scene/aws/live`); the button AWS, its command and the chip (`src/ui/aws/bar`) |
| aws | `src/model/aws.ts`, `builtin/aws/service-rows.json`, `builtin/aws/official/`, `src/art/official/*`, `scripts/aws-icons.mjs`, `scripts/aws-icons.table.json` | AWS's services as concepts, from one table; AWS's own icons, drawn with form and colours unchanged, and the script that converts AWS's icon package into the app's artwork format. `src/model/awsPackAway.ts` is the one rule for an id of the AWS pack in a copy that does not hold `builtin/aws`; the reader, `createNode` and the plain tile that the artwork registry draws for such a shape ask it, and with the pack it answers no. In such a copy `src/ui/myShapes/awsAwayWatch.ts` says once for a drawing how many of its shapes come from the pack (the words: `src/model/awsPackAwaySays.ts`), and the AWS door is not laid: the rail, the Library's index and the command ask `awsPackLaysShapes` of `src/model/defaults.ts` |
| the canvas | `src/ui/canvas/*`, `src/model/startView.ts`, `src/commands/defs/canvas.ts`, `canvasGradientCommand.ts`, `canvasGradientWords.ts`, `src/ui/inspector/CanvasRunRow.tsx`, `src/scene/overlay/canvasRows.tsx`, `menuByKey.ts`, `menuRows.ts`, `src/scene/stage/sheets/GroundPicture.tsx`, `groundTiles.ts`, `groundPictureShown.ts`, `src/scene/stage/Backdrop.tsx`, `backdropBands.ts`, `src/files/provenPicture.ts` | the canvas as a thing of its own: its colour, the picture that a drawing names for it, its properties, the view a drawing opens with and its right-click menu (§4.27). `src/model/startView.ts` is the start view of a diagram, a mark on a saved view, with the one rule of the mark; `defs/canvas.ts` the canvas's own commands; `canvasRows.tsx` the canvas's rows of the empty stage's menu, every one a command that exists; `menuRows.ts` how an entry of the stage's menu is made, wherever it stands; `menuByKey.ts` the stage's menu asked for by a key, one opening whoever asks. In `src/ui/canvas`: `startView.ts` is the one reader of a drawing's start view; `takesTheStage.ts` the one listener for a drawing that takes the stage from another, with what it remembers of the drawings that left; `whenFramed.ts` how long a stage that is still starting is waited for; `colourPanel.ts` where the panel "Choose a canvas colour…" is open, which is all of the panel the app loads at its start; `CanvasColourPanel.tsx` the panel, a chunk of its own; `mount.tsx` what the stage mounts of it |
| the layer in hand, said on the flat stage | `src/ui/layerSign/*`, `src/scene/stage/sheets/stepBack.ts`, `wallClock.ts` | in AI factory's flat view the stage says which layer is in hand: the sign, the one place that says whether the flat stage speaks, the sign's words and its box, and the step back of the other layers (§4.9, "A layer coming into hand", which names each file); `layerSign.css` is the sign's looks, and `wallClock.ts` the time the sheets' own short moves go by, the wall's and not the frames' (§4.2) |
| the modes of the window | `src/ui/modes/*`, `src/commands/defs/modes.ts`, `src/commands/screen.ts` | "Full screen", "Present" and "Distraction-free build" (§4.28): `defs/modes.ts` has the commands of "Full screen" and "Distraction-free build" (`view.fullScreen`, `view.buildOnly`); the command of "Present" is `factory.present`, in `src/commands/defs/factory.ts`; `screen.ts` is the browser's whole screen in one place, asked by presenting and by "Full screen" alike. In `src/ui/modes`: `words.ts` is the one table of what each mode is called and of each sentence that says how to leave it; `ModeButtons.tsx` the modes' buttons in the top bar, and the one place that says which interface has them; `fit.ts` how much of each button the top bar has room for; `ModeNote.tsx` the line while presenting; `scenarioName.ts` the name of the scenario in hand, which is what "Present" presents; `buildOnly.ts` what the distraction-free build does to the windows a person can open, with the mode's own way in and out; `parts.ts` which parts of the window are on screen (`partShown`) and whether it is the mode that took one (`takenByMode`); `ModeStatus.tsx` the status bar's corner while building without distractions, which says how to leave; `ModeStage.tsx` what the top bar holds that stays on screen in that mode; `mount.tsx` what the modes put on the stage and what the app loads of it at the start; `modes.css` their looks |
| the side panel away | `src/ui/sidePanel/*` | the side panel hidden and brought back as it was (§4.16): `away.ts` is the one rule of it, for a person's wish, a window that became narrow and the distraction-free build; `SideButtons.tsx` the two buttons, in one place of the window; `words.ts` every word a person reads of it; `sidePanel.css` their looks |
| a shape carried between layers | `src/scene/layerCarry/*`, `src/commands/layerSend.ts` | landing shapes on another layer of the stack, by two keys and by Shift and a drag in the 3D view, under one rule (§4.9, "The two keys that send shapes to another layer and the carry share one rule", which names each file) |
| "Connect this shape to…" | `src/ui/connectTo/*` | in both interfaces, a connector from the one selected shape to another shape of the open diagram, chosen by its name (§4.18): `commands.ts` the command, and `select.byName`, which goes to a shape found by its name; `choices.ts` the list and what typing makes of it, pure; `ConnectToDialog.tsx` the dialog, mounted only while it is open, and `ConnectToBody.tsx` its body, a chunk of its own; `words.ts` every word of it; `connectTo.css` what the dialog adds to the rail's rows |
| "Change shape…" | `src/ui/turnInto/*`, `src/model/become.ts` | the list of every shape, open on what the selected shapes are (§4.18): `become.ts` is how a shape becomes another sort of shape, at every door, pure; `commands.ts` the command; `own.ts` what the dialog offers for the selected shapes and what they already are, pure; `change.ts` what choosing a row does; `TurnIntoDialog.tsx` and `TurnIntoBody.tsx` the dialog and its body, a chunk of its own; `secondPress.ts` keeps the second press of a hand that double-clicks by habit from landing on what came under it; `words.ts` every word of it; `turnInto.css` what the dialog adds to the wrap's chooser |
| "Set state…" | `src/ui/setState/*` | the menu of the states beside the selected shapes, from the list of commands: `stateMenuRows.ts` its rows, pure ("None", the ready states, the other states of the key of the drawing, the state of the selection, a typed word: sixteen at the most, one walk of the shapes for an opening); `SetStateMenu.tsx` the menu, which owns the keyboard while it is open; `stateMenuStore.ts` whether it is open and where; `setStateCommand.ts` the command `shape.setState`; `stateMenuWords.ts` every word of it. It writes through `setNodeState` of `src/ui/inspector/edits.ts`, the writer of the row "State", and opens where `besideShapes` of `src/ui/whatIs/onStage.ts` says, as "Put in…" and "Set the team…" do |
| the card that says what a shape is | `src/ui/whatIs/*`, `src/model/shapeWords.ts` | at a resting pointer or at the shape a walk by keys arrived at (§4.29): `shapeWords.ts` is what a shape is in words, the name of its kind and the one sentence about it, in one place; `when.ts` when the card shows, and for which shape; `hands.ts` what a person's hands did last, as far as the card asks; `place.ts` where the card stands; `sizes.ts` its two sizes in front of an audience; `WhatIsCard.tsx` the card; `whatIs.css` its looks |
| what tests share | `src/testing/time.ts`, `src/styles/testing/*`, `src/geometry/testing/drawing.ts`, `src/commands/defs/everyCommand.ts`, `src/commands/screenStandIn.ts`, `src/scene/overlay/testing/fakeStage.ts`, `src/scene/interaction/view/testing.ts`, `src/scene/layerCarry/testing.ts`, `src/scene/stage/sheets/pulseTesting.ts`, `src/ui/layers/testing/sample.ts`, `src/ui/sidePanel/testing.ts`, `src/ui/agent/testing/panelDom.ts` | helpers that are no test themselves and that more than one test reads; read them before writing a second (section 7): `time.ts` is how long a piece of code takes, for a test that holds it to a bound of time (`quickestOf`); `src/styles/testing/sheet.ts` the one reader of a style sheet, for the tests that hold a rule by what a sheet says, with `themes.ts`, the tokens of each theme, and `canvases.ts`, the canvas colours a thing that lies over the stage must be found on; `drawing.ts` the drawing a test of the router is made of; `everyCommand.ts` the real registry for a test that reads every command of the app, the views' own among them; `screenStandIn.ts` a browser's whole screen and its lock on keys, which jsdom has not; `fakeStage.ts` a stand-in stage in the window; `view/testing.ts` a real camera straight above a stage of 1280 by 720 with one pixel a unit; `layerCarry/testing.ts` the real react-three-fiber root on a stage with no graphics card behind it; `pulseTesting.ts` the moment a layer becomes the one in hand, for the tests of whoever hears of it; `sample.ts` the drawing of three layers the Layers pane's tests work on; `sidePanel/testing.ts` the two parts of the Design tab and a person's two wishes; `panelDom.ts` a page that counts what is in it as on the screen, and a place in it to draw in, for the chat's tests that draw the panel |
| browser tests | `playwright.config.ts`, `e2e/*` | what a person sees, held in a real browser (`npm run e2e`); the walks run there as tests, once in each theme |
| the tools of a check and of a shared machine | `scripts/tour.mjs`, `scripts/probe-browser.mjs`, `scripts/shared-app.mjs`, `scripts/lib/art.mjs`, `scripts/lib/slots.mjs`, `slot-tests.mjs`, `slot-e2e.mjs` | one job each: `tour.mjs` takes a picture of each of the app's key screens into a folder, for a look at the whole, and ends with 1 when a screen had a page error; `probe-browser.mjs` prints what headless Chromium can do on the machine it runs on under each graphics backend (WebGL 2 and its renderer, the largest texture, the video encoders), which is how `SUPERGLASS_ANGLE` is chosen; `shared-app.mjs` is one app server for every script that drives the app, so that each does not start its own: it serves the working tree as `npm run dev` does, with no hot reload pushed to a page a script drives, and while it runs `startApp` of `scripts/lib/harness.mjs` uses it in the place of a server of its own; `lib/art.mjs` loads the app's own artwork code into Node through Vite (`loadArt`), so that the scripts that check and draw artwork use the very parser, relief builder and check the app uses; `lib/slots.mjs` is the turns the heavy tools take on a machine that is marked as shared (`sharedMachine` in `vite.config.ts`): a test run, a browser of the harness or of a walk and a run of the browser tests each take a turn before they start and wait while all are taken (`takeSlot`), which is why a command may say that it waits for a turn; on any other machine it answers at once, and it never waits for ever; `slot-tests.mjs` and `slot-e2e.mjs` take that turn for a test run and for the browser tests, as the `globalSetup` of both test configurations and of `playwright.config.ts` |
| the documents and the build | `README.md`, `docs/changelog.md`, `package.json`, `package-lock.json`, `index.html`, `vite.config.ts`, `tsconfig*.json`, `.oxlintrc.json`, `.gitignore`, `.gitattributes`, `public/favicon.svg` | `.gitattributes` says that a film (`*.webm`, the tutorials' clips) is binary; `docs/changelog.md` says what each version brought, the newest first |

A test (`*.test.ts`, `*.test.tsx`) stands beside the code it holds and is its module's. Where a row names a
file that a pattern of another row also covers (`src/model/factory.ts`, `src/art/tile.ts`,
`scripts/walk-factory.mjs`), the row that names the file owns it.

---

## 4. Contracts between modules

### 4.1 Scene bridge (`src/scene/bridge.ts`, foundation)

`bridge.root` (current react-three-fiber state: `gl`, `scene`, `camera`, `size`, `advance`, `setFrameloop`,
`invalidate`), `bridge.camera: CameraApi | null` (set by the stage), `bridge.pointer`, and helpers
`screenToPlane(clientX, clientY, planeY)`, `screenToVertical(…)`, `worldToScreen(p)`, `pointerRay(…)`,
`stagePoint(planeY)` (under the pointer, else the middle of the stage), `invalidate()`.

`CameraApi` (stage implements, everyone else calls): `setView(preset)`, `fit('all' | 'selection' | ids, opts?)`,
`zoomBy(factor)`, `zoomTo(percent)` (to a per cent of the read-out, reckoned from where the view comes to rest),
`panBy(dx, dy)`, `orbitBy(azimuthDeg, polarDeg)`, `getPose()`, `setPose(pose, {animate})` (returns a promise),
`setInputEnabled(on)`, `getZoomPercent()`. The stage also keeps `useUI.zoomPercent` up to date
(throttled) for display. `fit` frames the names that lie under shapes (pictures, people) together with the
shapes, so the names of the lowest row stay clear of the bars along the bottom of the stage, and the loops that
reach past their shapes, by the one function that a fitted picture reads too (`loopsBox`). Its options are
`FitOptions`: `into` names the part of the stage to fit into, and with `least` nothing is framed anew: the camera
makes the least move that keeps the named shapes, or all of them, in view (§4.15).

**The free part of the stage** (`scene/stage/freePart.ts`, pure; the boxes are measured by `stageBars` of
`scene/factory/stageText.ts`). In the AI factory interface a fit frames into what is left of the stage once the
bars and cards that float over it have taken their room, so that nothing it frames lies under the open view's
card. A card that stands along the left or the right edge takes its width; a bar along the top or the foot
takes its height; a bar never takes width; the legend, a card in the corner on the row of the bars at the
foot, takes nothing. A fit of the whole stack still keeps the names of the layers clear of the legend: where one would lie on it, with the air it keeps from the edge of the stage, the drawing is framed into the free part less a strip on its left, the least strip that brings every name clear, up to what a side gives up (`besideLegendFor` of `scene/stage/rig/framing.ts`, `legendWithAir`); where no strip does, the framing is unchanged. No fit is made because the legend changed. No side gives up more than 45% of the stage, and two opposite sides no more than 60%
between them (`MOST_GIVEN`, `MOST_GIVEN_BOTH`). `freeNow()` (`scene/stage/freeNow.ts`) reads that part from the
page, four times a second at the most, and answers null for the whole stage: in Basic, with the interface
hidden, while presenting (but for a slide's title, which takes its room: `standsBeforeARoom`), in a capture,
and where nothing floats along an edge. The playback's hold on the
camera reads the same part (`keepInView` in `src/factory/stage.ts`): from the page as it is when the move
for a beat is planned, and in every frame while a piece of work is followed, where a part that is no more than 8 px
another on every side is not taken (`FREE_STEP` in `scene/stage/constants.ts`, the rig's own step), so that a card
that is a hair wider for the words it holds just now does not make the camera twitch. The rig counts the framings it
begins by itself (`framingsMade()` in `scene/stage/framings.ts`): whoever watches the camera for a move of the
person's takes a move that begins with a new count for the rig's own, as it takes a move that begins with a stage of
another size for the stage's. A turn of the wheel is said the same way (`noteWheelTurn`, `wheelTurnsMade`): the rig
makes the zoom in its own frame callback, so the playback's hold reads the count before it hands the camera a pose,
and lets go. A capture that begins while the framing is the automatic one is framed into the whole stage for as long
as it lasts, since the card is not in the picture, and the camera is put back where it stood when the capture is
over (`frameForCapture` and `backFromCapture` in `scene/stage/Rig.ts`; `framesForCapture` is the rule); a camera the
person or the playback's hold placed is left where it is.

**A lost graphics context** (`GraphicsWatch` in `src/scene/SceneCanvas.tsx`). The browser can take the WebGL
context away and hand it back a moment later. While it is lost a notice covers the stage, the gesture in
progress is cancelled, and `holdInput('graphics')` (`src/commands/registry.ts`) makes every command outside the
File, Help and Agent groups unavailable, from the keyboard, the palette, a menu or a button alike
(`isHeldBack(cmd)`). When the context is back, `graphicsEpoch()` / `useGraphicsEpoch()`
(`src/scene/stageSurface.ts`) go up by one: whatever paints a 2D canvas once and keeps it as a texture (the
faces of the view cube, a name set in a system font) lists that number among the things it is painted for, and
paints again. The canvas asks for a frame 100, 300, 800 and 2000 ms later as well
(`GRAPHICS_SETTLE_FRAMES_MS`): the text library rebuilds the names a moment after the context returns and asks
for no frame itself.

### 4.2 Scene conventions (everything inside the canvas)

- The canvas uses `frameloop="demand"`. React prop changes re-render automatically; **anything animating
  imperatively must call `invalidate()` each frame while it animates** (inside its `useFrame`).
- Animation must be driven by the `delta` passed to `useFrame`, never by wall-clock time, so the exporter can step
  the scene deterministically with `advance(timestamp)`. Three short moves of the sheets go by the wall's clock on
  purpose, so that each takes its time however slowly frames come: the pulse of a sheet and the step back of the
  other layers (`scene/stage/sheets/wallClock.ts`; no capture shows either) and the cut (§4.9).
- **`useUI.exporting === true` means a capture is in progress**: hide every editor-only visual (grid, selection and
  hover outlines, handles, gizmo, guides, placement ghost, connection dots, view cube, the active layer's
  highlight: every sheet is drawn alike). Layer sheets stay if `settings.showLayerPlanes` is on; if it is off, the layers' name tabs stay alone (§4.9). A camera move
  that arrives while it is set does not re-seat the rig's focus: an exporter gets the camera back exactly as it
  found it, `getPose().target` included.
  The grid asks `canvasToolsHidden` (`store/canvasToolsHidden.ts`) in place of the flag: the film of a recording
  that asked for the tools of the canvas sets `useUI.filmShowsTools`, and its pictures show the grid.
  Every mark of the selection on the stage asks `selectionDrawn` of the same file: the outline of a selected
  shape, the colour and weight of a selected connector, the outline and plate of a selected band of a Sankey,
  the handles and the frame of a whole group. In that film it answers what the film laid in
  `useUI.filmSelection` for the picture it draws (what the recording held selected at that moment), in every
  other capture nothing, and never the selection of the person.
  What the pointer did has a flag of its own: a film that shows it sets `useUI.filmShowsHover`, beside the tools or
  without them. Either film lays the whole recorded entry in `useUI.filmHover` (what the recording held under the
  pointer, lit and picked at that moment), and each reader of the same file asks its own flag: the highlight of a
  shape and of a connector (`shapeDrawnHovered`, `connectorDrawnHovered`) and the lit loop (`loopDrawnLit`) that of
  the hover; the picked loop (`loopDrawnPicked`) and the shape that wears connection dots (`shapeWithDotsFilmed`)
  that of the tools. In every other capture they answer nothing, and never what the person points at or picked.
  `src/export/hoverLaid.ts` lays the hover for one millisecond of a recording and takes it back: the entry, the clock
  of the dots (`src/hoverFlow/clock.ts`: the page's time unless a moment is set) and what the place of the page is
  told, so the dots run from the millisecond at which the card came and each saving has them at the same places.
  The card of a recording is the card of the app. A recording notes which card stood, from when to when, in a corner
  or beside its item, and which neighbour in it was pointed at (`src/record/takeCard.ts`: ids and closed words, no
  word of the card). The film shows the card from that moment to that one (`src/export/filmCard.ts`). For a recording
  without these notes the same file works them out from the pointer: the card comes after a rest and stays one second
  after the pointer left, or until another card, a press, a key that runs a command or a move of the camera.
  `hoverLaid` lays the card of a moment in `useUI.filmCard`: its item, how it stood, where the
  pointer rested and the theme of the recording. While it is laid `ui/whatIs/WhatIsCard.tsx` shows that card and asks
  nothing of the person at the page: no pointer, no selection, no setting. It is laid out unseen, takes no pointer
  and no key, wears the theme by `data-theme` on itself alone, and keeps off what the film draws (`drawnInFilm` of
  `ui/whatIs/onStage.ts`: the view cube and the arrow, and in Play the bar of Record). The neighbour that the hand
  pointed at in the card's small map is a part of it (`neighbour`): `ui/neighbours/NeighbourMap.tsx` lights its tile, and
  `bearerNow` of `scene/hereMarker/bearing.ts` gives it the marker, which a capture shows for nothing else. The film draws a photograph of it (`src/export/cardPhoto.ts`,
  behind `import()`): a copy of the card in an SVG `foreignObject`, with the rules that meet it and its letters and
  pictures written in, read from a `data:` address. From a `blob:` address the canvas would keep its pixels to
  itself and no film could be made of it. A photograph is made once for what a card says, and each is tried on a
  canvas of its own. It holds none of the dots of the card's small map: `src/export/mapDots.ts` draws them over it in
  each picture, at the beat of the dots on the stage (`mapBeat` of `hoverLaid`), with the size, edge and colour that
  `ui/neighbours/flow.css` gives them. Where the browser makes none the small card of `src/export/filmCard.ts` is drawn.
  The handles of that picked loop are given for the loop that the film laid (`filmLoopId` of
  `scene/handles/targets.ts`) and read every hand at rest, and the view cube asks `cubeDrawn` of
  `scene/stage/cubeShown.ts`, which in that film says yes in the pictures of the 3D view, while whoever keeps
  room for the cube still asks `cubeShown`.
  A recording keeps which layer was in hand as a track of its own (`src/record/takeLayer.ts`). `layerDrawnInHand`
  (`scene/stage/sheets/surface.ts`) says whose sheet is drawn in hand: the person's at work, and in that film the
  one that it laid in `useUI.filmLayerId`.
  The recording of a person also notes how strongly each layer was drawn (`src/record/takeStrength.ts`): an entry
  where the easing of the stage (`src/scene/layerEase.ts`) would give another strength than the entry before it.
  `layersLaid` of `src/export/viewOut.ts` lays the strengths for each picture of a film and of Play, and the stage
  then shows them and reads no fade from the camera. A recording that a script made notes none.
  In its pictures of the 3D view one laid shape wears the move arrows and the handle of its height beside it, at
  the corner that the camera of each picture gives; several shapes, and a whole group beside its frame, the arrows
  and one handle of their heights (`resolveHandleTargets` of `scene/handles/targets.ts`): at rest, with no plate.
  The one handle of the heights of several stands beside their move arrows, at the right of its bearer or at its
  left (`heightOfSeveralAt`). The connection dots stand at rest round the one shape that the film laid as selected
  and round the shape that it laid as under the pointer; an entry of the hover names the loop that a resting
  pointer lit as a fourth id (`litLoopId`, no key where none is lit; the fifth place of its written row).
- Visibility: render only nodes on visible layers (`visibleNodes`). An edge whose two ends are on visible
  layers is drawn whole (`visibleEdges`); one with one end on a layer that is not shown is drawn from the
  shape that is seen and fades (`halfShownEdges` of `model/halfShown.ts`; §4.4, "Ghost lines, the connectors").
- **Layer focus** (`useUI.focusLayerIds`): when the list is not empty, content on every other layer is drawn at
  about 22% opacity and does not respond to the pointer. Packets (§4.5) are the exception: on a layer out of focus
  they are not drawn at all (a dot at a fifth of its strength is a smudge) and the flow bar says how many are
  out of view; packet counters follow their layer at 22%. Cmd/Ctrl-clicking a layer in the layers panel, or its
  name on the stage in the 3D view, TICKS it (the
  ticked layers are the pane's own set, `src/ui/layers/ticks.ts`: for doing one thing to several layers, not saved,
  not part of undo, kept per diagram); a layer joins or leaves the focus set from its row's menu ("Add to the
  layers that stay bright", "Dim this layer too"), and the active layer with `layer.focusToggle` (Shift+Mod+F,
  "Keep this layer bright"); `layer.focus` (Shift+F, "Dim the other layers") and the pane's switch "Dim the others"
  turn focus on for the ticked layers when any are ticked, for the active layer otherwise, and off again; a plain
  click makes a layer active and, while focus is on, moves focus to it. `store/sync.ts` keeps the active
  layer inside the focus set. The app's word for all of this is dimming: its "Focus on this layer" (`layer.solo`)
  hides the other layers.
- **Inert layers**: a layer whose content must ignore the pointer because it is out of focus or ghosted by the
  dive (§4.9). Use `isLayerInert(layerId)` / `useLayerInert(layerId)` from `store/selectors.ts` for picking,
  marquee, select-all, handles and hover; multiply drawn opacity by 0.22 when `useLayerOutOfFocus(layerId)` and by
  `presenceOpacity(layerId)` (read every frame, `scene/layerDive.ts`) for the dive. A connector takes the weaker
  of its two ends.
- Clicking a layer's **name tab** on the stage (3D view) makes that layer active. Tabs are pickable; sheets are
  not, so a tab on a lower layer can be clicked "through" the sheets above it as long as no shape is in front.
  Where a connector's line runs across a tab on the screen, a press on the tab's plate is the tab's: the
  connector is not lit there and lets the press through (`nameCovers`, `scene/interaction/controller.ts`).
  A tab hangs from the rim of its own sheet, outside it, and faces the camera at every angle: it takes the
  camera's turn in every frame, so it lies flat as print seen from straight above, tilts as the camera comes
  down, hangs upright when the camera is level and leans on toward the reader from below. On a sheet with
  an outline of its own, a name longer than the stretch over which that rim goes on falling on the screen
  is laid with the letters that the stretch holds and "…", so its plate ends where the rim turns up
  (`NamePlate.room` of `namePlate.ts`; the letters are counted in `NameTab.tsx`). It hangs at the
  corner nearest the reader on the left: the south-west one seen from the south, the south-east one from the
  east, the north-east one from the north, the north-west one from the west. Seen square to a side its upper
  edge lies along the edge of the sheet from that corner. Seen from further round, where that edge falls to
  the right on the screen, it moves back until it ends at the corner, left of every sheet and on no shape.
  Half way to the next side it glides along the rim to the next corner. Where it hangs is a matter of the
  camera's angle alone, with nothing kept from the frame before, so nothing jumps. One thing is kept, for a
  drag of a layer by its name: the tab of the dragged layer keeps the place on its sheet that it had when the
  drag began and moves along its own line to stay under the pointer (in a move of the layer across its plane it
  goes as far across the plane as the pointer has), and it takes the place of this rule again
  when the drag ends (`scene/stage/sheets/nameInHand.ts`). One pure function says where the plate hangs for a camera, `namePlate` of `scene/stage/sheets/namePlate.ts`: the stage, the fit
  and the frame of a clip (`export/capture.ts`) read it. The fit frames the stack of sheets, a box that stands
  still while the view turns within either half of a turn, and then backs off for the names of the layers by
  one tenth at the most (`namesWholeScale` of `scene/stage/rig/framing.ts`, `NAMES_BACK_OFF`): as far as
  brings every name whole into the picture where a tenth is enough, and by that tenth where it is not. A name
  that needs more ends at the edge of the stage, a pan away. A name that would lie on the legend moves the drawing instead: it is framed beside the legend, and a picture of it is framed into the whole stage, where no legend is. A fitted picture cannot be panned, so it does not
  ask that bound: it backs off as far as its names need (`stillFit` of `export/capture.ts`), by the width
  that `roughTabWidth` reckons for a name: a name of very wide letters can still end at the frame. It counts
  every shape by its own corners (`framedPoints`), so the drawing stands in the middle of the picture.
  It draws no name of a layer in part: with "show only" on it is the picture of the shapes that are shown,
  and a name whose plate does not lie whole inside it is left out of that picture (`hideCutNames`).
  The names of layers whose sheets lie on one plane, a stack with no space between its layers,
  stand as a column at one corner, each under the one before (`nameColumns`). Of the layers of one storey
  those whose sheets lie beside each other, touching or no more than 200 units apart (`BESIDE`, the widest
  step of a grid), stand as a column at the corner of the box around those sheets, so the names of the two
  halves of a split layer stand together: a sheet that lies further from its mates keeps its name at its own rim.
  A column draws twelve plates at the most (`NAMES_IN_COLUMN`): the names of its highest layers, and always that
  of the active layer. A layer whose name is left out has no tab on the stage. Under the lowest name of such
  a column one more plate says how many names are left out, "3 more layers" (`MoreNames.tsx`; `nameColumns`
  says the count on that name): a mark, not a tab, that takes no press and is not drawn while the name above
  it is dragged. The fit and the frame of a picture count the plates that are drawn, that one among them
  (`platesOf`), and a picture whose frame cuts it leaves it out. The active layer's name is drawn in
  ink; its stronger tab, tint and border say which layer it is. The numbers are `ACTIVE` and `INACTIVE` in
  `scene/stage/sheets/palette.ts`: a wash of 0.24 of the layer's colour on a dark diagram and 0.22 on a light
  one, where every other sheet has 0.07 and 0.06, a border of 4 px with a line of light along it, and a tab
  filled with the layer's colour, its name in the ink that reads on that colour (`sheetColors`). A layer
  whose file says `sheetGlow` (above 0 up to 1) has a glowing edge as well: a bright core of 2 px on the border
  of its sheet and under it a falloff to both sides, drawn as the halo of a glowing connector is (`EDGE_LIGHT`,
  `CONNECTOR_HALO`) and as strong as its number says: on a sheet with a surface while it is not the active
  one, as stripes on a sheet that is outline only, and in every picture of the 3D view, where no sheet is the
  active one (`LayerSheet.tsx` draws it as the parts `sheet-halo` and `sheet-core`). It does not pulse. When
  another layer becomes the active one its sheet pulses once, for a third of a second (`PULSE_MS` in
  `scene/stage/sheets/pulse.ts`): never in a capture or while presenting, and never for a person who asked for
  reduced motion. Holding a tab down is the cut (`hold.ts`, `layerCut.ts`; `layer.cut` in section 6).
- What else a layer does on the stage stands with the dive, in §4.9: its name tag's eye and menu, what it keeps of
  its sheet, shapes sent to another layer, and the layer coming into hand with the flat view's sign.
- Locked layers: their content does not respond to the pointer. Locked nodes can be selected but not moved,
  resized, rotated or deleted; their text can be edited, by Shift+Enter as in their options.
- Touch: a finger on a shape leaves the camera listening until it drags, so a second finger makes a pinch.
- Layer sheets, grid, guides and other helpers must not intercept pointer events (`raycast={() => null}`).
- Text in the scene uses drei `<Text>` with `font={labelFont(bold, italic)}` from `scene/fonts.ts`. The bundled
  font covers Latin text. A text that holds any other character is painted with the system's fonts instead
  (`needsSystemFont` in `scene/nodes/labelText.ts`, `<SystemText>` in `scene/nodes/systemText.tsx`), so no text
  of the scene makes a network request for fonts. Every file that hands text to the text renderer asks
  `needsSystemFont` first; `src/scene/textRenderer.test.ts` holds them to it.
- In the 3D view the name of a shape that lies flat turns half round when the camera is on its far side, and
  stands up facing the camera when the camera looks down by less than about 20 degrees or from below, whatever
  the labels setting says (`scene/nodes/labelView.ts`: `labelHeading`, `isTurned`, `textFacing`, `useLowView`,
  and `lowView` for a frame callback). The name of a layer has no such steps: it faces the camera at every
  angle (`namePlate`, above).
  The 2D view does neither: there the diagram is exactly what is drawn, and what the flat exports show.
- Node and edge meshes contain **no interaction logic**. They forward pointer events to
  `interaction` (`src/scene/interaction/index.ts`): `nodePointerDown(e, id)`, `nodePointerEnter(id)`,
  `nodePointerLeave(id)`, `nodeDoubleClick(e, id)` and the `edge…` equivalents. Other pickable editor objects
  (handles, gizmo) call `interaction.claimPointer(e)` in their pointer-down handler so the press is not also
  treated as "pointer went down on empty space".
- `cancelActiveGesture()` (same file) aborts the gesture in progress and returns true if there was one; the
  Escape command calls it. Handles cancel their own drags on Escape. Another drawing on the stage ends a gesture
  in progress as a lost window does (`interrupt`): nothing is put back and nothing is laid; a handle that is held,
  a rim arrow that is carried and a shape on its way out of the rail are let go with it.
- While a gesture owns the pointer, call `bridge.camera?.setInputEnabled(false)` and re-enable it afterwards, and
  publish it with `useUI.setGesture(kind)` (the status bar and the floating toolbar react to it).
- react-three-fiber's canvas listeners run before the camera controls' listeners for the same DOM event, so a
  node's pointer-down handler can disable camera input before the controls see that press.
- Node pulse: `nodePulse(nodeId)` from `src/sim/pulse.ts` returns 0..1; node meshes read it in `useFrame` and flash /
  bump accordingly. `flowIsAnimating()` tells the scene it must keep rendering.
- **A run of the AI factory is drawn in the scene as well**, so every picture and clip has it. What the scene
  reads each frame (`stagePicture()`, `stationLook(id)`, `connectorLook(id)` from `src/factory`), who draws
  what of a run, and how a piece of work takes a press are in §4.20. `playbackIsAnimating()` tells the scene
  it must keep rendering, as `flowIsAnimating()` does for the data flow.

### 4.3 The two views

- **2D view** (`useUI.viewMode === '2d'`): orthographic camera looking straight down, no rotation.
  All visible layers are overlaid in stack order (upper layers on top). Only the active layer shows its
  grid; sheet name tabs are hidden (in AI factory a sign on the stage says the layer in hand instead, §4.9).
- **3D view** (`'3d'`): free camera (perspective by default, `useUI.projection` can switch to orthographic),
  layers stacked in space with their sheets and name tabs, a view cube, presets Top / Front / Side / Iso.
- Switching between them **animates** the camera (tilting up out of the page / flattening back down). The same
  document, selection and tools work in both.

### 4.4 Pointer map (interaction + stage implement; chrome documents it)

| Input | Result |
| --- | --- |
| Click a shape / connector | Select it. Shift-click adds or removes. Over a shape, and over the name written under one, a connector takes the pointer only where it is drawn (within 3 px of its line, as wide as its arrowhead, all of its label) and in front of the shape; anywhere else the press, the double-click and the hover are the shape's. So they are, in both views, on the plate that a name is read on, which is drawn in front of every shape and connector: on its words, line by line, it has the pointer whatever is behind it (`src/scene/names/platePress.ts`). A connector's end is therefore taken from outside the shape, or on the line itself where it is drawn in front of a wall. |
| Drag a shape | Move it (and the rest of the selection) on its layer. In the 3D view with the sheets shown, a thing whose middle comes onto the sheet of another layer of the same floor (layers that stand side by side) joins that layer while it is held, together with the moving shapes of its layer; Cmd or Ctrl keeps it on the layer it was pressed on, and a drag from a later phase on, or of one bar of a Sankey, never crosses (`scene/layerAcross/across.ts` asks `model/layerAcross.ts`, which reckons the sheets without the shapes that move); at rest the status bar says first that this drag would take the selection there, where `besideTakes` (`scene/layerAcross/besideAtRest.ts`) finds that it would, and the foot line of the simple UI says that sentence alone, with the whole line at a rest of the pointer. Snaps to grid and to other shapes' edges / centres with guides. Shift constrains to one axis; in the 3D view Shift and a drag up or down the screen carries the shape, and all that is selected with it, to another layer instead (§4.9), and the two are told apart by where the pointer goes first, 12 px from the press (`alongTheStack` in `scene/layerCarry/carry.ts`). Alt-drag duplicates in the flat view; in the 3D view Alt + drag orbits wherever the press lands (shape, connector or empty space), and there, as in the flat view, holding Alt once the drag is under way turns it into a copy. A drag that copies and is let go where it began makes nothing. Connectors between shapes that move together keep their hand-placed bends. Dragging a zone moves the shapes inside it too (Alt moves the zone alone); a selected zone is dragged by anywhere on its inside, an unselected one by its border or title. On a layer seen edge-on (under about 15 degrees) the shape slides along the layer axis that runs across the screen only, and a toast says so; under about 6 degrees no shape can be added to the layer, and a toast says why. |
| Drag on empty space, Cmd/Ctrl + drag on empty space, right-drag | What the person chose under "Mouse and track pad" in Settings (`pointer/gestures.ts`; kept in the browser, never in a file): one of the three pans, one orbits the 3D view and one selects with a box (Shift adds), and the box is never on the right-drag. The default: a drag on empty space pans, a right-drag orbits, Cmd/Ctrl + drag on empty space selects with a box. In the flat view a gesture that orbits pans. |
| Click a piece of work (AI factory, Select tool) | Follows that piece of work; the press starts no marquee, no move and no pan, and selects nothing. The tile that stands for the work inside a shape selects that shape. With another tool the press is the tool's (§4.20). |
| Double-click a shape or a connector | Opens its options (a text and a note: their words in place). In the simple UI, in Build and on a plain diagram, a shape opens its options all the same, and the one pressed connector opens its label in place, as Enter does there (`edit.name`, §6). |
| Double-click a loop | Picks it and opens the text of the trip under the pointer, to type in place: its arch or its dashed line in the 3D view, either half of its line in the 2D view. On the line of a loop that is already picked, in the 2D view, it lays a point that bends that side instead (see "Drag the line of a picked loop"), where both clicks went down on that line: a double click whose first click went down on another loop, on a shape or on empty ground opens the text. Two clicks on a text of the loop still open that text. |
| Rest the pointer on a loop | With the Select tool, where a click would pick the loop, it is drawn in the hover colour, the cursor is the one over a connector, and the shape that the loop starts from wears a dashed ring in the loop's own colour (`scene/interaction/view/HomeRing.tsx`). The home of a picked loop wears the ring for as long as the loop is picked. Neither is drawn in a picture or while presenting. No loop lights under the small 3D model of a shape, and the light goes when the window loses focus or something comes over the stage at the pointer. |
| Double-click empty space | Drop a rounded box there and start typing. |
| Press while typing a label | Finishes the text and acts as the press it is (select, drag, marquee, double-click to add the next box). |
| Hover a shape (Select tool) | Four connection dots appear on its sides; the south dot of a shape with its name underneath stands below the name, on the sheet, where a connector leaving southward starts. A shape that stands taller than 32 units (`standsTall` in `scene/interaction/dots.ts`: at its catalogue size a database, a queue and a standing figure; a 3D model or any shape made that tall) has the dots of the sides whose walls face the eye on the sheet at the foot of the wall, where a connector leaves it, and the dots of its far sides at its top (`placeDot` in `scene/interaction/view/dotPlacement.ts`); seen from straight above the foot and the top are one place, so the flat view shows no difference. Drag from a dot to another shape to connect them, or onto the frame, the title or the empty ground of a zone to connect to the zone (a shape that stands in the zone comes first; the zone that the dot's own shape stands in counts as empty space); drop on empty space to choose the shape that goes there: the list of shapes opens beside the place with the keyboard in its search, its first row the same shape again, and the shape that is picked lands there, joined by the connector (Esc makes nothing). With Shift held in the 3D view a press on a dot is the shape's own (`dotPointerDown` in `scene/interaction/controller.ts`): seen from the front the dots stand over a shape's whole face, and Shift is how a shape is carried to another layer. The new shape is brought into view; through a lens (3D, perspective) the view slides over the ground for that and keeps its height and angle. |
| Cmd/Ctrl + drag a connection dot | Let go on another shape, or on the frame, the title or the empty ground of a zone, it makes a loop from the first shape to that one and picks it (`scene/interaction/gestures/homeLoop.ts`; the ghost of the drag is `view/HomeLoopDraft.tsx`). A zone that the first shape stands in is empty space to the drag. A release on empty space adds a shape like the first there with the loop to it and opens its name (`addCopyWithLoop` in `scene/interaction/create.ts`), and no loop is made that would overlap another (`homeLoopByHand` in `geometry/homeLoopLayout.ts`); the status line says why. In the 2D view, once the pointer has rested on the shape, the shapes that the new line would cover step aside as a preview (`scene/interaction/roomGlide.ts`, by the one rule `homeLoopRoom` in `geometry/homeLoopRoom.ts`): off the shape, on Esc and with Alt held they are back, and a release keeps the loop and the moves as one undo step; where they cannot step aside the loop is made over them and one sentence says why. In the 3D view the ghost over a shape is what that view draws of the loop (`archedHomeLoop`), and a release that meets no floor of the layer makes nothing and `sayNoSpot` says why. A click on the dot and a plain drag are as without the key. |
| Connect tool | Drag (or click, then click) from one shape to another. Cmd/Ctrl + drag from anywhere on a shape makes a loop to the shape it is let go on, by the gesture of the connection dot; let go on empty space it makes nothing. |
| Shape armed from the rail / a hotkey | A ghost follows the pointer on the active layer; click drops it, opens it for typing and goes back to the Select tool. With Shift held on the click the tool stays armed and the shape does not open for typing (free text and notes do). A shape armed with Shift held on its tile or button, or with `keep` on its spec, stays armed the same way without Shift: every click drops one, until Esc or another tool. Esc cancels. |
| Selected shape handles | Corner / side handles resize (Shift on a corner keeps the proportions; the corners of a picture and of artwork, which has corners only, keep them unless Shift is held); the round knob just outside its north-east corner rotates; in 3D a vertical arrow lifts it off the layer, an upright capsule with an arrowhead up and one down sets its height and the gizmo moves it along one axis. The 3D controls stand beside the shape, never on it, level with its top face: the arrow and the gizmo 24 px outside the corner of its bounds that is furthest left on screen (the south-west one as the 3D view opens; `gizmoStand` in `scene/handles/crowding.ts`), the height's handle at the corner opposite, the one furthest right (`scene/handles/heightStand.ts`). On a touch screen a finger on a handle leaves the camera listening until it drags; a second finger before that is a pinch and the handle lets go. A group picked whole has one frame with four corners: a corner makes every shape of it larger or smaller by one factor about the corner across (Alt: about the middle), all stopping together at the least size of any of them (`resizeTogether` in `scene/handles/resizeMath.ts`). |
| Scroll up and down over the diagram, no key held | What the person chose under "Scrolling on the diagram" in Settings (`pointer/scroll.ts`; kept in the browser under `superglass.scroll`, never in a file), in both views. **Zooms** (the default): zoom about the pointer, whatever the device. **Pans, as on a track pad**: pan, a mouse wheel too. **Mouse zooms, track pad pans**: the stage tells a trackpad from a mouse wheel by the shape of the wheel events (`wheelKind` in `scene/stage/input.ts`, which asks `notchesOf` whether an event is a wheel's notch, at any zoom of the page and on any screen). No field of a wheel event tells a Magic Mouse or a wheel made smooth by its driver from a trackpad, which is why the default zooms. Where a scroll zooms, a sideways one (a tilt wheel, a sideways swipe) pans sideways; `scrollDoes` gives the verdict for one event. |
| Pinch, Cmd/Ctrl + scroll; Shift + scroll | Under every choice a pinch and Cmd/Ctrl + scroll zoom about the pointer, and Shift + scroll pans (a mouse wheel sideways). |
| The Hand tool | Pans, in both views, under every choice (the diagram moves under the hand). |
| Alt + left-drag, middle-drag, Shift + right-drag | 3D: orbit. 2D: pan. |
| Right-click (no drag), or a finger or pen held still | Context menu for what is under the pointer; on the empty stage it has the canvas's own rows (§4.27). Alt+Shift+Enter, Shift+F10 or the keyboard's menu key opens it for what is selected, or for the canvas when nothing is. |
| Drop or paste an image file | Adds it as an image shape. An SVG file becomes an artwork shape (Alt while dropping: a flat picture). An SVG that draw.io saved with its drawing inside, dropped alone with Alt not held or picked in Open diagram, opens as that drawing in a tab of its own (`src/persistence/pictureDrawing.ts`); pasted, or added by an Insert command, it is the artwork shape. A dropped file that no shape is drawn from, up to 32 MB (2 MB where no server is), becomes a file shape that holds it (§4.8). A dropped picture steps aside to the nearest free spot, so it never covers a shape that is already drawn or the name under one. |
| Drag the handle on a selected connector's end | Moves that end: to the middle of a shape (attaches automatically) or to a point on its edge, on another shape or on the same one, and onto a zone in the same way; the zone that the shape at its other end stands in counts as empty space (§4.14). |
| Drag the handle on an end of a picked loop | Moves that end of the loop to another shape or zone: the same loop, in one undo step. Let go anywhere else, the loop stays as it was and a message says why (`src/scene/handles/loopDrags.ts`). |
| Drag the line of a picked loop, or a dot on it (2D view) | A press on the line that travels lays a point where the line was grabbed, and the point follows the pointer: that side bends softly through it. At rest over the line the cursor is the four-way arrow of a move wherever a pull would lay a point. Each point wears a solid round dot: drag it to move the point, which stops short of its neighbours and of the two ends of its side. Within 6 px of the line that the side takes without it the point is given back, and a hollow handle says "Let go to remove it"; with Cmd/Ctrl held nothing is given back. Two clicks on the line lay a point with the line where it lay; two clicks on a dot take its point off. A side holds six points, and says so where a seventh is asked for. Each is one undo step, and Esc during a drag puts all back (`scene/handles/loopPoints.ts`). The point that was last clicked, dragged or laid is in hand: its dot is larger, wears a ring and says "Delete removes it". Delete or Backspace then takes that point off and not the loop, and the nearest point that is left is in hand; the arrow keys move it one step of a nudge the way they point, with Shift five; Esc lets it go and leaves the loop picked. With the loop picked, Tab takes its first point in hand and goes on from point to point, along the way out and then the way back, and Shift+Tab goes back. "Add a point to the loop", in the list of commands and as the row "Add a point" of the menu of a loop, lays a point without the pointer and leaves it in hand. |
| Drag a square beside a picked loop (2D view) | Makes the loop thinner (towards its middle) or rounder (away from it), from two lines 24 apart to a full circle; a plate says the width and stands clear of the lines of the loops and of the bars where it has room (`src/scene/handles/loopPlate.ts`). Esc puts it back, a drag is one undo step, a double click gives the plain width again (`src/scene/handles/loopWidth.ts`). |
| Click or drag, while presenting | Changes nothing in the drawing: the press moves nothing, selects nothing and draws no box (`src/commands/presentPointer.ts`). A right-click goes to the next slide, and the menu comes back when presenting ends. |

**Ghost lines, the connectors.** A connector with one end shown has a pointer target of the second rank
(`second` of `EdgeHit`: 4 px either side, and it answers a ray only where no whole connector is within reach,
its miss counted from 2 in the one arena) over the stretch from its shown end to its head in flight
(`EdgeLayout.reach`). It is never `ui.hoveredEdgeId`: `src/scene/edges/halfShownPointer.ts` says which one the
pointer is on (`pointedHalfShown()`: only while no shape has the pointer, the Select tool is in hand and
nothing is dragged); it then wears the pointer's colour and the canvas says "pointer". Its press is taken with
`interaction.takePress`, and the click calls `showShape` of `src/ui/neighbours/shows.ts`. It has no target
while presenting or while a picture is made. Whole and half-shown a connector has two targets (the key by its
rank in `src/scene/edges/EdgeMesh.tsx`), and a target of the second rank asks the scene to look again where
the pointer rests when it comes and when it goes (`refreshHoverSoon` of `src/scene/handles/hover.ts`).

**Ghost lines, the connectors that leave a diagram inside.** With the diagram inside a shape open, in Basic
and in AI factory alike, a connector of the diagram ABOVE that comes through that shape and has a shape inside
(the one its end says, else the one the app chooses) is drawn from that shape toward its place at the rim by
the very same rule: `src/scene/edges/leavesInside.ts` (pure) makes, for each such rim arrow, a stand-in
connector that is never in the document (the look, the routing and the kind of the connector above; both ends
at the shape inside; an id no connector has, `leavingId`) and its route to the outer end of the arrow's place,
under its plate (`routeToPoint`), and `EdgesView` draws it as the third part of its one array, after every
connector of the diagram, through `EdgeMesh` with `half` and no target. No line of `shownStretch`, `layoutEdge`
or `EdgeMesh` is its own. While the app chooses its shape the line runs toward its plate at the rim: it leaves
its shape on the side that faces the rim, at the place the rim ties its arrow to, and several whose ties fall
together leave side by side. Once a person has said the shape, the arrow stands at that shape: a line straight
out of the side it is on, 160 units long as it is routed and gone half way (`SAID_REACH`). It leaves the shape
where the person put its end on the outline (`EdgeEnd.insideAt`); where they put it nowhere, on the side that
faces its place at the rim, or on the first free side where a connector of the diagram ends or begins there
(`sideOf`). It is no longer than the room it has: it stops 10 units short of the first shape that stands in
its way and is drawn for 24 units at the least (`roomOutOf`, `SAID_CLEAR`, `SAID_LEAST`). Its name's plate
stands at its line (`nameAt` of `src/scene/inside/rimLayout.ts`) and lies on no shape and on no connector's
arrowhead: where it would, it steps off (`clearOfShapes`, `inTheWay`). An arrow whose end is carried is drawn
where it would be let go. Where it is drawn it is the ONE arrow of its connector: the rim draws no arrow and
no line of its own for it (`leavesFading`), only the plate. It is drawn as faint as a connector that is out of
focus (`DIMMED_OPACITY` of `src/scene/edges/look.ts`), line and heads, and in the 3D view a little stronger
(`GHOST_IN_3D`), so that it is found on its sheet. Its press is the rim's, not the layers': what is
drawn of it (`leavingReach`, the layout's own `reach`) is laid among the rim's lines as the arrow's line to its
shape (`tieEntries` of `src/scene/inside/rimReach.ts`), so it answers in front of every shape and connector,
says the arrow's sentence, and a press without travel leaves by `goOutside`. Of several lines of the rim within
the pointer's reach the nearest answers, an arrow's own shaft among them, and of those as near (half a pixel)
the one that has come the shortest way from its own shape: lines that run together each answer on their own
stretch, and a stretch they share is the one's that joined it nearest its shape (`lineUnder` of
`rimLayout.ts`; every entry says how far `along` its line it begins). A fading line's first 6 px on the page
at its own shape are the shape's (`SHAPE_KEEPS`): they are laid as entries that are `kept`, seen and answering
nothing, so on them neither the line nor a neighbour within reach answers, the canvas says no going, and a
press is the shape's or the stage's. What the canvas says, what lights and
where a press goes are of one arrow, because the pointing and the press ask one function (`rimAt`: a plate,
which stands over every line, else that line). The rim points and speaks only
where it has the press (`rimPoints` of `rimPointing.ts`): a connection dot or a handle of a shape that stands
on the line has the press there, as every handle has before a rim's line, and the canvas says nothing of the
line under it. When the view has come to rest after it moved under a pointer at rest (a zoom, a turn), the rim
has the scene look once where the pointer is, as a press would go down there (`viewNow` and `moveToLookAt` of
`rimRest.ts`: a wheel and a click are heard in whole pixels, the pointer in parts of one). So it does whenever
a button rises or a press is cancelled over the stage, whatever the drag was (`restsOnStage`: the pointer rests
where no button is held and the canvas is the page's topmost thing), when the canvas hears the pointer come over
it with no button held, and in the frame after a key rises where it knows the pointer's place. It is drawn while someone
presents, with no press, and not while a picture is made, and the drawn exports do not hold it.

**Ghost lines, the line's material** (`src/scene/edges/lineMaterial.ts`). Under the ramp every fragment at a
bend is drawn once: a piece asks what the piece before it makes of the fragment (`edgeNotOurs`), along one
line of sight with a lens and without; `setRamp(material, null)` gives the dots' define again, last, so that a
dotted line that is whole again shares every dotted line's program.

**A connector drawn as two lines** (`src/scene/edges/look.ts`, `src/scene/edges/lineMaterial.ts`). A connector
that means trust (`meaningOf` of `src/model/lineMeaning.ts`) is one line as wide as a pair, whose middle the
material leaves out under a define of its own (`setTwoLines`): no object, geometry or material more. Each piece
is told where the piece before it began and where the piece after it ends, and draws only the fragments that
are its own (`edgeTwoOurs`), so the gap stays open round a bend. `src/model/lineAtRest.ts` holds the numbers
of the pair in the drawing: `twoLines` answers whether a connector is a pair and how wide, to the stage through
look.ts, and `widthInLane` answers a cable how much room a strand takes. The table `TWO_LINES` of look.ts adds
the numbers of the screen: `twoLinesNow` keeps the pair at a width on the screen that reads as two and makes it
one line when zoomed far out. A saved SVG, and the PDF made of it, write the pair as two paths by the same
`twoLines` (`FlatConnector.pair`, `pairOfLines` of `src/export/flat/connectors.ts`); a slide lays it as two
line objects by the same measures (`addConnector` of `src/export/flat/pptxConnectors.ts` asks `pairLine`,
`pairMeasure` and `pairOfLines`), with each arrowhead or dot on a short line of its own; the 3D model file
draws two thin tubes with the one line end (`pairTubes` of `src/export/glb.ts`, `src/export/pairInSpace.ts`).

### 4.5 Simulation (`src/sim/`, flow module)

- **The data flow belongs to the Basic interface** (`useUI.appMode === 'basic'`). In AI factory the data flow
  stands down (`flowStandsDown()` in `runtime.ts`): the scene mounts nothing of it (`PacketsView`), so no
  packet and no counter is drawn and no frame steps the engine; the flow bar is not mounted (the playback bar
  of a scenario stands in its place); a live event lights the drawing and sends no packet (`liveFeed.ts`,
  below); and the `flow.*` commands are disabled, all but `flow.liveFeed` (`onlyIn('basic', …)` in
  `src/commands/defs/flow.ts`), their keys Space, Shift+P, E, . and , running the playback of a scenario instead
  (`run.*`, section 6).
  Leaving Basic pauses the run and keeps it: it is back in Basic as it was paused. Packets, packet counters
  and the flow bar are Basic's alone.
- `engine.ts`: `FlowEngine` (pure, deterministic, seeded; no three.js, no React): `setTopology(t)`, `step(dt)`,
  `stepLive(dt)` (only injected packets move: what runs while paused), `reset()`, `inject(nodeId, count?)`,
  `injectOnEdge(edgeId, opts?)`, `snapshot()` / `restore(snapshot)` (a run set aside and put back exactly),
  `packets` (each has `edgeId`, `t` 0..1, `color`, `size`), `stats` (`time`, `emitted`, `delivered`, `inFlight`,
  `free`, `throughput`, `dropped`, `looped`, `refused`, `perNode`).
- How a trip ends: a packet is delivered at a sink, at a shape with no way out, back at the shape that sent it,
  or, where no sink or dead end can be reached any more, at the first shape it comes back to (after going home
  the way it came when connectors lead back). `MAX_HOPS` (64, or four per shape on large diagrams) only retires
  what a loop with a way out never lets go; those are counted in `stats.looped`.
- `topology.ts`: `buildTopology(doc, routes)` from visible, flow-enabled edges; node roles resolved (`'auto'` → source
  when it has no inbound flow edge, sink when it has no outbound one).
- `simStore.ts`: `useSim` → `{ playing, stats, play(), pause(), toggle(), stop(), burst(nodeIds?) }`,
  `flowEngine` (singleton), `prerollFlow(seconds)` and `snapshotFlow()` / `restoreFlow(snapshot)` (an exporter
  plays a paused run on for a clip and puts it back). `useSim.stats` is the engine's `stats` plus `moving`,
  `unseen` (packets where nothing is drawn: a layer out of focus or not revealed) and `atLimit` (the packet
  limit is holding traffic back; it holds steady for a few seconds after the limit last did, so the readout
  does not blink). The global speed multiplier is `doc.settings.sim.speed`.
- `pulse.ts`: `nodePulse(id)`, `flowIsAnimating()`.
- `liveFeed.ts`: `connectLiveFeed(url)`, `disconnectLiveFeed()` and `emitFlowEvent(event)`; `simStore.ts` puts
  them on `window.superglass.flow` (`flowApi`; `handle.ts` names the handle and lays it as one object under every
  word that `src/name.mjs` reads), so that a page or script can drive packets from real events.
  What an event does depends on the interface. In Basic it travels the diagram as packets. While AI
  factory is up the connection is kept and an event lights the drawing: the shapes it names pulse and the
  connector between them glows (`liveStir` in `src/factory/stage.ts`); no packet is made, no work is drawn,
  and the event counts as shown. An event names the same shapes and the same connector in both interfaces and
  is refused for the same reasons (`lastIgnored` says why the last one was). In AI factory
  `superglass.flow.play()` and `.burst()` do nothing and say that data flow is part of the Basic interface
  (`BASIC_ONLY` in `simStore.ts`); `pause`, `stop`, `connect`, `disconnect` and `status` work in both interfaces.
  The command `flow.liveFeed` runs in both interfaces (`useSim.toggleLiveFeed()`): in Basic it opens the
  popover of the flow bar; where the data flow stands down there is no flow bar, so it turns the connection
  itself over (`turnLiveFeedOver` in `simStore.ts`): on at the address this browser used last, off again at
  the next run, and each run says which in a toast ("Live feed on, at …", `liveFeedOnWords`; "Live feed
  off.") and takes down what the feed said before, so the last thing said is the state the feed is in. An
  address is typed in Basic.
- The simulation advances **only** in a `useFrame` callback using the frame `delta` (capped at 0.1 s).

### 4.6 Export (`src/export/`)

```ts
// index.ts (export-3d)
type ExportFormat = 'png' | 'jpeg' | 'webp' | 'svg' | 'pdf' | 'pptx' | 'mp4' | 'webm' | 'gif' | 'glb' | 'json' | 'md'
exportDiagram(format, options?, onProgress?): Promise<{ blob: Blob; filename: string }>
quickExport(format): Promise<void>            // export with defaults, download, toast
copyImageToClipboard(of?): Promise<void>      // 'view' (default), or 'selection': the selected shapes alone, see-through
// capture.ts / image.ts (export-3d)
captureImage(opts?): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }>
// svg.ts / pptx.ts / pdf.ts (export-2d): pure functions of the document, usable in Node tests
renderSvg(doc, opts?): { svg: string; width: number; height: number }
buildPptx(doc, opts): Promise<Blob>           // opts.heroImage?: { dataUrl, width, height, view? }
buildPdf(doc, opts): Promise<Blob>            // opts.heroImage?: { dataUrl, width, height, view? }
```

The flat exports (`src/export/flat/*`, shared by SVG, PDF and PowerPoint):

- `renderSvg`, `buildPdf` and `buildPptx` take `shownNodeIds?: readonly ID[] | null` (show only, §4.17; null,
  absent or empty = every shape; in PDF and PowerPoint it applies to the open diagram only). export-3d passes
  it. `heroImage.view?: '2d' | '3d'` names the opening picture by the view it shows.
- **Image shapes** are exported as the stage shows them (fitted, never stretched, as artwork is in §4.13): the
  slab is a card in the shape's fill under the picture, and the picture is whole, at its own proportions,
  inside `topFaceInset(size) + 0.6`, centred. `FlatImage` carries the fitted box and `fitted: boolean`; the
  picture's size is read from the header of its data URL (`flat/pictureSize.ts`: PNG, JPEG, GIF, WebP, BMP,
  SVG), since the flat builder is synchronous. A see-through image shape fades its card and its picture each
  on its own, in the SVG too (an `opacity` on the card's path and on the `<image>`, no group round the two),
  so the card shows through the picture as on the stage, in the PDF and in a deck.
- **Cylinder and standing figure stay upright** however the shape is turned (`standsUpright(kind)` in
  `flat/build.ts`): `FlatShape.rotation` is 0 for them, and their name lies level like every other name: on
  the body of the can as it is drawn, under the figure. The upright symbol is drawn in the bounds of the
  turned footprint, where the stage shows the shape (a 240 × 100 can turned a quarter turn is a can 100 wide
  and 240 deep): for such a shape `FlatShape.width` / `height` are that room (`drawnSize`), and connectors
  are cut at that symbol.
- **Pages of a paged export are planned in one place**, `flat/pages.ts` (`planPages`, `planSection`,
  `backPage`), for the deck and the PDF alike: one page when the diagram's usual names come out at 6 pt or
  within a fifth of it; otherwise the whole diagram first (the overview) and then its parts ("<title> (part 1
  of n)", `flat/parts.ts`), all at one scale; names never set larger than 14 pt (a two-shape diagram is not
  blown up to fill the page); a layer's page has the frame and the scale of the diagram's page where the
  diagram is one page, and is planned by itself (framed on the layer, in parts when it needs them) where the
  diagram is shown in parts.
  `MIN_NAME_POINTS` and `MAX_NAME_POINTS` live there. A cell of one or two shapes is no part of
  its own (`joinSmallCells` in `flat/parts.ts`): it joins the nearest cell it can still be read with at 6 pt,
  or, when no neighbour allows that, within the tolerance of a fifth that keeps a whole diagram on one page
  (down to 5 pt: `planPages` passes `WHOLE_TOLERANCE` to `readableParts(flat, room, minScale, tolerance)`).
  The parts are then all drawn at the scale of that joint part, and a deck holds those names at 6 pt.
- On a part's page, what belongs to that part alone is drawn whole while the part can still be read with it: a
  connector between two of the part's shapes (however far its route swings out) and a zone that holds shapes
  of that part only. A connector that leaves for another part stops at the frame; it has its head only on a
  page that draws what the head points at, and its label is always on one of its stretches.
- "Back" leads to the page of the parent that shows the shape the diagram is inside of (the right part, when
  the parent is shown in parts), not to the overview. On a slide, a name set a little smaller than the
  diagram's usual names is held at 6 pt where it is (`nameGrowth` in `flat/pptxSlide.ts`); names shrunk to stay
  on their shapes are not (`FlatLabel.shrunk`). Connector labels are never set under 6 pt on a slide.
- **Ghost lines, the exports.** `buildFlatDiagram` includes a connector with exactly one end on an included
  layer as the stretch that fades from the shape that is drawn, and no such connector where the layers to draw were
  asked for (`FlatOptions.layerIds`): `fadingFrom` of `src/export/flat/halfShown.ts`
  (pure; the rule is `shownStretch` with `flat`) lays it as up to eight `pieces`, each a `FlatConnector` of
  one strength, and one more for the head in flight (`HEAD_IN_FLIGHT` of
  `src/geometry/shownStretch.ts`); `connectorSvg` and `addConnector` draw the pieces in its place, through
  `piecesOf` of `halfShown.ts`, which reads each piece through the connector as it stands; it lies with its
  shown end's layer, is `crossLayer`, and the page grows for it (`connectorBox`).
- **Upright connectors, the exports.** A connector between two shapes on two layers that leaves no line seen from
  above (it runs straight up or down, or its line lies under both shapes) is laid by `buildFlatDiagram` as a short
  line at the upper shape that ends at the name of the other shape's layer (`uprightMark` of
  `src/export/flat/build.ts`). `FlatConnector.upright` says so; every exporter draws it as any connector with its
  label. The pages of single layers leave it out with every connector between two layers, and the small pictures
  of diagrams leave it out.
- **Loops, the exports.** `buildFlatDiagram` asks `flatHomeLoops` of `src/export/flat/homeLoops.ts` for the loops of
  the page: it asks `layoutHomeLoops` with the shapes that the page draws and, for each loop that is laid and has
  something to draw, `drawnHomeLoop` of `src/scene/homeLoops/drawn.ts` with the page's colour, the function that the
  2D view asks. A loop is a `FlatHomeLoop` in `FlatLayer.homeLoops` of its home's layer: the stretches of its line,
  the tip and the direction of each arrowhead, its colour and its width; the bounds take its box in (`homeLoopBox`).
  A text that the loop says is a `FlatLabel` in `FlatHomeLoop.labels`, made by the page's maker of the label of a
  line (`lineLabel` of `build.ts`) at the place that `homeLoopTextsDrawn` gives for its plate, the rule of the
  stage: before the arrowhead of its trip. The SVG and the deck draw it as a connector's label, the PDF checks its
  letters with the other words, and a part of a page keeps the texts whose place lies in it.
  `homeLoopSvg` of `src/export/svg.ts` and `addHomeLoop` of `src/export/flat/pptxConnectors.ts` draw it over the
  zones and under the connectors of its layer, the PDF draws the SVG, and a part of a large diagram cuts it at its
  frame (`homeLoopInPart` of `parts.ts`).

Exports in the AI factory interface (§4.20):

- **A picture and a clip show what the stage shows**, because a run is drawn in the scene: the work at the
  playhead, what the shapes show, the callouts and the caption, and shapes and connectors that have stepped
  back as faint as they are on the stage. `ExportOptions` has `run?: boolean` (`false` leaves the run out of
  pictures, of the picture that opens a PDF or a deck, and of clips) and `scenarioName?: boolean` (the
  scenario's name after the diagram's in the file name; by default in a clip that records the playback
  only). `motion` has `playback?: 'steps' | 'time' | 'still' | 'story'` (default: as the playback on the stage
  moves; `'story'`: the story of the scenario in hand, told by the Story view whichever view is open),
  `from?: 'start' | 'playhead'` and `speed?` (one of the playback's speeds). In Basic none of these is read.
- **A clip that records the playback is as long as the playback takes**; `duration` is not read for it. A
  clip of the steps or of the run in time is two minutes at most, so a speed at which the stretch would take
  longer is raised to the next that fits, and it never has more than 3,600 frames, so the rate gives way in a
  long one (`playbackRate` in `src/export/video.ts`); the dialog says both. A story's clip
  (`playback: 'story'`) is never sped up: as MP4 or WebM it may take ten minutes and 18,000 frames, as a GIF
  one minute (`STORY_LIMITS`); one that takes longer is refused in a sentence that says to choose a range of its
  steps (`storyTooLong`). A clip of a story that goes inside a shape waits for the
  stage to get there and cuts from one diagram to the other between two steps; afterwards the stage shows
  the diagram it showed and the camera stands where it stood. A clip made in AI factory does not drive
  Basic's data flow (`directFlow` stands down with `flowStandsDown()`). In a clip that goes step by step, the
  frame a step begins in is drawn again once what the step changed is committed (`stepArrivals` in
  `src/export/video.ts`: the parts it brings in or takes off, its plates, its words), so a part is in the clip
  from the first frame of its step.
- **The flat pages and the 3D model are the document.** SVG, PDF, PowerPoint and GLB are made from the
  document, not from the scene: they show nothing of a run (no work, no badge, no callout, no caption) and
  nothing of what is lit, every shape at full strength, as they know nothing of a layer that is out of focus
  or faded by the dive.
- **What to export.** In AI factory the export dialog has one switch at its
  top, "What to export": `ExportOptions.what` is an `ExportWhat` (`'diagram' | 'story' | 'results' | 'trace' |
  'factory' | 'bottleneck' | 'movie'`), and `EXPORT_WHAT` in `src/export/index.ts` is the one table of what each is
  called and which formats it has, in the order they are offered (`exportsAs(what, format)` asks it; Markdown,
  `'md'`, is a format of the story, the results, the trace, the factory and the bottleneck). In Basic it is
  always the diagram: the dialog
  draws the switch only in AI factory, and lists the diagram's formats (`FORMAT_GROUPS` in
  `src/export/dialog/formats.ts`), which have no Markdown. Under the diagram's formats stands one row that is
  no format, Embed in HTML (`src/export/dialog/embed`): in hand, the dialog shows the block that puts the open
  document into a page of a person's own, made by `src/embed/block`, and its buttons copy it; two fields
  set the options of the block, the view that it opens in and its height (`embedFields.ts`). The command
  `file.embed` of the list of commands takes that row in hand before it opens the dialog, which then opens
  on the diagram whatever the view. Otherwise the dialog
  opens on the entry of the view that is open (`entryOnOpen` in `src/export/dialog/settings.ts`: Build the
  diagram, Story the story, Simulate the results, Observe the trace, Bottleneck the bottleneck, Movie the
  movie where the document has one, Phases the diagram; a view that was added has none and opens on the
  diagram). Export makes the formats that are ticked in the list: `formatsToExport` in
  `src/export/dialog/settings.ts` answers which, in the order of the list with the clips last, and several
  are one run, one format at a time (`saveExports` in `src/export/index.ts`; one format is a run of one;
  `runEndSaid` in `src/export/runEnd.ts` makes everything that is said at the end of a run from what became
  of each format, and the run, `useExportRun`, says which format of how many is being made). While the
  dialog stays open each entry of the switch keeps its own ticks (`lastTicked` in the same file): `ticksOnOpen`
  answers the ticks an entry is come to with, the ones it was left with, else the format in hand alone. A
  dialog that opens anew keeps none of them.
  The other choices of the dialog (the entry, the format in hand of each entry, the background and the options
  of each kind of format) are kept in this browser by `src/export/dialog/kept.ts` under the key
  `superglass.export`: taken when the dialog first opens in a page, each field through its own list or bound,
  and written when one changes.
  A story's board and the texts are made from the engine with
  no stage (`storyBoard(steps?)` and `exportText(what, steps?)` in `src/export/index.ts`). A story as slides
  and as pages is a picture of the stage for each step (`captureStory` in `src/export/story/capture.ts`,
  `buildStoryPptx` and `buildStoryPdf` in `src/export/story/slides.ts`). In the PDF the words are text in the
  label font; where a line has characters that font lacks, the words that have them go in as pictures drawn
  by the browser and the rest of the line stays text (`drawLine` in `src/export/pdf.ts`). A deck cannot carry
  its font: its lines are broken for the label font with 6% to spare, 12% in bold (`ROOM` and `ROOM_BOLD` in
  `src/export/story/slides.ts`), and set in Arial Narrow, or in the font that the option `fontFace` names;
  a title that was measured on one line stays on one
  line where a program sets a wider font (its box does not wrap and is sized to its text). The quick exports
  (`file.export.<format>`, section 6) have no Markdown, and an entry asked for in a format it does not have
  is refused in one sentence that names the ones it has (`notExportedAs`).
- **What is staged is put back.** A story's clip, slides and pages and a picture or a clip of the results need
  the story or the results on the stage, from whichever view the export is asked. `stageFor(what)` in
  `src/export/story/capture.ts` puts them there and answers with the way back, which puts everything back as
  it was found: the view first, then the part, the what-if, the playback, what was shown, the open diagram
  and the camera. It waits its turn behind a picture that is still being taken (the dialog's preview) and
  reads how the stage stands only after that; a clip calls `stageInTurn` beside it. Before the way back gives
  `useUI.exporting` back it waits for the stage to have the size it was found with and for two frames of it
  (`whenStageHasItsSize`): the rig keeps its picture through a change of size only in a capture, and a step
  that the playback first saw once the capture is over would be a step that begins. The results of a part
  that was never played are shown at the end of the run; a playhead a person has moved is left where it is.
- **What a file is called** (`entryBaseName` in `src/export/index.ts`, pure). The story is named after the
  diagram and the scenario, and one of a range of its steps (`ExportOptions.steps`) says the range after
  them, so that the ranges a long story is exported in are files of their own; the results, the trace and the
  bottleneck after the diagram and the scenario with what they are; a movie's film after the diagram and the movie,
  with the word "movie" unless the movie's name ends in it; the factory as text after the document.

### 4.7 Persistence and samples

- `model/validate.ts`: `parseDocument(input: unknown): { doc; warnings; repairs }` (repairs what it can; throws
  a `DocumentError` when it is not a Superglass document: its `message` names the exact reason, for a terminal or
  a log, and its `kind` (`'empty'`, `'not-json'`, `'damaged'`, `'not-a-diagram'`, `'newer'`, `'outdated'`,
  `'too-large'`, `'unreadable'`) lets the app word its own toast) and `serializeDocument(doc): string`.
- `persistence/index.ts`: `initPersistence(page?)` (sync; picks `?sample=<id>`, else the diagram this tab had open
  before a reload, else the autosave, else a blank diagram where the page starts empty, else
  `loadSample(FIRST_RUN_SAMPLE)`. A page starts empty where the simple UI is this browser's own interface, no
  drawing came back and the address carries at most `shell=lean`, `mode` and `agent=native`: the rule is
  `persistence/startsEmpty.ts`, and `app/boot.ts` hands the page's two facts), `saveToFile()`, `saveAs()`,
  `openFromFile(file?)`, `openFromText(json)`, `startNewDocument()` (on the Paper background when the
  interface theme is light), `recentDiagrams()` / `openRecent(id)` / `reopenPrevious()` (the diagram that is
  replaced is always kept; nothing asks "are you sure?"), `downloadSetAside()`, `downloadRepairs()`, and
  `useKeeping` (`status.ts`: where the diagram on the stage is kept, the file it was saved to, the recent
  diagrams, what was repaired). The browser's own "Leave site?" is asked only while leaving would lose work
  (changes in no file and a browser copy that is missing or incomplete). A page opened with `?tutorial=<x>`
  (and no `?doc=`) is a practice session, before everything else the address or the browser holds
  (`persistence/practice.ts`: `practiceAsked()`, `inPractice()`, `putPractice`; §4.22).
- `samples/index.ts`: `SAMPLES: SampleInfo[]`, `loadSample(id, theme?)`, `FIRST_RUN_SAMPLE`
  (`agent-platform-2027`, the reference drawing "Agent platform 2027": what a browser that has never run the
  app opens, in AI factory, in Build). `SampleInfo.factory` marks an example that is an AI factory.
  `SampleInfo.opens?: { mode: '2d' | '3d'; view?: string }` says how an example opens: the app's own start is
  the flat view, so an example that is meant to be seen in 3D says so, and may name the saved view whose pose
  the camera takes (the reference: 3D, "Overview"). `showOpeningView(id)` in `samples/browser/open.ts` honours
  it in two places: `openSample` calls it, and at a first run on the example `app/boot.ts` does, unless the address has
  `?mode=` or names a workspace diagram (`?doc=`). An example opened by its link (`?sample=`) is not shown that
  way. An entry may say `opens.flatTopRoom` and no view mode: the px that the example keeps free at the top of
  the stage when its card opens it in the flat view, where the fit of the stage keeps the strip of the bars free
  (`flatStartPart` in `samples/browser/flatStartPart.ts` answers the part of the stage that the drawing is fitted
  into), and an example opened by its link is not shown that way either.
  An example that says how it opens changes the view mode: so `open.ts` says which view mode the
  diagram it replaced was left in (`rememberLeftIn` of `src/ui/canvas/takesTheStage.ts`, the one listener for
  a drawing that takes the stage, which remembers it for this page only: §4.27), and that diagram comes back in
  the view mode it was left in (File, "Reopen previous diagram"). The ids `?sample=` takes: the AI factories
  `agent-platform-2027`, `ticket-to-pull-request`, `review-bottleneck`, `emails-filtered`, `alarm-at-night`,
  `agentcore-on-aws` and `ticket-in-three-phases` (and, on one grid, `built-the-old-way` and
  `built-the-fast-lane`: `docs/how-superglass-is-built.md`);
  `workflow-3d`, `dev-workflow`, `factory-pack`, `ai-software-factory`, `abstract-one-station`,
  `abstract-factory`, `open-factory-ticket-line` and `open-factory-page-line` (the four examples of the tab "Factory specs"), `whiteboard-workflow`, `layered-system`, `bike-share-at-night`, `event-pipeline`, `when-an-event-fails`, `recordings-to-tables`, `apps-to-warehouse`,
  `release-in-steps`, `threats-and-fixes`, `threats-in-layers`, `c4-three-levels`, `c4-deployment`,
  `c4-in-layers`, `one-server-to-two-regions`, `moving-to-the-cloud` and `stations-on-the-network`; `five-loops`, `inner-loop`, `failed-run`, `review-by-risk` and `from-production`, the five examples of the tab "Loop engineering";
  `line-to-finish` ("A line to finish", a drawing with three things left to fix on purpose, which ships with no
  scenario of its own); and for tests and screenshots `tiny`, `kitchen`, `art-test`, `loops`,
  `loops-nested`, `loops-play` and `loops-through` (the examples browser leaves those seven out). The examples browser shows its
  cards in tabs (`tabsOf` in
  `samples/browser/catalog.ts`): "Start here", with the first example of each category that says `startHere`
  and "Blank diagram", then a tab for each category of `samples/categories.ts` that an example names
  (`SampleInfo.category`).
- **Runs and the AI factory part of a document** (`model/validate.ts`, persistence). `FACTORY_LIMITS` and
  `isOutcomeName(name)` are for whoever edits what a shape or a connector does in a run, as `LIMITS` is for the
  rest: what a file is held to is what every editor keeps to, or what a person made comes back "repaired"
  after a reload. Among the limits: `whatIfs` 24, `whatIfChanges` 40, `whatIfName` 60, `startLabel` 80 and
  `shows` 200. A run has a file
  of its own: `parseRun(input): FactoryRun` (throws a `RunError`, whose `kind` is `'empty'`, `'not-json'`,
  `'not-a-run'`, `'newer'`, `'too-large'`, `'unsound'` or `'unreadable'`), `serializeRun(run): string`,
  `RUN_FORMAT`, `RUN_VERSION`, `RUN_LIMITS` (`text`: how large a run file may be, where a diagram has
  `LIMITS.text`). `parseRun` opens a record as it was written or not at all: it refuses one whose moments are
  past a year (`FACTORY_LIMITS.seconds`) or past its own end, whose spans share an id, whose items do not
  follow from each other, or whose totals do not count its items, which is also why a run that is still
  being worked out cannot be saved. In `persistence/index.ts`: `saveRunToFile(run): Promise<boolean>` (true
  when the run is in a file; it shows its own toasts, and refuses to write a run that would not open again),
  `openRunFromFile(file?): Promise<FactoryRun | null>` (a toast only when the file is refused) and
  `RUN_FILE_EXTENSION` (`.superglass-run.json`). `startNewDocument()` also goes to the Build view.
- **Diagrams in tabs** (`src/docTabs`, pure; `src/ui/docTabs`). Several diagrams are open at once, each in a
  tab of the strip under the top bar, in the simple UI under its top line; the strip stands with one diagram
  open too (`Strip.tsx`). A tab that is not in front shows how many flags the page keeps for its drawing, a
  red number after its name (`FlagPlate.tsx`), read from `src/store/flags.ts` by the drawing's id
  (`flagCount`). One rule says where an opening lands, and it never costs changes and never asks
  (`src/docTabs/landing.ts`): a diagram that is opened takes the tab in front unless that one has changes that
  are not saved, and a diagram of the person's own (a file, a recent diagram, a pasted or a dropped one) gets a
  tab of its own unless the one in front is blank. The browser remembers which diagrams were open, in their
  order, and which was in front (`superglass.docTabs`; `src/ui/docTabs/remembered.ts` over the pure
  `src/docTabs/remembered.ts`), for the browser's tab and for the browser, so a page that is loaded anew, or
  opened again after the browser was closed, begins with them. The diagram in front comes back as the app's
  start brings it (`whenStarted` of `src/persistence/startup.ts` tells the tabs). Every other tab of the
  browser's own is read from the copy the list of recent diagrams keeps of it, with its changes and without
  its Undo steps, its camera and its selection. A tab of a workspace diagram is remembered by the id the
  workspace knows the diagram by, and the workspace is asked for it as the page begins (`readWorkspaceDiagrams`
  of `src/remote/sync.ts`): its tab stands at the place it had when the answer has come, with the diagram as
  the workspace has it. A tab whose diagram is gone or cannot be had is left out, and one message says so when
  every answer has come. A diagram that an agent makes in the workspace while the app is open gets a tab at the
  end of the strip, behind the one in front (`src/ui/docTabs/made.ts`, told by the news `made` of the event
  streams). At most four such tabs stand that nobody has visited or closed, and the last free place of the
  strip is never taken. The page tells the server which workspace diagrams stand in its tabs behind the one in
  front (`workspaceBehind` of `src/ui/docTabs/behind.ts`, sent by `sayTabsBehind` of `src/remote/sync.ts`):
  when that changes and when a stream of its own says hello, and the server counts them as `behind` in the
  view of each. An example opened by its link and a tutorial's practice are not told of, and nothing
  stands again there. A right click on a tab, or the menu key with the keyboard on it, opens the tab's menu
  (`tabMenu.ts`). "Duplicate tab" copies the whole document of a tab under a new id before anything keeps it
  (`duplicateOf` of `src/docTabs/duplicate.ts`), opens the copy by the same road as every opening that asks for
  a tab, and, for a workspace diagram, saves it with the one request that makes a workspace diagram
  (`saveToWorkspace`). "Close other tabs" and "Close tabs to the right" close tab by tab on the one road that
  closes a tab (`closeOne` of `openTabs.ts`) and say one message for the press. A pinned tab (`Tab.pinned`)
  stands before every tab that is not, narrow and with no cross, and is passed by where several close; the pins
  are remembered with the open tabs of this browser, and no drawing, file or address holds one. A double click
  on a tab turns its name into the field of "Rename diagram", in that tab: `useUI.renamingDocument` says where
  the field stands, at the top of the window or in the tab in front, and the name is kept by `renameDocument`,
  as from every other door.

The look of a whole drawing (`src/look/palette.ts`) writes ordinary colours into every diagram. What a look takes
that its tables cannot give back is kept beside the value, in the style of the shape or connector, under the name
of the value with `Drawn` after it (`src/model/drawn.ts`); `src/look/kept.ts` maps the rest to the settings
`palette` and `paletteOver`. One store step (`setDrawingLook`) and the handler of `setSettings` lay it and tell
`handWins` what the look wrote; one function (`handWins`, `src/look/hand.ts`) takes a kept value away when
anything else changes the value beside it, and a shape that becomes another sort of shape goes out of the look
and into it again (`shapeOutOfLook`, `shapeIntoLook`). Whatever makes a new shape hands it to `joinsLook`
(`src/look/joins.ts`), which lays it into the look of its drawing; a copy stays as its original, and an inserted
block passes `blockTurned` there as a pasted copy passes `copyTurned`. Nothing draws
from the settings or from what is kept.

### 4.8 Clipboard and images (commands module)

- Copy / cut / paste run from the browser's native `copy` / `cut` / `paste` events (no permission prompt, works
  across tabs). The commands `edit.copy|cut|paste` exist for menus and the palette and are registered with
  `passthrough: true` so the hotkey dispatcher leaves ⌘C / ⌘X / ⌘V to the browser.
- A loop goes with its two shapes into a copy: `Fragment.homeLoops` (`src/model/copy.ts`) holds the loops whose
  home and end are both copied, `layCopies` lays each between the two copies under a new id by the rule of
  `src/model/homeLoopTravel.ts`, and the clipboard's text holds them as a file does, read back by the reader of
  whole documents. A duplicated layer lays the loops between its shapes by the same rule: `duplicateLayer`
  (`src/store/docStore.ts`) hands `loopsOfCopies` the shapes of the layer with the map from each to its copy,
  and says once how many loops found no room.
- `addImageFromFile(file, at?)` in `src/commands/images.ts` turns an image file into an image shape (downscaling
  big pictures). Pasting an image and `insert.image` use it, and so does a picture dropped on the stage where the
  page has no server.
- A file let go on the stage is told by its first bytes (src/drop/tell.ts) and planned in two steps
  (src/scene/overlay/dropFiles.ts: `planDrop`, then, once AI factory has asked whether a left-out file is a
  recorded run, `withFileShapes`). Shapes are drawn from an SVG, a picture, a file of parts and a 3D model, which is
  read once and stored in the app's own small form (src/scene/overlay/modelDrop.ts); a diagram is opened, and
  nothing else of its drop is added; every other file up to 32 MB, and a model that cannot be read or is let go
  with Alt held, becomes a file shape: an image shape whose `file` names an entry of the drawing's table that is
  no picture (src/scene/overlay/storedDrop.ts). Where the page has a server a dropped
  picture is uploaded as the page's own drawing of it and never the file itself (`encode`, 4,096 px a side at
  the most, then `storeFile`: nothing of the place a photo was taken or of its device goes to the store) and its
  shape names the entry; with none it is kept inside its shape, and a file of 2 MB at the most inside the
  drawing. What
  the open drawing keeps inside already is not sent: the bytes that would go are held, by the hash that the page
  reckons of them, against the entries that keep so many bytes inside (`keptInside`; a drawing's reader reckons
  the hash of every entry's bytes inside, whatever its file says), and the shape names the entry that is found.
  The store's road is loaded when the first file is let go. A file shape gives its file back by src/ui/fileShape (the
  panel's section "File", the command `file.download`), through a blob: address of a type no browser draws. A
  shape of one's own is armed for the place tool whole (`PlacingSpec.own`, src/ui/myShapes/place.ts).
  A shape that stands by a stored 3D model is one too, by the card of its entry (what tells it from a file is
  the solid on the card): it is added at once as an artwork shape on that entry with its fill, and the picture
  on its tile is asked of the stage by the model's hash (`modelsHere` of src/scene/nodes/stageModels.ts), so a
  tile loads nothing of the reader of models.
- A pasted shape brings its picture only where opening a file would: `src/commands/fragment.ts` asks
  `isEmbeddedImage` of `src/model/validate.ts`, the rule a file is held to (two doors for outside data, one
  rule). A picture that is not an embedded base64 image comes in as the shape without its picture.
- **Text selected on the page** (an answer of the agent chat) is the person's to copy for as long as they are
  with it, and no longer (`src/commands/textSelection.ts`). While text is selected and the keyboard is not in
  a field, Mod+C is the browser's and copies that text (`textIsSelected`: the hotkeys ask, and so do the
  clipboard's copy and cut). Next to nothing on this page can be selected, so a press elsewhere would leave
  the browser's selection where it is; the page ends it itself (`endTextSelection`): at a press on the stage
  and when files are let go on it, when the selection of shapes changes by the person's doing, when the
  person pastes (`clipboard.ts` says so as it pastes), and at Escape, before the key is anything else's (that
  press does nothing more). Never inside a field, while a dialog is open or while the AI factory is
  presenting. `installTextSelection` also keeps the release of the middle button from pasting, except into a
  field: on Linux the browser pastes the text last selected there, and a pan would make a shape of it.

### 4.9 Layers on the stage: diving through layers (3D view), name tags, sheets, the carry, the layer in hand

In the 3D view a person explains a stack of layers by zooming into it from the top: each layer that the
camera goes through fades to a ghost, and the layer under it comes into view.

- In the 3D view with a perspective camera, each visible layer has a **presence** from 1 (solid) to 0 (ghost).
  As the user zooms in on the stack from above, the upper layers fade smoothly to ghosts one after another, the
  layers that stand on one storey (`model/storey.ts`) together: they lie at one height and share one rank. Their
  shapes, labels, connectors and sheet stay faintly visible (about 10% opacity, no shadows) so the
  audience keeps their bearings, and the layer underneath comes fully into view. Zooming back out brings each
  layer back.
- Packets (§4.5) on a ghosted layer are ghosts too, but stronger than the rest (about 34% opacity, 80% size): a
  6-pixel dot at 10% cannot be found. A packet between a ghost layer and a solid one blends from one look to
  the other on the way. On a layer that is not revealed yet, packets are not drawn.
- **It happens early**, so that the layer underneath is still seen while it is relatively zoomed
  out. A layer fades by how large its sheet looks: the top layer starts to fade as soon as it overflows the
  view and is a ghost at about 1.35 times the view, while the layer underneath still fits. Each storey further
  down needs 1.6 times more zoom, which leaves a wide range in which that layer is solid and alone. The numbers
  are `DIVE` in `scene/layerDive.ts`; `fadeDistances(doc, optics)` gives the distances for camera-path planners.
  Looking along the sheets rather than down on them, nothing fades.
- A layer only ghosts when a visible layer lies on a storey below it (the layers of the lowest storey on the
  stage never fade away, whichever of them are shown).

**Fading follows the user's zooming, and never gets in the way of work** (by the plain rule above alone, upper
layers could not be edited close up; `src/scene/layerDive.test.ts` holds these rules):

1. **Only the user's own zooming fades or returns a layer.** The fade state is latched: it is recomputed when
   the user zooms (wheel, pinch, zoom keys and buttons) and at no other time. Panning, orbiting round, editing
   (a sheet that grows because a shape was dragged outward), adding, removing or reordering layers, changing
   the spread and resizing the window change nothing. Zooming in can only fade layers; zooming out can only
   bring them back. Tilting the view toward level still brings everything back.
2. **A camera move the user did not make by zooming starts clean**: fit (all or selection), a saved view, a
   camera preset, switching between the flat and the 3D view, another document or diagram on the stage. After
   any of these every layer is solid, and stays so until the user zooms in.
   (So Zoom to selection never ghosts what it frames, and a saved close-up shows all its layers.)
3. **Pinned layers are solid and revealed whatever the zoom**: the layers holding the selection (shapes, and
   both ends of selected connectors); the layer of the label being edited; the layers of a gesture in progress;
   the layers in focus; the active layer while a tool other than Select is armed or a shape is being placed;
   and `useUI.pinnedLayerId`, the layer the user last made active on purpose (`setActiveLayer` sets it; the
   stage clears it on the next zoom-in that is not aimed at that layer).
4. **Aim.** A zoom-in that starts with the pointer over a shape, a connector or a name tab of a solid layer is a
   closer look at that thing: its layer, the layers that stand beside it on its storey and every layer below
   are protected for that zoom. Zooming in at
   empty space dives. In short: zoom at a thing to look at it, zoom at a gap to go through.
5. There is hysteresis around the ghost threshold: a layer does not flicker in and out at the boundary.
6. Nothing fades, returns or changes the active layer while a shape is exploding or collapsing
   (`useUI.diagramTransition`).

- Ghosted content does not respond to the pointer, so a person can click, drag and connect things on the
  layer they dived to. A connector between a ghost layer and a solid one is drawn as a ghost.
- Zooming must be able to carry the camera all the way down the stack: wheel zoom focuses on the highest layer
  under the pointer that is still solid, so once a layer has ghosted the next zoom steps head for the layer below.
- **Reveal**: lower layers come into view one by one: the next layer shows up only once a person has zoomed
  in deep enough, like the fog of war in a game, only without a fog; it goes together with fading. With `useUI.reveal`
  on (command `view.reveal`, a switch in the layers panel), looking down from above shows only the layers of the
  top storey on the stage; each layer below appears exactly as the storey above reaches the zoom at which it
  would fade, every layer of a storey at once (`revealTargets`). With the fade on as well, one storey hands over
  to the next; with it off, the lower layer
  simply turns up underneath. An unrevealed layer is not drawn at all (`presenceOpacity` is 0), counts as
  ghosted for picking (`isLayerGhosted`, `useUI.ghostLayerIds`), and `unrevealedLayerIds()` tells the two apart.
  Reveal follows the same rules as the fade (latched to the user's zooming, pinned layers always shown), except
  that a camera move that starts clean (rule 2) sets it from where the camera is, since at an overview only the
  top layer is meant to be seen.
- When layers turn to ghosts (or go out of focus) `store/sync.ts` lets go of anything selected on them, and if
  the active layer itself has faded it makes the highest layer that is still solid the active one, remembers the
  layer it displaced and puts that back when it is solid again (unless the user has picked another since).
- `src/scene/layerDive.ts` owns the logic: pure functions for the targets plus the live values
  `layerPresence(layerId)` (read every frame by meshes; eased with the frame delta) and
  `isLayerGhosted(layerId)`. `useUI.dive` turns the behaviour on and off (command `view.dive`), and
  `useUI.ghostLayerIds` lists the layers that are currently ghosted (for the layers panel and for picking).
- It is part of the picture, so it also applies while exporting (a video that flies down through the layers shows
  them ghosting; the exporter's own camera path counts as zooming for that clip).
- **The cut** (`setLayerCut` in `scene/layerDive.ts`; what a cut is and its keys are said once, with
  `layer.cut` in section 6). It is part of every answer of that file (the presences, what is a ghost, what is
  not drawn, which layers the fade ranks), so whatever reads the file follows the cut without a line of its
  own. The layers of the storeys above it go and come back in 150 ms (`CUT_MS`), by the wall's clock and not the
  frames'.
  Beside the two that section 6 names, the export dialog's preview asks for the document as the cut leaves it
  (`withoutCut` in `src/export/dialog/usePreview.ts`).

**What else a layer does on the stage**, each with the one rule a maintainer keeps:

- **A layer's name tag hides, shows and focuses its layer** (3D view; the tag is the name tab of §4.2, and the
  code says both words). A hidden layer keeps its tab on the stage while a person edits, never in a picture,
  a clip or a presentation (`hasTab` in `scene/LayerSheets.tsx`). The tab has an eye at its end
  (`scene/stage/sheets/TabEye.tsx`): one click hides the layer, one more shows it. The eye is not on every tab at
  once: it shows on the tab under the pointer and for 700 ms after (`LINGER_MS`), on the tab of the layer in hand,
  and always on the tab of a hidden layer. A right click on the tag opens a
  menu that leads with the eye's deed and "Focus on this layer", which hides the other layers while their names
  stay, over rows of the pane's "Layer options" (`src/ui/layers/tagMenu.ts`, which changes no layer itself), among
  them "Split layer", which says under its name what would go to the new layer. It is
  the stage's one menu: asked on a tag, by the other button or by the menu's key while an eye has the keyboard, it
  shows the tag's rows in the place of its own (`openTagMenu`). **The rule a maintainer keeps: one layer is hidden
  or shown by hand through one function, `toggleLayerVisible` of `src/ui/layers/layerOps.ts`**: the eye of a row of
  the pane, the eye and the menu of a name tag, a click on the tag of a hidden layer (`showAndActivate` of
  `scene/stage/sheets/tabHit.ts`, which shows it first) and `layer.toggleVisible` all come there. `toggleFromTag` is
  the tag's way to it: a layer that is hidden from its tag while it is in hand (the active layer,
  `useUI.activeLayerId`) hands the work on, back to the layer a menu took it from, else to the nearest layer on the
  stage beneath, then above (`nextToWorkOn`), which a message names; the pane's eye and the key leave the hidden
  layer in hand. The eyes are HTML at places of the scene and stand in an overlay of their own that is the stage's
  last child (`eyeHost.ts`), so that Tab comes to them after the stage's bars and cards; it is the lowest of the
  stage's overlays (`--z-on-canvas`, one rule of `src/styles/shell.css`), so whatever floats over an eye covers it
  and takes the click. Tests: beside the code in `scene/stage/sheets` (`TabEye.test.tsx`, `eyeHost.test.ts`,
  `tabHit.test.ts`, `tabMenuPress.test.ts`), `src/ui/layers/tagMenu.test.tsx`, and `e2e/layer-tags.spec.ts`.
  A click on the tag with Cmd held on a Mac, with Ctrl held elsewhere, ticks the layer (`ticksByClick` and
  `toggleTick` of `src/ui/layers/ticks.ts`, the rule and the deed of a row of the pane): the press begins no hold
  and no drag and the layer in hand stays. A ticked tag wears a tick before its eye (`TabTick.tsx`, in the eyes'
  overlay; `tabButtons.ts` holds what the two buttons share): a click on it unticks, and asked for a menu it
  opens the tag's, where "Merge the ticked layers into this one" is. While layers are ticked in the 3D view the
  status bar says how they are merged and how many they are (`tickedHint` of `src/ui/chrome/hints.ts`). Tests:
  `NameTab.tick.test.tsx`, `TabTick.test.tsx`, `e2e/layer-tick.spec.ts`, and `e2e/layer-says-large.spec.ts` for
  the first clause of that sentence at the largest text.
- **With the sheets hidden, a layer that shows keeps its name tab and nothing else** (3D view,
  `settings.showLayerPlanes` off): `LayerSheet` is told `bare`, and its group is `layer-name` where a sheet's is
  `layer-sheet` and a hidden layer's `layer-tag`. Whether the layers have name tabs, with
  the sheets shown or hidden, is a person's own choice, on by default and kept in the browser
  (`src/ui/settings/layerNameChoices.ts`), never in a drawing, so a picture that the server makes has the names
  unless the request says `layerNames: false`. The projection of one picture is asked the same
  way: `projectionForPage` of `server/pictureNames.ts` says whether the page is told it, the export lays it as a
  pose of the camera at once, and no drawing keeps it. **The rule a maintainer keeps: two functions of
  `scene/stage/sheets/nameTabs.ts` answer it for the stage, the fit, the frame of a picture and the stage of a
  story.** `nameTabsOnStage` says whether the tabs are drawn. `stackOnStage` says whether the stack of layers is
  part of the view: its sheets, its tabs or both are drawn. So a fit holds the stack with its tabs whether the
  sheets are drawn or not, the sheets alone where the tabs are gone, and closes in on the shapes with neither. Its file loads no window, because the story's planner also runs in Node: the choice's
  file hands it the person's answer. What is about the sheet itself (the grid, the floors, a sheet that forms,
  the 3D model) still asks `showLayerPlanes`. Tests: `nameTabs.test.ts` beside the code,
  `scene/LayerSheets.test.tsx`, `scene/stage/layerNamesTurn.test.ts`, and `e2e/layer-names.spec.ts`.
- **A flat view that lays the layers apart names them beside their rows.** `rowNames.ts` in the same folder says
  what each name reads and where it stands, for the stage (`LayerRowNames.tsx`), its fit (`namesOfRows` and
  `fitBox` of `scene/stage/bounds.ts`), a picture (`stillFit`) and the flat files (`export/flat/build.ts`). The
  same choice and the same `layerNames: false` rule them: `rowNamesOnPage` asks. On the stage a name is called
  `sheet-tab` as a tab is, so the names of the shapes keep off it. Tests: `rowNames.test.ts`,
  `LayerRowNames.test.tsx`, `export/rowNamesInStill.test.ts` and `export/flat/layersApartInFiles.test.ts`.
- **A connector whose ends such a view draws at different steps down the page has bends of its own there.**
  `EdgeItem.waypointsApart` holds them, each measured from the shape at the nearer end, so a bend goes along when a
  layer is given more room. `model/bendsApart.ts` is the one place that turns them into places of the page and
  back; `laidApart` puts them on the drawn copy as its `waypoints`, and the 3D view never reads them. The router
  gives each connector of one column a line of its own there and goes round the shapes of every layer
  (`isOnePage` of `model/layersApart.ts`). Tests: `bendsApart.test.ts`, `routing.layersApart.test.ts`.
- **Each layer sheet lies around the shapes of its own layer.** Where a sheet lies is answered in one file,
  `scene/stage/sheets/sheetBox.ts`: `layerSheet` gives the box of one layer's sheet, around the shapes of that
  layer, and `stackSheet` the box that holds every sheet. What draws, hides or is pressed by one sheet asks the
  first; a fit, the camera's clip and the base of a 3D model ask the second. A person can make every sheet as
  large as the whole drawing in Settings; that choice is kept in their browser, never in a drawing, so a picture
  made by the server has each sheet around its own shapes.
- **In the 3D view one trip of a loop stands as its arch and the other lies dashed on the floor: one function,
  `archedTrip` of `scene/homeLoops/arched.ts`, says which.** As the app opens it is the way out. Which one is a
  person's own choice (Settings, Look), kept in the browser (`src/ui/settings/loopArchChoices.ts`), never in a
  drawing, so a picture that the server makes has the arch as the way out. What draws a loop asks that function
  (`drawLoop` and `take` of `sheaves.ts`) and hands the answer to `src/geometry`, which reads no choice:
  `archSpan` marks the stretch of the arch with its trip, and the arrowheads, Play, the switch between the views
  and the click follow that stretch. A new reader asks `archedTrip` or takes the stretch that it is handed, and
  never decides a trip itself. Tests: `scene/homeLoops/trips.test.ts`, `geometry/homeLoopTrips.test.ts`,
  `src/ui/settings/loopArchChoices.test.ts`, and `e2e/home-loop-trips.spec.ts`.
- **A loop can hide one of its two trips: one function, `homeLoopTripShown` of `model/homeLoop.ts`, says whether
  a trip is drawn.** The drawing keeps the trip (`hidden`: `out` or `back`), never the words arch and shadow, so
  every person, an agent and a picture that the server makes see the same loop. `drawnHomeLoop` and
  `archedHomeLoop` are handed the hidden trip and draw nothing of it; where the other trip has nothing to draw,
  the loop is drawn whole. Play, the click, the switch between the views and the flat exports follow the drawing.
  The two commands turn a person's words into a trip by `archedTrip` (`commands/defs/homeLoop.ts`). Tests:
  `model/homeLoop.hidden.test.ts`, `scene/homeLoops/hiddenTrip.test.ts`, and `e2e/home-loop-hide.spec.ts`.
- **At a zone a loop turns at the frame**: its tip lies `zoneTipDepth` inside the frame (`tipFrom` of
  `geometry/homeLoopLayout.ts`), so nothing of its line is drawn inside the zone, and by hand no loop runs between
  a zone and a shape that stands in it (`homeLoopByHand`).
- **A loop can say a text on each trip: `outLabel` on its way out and `backLabel` on its way back, read through
  `homeLoopLabel` of `model/homeLoop.ts`.** One function says where a text stands, `homeLoopLabelPlace` of
  `src/scene/homeLoops/labelPlace.ts`: the middle of the longest drawn stretch of its trip, or the top of the arch
  or of the hop over that stretch, unless its plate would meet an arrowhead of the loop there. Then it stands
  before the middle as the trip runs, its plate ending `HOME_LOOP_TEXT.gap` before the arrowhead; on a trip too
  short for that it leaves the line: across it and outside the loop where it lies flat, straight over its place
  where it faces the camera. Whoever draws the text hands in the plate as it measures it: the stage, the field
  that types the text and the saved files all ask this function. The stage draws it there by the drawer of a
  connector's text (`HomeLoopLabels.tsx`), and the field that types a connector's text types it: `EditingTarget`
  has a kind `loop` with its trip (`src/scene/overlay`). `homeLoopAt` says the trip of the piece under the
  pointer, and a double click opens the field for that trip. A drawn text is a place of its trip too, wherever
  it stands: `homeLoopTextAt` of `textAt.ts` answers a press on its plate with its loop and its trip, and the
  plate is an object of the scene that keeps such a press from a shape behind the text.
- **A loop can say how wide it is: `wide`, half its width over half its length, above 0 and at most 1, which is
  a full circle, read through `homeLoopWide` of `model/homeLoop.ts`.** `layoutHomeLoops` of
  `geometry/homeLoopLayout.ts` takes that width in the place of the usual one (`frameAsked`), never under
  `minHalfWidth`, and sizes the loop among its neighbours by the same rules, so it only gets thinner where one
  is in its way. A loop that says no width is laid from the frame of its pair itself, and a ring round its pair
  reads none. `withMembers` of `model/homeLoop.ts` carries the width, and a property that this build does not
  know, to every loop that is made from a loop. An operation sets it with `wide` in `addLoop` and `updateLoop`,
  and the answer and the outline say it (`api/homeLoopSaid.ts`). Tests: `model/homeLoop.wide.test.ts`,
  `geometry/homeLoopLayout.wide.test.ts` and `persistence/validate.homeLoops.wide.test.ts`.
- **A loop can say points that bend a side: `outBends` for its way out and `backBends` for its way back, each
  a list of up to six points `{ at, by }`, read through `homeLoopBends` of `model/homeLoop.ts`.** `at` is how
  far along the straight way between the two tips of the loop the point stands, on the trip of its list: 0 at
  the tip where that trip begins and 1 at the other, from 0.1464 to 0.8536 (`HOME_LOOP_BENDS`). Its angle of
  `ringPoint` is the angle of that tip plus the one whose cosine is 1 - 2 `at`. `by` is how many times as far
  from that straight way the line lies there as the plain side does: above 0 and, at the operations and in a
  file, at most 1,000,000 (`HOME_LOOP_BEND_BY_MOST`: `bendsSent` refuses a larger one by its place and the
  reader of a file limits it; the rule in memory, `isHomeLoopBend`, takes any number above 0), and 1 leaves the line
  where it is. No two points of a side stand nearer to each other than a twelfth of a half turn, and a list is
  held in the order of `at`: `trueHomeLoopBends` is the one rule, asked by the reader of a file, by
  `withMembers` and by the operation `updateLoop`, which writes a list through it and refuses by its place an
  entry that the rule would leave out (`bendsSent` of `api/ops.ts`). `knotsOfHalf` of `geometry/homeLoopLayout.ts` makes each point one knot more of its half,
  with no knot of ease of its own, so the line moves most at the point and has no corner; its width is held
  between the least width of a loop and `bendReach`. A point that stands nearer than that twelfth to a knot of
  a passed shape is not laid. The laid entry names the points that are laid (`bend.points`: the trip, the
  place in its list, the angle), and a loop is laid anew only when its points change by their numbers. A point
  sizes no loop and moves no neighbour, and a ring round its pair reads none. The points stay through a change
  of the loop; where it is turned round the two lists change places, so that each point stays on its side;
  they go where the home or the end becomes another shape (`patchedHomeLoop`). The square of a side that
  points bend stays on the line: the travel of the pointer is divided by how many times as far out the line
  lies there as the plain side (`factor` in `scene/handles/loopWidth.ts`), and a side held under a quarter of
  its plain side has no square. Tests: `model/homeLoop.bends.test.ts`,
  `geometry/homeLoopLayout.bends.test.ts`, `persistence/validate.homeLoops.bends.test.ts` and
  `api/ops.homeLoops.bends.test.ts`.
- **A hand bends a side of a picked loop in the 2D view, and one place says where a point may stand:
  `homeLoopSideByHand` and `homeLoopPointByHand` of `geometry/homeLoopShape.ts`.** The first answers a side
  as a hand finds it, without the point that is moved, or why the loop takes no point (it takes no width by
  hand, or that trip is hidden); it lays the loops once. The second answers, for a place of the plane, the
  point that stands there (`at`, and `by` held as the layout holds it: `bendWidthHeld`) with the list to write
  for that side, or why none stands there (off the side, too near another point or a passed shape, a full
  side); it lays nothing, so a drag asks it at every move. `scene/handles/loopPoints.ts` is the hand: the dots
  of `LoopHandles.tsx`, the drag of a dot, and the pull on the line and the two clicks, which the stage hands
  over for the picked loop alone (`loopLinePullAt`). What it writes goes through `updateHomeLoop`, so
  `trueHomeLoopBends` bounds a point laid by hand as it bounds a point read from a file, and a file is written
  with the points of that rule alone. The point that a person last clicked, dragged or laid is in hand
  (`loopPointInHand` of `scene/handles/handleStore.ts`: view state, as the bend point of a connector in hand
  is). `removeLoopPointInHand` and `moveLoopPointInHand` are what its keys run
  (`commands/defs/homeLoopPointKeys.ts`), through the same two questions; `goToLoopPoint` takes the next dot
  in hand for Tab, of the dots that `loopDotsDrawn` answers and the handles draw; `watchLoopPointInHand` lets
  it go when another hand changes the points of the loop, at a step back or forward, in the 3D view, at a
  press on another handle and when the handles of the loop go, and Escape lets it go before it lets the
  loop go.
  `addLoopPoint` lays a point without a pointer, where `homeLoopFreeMiddle` finds the middle of the widest free
  stretch of a side, through the same question of a place.
- **A loop can pass more shapes than its two, and one place bends its line to them: `ringPoint` of
  `geometry/homeLoopLayout.ts`.** The loop is sized among its neighbours as the same ellipse. Its laid entry then
  keeps how wide the ring is at each angle (`bend`): each half goes through the middle of every shape that its
  trip passes (`ringOf` of `model/homeLoop.ts`), wherever that shape stands, and is cut at its outline and at its
  name as at its two ends. `ringPoint` says where the line is at an angle and `ringRun` which way it runs there:
  the 2D view, the dashed line on the floor, Play, a saved picture of the 2D view and a click read those two, so
  none of them knows how a shape bends a line. In the 3D view the trip that stands is a chain of hops where it
  passes shapes: one arch from each shape to the next, from outline to outline and from top to top (`archHops`
  of `geometry/homeLoopArch.ts`, over the stretches that `stretchesBetween` of the layout finds by the walk that
  cuts the line on the floor). A hop has the form of the one arch (`archAt`) and heights of its own: it rises by
  its own length, so more stops make lower hops. A shape that a loop passes may stand on any layer of its
  diagram: a hop is held by the higher of the layers of its own two feet, and where the dashed line on the floor
  is cut at such a shape an upright piece joins the floor to the shape on each side of it. The switch between
  the views turns each hop about the line
  between its own two feet (`geometry/homeLoopRise.ts`). Tests: `geometry/homeLoopLayout.test.ts`,
  `geometry/homeLoopArch.test.ts`, `scene/homeLoops/drawn.test.ts` and `scene/homeLoops/sheavesSwitch.test.ts`
  (their rows of a loop that passes more shapes than its two), `src/samples/loopsAsTheyWere.test.ts` (every loop
  of two shapes on the examples, to the number), and `e2e/home-loop-through.spec.ts`.
- **What a layer keeps of its sheet has one writer** (`src/model/layerSheet.ts`, pure). A layer keeps a
  number (`Layer.solid`, above 0: how solid its sheet is), or that it is outline only (`Layer.outlineOnly`: no
  surface, a striped edge and its name tag), or nothing, the see-through sheet every layer starts with.
  **The rule a maintainer keeps: never both, and `keepSheet(layer, of)` is the one writer of the two
  fields**: the reader of a file (`src/model/validate.ts`), the operation that updates a layer
  (`src/api/ops.ts`) and the Layers pane (`src/ui/layers/sheetSolid.ts`) all write through it. `sheetKept`
  reads what may say more than a layer may keep (a file that says both is read as its number), and
  `sheetMark` is how a sheet is said ("outline only", "solid", "60% solid"). Outline only is the far left of
  a sheet's slider, one notch left of 0%, and the command `layer.sheetOutline` (section 6). Beside those two a
  layer may keep how strongly the edge of its sheet glows (`Layer.sheetGlow`, above 0 up to 1): `keepSheetGlow`
  is its one writer and `sheetGlowOf` its one reader, both through `glowOf` of `src/look/glow.ts`, so the bounds
  of a glow stand in one place. The reader of a file, the operation `updateLayer` (`sheetGlow`) and the commands
  `layer.sheetGlow` and `layer.sheetsNoGlow` (`src/ui/layers/sheetGlowTurn.ts`) write through it. It keeps no
  number that is not over the least strength at which a halo is drawn (`HALO_GONE` of `src/look/glow.ts`), and
  the reader answers 0 for one.
  `src/api/sheetSaid.ts` says the edge in the outline and in the comparison of two drawings. Tests:
  `src/model/layerSheet.test.ts`, `src/model/sheetGlowLeast.test.ts`, `src/persistence/sheetGlowWord.test.ts`,
  `src/scene/sheetEdgeTooFaint.test.tsx`, `src/api/sheetGlowByOperation.test.ts`,
  `src/api/sheetGlowSaid.test.ts`, `mcp/sheetGlowDoors.test.ts`, `src/commands/defs/layerSheetGlow.test.ts`,
  `src/commands/palette/sheetGlowRows.test.ts`, `src/ui/layers/sheetOutline.test.ts`,
  `e2e/layer-outline.spec.ts`, `e2e/sheet-edge-glow.spec.ts`, `e2e/sheet-glow-doors.spec.ts`.
  A layer may also keep how much more of its colour its solid sheet wears (`Layer.sheetTint`, above 0 up to 1,
  the last key of a layer in a file): `keepSheetTint` is its one writer and `sheetTintOf` its one reader. The
  number is a share of the way from the quiet wash to the strongest floor on which names and the outlines of
  zones still read, which `strongestShare` of `src/scene/stage/sheets/palette.ts` works out for each canvas.
  The slider and its words are `src/ui/layers/SheetTintSlider.tsx` and `src/ui/layers/sheetTint.ts`; an agent
  sends `sheetTint` with `addLayer` and `updateLayer`. The flat view and a 3D model file do not show it. Tests:
  `src/model/layerSheet.test.ts`, `src/scene/stage/sheets/wornFloor.test.ts`,
  `src/persistence/sheetTintWord.test.ts`, `src/api/sheetTintByOperation.test.ts`,
  `src/ui/layers/sheetTint.dom.test.tsx`, `e2e/sheet-colour.spec.ts`.
- **The two keys that send shapes to another layer and the carry share one rule**
  (`src/commands/layerSend.ts`): `layer.sendUp` Shift+] and `layer.sendDown` Shift+[, and the carry with the
  pointer in the 3D view (Shift and a drag of a shape up or down the screen, §4.4). A step of them is a floor:
  layers that stand side by side share one (`src/model/storey.ts`), so up is the floor above, down is the floor
  below, the carry has one rung a floor, and neither reaches the layer beside (a drag over the floor does,
  `src/scene/layerAcross`). On a floor of several layers the shapes of one layer land together, on the layer
  whose sheet holds the middle of the shape that leads them, else on the first layer that shows and is not
  locked (`layerTaking` of `src/model/layerAcross.ts` answers, as it does for that drag); but where every layer
  of the floor keeps a box of its sheet and that middle lies on none of the sheets, the shapes of one layer get
  a new layer there, beside the others, with a kept box around them (`islandBox` of `src/model/layerIsland.ts`,
  made by `addIsland` of the store in one undo step). Where no layer stands
  beside another a floor is a layer. `planSend` says what would
  happen, `sendShapes` does exactly that, and every sentence either of them says is written in that file,
  before the move and after it. The other doors to a layer keep rules of their own, and the head of that file
  names them (the inspector's `moveToLayer`, the pane's `moveSelectionTo`, the stage menu's
  `moveToLayerItems`, `neighbourLayerFor` of `src/commands/connectedShape.ts` and `addLayers` of
  `src/commands/clipboard.ts`). A carry
  (`src/scene/layerCarry/carry.ts`) writes nothing until the button is let go: it shows where the shapes
  would land and says in words what would happen (`CarryPlate.tsx`, drawn from the pure `plates.ts`; with a
  later phase in hand the outlines stand where the stage draws the shapes), so
  nothing has to be put back on Escape. The status bar says the same in one line (`HintContext.layerCarry` of
  `src/ui/chrome/hints.ts`): a carry reports its drag as a move, and what the bar says of Shift in a move is not
  true of it. Which floor the pointer means is read on the screen, from how far it has travelled along the stack
  (`rungs.ts`): a rung stands where its floor's sheets stand, never nearer than 48 px to the one before it, with an
  8 px hold, and one rung past either end of the stack is the layer the move would make. It is handed pixels and
  asks no camera, so the same rule holds at every zoom, from every angle and at every Spread. Tests: beside the code
  in `src/scene/layerCarry`, `src/commands/layerSend.test.ts`, `src/commands/layerSend.floors.test.ts`,
  `e2e/layer-drag.spec.ts` and `e2e/layer-floors.spec.ts`.
- **A layer coming into hand is one moment, told once; in the flat view of AI factory the stage says it.**
  "Another layer of the same stack has just become the one in hand" is `becameInHand` of
  `scene/stage/sheets/pulse.ts` (pure). `followActiveLayer` hears of it from the store and, when the act that
  did it is over, tells whoever listens (`onLayerInHand`): the pulse of the layer's sheet, the step back of the
  other layers and the sign. **The rule a maintainer keeps: nobody else follows `activeLayerId` for that
  moment.** In the flat view the layers lie on one another and no sheet lights up, so the layer's name stands
  at the top middle of the free part of the stage, on a plate of the layer's colour, with what will happen
  there ("new shapes go here"; a hidden or a locked layer says that it takes none: `layerSignWords` of
  `src/ui/layerSign/words.ts`): for a moment each time another layer becomes the one in hand, and for as long
  as a shape is armed in a drawing of more than one layer (`LayerSign.tsx`). Where an act about layers asked
  for the layer (`[` and `]`, a row or a tab of the pane, a new layer: `askedFor` of `pulse.ts`), every other layer
  steps back for a moment to the share of itself that a layer out of focus is drawn at, and comes back (`STEP_BACK`
  in `scene/stage/sheets/stepBack.ts`: 150 ms there, 900 ms held, 300 ms back); it lowers how strongly a layer's
  content is drawn and nothing else, and it never runs for a layer that only followed the selection. Whether the
  flat stage speaks is asked in one place, `src/ui/layerSign/speaks.ts` (`flatStageSpeaks`, `flatStageSpeaksNow`),
  by the sign, by the stage and by the message of a layer's command (`announceInHand` of
  `src/commands/defs/layers.ts`: "Now on layer …" is not said where the sign says it), so that the words and the
  step back come together or not at all and no message repeats the sign: in AI factory alone, and never in a
  picture, a clip or while presenting. The sign is no bar of the stage (it carries no `data-stage-bar`), so the free
  part of the stage and the camera are the same with it and without it; whatever keeps off its words asks
  `layerSignBox()` of `src/ui/layerSign/box.ts` where it stands, and writes no second guess. Tests:
  `src/ui/layerSign/LayerSign.test.tsx`, and `stepBack.test.ts` and `pulse.test.ts` beside the sheets.
- **Raising a layer is a way of looking, and the document store keeps it.** `layer.raise` and `layer.letDown`
  (`src/commands/defs/layerRaise.ts`) lay room under the active layer through the store (`setLayerGap`), one
  step a press: the room that shows as one Spread (`raiseStep`). Both call `stepLayer`, which steps a layer by its
  id; a `raiseLayer` action of the view (`src/remote/raiseAsked.ts`) calls it for the layer that it names, leaves
  the active layer alone and, where the layers lie together, is refused and spreads nothing. The store keeps that room on the document on
  the stage (`src/model/stageGaps.ts`), so the layer and every layer above it stand higher, and it is no part of
  the drawing: no undo step, nothing saved, gone at a reload. The fade of the dive (`distanceTo` of
  `src/scene/layerDive.ts`) and the exports that are drawn from the document (`src/export/index.ts`) read the
  drawing as it is (`asDrawn`): a raised layer is no ghost by its raise, and the 3D model shows no raise. While
  a layer has room of its own that shows, the status bar and the chip of the simple UI say so (`raisedLabel` of
  `src/ui/chrome/statusText.ts`): they, the button on the stage and the commands ask `roomThatShows` of
  `src/model/layerRoom.ts`, which is none at a Spread of 0, where the store keeps the room and nothing says it.
  A drag of a layer's name with Shift held in the 3D view (`followLayerDrag` of
  `src/scene/layerRaise/drag.ts`) lays the same room as the pointer travels, the room that shows as that rise
  at the Spread (`roomShownAs` of `src/model/layerRoom.ts`); where the Spread is 0 the drag and `layer.raise`
  first set the Spread to 80 by one function (`openSpreadForRaise` of `src/commands/defs/layerRaise.ts`)
  through the slider's own door, which is one step of Undo that puts the raise back, and Escape in a drag
  takes the room and the Spread back.
  Pulled lower than it can go, the layer stops and its sheet gives a little under the pointer: `givePx`
  (`src/scene/layerRaise/give.ts`) says how far, 6 px of the page at the most and nothing where less motion
  is asked, the drag says it in `sheetGive.ts`, and the sheet with its name and the grid on it are drawn
  that much lower (`src/scene/stage/sheets/LayerSheet.tsx`, `src/scene/LayerSheets.tsx`).
  While a layer is raised by its name a small card stands beside the pointer (`src/scene/layerRaise/DragCard.tsx`);
  `dragCardSays` of `src/commands/defs/layerRaise.ts` words it: the layer and how far it is raised, or the
  raised layer it rests on.
  Without Shift the same drag moves the layer across its plane (`followLayerMove` of
  `src/scene/layerMove/drag.ts`): its shapes that are not locked go in whole steps of the grid, in every phase,
  with the bend points between two of them (`src/model/layerMove.ts`), each step through `shapesMoved`, so a
  Sankey whose bars stand on the layer is carried whole. The move writes no field of the layer: its sheet is
  worked out from its shapes. The whole drag is one step of Undo and Escape puts the layer back. A locked
  layer, a hidden layer and a layer with no shape that may move each say why in one sentence
  (`layerMoveRefusal`), and the status bar says while the name is held that Shift raises (`layerMoveSays` of
  `src/ui/chrome/hints.ts`). The move and the raise hear the window through one follower
  (`followNameDrag` of `src/scene/layerRaise/nameDragFollow.ts`): each says what it does with the pointer, its
  release, its loss, Escape and another drawing.
  While the pointer is within 40 px of the top edge of the stage and has gone up 80 px or more from the press
  (`atTheTop` of `src/scene/layerRaise/atTheTop.ts`), the card says what a letting go will hide, and a letting
  go there lays no room: it hides the dragged layer and the layers above it that are on the stage in this
  window, through `hideLayersAsPerson`.
  `layer.putAllBack` ends every such look at once: it lets every raised layer
  down (`lowerAllLayers`) and then empties the set of layers hidden in this window, so a layer that comes back
  glides to where the drawing has it. A change to the flat view and back leaves the 3D view where it stood,
  whatever was raised or let down before it, for as long as nothing changed that the framing follows (`setMode`
  of `src/scene/stage/Rig.ts`). Tests: `src/commands/defs/layerRaise.test.ts`, `e2e/layer-raise.spec.ts`.

### 4.10 Exploding a shape into its own diagram

A shape can hold a diagram of its own, with layers of its own: a person opens it on the stage in the place of
the rest, Esc folds it back into the shape, and several shapes can share one diagram.

- Model (`model/types.ts`, `model/diagrams.ts`): a document is a root diagram plus `doc.diagrams`
  (`SubDiagram`s by id). A shape points at one with `node.explodesTo`; several shapes may share one.
  **The top-level `layers / nodes / edges / views` are always the diagram that is open on the stage**: while a
  sub-diagram is open they are its live content, `doc.openDiagramId` names it and `doc.trail` holds the
  diagrams underneath (root first). So everything that draws or edits "the diagram" needs no special case.
  `flattenToRoot(doc)` gives the root-open form that is written to files; `breadcrumbs(doc)`,
  `diagramAsDocument(doc, id)`, `allNodes(doc)`, `countLinks`, `similarNodes(doc, node, by)`, `canEnter`.
- Store (`useDoc`): `createSubDiagram(nodeId, name?)`, `linkSubDiagram(nodeIds, diagramId | null)` (prunes
  sub-diagrams nothing points at), `renameSubDiagram`, `enterDiagram(nodeId)`, `exitDiagram()`. Entering and
  leaving are not undo steps. Deleting or cutting the last shape that opens a sub-diagram is another thing:
  the document keeps the diagram (the shape pasted back opens it again), and what the scenarios said of its
  inside goes out of them in the same undo step (`withoutRemoved` in `store/docStore.ts`). `store/sync.ts` clears
  selection, hover, editing and focus when the open diagram changes, and puts back the active layer, focus and solo
  the arriving diagram had when it left the stage.
- **Always go through `scene/diagramTransition.ts`**: `openDiagramOf(nodeId, { create })`, `closeDiagram()`,
  `closeTo(depth)` (up to that depth in one move; 0 is the root), `closeToRoot()`. They run the animation
  (camera closes in on the shape under a veil, the new diagram bursts open; the reverse on the way out, with
  the camera returning to where it was) and keep the editor tidy. The burst scales one group that holds the
  open diagram (`scene/StageContent.tsx`), and both stages mount it: the app's stage with its veil
  (`DiagramVeil` in `scene/SceneCanvas.tsx`), the still stage of the embedded viewer with a veil of its own in
  the background colour of the drawing (`src/embed/viewer/stillVeil.tsx`), so the way into a diagram and out
  of it looks the same in an embedded diagram; where less motion is asked neither stage moves anything. Held
  for the viewer by `src/embed/viewer/wayVeil.test.tsx` and `e2e/embed-inside.spec.ts`.
- `useUI.diagramTransition` is set only while input is held back: from the start of the move until the veil
  lifts, straight after the swap. The burst and the camera's way back that follow are for the eye and give way
  to the next explode or collapse (Esc again goes up another level, Esc straight after going in comes back
  out). `useDiagramTransition.steady` / `whenDiagramSteady()` (same file) say when the stage is at rest. The
  exporters wait for that (`whenDiagramIsSteady` in `export/capture.ts`); a capture that begins before then
  all the same finishes the rest of the move at once.
- Undo and redo: a step that puts another diagram on the stage frames it. Such a step, and one that changes a
  diagram that is out of sight, says where the change was ("Undid a change in <diagram>.", or "… to the whole
  document." when no diagram changed). A look inside a shape that had no diagram, left untouched, is taken
  back on the way out, undo step and waiting redo steps included (`useDoc.discardEmptySubDiagram`).
- The data flow (§4.5) is kept per diagram: opening a shape's diagram sets aside the run of the diagram that left
  (packets, counts, clock) and it is back, exactly, when that diagram is; the one that arrives carries on with
  its own run or starts clean. Stop forgets them all.
- How people use it: Cmd/Ctrl + double-click a shape, or `diagram.open` (section 6) with one shape selected,
  explodes it (creating an empty diagram the first time). A shape that has a diagram shows a small badge;
  clicking the badge opens it. The badge sits in the north-east corner of the shape (of a picture: of its
  bounds) and never over its middle; a press on it is also a press on the shape, so it selects it, and a drag
  that begins there moves it and opens nothing. Esc collapses back when there is nothing else for Esc to cancel
  (`diagram.close`, section 6). A breadcrumb on the stage shows the path from the root diagram down to the open
  one; every diagram on the way is a button that collapses back to it.
- The small 3D model of the diagram inside: `src/scene/miniature`. In the 3D view a pointer at rest on a shape
  that holds a diagram raises a model of that diagram next to the shape; a click on it opens the diagram.
  `modelKeeps` (`state.ts`) says what the standing model keeps of the canvas: its box, its box grown under the
  pointer and the way from the shape to it. The pointer's card lies on none of them, in its corner of the stage
  or beside the pointer (§4.29).
  `make.ts` makes it with the 3D export's `buildModel`; that code is loaded at the first shape that may get
  a model, never with the page. `answers` (`when.ts`) is the one rule for when a model may be there: the 3D
  view, the Select tool, a mouse or a pen, a diagram that can be opened and is not empty; not while someone
  presents (the stage of a reader presents for good and is answered all the same: `src/scene/readersStage.ts`),
  a picture or a clip is made, a run plays, a gesture is under way, a name is typed, or a dialog, a
  menu or the list of commands is open. When that stops being true the model is hidden at once and comes back
  only after the pointer moves and rests again. A zoom of the person keeps the standing model beside its shape,
  as large against it as it was or as large as there is room for beside the shape, and every other move of the view takes it away: the rig says which frames are
  a zoom (`viewDrawn`, `src/scene/interaction/viewAtHand.ts`). A change of side is a glide of 180 ms from where
  the model was drawn; once a zoom has ended and the model is no wider than it came, it stands again on the side
  it came on where there is room. `motion.ts` reckons by the clock how the model pops up, turns, grows under the pointer, glides to another side of its shape
  and shrinks away. The turn asks its frames by a timer, about thirty a second; it stops while the page is
  hidden, after a minute without a pointer move and on a slow stage. With less motion asked the model is whole
  at once, does not turn and asks no frame while it stands. A model is kept and used again until its diagram's
  shapes, connectors or layers, the drawing's settings or the shape themes change. Kept models are freed when
  another drawing or another diagram is opened, when the graphics come back after a loss and when the stage
  goes; a model on the stage is freed only after it is hidden. Held by the tests of that folder and
  `e2e/miniature.spec.ts`.
  The embedded viewer mounts the model on its still stage (`src/embed/viewer/StillStage.tsx`), and hands the
  stage three things through `handToTheStage` (`src/scene/readersStage.ts`), since the model imports no file of
  the viewer: the one question whether the viewer would show a diagram inside (`insideWouldShow`,
  `src/embed/viewer/wayInside.ts`), which the maker asks before it makes anything, so no model is made of a
  diagram past the bound of the viewer; the leave of the frame, at which the model goes at once; and the
  boxes of the reader's bar and plate, which the model's room takes (`room.ts`). A click on the model goes
  into that diagram there, as a click on the mark in the shape's corner does, through the one door of every
  press of a reader (`src/embed/viewer/wayInside.ts`), with the veil and the burst of that move; a press that
  travels is the camera's drag. Held by `e2e/embed-model.spec.ts`.
- Applying one diagram to many shapes: `diagram.applySimilar.type|shape|text|colour` and the inspector's
  "Diagram inside" section link every similar shape of the open diagram to the selected shape's diagram.
  `diagram.remove` unlinks.
- A copy of a diagram of the workspace inside a shape, by hand (`src/ui/insideCopy`): `diagram.putCopy` and
  `diagram.updateCopy` run the operations `insertDiagram` and `updateFromOriginal` in the page, each as one step
  of Undo. What a window says before it writes is what the same functions of the model answer on a drawing that
  is thrown away. Both need the workspace of a local server; the windows come with their first opening.
- A copy that follows its original (`"live": true`): `server/copiesFollow.ts` waits until a changed diagram stands
  still, and sends the ordinary update to each diagram that `.copies.json` notes as following it, originals first
  (`src/api/copyOrder.ts`). `src/api/followLive.ts` says which copies are left alone and why, to the round and to the
  check alike. The word in the drawing (`copyLive`) counts only beside the note of the workspace.
- Files, autosave and JSON export always contain every sub-diagram (flattened form). Image, SVG and video
  exports show the open diagram; PowerPoint and PDF add a section for each sub-diagram reachable from it in
  which something is drawn. An empty inner diagram gets no slide and no page, and the shape that leads to it
  keeps its mark without a link.
- **Ways in and out** (`src/model/insideEnds.ts`, `src/scene/inside`, `src/ui/inside`). An end of a connector
  at a shape with a diagram inside may say a shape of that diagram, one level deep (`EdgeEnd.inside`): the
  way in on a `target`, the way out on a `source`. Beside it the end may keep where on that shape's outline
  the connector's arrow is drawn (`EdgeEnd.insideAt`): it is read only beside `inside`, leaves with it, and a
  document without it draws the arrow where the app chooses. `inside` is the one reference from one diagram
  into another that a connector holds, so an edit in one diagram can leave an end of another saying a shape
  that is not there: **every reader takes such an end for one that says nothing** (`insideShape`), the store
  lets go of it in the same undo step (`withoutLostInsides`), and the person is told (`lostInsides`), since a
  run changes with it. On the stage an end that says a shape inside has an end mark beside it (`EndMarks.tsx`,
  `markLayout.ts`); with the diagram inside open, each connector of the shape the person came through has a
  rim arrow (`RimArrows.tsx`; `rimLayout.ts` is the pure rule): one arrow at the shape of the inside it belongs
  to, and a plate with its name, which stands just outside the box round the inside's shapes while the app
  chooses that shape (`endShapes` of `src/model/insideEnds.ts`: a shape that no connector of the inside comes
  into for a way in, one that none leaves for a way out). Dragging the arrow onto a shape, by its line or by
  its name, says where the connector goes in or comes out and where on that shape's outline its arrow stands
  (`rimDrag.ts`: one drag, whichever part is taken; it lands as the end of any connector does, `landCarried`
  of `src/scene/interaction/carry.ts`). While the pointer is on the arrow, its end at its shape wears the dot
  of a connector's end, and carried, the dot goes with the pointer (`EndDot.tsx`); the status line says that
  the arrow can be dragged and, while it is carried, what it says of every connector's end that is carried
  (`rimHint` of `src/ui/inside/useInsideHint.ts`). A rim arrow is no shape and no connector of the inside, and
  a picture of the inside holds no rim and is framed without it (`rimCapture.ts`). The arrow is the
  connector itself, drawn from its shape, fading (`src/scene/edges/leavesInside.ts`, §4.4 "Ghost lines, the
  connectors that leave a diagram inside"), in Basic and in AI factory alike; it takes the rim's press along
  what is drawn of it (`rimReach.ts`). The rim draws a short arrow of its own only where that connector cannot
  be drawn. The lists that set an end are `src/ui/inside`, every sentence of them written once in `words.ts`.
  Tests, beside the code: `src/model/insideEnds.test.ts` holds the shape an end says and every way an end can
  come to say a shape that is not there; `markLayout.test.ts`, `rimLayout.test.ts` and `rim.test.ts` in
  `src/scene/inside` where a mark and a rim arrow stand, the drag of an arrow or its plate and a capture
  without its rim; the tests of `src/ui/inside` the lists and what a run does with a way said;
  `src/api/insideEnds.test.ts` the same said by an operation (`fromInside`, `toInside`);
  `e2e/inside-links-ghost.spec.ts` the one arrow and its drag with a real pointer.
  A rim arrow is the link to the shape it is named for: a press on the arrow or on the underlined name on its
  plate, the first row of its list, and the command `diagram.goOutside` all go through `goOutside`
  (src/ui/inside/goOutside.ts), which takes a place of the inside as visited, then goes by the visited places'
  `goToItems`; it writes nothing. Lists reach it through src/ui/inside/outsideDoor.ts, which the stage's layer
  fills while it is mounted. In AI factory a leaving hand-off that says no shape is tied by the app to a shape
  at which work ends (`innerEnds` of src/factory/engine/graph.ts).
  A collapse keeps how each diagram it leaves was looked at, by the shapes that open it (`leftViews` of
  src/scene/diagramTransition.ts, of the drawing on the stage alone); `openDiagramOf(id, { asLeft: true })`
  gives that view back where the stage is looked at the same way, and `showWay` asks it for the last diagram
  of a way, so Go back, Go forward and every going of the visited places land in the view that was left.
  `diagram.goOutside` is on Alt+Mod+Enter and in View, Diagram inside. The outline (src/api/outline.ts,
  `outsideWays`) says under a shape of a diagram inside which connectors of the diagram above lead to it and
  on from it.
  Where a plate stands is the stage's room's to say: `RimArrows.tsx` says each drawn plate's key and home by
  one declaration (`declareOnDrawing('rim-plate', …)` of src/scene/stageRoom/room.ts); in every pass, before
  anything is placed, the room stands each plate (`standDrawn` of src/stageRoom/drawn.ts: at its home, else at
  the nearest place whole inside the free part of the stage, 6 px off the read things a plate gives way to,
  `givesWayOnDrawing` of ranks.ts, and on no plate stood before it) and hands them to the one placing function
  as that frame's fixed boxes; the rim draws each where the room answered (`placedOnDrawing`). A plate keeps no
  place and is never hidden.
- **Wrap and Unwrap** (`src/model/wrap.ts`, `src/model/unwrap.ts`, `src/ui/wrap`; `diagram.wrap` and
  `diagram.unwrap`, section 6). A wrap makes the selected shapes the diagram inside one new shape, which
  stands where they stood; an unwrap brings the diagram inside a shape back onto the diagram the shape stands
  on, and the shape goes. Each is a plan first (`planWrap`, `planUnwrap`: what would be done, and nothing is
  changed, so that a dialog can say it beforehand), then its carrying-out in place (`applyWrap`,
  `applyUnwrap`): one implementation for the store and for an operation. A wrap keeps where every connector
  led: one that crossed ends at the new shape and says, in its end's `inside`, the shape it had, so a run goes
  through the new shape as it went through the shapes. A loop goes with its two shapes, inside at a wrap and
  back out at an unwrap, and one whose two shapes part is let go and counted in the toast and in the
  operation's answer (`src/model/homeLoopTravel.ts`). A Sankey goes with its bars and keeps its look
  (`src/model/sankeyTravel.ts`), and a band that cannot be one in its new diagram is a plain connector. `unwrapRefusal` says in one sentence why a shape cannot
  be unwrapped as things are; the head of `unwrap.ts` lists what an Unwrap does not give back. Tests:
  `src/model/wrap.test.ts` and `unwrap.test.ts` hold the plan and the edit, and that an Unwrap gives the
  document back; `src/store/docStore.wrap.test.ts` and `docStore.unwrap.test.ts` the one undo step; in
  `src/ui/wrap`, `run.test.ts` and `unwrap.run.test.ts` work a run out with the engine and hold that it goes
  as it went before, and the others hold the dialog, the two commands and their sentences.
- **A shape that links to another diagram** (`src/model/linkedDiagram.ts`). The Diagram shape of the catalogue
  (`linked-diagram`) holds `NodeItem.linkedDiagram`: the place of another diagram as one string in one of two
  forms, read by `placeOfLink` and nowhere else. It is a path relative to the workspace's folder, where one
  that leaves the folder is refused whole, or an address of the web that begins `https://`, kept as
  `readLinkAddress` spells it (`src/model/linkAddress.ts`). Going into such a shape has its link followed
  through `src/scene/linkFollower.ts`, where the commands of diagrams name the tabs' `openLinkOf`
  (`src/ui/docTabs/linked.ts`) as they load, so going into a diagram imports nothing of the tabs: the
  workspace's diagram comes to the front in the tab it has, or opens in a new tab. An address is not followed
  that way. `goInsideByPress` (`src/ui/linked/goInside.ts`), which the handlers of a person's own press call
  and nothing else, opens a question that shows the address, and `openDiagramOf` opens nothing for it. After a
  yes the page asks `POST /api/linked` (`src/remote/linked.ts`, `server/linked.ts`), which answers only the
  app's own page (`pressRefusal` of `server/ownPage.ts`), and downloads through the server's one way out
  to an address that a request names (`server/outside.ts`: https, a host with a name that leads to a public
  address, no redirect followed, 10 MB at the most). Where the host names another address instead, the
  question shows it, and one press links the pressed shape to it: `setLink` (`src/ui/linked/setLink.ts`) is
  the one writer of a shape's link, called by the options of the shape and by that press. The press is taken
  only while the end of the named host is in view (`src/ui/linked/hostEnd.ts`), and where no question follows
  it the app says that the link changed (`goKept` of `src/ui/linked/kept.ts`). The answer is the diagram as the validator read it, and
  the server keeps a copy of it in the workspace's folder `.linked` (`server/linkedCopies.ts`), which going
  inside again opens with no question. That copy is checked for changes, updated and stepped back by three
  commands (`diagram.checkLinked`, `diagram.updateLinked`, `diagram.previousLinked`), which alone open three
  doors of `src/ui/linked/check.ts`. Its fourth door, `checkBehind`, is opened by going inside alone
  (`src/ui/linked/kept.ts`), behind the opened copy: the host is asked only where this browser keeps the
  person's yes for the address (`src/ui/linked/standingYes.ts`; a download gives that yes and
  `diagram.itselfLinked` switches it) and a day has gone by (`src/ui/linked/checkDue.ts`). A change is offered and never taken by itself.
  The message that says a change offers `diagram.updateLinked` as its one button (`sayChangeWaits` of
  `src/ui/linked/copySpokenOf.ts`), and only for the address it was said of: it offers the command where the
  command speaks of that address (`copyAddress` there, which the commands read too), and it is taken back the
  moment the command speaks of another address.
  `diagram.forgetLinked` opens a question (`src/ui/linked/ForgetQuestion.tsx`), and its answer alone opens the one
  door of `src/ui/linked/forget.ts`: the server removes what it keeps of that address, and the browser and the
  page forget what they kept of it. `diagram.keptLinked` opens the list of every kept copy
  (`src/ui/linked/keptCopies.ts`, shown by `src/ui/linked/KeptList.tsx`): the server's word `list` names no
  address, so the page pairs each copy with an address that this browser knows, and a row forgets through
  that same question alone.

### 4.11 Automation: API, CLI, MCP server, agent skill

An agent drives the app through its API, its command line and its MCP server: it creates diagrams, changes
them, reads them and exports them, and an agent skill that a person installs teaches it how, where the app
runs, on that person's own computer.

- `src/api/` (pure TypeScript, runs in Node and in the browser): the **operation vocabulary** (JSON ops such as
  add layer, add shape, connect, update, remove, move to layer, tidy layout, create / link sub-diagram), `applyOps(doc,
  ops)` built on the model factories, a compact text outline of a document for language models, and the concept
  catalogue as data.
- **The filter "which shapes"** (`src/model/shapeFilter.ts`; pure: the model and nothing else) is the one way
  to say which shapes, or which connectors, of a diagram something is about, so that no second filter is
  written. `ShapeFilter` and `ConnectorFilter` are plain data, which JSON keeps: every field given must hold,
  a list in a field means any of its values, and `not` leaves out what it matches.
  `shapeTest(content, filter, strict?)` and `connectorTest(content, filter, strict?)` make the test for one
  diagram. A layer, a zone or a shape that the filter names and the diagram does not have matches nothing,
  which is right for whatever is about every diagram of a document; with `strict` (`StrictLookups`) such a
  name is refused in a sentence. The file also has its comparison of names (`sameName`) and
  `matchShapes`. What somebody wrote is read by `readShapeFilter` and `readConnectorFilter` in
  `src/api/filterRead.ts`, strictly and in the API's sentences; they answer the filter as read, held to the
  catalogue, each concept by its id (`findConcept` in `src/api/conceptNamed.ts`). The operation `updateWhere`
  reads its rule so and hands its own three resolvers in as the strict lookups (`strictIn` in
  `src/api/ops.ts`), but for a rule that says `everywhere`.
- `server/`: a local server (`superglass serve`) that keeps diagrams as `.superglass.json` files in a workspace folder,
  serves the built web app, exposes a REST API over the workspace (list, read, create, apply ops, replace, delete,
  export) and pushes changes to open browser tabs (server-sent events), so a person can watch an agent draw.
  3D exports (PNG, video, GLB) run in headless Chromium through the app's own exporter.
- `cli/`: the `superglass` command (new, list, show, outline, add-shape, connect, apply, layout, export, serve, mcp,
  skill install and more: `docs/cli.md` has every one).
- `cli/host/`: `superglass start` and `superglass doctor` (`cli/commands/host.ts` is the two thin commands). `place.ts`: the one workspace of `start` (`--dir`, `SUPERGLASS_DIR`, `~/superglass-diagrams`). `checks.ts`: pure: what a server said (`/api/health`, `/api/agent/harnesses`) and what was read from this machine's disk become the report's lines, always the same in the same order. `look.ts`: `doctorReport`, the questions to a server and the reads of this machine's disk that the report is made from; it starts nothing and writes nothing. `words.ts`: every sentence. `report.ts`: the printed lines (`--json` is the `Report`). `missing.ts`: what `start` prints of the report: only what is missing or not known, then who can reach the app. `start` runs the `serve` of `runningCommands`, found by its name, and never a second server. `cli/host/installed.ts`: whether this installation is a release (it has `RELEASE.json` at its root) and the lines that differ there (`./superglass`, how Chromium is added). `src/api/shellWord.ts`: `quoted`, a folder or a file written as one word for a shell (`startAgain`, `commandLine`); `cli/host/shellWord.ts` hands it on and holds `PLACE`. `installed.ts`: `commandLine` says how the command is typed in the folder a person stands in (the repository: `npx superglass` in its folder and under it, `superglass` where `npm link` put it on the PATH, else `node <root>/cli/bin.js`; a release: its launcher); `commandName` is `commandLine`'s answer under the name a sentence asks for, and `cli/host/commandName.test.ts` fails where a sentence of cli/ types the name itself.
- `cli/release/plan.ts`: pure: what a release holds: of the packages a built Node side imports, those package.json names, at the lock file's versions, with everything they need (the lock file's closure); what `files` names, the README, the licence and the third-party notices; the two launchers; the package.json made for it; `standsAlone` says what a release folder lacks, never looking above its root; `resolvesInside` says which bare imports of the built Node side do not resolve to a file inside the release. `scripts/pack-release.mjs` is the thin maker: it copies what the plan names, proves the release stands alone, starts `tar` and writes the `.sha256`; `--check <folder>` proves it of an unpacked release.
- `mcp/`: an MCP server over stdio (`superglass mcp`) with tools for the same operations plus a screenshot tool that
  returns an image, so an agent can see what it drew.
- `skills/superglass/`: an installable agent skill (SKILL.md + reference) that teaches an agent to use the CLI / MCP
  server when Superglass runs on the same computer.
- `src/remote/`: the browser side: when the app is served by `superglass serve` it opens diagrams from the workspace,
  saves edits back to disk, and applies changes that arrive from the server. `openWorkspaceDiagram(id)` attaches
  a running tab to a workspace diagram, as `?doc=<id>` does at startup, unless the person has gone on to another
  drawing or asked for another open before the workspace answered: that answer is let go, and the stage stays
  theirs. A tab never writes a different diagram
  over a workspace file: when New, Open or an example puts another document on the stage it lets go of the
  file and says so, whichever of the diagrams inside shapes was open.
- **The AI factory, from outside** (§4.20; `docs/api.md`, `docs/cli.md` and `docs/mcp.md` have the detail).
  The operations that add and update shapes and connectors take `factory` (what a shape does in a run, what a
  connector is), and there are eight more: `setScenario`, `removeScenario`, `setMovie`, `removeMovie`,
  `setWorkKind`, `removeWorkKind`, `setFactory` and `adoptWhatIf` ("Write the what-if into the drawing": every
  change of a what-if is written into the
  shapes and connectors it names and the what-if goes; `adoptChanges` in `src/model/factory.ts` is the one
  implementation, the app's and the operation's). The server answers `GET /api/diagrams/:id/factory` (how the
  diagram will run, and what would not), `GET …/scenarios` and `POST …/runs` (a scenario worked out on the server by
  the same engine, and its scorecard; a run request may name a number of lucks to count over, `withLucks` in
  `src/api/lucks.ts`, §4.25, or hand in the text of a trace file, `importRun` in `src/api/traces.ts`, §4.26). The
  CLI has `superglass factory`, `scenarios`, `scenario` and `run`; the MCP server has `get_factory`, `set_scenario`,
  `remove_scenario`, `run_scenario` and `show_scenario`. A picture or a clip made by the server opens the app in
  Basic unless a scenario is asked for (`server/render.ts`), so a picture of a plain diagram shows nothing of
  the AI factory.
- **The app itself, extended from outside** (§4.21): the routes under `/api/extensions`, the MCP server's four
  tools and `superglass extension`, over the workspace's shelf of extensions.
- **What an outside agent is told.** `src/api/check.ts` is the one check of how a drawing is drawn, for the app and for the three doors: `checkReport(doc, asked)` gives the findings with the diagrams that were looked at, `describeCheck` its text. A door asks `checkAnswered`, which looks a second time with the layers laid apart where findings may come from layers over one another (`src/api/layersOver.ts`). It asks the scene's own pure rules for a name on a shape (`faceLabelBox`, `layoutText`, `fitScale`; src/api/pictureNames.ts asks `wrapLines`, `isSmall` and `nameBlock`: the six crossings `src/layering.test.ts` names for the two files) and writes no copy of them. `src/api/asked.ts` is the one reader of what a read was asked (a query, a tool's arguments, a flag) and refuses a word it does not know. `src/geometry/selfCross.ts` says what one route does to itself (cuts, turns back, length, corners). `src/factory/advice/callAlone.ts` holds the sentence and the fixes of a step that cannot happen though the told work stands where it starts. `src/factory/story/captionFit.ts` is the caption's cut by the stage's own wrap, for whoever writes a story without seeing it.
- **A drawing in which nothing says how work runs.** Whether the findings about running a drawing are listed is read from what it holds, alike for one that was drawn by hand, imported or opened as an example: `saysWorkBy` (src/model/saysWork.ts) walks every diagram of the document once for as long as its lists and the open diagram are the same, and `notMeantToRun` (src/model/notMeantToRun.ts) is true where the walk finds nothing. `factory.picture` is a key of older files: the reader looks at it and keeps nothing of it, so it decides nothing and no file is written with it. The reader's answer says where the key stood as the exact `true` (`oldQuietKey` of `ParsedDocument`), and the window then says once, in the message of that opening, how many findings about running the drawing are listed again (`listedAgainNote`, src/persistence/documents.ts; the Build view hands in the count, so src/persistence holds no adviser; the count is taken from the list that the run store has published for the drawing on the stage, `aboutRunning` over `useRun.advice`, so an opening reads the drawing and asks the rules once whether the key stood or not). The message offers one command made for it (`offersMarkAll`, src/persistence/listedAgainOffer.ts): hidden, with the title of Mark all findings as intended, it runs that command and can run only while the drawing of the message is in front; the command of the message before is taken away when the next is laid. src/factory/picture.ts holds the rest in one place: the table of the findings that are not listed (`whileMarked`), which part of a scenario is worked out (`partWhileMarked`: the first piece of work unless a load is asked by name), whether a shape says its numbers under its name (`saysNumbersUnderName`), and the sentences (`QUIET_LINE` and its kin), which the outline, the check, the design document, the business case and the help of `superglass factory` quote. Play starts a run on every drawing. The factory's answer is asked in parts through src/api/asked.ts (`readFactoryAsked`). What a picture does to names is src/api/pictureNames.ts.
- **A movie by the three doors.** What is too fast in a movie is measured on the film's own picture (src/scene/movie/pace.ts: the shapes in the picture, followed along each way in) and judged by one rule (src/factory/movie/pace.ts, `PACE`); the path names such ways (`tooFast`), and src/api/movieFilm.ts plans that path with no window so that an operation's answer and the movies read back (src/api/movieTold.ts, the factory's answer with "only": "movies") say it. A movie's film and one frame of it are made by the server's export (`what: "movie"`, with `second` a PNG): the page's own recorder in headless Chromium, which for a frame tells the film to that second and keeps that frame alone (`RecordVideoOptions.frameAt`). The server asks src/export/movie.ts which film a movie has before it starts a browser, so the three doors refuse in the dialog's sentence.

**For code that builds on the API**

**The vocabulary** (`src/api`):

```ts
import { applyOps, createFromOps, describeDocument, describeChanges, summarize, catalogue, findConcepts, listAwsConcepts, OpError } from '../src/api'
import { resolveUiActions, readViewState, describeView } from '../src/api'
import type { Op, OpResult, ApplyResult, UiAction, ViewState } from '../src/api'

applyOps(doc, ops)            // → { doc, results, warnings }; pure; throws OpError { index, op, message }
                              //   applyOps(doc, ops, { interface: 'basic' }): connect draws as Basic does (default 'factory')
createFromOps(name, ops)      // a new document from ops (drops the unused starter layer)
describeDocument(doc)         // the outline, as text
describeChanges(before, after) // what changed between two versions, in plain lines (capped at 40 lines and
                              //   24,000 characters): "added shape n12 "Planner" (orchestrator) on "Agents"",
                              //   "moved 6 shapes", "shape theme is now tiles"
summarize(doc)                // counts, and the shape theme
catalogue(theme?)             // kinds, concepts (sized for a shape theme), themes, colours, enumerated values, op names
resolveUiActions(doc, actions, { diagram })   // view actions checked against a document, shapes and layers by id
describeView(view, doc)       // a tab's view state in words
findConcepts('vector store')  // concepts matching every word, best first: the catalogue's and AWS's ('s3', 'agentcore runtime')
listAwsConcepts(theme?)       // AWS's services and their parts as a shape theme draws them: what catalogue().aws.concepts holds
```

`Op` is the union of every operation's type (`AddShapeOp`, `ConnectOp`, …), for building tool schemas.

**The server as a library** (`server/index.ts`):

```ts
import { startServer, Workspace } from '../server'

const running = await startServer({ dir: './diagrams', port: 0 })   // port 0: a free port
running.url                                                         // http://127.0.0.1:53712
await running.workspace.create({ name: 'Checkout', ops })           // the same things the API does, without HTTP
await running.workspace.applyOps('checkout', ops, { by: 'cli', ifRevision: 3 })
const { document } = await running.workspace.get('checkout')
const file = await running.exporter.export(document, 'png', { view: 'iso' })   // { bytes, mime, filename, renderer }
await running.close()                                               // also closes the headless browser
```

`Workspace` works on its own as well (`new Workspace(dir)`: `list`, `get`, `create`, `replace`, `applyOps`,
`remove`, `onChange`), for commands that only read and write files. It throws `WorkspaceError`
(`code`: `not-found`, `conflict`, `exists`, `invalid`, `unreadable`; `status`; `revision`; `opIndex`).
`Exporter` needs an address where the built app is served, which is why picture exports go through a running
server (`startServer`), even a short-lived one.

**Build and tests.** `server/vite.config.ts` bundles `server/main.ts` into `dist-server/server.js`,
`server/agent/startInFolder.ts` into `dist-server/startInFolder.js`, `cli/modelReaderEntry.ts` into
`dist-server/modelReader.js` (the script of the thread in which the command line reads a 3D model file), and
`cli/main.ts` and `mcp/main.ts` into
`dist-server/cli.js` and `dist-server/mcp.js`. The code the four share
lands in chunks next to them, directly in `dist-server/`: the server looks for the built web app in `../dist`
from wherever its own code is, so nothing may sit a level deeper.
`npm run test:server` runs `server/**/*.test.ts`, `cli/**/*.test.ts` and `mcp/**/*.test.ts`
(`server/vitest.config.ts`); `npm run test:mcp` runs the MCP server end to end over stdio (`mcp/smoke.mjs`),
then the built Node side as a process that outlives a build of its own folder (`mcp/built.mjs`);
`tsconfig.server.json` type-checks the three folders as part of `npm run typecheck`.
`dist-server/` ignores itself (it writes its own `.gitignore`).

**How the TypeScript runs.** The server is bundled by Vite into plain JavaScript (`npm run build:server`,
part of `npm run build`), because the sources import each other the way a bundler resolves them. `node` then
runs `dist-server/server.js` directly; packages from `node_modules` are loaded at run time. The `superglass`
command and the MCP server run from `dist-server/` too, and the server shows and takes pictures with `dist/`: a
change to the sources reaches them when both folders are built again (`npm run build`).

**While developing the app:** `npm run dev` proxies `/api` to `http://127.0.0.1:4317`, so the dev server and
`npm run serve` work together (open `http://127.0.0.1:5173/?doc=<id>`). When the Superglass server is not running,
nothing is proxied: the app's one "are you there?" call gets an empty answer, with no errors in the browser
console or in the terminal.

**For code that builds on the command line**

| File | |
| --- | --- |
| `cli/bin.js` | the `superglass` bin: runs `dist-server/cli.js` |
| `cli/main.ts`, `cli/run.ts` | the entry point; `run(argv, io)` finds the command, parses, runs, prints, and returns the exit code. It never throws and never exits, so tests call it in-process. |
| `cli/commands/*.ts` | the commands: each returns `{ json, text, warnings }` and the dispatcher prints one form |
| `cli/args.ts` | reading values off the command line (pure) |
| `cli/where.ts` | server, folder or file: `parseDiagramRef`, `resolveWhere`, `openDiagram` → a `DiagramHandle` with `read`, `apply`, `export`, `remove`, `url` |
| `cli/client.ts` | `ArchClient`: the HTTP API as functions (the MCP server uses it too) |
| `cli/render.ts` | exports without a running server |
| `cli/skill.ts` | installing the skill |
| `cli/vocabulary.ts` | the operations written out for readers (`apply --help`, the MCP `apply_ops` tool); a test holds it to what `applyOps` accepts |

The tests run the
commands in-process against temporary folders and a server on a free port; none uses port 4317 or the real home
folder.

**For code that builds on the MCP server**

| File | |
| --- | --- |
| `mcp/server.ts` | `createMcpServer(backend)`: the tools, resources and prompts, with their schemas (zod) and descriptions |
| `mcp/viewTools.ts` | `registerViewTools` and `registerShowScenario`: the tools that change what the person sees in the app (`get_view` to `say`, and `show_scenario`); `createMcpServer` calls both |
| `mcp/backend.ts` | `Backend`: finds or starts the Superglass server; `call(action)` runs a request against it |
| `mcp/text.ts` | the answers, as text for a model (pure) |
| `mcp/run.ts` | `runMcpServer(options)`: stdio, and shutting down when the client goes away |
| `mcp/main.ts` | `node dist-server/mcp.js` |
| `mcp/smoke.mjs` | the end-to-end check |

The SDK is `@modelcontextprotocol/sdk` 1.x (`McpServer.registerTool`, `registerResource`, `registerPrompt`).
Tool arguments are checked by zod only for their shape: a tool's own arguments are a `z.strictObject`, and one that
the tool does not have is refused. An operation is checked by `applyOps` on the Superglass server, which is where
the helpful messages come from, so an operation, and a shape, a connection or a rule that a tool makes an
operation of, is a `z.looseObject`: the tools deliberately pass its unknown fields through rather than strip them.

### 4.12 Glyphs

`src/glyphs/` holds small line icons that can be printed on a shape's top face and drawn by every exporter:
`glyphNodes(id)`, `glyphMarkup(id)`, `glyphSvg(id, opts)`, `glyphGroup(id, cx, cy, size, colour)` for embedding in
an SVG, `glyphDataUrl(id)`, and `glyphTexture(id, colour, onReady)` (`texture.ts`, three.js). Pure data and
strings, so it also runs in Node. `data.ts` is generated from the lucide icon set by `scripts/gen-glyphs.mjs`
(the list is `names.json`); `custom.ts` holds the hand-drawn ones (ids prefixed `custom:`),
including `custom:explode`, the "this shape has a diagram inside" mark.

### 4.13 Artwork shapes (kind 'art')

A shape can be made of **artwork**: a small picture in a strict subset of SVG (the format is documented at the
top of `src/art/parse.ts`: a root `<svg viewBox="0 0 W D">` whose direct children are simple filled and stroked
elements, back to front; `data-role="body"` marks what takes the shape's fill colour, `data-raise` how high an
element stands, `data-line="canvas"` a line that lies on the canvas beside the picture, `data-height` on the root
how tall the base is). From above (the 2D view and every export) the artwork is drawn exactly as the SVG, but for
a line marked `canvas`, which every painter draws in the ink that reads on its canvas (`paintedArtwork`); in 3D
every filled element is a slab standing on the shape's base, each
later one a step taller, so the picture becomes a layered relief, like a game token. Stroke-only elements are
fine marks lying on top. The shape's name is a caption below it (`KINDS.art.labelPlacement === 'below'`).

- Model: `node.kind === 'art'` with either `node.art` (the id of a built-in artwork) or `node.artSvg` (the shape's
  own artwork as text; wins over `art`). The kind also holds a shape whose body is written as parts (`node.parts`)
  and one that is a stored 3D model (`node.file`). `node.style.fill` is the colour of the body elements; border
  fields do not apply. `node.size.width / depth` scale the artwork; `size.height` is the base height.
- `src/art/` (pure TypeScript, runs in Node too): `parseArtwork(text)` (strict; also the sanitiser for anything
  from outside: it keeps only what the format allows and lists what it dropped), `serializeArtwork(art)`
  (canonical text), `artworkFor(node)`, `packArtwork(id)`, `packArtIds()`, `artworkFromText(text)`,
  `buildRelief(art, size, bodyFill)` → layers (regions with holes, top height, colour, outline) and marks, as
  plain data for the 3D scene and the GLB exporter, `artFootprint(art, width, depth)`, `artFit(art, width,
  depth)`, `artStandingHeight(art, baseHeight)`, `artSvg(art, { fill, size })`, `artGroup(art, placement,
  named?)` and `artDataUrl(art)` for exporters and icons. `artGroup` writes a fill that runs from one colour
  to the next as a gradient only where `named` gives the id of that gradient in the drawing around it (the
  SVG exporter keeps each different run once in the head of its file); without `named` every fill is flat.
- **A picture is fitted into its shape and never stretched** (`artFit`): it is scaled evenly until it fits
  `size.width` x `size.depth` and centred; a shape of other proportions simply has room to spare. Everything
  that draws or measures artwork goes through `artFit` (the relief, the footprint and `artGroup` do).
- **The footprint follows the picture** as seen from its middle: along every direction it reaches to the
  furthest thing drawn that way, so it goes into dents (a connector meets a speech bubble on the bubble, not on
  the air beside its tail) but closes gaps and holes. It is remembered per artwork and size (the same array
  comes back). The four compass points of it are exact.
- **How tall it stands**: `size.height` is only the first slab. `nodeStandingHeight(node)` and
  `nodeStandingTopY(doc, node)` in `model/geometry.ts` give the top of the tallest slab; use them for framing,
  picking and anything placed on top of a shape. `contentBounds` does.
- **Where the name goes**: `nodeLabelPlacement(node)` in `model/defaults.ts` (artwork with `data-label="face"`
  carries its name on the picture; `KINDS.art.labelPlacement` only says where it goes otherwise), and
  `labelOnBackground(node)` / `resolveTextColor(node, background)` in `model/colors.ts` choose the ink for
  whatever the name is drawn on. Use these wherever the node is at hand, not the by-kind lookups.
- The relief has material exactly where the SVG has paint: `toRegions(rings, fillRule)` honours `fill-rule`
  (non-zero is SVG's default), and a mark lies only on what is drawn before it.
- **Shape themes**: the icons are replaced as themes, so that the same factory is seen in several
  themes, each with icons of its own, while the factory does not change. Built-in artwork lives in
  `builtin/<theme>/iconSet/<concept id>.svg`: each theme is a pack (`builtin/README.md`) whose
  `superglass-pack.json` gives its name, its description and its order. A diagram has one
  theme, `doc.settings.shapeTheme` (`shapeThemeOf(doc)` in `model/themes.ts`; `'classic'` = the basic shapes,
  and what documents that do not say are). `shapeThemes()` lists them; `conceptLook(concept, themeId)` in
  `model/defaults.ts` says how a concept looks in a theme (kind, artwork id, size, style). `createNode` makes a
  concept shape in the theme it is given (`useDoc.addNode` passes the diagram's). **Switching theme**:
  `useDoc.getState().setShapeTheme(id)` re-skins every concept shape in every diagram of the document in one
  undo step and changes nothing else; colours and proportions the user changed are kept (`restyleNode`).
  `node.art` is `"<theme>/<concept id>"`. Built in: `tiles` ("Icon tiles", the default),
  `notation`, `schematic` and `slate` (each written whole by its generator in `scripts/themes/` from the
  catalogue and the shared table of signs, `src/art/signs.json`: one sign for each concept, with its reason,
  which `check-glyphs.mjs` checks and `glyph-sheet.mjs` draws as a sheet; beside the three generators stand
  what one words its grammar with, `notation-grammar.mjs` and `schematic-style.mjs`, draws a sign from,
  `slate-glyph.mjs`, and measures with, `slate-measure.mjs` and `schematic-squint.mjs`),
  `pictograms`, `factory-floor`,
  `silhouettes`, `hand-drawn` (the Pictograms drawn again by the pen of `src/freehand`: `scripts/themes/hand-drawn.mjs`
  writes it whole), and `classic`. A zone concept never becomes a picture. The size
  of a name carries over in proportion on a switch, like the size of the shape (names under pictures are set
  at 17, names inside basic shapes at 15), so switching there and back gives the same document. For tests,
  register a theme at run time: `registerShapeTheme({ id, name, description }, { '<concept id>': svgText })`
  (the example artwork is `src/art/testing/robot.svg`), then `setShapeTheme(id)`. That call in
  `src/art/registry.ts` is the one way a set comes in (the packs of `builtin/` that bring an icon set,
  named by `src/art/shippedSets.ts`; a set a person or an agent adds while the app runs; a test's own); it
  answers the function that
  takes back what the call brought. A set that is added while the app runs is an extension of the kind
  `icons`: §4.21 has its check, its grammar and what a drawing keeps while its set is away.
- `scripts/art-check.mjs <folder>` checks theme artwork with the app's own check of an icon set (§4.21: the
  parser must have nothing to say of a picture, and the set's rules hold); `scripts/art-sheet.mjs
  <folder> --out sheet.png` draws a contact sheet with a 3D relief preview.
- Outlines: use `nodeFootprint(node)` from `geometry/outline.ts` wherever the node is at hand (connector anchoring,
  picking, ghosts): for artwork it is the artwork's own outline, and for a box whose style says a `radius` the
  outline with that corner. `footprintOutline(kind, …)` only knows the basic kinds, and a radius only where one is
  handed in. The hover and selection marks of a shape made of artwork follow what the picture paints
  instead, one loop round every separate part (`artOutlines(relief)` in `src/scene/nodes/artOutline.ts`): the
  footprint closes every gap, so traced as a line it cuts across the stage to whatever stands apart from the
  body.

### 4.14 Connector ends: any point on any side

A person moves an end of a connector to another point of its shape, or to another shape, by a click on the
end, which takes it in hand, and a drag.

- Model: an `EdgeEnd` holds `nodeId`, `side` and `offset?` (and the `inside` and `insideAt` of §4.10).
  `side` is `auto`, a compass side (`n`, `e`, `s`, `w`: sides of the stage, north being the top of the page,
  however the shape is rotated) or `up` / `down` between layers. `offset` (-1 … 1) is where along a
  compass side the end attaches: 0 the middle, -1 the west end of the north and south sides and the north end
  of the east and west sides, 1 the other end. Absent means the middle, or a lane of its own where the router
  spreads ends apart: connectors that join the same two shapes, and a connector that arrives on a side where
  another leaves. An end with an offset stays where it was put and takes no part in the lanes, but for
  connectors that join the same two shapes at the very same places: they would lie on one line from end to
  end, so each gets a lane beside that place. The store drops
  `offset` when the side is not a compass side. An end may also hold `rise`, over 0 up to 1: how high on the
  shape the connector meets its side, as a share of the height of the shape (0.5 the middle, 1 the top).
  Absent means near the foot. The router reads it through one function of `src/model`, and the store drops it
  when the end is given another shape. In the 3D view an end let go on the wall of a shape that stands tall
  (`hasTallWalls`) takes its `rise` from the height at which the pointer meets the wall, and on the top face of
  the shape, off its middle, it stands at the top; the foot, the middle and the top of the wall hold it as the
  middle and the ends of a side do, and an end moved on its own shape where the pointer says no height keeps
  the one it had. The three heights and the three places across a side are one list each (`WALL_RISES` and
  `SIDE_HOLDS` of `scene/handles/attach.ts`); three by three they are the nine places of a wall
  (`scene/interaction/wallPlaces.ts`).
  In a file, a connector with such an end on a rotated shape
  carries `"sides": "stage"`; without it the file is an older one, and the end is read once in the shape's own
  frame and tied to the side of the stage where it stood (`tiedToStage` in `geometry/stageSides.ts`). That
  reading changes nothing a person has to save. Only a saved text can be an older file: a drawing handed over
  as an object (a server's answer, the result of an operation) says sides of the stage. A whole drawing that
  a door answers as an object (`GET /api/diagrams/:id`, `show --json`, `get_diagram` with `json`) carries the
  mark on the same connectors as its file (`documentAnswered` in `model/validate.ts`), so an answer that is
  written down as it came is a file of now. An earlier copy of the
  app does not know the mark and draws such an end on the shape's own side. A file that it saved without the
  mark opens here as that copy showed it; one in which it kept the mark opens here with the end on its side of
  the stage, wherever that copy showed it. The reading of an older file has three limits. At a turn that is
  no quarter turn, connectors that joined the same two shapes side by side open side by side, each in its
  lane, and a lane may stand a few units from where it stood; where one connector arrived on a side by which
  another left, the two stand at one place of that side. An end with no side of its own (`auto`) on a rotated
  shape has nothing to tie: the stage plans it anew, and it may leave by another side. On a person and an
  actor an end may stand up to 29 units from where it stood, and at the tip of a diamond or of a hexagon up
  to 3.
- One source of truth for the point: `sideAnchor(outline, side, offset)` in `geometry/outline.ts`, asked of
  `standingOutline(node)`, the outline of the shape as it stands (about its centre;
  where a line coming straight in from that side at that position first meets the outline, so it lies on the
  slanted edge of a diamond and on the picture of an artwork shape; offset 0 is `outlineExit` straight out of
  the centre). `nearestAnchor(outline, point)` is its inverse: the side and offset nearest to a point.
  The router asks `sideAnchor` and the end handles ask both; the connection dots ask `outlineExit` through a
  `sideAnchor` of their own (`scene/interaction/dots.ts`), and the exporters draw the router's routes.
- **Dragging an end** (handles module; `scene/handles/edgeDrags.ts`). Selecting a connector shows a round handle
  on each end. Dragging one: over the **middle** of a shape (its outline shrunk to a half about its centre,
  `MIDDLE_PART`) the end attaches automatically (`side: 'auto'`, the whole shape lights up); **anywhere else on the
  shape, and within 12 px outside it,** it stands on the outline beside the pointer AND STAYS THERE, unless it is
  nearer than 12 px along the outline to the middle of a side, which then takes it, or to an end of the side it
  would stand on (`offset` -1 or 1: a corner of a box), which holds it the same way; at a corner, where two sides
  end, an end that is moved stays on the side it is on (`attachmentAtLocal` in `scene/handles/attach.ts`; Mod turns
  the snap and the dots' hold off). While an end is carried the shape it has
  found shows its four dots, and a dot takes the end where it is DRAWN (`askDot` of
  `scene/interaction/view/dotTake.ts`; the dot that has hold is drawn larger before the button is let go).
  While that end is on a wall of a shape that stands tall, the wall shows its nine places as small rings under
  the dots, and the one that will hold the end is a lit disc: `landCarried` writes the wall beside the dots
  (`carriedOnWall` of the visuals) and `view/WallMarks.tsx` draws it, one wall at a time. A mark takes no ray;
  a place that the body of its shape hides is not drawn (of a wall at the back the three of the top edge are,
  of a round shape those turned to the eye), and a wall seen so small that two marks would touch shows the lit
  one alone. Nothing of it at rest, from above, with a dot's answer, or for the arrow of a diagram inside, whose
  end keeps no height. This
  works on another shape AND on the shape the end is already on (that is how an end is moved to a different point of
  the same shape). Which shape shows its dots, and for how long, is one answer for the shape under the pointer and
  for the shape a carried end has found (`offersDots` and `nearDots` of `scene/interaction/dotsUp.ts`): write no
  second. The connector re-routes live while dragging; releasing over a shape keeps it, releasing on empty
  space or pressing Esc puts everything back. The shape at the other end is not a target. One undo step.
- **One line while an end is carried** (`scene/handles/carried.ts`). While a carried end is over nothing it
  can attach to, the stage draws that connector to the pointer in its own routing (`routeToPoint` of
  `src/geometry/routing.ts`) and nothing of the line it was; the document keeps the connector as it was
  meanwhile. That route is found by the steps every route is found by, but on its own: in no lane and off no other
  connector's line, round the shapes on its way, the shape its end left among them (between two layers too:
  `fieldInTheAir`, `builtClearOf`), and with nothing laid into the document, so
  `getRoutes(doc)` answers what it answered and no other connector swerves. **The rule a maintainer keeps: whatever
  is DRAWN on or along a connector asks `drawnRoutes(doc)`** (`useDrawnRoutes` in a component), so that it travels
  with the line: the line with its arrowheads and text, its handles, its tags, the work and the data flow on it, a
  callout, the end marks and the card of a wait on a connector among them. Whatever picks, frames or edits asks the
  router (`getRoutes`), which works on the document. `carried.list.test.ts` holds the whole list by name:
  eleven files.
- **The name of a rotated shape stays level.** A rotation turns the body of a shape, its picture and its
  outline. Its name reads left to right on the stage, in the 2D view and in 3D: in the middle of the face, inside
  the north-west corner of a zone, or centred under the lowest point of the shape as it stands, with the usual
  gap. The room that wraps the name is the room of the shape as it stands (`standingSize`): after a quarter turn
  its width and its depth have changed places. The SVG, PDF and slides exports ask the same answers
  (`nameOnStage`, `standingSize`, `standingFaceSpot`) and lay the name level, beside the turned body of its
  shape. The 3D model export lays the name turned with its shape.
- **Under a shape that has its name written underneath**, the whole strip from its outline down to the bottom
  of the name (the gap between a picture and its name included) is that shape's south side for an end that is
  dragged or a new connector that is let go there (`findLanding` in `scene/handles/dropTarget.ts`, which the
  interaction module's connect gesture also asks; the strip is `nameOnStage` of `scene/nodes/labelLayout.ts`,
  the one answer for whatever must know where a name under a shape lies): the end attaches to the south
  side level with the pointer (snap to the middle as elsewhere), and its handle runs on the end of the line,
  below the name. Level with the pointer is measured on the level connectors attach at (`edgeAttachY`), which
  in the 3D view is not where the pointer's ray meets the layer. `findLanding` asks, in this order: a dot of the
  shape whose dots are up; the shape under the pointer or just off it (within 12 px of its outline, measured to the
  outline itself; under its name the same, and the readable name that the stage draws under a shape is its name too;
  between two outlines, and between two names, the nearer has the end); and, where that finds no shape, the nearest
  dot of any shape. On the way from the shape whose dots are up to one of those dots (within the dot's reach of the
  straight line from the middle of the shape to the dot as it is drawn) that shape keeps the end, and a neighbour
  takes it only where the pointer is on the neighbour itself; beside that way an end let go just outside a
  neighbour, under its name or on a dot of it lands there. Over the middle of another shape that shape has the end,
  whatever dot is drawn there. Both drags ask it through one door, `landCarried` of `scene/interaction/carry.ts`.
  A zone has its turn after every shape that is no zone: where those give no landing, the zone whose frame, title
  or empty ground is under the pointer takes the end by the same rule, and of zones that lie in each other the
  innermost (`shapeBeforeZone` and `innerOfZones` in `scene/handles/underPointer.ts`, which `pickNode` reads too).
  Who takes an end at all is one question, `takesEndFrom` in `scene/interaction/takesEnd.ts`: a shape or a zone
  that reacts, but no zone that the shape at the other end stands in, which stays empty space for that connector.
- **Activating an end without selecting first** (interaction module): pressing on the last few pixels of a
  connector that is not selected selects it and starts the same drag in one gesture; a plain click there just
  selects it, with that end's handle lit.
- Keyboard and panel: with one connector selected the inspector shows, for each end, the shape, the side
  and the position along it (a slider from one end of the side to the other, with "Middle"); `edge.endsAuto`
  ("Attach ends automatically") resets both ends. In the interface the sides are called Automatic, North side,
  East side, South side, West side, Top face and Underside, in both views, so that a side of a shape is never
  mistaken for the 3D view's top and bottom.
- Files: `offset` is validated (-1 … 1, only with a compass side) and round-trips. `rise` is validated
  (over 0 up to 1) and round-trips. API: `connect` and
  `updateConnector` take `fromSide`, `fromOffset`, `toSide`, `toOffset` and can re-attach an end to another shape.
- **How connectors keep out of each other's way** (all of it `getRoutes(doc)` in `src/geometry/routing.ts`:
  deterministic, the same for the app, the exporters and the API). Orthogonal and curved routes go round the
  other shapes of their layer, or of both layers where a route joins two (`inTheWayOf`), which lie over one
  another on the plan, and round the names written under shapes; a straight connector is a straight
  line by the user's choice. Where the middle of an orthogonal route would lie on the line of a connector that
  joins two other shapes, or of one that shares a shape with it and runs the other way, it is moved a lane
  (14 units, `ROUTE_METRICS.laneSpacing`) aside. Connectors that fan into a shape or out of it share the
  middle of its side; where one arrives on a side and another leaves by it, the two stand a lane apart on that
  side. A route through bend points is left alone.
- **An end is none, an arrow, a dot or a bar** (`ArrowHead`; `ARROW_HEADS` in `model/choices.ts`). A bar is a
  box across the line whose far face lies against the shape (`placeHead` in `scene/edges/layout.ts`), a filled
  outline in the flat exports (`headPath` in `export/flat/connectors.ts`) and a short line of its own on a
  slide, since PowerPoint has no such line end (`addBars` in `export/flat/pptxConnectors.ts`). It is laid by `barSeat`
  (`src/ui/connectors/look/barFacing.ts`: pure geometry, so that the stage and every exporter ask the same
  question of a shape): square to its line at the end, else along the outline of the shape it touches, and
  across a dent the end stands in. The layout says whose end it is (`HeadPlacement.of`), and the flat picture
  is handed how each bar lies (`FlatConnector.startFacing`, `endFacing`). Tests:
  `scene/edges/layout.bar.test.ts` holds where the layout puts a bar and where its line stops;
  `src/ui/connectors/look/barFacing.test.ts` how a bar faces where its connector meets a shape, on every
  connector of the drawings that ship too; `src/export/bar.test.ts` and `bar.slant.test.ts` the bar in the
  flat picture, on a slide and in the 3D file; `src/ui/connectors/look/bar.test.ts` that no connector gets a
  bar by itself and that a run is what it was. The bar over selected connectors sets both ends to an arrow in
  one click (`BothEndsButton` in `ui/inspector/toolbar/ConnectorTools.tsx`): one call of `patchEdges`, as
  "Arrowheads" sets one end; it reads from the document whether every selected connector has both and keeps
  nothing of its own, so a click on the pressed button sets the start to none.
- **The size of a label's text.** A connector may say its own (`style.fontSize`), a drawing says one for every
  connector that says none (`settings.connectorFontSize`), and where neither does the size is 13.
  `connectorTextSize` in `src/model/textSize.ts` answers it, and whatever draws, measures, exports or checks a
  label asks there: the stage, the label's editor, where a pointer finds the label, the flat exports, the 3D model
  and the check. The bounds of a text size, 1 to 1000, stand beside it. So a connector follows its drawing when it is
  drawn. Larger text and Smaller text step a selected connector from the size at which it is drawn, by
  `steppedConnectorTextSize` in `src/commands/styleOps.ts`, and write the connector's own size.
  The names of the layers follow their drawing in the same way (`settings.layerFontSize`, 14 where it says none; `layerTextSize`
  in the same file): the plate of a name on the stage grows with its letters, and where the camera stands so far off that
  they could not be read it is drawn larger, the more so the larger its drawing says it is (`tabGrowth` in `src/geometry/layerNameTab.ts`). Where the plate hangs is `src/geometry/layerNamePlate.ts`, which `src/api/fittedScale.ts` reads too: it reckons without a window how large a 3D picture draws the diagram, for the sentence about words that are too small. The fit, the frame of a picture and the 3D model read the same number.
  In a picture of the whole diagram a name that would lie on a shape, a line or another name moves along the edge of its sheet to the first clear
  place, and is drawn smaller where there is none (`src/export/namesAside.ts`). A film keeps its names where the stage has them.
  A shape goes on saying its own size (`style.fontSize`): it is resized when the number of its drawing
  changes (`settings.shapeFontSize`, 15 where the drawing says none), by the one function `withShapeTextSize` in
  the same file, which sizes every text on every shape of the document in the same share. A file's number is
  kept where the field of a text size could have written it: 6 to 200 at one decimal (`TEXT_SIZE_FIELD` in the
  same file, which the field asks too). One with more decimals is rounded to one, and any other is left out with
  a sentence, so the drawing stands at 15 and the field shows a number that it can write. The store's action
  (`setShapeTextSize`) writes nothing where the new number would bring a text that stands inside the bounds to
  one of them (`boundMetBy` in the same file): it answers which bound, the part of Settings says one sentence
  that names the number that stands, and the field shows that number again. The operation
  `setSettings` takes the number as `shapeFontSize`, from 6 to 200, and asks the same two functions. A new shape comes at the usual
  size of its kind in the share of its drawing: `createNode` asks `newShapeTextSize` where its maker hands it
  the drawing (`drawing` of its input), and a maker that says a size keeps it. A copied piece keeps
  the size of a connector and of a shape's name by those bounds (`parseEdge` and `nodeStyle` in
  `src/commands/fragment.ts`). Reset this tab to
  defaults in Settings writes no drawing: the part of the drawing's size answers it with `KEPT_IN_THE_DRAWING`
  (`src/ui/settings/part.ts`). Where a label larger than 13 lies on a shape, the sentence of the check also
  names the property that says the size. The plate keeps its padding and its corner at every size; in the
  flat exports the width at which a label wraps grows with the size.
- **A label's place along its line.** A connector's label stands where the router puts it (the middle of the
  longest leg, else the middle of the line) until a person drags it along the line: `EdgeItem.labelAlong` is
  then a share of the route's length, 0 at its start and 1 at its end, read by the router in one place
  (`toRoute` in `geometry/routing.ts`), and everything that draws or asks for a label follows
  `RoutedEdge.labelAt`. The share is of the line as it is routed, so the label keeps its place along the line
  when shapes move. The drag (`scene/handles/labelDrag.ts`, with the pure rules of
  `src/ui/connectors/look/labelPlace.ts`) keeps the plate out of the first and the last 8% of the line's
  length (`LABEL_CLEAR`), and of more at an end where the plate would otherwise lie on the shape the line ends
  on or on the arrowhead or the dot it ends with (`clearShares`), and gives the place back to the app within
  8 px of the app's own (`LABEL_MAGNET_PX`): nothing is stored then. On the screen the plate also stays clear
  of whatever takes a press at the line's end, the end's handle and the shape's connection dot: 26 px for a
  mouse (`END_TAKEN_PX` in `labelDrag.ts`). On a selected connector the plate is the label's to press: the
  faint dot in the middle of a leg and a bend point's handle are not offered where they would lie under it
  (`underLabel`), and a bend point that stands beside the plate is grabbed on its dot only (`overLabel`). A
  text keeps the place a person gave it also where that place could not be given at
  the present zoom, and on a line too short on the screen it stays and the app says why ("Zoom in to move this
  text."). An emptied text forgets its place. The operations that make and update a connector
  take `labelAlong` as well, and name a bar wherever they name an end (`docs/api.md`). Tests:
  `scene/handles/labelDrag.test.ts` holds the drag itself, against the real drag, the real stores and the
  document's own router; `src/ui/connectors/look/labelPlace.test.ts` every other place the share is read or
  written: the numbers, the router's one expression, a file, a new connector and a copy, Reverse direction,
  the emptied text, a run and an SVG.
- **Very short connectors.** A connector's text is drawn under its handles and under a shape's connection
  dots, and what a person sees on top takes the press. So a connection dot that would hide a connector's text
  gives way to it, and while a selected connector's line is too short on the screen to show its text between
  its two end handles, those two handles are not drawn (`src/scene/handles/shortLine.test.tsx` holds it); a
  connector with no text keeps its handles at every zoom.
  At rest a dot is offered only where its whole drawn disc lies on no other shape's face (`dotOnAnotherShape`,
  view/dotTake.ts: its middle and its rim, 5.5 px out, as the camera sees them; asked anew in every frame): a
  dot that is drawn takes a press anywhere on its disc, one that is not drawn takes nothing. (Known: a dot that
  stands under a shape's name may leave or lie dead as the pointer comes.) Its reach beyond
  the disc gives way on a neighbour's face (`askDotAtRest`). A dot that either rule holds back at rest says so
  as it is placed (`sayHeldBack`, view/dotsHeldBack.ts). The shape's card says it first, in one line at its
  foot (`useDotsWordsOf`); the status line says it once the pointer has rested on the shape as long as its
  card waits, with nothing selected, no run playing and no window open, in the place of the sentence of rest
  alone (`useDotsWords`, the voice `dots` of `statusHint`; `ZOOM_FOR_DOTS` of src/pointer/words.ts), in both
  interfaces. Where no dot is held back the card's line says how a connector is pulled out of a dot
  (`DRAG_A_DOT`), of a shape that is not selected and until the person has pulled a dot twice (`dotsLearned.ts`).

### 4.15 Things arriving and leaving

The stage shows a person each shape and connector that is added to the diagram or removed from it, with an
animation.

- `src/scene/liveChanges.ts` (foundation) follows the document and knows what is **arriving** and **leaving**:
  whenever shapes or connectors are added to the diagram on the stage or removed from it by anything other than
  a drag in progress (an agent drawing through the API, another tab, paste, undo and redo, a shape dropped with
  a click). Not for another document or another diagram coming onto the stage, during an export, during an
  explode / collapse, or with reduced motion: then everything simply is where it is.
- It draws nothing. Readers call, in their frame callbacks: `nodeArrival(id)` and `edgeArrival(id)` (0 … 1,
  linear; 1 for anything that is not arriving), `leavingNodes()` and `leavingEdges()` (what was just removed,
  each with the document it was last part of and a progress 0 … 1), with `easeOutBack` / `easeOut` for the
  curves. Timing lives there too (`ARRIVE_MS`, `LEAVE_MS`; a batch arrives staggered, a connector once its
  shapes are nearly there). While anything is on its way that file keeps the canvas rendering. What a
  story's step or a phase brings onto the stage (the shown set, 4.17) arrives, and what it takes off leaves, in
  the same way (`noteShownChange`). What it takes off while it was still arriving leaves only as far as it had
  been drawn: a shape or a connector whose turn to arrive had not come makes no leaving picture, and one that
  was part of the way in begins its leave as solid as it had become (a step of a story taken back while its
  part is still arriving).
- **nodes**: an arriving shape grows from about 60% to its size with a small overshoot while it fades in (its
  name with it); a leaving shape is drawn for a moment longer, shrinking a little and fading, and cannot be
  picked. **edges**: an arriving connector draws itself from its source to its target, its arrowhead and label
  appearing as it gets there; a leaving one fades. **flow**: no packets on a connector that is still drawing
  itself. **stage**: while the view is framed automatically (the user has not moved the camera since the last
  fit), it eases to keep everything in frame as things arrive; otherwise it stays put. A shape that arrives
  inside the frame leaves the view where it is, and it is the shape that counts, not the name under it: one
  just dropped stays under the pointer, and the next fit brings its name clear. What lands outside is followed,
  and only by backing off. That is Basic's rule (`followContent` in `src/scene/stage/Rig.ts`).
- **In AI factory the factory a person builds stays in view by the least move of the camera**
  (`Rig.keepInView`; the rule is `leastMove` of `src/scene/stage/rig/keep.ts`, pure). What is in the room
  already moves nothing. Else the camera moves just far enough at the zoom in hand: a pan without a lens, and
  through a lens a slide over the ground, which keeps its height, its distance and its angle. Only where the
  room cannot hold the shapes at that zoom does it back off, just far enough, and it never closes in. The room
  is the part of the stage that nothing of the interface floats over, less the bars' strip (`roomToKeepIn`).
  **The rule a maintainer keeps: it is the one rule for a shape that a command made or walked to, for one the
  pointer pulled out of a dot and for whatever arrives while the framing is the automatic one.** A command
  asks it through `revealNodes` of `src/commands/context.ts` (`bridge.camera.fit(ids, { least: true })`), and
  the rig asks it for an arrival (`followArrival`); write no second way of bringing a shape into view. From
  the first arrival a hand is at work, and by itself the rig never closes in on a hand at work
  (`frameByItself`): the framing of everything for a stack that changed or a card that came or went is put
  off or left unmade where the view may stay as it is (`framingByItself` of `rig/hand.ts`) and comes no closer
  than `closestByItself` allows. The first shapes on an empty stage are built where the camera stands, and that
  is the size the drawing comes back to (`firstOnStage`). `rig/keep.test.ts` and `rig/hand.test.ts` hold the
  rules with no scene.
- **A view can be kept and given back exactly** (`CameraApi.keepView`, `giveViewBack`, `forgetKeptView`; the
  rules are pure, `src/scene/stage/rig/viewKept.ts`). `keepView(taken)` keeps, once, where the camera is going
  and everything the rig remembers of that framing (whether it is the automatic one, what it was made for, the
  size and place a line begun on an empty stage comes back to, a hand at work, what the zoom's read-out says,
  the layers' fade); it refuses while the camera is not the person's or their own move still runs. While a view
  is kept every `fit` is the keeper's going, the rig frames nothing by itself, and what arrives is owed at home.
  `giveViewBack()` puts the memory back at once and takes the camera home with the fit's own move; with
  `animate: false` the camera is home when the call returns. A move of the person's (wheel, drag, key, change of
  view, a pose, another document or diagram) drops the kept view and tells `taken` once; from the call of
  `giveViewBack` a fit is the person's again. A capture that begins gives the kept view back first.
- **Shapes that move** because of someone else's change (an agent's `layout`, another tab) glide: the browser
  side of the server (`src/remote`) puts such a change on the stage through a short tween of the document
  itself (positions, lift and size interpolated over about 380 ms, without history and without saving the
  in-between states), so connectors stay attached all the way. Undo and redo jump. A glide ends the moment
  the person presses a mouse button or a key (not keys typed into a text field): the shapes land before the
  press does anything, a gesture opened on an in-between frame is re-based on the version it was heading for
  (`useDoc.rebaseGesture`), and no in-between frame is ever an undo step, on the stage after Esc, or saved.
  No glide starts while a button is down.
- **Flags on what others changed**: the page keeps them in `src/store/flags.ts`, and one function lets a
  change in, `noteOutsideChange`, which the link to the workspace calls with the two versions of the file
  when somebody else changed it, and the tabs call as a workspace diagram's tab comes back, with the copy that
  the tab kept (`src/ui/docTabs/swap.ts`); a person's own change never passes it. `ChangeFlags` (`src/scene/flags`)
  draws a red pennant on every changed shape of the open diagram that is drawn: one instanced mesh and one
  draw call for all of them, sixty at the most (`MOST_FLAGS`), each at the first of its places (`flagFeet`: a
  quarter along the north edge of its shape from the west, then its south-east and its south-west corner)
  that is free by `markStands`. With no flag, nothing of it is in the scene.

### 4.16 Agent chat: building with an agent

A person builds with an agent in the chat of the side panel: the local server starts an agent program that is
installed on the person's own computer, and the agent reads the diagram on the stage and changes it through
the app's MCP tools. An empty chat starts with how to connect an agent of the person's own
(`src/ui/agent/OwnAgent.tsx`): the steps `skill` and `tools` of `connectSteps` for the agent in use, and one
line at its end once the server says both are there (`skill.found`, `mcp.found` of `GET /api/connect`) or the
person put them away.

How it fits together:

```
side panel "Agent" ──POST /api/agent/…──▶ local Superglass server ──spawns──▶ harness (claude -p, kiro-cli, codex…)
        ▲                                        │   ▲                         │
        │  event stream: text, tool activity     │   └── MCP tools / CLI / API ┘  (the same server)
        └────────────────────────────────────────┘
stage ◀── the diagram's own event stream: document changes (they animate in, §4.15) and UI actions
```

- **Only with the local server** (`npm run serve`, `superglass serve`): a browser cannot start programs. Without it
  the panel says so and shows the one command to run. A diagram that lives only in the browser is first saved
  into the workspace, since the agent works on workspace diagrams: by itself as the chat opens, and by one
  button where it is not (an older server, a save that failed, a diagram that took the stage while the tab
  was already in front, a diagram whose file was deleted from the workspace while the tab showed it). What
  is typed or pasted in the panel while no message box stands is the message's, never the drawing's. A
  tutorial's practice drawing (§4.22) is never saved there and never offered that button. While its tutorial is in hand and the server takes a turn about one,
  the tab is a chat about the tutorial (`AgentPanel.tsx`; §4.22, "Ask the agent"); otherwise the tab says what
  the drawing is and where an agent does draw (a diagram of the person's own), and has one button, the way
  back to the Design tab (`PracticeDrawing` in `src/ui/agent/States.tsx`). The chat's key, printed on that button,
  leaves at its first press wherever the keyboard is while the button is on the screen (`data-agent-back`;
  `toggleAgentChat` and `leaveAgentChat` in `actions.ts`). A control outside the chat that hands the agent a
  question copies it where nobody can be asked: `agentCanBeAsked()` in `asking.ts` says yes in a practice tab
  (`practising`) only while a tutorial is in hand and the server has said that it takes a turn about one
  (`canBeAskedHere`).
- **agent-runner** (`server/agent/*`, mounted by `createAgentService` at `/api/agent`; `docs/agent.md`):
  - `GET /api/agent/harnesses`: the harnesses this server can run, which are installed, and the default; and
    `tutorials: true`, by which a tab knows that this server takes a turn that is about a tutorial and no
    diagram (such a turn carries `tutorial: { lines }` in the place of `diagram`; `Subject` in
    `server/agent/index.ts`, §4.22).
  - `POST /api/agent/chats/:chatId/turns` `{ diagram, message, harness?, ui }`: starts a turn. `ui` is what the
    person is looking at: selection, active layer, open inner diagram, view mode, shown / focused sets.
    A turn may name what its agent is given of the web (`web`: `links`, `web` or `none`;
    `server/agent/web.ts`). At `links` the hosts are read from the person's message by one rule (`hostsOf` of
    `src/api/webStands.ts`), and only a built-in recipe's own function (`HarnessRecipe.web`) makes arguments
    of them; with any of the web given, Claude Code's recipe also denies the fetch this computer's own names
    (`OWN_NAMES`). A turn about a tutorial and a recipe that is given
    no web refuse it. Words the app writes into the message box or onto the clipboard pass `addressesBroken`,
    so that no name in a drawing gives the agent a site. A turn also names the words the app wrote into its
    message (`suggested`, `src/api/suggestedWords.ts`; the box keeps them, `src/ui/agent/appsWords.ts`). The
    person's style guide is one plain text file of the workspace folder, read at every message and written by
    Settings and, when the person's own message asks for it, by the agent's one tool (`server/agent/style.ts`):
    the tool's rule is asked of the message whole and of the message without the app's words.
  - `GET /api/agent/chats/:chatId/events`: the turn as a stream: `began` (how the agent takes the chat up: in
    its own session, told the last part of the chat again, or a first turn), `text` (what the agent says, as it says it),
    `activity` (one plain line per thing it does: "Added 3 shapes", "Read the diagram"; `server/agent/activity.ts`
    writes them), `error`, `done`.
  - `DELETE /api/agent/chats/:chatId/turn`: stops the agent (the whole process group).
  - **Harnesses are fixed recipes chosen by name**: Claude Code (`claude -p`, the default), Kiro CLI, Codex
    CLI, Gemini CLI, plus any defined in the server's own config file (`agent.json` in the workspace folder, or
    `--agent-config`). Each is a program and an argument list with places for the prompt, the MCP config and
    the session to resume; programs are started without a shell. **A request never carries a command**: the
    browser can pick a harness by name, and name paths in two fields alone, the folder the agent is started in
    and files under it that the message is about (`folder` and `files` of a
    turn about a diagram: the folder is the working folder of the process and never an argument of the agent's program;
    `server/agent/folder.ts` checks it whole before anything is started, and on macOS and Linux with Node
    26.1 or newer the server starts its own launcher there,
    `server/agent/startInFolder.ts`, which BECOMES the program (`process.execve`, handed the turn's
    environment by name; the launcher's own `node` is started without `NODE_OPTIONS`, which the program gets
    back as it was, carried under `SUPERGLASS_LAUNCHER_NODE_OPTIONS`: a variable of the person's own by that name
    does not reach the program) only where it finds itself standing in the folder that was checked, so that no process
    stands between the server and the agent; where the launcher is not used (`becomesProgram` of
    `server/agent/folderRule.ts`, the one question: every system but macOS and Linux; every Node older than
    26.1, from which on Node's own page says that a call that fails answers instead of ending Node; a nightly
    or a release candidate of Node; from the sources a Node that does not run a `.ts` file) the program is
    started on the folder's path; the launcher is tried on Linux with Node 26.13 only). Together with the
    server's own rules (answers
    only local host names, refuses pages of other origins) this is what keeps a web page from running programs
    on the machine. The agent is given the Superglass MCP tools (and its own sub-agent tool where it has one) and
    nothing else of its own but what a turn is given of the web (Claude Code alone, by the chat's row "Web":
    `WebFetch` for the hosts of the person's message, or `WebFetch` and `WebSearch` for the whole web;
    `claudeWeb` of `server/agent/harnesses.ts`): no file editing, and no shell but Codex CLI's own, which its
    recipe holds to a read-only sandbox. In a folder a turn names, Claude Code is given its three tools that
    read in place of its sub-agent tool (`Read,Glob,Grep`), locked to that folder for that run, with
    every tool that writes or runs denied by name, and every tool of the web but the one that turn is given;
    the server writes nothing
    there, and what it writes and removes stays a chat's own working folder.
  - **Context on every turn**: an outline of the diagram on the stage (`describeDocument`), what is selected and
    shown, and what changed since the agent's last turn (shapes, connectors and loops added, removed, changed: a diff
    of the two documents in words), then the person's message. The agent reads more through its tools.
  - Chats continue: a harness that can resume a session is resumed; otherwise the earlier turns are summarised
    into the prompt. Several chats can run at once, on the same or different diagrams.
  - **In AI factory** a turn's `ui` also carries what the tab says of that interface (`FactoryUi` in
    `server/agent/context.ts`: the view state's fields `appMode`, `factoryView`, `scenario`, `playing`,
    `time`, `beat` and `run`; `part`, `whatIf`, `lens`, `presenting`, `following`, `picked` and `toFix`; of
    what work waits for, `bottleneck` and `waiting`; one sentence of the tab's own for what is in hand,
    `inHand`; where `factoryView` is the id of a view that was added to the app, the server keeps it as
    `added`, §4.21). The context gains at most seven lines from them (`factoryLines`): the scenarios by name; the
    view, the scenario in hand with its part, the what-if and the lens on the stage, and where the playhead
    is; what the person has in hand; the bottleneck of the load on their stage where it is not what is in
    hand, and what work waits for at their playhead; the what-ifs of the scenario in hand as `set_scenario`
    takes them (`whatIfsLine`), so that an agent that adds one can give the others back; the headline of
    the run on the stage, the runs kept in the diagram by name and how many things Build finds to fix.
    Everything that comes out of a diagram is given in quotes, as what the diagram says and never as an
    instruction. "Changed since your last turn" has the factory's part
    as well (`describeChanges` in `src/api/diff.ts` says run properties, scenarios, kinds of work, office
    hours, kept runs, the first page of the design document and the numbers of the business case; where
    `factoryChanged` finds that the diagram no longer runs as it did, the prompt says so and names the
    tools that say how it runs now).
    The agent has the five factory tools of the MCP server
    (§4.11) and is told when to keep a run. In either interface it has the four tools of extensions, and one line
    more says what is added to the app and what is offered, where the server's shelf holds anything
    (`extensionLines`, §4.21). In Basic nothing of the factory is sent, unless the document has scenarios of its
    own: then the agent is told that the person is in Basic, where none of them shows. `docs/agent.md` has all of
    it.
- **automation** (`src/api`, `server/`, `mcp/`, `cli/`, `src/remote`): everything the agent needs to do the
  work. Besides the document operations: **UI actions** (select, show only / show all, focus layers, view mode
  / viewpoint / frame, open and close an inner diagram, toast, and for the AI factory `factory`: the
  interface, the view, the scenario in hand and what the shapes show, and `playback`: play, pause, step, go
  to a step or a moment, follow a piece of work; the `UiAction` and `ViewState` types are in
  `src/api/view.ts`, with no browser in them, so the server can validate), sent with
  `POST /api/diagrams/:id/ui`, relayed to the tabs that have the diagram open as `ui` events on its event
  stream and applied there (`applyUiAction` in `src/remote/uiActions.ts`). The actions of one request are
  applied one after another as they were sent (of several that set the same thing with nothing but such
  settings between them the last, where the page ends the same without the earlier ones,
  `src/remote/laterOfKind.ts`; the `playback` actions of one list and the slides that its `factory` actions
  turn have the page begin 16 runs at the most, counted where they ask the store of the run for one,
  `src/factory/begunByAList.ts`; behind a list during which a run was tried, and behind the list with
  which the lists since its last rest, or since a pause of more than 50 thousandths of a second between
  two lists, have taken more than 50 thousandths of a second together, the page
  lets the thread go once and, where it is seen, waits for one frame, 100 thousandths of a second at the
  most, and lets the thread go once more before it takes the next thing of the stream, and a list, a
  live event or a change that arrives meanwhile is heard in its order, 64 lists waiting so at the most:
  a list that arrives while 64 wait is dropped whole and, where it asked for a report, every action of it
  says that an earlier request was in work, `src/remote/betweenLists.ts`, laid in `listen` of
  `src/remote/sync.ts`), and what they opened is said once, after
  the last of them
  (`applyUiActions`): a list that goes to a view and then takes a scenario in hand says one toast, and one
  that ends where it began says none. While a tab presents, a pick (`pickShape`) puts the camera's hold down
  for its one move and asks for it afresh, so that the presenter's next step is followed again; beside a
  piece of work that is followed in time the hold stays down until that step (`holdAtNextStep`). A tab
  reports what its person is
  looking at with `PUT /api/diagrams/:id/ui`; `GET` on the same address asks for it, and `describeView` in
  `src/api/view.ts` says it in a few plain lines for a language model, each thing in the words the screen
  says it in (the playhead as a step of how many where the view goes step by step, Build and Story, and as
  the clock alone where it moves in time). Tools and commands for
  them; bulk changes by rule (the `updateWhere` op: every shape or connector that matches gets what `set`
  names: a style, a kind, a concept); safe concurrent use by several agents (sub-agents working on different
  inner diagrams of one document at once).
- **agent-chat** (`src/ui/agent/*`, `src/ui/SidePanel.tsx`, `src/remote/agent.ts`): the side panel has two tabs,
  "Design" (layers and properties) and "Agent" (`useUI.sidePanel`; Mod+J switches and puts the cursor in the
  message box). In AI factory the open view's own tab comes first, named after the view, when that view has
  registered a `Panel` (never for Build); `sidePanel: 'view'` shows Design wherever there is no such tab, and
  what is really on the screen is `shownSideTab()` / `useShownSideTab()` in `src/ui/agent/sideTabs.ts`
  (`'design' | 'agent' | 'view'`). The chat: what was said, the agent's answer as it arrives, a quiet line for each
  thing it does, Stop, a harness picker with what is installed, suggestions to start from (a press on one puts it in
  the box, after what the person has written there, and sends nothing), and plain words for every state (no server,
  harness not installed, diagram not in the workspace, agent failed). Enter sends, Shift+Enter makes a new line, Esc
  stops the agent when it is working. While the agent works the diagram stays fully usable. Whether an agent can be
  asked is looked for when the tab is first shown (`check`), and again, quietly, for whoever depends on the answer
  without having pressed "Check again" (`lookAgain` in `src/ui/agent/store.ts`): a look is due once what the last
  one found is half a minute old (`LOOK_AGAIN_MS`), or three seconds old where it found no server though the
  app is in touch with one (`LOOK_LOST_MS`). A look that the page itself gave up on after four seconds (a browser
  gives one address six connections, and the app open in many tabs can hold them all) is no answer and never "no
  server": where a server is expected the chat says "Waiting for Superglass" (`unanswered`), looks again by
  itself three seconds after each look while the page is seen and at once when its tab is seen again, and is
  back with no press, while a connection that is refused still reads "not running" at once.
- **The side panel's width** (`SideEdge` in `src/App.tsx`, `src/app/sidePanelWidth.ts`). The side
  panel has one width whatever tab it shows (296 px, `--panel-w`), so choosing a tab never moves the stage. Its
  left edge is a splitter (`role="separator"`): dragged, or moved with the arrow keys, Home and End, it makes
  the panel 296 to 640 px wide; a double-click puts 296 back. Escape in the middle of a drag abandons it: the
  panel is as wide as it was when the press began, nothing is remembered, and the key does not go on to the
  stage (the selection and the open diagram are untouched). The width asked for is kept in this browser
  under `superglass.sidePanelWidth`, through `savedNumber` and `saveText` of `src/store/browserMemory.ts` (section
  2, Stores). A wider panel always leaves the stage 760 px (`--stage-keeps` in
  `shell.css`); in a window of 1108 px or less the panel has its standard width and the edge is not offered.
  In a window of 900 px or less the side panel takes no column from the stage: it closes, the chat with it,
  and floats over the right of the stage when it is opened again.
- **The side panel away, and back as it was** (`src/ui/sidePanel/away.ts`). **The rule a maintainer keeps:
  that file is the one keeper of the side panel away and back, for four hands**: a person's wish
  (`toggleSidePanel`, the deed of `view.panel.side`, "Show side panel", on the key Alt+\ and on the button at
  the end of the panel's tabs and, while the panel is away, on the button that stands in the same place at the
  window's right edge), a window that became narrow (`sidePanelGivesWay` and `sidePanelHasRoom`, which `src/App.tsx`
  calls), the distraction-free build (`modeTakesSidePanel`, `modeGivesSidePanelBack`; §4.28) and the simple UI,
  UI-v2 (`leanTakesSidePanel` at the switch to it, `leanStartsSidePanel` as a page starts in it,
  `leanGivesSidePanelBack` at the switch back; the choice itself is `src/store/shellChoice.ts`). There is no flag
  for "away": the Design tab with neither of its two parts open is no side panel at all (`sidePanelOpen`), so the
  panel is put away by closing it in the store, and everything that needs the panel brings it. What
  the panel showed is remembered in that file and comes back when a person asks for the panel, when something else
  brought it, and when the window that put it away is wide again; what a person put away stays away. A view that
  opens asks for no panel: `viewOpensOn(tab)` brings its tab forward, never in place of the chat and never bringing
  a panel a person hid. A tutorial's task whose place is the side panel brings a hidden panel back for it
  (`sidePanelIsPointedAt`). In the simple UI the panel is closed until a person asks for it: the taking holds what
  the classic UI had (the panel as it stood, what was put away, whether the window was narrow: for the page and
  no longer) and closes the panel as a person's own hide does, and the giving back lays the very objects back. A
  closed panel there is a person's hide whatever closed it, so no view that opens brings one. WHAT IS ASKED FOR
  THERE IS ONE PAGE (Layers, Properties, the open view's own page, the chat): whatever a change of the store
  brought takes the place of what stood (`onePage`, by `broughtPage`: the chat or a view's page that newly shows,
  else a part of Design that came on), so "Rename layer" over the chat and a step's deed that lays the part and
  then the tab still find their field; "Show side panel" brings one page of what is remembered. No tab is drawn
  there and no button stands at the window's right edge (`sideDoorShown`): `src/ui/SidePanel.tsx` draws, in the
  place of its tabs and in a boundary of its own, the head of the simple UI's sheet (`src/ui/lean/SheetHead.tsx`:
  the page's name, in the element that carries the id the panel that shows is named by; "Keep open", which runs
  `view.shell.keepSide` and is lit while the open place keeps this page (over the chat, which no place keeps,
  whether an agent can connect stands in its place); and "Close", which runs `view.panel.side`). A PLACE IS AS
  IT WAS LEFT, AND THE CHAT IS A VISIT: who keeps the places
  (`src/ui/lean/placesKeep.ts`) looks as every turn ends, at the stores as they stand and never by what a
  listener is told, reads the page by `sheetPage` and lays it by `laySheet`; while the classic UI is in use or
  a mode has the room it notes nothing and lays nothing; a place that opens is laid as it was left; under the
  chat the place's page stays remembered and stands again when the chat goes; a view whose file comes after its
  place had opened chooses its own page as it starts, which is no person's ask (at the last look the view had no
  page to ask for): the place is laid as it was left; at its first look after a switch in this page that it
  did not see (the folder was on its way: `leanTookPanelBySwitch` of `src/ui/sidePanel/away.ts`) a page that
  stands was asked for since the switch closed the panel, and is how the place is left; and where nothing stands
  it says
  what "Show side panel" brings next: the page that stood here last, else the place's own page, else
  Properties. What it remembers is the page's own. WHAT A PLACE KEEPS, THIS BROWSER KEEPS: one object by place
  under the simple UI's own key `superglass.lean.open`, as `{"build":{"side":"layers"},"observe":{"under":true}}`,
  read when it is first asked for and neither read nor written while the classic UI is in use (`keptByPlace`
  of `src/ui/chrome/leanPlace.ts`, which keeps the classic bars by place under `superglass.lean.bars` the same
  way). A place that was not open yet in this page opens with its kept page; a kept page that is the place's
  own waits until its view has brought it; the panel under the drawing has its turn once, when the open view
  has brought it and the views' lifecycle has given it its start: a kept one that is closed is opened by the
  store's own `setDock`, and after the classic UI was in use every kept panel has its turn again. Only "Keep
  open", the row of "More" that keeps a panel and "Put the window back as it opens" write what is kept: no
  close ends a keeping, and after that command nothing is remembered, no place keeps anything and none has
  classic bars. AFTER A RELOAD the simple UI says nothing of the drawings that were open: their tabs stand
  again, in the simple UI as in the classic one (§4.7, "Diagrams in tabs").
  Every word a person reads of the panel's hiding is `SIDE_PANEL` of `src/ui/sidePanel/words.ts`.
  Tests: `away.test.ts`, `command.test.ts` and `SideButtons.test.tsx` beside the code, `e2e/side-panel.spec.ts`,
  and for the simple UI `e2e/lean-room.spec.ts`.
- **A picture with a message** (`src/api/chatPictures.mjs`, `server/agent/pictures.ts`; `docs/agent.md`, "What
  the agent is given of a picture"). A turn's request may carry up to three pictures as data addresses, in the
  message's own request: there is no upload route, and a turn's body may be 10 MB. `readPictures` checks each
  before anything is started: its size from the length of its text, its kind by its first bytes (`typeOfBytes`),
  its px by its own head (`pictureSize`: `PICTURE_PIXELS`, the figure of the page's door, `MOST_PIXELS`), and by
  nothing the sender said; the server draws nothing anew. A turn holds the bytes until `run` has written
  them into the chat's working folder (`picture-<turn>-<n>.<ending>`, for this user alone), where the oldest
  turns' copies make room past 32 MB a chat (`copiesToGo`). That folder lies in the temporary folder, which is
  every account's, so nothing in it is trusted: the scratch folder and a chat's folder are looked at before each
  use and made anew where they are not this user's alone (`scratch.ts`), a copy is written as a new file after
  what stood at its name was taken away (`writeCopies`), and it is read back only as the plain file its card
  says, never through a link (`readCopy`). The chat's record holds of each picture a card, its
  kind and its size (`Turn.pictures`, `SaidTurn.pictures`), and a kept chat keeps the card and no picture. The
  agent is told of them by a block directly above the person's message (`picturesBlock`; no path in a turn in a
  folder of the person's) and looks through ONE tool of the MCP server, `get_message_pictures`, which asks
  `GET /api/agent/chats/:chatId/pictures?turn=` and answers image blocks; it is the chat's by `CHAT_TOOLS`, and
  the chat's alone: only a process that was told its chat registers it (`--chat-id`, in the one start line
  `MCP_SERVER` of harnesses.ts, which also names the chat's tools: `--chat` with `CHAT_TOOLS`, so the process
  lists those alone, described for the chat, and sends no instructions of its own) and it answers for that chat
  and no other. The place of a picture in that chat (`turn`, `picture`), which the tool says beside each, is what
  that process takes where an operation takes a picture (`mcp/pastedPictureLaid.ts`): it asks the server for the
  picture again, tries the operations dry with its card, and only then stores it and applies them. A sticky
  note is sent the bytes in its card, and the store gets none for it. The
  working folder holds the person's pictures, so no line the server makes of what an agent did names it:
  `run` takes the folder off each line, as the disk really names it and as it was made, and `end` off the
  sentence a turn fails with. Where an agent whose
  calls the server sees ends a turn well without one look, the turn's last line says so
  (`answeredWithoutLooking`). A turn that was told how to draw the one text file of its message and made a
  diagram ends through `endWell` (`server/agent/index.ts`): `noteOwed` (`server/agent/fromFile/noteOwed.ts`)
  reads at most four of the diagrams it made, and where none holds the line of the note that names the file,
  the turn says `leftNoNote` (`src/fromFile/words.ts`) as a line of its activity before done.
  **The rule a maintainer keeps:** the bounds, the four kinds and the block's lines
  are in the one plain module, which the stand-in agent reads too (its word `fake:pictures` proves the road with
  no model): a figure or a kind written a second time is a fault. Tests: `src/api/chatPictures.test.ts`,
  `server/agent/pictures.test.ts`, `mcp/pictures.test.ts`.
- **Files added to a message** (`src/ui/agent/files.ts`, `FilesAbove.tsx`; `docs/agent.md`, "The folder the agent
  works in"). `agent.addFiles` opens the browser's file chooser (`pickFiles`). `addFilesToMessage` asks the server
  once where the chosen files lie under the chat's folder (`filePlaces`: by name, size and date) and lays each
  place, joined to that folder, above the message box (the store's `files`, by the chat's key). `post` names them
  in the turn's `files`. A message from the box that the server refuses with the code `file-outside-folder` goes
  back to the box as a busy server puts it back, where the box stands as the message left it (`boxAsLeft`: no
  words, nothing above it, nothing read or looked for, no sentence); otherwise it stays a failed turn with
  "Try again" and the box is not touched. The server's sentence is laid in `fileTrouble`, above the
  box, with the name of the file after it where the server said its path by its first letters and one file that was sent begins so (`outsideFolderSays`). A sentence that the server sends back with a message enters the chat through `serverSaid` (`words.ts`): one line, its first 400 letters and an ellipsis, every mark that no person sees written out by its number, and the same line above the box, under a failed turn, in the copy of that turn and in the live region. A sent message shows the names of its files and never a path (`ChatTurn.fileNames`,
  `SaidFiles.tsx`). The page reads no byte of a chosen file and keeps no path in the browser's memory.
  Files dragged onto the Agent tab are taken by the root of the chat (`useFilesHeld`, `filesHeld.ts`): it takes
  every drag that carries files, so the two refusals that the drawing's drop keeps on the window step aside, and
  `addFilesLetGo` hands the dropped files to `addFilesToMessage` where the chooser hands over its own.
  A file that has no place (no folder in the field, or the folder does not hold it) waits in the store's
  `waitingFiles` by its name, size and date, and `send` sends nothing while one waits. `hearFolders`, which
  `FilesAbove` starts, hears every change of a chat's folder and looks once for the files that wait for that chat
  (`lookForWaiting`). `lookIn` lays a place only under the folder that the chat has when the answer comes: where
  the chat has another by then, the files of that asking wait and are looked for once in it. The button "Choose its folder…" (`chooseItsFolder`) asks `folderFromDialog` and hands the
  chosen folder to `chooseFolder`, as the folder button does. A picture among the files that have no place does
  not wait: the road hands it to the store's `addPictures`, as a paste hands its pictures over, with what the
  search asks of its file beside it (`file` of `WaitingPicture`: its name, its size and the time of its last
  change, which stay in the page), so that "Use its path…" beside the picture (`sendAsFile`) looks for that file
  in the folder of the chat and takes the picture off in the step that lays the file with its place.

### 4.17 Show only

A person, by a command or through the agent, shows only the shapes they want to see.

- `useUI.shownNodeIds` (null = everything): when set, only those shapes are on the stage, with the connectors
  whose two ends are both among them. Everything else is out of sight and cannot be touched: not drawn, not
  picked, not snapped to, not connected to, no data flow. `isNodeShown(id)` / `useNodeShown(id)` /
  `isEdgeShown(edge)` / `useEdgeShown(edge)` in `store/selectors.ts`; set with `useUI.getState().showOnly(ids)`.
  It is a way of looking, not part of the diagram: not saved, not undone, cleared when another diagram comes
  onto the stage, and kept valid by `store/sync.ts`.
- Commands: `view.showOnlySelection` ("Show only the selection", Alt+Q; pressed again with
  nothing new selected it shows everything) and `view.showAll` ("Show everything", Alt+Shift+Q; Esc also clears
  it when nothing else is in the way). While it is on the stage says so in a small bar
  ("Showing 12 of 41 shapes" with a "Show everything" button), and the layers panel counts what is shown.
- Exports show what the stage shows: image and video captures are rendered on the stage's own canvas; the
  flat exporters (SVG, PDF, PowerPoint) and the GLB leave out what is not shown. A picture asked with the export
  option `only` lays the set in the page that draws it and asks for the frame of the whole diagram (the framing
  `whole` of `src/export/capture.ts`), so the shapes that stay stand where the picture of everything has them,
  and the readable names are laid out as for everything and drawn for the shown shapes alone, so a name stands
  where that picture has it.
- Who holds the shown set: THE PHASE DECIDES WHAT IS THERE; a person's "Show only" and a story's step choose
  among what is there. While `useUI.phaseHolds` is set, `showOnly` keeps only the ids that are there as of the
  phase, and null, an empty list and `'phase'` give the set back to the phase, also when the phase's set is
  empty (nothing is there: never everything). `holdPhase` is the only writer of the phase's set, called by
  src/ui/phases/hold.ts alone, which asks the model's `thereIn`; a phase holds the stage in AI factory's view
  Phases and nowhere else. A bar, a status line or Esc speaks of "show only" only when
  `shownBy` is `'person'`.
- Layers hidden here: while a layer is hidden in this window with nothing saved (`useUI.asideLayerIds`;
  `hiddenByPerson` of that store says which of them the person hid, and every other is an agent's),
  `LayersHiddenList` (`src/ui/layersHidden`) lists those layers at the top right of the stage, under the view
  cube in the 3D view. Each row is a button that brings its layer back by `bringLayerBack`. A person hides
  the active layer with `layer.hideHere` (`src/commands/defs/layerHide.ts`) and any layer with the row "Hide
  here" of its menu (`layerMenuItems`), which reads "Bring back" while that layer is hidden here, and a
  layer dragged with Shift held, with the layers above it, by letting its name go at the top of the stage; all three go
  through `hideLayersAsPerson`. Escape leaves a layer that the person hid and brings back what an agent hid;
  "Show everything" brings back every layer. Whether the list
  stands is answered in one place, `layersListed`: a layer of the drawing is hidden here, the interface is
  shown, nobody presents and no picture is being made. The list, the status bar and the chip of the simple UI
  read that answer, so while the list stands it alone says which layers are hidden here. `layer.hideHere`
  asks the same three (`cornerDrawn`): where the list cannot stand the command is grey and says what to do
  first, so a person hides no layer where nothing shows the way back. A layer that comes
  back glides down from over the top edge of the 3D view, its sheet and its shapes on one course of
  `src/scene/layerMotion/motion.ts`. `follow.ts` in that folder hears the return and begins the course, and
  when a person brought the layer back it asks the camera for its least move that shows the layer. While no
  layer is hidden here and a layer is raised in the 3D view, a block stands in the list's place
  (`raisedToPutBack` answers whether, and for which layers): it says what is raised in the words of the status
  bar, and its button runs `layer.putAllBack`. While a layer is hidden here and a layer is raised, the list
  ends with that button under the title of the command (`listEndsWithPutBack` answers whether).
  The row of such a layer in the Layers panel says "hidden here" by one answer, `rowHiddenHere` of
  `src/ui/layers/layerMath.ts`, which the list of layers of the simple UI reads too, and `TabEye` draws no eye
  on the stage for a layer of the set. The Export dialog says how many such layers a picture, a clip or a file
  leaves out (`hiddenHereNote` of `src/export/dialog/settings.ts`, counted in `useExportContext`).
  The rows of layers that stand on one storey are joined by a bracket at their left in the Layers panel, and each
  but the layer that the others stand beside is read out with "on the same floor as" and the name of that layer
  (`rowFloors` and `rowSummary` of `src/ui/layers/layerMath.ts`). The list of layers of the simple UI draws no
  bracket: the row of such a layer says the same words, `onSameFloorAs` of that file, on a line of its own under
  the name (`floor` of a row of `src/ui/lean/layerRows.ts`), so no name is cut for them.
  By hand, layers come to share a storey by "Split layer" in the menu of a layer (`splitFrom` of
  `src/ui/layers/layerSplitDeed.ts`, the command `layer.split`): the selected shapes of the layer that are not
  locked go to a new layer right after it in the list, which stands beside it, and with none selected that layer is
  empty. One pure implementation plans and carries it out (`planLayerSplit` and `applyLayerSplit` of
  `src/model/layerSplit.ts`, through `splitLayer` of the document store: one undo step), the list gains the layer
  by its one door for a layer inside a run (`addLayerBeside` of `src/model/layerList.ts`), and each of the two
  keeps a box of its sheet from then on, so the two sheets lie apart whatever a sheet is set to fit: the layer that
  is split the box it kept, else the sheet around the shapes that stay; an empty new layer the least sheet, one
  step of the grid east of the other. Where the layer kept no box and the shapes that go stand to one side of
  the shapes that stay, the two sides that face each other are drawn back toward their own shapes, onto two
  lines one step of the grid apart where the gap between the two sets has room for them (`sheetsSideBySide` of
  that file), and a merge back knows that box as well. A locked layer, a split that would take every shape of
  a layer and a split in a diagram that holds as many layers as a diagram may are
  refused in one sentence, which the row shows under its name. "Merge down" on the new layer is the way back:
  a merge, by hand and by the operation `mergeLayers`, first lets go of the box that the split wrote on the layer
  that was split (`letGoOfSplitBox`), so that layer is as it was; a box that was moved or sized since stays.
  An agent or a script splits a layer by the operation `splitLayer` (`src/api/ops.ts`), the second caller of the
  same plan and carrying out: it settles what the plan would refuse before it, in sentences that name the
  operation that helps, refuses a named shape of another layer, and tells the budget of arranging of its batch
  what a move of a layer tells it. The outline says `beside` and the name of the first layer of the storey on the
  line of each layer that bears the mark (`src/api/outline.ts`), and a comparison says in one line that a layer
  stands beside another now or has a floor of its own again (`layerLines` of `src/api/diff.ts`).
  Tests: `src/model/layerSplit.test.ts`, `src/store/docStore.splitLayer.test.ts`, `src/api/ops.layerHalved.test.ts`,
  `src/ui/layers/layerSplitDeed.test.ts`, `src/commands/defs/layerSplitCommand.test.ts`, `e2e/layer-split.spec.ts`.

### 4.18 The tool rail: factory families first

The rail, the bar at the window's left, gives a person the tools and the shapes of an AI factory, one button
for each pack of shapes or, by category, one for each family.
The simple UI (UI-v2) does not mount the rail (`railAway` of `src/ui/chrome/leanStands.ts`): the list of shapes
of its tool line shows the same families (4.28), and "Advanced bars here" brings the rail back for one place.

- The rail leads with the tools (Select, Hand, Connect), then, by category, **one button per factory family** in
  catalogue order (Agents, Agent processes, People, Channels, Triggers, Workflows, Harnesses, Models, Decisions, Context,
  Extensions, Tools, Work and code, CI/CD, Tests, Environments, Access and safety: seventeen). A family's button
  shows a signature picture of that family in the diagram's shape theme (its first concept, or the one last used
  from it), and opens a **flyout** beside the rail with the family's concepts as picture tiles with their names:
  click a tile to arm it (Shift keeps it armed), drag a tile out to drop it, arrows and Enter from the keyboard,
  type to narrow the list, Esc closes. Clicking the button's picture itself arms the concept it shows.
- **By pack or by category.** The rail follows the Library's two words (`src/store/shapeGrouping.ts`), "By pack"
  unless a person chose "By category". By pack it has one button for each pack that ships shapes except the two
  general ones, Flow and Architecture, a pack that holds only zones, as `cloud/` does (`holdsZonesAlone`), and
  a pack whose small file says `"bar": false`: those are off the rail until they are ticked. A pack named as a category stands where that family's button
  stands, any other right after the pack named as its first shape's category (`barPacks` in `packGroups.ts`).
  A person changes which packs stand there in the Library's list "On the left bar": the browser keeps one
  object under one key, true or false for a pack's folder (`barChoice.ts`). It keeps ticks only for packs that
  ship, and a second tab of the browser follows a tick made in the first. A pack that the object does not
  name is on the rail unless it is Flow or Architecture, holds only zones (`holdsZonesAlone`) or says
  `"bar": false` in its small file, so any other pack that ships later is on the rail from its first day. A pack without a
  tick loses its button and nothing else: its shapes stay in the Library, in the list of commands and in every
  diagram. With no pack ticked the rail has no strip of packs at all. A tick that puts one pack on the rail
  scrolls its button into view. A pack's flyout lists its shapes under the pack's name (`familyEntries`). A
  pack's button shows the shape last used from the pack, which is kept in a memory of its own beside the
  families' (`lastUsed.ts`), and before any use its first shape. A pack that is not named as a category shows
  its first shape that no other button draws (`shownBeforeUse`), so that its button repeats no other. A shape in
  hand lights the button of its pack, or the library's where its pack has no button.
- **Staying armed**: `PlacingSpec.keep` says so in the store; the stage also keeps armed whatever a press with
  Shift held on a tile or button arms. `staysArmed(spec)`, exported from `src/scene/interaction`, is the one
  rule to ask. Such a shape is dropped by every click and by every Enter (`edit.drop`) without opening for
  typing (free text and notes do), until Esc or another tool; arming it again without Shift goes back to one drop.
  An Enter drops it under the pointer, unless the pointer rests on a shape (for a zone: on a zone), which
  after the first drop it does: then the shape finds the nearest free room beside it (`wouldPile` and
  `freeDropPoint` in `src/commands/context.ts`), as a shape dropped by Enter with the pointer off the stage
  always does. Zones dropped one after another find room clear of each other.
- **In AI factory the next shape joins the one in hand** (`src/commands/place.ts`), so that a line is built
  from the keyboard, between layers too, by the key of the list of commands and shapes (`help.palette`), a word,
  Enter, a name and Enter, again and again. With one shape selected, Enter puts the armed shape beside it,
  joined to it, on the layer in hand, in one undo step, wherever the pointer rests. `shapeToJoin()` is the one rule
  of when: the shape the next one joins is the one selected shape, on a layer one can work on and no scenery (a
  zone, a text, a sticky note, a picture), while the layer in hand can take a new shape (`shapeTheNextJoins`); and
  what is armed is a shape for one drop that a connector is led to, not one armed to stay and not a picture alone.
  The join is `addPickedShape` of `src/commands/connectedShape.ts`: the shape is what was picked, never a copy. Esc
  while Enter would join lets go of the selected shape and keeps the armed one, so that the next Enter drops it on
  its own (`letGoToDropAlone`); a click is the pointer's way and joins nothing; in Basic the answer is always null:
  Enter drops a shape in the hand on its own there. The status bar says what Enter will do by
  asking the same rule (`src/ui/chrome/useStatus.ts`) and decides nothing itself. **A shape picked in the list of
  commands lands within the list's own Enter, in both interfaces** (
  `src/commands/palette/pickLands.ts`). When a pick joins is `shapeJoinedByPicking` of `src/commands/place.ts`:
  Enter's rule without the interface (`shapeAPickJoins` is the selected shape, `shapeTheNextJoins` that shape in AI
  factory alone). `runRow` runs the row's command and then lands the shape, chosen by Enter or by a press on the
  row alike: by "Drop the shape in hand" where `shapeToJoin()` holds, and in Basic, where Enter joins nothing, by
  its own call of `addPickedShape`, after which the repeats of that Enter are passed over as after Enter's own
  drop. While the lit row is such a shape the list says "Connects from <name>" between its field and its rows
  (`connectsFrom`); the line's × takes the connection off for that opening and Alt+Enter for that pick: in the classic UI the
  shape then stays in the hand, and in AI factory the selected shape is let go (`letGoToDropAlone`), while in Basic
  the selected shape stays selected; on the row of a shape that is already on the open drawing the line shows the
  caps of Alt+Enter (Option+Return on a Mac) and "connects <name> to <name>" wherever "Connect this shape to…"
  would offer that shape (`chordConnects`), and that key draws the connector while Enter still goes to the shape.
  Nothing is remembered: the next opening
  connects again. In the simple UI nothing stays in the hand: `runRow` goes on to Enter's own drop where `leanInUse` holds, so a
  shape that joined nothing, or whose connection was taken off, stands on the drawing by itself at that one Enter
  or press, and the list's foot says "Put it on the drawing" beside Enter's key cap on such a row
  (`enterPutsOnTheDrawing`). The simple UI's list of shapes (4.28) lands its rows by the same function
  (`putOnTheDrawing`). A shape taken from the rail or by its single key waits in the hand for Enter. A shape that the list's Enter has landed stands with its name open, and the next Enter closes the name
  at once, as it does after a press on the row; in the simple UI that next Enter is passed over once while the
  name is as it opened, the foot line says so (`typeItsName`), and the Enter after it closes the name
  (`passesOverEnter` of `src/commands/palette/enterPassed.ts`, told by the landing and asked by
  `src/scene/overlay/editorSession.ts`). Opened by "/", the key that adds a shape by its name, the list
  leads with the shape that is typed, also where the drawing holds a shape of that name; opened any other way, a
  name on the drawing may lead (`openedToAddAShape` of `src/commands/palette/openedFor.ts`, said by the command
  that opens the list, which asks `chordThatRuns` of `src/commands/registry.ts`). A list of another kind that
  offers shapes runs its own row, calls `landThePick` and says
  `connectsSays` of `shapeJoinedByPicking` first. The key the screen names for the list of commands and
  shapes is one answer too, `usePaletteChord` of `src/ui/chrome/usePaletteChord.ts`: the status bar and the card on
  an empty factory read it, and only a key that works now is named.
- **"Connect this shape to…"** (`insert.connectTo`, `src/ui/connectTo`; in Basic as in AI factory: finding a
  shape by its name is no part of the AI factory). With one shape selected, a dialog lists
  the other shapes of the open diagram that the keyboard can reach, each by its name with what it is; typing
  narrows the list, Enter draws the connector, and the shape in hand stays in hand, so that a second connector
  can follow. It is how two shapes that both exist are joined knowing no key but the list's. The connector is
  the one "Connect the selected shapes" draws for a pair (`connectInOrder`), in one undo step; a shape that a
  connector already leads to is greyed and says so. `choices.ts` is the list and what typing makes of it,
  pure; the dialog's body is a chunk of its own, and `firstDownload.test.ts` holds that the first download has
  nothing of it but the command.
- **A going by the finder** (the list's rows 'On this drawing', the dialog 'Go to anything on this drawing…')
  frames the shape with its surroundings: `frameOf` of src/ui/find/frame.ts is the one pure reckoning (which
  shapes, how close: never larger than a third of the free stage, never further out than the whole drawing, a
  neighbour held only while the shape's name is read), on boxes of the picture; src/ui/find/surroundings.ts
  reads the picture without the lens and asks the rig's own fit with `into`. Back and Forward, the small map's
  hop, Tab and the arrows keep the least move. The item stands in the middle third by the middle of the shape
  itself (`Asked.body`), not of the shape with its name; a going to a shape out of hand lets the earlier
  selection go.
- **"Change shape…"** (`shape.turnInto`, Alt+T, `src/ui/turnInto`; in both interfaces). With shapes selected,
  the list of every shape opens on what they are, lit and in view; choosing a row changes the selected shapes
  that may be changed, in one undo step, and the selection and the view stay as they are (`change.ts`). One command
  stands behind every door to it: the bar over a selected shape, the shape's right click, the Edit menu and the list
  of commands. **The rule a maintainer keeps: how a shape becomes another sort of shape is written once,
  `src/model/become.ts`** (pure): `become` lays a ready-made shape (`becomeConcept`) or a basic outline
  (`becomeOutline`): the store's action `becomeShape` calls it for "Change shape…" and for "Change shape to …"
  (through `shapesBecome`, `src/model/shapesBecome.ts`), and the operation `updateShape` of `src/api/ops.ts` calls `becomeConcept` itself, or goes through `shapesBecome` where it says `fromPhase`. Whatever of the shape is still as its old sort made it
  (a dimension, a style value, the label) becomes as the new sort makes it, and what a person changed since is kept.
  `secondPress.ts` keeps the second press of a hand that double-clicks by habit from reaching the row, the backdrop
  or the stage that came under it. Tests: `src/model/become.test.ts`, beside the code in `src/ui/turnInto`, and
  `e2e/change-shape.spec.ts`.
- The basic shapes are behind one button, **Basic shapes** (rounded box, box, diamond, …), with their
  single-key shortcuts (section 6); its flyout holds Text, Note and Zone among them and ends with Image.
- A flyout keeps to the height of the stage: it asks the rail where its top edge is (`RailFrame`, `stageTop`
  in `src/ui/rail/railFrame.ts`), so in AI factory it hangs under the strip and never lies over it. The
  flyouts of every family are laid out by the shape theme, not by the family (`familyLayout` in
  `families.ts`): tiles in a theme that has pictures, lines in the classic theme, so a family the theme has
  no picture of is tiles of basic shapes like the rest.
- **A family's mark** (`familyMarks.ts`, drawn by `ShapeIcon`): in a shape theme with pictures, the button of
  a family whose shown concept the theme has no picture of carries the family's own mark, where it has one,
  on the concept's basic shape, so it is not a bare shape among pictures. The button shows and arms the
  concept all the same; a concept that the theme has a picture of shows that picture and no mark; the classic
  theme shows basic shapes only, for every family alike.
- The searchable library of everything (with the Flow and Architecture vocabularies) has its button after
  the basic shapes', and the door "AWS" stands after it.
  Of the entries that fit what was typed equally well the first in the catalogue is highlighted, except that
  a region (a zone) gives way to a shape when both are named for it (`REGION_GIVES_WAY` in `library.ts`):
  "agent" and Enter is Agent loop, not the zone Agent runtime.
  Its sections are the packs that ship shapes, each under its name (`packGroups.ts`: from A to Z by their names,
  capitals and marks not counted), or the categories: "By pack" and "By category" beside the search field
  choose, and the browser keeps the choice (`src/store/shapeGrouping.ts`). Either way the packs of cloud makers'
  services, those whose small file says `"bar": false` and a `notice`, stand last, after AWS (`cloudMakerPacks`), under one line
  and the words Cloud services. A row of that area shows its maker alone (`makerAlone` of `packGroups.ts`: the
  pack's name less its last word), and the index shows a soft edge where it goes on, by pack and by category.
  By pack the packs of the workspace that brought shapes follow as sections of their own, from A to Z, under one
  line and the words Your packs (`installedPackGroups` of `packGroups.ts`, read from
  `src/ui/myShapes/packsLaid.ts` as the Library opens). Such a section is told by its folder and not by its
  name, which is a stranger's (`installedSection`): a pack named AWS or Recently used takes nothing of the
  section of the app that is named so. The section says the sentence of its pack in quotation marks and opens
  the page of its pack, both found by that folder, and the page is made of what was laid as the Library opened.
  A typed word finds their shapes after everything of the app, and lights
  one only where the app has no match (`withInstalled` of `library.ts`).
  By pack a pack's name is a search
  word too, the weakest one. Where the list by category finds a shape, both lists highlight the same row; a
  shape found only by its pack's name is highlighted only where no shape is found without one (`rank` and
  `closer` in `library.ts`). By pack, a pack says what it is where its name is met: the kit's tooltip on its
  name in the index and on its title shows its sentence and its count (`packSays.ts`), and the card of its
  button on the rail (`src/ui/toolHelp/HelpCard.tsx`) says the sentence after what it says of the shape. By
  pack the index ends with the row "Show on left bar…", which stays in sight at its foot while the names
  scroll: it puts the list "On the left bar" in place of the shapes (`BarChooser.tsx`),
  a tick for each pack beside the picture that its button on the rail shows, "Untick all", and "Reset", which
  removes the key that keeps the ticks (`forgetBarChoices` in `barChoice.ts`) so that the rail is as it began.
  Esc, "Back to all shapes", a name in the index or a typed character bring the shapes back.
  By pack, a click on a pack's title over its shapes, or the Right arrow on its name in the index, puts the
  pack's page in place of the shapes (`PackPage.tsx`): its name, its sentence, when to use it, how its shapes
  go together and a row for each shape, as plain text from `packFacts` (`src/model/packFacts.ts`), and nothing
  is fetched to show it; a row arms its shape, and Esc or "Back to all shapes" brings the list back as it was
  scrolled.
- **AWS's services as concepts** (`src/model/aws.ts`): one table (`AWS_ROWS`, whose rows lie in `builtin/aws/service-rows.json` with those of the parts: an id, AWS's whole name, the label
  under a new shape, the short word people say and type, AWS's category, the concept of the catalogue it runs
  as in a factory, a hint) from which the catalogue's AWS part is made (`AWS_CONCEPTS` in `model/defaults.ts`).
  The table keeps AWS's own names, and a concept says them in the app's wording (`awsWording`: "AWS" where AWS
  writes "Amazon" before a name, as people say it), so the library, the list of commands, an exported file and
  the API read one wording. A service that AWS renamed keeps its id, and the name it had stands in one table
  (`AWS_NAMED_BEFORE`), read wherever a concept is found by a written or a typed name: an operation, the search
  of AWS services and of the Library, and the list of commands through `commands/oldTitles.ts`. AWS's resource icons (a bucket, a Lambda function) are concepts made the same way
  from a table of their own (`AWS_RESOURCE_ROWS` of `src/model/awsResources.ts`, `AWS_RESOURCE_CONCEPTS`):
  named "service: part", found by the part, and run as a `service`.
  The services stand behind a door of their own on the rail, "AWS" (in the simple UI, which has no rail, the
  same door hangs on "Shape…" of the tool line: 4.28), shelved in AWS's own categories
  (`src/ui/rail/aws.ts`, `AwsDoor.tsx`, `awsDoorOpen.ts`; `insert.aws` opens it); the door's categories do
  not list a resource icon: the library's search and the list of commands find it by its name.
  Their pictures are official
  pictures (the files of `builtin/aws/official`, handed out by `src/art/official`): AWS's own icons with form and colours unchanged. They are not a shape theme:
  one picture serves a concept in every shape theme that has pictures, and `classic` draws its basic shape.
  The pictures of the first set are in the bundle; the others are two chunks, the services' (`rest.ts`) and
  the resource icons' (`resources.ts`), each fetched the first time one of its pictures is asked for, and until
  its chunk is there such a picture is answered with its square alone, in its colour and at its final size,
  so a shape made with it keeps its footprint. The files are written by
  `scripts/aws-icons.mjs` and by nothing else. The API's catalogue holds them as a list of its own,
  `aws: { categories, concepts }`, beside `concepts` and `groups` (`catalogue()` in `src/api/catalogue.ts`).
  `findConcepts` there looks through both, and who leads is the rule of the app's library, written a second
  time because `src/api` imports nothing of `src/ui`: a concept of the catalogue that the words name leads,
  else one of AWS's when the query is, whole, its short word, its label, its name or its
  id; a shape of the pack Text blocks or of a later pack that holds a word only in the id of its pack
  counts least for it (`wordFound`, `packLettersCountLeast` of `src/model/arrivals.ts`).
  Of the catalogue's concepts that match equally well, one that names a product comes after the general
  shapes unless a word of the query is the product's own, or the query is its whole label of several words of
  which one is another product's own (`aWholeLabelLeads`, which the list of commands asks in
  `src/commands/palette/order.ts`): `src/model/productShapes.ts` holds each product with
  its own words (those of a cloud maker's service are rows of `own-words.json` in the folder of its pack),
  and `findConcepts`, the Library (`src/ui/rail/library.ts`) and the list of commands
  (`src/commands/palette/stepsAside.ts`) all read it, and so does `findConcept` (`src/api/conceptNamed.ts`) for
  the shapes it suggests where it refuses a name; where that name names one cloud maker it suggests no shape of
  another, and `cloudMakers` (`src/model/cloudMakers.ts`) says which packs are a maker's; behind `aws` or `Amazon` it
  names what AWS has for the name before the general shape that is called so: the one or two services that run like
  the shape whatever they are called (not for the seven names of `SERVICE_NARROWER_THAN_NAME`, whose service is one
  narrow kind of the thing), and never the icon of the six names of `PART_OF_ANOTHER_THING`, which is a part
  of another service and whose plural is read as the name. No operation turns AWS's icon: `keepUpright` in `src/api/ops.ts` refuses a rotation other than 0 on a
  shape drawn with it and stands a turned shape upright when an operation makes it one. Tests:
  `src/model/aws.test.ts` holds the table (a list of its own, three texts a concept, what each is in a
  factory, how it is drawn); the tests of `src/art/official` the files as they are committed, the one rule of
  who draws a concept, the pictures that come later and an export that waits for them, and that an icon is
  not turned; `src/ui/rail/aws.test.ts`, `AwsDoor.test.tsx`, `awsPalette.test.ts` and `awsRun.test.ts` the
  door, its search, the palette and a run with AWS shapes in it; `src/api/aws.test.ts`, `cli/aws.test.ts`
  and `mcp/aws.test.ts` the catalogue, the search and the operations for a program.
- Where the window is too short for every family the families' list scrolls, and a pair of arrows under it
  says which way there is more (`FamilyStrip.tsx`; `familiesFit` in `families.ts`). It measures again when its
  buttons come or go.
- Everything follows the shape theme (a theme switch redraws the rail) and both app themes.

### 4.19 Debug handle

`window.__app = { useDoc, useUI, bridge, runCommand, allCommands, exportApi, sim, art, stageRoom, factory }`
(`art` is the `src/art` module, `stageRoom` the last pass of the stage's room) where `exportApi` is the
`src/export/index.ts` module and `sim` is the `src/sim/simStore.ts` module. Tests and harness scripts drive the app
through it. The app hangs the same object under the handle's earlier name too, so that a script written for that
name still works. `factory` holds `useRun`, `engine` and `stage` (§4.20) and, for tests and harness scripts, the
pure halves that `src/app/boot.ts` lists, with `openScenario`, `factoryGraph` and `shownAt`; it is put there a
moment after startup, and a
view may add a handle of its own under it (`factory.observe`). More handles are laid on it once it is
there: `factory.views` (`src/ui/factory/viewList.ts`: `register(row, parts?)`, `replace(row, parts?)`,
`list()` and `hold(until)`, for a view put on the strip by a script; the window is told with the event
`arch3d:views`), `extend` (§4.21), `tutorials` (§4.22) and `remote` (`src/remote/index.ts`: `useRemote`, the
status of the local server and of the workspace diagram that is open, `clientId`, `openWorkspaceDiagram`,
and the two ends of the view of §4.16: `applyUiAction` and `applyUiActions`, which apply what the server
relays as a tab does, and `currentViewState`, what the tab would report). Four parts of the scene lay a
handle of their own on it as they mount, for scripts and the browser tests: `layerMotion.active()`
(`src/scene/layerMotion/follow.ts`), `layerCarry.pull()` (`src/scene/layerCarry/CarryPlate.tsx`),
`dropInto.offer()` (`src/scene/dropInto/DropIntoPlate.tsx`) and `changeFlags.noteOutsideChange()`
(`src/scene/flags/ChangeFlags.tsx`).

### 4.20 The AI factory interface

The AI factory interface is where a person draws an AI factory and plays how the work of a scenario flows
across its shapes, in several views of the one diagram.

A comment in the code that names a section of "the specification", "the core" or "the chapter" cites a design
paper: a working note that is not published ([CONTRIBUTING.md](../CONTRIBUTING.md)).

- **Two interfaces** (`useUI.appMode`): AI factory, the default, and Basic, plain diagramming with a data flow. In
  Basic nothing of the AI factory is mounted but the switch back; in AI factory Basic's data flow stands down
  (§4.5): no packets, no flow bar, `flow.*` disabled but for the live feed, Space and its neighbours play the
  scenario. URL: `?app=`.
- **Seven views** of the same editable stage (`useUI.factoryView`, `?view=`): Build, Story, Simulate, Observe,
  Bottleneck, Movie and Phases (`FACTORY_VIEWS` in `store/uiStore.ts`); a view that is added while the app runs
  stands beside them (§4.21). A view is two halves, in two registries. Its **row** is its identity (`ViewRow` in
  `src/ui/factory/viewList.ts`: its id, the word on its tab, what it is for, its icon, the command that opens
  it, how its playhead moves and the lens it starts with). `views.ts` registers the seven from its table.
  The strip, the lifecycle and the commands that open a view ask `allViews()`; the palette and the cheat sheet
  list an added view by its command, as the Factory menu does under "More views", and for each of the seven the
  Factory menu writes a row by name (`src/ui/chrome/menuSpec.ts`).
  Its **parts** are what it puts in its places (`FactoryViewParts` in `src/ui/factory/slots.ts`):
  its tab of the side panel, the dock under the stage, one card on the stage, up to three buttons at
  the right end of the playback bar. A built-in view fills them through `registerFactoryView` from its
  `index.ts`, which the app loads by itself, each view on its own, so that one that fails to load is reported
  and left out and the others work without it (`src/app/factoryViews.ts`). A view never draws on the stage:
  it tells the stage what it wants through `useRun` and `useUI.setLens`.
- **How a view opens and closes** (`src/ui/factory/lifecycle.ts`; in a module and not in a component, because
  none of the shell's components is mounted while the interface is hidden, and a story is presented with the
  chrome put away). A view is open while the interface is AI factory and it is the view in
  `useUI.factoryView`. The `leave` of the view that closes has returned before anything is asked of the next
  one; then the motion of the view's row is set (`useRun.setMotion`), the store is told which part of the
  scenario the view plays (`useRun.wantPart`, from `FactoryViewParts.part`), its `enter` is called, and a view
  that says `needsRun` gets its run when there is none (`useRun.ensure`). The scenario in hand never changes
  there. A view that was added is opened and left like the seven; one with no row on the list of views is
  never the open one: Build opens in its place, unless somebody said that rows may still come
  (`holdAddedViews`). **How a dock starts**: for a view this browser keeps no dock for, the dock is what the
  view registered (`FactoryViewParts.dock`), until the person changes it (`startDocks`): closed at the
  standard height when it registered none (240 px, `DOCK_STANDARD`), and 200 px tall at the most in a window
  under 800 px high (`dockStart` in `dockSize.ts`). It is written past `setDock`, so nothing is kept in the browser
  until a person chooses; what is kept is under `superglass.dock.2` (`DOCK_KEY`).
  **While the simple UI (UI-v2) is in use**
  every dock is closed until a person asks for it: a dock nobody chose starts closed, at the height its view
  registered; `leanDocks.ts` holds what the classic UI had (the store's record of docks, the views nobody had
  chosen for, and Build's dock as the distraction-free build may hold it) and closes them all at the switch and
  as a page starts, and gives the very entries back at the switch back, through the lifecycle's own door
  (`docksNobodyChose`, `layDocksAsNobodys`), so that nothing of it is a person's choice; and the store keeps
  nothing of a dock there: `setDock` writes nothing under `superglass.dock.2` and `putDocksBack` empties nothing.
- **The welcome card** (`src/ui/factory/Welcome.tsx` draws what `welcomeOnce.ts` says). Whether it is due is
  decided once in a page load, from how the app started (`welcomeFor`): shown
  over a diagram this browser brought back, when it was not seen before, and remembered the moment it appears
  (`WELCOME_KEY`); counted as shown at a first run, where it is not shown; neither shown nor remembered for
  an example from a link. It takes the keyboard the first time it appears in a page load and not again
  (`welcomeTakesKeyboard`). Space is the key of Play and presses no button of the card: the keyboard goes
  back to the stage and the scenario plays. Either of its buttons, Esc on it, an edit of the diagram that
  undo takes back or another diagram on the stage dismisses it for good (`dismissWelcome`). Where it stands is
  `placeWelcome`, which the tutorials' card asks as well (§4.22): pushed over by a card on one side, it keeps 20 px
  from the stage's other side (`WELCOME_SIDE` in `src/ui/factory/welcomeOnce.ts`), so that the fit frames the
  diagram under it and not into the sliver between two columns.
- **One lens, one legend, one way to present.** What the
  shapes show and what is lit is a lens: `useUI.lens`, one for each view, set with `setLens`:
  one list, one key (9), one legend. The legend stands at the bottom left of the stage, names
  the lens and its groups, and is drawn in the scene while a picture is taken and while presenting, so an
  export carries its key. Presenting (`useUI.presenting`) is the same in every view: the stage alone, full
  screen. While someone presents, what is active is lit and the
  rest steps back a little, for as long as "Spotlight while presenting" is on, as it is at first
  (`factory.present.spotlight` in `src/commands/defs/roomLight.ts`): one switch, kept in this browser
  (`useUI.roomLight`), with no key, in both interfaces. In AI factory what the look is and where it holds is the
  playback's: `lightWanted` of `src/factory/playback.ts` is the one place that says where a room is looked after
  there (someone presents, in AI factory, and no picture is being taken), and in front of a room with the spotlight on the beat in hand of a run
  that goes in steps (Build and Story) is lit whether or not the view asked for it (`litWanted`). A run that goes
  in time (Simulate, Observe, Bottleneck) has no beat in hand: there the last term of `litWanted` is the work. Where
  no card, no spotlight of a view and no lens lights anything, each shape and connector stands as far forward as it
  is at work, unmarked, for a shape at work wears its ring of work already (the stage hands the playback that
  number by `readWork`: 1 while a shape's ring of work is whole, evenly down as it fades; a connector's glow); with
  no shape shown at work the whole drawing stands. A lit shape wears a ring of its own
  outside the place of a lens's ring (`scene/nodes/NodeRing.tsx` with `lit`; `litBand` of `ring.ts` beside it: 8 px
  wide on a stage of 1920 px, in proportion on another and never under 4), and the rest is drawn at 70 per cent. The
  name under a lit shape steps south, out of the way of the ring the shape wears: `src/scene/nodes/nameStep.ts`
  keeps how far, shape by shape (`setNameStep`, written by `ClearOfLitRing` of `NodeLabel.tsx` alone), and what
  hangs under that name asks `nameStep` and hangs under the name where it is. How far from a lit shape a name begins
  is one number, `litNameClear(stageWidth)` of `scene/nodes/ring.ts`, for the drawing's own name and for the
  readable names (§4.23). In Basic a slide is a saved view, and `src/factory/slideLight.ts` is the one place that
  says where a room is looked after there (someone presents, in Basic, no picture is being taken, the spotlight is
  on and a set stands). A slide is about the shapes that the view in hand shows whole: every corner of the shape's
  box and of the name under it is drawn inside the stage (`wholeOnSlide` of `src/commands/slideWhole.ts`, a pure
  rule; a zone stands out with a shape in it, a connector where both its ends do, and nothing stands out where no
  shape is whole or none is left). `src/commands/slides.ts` reads that set once, a frame after the camera has
  arrived on the view, and takes it off when the next trip starts, when presenting ends and when another diagram
  comes onto the stage. What stands out is drawn as it is and the rest keeps 0.7 of its strength, at once, with no
  ring: the two looks of the stage (`stationLook`, `connectorLook`) answer by `inSlideLight` in Basic. A scenario
  has two parts, its lead (the one piece of work it follows) and its load
  (everything else it sends), and a view says which of the two it plays.
- **The model** (`src/model/types.ts`, the last part; `src/model/factory.ts`): a shape, a connector and the
  document each have an optional `factory`: what the shape does in a run (`NodeFactory`), what the connector
  is (`EdgeFactory`: a hand-off, a call, a use or a relation), and the document's scenarios, movies, kinds
  of work, office hours and kept runs, with `today` for what a change takes and costs today (`FactoryDoc`); `picture`, a
  key of older files, is read, decides nothing and is not written again. Everything has a default
  from the shape's concept
  (`resolveNodeFactory`, `resolveEdgeFactory`), so a diagram that holds no `factory` runs without an edit and
  stores nothing.
  `useDoc` has the actions for scenarios, kinds and kept runs, and takes what is deleted from the drawing out
  of the scenarios in the same undo step.
- **The engine** (`src/factory/engine`): pure and seeded; `readFactory(doc)` reads the drawing as a factory
  (where no source is drawn, the shape that takes the work first stands in as one: `firstFree` in
  `engine/graph.ts`, whose comment says which shape that is, and why not a fixer drawn beside the line),
  `simulate(graph, scenario)` works a whole run out and returns its record (`FactoryRun`: items and spans),
  `readRun(run, graph)` reads everything else from the record: the picture at a moment, the beats, the totals.
  It needs no geometry and runs in Node (the server, the CLI and the MCP server use it). Three of its rules
  are written once and asked by every folder round the engine: what says no (`saysNo(outcome)`, and `firstNo`,
  the outcome a visit ends with when flawed work is caught) and which shapes a budget watches
  (`budgetWatches`), all three in `engine/problems.ts`, where the run can import them; and the reading order
  of a diagram (`inReadingOrder` in `engine/readingOrder.ts`, a leaf that imports nothing of the engine).
  `onlyAnswer` in `engine/graph.ts` names the shapes that take no work of their own. How the steps of a told
  story are read against the drawing is written once as well, in `engine/toldSteps.ts` (a scenario's steps and
  a step's hops, the copies of the connector a hop names, whether work travels a connector, where a hop along
  it starts and ends: `stepsIn`, `hopsIn`, `copiesOf`, `travels`, `startOf`, `endOf`), for the engine's story
  (`told.ts`) and its ways on (`ways.ts`) and for Story's recording and captions; it is a leaf that imports
  types alone, because `told.ts`, which every run is made with, reads it. `passedOver(graph, scenario)` in
  `engine/passedOver.ts` is the steps the engine passes over when it tells a story, asked before a step is
  offered or added; it asks the engine (`checkScenario`), which is why it is a file of its own: in one file
  the two would make a circle of imports.
- **Which folder may import which** (`src/layering.test.ts`): [The rules a change keeps](#the-rules-a-change-keeps)
  has the rule and its crossings, and section 3 has its files. Beside what a folder may not import, a row of the
  table can say what alone its folder imports (`src/factory/findings` and `src/scene/movie`), and a new folder of
  `src/factory` that is no row turns the test red until it says which rule it keeps.
- **What to fix, and the rulebook** (`src/factory/advice`). `adviseFactory(doc, graph, scenario?)` makes
  Build's list: what the engine says would not run (of the drawing and, with a scenario, of that scenario),
  a shape that starts nothing, and what every rule in force sees. The rules are the rows of one list (`RuleRow` in
  `rulebook.ts`: a `code`, a `level` that is never `'error'`, a short `title` and `find(doc, graph)`). The six the
  app ships are its first rows (their closed tables stay in `rules.ts`, and `shipped.ts` names them), put in by the
  call that a rule added later comes in by: `registerRule(row)` answers the function that takes the rule back, and
  refuses a code of the app's own tables. `rulesInForce()` is the list, and `onRulesChanged` tells when a rule comes
  or goes: Build registers its list anew then (`src/ui/factory/build/index.ts`). A rule that throws is left out and
  the list stands (`sightingsOf` in `advice.ts`). The kind `rule` of the app's extensions adds one from a file
  (§4.21): a rule as data, read by `src/factory/advice/described.ts`.
- **The runtime** (`src/factory`): `useRun` holds the run on the stage, makes it when it is needed, works it out
  again when the drawing or the scenario changes, and moves the playhead (`advancePlayback`, called from one
  frame callback). The scene reads `stagePicture()`, `stationLook(id)` and `connectorLook(id)` each frame and
  does not know which view is open: shapes and connectors multiply their opacity by `emphasis` (what is lit),
  connectors glow where work has just travelled and where a step of a story lights them, and
  `src/scene/factory` draws the work, what the shapes show
  (`useUI.lens`), the callouts and the caption, in the scene, so that every export has them. While the camera
  is held (`useRun.cameraHeld`), `keepInView` in `src/factory/stage.ts` keeps what is being watched in view,
  one driver for every view: in steps the shapes a beat touches and those its steps light beside the work
  (`lights`: a lit connector by its two ends), when it begins and only then; in time the
  piece of work that is followed; "the view" being the free part of the stage (§4.1). It lets go as soon as
  the person pans, orbits or zooms. Another view mode or projection is none of the three: the hold waits for
  the rig to bring the camera to rest and goes on from there. It does nothing while an export renders. A
  move of the hold's is no move of the person's: the framing stays the automatic one, and the framing the
  rig owes for it is made when the hold is over (`watchFree` in `scene/stage/Rig.ts`).
- **Who draws a run, and how** (each in its own files):
  - **nodes**: a shape that has stepped back is drawn fainter by `stationLook(id).emphasis`
    (`scene/nodes/presence.ts`); the marks that say it is pointed at or selected are not. A shape whose
    `stationLook(id).tint` is a colour wears the ring of its lens in it (`scene/nodes/NodeRing.tsx`,
    `ring.ts`): one mesh that holds the footprint, moved out in its vertex shader so that the ring is 3 px
    wide and begins 3.25 px outside the footprint at any zoom (`RING_LINE_PX`, `RING_INNER_PX`), deepened 42%
    toward ink on a light diagram (`RING_DEEPEN`). Unlike those marks it is part of the picture: drawn in a
    capture and while presenting, painted with the shape's presence times its emphasis, hidden by what stands
    in front of it, and never picked. The shape reads the tint in its frame callback, and with no tint there is no
    object for the ring. Round a picture the ring follows the footprint and what the picture paints, which has to be
    traced: in AI factory pictures are traced ahead, a few in each idle moment (`traceAhead.ts`), so that a lens
    which rings every shape at one press of a key traces nothing in that frame; a ring that comes before its picture
    is traced goes round the footprint at once and round the paint in the first frame after, and a capture traces
    there and then.
  - **edges**: every part of a connector (line, arrowheads, the label's plate and text) multiplies its opacity
    by `connectorLook(id).emphasis`, inside the connector's own fade (`scene/edges/fade.ts`), so a stepped-back
    connector is blended like one that is out of focus. Once it is selected or under the pointer its line and
    arrowheads, which are the mark, are drawn at full strength in the mark's colour; the label stays back, and
    a capture, which has no marks, shows it stepped back. `scene/edges/run.ts` is the one place of that module
    that reads the stage contract. A connector whose group in the lens has a colour is drawn in it
    (`connectorLook(id).tint`; `scene/edges/tint.ts` says which part of a connector takes it). The colour
    replaces the connector's own and is mixed with nothing of it, so on a dark diagram it is the legend's
    colour to the value; on a light diagram it is deepened 42% toward ink first (`tintOn`), as a tag's tone
    is. The width, the dashes, the arrowheads and the route, which say what the connector is, are left
    alone. A connector that is taken out of the diagram leaves as it was last drawn, in the colour of its
    lens and as far stepped back as it was: the contract knows nothing of a connector that is gone, so the
    connector says what it was drawn with as it goes (`noteEdgeLeft` in `run.ts`) and the one drawn in its
    place reads that (`edgeAsItLeft`). Stepped-back connectors that share a trunk would add up there, each
    being blended by itself: `layOnce` in `fade.ts` has a stepped-back line or arrowhead mark the stencil
    where it draws and draw nothing where another has, where the canvas has a stencil buffer; where it has
    none the picture is what it is without this.
  - **The glow** (`scene/edges/glow.ts`): a connector that work has just travelled has a halo, a second, wider
    line under the first, solid whatever the dashes, in the connector's own colour (in the colour of the ring
    where a step of a story lights the connector), see-through by 0.45 times
    the glow and as faint as the connector. It reaches 0.8 of the line's width beyond each side and never less
    than 3 px on the screen. The line itself keeps its colour and is drawn up to 160% of its width; the label
    keeps its colour. The halo is made when a connector first glows (for every connector while a run is being
    captured), is not there in Basic, and is not drawn in a picture with no background. On the screen a glow
    comes on at once and falls no faster than 0.35 s (`settleGlow`).
  - **The standing halo** (`scene/look/`): a shape or a connector whose style says `glow` has a halo for as
    long as the file says so: two soft bands under the line of a connector (`ConnectorHalo`), one band round
    the top of a shape (`ShapeHalo`), each mounted inside its thing, so it goes where the thing goes. Every
    number of a halo is in `look/glow.ts`. Keep four things: one question for its strength (`haloShown`,
    which reads `glowOf`); a halo is as faint as its thing is drawn; the halo of a connector has no least
    width on the screen (it is a count of widths of its line and shrinks with it, so from far it stays a line
    with a soft edge); and every halo is drawn lower while a run plays or a step is in hand
    (`otherLightOnStage`). Nothing is mounted for a drawing with no glow, and a halo asks for no frame at rest.
    At the most `HALOS_MOST` halos are drawn at a time. One place chooses who wears one, once for each change
    of the drawing or of the selection (`haloWearersNow`): the selected first, then shapes and connectors by
    turns in the order of the drawing, never by the view, so no halo comes or goes as the view turns. A thing
    past the bound mounts nothing (`HaloWithinBound`). On a light canvas a thing in dark ink with no hue of
    its own (black, grey, the ink of the page) wears no halo (`haloReadsAsLight`, `HALO_HUE_LEAST`): it reads
    as a shadow there, not as light. A dark colour with a hue, a strong blue for one, glows in its colour.
  - **factory-stage**: badges, callouts, the caption and the card of a piece of work are painted on 2D
    canvases and used as textures (`scene/factory/plate.ts`, `platePaint.ts`, `plateLayout.ts`), not set with
    the scene's text renderer, for the reason the flow's counters are: an export captures frame after frame
    without waiting for text to be typeset. The work is one instanced draw call; each badge and each callout
    is one more. `frame.ts` knows the frame being drawn, the stage's or an export's, for everything that keeps
    one size on screen; `itemPlaces.ts` knows where a piece of work is drawn now, for a callout pinned to it.
    Where the caption stands among the bars and cards of the interface is one rule, `captionPlace(frame,
    size, bars)` in `stageText.ts`, over the boxes `stageBars()` reads: the bottom centre, 12 px above what
    stands along the bottom of the stage under it, and on a stage too low for that the place where the least
    of it is covered; `captionRoom` says how much of the stage the tallest caption takes at the most, by the
    same rule. Which callouts are drawn is known only as the frame is drawn: more plates are made
    ready than are drawn (`PLATES_READY` in `Callouts.tsx`), and the first five whose pin is seen in the
    frame of that very drawing are (`PLATES_MOST`, `seenInFrame` in `plateLayout.ts`). The lines under shapes
    and the marks at their corners are drawn over everything, as every other text of a run is, and the lines
    are laid out before anything see-through is drawn (`StationBadges.tsx`), so that the tags on connectors,
    which give way to them, are laid out after them in the same drawing: a picture exported in one frame has
    no second drawing to put a tag right in.
  - **interaction**: a piece of work takes a press with `interaction.takePress(e, onClick?)`, under the Select
    tool only (with the Hand tool, an armed shape or the Connect tool the press is the tool's, and a
    finger dragged from it pans); a click follows that piece of work, and a double-click with a taken press
    in it is nobody's. Whoever draws the work says where it is with `interaction.setWorkProbe(probe)`
    (`RunItems` does). Where the probe says work is under the pointer, a connector is only as big as it
    looks: it takes the press, the hover and the double-click on its line at its own width and on its label,
    and its slack, its arrowheads and the reach of its ends let them through to the work (the twin of the
    rule for a connector over a shape, §4.4); no shape shows connection dots because of the pointer and no
    dot is hit; the cursor is "pointer", as on a shape. The handles of a selected shape are picked before
    the work.
- **The shell** (`src/ui/factory`): the strip under the top bar (view tabs, scenario picker, the run's
  headline and what there is to fix), the playback bar where Basic has its flow bar, the dock, the card.
  `openFinding(id)` in `shell.ts` is the one way to a finding from any view (the chip's buttons call it): it
  opens Build and its dock at that finding, and where Build cannot be opened (commands held back while the
  graphics are restored) it does nothing else. The
  side panel's tabs are the open view's own (when it has one), Design and Agent (§4.16). The properties panel
  shows the Build view's run sections first, in every view, through `registerInspectorSections`.
  What a shape has is one list of parts, `SHAPE_PARTS` (src/ui/inspector/shapeParts.tsx): each part has an id,
  the right bar's title, `shows(selection, doc)` and a `Body` that draws its fields with no frame. The right
  bar's sections (ShapeSections.tsx) and the dialog of a shape's options mount a part only through `PartBody`,
  which wears `data-part`; shapeParts.test.tsx holds the two views equal to the list. Ids and titles are in
  partNames.ts, which imports nothing.
- **The chrome in AI factory** (`src/ui/chrome`). The menu bar is `FACTORY_MENUS` (`menuSpec.ts`;
  `menusFor(appMode)` says which): the nine of Basic with **Factory** where Flow is. Every row of it is left
  out until its command exists, and the menu is off the bar until one does (`MenuSpec.whenFilled`). A view's
  own commands are listed by their prefix (`build.`, `story.`, `simulate.`, `observe.`, `bottleneck.`), in registration
  order, hidden ones left out, in a submenu named after the view. View > Interface starts with the two
  interfaces, the one in use ticked, and in AI factory has a row for `factory.panel`. The interface switch
  is in the top bar of both interfaces: it is the way back from Basic. What is built for both interfaces
  stands in Basic too, the two buttons that hide the side panel and bring it back among it (§4.16). The
  top bar gives up words in this
  order: the interface switch's two words first (in a bar of 1400 px or less always; in a wider one as soon
  as the name and where the diagram is kept do not fit whole beside them, measured by `wholeWords.ts`, which
  marks `.chrome-top[data-crowded]`), then the words of where the diagram is kept
  (`.chrome-title[data-compact]`), then the actions' words and the menus at fixed steps. The right of the bar
  has the same steps in both interfaces, so nothing moves under the pointer when the switch is pressed. The
  status region a screen reader hears (`announce.ts`) also says "Scenario playing", "Scenario paused" and, when a
  run has played out, "Scenario at the end" (where the place line of the simple UI stands, the sentence of a stop
  at a breakpoint in the place of the pause),
  "AI factory interface, Build view" and "Basic interface", and the view's name when the view changes. The
  message with the keys of presenting is told by what it says (`saysPresentingKeys` in `toastList.ts`): it is
  on screen for three seconds from when it is drawn (`PRESENTING_KEYS_MS`), whatever the store does with it
  meanwhile, and goes the moment presenting is over: a message that is due already is let go with the change
  that made it due, not a timer later (`dueAt`; `src/ui/Toasts.tsx`). Where the place line of the simple UI
  speaks no message is drawn as a pop-up: it stands at that line's right (`src/ui/chrome/leanStands.ts`; the
  paragraph of the simple UI's voice under "the top of the window is two lines of words"). A greyed row of a menu that says why
  (`saysWhy` in `src/ui/chrome/menuSpec.ts`: of a menu, the Factory menu; of a submenu, among them "Connector",
  "Ticked layers" and "Diagram inside"; or of one row; `saysOnly` for a row that says some of its reasons alone, as
  Align, Space evenly and Make the same size say only a reason of a group: to ungroup one whole group first, or that
  a group counts as one shape where Space evenly has too few) prints its command's reason under its name;
  rows greyed for one
  reason one after another print it once, under the first of them, and each of the others carries it as its `title`
  (`saidReasons` in `src/ui/chrome/menuItems.ts`; "Align and space" on the bar over the shapes reads the same rule). A view's hint in the status bar (`FactoryViewParts.hint`) is asked again whenever
  a store says it may have changed, and twice a second besides (`ASK_AGAIN_MS` in `useStatus.ts`), since a load that
  plays changes its counts with no store saying so; the bar draws again only when the sentence differs. As the
  status bar narrows it lets its least important fact go first (`chrome.css`, whose rules read the bar's inner
  width, 20 px less than the window): the counts go in a bar of 920 px or less and the layer's fact in one of
  720 px or less; while the bar says how far a run has played, the counts go in a bar of 1270 px or less and the
  layer's fact in one of 870 px or less, so that a window of 1280 px still names the key of the list of commands
  (`statusSteps.test.ts` holds the four steps). The corner that names that key goes by no width: it says the
  longest wording that leaves the sentence at the bar's left every word (`fitCorner` of cornerFit.ts).
  A larger interface text is a narrower bar: the steps of the top bar, the view bar and the status bar in
  src/ui/chrome/chrome.css are each written as one number, of six digits at the most and rounded up: the px at the
  usual size over the bar's usual letter (`104.616em` is 1360 px over 13 px), in em of the
  bar itself, so each bar gives way by its own letters and the diagram's name stays whole
  (chromeGivesWay.css.test.ts and statusSteps.test.ts hold the px of the usual size, e2e/text-size-fit.spec.ts
  the larger steps). The status bar's pair "A− A+" (TextSizePair.tsx) runs `settings.textSmaller` and
  `settings.textLarger` and stands last in the bar, after the corner, only where the corner says its long
  wording beside it: the counts give way before the pair does, and with the pair gone they are back
  (pairFit.ts); one watch, `useFitted` of cornerFit.ts, fits both again when the bar, its words, a font or the
  text's size changes.
- **The stage's context menu** (`src/scene/overlay/contextMenu.ts`) has AI factory's own entries, each behind
  `inFactory()`, and Basic's menu has none of them. Basic's menu has
  what is built for both interfaces, among it "Auto arrange" and the canvas's three rows on the empty stage
  (§4.27), the row "Change shape…" on a shape (§4.18), and "Next connector path:
  right-angled, straight, curved" and "Tidy this connector" on a connector. In every view a connector's menu
  leads with "This is", then "Edit label" and "Options…"; a shape's leads with "Rename" and "Options…": the
  way to the right bar is Build's `build.edit` (Shift+Q) and no row of the menu: it shows the Design tab and
  the properties and puts the keyboard in the first row of "In a run" (Observe's "Show its properties" does
  the same by `src/scene/overlay/showProperties.ts`). While
  Build is open the menus also have that view's entries, each for as long as its command is registered. The
  chord beside an entry is chosen among the command's chords that work with the keys as they are set (`chordOf` of
  `menuRows.ts`): the first on no function key, or the first where every one is on a function key (`shownChord` of
  `src/commands/registry.ts`). While single-key shortcuts are off (`help.singleKeys`, section 6) a chord that is a
  single key does not work, and a command that has only such chords shows none, so that no entry names a key that
  does nothing then; the strip and the playback bar choose among a command's own chords that run it now
  (`workingChord` in `src/ui/factory/useShellCommand.ts`, over `liveChords`), and every other button asks
  `liveChord` of the registry. Basic's menu chooses among all of a command's chords
  whatever that setting is.
- **Connectors look like what they are**: in AI factory a new connector gets its role's look once, in the same
  edit, however it is made (the Connect tool, a dot pulled onto a shape or onto empty space, the six commands
  `insert.connected.*`, "Connect the selected shapes"); the role itself is stored only when a person sets it.
  One function says
  what a new connector gets, `connectDefaults(content, edge)` in `src/model/factory.ts`: the look of the role
  the rules read for it, asked of the diagram with the connector in it, and its data flow turned off when
  that role is a use or a relation, so that Basic plays no packets along it; a connector with no stored role
  between two different shapes that both stay out of a run keeps the data flow it was given
  (`bothEndsStayOut`), so that a drawing of such shapes plays. Every way of making a connector
  asks it: `lookWhenDrawn` and `addConnectedCopy` in `src/scene/interaction/create.ts`,
  `src/commands/connectedShape.ts`, the `connect` operation of `src/api/ops.ts` and the fixes of the advice
  (`src/factory/advice/fixes.ts`). Where a connector made later changes what an earlier one is in a run, the
  earlier one's look follows for as long as it is still the look it was given (`relookDefaults`, beside
  `connectDefaults`). In Basic a new connector gets no such look.
- **Files**: `factory` is read one known field at a time like the rest of a document; §4.7 ("Runs and the AI
  factory part of a document") has its limits and the run's own file.
- **Keys**: section 6, group Factory. The digit row is read by its place when nothing but Shift is held, so
  Shift+0 … Shift+4 (Basic and the first four views; Bottleneck is Alt+Shift+5) and the camera's digits are
  the same keys on every keyboard;
  the playback commands run while the stage swaps one diagram for another (`Command.duringSwap`).
- **Where the room is small** (a window of 1280 by 720): With a run on the stage the legend draws what its lens
  lists only where its room holds a whole line of it between the title's line and the block of what work waits
  for (83 px); under that the groups are counted on the title's line. A look that is chosen scrolls Observe's
  side tab to the look's own block.

### 4.21 Extensions: what is added to the app is data

An extension adds a view, a set of icons or a rule to the app as data: an agent writes one from what a person
describes, the person adds it, and what the app ships is registered the same way.

`docs/extensions.md` says what an extension is, who can add one, the four tools,
the command line, the bounds and the contract of each kind in full. The app registers three kinds: `view`,
`icons` and, from a file, `rule`. Section 3's seven rows of extensions say which folder is whose.

- **An extension is data, never code.** It is one small file that the app reads and interprets (`Extension` in
  `src/extend/format.ts`: `format`, `version`, `id`, `kind`, `contract`, `name`, `about`, the stamps `by`, `made`,
  `changed`, `accepted` and `on`, which whoever keeps it writes and never takes from what was sent, with
  `remembered` where its kind asked for something to be kept for good, and `content`, which is its kind's to
  read; a file of one is named `<id>.superglass-ext.json`, `EXTENSION_SUFFIX`).
  Its id is `x-`, then lower-case letters, digits and hyphens, 32 characters at most in all
  (`isExtensionId` in `src/extend/id.ts`). **The rule a maintainer keeps: nothing the app ships begins with
  `x-`, and nothing an extension brings is run.** So
  whether a thing comes from outside the build is read off its id alone, and every list of the app's own stays
  closed (`FactoryView` and `FACTORY_VIEWS` keep their seven members).
- **One door** (`parseExtension(input, options)` in `format.ts`). It trusts nothing, in the manner of
  `parseDocument` and `parseArtwork`: the input is made plain data first, values are read as own properties,
  one known field at a time, and copied into fresh objects, and the kind reads the content the same way. It
  never repairs: an extension is taken as it was written or not at all, and every fault is a sentence that
  names the field and says what is allowed. `EXTENSION_LIMITS` has the numbers. Pure: no React, no DOM.
- **Kinds** (`src/extend/kinds.ts`). A kind is a small row and, behind it, its work. The row (`KindRow`) is
  what every list is made of: its id, how the app says one member and several, the newest contract the app
  reads, one sentence of what a member is, how a person would ask for one, how many earlier states of a
  member are kept, the members the app ships (`builtIn()`), the examples it ships and what loads its contract
  in words (`contractText`). The work (`KindWork`) reads a member's content: `check(content, problems)`,
  `says(content)` and, for an agent's try, `shows`; a kind may add `remembers` and `merges`.
  `registerKind(row, work)` takes the work or what loads it; in the tab the work comes with its first use
  (`workOf`), never with the app's start. `registerBuiltInKinds()` (`builtInKinds.ts`) has one line a kind:
  the app offers no kind that is not registered. **A new kind joins in five places**: its line there (a row
  and what loads its work); its taker's line in `src/extend/start.ts` (`lazyTaker`), and in the server's
  process too where the taker is pure, as `takeIconSetsHere()` is called by `openExtensionShelf`; its
  contract's text (`KindRow.contractText`), laid in `docs/extensions.md` between the kind's two marks; its
  examples and its hostile files; and a test that holds it with `holdKind` (below).
- **Taking a member in** (`src/extend/taking.ts`). Each kind gives a taker: `take(extension)` makes the member
  part of the running app and answers how to give it back and, where it can, how to change it in place. An
  extension is taken in when it is accepted, on, and its kind has a taker (`isToBeTaken`). `settle()` brings
  what is taken in line with the one list of extensions a process has (`known()` in `known.ts`), and it is the
  only thing that calls a taker. A taker that throws leaves that one extension out, with a sentence
  (`troubleOf`), and the rest stands.
- **The shelf: one set of rules** (`src/extend/shelf.ts`). `Shelf` is the rules and a `ShelfKeeper` is where
  the states lie, so the two shelves the app has answer alike: `MemoryShelf` (a keeper in memory: a tab with no
  workspace behind it, and the tests of a kind) and `ExtensionShelf` in `server/extensions.ts` (a keeper on the
  workspace's folder). A shelf stamps what it keeps, keeps a new extension as offered until a person adds it,
  keeps the earlier states of each, and tells what happened (`News`). Its changes are `put(input, by, opts)`,
  `setState(id, change, by)`, `remove(id, by)`, `putBack(id, by)` and `putNewer(id, by)`; each answers at once
  with a `ShelfAnswer`: the extension as it is kept, or a status, one sentence and the faults. `by` is who
  asks, an agent or a person (`Asker`). **Only a person adds**: `put` with `accept` and `setState` with
  `accepted` are refused to an agent (`ONLY_THE_PERSON`, status 403). That is a rule for agents and not a
  fence, as the head of `shelf.ts` says: who asks is a label the caller writes.
- **"Put back" and "Newer"** (the same file). Beside its present state each id has two piles (`Pile`):
  `behind`, what it held before each change, and `ahead`, what each put back replaced. `putBack` takes the
  newest state behind and lays the present one ahead, `putNewer` goes the other way, a state at each call. A
  change, a switch and a taking out lay what was there behind and empty what is ahead (`afterAChange`), as any
  undo does; adding what was offered is no state to go back to and leaves both piles. A pile holds as many
  states as the kind keeps (`KindRow.keeps`: 10 of a view and of a rule, 3 of an icon set). What was taken out is
  the newest
  state behind of an id that is no longer on the shelf (`takenOut()`), kept for the ten ids that went last
  (`EXTENSION_LIMITS.takenOut`). What a person adds where nothing stood begins anew, with nothing of an
  earlier extension of that id to go back to; an offer there leaves it. A step that an agent asks for never
  adds: where the id is not added now, the state comes back as an offer (`afterStep`).
- **Kept with the project** (`server/folderKeeper.ts`). The server's keeper holds one extension a file,
  `<workspace>/extensions/<id>.superglass-ext.json`, and both piles of an id in `extensions/.history/<id>/` (the
  name of a state ahead ends `.ahead.json`). **Nothing a request wrote ever becomes a path**: a file's name is
  made from the checked id (`isExtensionId`), and an id that is none names no file. A file is written through a
  temporary file and a rename, so a reader never sees half of one. The folder is looked at again at every
  question and a file is read again when its time or size changed, so a file laid there by hand is seen at the
  next question: one that does not pass the door is listed with its fault, taken in nowhere and never written
  over; one whose name is not its id is passed over. A file is found under every ending that is read
  (`src/model/fileEnds.ts`) and is written and removed under the name that it has; a new one gets the ending
  that is written. An id that has a file under more than one ending is listed once, with a fault that names
  its files, and none of them is read or written: the earlier states are kept by id.
  `openExtensionShelf(workspaceDir)` is how the server, and
  the command line on a folder with no server, open it: the kinds are registered, the work of each is at hand
  (the shelf asks the door at every put and does not wait for it), and the process's own list (`known()`)
  follows the shelf from then on, so that what the server answers of views and of icon sets is what a tab
  shows. The routes under `/api/extensions` (`extensionRoutes`; `docs/api.md` has each) are each a reading of
  the shelf or one step on it. Who asks is read off the request's label (`X-Superglass-Client`): `AGENT_LABEL` in
  `src/api/agentLabel.mjs` is an agent, anything else a person. The news of each change that a route made goes
  to every open stream as `event: extensions`, with the label of who asked (`StreamNews`); a file changed by
  hand, or by the command line on the folder, is told to no open page.
- **A tab follows the workspace** (`src/extend/workspace.ts`, `remote.ts`, `client.ts`, `start.ts`). The
  server marks the page it hands out (`<meta name="superglass-extensions">`, laid by `server/static.ts`), and only
  a marked page asks (`shelfIsMarked`). With the dev server, or a server older than the app, no
  request is made, and the tab keeps a `MemoryShelf` of its own for the life of the page
  (`keptForThePageOnly()` says whether it does): what is added there is gone with the page, and File,
  Extensions says so. `readTheWorkspace()` in `start.ts` asks the workspace's shelf what it holds and takes it
  in: at the page's start, when the window comes forward, when a stream answers again, when the tab comes to a
  workspace diagram, and for a script's action that names a view the tab has not taken in. A page whose
  workspace holds nothing pays that one small request and loads nothing more (`holdsNothing`). Between those
  readings the tab follows the news on a diagram's stream (`workspaceNews` of `workspace.ts`, then
  `heardFromWorkspace` in `client.ts`): the list is read again and the news passed on, but for the tab's own
  echo, which it tells by its label. Once the shelf has answered, the tab's shelf is a `WorkspaceShelf`
  (`remote.ts`): the methods of a shelf in memory, each answering a promise. Every change is asked of the
  server's routes, which keep the rules, and what the server hands over goes through the tab's own door
  before it is listed, so a tab never takes in what its own build cannot read. It holds a state for as long
  as its row in the server's list carries the same mark (`ExtensionShelf.markOf`), which moves with everything
  the file holds, a file changed by hand too. `whenFirstTaken()` settles when the first list is in and what it
  holds was taken in or failed; until then the shell holds a kept view that was added (`holdAddedViews`), so
  that it is neither thrown out to Build before its row came nor kept open for a row that never comes.
- **The tab's side, for scripts and tests**: `window.__app.extend` (`check`, `offer`, `add`, `accept`,
  `setOn`, `takeOut`, `putBack`, `putNewer`, `list`; `src/extend/start.ts`). Every function but `list` answers
  once the change is kept and what follows from it is on the screen. `offer(json, by?)` is what a tool of the
  agent's amounts to: kept as offered until `accept(id)`, the card's button; `add(json)` is a person's own,
  added at once.
- **For an agent and at a terminal** (`src/api/extensions.ts`, `mcp/extend.ts`, `cli/commands/extend.ts`). An
  agent has four tools (`EXTENSION_TOOLS`): `get_extensions`, `try_extension`, `set_extension` and
  `remove_extension`, on the MCP server (`registerExtensionTools`) and on the list of tools a chat's agent
  gets (`server/agent/harnesses.ts`). They always ask under the agent's label, whoever started the MCP server,
  so no tool adds for the person. `superglass extension` has `list`, `show`, `contract`, `try`, `add`, `on`, `off`,
  `remove` and `undo`. It asks as a person (`add --accept` adds at once): of the server's routes where one
  runs (`routesPort`), of the folder's own shelf where none does, and `contract` needs neither. **Every
  sentence of an answer is made in `src/api/extensions.ts`** (`getExtensions`, `tryOutExtension`,
  `setExtension`, `removeExtension`, `putBackExtension`; `Voice` says whether a tool or a terminal reads it),
  and a refusal is the shelf's or the door's own sentence, passed on word for word: a tool and the command
  line cannot say one thing two ways. `contractOf(kind)` is a kind's contract in full, the kind's own text
  (`KindRow.contractText`), and `src/api/extensions.test.ts` holds `docs/extensions.md` to it.
  With each message the chat's agent is told in one line
  what is added and what is offered (`extensionLines` in `server/agent/context.ts`, §4.16).
- **What a person sees** (`src/ui/extend`). File, Extensions (`extend.manage`; the dialog is open while
  `useUI.dialog === 'extensions'`) lists what the app is made of and what was added, with "Add from a file…"
  (`extend.addFile`) and the examples the kinds ship. A row of what was added has its switch, "Put back",
  "Newer" and "Take out"; the two in the middle are greyed while nothing lies that way and say so
  (`nothingOn`), and what was taken out stands under "Taken out" with a "Put back" of its own. What was
  offered and not added yet has a card that asks ("Look first", "Not now", "Add to my app"). "Look first" shows
  one state of an offer without adding it (`look.ts`); a kind gives a look by the `preview` that its taker's
  module exports, or with `registerPreview` of `src/extend/taking.ts`. What an agent did to something a person
  had added takes effect at once and is said once, with "Put it back" beside it (`sayWhatAnAgentDid` in
  `follow.ts`; `putItBack` in `OfferCardBody.tsx` turns a switch again, puts a change or a taking out back,
  and takes back an agent's own put back by the step forward). The
  two commands are there in Basic as in AI factory: what the app is made of and what a person added is no part
  of the AI factory. Nothing of the dialog or the card is in the first download but what
  mounts them (`ExtensionsDialog.tsx`, `OfferCard.tsx`). One file has the words of both (`words.ts`).
- **The card of a newer version** (`src/ui/update`) stands in the offer's corner and stands back for it; in
  the 3D view it stands under the view cube (`CUBE_CORNER` of `src/scene/stage/cubeShown.ts`). The page asks
  its own server (`GET /api/update`) once after it has loaded and when its line is back, never where no server
  answered, and once more 90 seconds after the first answer of a page load that says the server has not heard
  yet. A page that stays open asks again ten minutes after its last question, for as long as it has no card
  and its load may show one; while nobody sees the page it asks nothing by a clock, and asks once when it is
  looked at again and a question came due (`store.ts`); the question ends after ten seconds, and an answer of
  more than 32,768 bytes is not read (`answer.ts`). An answer is news only where its newer version is newer
  than the version that it says runs, as the page reckons it itself (`newer.ts`), and its command is, letter
  for letter, one of the three that the page writes itself from the package's name and that version
  (`news.ts`: `npm install -g <package>@<version>`, `npm install <package>@<version>`,
  `npx <package>@<version> start`); the words of the card follow the command (`words.ts`). What is new comes with
  the answer, up to five releases of six lines each, and the page reads it by the bounds of
  `cli/update/whatsNew.ts` again (`releaseNews.ts`): three lines of the newest release stand in the card, the
  rest behind one button, all of it plain text. The one link, to the changelog of that version, is written by
  the page. The first card of a page load stays as it is until its cross, and under one key the page keeps the
  version that the cross closed (`skipped.ts`). The card is a chunk of its own (`UpdateCardBody.tsx`).
- **Update and restart** is the card's button where the server says that a press can install (`press` in the same
  answer, read by `press.ts`; the server's side is `server/updatePress.ts`); elsewhere the card has the line to
  type. The page installs nothing: it posts the version and follows the steps, from the event `update` of its
  stream and by one question a second (`pressing.ts`). When the new version answers, the page that was pressed
  waits until its drawing is saved and loads itself again; a film in hand, a message that is not sent or work
  that is not saved keeps it, and the card says which (`ownPressing.ts`). The tab keeps that it was pressed
  (`pressed.ts`), so the page that is loaded next says once which version runs. Any other page of the server
  notices the other version when its line is back, and has a message with "Reload this page"
  (`filesUpdated.ts`).
- **A view as data** (`src/extend/view`: the kind `view`, contract 1). A view's content is a description
  (`ViewContent` in `view/types.ts`) written in closed lists of words (`view/vocabulary.ts`: `VIEW_BLOCKS`,
  `VIEW_ICONS`, `SHAPE_FIELDS`, `VIEW_LIMITS`; of the blocks, the two of `BLOCKS_BUILT` are drawn), and the
  check holds it to them word for word (`view/check.ts`): what a list does not name, a view cannot say.
  `fill(content, input)` in `view/fill.ts` is the one pure step between a description and what is drawn: for
  a run it answers the card's sentence and facts, each block's columns and rows, and the plates;
  `view/text.ts` says the same answer in words. **No second way to count**: a row of shapes is a row of
  Simulate's table "Shapes" (`shapeRows` in `src/factory/simulate/shapeRows.ts`), and every number is said by
  `src/factory/words`.
- **The host of added views** (`src/ui/factory/added`). One host turns a description into a view, through the
  same two calls as the seven (§4.20): a row of the list of views (`registerViewRow`) and what it puts in its
  places (`registerFactoryView`), with blocks the app owns. It is loaded with the first view that is taken in
  (`lazyTaker('view', …)` in `src/extend/start.ts`). Its `take` changes a view in place, so a person who looks
  at the view while it changes stays in it; its `preview` is "Look first": the view is opened under a band
  "Not added yet", and "Not now" gives it back. An added view gets the command that opens it
  (`factory.view.<id>`, with no chord), has no commands of its own (section 6) and registers no suggestions
  for the chat.
- **A view that was added, for a script** (`src/api/view.ts`). Its id is its extension's (`AddedViewId`,
  `isAddedViewId`). The factory action of the API, `show_scenario` and `superglass view` with `--view` take it
  while the view is added and on. The server judges, on its own list (`addedViewRefused`): offered and not
  added yet, switched off, or not there, each in a sentence. `keptExtensionRefused(id, kind, called)` is the
  one place for the first two, for a view a script opens and for a shape theme an operation sets
  (`setSettings` in `src/api/ops.ts`). A tab that has not taken the view in yet reads the workspace's shelf
  first (`addedViewCame` in `src/remote/uiActions.ts`), and does not open a view that still did not come: the
  shell would give way to Build, and the person would be taken from where they are for nothing.
- **Icon sets** (`src/extend/icons`: the kind `icons`, contract 1; the code and a drawing's file call a member a
  shape theme, §4.13). A set's content gives `pictures` (artwork text by concept id), a `grammar`, or both, and a
  picture wins for its concept. **One check** (`readIconSet` in `src/art/check.ts`, whose faults alone are
  `checkIconSet`; `SET_RULES` has its numbers) holds a set at the door, holds the sets the app ships in a
  test (with `builtIn`), and is what `scripts/art-check.mjs` calls on a folder. `registerShapeTheme` looks at
  nothing, so a set from outside passes the check before it gets there. What a set is read as, and so what is
  kept and handed to the registry, is each picture as the app writes it out (`serializeArtwork`), never the
  text it came as. A grammar (`IconGrammar` in `src/art/grammar.ts`: a paper, an ink, a pen, `dash`, `corner`, a frame
  for each family of concepts, a sign) draws every concept the set has no picture of its own for:
  `makeSet(grammar)` answers the maker the registry asks (`ShapeThemeMaker`), `framedTile` in
  `src/art/frames.ts` draws, and the signs are those of the shared table (§4.13). The taker is pure (`take` in
  `icons/take.ts`), so it runs in the tab and in the server's process (`takeIconSetsHere()` in
  `icons/here.ts` registers it there): the set comes in through `registerShapeTheme(theme, artworks, maker)`,
  with its row after the shipped sets and before Classic shapes, and a change is a giving back and a taking in within
  one tick. A put that says `merge` lays the sent pictures over the set that is kept (`KindWork.merges`), so an
  agent sends many pictures in several calls.
- **A drawing keeps its set** (`src/art/registry.ts`; its head has the rules in full). **A set never writes a
  drawing, and a drawing never loses its look for a set that comes and goes.** A set from outside the build
  is told by its id alone (`isOutsideSet`), and an art id of such a set is answered whether the set is there
  or not: with the picture of the concept's maker where it has one (AWS's), else with the set's own picture,
  else with what its grammar draws, else with what stands in for any theme (the `tiles` picture, or a tile
  made at run time). A set that is given back while the app runs (switched off, taken out) is at rest: it is
  not drawn, and what it said of each concept stays known, so a shape made meanwhile is the set's in size and
  colour (`lookArtwork`). A set the shelf holds and nobody draws is laid at rest the same way
  (`restShapeTheme`, called by `keepShelfSetsAtRest` in `icons/rest.ts`). Of a set that is neither there nor
  at rest nothing is known (`isUnknownSet`), and a step out of it keeps every size (`restyleNode` in
  `src/model/themes.ts`). A shape holds its body colour in the document, so after a set's paper changed the
  shapes made before wear the former one. The kind asks the shelf to keep the papers a set had (`papersAfter`
  in `icons/papers.ts` is its `KindWork.remembers`; the shelf keeps the answer as `Extension.remembered`),
  whoever takes the set in says them to the registry (`setFormerFills`), and `isFormerFill` tells such a
  colour from one a person chose. "Repaint this drawing" (`repaint` in `icons/repaint.ts`) gives those shapes
  the present paper: a person's press, one undo step. An export waits for a set that may still be on its way
  to the page (`holdOutsideSets`, `officialArtReady`), ten seconds from the page's start at the longest
  (`LONGEST_ON_ITS_WAY_MS` in `src/ui/extend/icons/start.ts`), and then draws with what stands in. The stage
  does not wait: a drawing in such a set is drawn with what stands in, and when the set comes each shape is
  drawn with the set's picture and its connectors end on that picture's outline (`useDrawnRoutes` in
  `scene/handles/carried.ts` hears the pictures and asks the router again).
- **Icon sets in the window** (`src/ui/extend/icons`). The tab's part loads with the first set that is taken
  in or looked at (`lazyTaker('icons', …)` in `src/extend/start.ts`); `start.ts` of that folder is in the first
  download and only looks. "Look first" on an offered set opens the sheet (`Sheet.tsx`): every concept a set
  can draw, on the dark and the light ground, drawn from the set's content, which never reaches the registry.
  While the set a drawing is in is away (switched off, offered and not added, taken out, or not in this app)
  a chooser of icon sets lists it as one row more, before Classic shapes (`chooserSets` in `away.ts`), and
  a person is told once for a diagram that Icon tiles stand in (`awayNotice`). Where the open drawing wears a
  former paper of its set, a plate offers "Repaint this drawing" (`paperOffer.ts`; `platePlace.ts` says where
  it stands, and where the top of the stage has no room for it, it is not drawn until there is). An added
  set's command `theme.<id>` comes and goes with the registry's news (`src/commands/defs/themes.ts`).
- **A rule from a file** (`src/extend/rule`, `src/extend/shapes`). The kind `rule` is a rule of a drawing as
  data, which Build's list "To fix" runs beside the six rules the app ships (the rulebook, §4.20). Its content
  has five fields (`RULE_FIELDS`): `level`, which is `warning` or `hint` and never `error` (`RULE_LEVELS`: only
  the engine knows that a drawing will not run); `shapes`, the shapes it looks at, of those that take part in a
  run; `reaches`, only the shapes from which a way leads to a shape it names; `without`, only where such a way
  passes no shape it names; and `say`, the sentence of a row, with `{name}` and `{to}` (`SAY_PLACES`), 200
  characters at the most (`RULE_LIMITS`). The extension's id is the rule's code and its name the rule's short
  name (`ruleOf` in `take.ts`). The taker is pure: `describedRule` of `src/factory/advice/described.ts` turns
  the description into a row of the rulebook, and it comes into force through `registerRule`, the one call
  every rule comes in by; one rule has a row for each of the first twelve shapes it flags in a drawing and one
  row for the rest (`RULE_ROWS`). "Which shapes" is the app's one filter (`src/model/shapeFilter.ts`, §4.11),
  which has the word `does` for who does the work at a shape. An extension may use the fields of
  `EXTENSION_SHAPE_FIELDS` and is refused those of `WITHHELD_SHAPE_FIELDS`, each in a sentence that says why,
  within `EXTENSION_SHAPE_LIMITS`: `checkShapes` of `src/extend/shapes/check.ts` refuses what is not for an
  extension and hands the rest to the app's one reader (`src/api/filterRead.ts`). **The rule a maintainer
  keeps: every sentence that refuses a rule is made in `check.ts` (a filter's faults in `src/extend/shapes/check.ts`
  and in the app's one reader), and what is said of a rule in `text.ts` and nowhere else** (`says` for the card
  that asks, `foundSaid` for what it found in a drawing, `whyNothing` for why it flags nothing there). In the tab
  the taker comes with the first rule that is taken in (`lazyTaker('rule', …)` in `src/extend/start.ts` loads
  `src/ui/factory/rules/index.ts`), and there it also says one line of what the rule found in the open drawing
  (`sayOnArrival` of `src/ui/factory/arrival.ts`: never at the app's start and never while the interface is Basic).
  `here.ts` registers the same taker in a process that has no page (`takeRulesHere`): the kind's
  own test is its one caller, and the server's shelf takes icon sets alone (`openExtensionShelf`).
- **Tests.** `holdKind(kind, options)` in `src/extend/testkit.ts` holds a kind to what every kind promises:
  every example passes the door, is offered, added, changed, switched off and on, taken out and put back, and
  at the end everything is as it was before; every hostile file is refused with at least one sentence and
  changes nothing. The kind `view` is held so in `src/ui/factory/added/contract.test.tsx` and `host.test.tsx`,
  on the files of `src/extend/view/examples/` (`costs.superglass-ext.json`, twelve descriptions under `asked/`,
  twelve hostile files under `hostile/`). `src/extend/testKind.ts` is a kind made for the tests of the
  mechanism itself; no app code imports it. The kind `icons` is held so in `src/extend/icons/icons.test.ts`, on
  the three examples and the fourteen hostile files of `src/extend/icons/examples/`, with the built-in
  sets passing the same check; `src/art/outside.test.ts` holds what a drawing keeps while its set is away, and
  `src/extend/icons/server.test.ts` icon sets in the server's process. The kind `rule` is held so in
  `src/extend/rule/rule.test.ts`, on its example and its hostile files (`src/extend/rule/examples/`); the reader of
  a described rule, a filter as an extension writes it and the tab's taker with its line have their tests beside
  them (`src/factory/advice/described.test.ts`, `src/extend/shapes/check.test.ts`,
  `src/ui/factory/rules/take.test.ts`). The shelf's rules are held on a shelf in memory (`src/extend/shelf.test.ts`,
  `client.test.ts`) and on the folder with its routes and its news (`server/extensions.test.ts`); a page's start on
  a marked page in `src/extend/startWorkspace.test.ts`. The tools, the command and their sentences:
  `mcp/extend.test.ts`, `cli/extend.test.ts`, `src/api/extensions.test.ts` and, for what the chat's agent is told,
  `server/agent/extend.test.ts`. The whole path in the running app is the walk and the browser test of section 3's
  row.
- **Packs** (`builtin/README.md`; `docs/api.md`, "Packs"). A pack is a folder with a small file,
  `superglass-pack.json`, that says what it brings: shapes (`shapes/<id>.json`), an icon set, or both. The packs
  that come with the app are the folders of `builtin/` at the repository's root, compiled in as the texts of
  their files (`src/packs/shipped.ts`); a build carries those texts without the line breaks and spaces between
  the words of their JSON (`src/packs/carried.ts`, the plugin `packsWithoutSpaces` of `vite.config.ts`).
  **Every shape of the catalogue is such a file.** A family of the
  Library is a pack, and so are the shapes of Kiro, of Strands, of the C4 model, of the Open Factory Spec, of
  `cloud/` and of `abstract/`, and `src/model/defaults.ts` writes none of them:
  `CONCEPTS` is `shapesInOrder(SHIPPED_PACKS)`, the files in the order each says (`order`), whatever pack each
  is of. `takePack` (`src/packs/take.ts`) is the one loader of a pack whatever road it came by, `shipped` or
  `copied`: which kinds are read of a pack is decided by the road its caller names and by no word of the
  pack. `readShape` (`src/packs/shape.ts`) is the one reader of a shape's file, which is data and never code:
  its name, its family, its outline, its colour, its size and its glyph, by words of lists the model closes.
  A row of the table of `builtin/aws` passes the same reader, handed as an object and not as text
  (`shapeOfSaid`), and is made a shape by the loader of rows (`shapesOfRows` of `src/packs/rowsAsShapes.ts`),
  which leaves a row that the reader refuses and says it in one sentence (`AWS_ROWS_LEFT`).
  The folder of the table then holds those shapes as a pack holds its shapes, and `EVERY_SHIPPED_PACK` names
  every folder of `builtin/`: whoever lists what comes with the app reads it, and whoever rules by the
  catalogue reads `SHIPPED_PACKS`.
  A file may also say `run`, where the shape differs from its family in a run (`src/model/runRow.ts` lists the
  fields with their bounds, and `CONCEPT_DEFAULTS` of `src/model/factory.ts` gathers the files' rows, by the
  shape's id); `sim`, its data flow (`src/model/simRow.ts`); `words`, the everyday words it is found
  by (`everydayWords` of `src/ui/rail/library.ts` reads them, and answers nothing where the file gives none);
  and `like`, the shape it takes
  what its own file leaves out from, and runs as (`runsLike`). `scripts/shape-files.mjs` holds every file in
  the one form. So that reading a shape from a file changes nothing a saved drawing names, kept lists hold the
  catalogue as it is: the ids of the shapes in their order, their rows and their runs (`src/model/kept/`,
  `src/model/kept.test.ts`), and the artwork's ids and the icon sets (`src/art/kept/`, `src/art/kept.test.ts`);
  a shape that is added renews them on purpose, by the command the test names. A pack that a person copies
  into `<workspace>/packs/` is read by the server (`server/packs.ts`, the routes under `/api/packs`; the page's
  half is `src/extend/packs`). What it reads is a stranger's folder: the server lists the folder itself and
  follows no link, a request never names a path, a picture and a shape's text leave as text inside JSON, a
  shape's file counts only once `readShape` has taken it, everything has a bound (`PACK_LIMITS`), and a page of another site or of another local port is refused before the
  folder is looked at (`fromOwnPage`). A pack's small file is read under each name that `TECH.packFile` gives,
  the newest name first (`PACK_FILES_READ` of `src/extend/packs/manifest.ts`): by the server, by the reader of
  a repository's listing and by a build. Where a pack holds two such files, the first one found is its small
  file and the other is not read. A sentence about a small file names the file that is there. The page asks for
  the list again when its window comes forward (it is seen again, or takes the keyboard again:
  `src/ui/myShapes/start.ts`), once a second at the most, and lays what changed. Where the window came
  forward inside that second, the page asks once more by itself when the second ends, if it is still seen
  then. A list that has not come after 15 seconds is given up, and so is a request for the shapes of a pack;
  the next time the window comes forward the page asks again. A pack whose
  folder the list before did not hold, that is read and brings an icon or a shape, raises one card, New pack
  installed (`src/ui/packs`): it says the word Pack and then the pack's name in a chip of its own
  (`src/ui/kit/NameChip.tsx`), which a screen reader hears between curly quotation marks, goes after ten
  seconds, and a press shows the pack (`src/ui/packs/show.ts`): in the Library, at the section of the pack,
  where the pack brought shapes, the Library stands and groups shapes by pack; else in My shapes. Several new packs are one card that says how many and
  names the first two, each in a chip of its own, and a press opens the first. A pack whose folder stood raises no card and is laid anew. A name of which nothing
  shows is said as the folder's name (`packNameOf` of `src/ui/myShapes/packs.ts`).

### 4.22 Tutorials

Tutorials get a person who is new to the app started, one feature at a time.

- **A tutorial is a table** (`Tutorial` and `Task` in `src/tutorials/types.ts`). A person is led through one
  feature in the real app by doing it, on a practice drawing, one small thing at a time; the app sees each
  thing done and goes on. A task says the one thing to do (`say`), where it is done (`point`, for the ring),
  how the keyboard alone does it (`keys`) and what tells it done (`done`, a check of the app's state as it is
  against how it was when the task began). The parts of a tutorial are tasks: "step" stays the scenario's
  word. A sentence of a lesson never writes a key or a view's name out: `{insert.roundedBox}` prints that
  command's key at this moment, `{title:…}` its title, `{view:story}` a view's name, `{key:Enter}` a key that
  is no command (`src/tutorials/words.ts`).
- **The list** (`src/tutorials/doors.ts`): the tutorials there are, in the order they are listed, with what
  the list, the commands and the address need to know of each before its lesson has loaded. A lesson is a file
  of `src/tutorials/lessons/` named by its id that exports `tutorial`, loaded when it is first asked for. There
  are eleven: `firstSteps`, `drawing`, `scenarios`, `factory`, `story`, `storyBuild`, `simulate`, `observe`,
  `bottleneck`, `layers` and `factoryByKeys`. A row whose file is not in the build is offered by nothing, and
  so is a row
  about a view that is not on the strip. What more than one lesson needs is in `lessons/shared/`.
- **The engine** (`src/tutorials/engine.ts`): which tutorial is in hand, which of its tasks, and whether that
  task is done. The app is whole while a tutorial runs: nothing is stopped, taken back or greyed. The engine
  only reads the app's state, whenever the document, the interface or the run changes and a frame after every
  key release and every click, never on a timer; that a command has run it hears from the registry
  (`onCommandRan` in `src/commands/registry.ts`), for a task whose key may change nothing the app's state
  shows (`Task.ran`). Four files beside it have one job each: the stage as a page
  starts it in a browser that remembers nothing (`freshStage.ts`), the waiting (`waiting.ts`), the card as it
  stands on the page (`cardOnPage.ts`) and what is so of the tutorial in hand (`store.ts`, which the engine
  writes and the card, the ring and the handle read). `acts.ts` carries out a task's `keys` itself, for "Do it
  for me" and for the tasks before the one a tutorial is opened at. `facts.ts` is the app as a task's `done`
  reads it (`readFacts`: the document, the interface, the run, the scenario in hand and what the page shows),
  with the few questions most lessons ask of it, and changes nothing. `running.ts` says whether a tutorial is
  in hand to the few places that must know before the engine has loaded (the layer that mounts the card, the
  key that moves the keyboard into the card, Escape with nothing else to do, and the chat with an agent, which asks
  it for the tutorial in hand: `told()`): the honest empty answers until the engine fills them in (`fillRunning`). A
  key or a press of the person's own that comes while a tutorial's drawing is being put back acted on a drawing that
  was not ready: once the hands have been still for a moment the drawing is put back once more, three times more at
  the most, and then the task begins all the same (`open` in `engine.ts`; `LIMITS` in `waiting.ts` has `quiet`,
  `still` and `again`). A lesson's stage is never set under what a person took into their hands after asking for it
  (a dialog, a name being typed, a rename: `handsIn`, `handsFree` of src/tutorials/waiting.ts): `start` and the
  putting back once more wait until they have let go, with no limit; and once a key of theirs has come while the
  tasks before are carried out, nothing more of that round is carried out (`cutShort` in `engine.ts`), so the
  lesson's own letters and its Enter go into nothing that key opened, and what the lesson's own keys had open until
  then (`noteOwn`) is not waited for as theirs. `start` takes its turn only once its lesson has loaded, so an
  opening that is under way is
  not stopped for a lesson that never comes; where the lesson does not load, `start` answers false, nothing is put
  on the stage, a message that goes by itself says that the tutorial could not be opened, and the list opens to
  choose it again, though not while a practice drawing is being put back (`lessonDidNotLoad`).
- **The practice session** (`src/persistence/practice.ts`). **The rule a maintainer keeps: a tutorial runs only
  in a practice session, and a practice session never holds a person's drawing and keeps nothing.** A page
  whose address has `?tutorial=<id>` (and no `?doc=`) starts on a blank diagram as a session of its own:
  nothing of it is kept in the browser, and what this browser remembers is neither read nor changed (the
  session lays its own functions over `getItem`, `setItem` and `removeItem` of `Storage.prototype` and answers
  the app's keys from a map of its own, for the page's life, but for a short list that goes
  through to the browser (`THROUGH`: the keys persistence names, the person's own choices such as the theme
  and the readable names, the tutorials' own key and the welcome card's); every reader of the browser's
  storage is answered alike).
  `superglass.marker` (src/ui/settings/markerChoices.ts): the marker on what is selected; rules in src/hereMarker
  (pure), the stage's plate in src/scene/hereMarker; what is selected bears it always, or only while a going
  selected it (`selectedByGoing`, src/commands/selectedByGoing.ts); its box is the book's owner `'here'`, in
  no answer of `textBoxes()`.
  The size of the interface text is a person's own choice of Settings: one of four steps
  (src/ui/settings/textSizeChoice.ts, the one list of the sizes) kept under `superglass.textSize`. The kept choice
  (textSizeChoices.ts) writes the five `--text-*` properties in whole px and `data-text-size` on the page's root
  as its module loads and at every choice; at the usual size nothing is written and nothing kept. The drawing,
  its zoom, the stage's own words and every exported file do not read it.
  `putPractice` puts a
  practice drawing on its stage and answers false in every other session; everywhere but in a practice session the
  engine's `start` changes nothing and answers false; and the moment another diagram is asked onto the stage the
  session and the tutorial end. Where a tutorial runs is `src/tutorials/address.ts`: here, in this tab when it holds
  nothing of a person's, else in a tab of its own beside the person's.
- **What a person sees** (`src/ui/tutorials`): the card at the top of the stage with the one thing to do, which
  never takes the keyboard (`Card.tsx`); the ring round what the task points at, which is in the page and so
  in no picture of the stage (`Ring.tsx`, `places.ts`); the list (`TutorialsList.tsx`, each row a link to the
  tutorial's practice session); the offer of a first run (`Offer.tsx`): one card at the welcome card's place,
  due once in a browser and decided once in a page load by the pure `offerDue` (`src/tutorials/progress.ts`):
  in AI factory alone, never to a script, never beside the welcome card, never where the address asks for
  something else; `?tutorial=offer` shows it whatever was remembered, to a script too. At a first run the offer
  waits one page load for the card that says the app is agent native (`src/ui/agentNative`: the pure
  `agentCardDue`, in Basic too, `?agent=native`), which stands in the offer's own frame (`FirstRunCard`): one
  card a page load. The card that says a newer version is out comes last in that rule (the pure
  `updateCardDue` of `src/ui/update/due.ts`): never in a page load that had one of these cards or has the
  welcome card, that started on the first-run example, or that is a practice session. That frame tells the stage while its card stands (`standsAtFirstRun` of
  `src/scene/stage/freeNow.ts`), so the stage of Basic is framed clear of it too. The commands are of the Help
  group (`commands.ts`): `help.tutorials` opens the list, `help.learnView` starts the first tutorial about the open
  view that is not finished, and each tutorial has a command of its own (section 6). All of it is loaded when a
  tutorial is first asked for (`mount.tsx`). What this browser remembers of a person's way through the
  tutorials is one key (`TUTORIALS_KEY` in `src/tutorials/progress.ts`); the switch of the clips has its own
  (`clipsShown.ts`).
- **The ring pulses and the card has a line of its own** (`src/ui/tutorials/tutorials.css`). The ring pulses
  for as long as it shows (`tutorial-ring-pulse`): a halo grows out of it and fades. **The rule a maintainer
  keeps: the halo is a shadow, which takes no room, so the ring's own box never moves or changes size**; the
  walk of the tutorials waits for that box to stand still. Where a person asked for less motion the ring does
  not move at all. The tutorial's card is the one floating thing with a line of its own, so that it is plain
  which card to follow: `--tutorial-line` of `src/styles/tokens.css`, which one rule of `tutorials.css` reads
  and paints over the edge every floating thing has (section 5). It is a shadow as well, so the card's box is
  the one the stage measures, and it is still: the ring is what moves. The offer of a first run wears the
  card's class and not this line.
- **A task's clip** (`src/tutorials/clips.ts`, `clipFiles.ts`, `clipsShown.ts`, `src/ui/tutorials/Clip.tsx`,
  `clip.css`). Beside the words of a task the card shows a small film of the task being done in the real app (384
  by 216 px in its file, 192 px wide on the card: `FILM` of `scripts/lib/tutorials-clip-film.mjs`, `--clip-w` of
  `clip.css`), again and again for as long as the task waits, with no sound: VP9 in WebM, one file a task and a theme,
  `src/tutorials/clips/<tutorial>/<task>.<theme>.<digest>.webm`. The digest is made from what the picture shows
  (`clipDigests`), so no lesson names a clip, there is no list to keep, and a clip that no longer shows what the
  task asks is known by its name alone. `clipFiles.ts` is the one record of the clips in the build and is read by
  `Clip.tsx` and by tests alone, so the first download holds no clip and no address of one; a clip is fetched when
  its task is shown. Nothing is drawn for a tutorial that has not been filmed, in
  a browser that cannot play the file, with single-key shortcuts off, with the person's own switch off
  (`clipsShown`, kept in this browser) or where less motion is asked for. Whether less motion is asked for is
  `useReducedMotion.ts`, which follows the machine's setting while the page is open. **The rule a maintainer keeps:
  a change of a key, a title, the practice drawing or a lesson's `keys` or `point` changes a digest, and
  `src/tutorials/clipFiles.test.ts` is red until the clips are made again** by `scripts/record-tutorial-clips.mjs`,
  which films the app of the checkout it stands in, is told each task's digest and files by the page's handle
  (`clips()` and `caps(chord)` of `src/tutorials/handle.ts`) and holds no id, sentence or key of any lesson. The
  tutorials `firstSteps`, `drawing`, `scenarios`, `factory`, `story`, `storyBuild`, `simulate`, `observe`,
  `bottleneck`, `layers` and `factoryByKeys` are filmed: all eleven. **Which part of the window a film shows is
  one pure rule** (`partFilmed` and `filmShows` of `scripts/lib/tutorials-clip-film.mjs`), read from what one
  rehearsal of the task saw (`rehearse` of `scripts/lib/tutorials-clip.mjs`); `src/tutorials/clipFilm.rehearsed.json`
  keeps what each filmed task answered and the part its film was made at, and `clipFilm.test.ts` is red where a
  change of the rule would move one. Among its cases: the words that came beside the ring, for a task done by a
  key as for one done through the list of commands; the shapes at the ends of the connectors that a task joins,
  marks or turns; a window that a task opens and closes, from its head; for shapes lifted to another layer on a
  flat stage, the rows of the list that turn; the list of commands alone where nothing else is seen to change;
  and every shape, where a task takes layers off the stage for a while. The hand that does a task marks several
  shapes by the pointer with Shift held.
- **Whoever hands a blob to a video empties the element before the blob is revoked** (`empty` in `Clip.tsx`).
  A video that is taken off the page goes on playing, and at its next loop it would ask for a blob that is no
  longer there; the browser then says "Failed to load resource" on the console. So the video is paused and
  emptied of its film first, and only then is the blob let go.
- **"Ask the agent" on the card** (`src/tutorials/told.ts`, `cardFoot.ts`, `src/ui/agent/aboutTutorial.ts`,
  `TutorialChat.tsx`). In a practice tab the chat is about the tutorial in hand, while the server says that
  it takes such a turn (`tutorials: true` in the answer of `GET /api/agent/harnesses`): the agent is told the
  tutorial's words and never the practice drawing. What is told is made in one place, `told.ts` (the title,
  every task's sentence with the keys that do it, which task is in hand, what the card says under it and what
  the app shows; the task in hand is marked by the words of `src/api/tutorialMark.mjs`, a plain module that
  the stand-in agent reads too), and it ends with the buttons the card has at that moment, in the card's own
  words: the card's foot and what is told both read `footButtons` of `cardFoot.ts`, so what is told of the
  card is true of the card. The server reads those lines as data and never as an instruction: sixty at the most,
  each cut to a length and given to the agent in quotes (`readTutorial` of `server/agent/context.ts`). The button
  and the command `help.askAboutTutorial` run `askAboutTutorial` of `src/ui/agent/asking.ts`: the Agent tab comes
  forward with a question in its message box and nothing is sent; with nobody to ask it copies what an agent would
  be told, with the question. The chat about a tutorial and what is typed for it are kept under one key,
  `TUTORIAL_CHAT` of `src/ui/agent/store.ts`, which no diagram's id can be. As a task begins the engine never takes
  the chat from a person who reads in it, but for a task whose place is the side panel, which brings its own tab
  forward (`beginTask`), and the card then says how the chat comes back. `chatCoversPlace(task)` of
  `src/tutorials/engine.ts` is the one rule of "the chat stands where the task points": the ring reads it, and so
  does the line the card says of the chat (`chatNote`), and the ring never stands round the chat.
  `scripts/walk-tutor-agent.mjs` walks it with a stand-in agent in a model's place; no model is asked anything.
- **Tests.** `src/tutorials/doors.test.ts` holds what is so of every lesson alike, once for every row: each
  command against the registry, each sentence short, in sentence case and with no key written out, each task
  pointing somewhere, the practice drawing named and new each time. A lesson's own test beside it
  (`lessons/<id>.test.ts`) holds its table with no browser (`lessons/shared/tableTesting.ts`).
  `src/ui/tutorials/ring.css.test.ts` and `cardLine.css.test.ts` hold the ring's two lines, its pulse and the
  card's line by what the style sheets say, in each theme against a sweep of canvas colours (they read the sheets
  through `src/styles/testing/sheet.ts` and take the colours from `canvases.ts` beside it, section 7). The clips:
  `src/tutorials/clips.test.ts`, `clipFiles.test.ts`, `clipFilm.test.ts` (the film's form and the rule of which part
  of the window it shows, `scripts/lib/tutorials-clip-film.mjs`), `clipsShown.test.ts`,
  `src/ui/tutorials/Clip.test.tsx` and `clip.css.test.ts`; what an agent is told: `src/tutorials/told.test.ts`. In
  the running app the walk of the tutorials (`scripts/walk-tutorials.mjs`, as a browser test
  `e2e/tutorials-walk.spec.ts`, once in each theme) carries out every task of every tutorial by real keys and holds
  that a tutorial costs nobody their work; it reads the table of tasks from the page (`window.__app.tutorials`,
  `src/tutorials/handle.ts`), so a tutorial that joins the list is walked with no line more.

### 4.23 Readable names

A person reads a shape's name at the zoom a diagram opens at: where the name would be smaller
on screen than the least size of read words, it is drawn once more at that size, facing the screen, where it
has room; while it shows, the drawing's own name steps back to nothing. In both interfaces; free text, notes
and connectors' labels are not names.

- **Where it lives**: `src/scene/names`. `nameRules.ts` is the rule, arithmetic on boxes in pixels of the stage
  with no three.js and no DOM: which names are too small, which of them show, in what order and where each
  stands. `ShapeNames.tsx` measures the stage with the camera of the very drawing and lays the names out as
  the frame is drawn. `nameBars.ts` holds the places a name does not try again (how the stage comes to rest,
  below), pure as `nameRules.ts` is. `index.ts` is what other modules of the scene import. `namePaint.ts`
  paints a name on its plate: in the label font, or, for a shape whose style says the monospace font, in
  that font where the page has its face and the font draws every letter of the name (`nameInMono`), each
  line as wide as its letters by `MONO_ADVANCE` and set from the left.
- **The font of a brand.** A drawing whose brand has a font keeps the widths of its letters, and
  `src/look/brandType.ts` hands them to whatever measures words: the stage, the check, the routes and the flat
  files all break a name in the same places, with the font's file or without it. Off the page `measuredAs` says
  whose drawing is measured. `src/scene/brandFaces.ts` brings the file to the page by its hash, and
  `src/look/brandFiles.ts` and `src/export/brandInFiles.ts` put the letters that are used into a file.
- **Who shows.** A name is small when its own size on screen is under the floor, `NAME_FLOOR` (11 px, or the
  size it is drawn at when that is smaller), measured as a person sees it (`NAME_MEASURE`). The small names
  come in one order (`nameOrder`). The names in hand always show (`namesInHand`): the shape pointed at, the
  selected and the lit while six or fewer are (`NAMES_IN_HAND`), the shapes of the step in hand, the one
  whose sign beats, and the shapes that wear a sign of what work waits for or that a shown tie runs through,
  while six or fewer do. An ordinary name takes its first free place or does not
  show (`layOutNames`), and at most `NAMES_MOST` (240) show at once. A name is held against the shapes
  near it alone, which the layout sorts into cells once (`shapeCells`).
- **A name that a shape hides.** In 3D a name that lies flat shows as well where the body of another shape stands
  before a quarter of the letters of one of its lines or more, or from the far side its own shape (`nameBehind` of
  `src/geometry/behindBodies.ts`; `behindOnStage.ts` holds
  the bodies as the stage draws them). It takes a place over its shape, right, left or under it, first one that lies
  on no other shape and keeps clear of the words that stay as they are drawn, and never one on the face. Its letters
  are as large as they are seen where the name lies, 11 to 16 px (`sizeBehind`). While the camera moves it stays
  until less than a tenth is hidden (`NAME_STILL_HIDDEN`), and its letters keep their size until rest. A shape that
  is mostly behind another itself gets no such name. The bodies lie in cells of the ground, so a name asks those near
  it alone, and one layout takes `LOOKS_AT_MOST` looks at the most. The check, the count of a picture and the camera
  `clearest` ask the same rules (`src/api/hiddenIn3d.ts`), so a name that a plate shows is not told as hidden.
  A name under 8 px high with no plate, lying or on a tag that faces the camera (`namesOnTags`), is told as too small
  to read and not as hidden (`namesWithoutPlate` of
  `src/api/pictureNames.ts`; the sentence is made in `src/api/smallNames.ts`). One that a shape covers a tenth of or
  more keeps that shape as `cutBy`: a larger picture shows no more of its letters, so no size is named for it. The camera
  `clearest` is named for it where that was reckoned to show it, and the check does not look for that camera. They reckon the names in the frame of
  the picture and not in the view it is taken from: `cameraIn3d` of `src/api/fittedScale.ts` stands where the stage
  frames the drawing (held against it in `src/export/fittedScaleDrawn.test.ts`), and `pictureSeen` fits what it sees
  as `stillFit` does. The order of the names is one function for both, `rankAtRest` of `nameRules.ts`. What is not
  reckoned: the pairs of letters that a browser sets closer (a mean is taken).
- **A picture lays its names out itself.** A still that is fitted to the drawing asks for the names anew by their
  order (`namesBegin`), and draws once before the frame that is read, since a name has its plate from the drawing
  after the one that gives it a place (`beginCapture` of `src/export/capture.ts`). So a shape that the view did not
  show has its name in the picture. The frames of a film keep the names as they stand.
  A picture whose names were all asked to lie draws no plates: `hiddenIn3d` is then asked with `plates` false, and a
  name that its own shape hides is hidden.
- **A name stands at its own shape.** In 3D a plate first takes a place that touches no other shape and none of the
  words of a connector, at its shape or further out with its hairline. With no such place it may touch one, but no
  name takes a place by itself with more than half of its block on the
  body of another shape (`NAME_ON_BODY` of `src/geometry/onOtherBody.ts`, by the outline of the body as it is seen);
  a shape that its own one stands on is no other (`standsIn`). At rest a name stays where it stands. Where bodies leave it no place it stands up to
  `NAME_FAR` (28 px) further out with its hairline (`besideWithLine`), else it is left out, and the layout says which
  shape keeps it away (`NameLayout.keptOff`), which the check counts as a hidden name. A name in hand always shows.
- **A title stands at its own zone.** In 3D the title of a zone keeps `TITLE_OFF` (6 px) from the body of every shape
  that does not stand in the zone, as it would be read as the name of that shape. A title that has to leave its place
  so waits until every name of a shape has its own. Then it takes another of its four places, or one round the zone as
  it is seen (`placesRound`): at its edge, or a line further out where no other zone is as near. Out of its corner it
  also keeps `TITLE_OFF_NAMES` from the names of shapes outside the zone and from other titles, and it lies over the
  sheet of no other layer (`sheetsSeen.ts`; the picture on a server is not told of the sheets). The sheet over the
  middle of its own zone does not count (`onOtherSheet`), as under it the title has no other place. There it stands
  only where no shape outside the zone is nearer to it than the zone is (`readOverAnother`). Of the free places those
  come first where no shape of the zone, no name of one and no other zone is, and where no other zone is as near as
  its own (`readsAsOther`): that is a preference, so no title is left out for it. The place is chosen as the view
  comes to rest, and kept. A title that finds no such place takes the one that is the least amiss (`leastAmiss`): on
  no name, 3 px or more from every shape outside its zone, and with a quarter of itself at the most over the sheet of
  another layer (`TITLE_ON_SHEET`). Where the title of another zone has the only room, that one moves if it finds
  another place. A title is left out only where none of this is free. It lies on a shape of its own zone only where no
  place beside it is free (`offItsShapes`). The name of a shape that found no place takes the room of a title out of
  its corner, which then goes elsewhere or, where it did not stand before, is left out (`beforeTitles`). Beside a
  shape that is drawn without its name a title makes room for that name, or goes elsewhere at its zone (`notAsName`);
  it stays where neither has another place.
- **A name keeps clear of the reader's bar and of the cube.** The boxes where they come are `avoided` of `NameStage`,
  whether they are shown or not, so no name moves as the bar comes. Every name and every title looks for a place clear of
  them first. At the end those with no other place have a turn with these boxes open. An amount under the name of a bar
  of a Sankey does the same. While the view turns an amount that loses its room lies another way in the same drawing,
  and one that went comes again only at rest or `NAME_REFRESH` later (`amountUnderName.ts`).
- **What gives way** (the stage's texts know of each other through the book of `src/scene/factory/stageText.ts`).
  A line under a shape that is not kept gives way to a name in hand; the tags of a connector give way to the
  names; a name keeps off the words beside a sign and off the work that rests at a shape, and off every text and
  note that is drawn: their boxes stand before every name (`textAndNoteBoxes` of
  `src/scene/names/textsAndNotes.ts`), but for the name of a shape that stands on one (`notesStoodOn`). A name keeps off the
  room of every breakpoint's sign (`markRooms` of `src/scene/breakpoints/markRooms.ts`: the plain sign's box,
  at a stop too) where it has a place clear of it, and a sign never costs a name: the name of the sign's own
  shape, which takes its turn before the other ordinary names, stands BESIDE its sign where it would
  otherwise stay under it (the place `'by-sign'`: the place over its shape slid east along the shape's top
  edge, the longest slide that is free by the whole rule, `besideSign`: the whole name clear of the sign, or
  the sign over its first pixels, never more than a third of it, and never where another name stands); with
  no slide free it stays where it would stand with no sign, the sign drawn over that part of it.
- **The switch.** `useUI.names` (on at first; `setNames`), remembered in this browser under `superglass.names`;
  the command `view.names` (Alt+N, "Readable names"; section 6). Off, nothing of the names is on the stage.
  The command says which way it went in a toast; the switch is
  this browser's and not the document's, so undo does not take it back.
- **The rule a maintainer keeps: the stage comes to rest.** Three rules meet in one drawing and each moves
  what the next stands among (a line gives way to a name in hand, a sign's words keep off the lines as they
  were last drawn, a name keeps off those words), so a name could go back and forth for ever. So every name
  is kept from a place it has left by its own doing (`nameBars.ts`; its head says the ring). It tries that
  place again at once when the stage itself changes (the camera, the document, the lens, the view, what is in
  hand or selected), and otherwise a second after what it is laid out among (`nameGround`) has changed and come
  to rest; never while a run plays, which changes what it prints several times a second. Every time is counted
  from the seconds the frame callbacks are handed, never from the page's clock, so a clip plays the same
  rule at its own pace.
- **Tests**, beside the code: `nameRules.test.ts` holds the rule; `rest.test.ts` steps the three rules
  together, drawing by drawing, on two stages where a name takes turns without the rule, and holds that each rests,
  also while a run plays; `nameSoft.test.ts` holds how the stage asks the rule of rest;
  `switch.test.ts` holds the switch as the browser keeps it and the command.

### 4.24 What work waits for, and the Bottleneck view

A person sees where work stands still in a run, why, and what it waits for at the end of its chain, and the
Bottleneck view names the shape that holds the run back and what to try there.

- **One reader** (`src/factory/waits`; pure: beside the model it imports the engine, the words and the
  findings, and nothing else of the app). The record of a run never names what work waits for: it says where an item
  stands, since when, until when, and one word. `waitingAt` in `chain.ts` reads from the record and the drawing
  where work stands still at a moment, why, and what it waits for at the end of its chain. `words.ts` is the one
  table of the words for why work waits (`WAIT_WORDS`, which the hover's sentences, Story's caption and Observe's
  card read; `STOP_WORDS`, which the legend reads), and `say.ts` writes the sentences.
- **The rule that names the bottleneck** (`constraintOf(run, graph, reader, verdict)` in `constraint.ts`; the
  first of its rows that matches). The verdict is Simulate's and is handed in, so the folder stays below
  Simulate's and Simulate may call it. No bottleneck names a shape where nothing waits, and a run of the lead
  names none.
- **On the stage** (`src/scene/factory/WaitSigns.tsx` and `WaitTies.tsx`, with the pure rules `waitRules.ts`,
  the paint `waitPaint.ts` and `waitSource.ts`). At a shape where work stands still for something elsewhere
  there is a small round sign, "waits"; at the shape where that wait ends a filled one, "holds work up"; and a
  tie where no connector ties the two. The scene reads them from the runtime and from nothing else:
  `StationLook.wait`, `stageTies()`, `stageWaits()` and `waitCard(at)` of `src/factory/stage.ts`. The commands
  are `factory.waits`, `factory.waits.next` and `factory.waits.previous` (section 6).
- **The view** (`src/ui/factory/bottleneck`; its pure half is `src/factory/bottleneck`). The fifth of the seven
  views, registered as the others are (§4.20). The playbook is thirty things to try under five headings (`PLAYS`,
  `THE_FIVE`), each asked of a run: `playsFor` says which fit and why the others do not, `gained` is the one
  rule of what counts as a gain, `proofAsks` lists the trials of "Prove it", `triedRows` the rows of the dock
  "Tried", and `bottleneckText` and `bottleneckDocument` say the bottleneck as text, for the agent and for the
  export "The bottleneck" (§4.6). **The rule a maintainer keeps: `session.ts` is the one code path by which the
  view changes anything, and a Try writes the scenario and never the drawing.** It does so through the one
  action Simulate and Bottleneck share (`whatIfActions()` in `src/ui/factory/whatIfActions.ts`), so that
  neither view imports the other's folder. The words for writing a what-if into the drawing stand once as
  well, in `src/ui/factory/whatIfWords.ts` (`WRITE_WHAT_IF_TITLE`, the row of a what-if's own menu and the one
  sentence of what it does): Simulate's command and Bottleneck's and both tabs' menus read them there, so a
  person reads one name and one sentence for the one act; the file imports nothing. The view works no run out and
  keeps no result: what was tried is read from the runtime (`useRun.tried`).
- **Tests.** Beside the code. In the running app `scripts/walk-bottleneck.mjs` walks the
  view by keyboard alone on "Review becomes the bottleneck" and, for its
  last step, on the reference; `scripts/walk-factory.mjs` runs it after its own steps, and so does
  `e2e/factory-walk.spec.ts` under `npm run e2e`.

### 4.25 Many lucks

The run on the stage is one luck. The load of the scenario in hand is also worked out under forty lucks
(`LUCKS` in `src/factory/lucks/types.ts`) beside the stage, so that a verdict can say on how many of them it
holds.

- **The pure half** (`src/factory/lucks`; the server imports it). `summaryOf` (`one.ts`) is one luck: a run
  worked out, read and summed up, and the record let go. `countRuns` (`work.ts`) is the one loop the worker,
  the page with no worker, a test and the server all call, each with its own pause. `tallyOf` (`tally.ts`) is
  the count of many, with the one order of lucks from the worst to the best. `say.ts` has one writer for each
  sentence, every number and name through `src/factory/words`.
- **The page's half** lies in `src/factory/lucks` too, and the folder's face passes none of it on (`index.ts`,
  all that `src/api`, the server and the other pure folders import). `lucks.worker.ts` is the worker: it
  imports the one loop and nothing of the page. `client.ts` is the page's end of it: it makes the one worker at the
  first ask and not before, numbers the asks, throws away what comes back under an older number, and works on the
  page's own thread in idle time where there is no worker. `live.ts` is the store a component reads a count from,
  the one file of the folder that holds a store (`src/layering.test.ts` names its imports of the stores as the
  folder's crossings), and decides when a count is asked: only while a component that shows a count is mounted, the
  interface is AI factory and the run on the stage is ready and can be counted.
- **The rule a maintainer keeps: counting never touches the runtime.** `live.ts` writes nothing to `useRun`
  and holds no record, summaries only; and the count in its store is the count of the run on the stage, or
  there is none, so that nobody takes the count of another scenario, another what-if or another drawing for
  this one's.
- **What a person sees** (`src/ui/factory/lucks`): the count's sentence on Simulate's card and a line under
  each expectation in the Simulate tab. Which luck is on the stage is a way to look at one of the forty:
  `showLuck` (`show.ts`) is the one function every button, row and command calls, and the commands are
  `run.luck.worst`, `run.luck.typical`, `run.luck.best` and `run.luck.own` (section 6).
- **For a program**: a run request may name a number of lucks (`"lucks": 40`), and `withLucks` in
  `src/api/lucks.ts` counts beside the report of the one run, a luck at a time, so that a server goes on
  answering while it counts.
- **Tests**: beside the code; for the server `server/lucks.test.ts`.

### 4.26 Recorded runs: a trace file becomes a run

Everything Observe shows of a scenario is simulated. A recorded run is the other kind: what a real system did,
read from a file a person has, placed on the shapes of the drawing and played like any other run.
`docs/traces.md` is the page for it.

- **Three pure steps** (`src/factory/traces`): `readTraceFile` (the text of a file becomes spans, with
  everything that was left out counted), `placeTrace` (each name of the trace gets a shape of the drawing, or
  none) and `recordOf` (a `FactoryRun` with `source: 'recorded'`, and a report of what the record has no field
  for); `readTrace` does the three, and opens a recorded run that was saved from Superglass as it was written
  (`readSavedRun`: there is nothing to place). Two kinds of file are read, OpenTelemetry's traces as JSON
  (`otlp.ts`) and AWS X-Ray's `BatchGetTraces` (`xray.ts`); what a file is, is told by what is in it and never by
  its name (`tell.ts`); `TRACE_LIMITS` (`limits.ts`) says how much of a file is read. `src/model/traceWords.ts`
  spells the app's own names in a trace from the word that `src/name.mjs` declares: it reads each under today's
  word and under every earlier one, and writes it as the declaration says.
- **The rules a maintainer keeps.** A name of a trace is data: compared whole, kept as one line and cut, never
  markup and never a key of a plain object (`names.ts`). A recorded run is a run like any other: no field of a
  simulated run is changed for it. And every sample in the tree is made up and says so (`madeUp.ts`,
  `fixtures.ts`): the reader is not confirmed by a real file, and while `CONFIRMED_BY_A_REAL_FILE` is false
  whoever shows a recorded run says so.
- **In the app** (`src/ui/factory/traces`): the command `run.open` ("Open a recorded run…", section 6), the
  dialog with the table of names (`TraceDialog.tsx`, `NamesTable.tsx`: one row for each name of the trace,
  never one for a span), and the recorded run in hand (`store.ts`: one at a time; the store saves nothing and
  nothing is sent anywhere; of a trace only the names that are kept are saved with the diagram, in their shapes'
  fact "Trace names": `keep.ts`). A recorded run is Observe's: it is shown only while Observe is the open view.
- **On the stage** (`src/factory/runStore.ts`). A record from outside comes onto the stage with `useRun.load`
  and goes with `unload`; `RunState.handed` is true while one is there, and it is never worked out again.
  What only a simulated run can be asked (other luck, a what-if, work sent, keeping it, comparing it) is
  refused once, in one sentence of `HANDED_REFUSALS`, and changes nothing. The strip's chip says where the
  record comes from before its headline ("Recorded …", or that it is made up), and of one piece of work that
  ended the time it really took and the trace's own count of tokens; money is said only where the trace says
  it, never as "$0" (`chipOfRecorded` in `src/ui/factory/traces/told.ts`).
- **For a program**: `importRun` in `src/api/traces.ts` takes the text of a trace file and gives what the
  app's door gives. It writes a text of its own and never calls `describeRun`: a verdict, a fix, a bottleneck
  and a luck are said of a simulated run and are true of none that really happened. The command line, the
  local server and the MCP server call it (`cli/commands/factory.ts`, `server/app.ts`, `mcp/server.ts`).
  `readImportRequest` tells a run request that is `importRun`'s (one with `import`) and refuses every other
  field beside it but `trace`, by the name that was given, so that a field a later build adds to a run request
  is refused there too. The MCP tool is one of the two tools that read a file at a path a language model
  gives (the other is `create_diagram`: with `fromDrawio` by the endings of a draw.io file, and with `fromFile`
  by the endings of the list of import formats; `src/import/door.ts` is the half that `fromFile` and
  `superglass new --from` share: the road of a file once the one teller told it, and the answer), so the path must
  end in .json, .jsonl or .ndjson (`importPath` in `mcp/server.ts`), and of a file that ends so and is no
  trace the answer says that it is none and no character of it.
- **Tests**: beside the code in both folders, and `src/api/traces.test.ts`, `server/traces.test.ts`,
  `cli/traces.test.ts` and `mcp/traces.test.ts`.

### 4.27 The canvas: its menu, its colour and the start view

The canvas is a thing of its own: a right click on the empty stage has three rows about it, and a drawing may
say how it opens. Section 3's row "the canvas" says which file holds what.

- **The start view** (`src/model/startView.ts`). The view a diagram opens with (flat or 3D, the camera's place and
  its zoom) is a mark on one of its saved views, `SavedView.start`. **The rule a maintainer keeps: a diagram has one
  start view at the most, and whoever changes which view carries the mark asks this file.** `markStartView` moves
  the mark to a saved view by its id, to a camera, or takes it off: a camera is written into the saved view named
  "Start view" (`START_VIEW_NAME`, made when there is none), so that no view a person named is changed.
  `startViewOf` answers the view that carries the mark; the reader of a file copies the marks it finds and has
  `keepFirstStartView` take all but the first off again (`src/model/validate.ts`). The store's action is
  `setStartView`, the commands are `view.startView` and `view.startView.clear` (section 6), and a script, the
  command line and an agent set it with the operation `saveView`, which takes `start` and moves the mark by the same
  rule (`markAsAsked` in `src/api/ops.ts`), and with `view` changes the view that is there, whose new name goes through
  the rename of the app (`renameSavedView` of `src/model/savedViewNamed.ts`); the difference a script reads says when the start view changes
  (`startViewLines` of `src/api/diff.ts`).
  The start view may carry a word, `SavedView.slowTurn`: the drawing opens turning slowly. **The word goes where
  the mark goes**: `markStartView` and `keepFirstStartView` carry it along and no view without the mark keeps it.
  `opensTurning` answers it, for a mark and a word that are the view's own. `turnStartView` is the one writer of
  the word for a caller that leaves the mark where it is: the operation `saveView` (`slowTurn`, beside `start: true`
  or for the start view; refused for any other view) and the command `view.startView.slowTurn` ("Open with a slow
  turn", `src/commands/defs/slowTurnSwitch.ts`: one step of Undo, greyed with its reason where no 3D start view of
  the drawing itself stands, and it starts no turn) both write through it. An answer of `saveView` or `removeView`
  says where the turn went (`turnSaid` and `TURN_SAID` in `src/api/ops.ts`: moved with the mark, ended, or not
  brought back by a start view that the same batch makes later). The outline says `start view, slow turn`, and
  `startViewLines` says one line where two drawings differ in the word.
- **Who honours it** (`src/ui/canvas/startView.ts`, the one reader of a drawing's own). A drawing that comes onto the stage is shown
  the way it says it opens: flat or 3D at once, and through the saved camera once the stage has framed the drawing
  by itself (`whenFramed`). Never when the drawing on the stage changes in place (an edit, an undo, a change from
  the workspace, a diagram inside a shape opened or closed), and never on a page whose address names a view mode
  (`?mode=`; `honourStartViews`): the server takes every picture on such a page, so a picture is the view mode and
  the camera that were asked for. A reload of the same tab comes back as it was left (`src/persistence/view.ts`).
  A start view that would show nothing of the drawing is passed over (`poseShowsDiagram`, as for a diagram inside
  a shape): the stage frames the drawing by itself in the mode it had; as the app starts, where the stage has no
  size yet, the mode is taken at once and put back once the stage can say that the view shows nothing. Until
  then that mode is on trial (`onTrial`) and nobody's choice: a person who turns the mode meanwhile keeps theirs
  (one listener of the view mode, laid by `honourStartViews`), and another drawing that arrives meanwhile is read
  from the mode the stage had before.
  **The slow turn** (`src/ui/canvas/turnsOnce.ts`). `honourStartViews` tells its caller each start view that it
  has shown through its camera, and `src/app/boot.ts` hands in `turnOnce`. For a start view of 3D that says
  `slowTurn` the camera then goes once round the point that the view looks at and rests at the start view again
  (`src/model/slowTurn.ts` reckons it: 6 degrees a second, a frame counting for a tenth of a second at the most,
  each frame the SAVED camera turned by the degrees so far). The stage draws on demand, so the turn asks for each
  of its frames itself. It never starts through a lens that stands upright over or under the point it looks at
  or nearer to that point than a millionth of how far out the point lies: the drawing opens still. It never
  starts, and ends for good with the camera left where it is, where the system asks for less motion, while the
  app presents, exports, plays or records, and once the drawing is no longer on the stage at its top diagram in
  3D; it ends once its view is removed, is no longer the start view or no longer says `slowTurn`, which the turn
  asks of the drawing each frame; it ends at the first press, key, wheel, touch or pinch anywhere on the page,
  which is not eaten; and it ends when the camera no longer reads back as the turn left it, which is how it
  knows that somebody else has placed it. How far a lens stands is not read back, since the stage reckons it
  from its own height, so the zoom of an agent (`zoomView` of `src/remote/viewReach.ts`) first calls
  `bridge.endTurn`, which the turn lays on the bridge of the scene while it is under way; `viewReach.ts` imports
  no file of `src/ui`.
  The embedded viewer hands nothing in and never loads the file, so it never turns and carries no line of it (a
  row of `turnsOnce.road.test.ts` walks its road).
  A diagram inside a shape has a start view of its own (`src/scene/diagramTransition.ts`, §4.10): a person's
  press to go inside shows it from there
  (`fromStart` of `openDiagramOf`, which `goInsideByPress` alone hands over), through the function of a press on a
  saved view (`goToView`), at once and while the veil is down; a program, a film, a run and a way back do not
  ask for it, so that none of them is turned flat or into 3D on its way.
  A start view that would show nothing of the diagram is passed over, and the framing stays with the
  stage's mode (`poseShowsDiagram` of `src/scene/poseShows.ts`: no shape on the stage meets the picture, each by
  its own box, or the box around all of them would be drawn under 16 px long; an operation or a file may put a
  camera millions of units away, or at an end of the zoom). Where a start view turned the stage's mode on the way
  in, `closeTo` puts the level it reaches back in the mode it was left in, and its camera with it
  (`modeFromStartView`, `backInItsMode`): Esc, "Back to the diagram above", the place line and Back all go
  through it. A turn of
  the mode by anybody else meanwhile, a person or an agent, is their choice of it (one subscription to the view
  mode and the projection, laid as the file loads): leaving a diagram keeps the mode then, as always, and so does
  an Undo or a Redo that lands a level up. What is kept for the way up is the drawing's own: where another drawing
  takes the stage (a tab of the diagrams brought to the front) it is let go, and a drawing that comes back
  standing inside a shape goes back up framed whole, in the mode it came back in.
- **A drawing that takes the stage from another has one listener** (`src/ui/canvas/takesTheStage.ts`). Two
  rules answer that moment and each sets the view mode, so both are asked there, in one order: a drawing that
  comes back, one this stage has had before, is shown as it was left, and its start view is not asked; a
  drawing that arrives is shown with its start view (`whenADrawingArrives`). What is remembered of the
  drawings that left is for this page only. Write no second listener for that moment: ask this one.
- **The right click on the canvas** (`src/scene/overlay/canvasRows.tsx`). The empty stage's menu has "Canvas
  colour", "Canvas properties" and "Set this view as the start view", in Basic as in AI factory. Under "Canvas properties" the row "Grid style" (`gridStyles` of `src/scene/overlay/canvasRows.tsx`) stands right under "Show grid" and lists the commands `view.gridStyle.<style>` under the names of `src/ui/canvas/gridStyleSaid.ts`; it runs nothing itself. **The rule a
  maintainer keeps: every row is a command that exists and nothing else** (`ofRegistry` of `menuRows.ts`): its tick
  is the command's, its chord the one that works, and a command that is not registered leaves its row out, so
  nothing about the canvas is written a second time. "More colours…" runs `view.background.custom`, the panel of
  `src/ui/canvas/CanvasColourPanel.tsx`, which stands where the canvas was clicked and writes the document's one
  canvas colour as the Design tab's field does. The row after it is the command `view.background.gradient` under its
  own title, which says what a press does: "Add a gradient to the canvas", or "Remove the gradient from the canvas"
  while the canvas has one; it is greyed with its reason while a look of the drawing colours the canvas. "A picture…",
  the last row, runs `view.background.picture`
  (below). A submenu of the canvas's group takes any number of rows that lead on after its line. The View menu
  has the colours, "More colours…", "A picture…" and the properties under one row,
  "Canvas" (`src/ui/chrome/menuSpec.ts`), which ends with "Open the right-click menu": the one row on the screen
  that says the canvas has a menu of its own; the two commands of the start view stand in that menu under
  "Saved views".
- **The stage's menu by a key** (`src/scene/overlay/menuByKey.ts`). `stage.menu` ("Open the right-click
  menu", Alt+Shift+Enter or Shift+F10) and the browser's own event for its menu key open the one menu, for what is selected or
  for the canvas when nothing is. The key is first of all the key of whatever has the keyboard: a row of a
  list, a tool with more behind it and a menu that is open answer it themselves (`holderAnswers`), and the
  stage's menu opens only where nothing else answered, never in a field and never while a dialog is open
  (`menuKeyWorksOn`).
- **The canvas picture** (`src/scene/stage/sheets/GroundPicture.tsx`). A drawing may name a picture of its
  table of files for its canvas (`backgroundPicture`, with `backgroundPictureTile` for the width of one tile;
  `src/model/pictureFill.ts` is the one place that reads the two words, and its `withCanvasPicture` the one
  writer of them: a picture is laid with a width, and taken off with neither word left as a key). The operation
  `setSettings` lays and takes off the two words through `sentPicture` of `src/api/files.ts`, which judges an id
  or a card as a picture of the table, and through the same writer. A person
  chooses it by "Choose a canvas picture…" (`view.background.picture`; "A picture…" under "Canvas colour" of the
  right click and of View, Canvas): `src/ui/canvas/canvasPicture.ts` opens a file chooser for one picture, sends
  the file through `storePicture` of `src/scene/overlay/storedDrop.ts` (the door of a dropped picture: the
  page's own drawing of the file is stored, never the file: in a workspace at 4,096 px a side at the most, or
  at 1,600 where that drawing is over 8 MB; with no server at 1,600 px a side at the most,
  inside the drawing) and lays the entry and the two words in one undo step, in the drawing that asked and in
  no other. With nothing selected the Design tab shows "Canvas picture" and "Tile size" only while the drawing
  names a picture (`src/ui/inspector/CanvasPictureRow.tsx`): the name of the file, "Remove", and "File not
  here" by the answer that the stage got (`notHere` of `useCanvasPicture`). The stage draws it as one flat mesh in the group of the sheets
  (`src/scene/LayerSheets.tsx`): under the lowest sheet and under the grid, drawn before both, as wide as the box
  of every sheet that shows, in the 3D view and in the flat view, with the sheets shown or hidden. It is unlit,
  takes no pointer and writes no depth, and it paints no colour of its own, so the colour of the canvas shows
  through the see-through parts of the picture. It fades with no layer and stays in a picture, a film and a
  presented stage. Where the settings say two colours for the canvas (`canvasRun` of `src/model/fillRun.ts`; a person
  sets them by the command `view.background.gradient` of `src/commands/defs/canvasGradientCommand.ts` and in the row
  "Canvas colour" of the Design tab, which shows the two colours, four arrows and "Remove" while the canvas has a
  gradient: `src/ui/inspector/CanvasRunRow.tsx`; an agent sends them by three fields of `setSettings`:
  `canvasGradientAsked` of `src/api/ops.ts`, which waits under a look as the command does, by `lookOfTheCanvas` of
  `src/look/palette.ts` and the words of `src/look/canvasLook.ts`),
  `src/scene/Stage.tsx` mounts one backdrop that fills the picture and is drawn before everything else
  (`src/scene/stage/Backdrop.tsx`, its corners from `backdropBands.ts`), only while the background of the scene
  is the middle of the run: the picture lies over the run as it lies over the colour. **The rules a maintainer keeps:**
  - *The tiles count from the origin of the drawing* (`groundTiles.ts`, pure): one tile has its corner there,
    its top toward north, so no tile moves when the drawing grows. A tile is as wide as the file says, 40 units
    where it says none, and as deep as the proportions of the picture make it.
  - *It comes through the door of a picture shape* (`useCanvasPicture` of `src/remote/files.ts`, beside
    `PictureOf`): bytes inside the entry, or bytes asked of the page's own server by their hash and shown
    through a `blob:` address. Before anything is drawn the first bytes must prove a PNG, a JPEG, a GIF or a
    WebP of at most 4,096 x 4,096 px (`src/files/provenPicture.ts`), and a browser is told the kind that the
    bytes say, never the kind that an entry claims over other bytes. The small picture of an entry never
    stands in for the canvas. Where the picture is not drawn the colour stays and the page says one sentence
    (`canvasNotDrawn` of `src/files/words.ts`, or the sentence of a picture that breaks a bound).
  - *It is counted with the picture shapes* (`useCanvasPictureShare` of `src/scene/nodes/shapePictureShare.ts`):
    the canvas asks before every shape. Its texture repeats, which a card keeps apart from the texture of a
    shape that shows the same picture (`useRepeatingTwin` of `imageTextures.ts`), so it is weighed under a name
    of its own.
  - *A capture over another background leaves it out* (`groundPictureShown.ts`, asked by
    `src/export/capture.ts`): a see-through background or a colour that was asked hides the mesh until the
    capture ends, also where it fails. A PNG, JPEG, WebP, MP4, WebM and GIF draw it, so `FORMAT_TABLE` of
    `src/files/pack.ts` has its bytes in hand for them; where they are not here the export says the sentence
    of the canvas, not that a shape lacks a picture. The picture of chosen shapes alone leaves the group of
    the sheets out, and the canvas picture with it.
- **A picture on the top of a shape** (`src/scene/nodes/ShapeFace.tsx`). The style of a shape may name a
  picture of the table of files (`picture`, with `pictureTile` for the width of one tile, 40 where none is
  said). `shapeFacePicture` of `src/model/pictureFill.ts` is the one function that answers which shape draws
  it on the stage, the kinds that `wearsPicture` names: a box, a rounded box, an ellipse, a hexagon, a diamond
  and a parallelogram on their tops, and a zone on its floor. An icon, a picture shape, a text, a figure and
  a model shape keep the word and show their colour. A person
  lays it by "Fill with a picture…" (`style.picture`, of the group Style, with no key; a row under "More" of
  the right click on a shape or a zone, there only while a selected shape draws a picture, which the same
  `wearsPicture` answers: the hand keeps no list of kinds of its own):
  `src/ui/canvas/shapePictureHand.ts` opens a file chooser for one picture,
  sends the file the way of the canvas picture (`storedForDrawing`, then `layPicture`, of
  `src/ui/canvas/canvasPicture.ts`) and writes the two words of every selected shape that draws one through
  `withShapePicture`, the one writer of them, in the undo step that lays the entry: one Undo takes the picture
  off every shape. The shapes are those that were selected when the chooser opened and still stand when the
  store has answered. While a selected shape names a picture, the Design tab shows the rows "Picture" and
  "Tile size" right under "Fill" (`src/ui/inspector/PictureFillRow.tsx`, mounted by `ShapeColours`): the name
  of the file, "Remove" (both words off every selected shape) and the width of one tile (5 to 100,000, on
  the shapes that name a picture), each in one undo step through `withShapePicture`. The name reads "Mixed"
  where the shapes differ or some name none; the rows say "File not here" by the answer that the stage got
  (`useSeatPicture`) and where the word names no picture of the table; over a kind that draws no picture
  they say that the shape shows its colour and offer "Remove" without a width. Where a shown shape or zone
  wears a picture of the table and its style says a gradient that it would draw (`shapeFillRun`), they say
  that the gradient is not drawn: the stage draws no gradient under a picture, whether the bytes of the
  picture have come or not. Their words stand in `src/commands/defs/pictureFillWords.ts`. The operations
  `addShape`, `updateShape` and `updateWhere` lay the two words through the same writer (`src/api/pictureOnShapes.ts`).
  - `NodeMesh.tsx` mounts one `ShapeFace` beside the body of such a shape (`wornPicture.ts` reads the entry
    and the tile). Once the picture is drawn the face is one flat mesh of the piece that `flatTop` of
    `src/geometry/shapes3d.ts` answers: inside the rounded edge, a hair above the top, under a line drawn by
    hand and under the name. It is not lit, takes no pointer, throws no shadow and is as faint as its shape
    (`usePresencePaint`). The colour of the shape shows through the see-through parts of the picture.
  - On a zone the face lies on the floor: the whole slab inside its rounded edge, so the picture reaches
    under the see-through wall, repeated from the corner of the zone and turning with it. It is drawn as the
    floor is: as faint as the zone (its opacity, times its dimming and its presence), blended, and never
    writing depth, at an opacity of 1 too, so no shape, connector or name inside the zone is hidden by it.
    Its order is half a step (`ZONE_WALL.orderStep`) after the floor and the wall of its own zone
    (`zoneWallOrders(rank).wall`, the rank handed by `NodeMesh.tsx` as the body gets it): before the floor of
    a zone stacked on it, before every line of a zone and before everything at 0. From rank 49 on, where the
    zones share the last step, it is after its own floor and before every line. With walls not shown the
    floor is drawn at 0 and the picture keeps its number under 0. The face of a plain shape keeps the order 0
    and writes depth at an opacity of 1.
  - The repeat stands in the coordinates of the piece (`shapeFacePiece.ts`): a point `x` units east and `z`
    units south of the corner of the shape at the least x and the least z stands `x / tile` tiles across and
    `z / (tile / proportion)` tiles down. So the tiles turn with the shape, a shape of any width has the
    triangles of a small one, and the texture is never told a repeat. Shapes of one kind, size, tile and
    proportion share one piece, which leaves the card with the last of them.
  - The shapes of one stage that wear one picture share everything else (`shapeFaceTable.ts`). One of them
    holds the picture for all: it asks the bytes through `useSeatPicture` of `src/remote/files.ts`, the door
    of the canvas picture with the sentence of the seat handed in, so the first bytes prove a PNG, a JPEG, a
    GIF or a WebP within the bound of a picture shape before anything is drawn. It loads the picture once,
    asks the count of picture shapes once a frame (`useFacePictureShare`: in hand where one of its shapes is
    selected, as far as the nearest), and takes its turn to be drawn. The others draw the one twin that it
    says (`holdSharedTwin` of `imageTextures.ts`). 2,000 shapes of one picture are one texture, one weight
    in the count and one claim a frame. When the holder goes, another shape holds the picture and what was
    drawn stays meanwhile.
  - Where a picture is not drawn (its file is not here, its bytes prove no picture, it breaks a bound, it
    cannot be read, the stage gives it no share) the shapes show their colour. Its holder tells the table
    the sentence of that picture, and the table says one sentence a stage, once after a commit: of one
    picture its own sentence, of several their count and the name of the first (`facesNotDrawn` of
    `shapeFaceSays.ts`). `saysNow` of `src/scene/overlay/notify.ts` says a new count in the stead of the
    sentence before it, and the sentence leaves with the last picture that it counts. A picture without a
    share is counted only once no picture of the stage still asks for its share, its bytes or its turn.
  - A name that lies on a top which draws a picture lies on a plate in the colour of the shape, so the
    picture does not cross the words (`PlateOnPicture` of `NodeLabel.tsx`: the plate of a floating name,
    lying flat between the picture and the words). It comes with the picture and goes with it. The title
    in the corner of a zone whose floor draws a picture lies on the same plate with no edge, one mesh, in
    the colour of the canvas that `NodeMesh.tsx` hands the name (the ink of the title is read against the
    canvas), as large as the words and their padding and as solid as the title. A title that stands up
    and faces the camera has no plate.
  - A shape or a zone that says a picture and a gradient draws the picture alone: `NodeMesh.tsx` hands its
    body no run, whether the bytes have come or not, and the file keeps both words.
  - The embedded viewer and Present mount the same shapes, so they draw the face too. Tests:
    `src/scene/nodes/ShapeFace.test.tsx`, `zoneFloorPicture.test.tsx`, `shapeFaceSays.test.ts`, the last rows of
    `src/model/pictureFill.test.ts` and of `src/remote/files.canvas.test.tsx`, and `e2e/shape-face.spec.ts`.
- **Tests**: beside the code (`src/model/startView.test.ts`, the tests of `src/ui/canvas`,
  `src/scene/overlay/canvasRows.test.tsx`, `src/commands/defs/canvas.test.ts`), and
  `server/render.startView.test.ts` for a picture the server takes of a drawing that has a start view. The
  canvas picture: `groundTiles.test.ts`, the last rows of `src/scene/LayerSheets.test.tsx`,
  `src/remote/files.canvas.test.tsx`, `src/files/provenPicture.test.ts` and `e2e/canvas-picture.spec.ts`.

### 4.28 The modes of the window: Full screen, Present, Distraction-free build

The window has three modes for a person who shows a factory or builds one undisturbed: Full screen, Present and
Distraction-free build, which hides most of the panels. A mode is a command that turns it on and, run again,
off, with a row at the foot of the View menu and a button: "Full screen" and "Present" at the bottom right of
the stage in both interfaces; "Present" in the top bar too and, in AI factory alone, "Distraction-free" there
and "Full screen" where the stage has no room for its two. Section 3's row "the modes of the
window" says which file holds what.

- **One table of words** (`src/ui/modes/words.ts`). `MODES` names each mode's command and its title:
  `view.fullScreen` ("Full screen", Alt+Enter), `factory.present` ("Present", the
  AI factory's own command, §4.20) and `view.buildOnly`, whose title is "Distraction-free build" and whose key
  is Shift+Mod+\ as section 6 writes it. Every sentence that says how to leave a mode is in that file; the commands,
  the buttons, the line while presenting and the two corners of the distraction-free build read their words there
  and write none of their own.
- **Which interface has the modes is said twice and no more**: once for the commands (`src/commands/defs/modes.ts`:
  "Full screen" runs in both interfaces, as presenting does, and the distraction-free build is AI factory's
  by `onlyIn('factory', …)` and greyed in Basic; neither of the file's two commands has a key in Basic, so
  Basic keeps its keyboard) and once for the buttons (`ModeButtons.tsx`, the one file that says which button
  stands where). Of the rows of the View menu "Full screen" and "Present" stand in both interfaces, and
  "Distraction-free build" only while its command can run (`inFactory` of `src/ui/chrome/menuSpec.ts`).
  The top bar's buttons stand left of the interface switch, so that right of the switch the top bar is the same
  in both interfaces.
- **The browser's whole screen is asked in one place** (`src/commands/screen.ts`): `askForScreen`,
  `leaveScreen`, `onScreen`, `onScreenChanged` and `keepEscape`. Presenting (`src/commands/present.ts`) and
  "Full screen" both ask there, so that what is asked of the browser, what counts as a refusal and how Escape
  is kept for the page are each said once. **The rule a maintainer keeps: `screen.ts` remembers nothing; the browser
  holds whether the page has the whole screen (`onScreen` asks it), and whoever asked for it remembers that it
  did.** "Full screen" is greyed while presenting, which has the whole screen itself, and it stays when AI factory
  is left: Basic has no key for it, and the lit button at the bottom right of the stage says how to leave it.
- **The top bar's buttons are fitted to its room** (`fit.ts`, `fitModeButtons`). How wide a name is only the
  browser knows, so the bar is measured and each button is marked with what the room leaves of it (`ROOM`):
  its picture with its word, its picture alone, or nothing. The diagram's name is cut for what must stand and
  for no other button (`STANDS_ANYWAY`): the picture of "Present", the picture of "Full screen" where the top
  bar has it, then the word of "Present". The distraction-free build's button takes only the room those leave.
- **While presenting** a line stands whenever the pointer moves: what is presented and how far it is
  (`ModeNote.tsx`, `presentingLine`). It is loaded when presenting first starts (`mount.tsx`).
- **Which parts of the window are on screen has one answer**: `partShown(part)` of `src/ui/modes/parts.ts`,
  over the two flags that take parts away, `useUI.showUI` (the hidden interface, which takes every part) and
  `useUI.buildOnly` (the distraction-free build, which takes the parts `IN_BUILD_ONLY` says). The app reads it
  for what it mounts (`src/App.tsx`), and a command whose control stands in a part reads it to be greyed while
  the part is away (`partAwayBecause`). `takenByMode(part)` says that it is the mode, and not the hidden
  interface, that has a part away. Ask them; read neither flag for that question. A THIRD HAND IS THE SIMPLE UI,
  AND IT IS NO MODE: `leanTakes(part)` takes the view bar off the drawing (its deeds stand in the foot
  line and on their keys; `src/ui/ViewBar.tsx` then draws the breadcrumb alone), the legend while the open
  view's shapes show nothing, and Build's run bar while "Play" of the tool line stands in for it, which is
  while no run is on the stage or none is in hand (the button hands that fact in, `notePlayStandsIn`: this file
  loads nothing that listens as it loads; whether a run is in hand is the one fact of
  `src/ui/runDebug/shown.ts`: the bar comes as a run is played or stepped, and leaves again at "Back to the
  start"), and none of them where the open place has its CLASSIC BARS
  (`classicBarsHere` of
  `src/ui/chrome/leanPlace.ts`; there the tool line holds no words of what is pressed: `pressedOnLine`, below).
  `partShown` answers for it and `takenByMode` never does, so the mode's
  sentence and its class are never laid for it; `usePartsShown` is asked again when an answer changes and not
  at a step from one lens to the next. THE RAIL OF TOOLS AND SHAPES LEAVES THE SIMPLE UI TOO, and by no row of
  this table: its one answer is `railAway` of `src/ui/chrome/leanStands.ts` (the simple UI in use, neither the
  foot line nor the tool line failed, the open place without its classic bars), which does not ask whether the
  interface is shown. While it says so `src/App.tsx` leaves the rail's cell unmounted and lays the class
  `app--no-rail`, by which one rule of the root gives the rail's width to the stage (`--rail-w` in
  `src/styles/shell.css`). THE BAR OVER WHAT IS PRESSED STANDS THERE AS IN THE ADVANCED UI
  (`src/ui/SelectionToolbar.tsx` asks nothing of the interface), AND THE TOOL LINE HOLDS WORDS BESIDE IT, by a
  second answer of the same file: `pressedOnLine` (the same facts, the words of what is pressed not failed, and
  something pressed, whatever it is). While it says so the tool line
  holds the shape's words at its right end, in a boundary of their own (`src/ui/lean/PressedTools.tsx`;
  `pressed.ts` says which: "Rename", "Delete" and "More" in Build and on a plain diagram; where a run is read
  "More" and, before it over shapes, the button of "Set a breakpoint", which is a row of "More" where a drawing
  is made; there "More" of one shape that something usually goes with also holds "Add what goes with this
  shape…" (`goesWithInMore` of the same file asks the table of `src/model/goesWith.ts`); the list of "More" is
  the second list of `moreRows.ts`). PRESSED CONNECTORS HAVE
  THEIR WORDS THERE TOO: "What it is" in Build, "Look", "Delete" and "More", and no "Rename"; the two panels are
  the parts `run` and `line` of the list of a connector's parts (`src/ui/inspector/connectorParts.tsx`), which
  `PartWord.tsx` mounts by `ConnectorPartBody`, and their "More" holds Properties, "Options…" and "Advanced bars
  here"; SEVERAL SHAPES HAVE "Put in…" (in AI factory, where that command is), "What it does", "Look",
  "Delete" and "More", and shapes with connectors "Put in…" from two shapes on, "Delete" and "More"; "Advanced
  bars here" and a fault of the words take the words off the line, and the bar stands alone;
  "Background and text colours…" opens what the words hold while they stand and the chooser of the chip on the
  bar otherwise (`src/ui/shapeColours/door.ts`). A WORD OF THE LINE
  CAN OPEN ONE PART OF WHAT A SHAPE HAS, in a panel above the word: `src/ui/lean/PartWord.tsx` mounts the part
  by `PartBody`, as the page Properties and the dialog of a shape's options do, so the one list of a shape's
  parts (`src/ui/inspector/shapeParts.tsx`) has a third view and no field is written a second time. The first
  such word is "What it does", over the part "In a run": it stands in Build, before "Delete", for a pressed
  shape that has rows of a run (`pressed.ts` asks the run's own reading of the shape, as the Build view does
  for the rows it draws), and the panel opens with the keyboard in "At once". The second is "Look", under the
  page's own title of the part of a shape's colours: it stands in Build and on a plain diagram, before "Delete",
  wherever the list shows that part for the pressed shape (`pressed.ts` asks the list itself and names no kind),
  its tip says what the panel holds, the holder of the words keeps which panel is open (`openPart.ts`: one at
  the most, so opening one closes the other), and "Background and text colours…" opens it, by the door that the
  words lay for the classic bar's chip (`src/ui/shapeColours/door.ts`; where a run is read and the line holds
  no "Look", that door opens the page Properties).
- **In the simple UI the top of the window is two lines of words, in the classic parts' own cells**: the
  top line in the top bar's (`src/ui/lean/TopLine.tsx`: "Menu", the drawing's name with its list, the places,
  "Present", "Agent") and the place line in the strip's (`PlaceLine.tsx`: what the open place is for, in Build,
  in Phases, in Story, in Observe, in Simulate and in Bottleneck how a run in hand stands instead (playing,
  paused or at the end, which is the last step where a run goes by steps and the end of the run where it goes
  by the clock; with what the key of "Play" does next, but in Story the state alone, for its foot says its
  keys, and in Observe, Simulate and Bottleneck the state alone where the computer asks for less motion:
  `runStands` of `src/ui/factory/readout.ts`, from the one fact of `src/ui/runDebug/shown.ts`), in Basic how
  the data flow stands (playing or paused: `flowStands` of that file, which asks `flowHeld` of
  `src/sim/bar/readout.ts`, as the flow bar does) and no sentence while none is said, in Build
  and in Basic with the counts of shapes and connectors, "Inside …" with "Out", then the classic scenario's
  picker, in every place but Build, and run's chip, and at its right what the app last said). While one shape is
  pressed the line says that shape's name and its kind where it says the counts, and the round of the window's
  parts lands on the shape's first word in the tool line (`src/commands/defs/focus.ts`). The parts stay "shown", so
  every asker of `partShown` is true as written, and the modes take the cells as they take the classic parts'.
  The strip of open diagrams stands there too, under the top line (`src/ui/docTabs/Strip.tsx`), and the other
  open drawings are rows of the name's list as well
  (`nameList.ts`). WHERE THE CHAT IS OPENED ITS HEAD SAYS WHETHER AN AGENT OF THE PERSON'S OWN CAN CONNECT
  (`AgentConnects.tsx`, in the head of the chat's sheet between the name "Agent" and "Close"; that head is
  `SheetHead.tsx`, which the folder's door hands over with the lines, §4.16): the classic
  plug's words and picture on a button whose press runs `agent.connect`, the dialog with the prompt and the
  steps; two presses from the top line. It stands in the room the name and "Close" leave, in the roomiest of
  three forms that room holds (the long words, the short ones, the plug alone: the house's measured fit,
  `src/ui/chrome/freeRoom.ts`). It reads the plug's store and never watches it (the top line's "Agent"
  watches, and the end of a second watch would stop the one beat); until the first answer is in nothing of it
  is drawn and its place is kept. `src/ui/lean` is ONE LAZILY LOADED FOLDER behind one door of the first download,
  `src/app/leanFolder.ts`: the only file outside the folder that names it, and by `import()` alone
  (`src/ui/lean/firstPaint.test.ts`); a page in the classic UI downloads none of it. The door asks once in a
  page; until the folder has come the classic part stands in each cell, and on while a menu of a classic bar is
  open as it comes (the kit's mark on the control that opened it, inside the top bar's, the strip's or the
  status bar's cell): the lines are handed over when it has closed, so that a menu opened in the moments the
  folder was on its way is not lost with its bar; and where the folder does not come the classic
  UI stays for that page and says so (`leanDidNotCome` of `src/commands/shellSwitch.ts`). The places are one
  table, `places.ts`; the lines' own words are `src/factory/words/leanLines.ts`; their sheet, `lean.css`, rides
  with the folder and names no class of the classic UI (`lean.css.test.ts`).
- **In the simple UI the app speaks in one place: at the right of the place line, and no message pops
  over the drawing where that line stands.** Every message ends in the store's one deed
  (`useUI.toast`). WHO HAS THE VOICE is one small file of the first download,
  `src/ui/chrome/leanStands.ts`, asked at the instant of each saying and of the stores and the page alone, never
  of what is mounted (a deed lays its state and says its sentence in one turn, and the page is drawn after it):
  `lineSpeaks()` is true while the simple UI is in use, its folder has come, the strip's part is shown, no
  dialog is open and the line has not failed (the strip's `Boundary` tells that file through its one optional
  prop; the line says that it stands again as it mounts). It also keeps what is said before the folder has come
  (a page that loads in the simple UI is drawn when it has), and holds four doors that the folder lays. THE
  POP-UPS (`src/ui/Toasts.tsx`) take in nothing that was said while the line spoke, hand over what stands on the
  screen the moment the line speaks, and open "Said earlier" by "Show recent messages" there; no sheet hides
  them. THE HEARER (`src/ui/lean/hearer.ts`), started once as the folder loads, hears every message (an id
  once: a listener that speaks inside a change of the store has the later listeners told twice), puts its words
  through THE TABLE OF REWORDINGS (`src/factory/words/reworded.ts`: no sentence shown in the simple UI names a
  part that it does not show; its test walks every source file; a name that a person gave, between the curly
  marks that a sentence lays around it, passes as it is; a sentence that is read OUTSIDE the two lines
  passes through it by one door of the first download, `saidInUse` of `src/ui/chrome/leanPlace.ts`, which the
  folder lays as it starts and which answers the sentence as it is written while the classic UI is in use: a
  command's second line in the list of commands (`src/commands/palette/model.ts`), a row of the cheat sheet,
  the stage's sentence of its keys for a screen reader, a hint on Basic's empty stage, Build's card on an empty
  stage, Story's note of the chat, the Settings
  dialog's sentence and the tip of
  Simulate's line, so that the simple UI says "the chat", "Properties" and "the page “Simulate”" where the
  classic UI names a tab of its side panel), and tells THE MODEL
  (`src/ui/lean/lineSays.ts`, pure, no clock): what stands at the right (one sentence, which stays until the
  next thing is said; of one turn the last error, else the last), the rows of "Said earlier" (each saying once,
  200 at the most) and which of them were not read. `LastSaid.tsx` draws the saying with the picture of its
  tone, as a plate for its reading time (its own one timer) and then in quiet ink, an error on its plate, with
  at most one button: "Undo", beside a sentence that names it and was said in the turn of a step of the history,
  for as long as that step is the history's last. The saying is read whole there: beside its own "Undo" it
  leaves off a last sentence that only names the way back (`withoutWayBack` of `lineSays.ts`), and where it is
  longer than its cell it goes onto a second line of the cell, inside the line's own height (`lean.css`); at the
  two largest text sizes it stays on one line, since two lines of that text are taller than the line. Where
  its lines do not hold it, "Said earlier" stands beside it (`LastSaid.tsx` measures the words).
  `SaidEarlier.tsx` is the kit's panel under its button, which
  wears the number of what was not read; the button is in the line only while something was not read, its lines do not hold the saying or its
  list is open, and at every other time the list is a row of "More". `Chips.tsx` says two standing conditions, each with the one press
  that ends it: a run at a breakpoint (the stop's own sentence, then which stop it is and how many there are,
  read from `stopSaysNow` and `stopCountNow` of `src/ui/breakpoints/onStop.ts`, which says no message where the
  place line stands; its one button is "Continue" over Play, and in AI factory "Jump" over the jump to the next
  breakpoint where `usePlaysNothing` of that file answers that Play plays nothing by itself: a run that goes by
  the clock on a computer that asks for less motion) and shapes that are not
  shown (the bar on the drawing is not drawn there: `src/scene/SceneOverlay.tsx`); an agent at work is said by
  the sign over the diagram (`src/ui/agentSign`) in both interfaces. The line is
  laid by the house's measured fit (`lineFit.ts` over `src/ui/chrome/freeRoom.ts`): it is the room, its one
  inner row the thing, and the sheet draws its eight forms by `data-form` (`PLACE_FORMS`). The order of giving
  way puts the news before the sentence that never changes: first the line of what work waited for, the counts, the
  scenario's name down to its least, a chip's second sentence, what follows the first eighty letters of what
  was last said (the plate carries them as `data-claim`, and the sheet measures them, unseen, in the words' cell), then
  the place's sentence from its end down to the place's name, and only in the last form the saying below its
  eighty. In the last form no part lies on another, and the parts give way in one order, said by the weights
  of `flex-shrink`, each a million times the next (`lean.css.test.ts`): the run's row (the classic chip stands
  with room for its words or not at all), the voice down to a least of its own, the open diagram's name, then
  the place's name, which is drawn whole or not at all; a chip keeps its first sentence and its press (what
  lives outranks the caption), and its first sentence is cut only where the chips and what never gives are
  wider than the room by themselves. The scenario's picker has its least in the text's own measure (three letters of the name, its
  "…" and the arrow at every size of the text), and from the form in which the name is cut on it takes what
  the row has spare, up to its whole name. Delete says what went there
  (`src/factory/words/deleted.ts`, from `deleteSelection`), and the round of the window's parts has one row for
  the line (`src/commands/defs/focus.ts`). Where the place line is not on the screen (the interface hidden, the
  distraction-free build, presenting) and while a dialog is open, a message is a pop-up as in the classic UI.
- **In the simple UI the place line ends in "More": the list of what the open place holds deeper than
  the two lines.** THE ROWS ARE ONE TABLE, `src/ui/lean/moreRows.ts`: for each of the seven places and Basic
  (and for a view that was added) four groups in one order: the pages that can stand at the right of the
  drawing ("Layers, all of them", "Properties", the place's own page), the place's own rows, in AI factory
  the row "Breakpoints" (a small list of the rows of a breakpoint, there only while one can run), and the last rows
  ("Shapes show" in AI factory, "Icon set", "Said earlier" once something was said, the place's lesson,
  "Advanced bars here"). A row is data: a command of the
  classic UI by its id (a view's own command is named, never imported), under the simple UI's words
  (`leanLines.ts`) or under its own title; a small list of such rows; or one of the menus' own lists. The list
  is made by the menus' own machinery (`src/ui/chrome/menuSpec.ts`, `menuModel.ts`, `menuItems.ts`), so a
  row's key, tick, grey and reason are its command's; every row is left out until its command is registered,
  a view's page and its panel under the drawing until that view has brought them; of rows that are grey one
  after another for one reason the first prints it. `src/commands/defs/leanMore.test.ts` holds the table
  against the app's commands and the views' own: no dead row. `More.tsx` draws the line's end, which stands
  in a boundary of its own beside the boundary of what gives way (a fault of a chip leaves "More" standing):
  "More" itself, which never gives way. Nothing stands before it: the panel under the drawing of a place ("The
  record", "Roadmap") is a row of that list, with its key, in every place alike.
  WHERE A PERSON IS, a view of AI factory or Basic, is `placeNow()` of `src/ui/chrome/leanPlace.ts`.
  What a place is for the keys is one table there, a row a place (`placeFacts`): names lead where a drawing is
  made (Build, Basic), the arrow keys move the view where a run is watched (Observe, Story, Simulate, Bottleneck,
  Movie and a view that was added), and Phases is neither.
  The simple UI's own four commands (`view.shell.more`, "More of this place", and the three after it in
  section 6) exist only while that interface is in use (`leanCommands.ts`: registered as the folder loads and
  at every switch there, forgotten at the switch back).
- **In the simple UI the foot of the window is the foot line, in the status bar's cell, and above it in
  the same cell the tool line for as long as that stands** (`src/ui/lean/FootLine.tsx` and `ToolLine.tsx`, two
  of the five parts that the folder's door hands over). THE TOOL LINE holds "Shape…", whose press opens the list of
  shapes upward (`ShapeList.tsx`): a field with the keyboard in it, and under typed letters the kinds of shape
  that the list of commands gives for them, by that list's own functions (`shapeRows.ts`); Enter or a press
  lands the lit kind as a pick of that list lands in this interface (`putOnTheDrawing` of
  `src/commands/palette/pickLands.ts`: the pick, then Enter's own drop); Enter with Alt held, that
  list's key for a pick on its own (`PICK_ON_ITS_OWN_CHORD`), takes the connection off, so the same drop lands
  the kind alone though a shape is selected, and the line under the field names that key while one is
  (`landsConnected`, short enough for one line); with nothing joined the line says where that drop lands,
  under a pointer that rests on the drawing or else in the middle of what is in sight, and
  `src/scene/pointerOver.ts` tells the open list when the pointer comes onto the stage or leaves it; the list
  lays its opening as the
  door `openShapes` of `src/ui/chrome/leanStands.ts`; a character typed while the keyboard is on one of the
  list's buttons goes into its field (one handler on the list's box, by the kit's `typesText`, Space left to the
  button), and while an input method composes the keys of the field are its own (`isImeKey`); the
  door takes a first text, and the list then opens within the call (`flushSync`) with that text in its field, the
  caret after it and the first kind that it finds lit. With nothing typed the list shows the library's own packs, or
  its families where a person chose "By category" in the Library (`namesOf` of `shapeRows.ts`, by the choice that
  `src/store/shapeGrouping.ts` keeps; the list has no control for it), with the basic shapes and what was used
  before: their names at its left with their counts; at the foot of that column, under the names that roll,
  the area that ends the Library's index (the words Cloud services, AWS's door (`insert.aws`), whose row ends
  in three dots and is heard as a row that opens its own list, then each pack of a cloud maker by its maker
  alone; Left and Right step through the names that roll and then the makers, and the door is no stop): in
  sight while the column has room for three names and the area, and where it has not the area rolls with the
  names, as their end (`areaGivesWay` of `namesRoom.ts`);
  one name's kinds at its right, and under those a strip that says what
  the lit kind is. A row can also be carried off the list: the
  list closes as the press leaves it and the kind is in the hand by the rail's own road for a carried tile
  (`carryOffTheList` of `shapeRows.ts`, by `followPress` of `src/ui/rail/carry.ts`), so the stage drops it where
  the press ends, joined to nothing; a click on a row with Shift held closes the list and leaves the kind in the
  hand for several (`takeInHand`). Beside "Shape…" stand "Connect" and "Text", each the button of its own command,
  lit while its tool is in the hand. IN BUILD THE LINE HOLDS "PLAY" TOO, apart from those three: the button of the
  command that plays one piece of work, lit while it plays, and grey, saying why at a rest of the pointer and at
  a press, until a connector that work travels along leads on from the shape at which the engine would start
  that piece of work, and says at which shape that is where two others are connected (`playable` of
  `src/factory/playable.ts`, by the engine's `leadEnters`); it is live where a loop would travel too, and plays
  the loops alone there (`whyNoLoopTravels` of `src/sim/loopsPlay.ts`). The scenario is the first of Build's own rows of "More", and
  once it is asked for there, by
  that row, by its command or by its key, the classic picker stands in the tool line before "Play" until Build
  is left (`scenarioAsked.ts`). AWS's door hangs on "Shape…" itself, the rail's own panel carried by a holder
  (`src/ui/lean/AwsHolder.tsx`; `awsDoorWatch.ts` lets no door stand where none can); where
  "Advanced bars here" brings the rail back, the line stands beside it. The line stands in every place and in
  Basic, and has its place while the simple UI is in use, the interface is shown and neither the foot line nor the
  tool line has failed (`toolLineStands`): from the instant the simple UI is chosen, before the folder has come, the
  class `app--tool-line` of `src/App.tsx` makes the cell taller by it through one rule of the root
  (`:root:has(.app--tool-line)` in `src/styles/shell.css`, as the strip of open diagrams writes the top's height;
  `--footline-h` and `--toolline-h` of `tokens.css`) and lays the cell's two rows, so the panels of the rail's
  sheet (AWS's door among them) and the dock keep clear of both lines, the foot line has under it the height it
  has alone, and the drawing does not move when the lines come. A tool line that throws is caught by a boundary
  of its own and taken out with it: the cell is the foot line's alone again, the rail is back at the window's
  left, one sentence says so
  (`src/ui/lean/toolLineFault.ts`), and the switch to the classic UI and back, or a reload, brings the line
  again. THE FOOT LINE: `src/App.tsx` draws it inside
  the status bar's `Boundary`, which tells `src/ui/chrome/leanStands.ts` where the line fails (`footLineFailed`);
  the classic bar stands in the cell until the folder has come. It says the classic UI's own hint for the state
  (`useStatusHint`) through the table of rewordings (`rewordedFoot`: a menu by "Menu", and what a chip of the
  place line says is not said a second time); for a selection at rest in the 3D view that a drag can take to
  another layer it says one sentence where that hint says two (`layerChangeInSimpleWords` asks
  `layerChangeInOneSentence` of `src/ui/chrome/hints.ts`: the drag onto the sheet beside where a layer stands
  beside, else the way by Shift), and the whole hint at a rest of the pointer; then the facts of a state as the classic bar has them (live
  events, the chip of AWS, the dimmed layers; how far the run has played only where no bar on the drawing says
  it; no counts, which stand in the place line), then what never gives way: in 3D "Sheets" (lit while the
  drawing shows its layer sheets; a press runs `view.sheets`; its room comes out of the sentence, which ends that
  much sooner (in 3D it may so end inside its first clause), so the line keeps the form that it has flat and no
  button moves when "3D" is pressed; the flat line has no such button), the layer in hand after "Layer:",
  on a button that opens the list of layers upward (`LayerList.tsx`),
  "Fit" with the zoom, "3D" (lit while the view is 3D: the place line has no switch of 2D and 3D), "Find" with
  the key of "Find a command", where the work is kept, "Change to advanced UI", the pair "A− A+", and in the
  distraction-free build the mode's name and its button (`ModeStatus`; the corner on the drawing is not drawn
  while the foot line stands: `src/ui/modes/ModeStage.tsx` asks `useFootLineStands`). Where the work is kept
  stands in words, in the text's own ink; while work would be lost it is the classic UI's own red badge
  (`KeepingBadge`), whose press saves a file, and the top line shows no warning beside the name. ONE STATE HAS
  WORDS OF THE SIMPLE UI's OWN (`EXAMPLE_IN_FRONT` of `src/factory/words/leanLines.ts`): an example opened by its
  link, which this browser keeps nowhere while it is in front and like any other drawing once another is in front
  or it is closed: "Changes are lost on reload", and after a change the badge's button under "Lost on reload:
  save" (its press saves a file). Every sentence that says where a drawing is kept names the simple UI's road, the drawing's
  name and its row "Recent", and of the drawing that left last the key of "Reopen previous diagram": row R8 of
  the table, which is handed its words by `src/ui/lean/simpleWords.ts`, the one way from the lines to the table. The line wears
  the classic bar's three classes and is laid by the same measured fit as the place line (`FOOT_FORMS` of
  `lineFit.ts`: ten forms, each of which gives up what the ones before it gave up and one thing more): the
  dimmed layers' words go first; then the name on the layer's button is cut to six letters and "…"; then the
  key printed on "Find" (its word stays, and a rest of the pointer says the key); then, in the
  distraction-free build, the mode's name; then the way back reads its short words, "Advanced UI";
  then the sentence may
  end in "…" (whole at a rest of the pointer), though a sentence of two clauses not before the end of its
  first, and the one sentence of a selection that can change its layer claims itself whole, and the mode's button stands without its printed key; so that the clause stands, the layer's button
  then reads its word alone; and then the figure after "Fit" leaves (a rest of the pointer on "Fit" says the
  zoom). In the last form the sentence gives down to nothing, and only there are the facts of a state cut at
  their own edge. No form takes "Sheets", the layer's button, "Change to advanced UI", the pair, "Fit", "3D" or the kept
  words off the line. Its two halves stand in a boundary each, so a fault of the
  sentence or of a fact leaves the way back standing.
- **The distraction-free build is one flag, and the windows it closes come back exactly** (`buildOnly.ts`).
  Whoever turns `useUI.buildOnly` on or off does that one thing, and `buildOnly.ts` follows the flag: as it
  turns on, what is open (the side panel, Build's dock) is remembered and CLOSED in the store, not hidden, so
  every command that brings one of them works in the mode as it always does; as it turns off, what was
  remembered is given back. The side panel has its one keeper (§4.16): this file tells it when the mode takes
  the panel and when it gives it back, and keeps only Build's dock itself. The mode is Build's: its own way
  in goes to Build first (`beginBuildOnly`) and its own way out opens the view it was turned on in again
  (`leaveBuildOnly`); the command `view.buildOnly` takes those two. Every other hand turns the flag alone
  (`src/store/sync.ts` when another view opens, AI factory is left or a name is to be typed in the top bar, which
  the mode has away), the person stays where that hand took them, and `buildOnly.ts` says in one message that the
  windows came back unasked (`BUILD_ONLY_ENDED` of `words.ts`). What the top bar holds that must stay on screen in
  the mode (the 2D and 3D switch, and the warning while work would be lost) stands in a floating bar at the stage's
  bottom left (`ModeStage.tsx`; on a stage too narrow for both, the switch gives way and the warning stays,
  `modes.css`), and the status bar's corner says how to leave (`ModeStatus.tsx`).
- **Tests**: beside the code in `src/ui/modes` and `src/commands` (`screen.test.ts`, `defs/modes.test.ts`),
  on the stand-in for a browser's whole screen that jsdom lacks (`src/commands/screenStandIn.ts`), and
  `e2e/top-bar.spec.ts` in a real browser.

### 4.29 The card that says what a shape is

Somebody in the room points and asks "what is that?". In both interfaces, in every view, a small card answers: the
shape's own name, under it the name of its kind and the one sentence about that kind (a plain box or ellipse
says its name alone). For a shape that holds a diagram inside, in BOTH
interfaces, the card also shows a row with a small picture of that diagram, and a click on that row goes inside
(`InsideRow.tsx`, `src/ui/diagramPicture`); in the 3D view the pointer's card shows the row without the picture,
because the small 3D model next to the shape shows the diagram, and keeps the picture only while someone presents
or a run plays, when no model comes (`showsPicture` of `when.ts`). A connector of Basic has a card only where it
shows an explanation or a decision names it.

- **Where it lives** (`src/ui/whatIs`, mounted by `src/App.tsx`). The head is `headOf` of `facts.ts`: the shape's name
  as a row of a list says a name (`rowName` of `src/drop/words.ts`), then, for a shape made from a shape of the
  Library (`fromLibrary`), `kindName` and `kindSentence` of `src/model/shapeWords.ts`, their one place; the side panel's header reads its sentence from the same
  file. A shape that is a named product says, in the place of the kind's sentence, the two sentences of
  `src/model/productFacts.ts` and links to its maker's page (`ProductSays.tsx`, drawn by the renderer of an
  explanation). The card is of the page and not of the scene, so it is in no picture and no clip; it never takes the
  keyboard, and it takes the pointer only where it has something to press (a link or a button, `PRESSED` of
  `stageButtons.ts`: the whole card then takes the pointer, `useGoneInto` of `WhatIsCard.tsx`, a press on
  its plate is the stage's, and it stays while the pointer comes nearer to it, `onItsWay` of `hands.ts`);
  it is no bar of the stage, so the free part of the stage and the
  camera are what they are without it. The card that is open (`OpenCard.tsx`; `openCard` of `open.ts` is its
  one way in, which the command `whatIs.open` takes) is the one that holds the keyboard, and while it is open
  no other card comes.
- **When** (`when.ts`, pure). `whatIsFor(facts)` is the one answer over the facts of the moment: the shape
  or the connector the pointer has rested on, or the shape a walk by keys arrived at (Tab, Shift+Tab, Alt
  with an arrow), the keys first. Nothing for an item that has nothing to say (`saysSomething`): a card
  comes for a shape whose kind has a sentence (not a text, a sticky note or a picture),
  for a shape that holds a diagram inside (`holdsDiagram`), for a shape that is a named product (`productOf`),
  for a shape or a connector that shows an
  explanation (`explains`) or that a decision names (`decided`), and in AI factory for every connector that
  joins two shapes (`joins`); where the card of a wait (§4.24) speaks for the shape, a card under it for what the
  shape has of its own alone (`underWait`: a diagram inside, a person's own words, what a named product is, a
  map of its neighbours),
  else none, and nothing while the person is doing
  something else: a tool in hand, a drag, a name being typed, a menu, a dialog or the list of commands open,
  a picture or a clip being made. `hands.ts` holds the three facts the store does not keep: `letGoAt` (after a
  press, a release, a turn of the wheel or a key no card comes until the hand has taken the pointer off that
  shape), `walkedTo` and `keptAt` (the item whose card the pointer has gone onto, or left a moment ago).
- **Who says what is under the pointer: the scene, and nobody else.** The scene works out what the pointer is
  on only when the pointer moves. Where something else moved the drawing under a pointer at rest (the app's
  own camera, a zoom, a change of the drawing), whoever knows it asks the scene to look again:
  `refreshHoverSoon()` of `src/scene/handles/hover.ts`, the scene's own look for a pointer at rest, on the
  next frame. The handles ask it when one appears under a resting pointer, when a press on one ends and when the
  drawing changes under them, and the card asks it through `lookAgainUnderPointer` of `hands.ts`. **The rule a
  maintainer keeps: ask the scene, and write no second guess of what lies under the pointer.**
- **Where it stands**: as the app opens, in the corner of the stage nearest to its shape or connector
  (`corner.ts`: `cornerPlace` alone chooses the corner; the card stands against the bars, the view cube, the
  cards of that corner and the watch window of a paused run, never on its item, and takes the next nearest corner
  where one has no room). Where no
  corner has room, and for a person who chose "Beside the shape" in Settings
  (`src/ui/settings/cardAppearsChoices.ts`), it stands by `place.ts`: beside the pointer, or under the shape a
  walk arrived at; turned to another side where the stage ends, and off what the shape it explains shows of its
  own (its readable name, its line of numbers, its connection dots). The maths is the kit's `place`; the choice is kept while the hand
  is still. In the 3D view the pointer's card never lies on the small 3D model next to a shape, on the model
  grown under the pointer or between the shape and its model (`modelKeeps` of `src/scene/miniature/state.ts`):
  it takes the first of its places that is clear of them, and where none is, no card shows until the model
  has gone. Where the layer sign stands is asked of `layerSignBox()` (§4.9). While someone presents, its two
  sizes are a caption's (`sizes.ts`, over `captionMetrics`).
- **The small map of a shape's card shows where a neighbour is before any press.** `src/peek/rule.ts` is the
  pure rule (a state and an event give the next state and what is asked of the camera; the hand's distances and
  times are its constants: 6 px to begin, 3 px and 300 ms for a rest, 200 ms for a slip); `src/peek/peeked.ts`
  is the one fact the stage and the cards read (`peekedNow`, `viewIsOut`). `src/ui/neighbours/peek.ts` hears the
  pointer at a card's map, keeps the view by the camera's `keepView`, frames the neighbour with
  `frameWithSurroundings(shape, the room beside the card)` and gives the view back; `src/scene/peekMark` draws
  the band round the shape and lights its connectors over their drawn routes (`litRoutes`: the one that leads
  there strongest, the others in and out more quietly). Nothing is selected, hovered or saved.
  The embedded viewer mounts the same mark on its still stage (`src/embed/viewer/StillStage.tsx`) and has a
  hand of its own on the same rule, `src/embed/viewer/card/cardHand.ts`: the card of a shape stays under the
  pointer, a pointer on the row of a neighbour in its small map says that neighbour to `peeked.ts`, and what
  the rule asks of the camera is answered by nothing, so the view of a reader does not move. The connectors
  that join the two are `connectorsBetween` of `src/model/neighbours.ts`, which both hands read.
  Inside a diagram, the small map of a shape shows the shapes of the diagram above that lead to it, or that it
  leads to, as its side's last rows (src/ui/neighbours/outside.ts: `outsideRows` from `fromOutsideNow` of
  doorway.ts, which reads the rim; `outsideShown` gives each row the neighbours inside leave free one shape, else
  one slim
  tile). `OutsideTile` draws `button[data-outside]`, never `data-shape`: the peek takes it for a place on the
  card that is no tile, the keyboard's first way out passes it by, and a press calls the one door `goOutside`
  with the card's shape as the place to come back to. The map's one line reads from the page whether a hand is
  on such a tile (`saidNow` of peek.ts).
- **The card of a shape shows which way its connectors carry.** `src/hoverFlow` holds the rule, the place and the
  beat: `wayOf` and `wayTogether` judge whether a connector carries and which way (a use and a relation carry
  nothing; arrows at both ends carry both ways), `flowingPlace` makes a place that answers for which shape the way
  is shown now, and `BEAT_MS` is how long one beat lasts. The place of the page is made once, in
  `src/ui/neighbours/flowPlace.ts`. The card writes it through `useHoverFlow` (`src/ui/neighbours/useHoverFlow.ts`), which
  the map of a card calls: it tells the place whether a run plays, or on a plain diagram (Basic) whether the data
  flow plays, whether less motion is asked, and whether the drawing is a large one (`isLargeDrawing` of
  `src/hoverFlow/large.ts`: more connectors than `DOTS_UP_TO`, told again whenever the drawing changes), then
  the shape of the card, and nothing for the card that is open or for a shape with no map. The box of the map wears
  `data-flow` as the place answers (`travel`, or `still` where less motion is asked and on a large drawing), and a stroke wears
  `data-way` (`one` or `both`, from `src/ui/neighbours/ways.ts`). The mark is painted by
  `src/ui/neighbours/flow.css` alone: a dot that crosses the stroke once a beat, or a still arrowhead; a test
  holds the sheet's time equal to `BEAT_MS`.
- **The same way is shown on the drawing.** While the card of a shape is up, `HoverFlow`
  (`src/scene/hoverFlow/HoverFlow.tsx`) moves a row of small dots along each connector of the shape that
  carries, from the shape the connector leaves to the shape it arrives at, in the flat view and in 3D. It judges
  nothing: which connectors carry is `flowOf`, for which shape and since when is the place of the page, and how
  far the beat has gone is `phaseAt`, so the dots of the drawing and of the card are in step. Whether the shape
  at a connector's other end is on the stage it asks `onStageOf` (`src/ui/neighbours/ways.ts`), which reads
  what the card keeps on its tiles; a connector that wears the sign of what work waits for gets no dots, and
  neither does a band of a Sankey (`readSankeys` of the model, read once a list): its fade says its flow.
  `HoverFlow` also tells the place whether the run moves (`runIsMoving` of `src/factory`: the run plays or a
  step of it glides), so the dots and the marks of the card are gone meanwhile. The dots are one instanced mesh
  named `hover-flow` (`dotMesh.ts`); `dots.ts` works out where each dot stands and `figures.ts` holds the
  sizes. The list of connectors is made only when the shape, the routes as they are drawn or the picture of a
  run changes, and the dots are spaced anew only when the camera moves. While no card is up the mesh is not
  visible, costs no draw call and asks for no frame. With reduced motion, and on a large drawing, each of those connectors wears one
  small still arrowhead at its middle instead of dots, drawn by the same mesh; it points the way the connector
  carries and asks for no frame while it stands. Nothing is drawn in a saved picture; what the mesh reads of the
  page is `reads.ts`, the same in both interfaces; the embedded viewer mounts the same part on its still stage
  (`src/embed/viewer/StillStage.tsx`), and its card tells the place through
  `src/embed/viewer/card/cardTellsTheWay.ts`. That card stays while the pointer is on it and for a second after
  the pointer has left it and its shape, and the dots run as long.
- **Tests**: `when.test.ts`, `hands.test.ts`, `place.test.ts`, `WhatIsCard.test.tsx`, `mount.test.ts` and
  `panelSentence.test.ts` beside the code.

### 4.30 Phases

As of a phase is a state of the window; the engine knows no phase: a run as of a phase is the engine on
`docAsOf`. `src/model/phases.ts` holds the one rule of what is there as of a phase (`thereAsOf`, `thereIn`,
`docAsOf`); the stage, the roadmap, the exports and the doors ask it and write no clause of their own.

**The model**, in the document (`src/model/types.ts`; the code is `src/model/phases.ts`):

| Where | Field | What it says |
|---|---|---|
| the document | `phases?: Phase[]` | The phases IN ORDER; the first is today's. Absent or empty: no phases. At most 12. |
| a phase | `id`, `name` | A name of 1 to 40 characters; no two phases have the same name, letter case aside. |
| a phase | `about?` | One sentence on what the phase is. At most 200 characters. |
| a phase | `changes?` | What is different in the numbers from this phase on, in the form of a what-if's changes: "Review: 6 at once". Each holds for the whole run: none has a `from` or an `until`. At most 40. |
| a shape, a connector | `phase?` | The id of the phase it comes in with. Absent: it is there from the first. The first phase is never written. |
| a shape, a connector | `until?` | The id of the phase it is gone from. Absent: it stays. Always a phase after the one it comes in with. |
| a shape | `later?` | How the shape differs from a later phase on: a list of entries, one for a phase at the most, in the order of the phases. An entry says `from` and at least one of four things: a change of shape, `concept` (a ready-made shape) or `kind` (a basic outline), never both; `position`, an x and a z, where the shape stands from that phase on; `label`, its name from that phase on (never on a sticky note, which has one text in every phase); and `size`, one or more of `width`, `depth` and `height`, its size from that phase on. `shapeAsOf` lays each entry whole: first its change of shape, then its place, its name and its size. The other fields say what the shape is in the first phase it is in; how it looks later is worked out, not stored. Absent: it is the same in every phase. |

The two fields are on the shapes and connectors of every diagram, also of a diagram inside a shape; a phase's id
is the document's.

**A file is never refused for its phases.** When a file is opened, what cannot stand is put right and said, as
every other repair is: a `phase` or an `until` that names no phase is dropped; a `phase` that names the first
phase is dropped; an `until` that is not after its `phase` is dropped; a second name alike gets a number ("Pilot
2"); of more than 12 phases the first 12 are kept; a change that cannot be read is dropped, and a change's `from`
and `until` are dropped. Of a shape's `later`, an entry is dropped that is from no phase between the one the shape
comes in with and the one it is gone from. Two entries of one phase become one, key by key: what both say is as
the first written says it, and a sentence says so only where something of a later one is lost. What is left is checked key by
key: a change of shape is dropped that makes the shape what it already is, that names both a ready-made shape and
an outline, or that names none a shape can change into; a place is dropped, never mended, that is not two numbers
within the bounds of a shape's own place, or that is where the shape stands just before; a key inside a place
that nobody knows is left out and said, as under a shape's own place; of a size each measure is dropped, never
mended, that is not a number within the bounds of that measure of a shape's own size, or that the shape has
just before once the change of shape of that entry is laid (`thatChange`); a measure beside it stays,
and a key inside a size that nobody knows is left out and said; an entry that is left
saying nothing is dropped; a zone keeps none. The file's
version does not move.

**Changing the list.** Only removing a phase can delete a shape or a connector, and it says which before it does:

- A new phase goes last, or where it is put. A phase cannot be moved to where a thing would be gone before it
  comes in; the refusal says which, each name between curly marks: "3 shapes come in with “Pilot” and are gone
  from “Scale”: “Scale” cannot go before “Pilot”."
- Removing a phase merges its changes into the phase before it or into the phase after it
  (`planRemovePhase(doc, id, into)`). Each phase is the whole drawing at its time, so a removal never changes
  the drawing as of a phase that stays, but for one: merged INTO THE PHASE BEFORE, that phase becomes what the
  removed one was. What came in with the removed phase comes in with the one before; what was gone from it is
  gone from the one before; its changes go after that phase's own. INTO THE PHASE AFTER, every phase that stays
  is drawn as it was: what came in with the removed phase and is still there in the phase after comes in with
  the phase after; what was gone from the removed phase stays gone from the phase after on; its changes go in
  front of that phase's. EITHER WAY ONE PICTURE IS LOST (the phase before's own, or the removed phase's), and
  what was drawn in that picture alone is then in no phase at all: it is DELETED, with what the scenarios said
  of it. "Drawn" is the rule's, by its three clauses: a connector whose two ends were there together in that
  phase alone goes
  too, and so does what is inside a shape that goes. The plan answers what will be deleted before anything is
  done (`deleted`, each thing by name), `layRemoval` lays it, and one Undo brings the phase and every deleted
  thing back. A way is refused while a shape it would delete is the way into the open diagram. WITH NO WAY
  GIVEN (the store's `removePhase(id)`, which the question asks of the only phase alone) nothing is deleted:
  the phase after takes what came in with the phase and what was gone from it; of the last phase, what came in
  with it comes in with the one before, what was gone from it stays, and its changes go; a thing that would
  then be in no phase at all is not gone from any phase any more.
- What is drawn while a phase is in hand comes in with that phase, and so does a copy, duplicated or pasted
  (`copyMarks`): it keeps a "gone from" that is still later. With no phase in hand a copy keeps what its original
  says; one pasted into another drawing loses a phase that drawing has not. A Paste after a Cut is a copy like
  every other. A copy of a shape is then settled (`copyShape`): an entry of its `later` from the phase it now
  comes in with, or an earlier one, is laid whole into the copy, first its change of shape, then its place
  (`withDiffers`, `src/model/shapeDiffers.ts`); the copy keeps the later ones, so it is the shape drawn there. A
  copy laid at a distance moves the places of its `later` by that distance, each kept within the bounds of a
  shape's own place (`placesMoved`); so does what comes out of an unwrapped shape, what goes into a shape and a
  block that lands.
  `layPhases` settles every such shape the same way after a mark, a move and a removal. Where a removed phase
  and the phase that takes its place both hold an entry of a shape, the two become one, key by key (`asOne`). A
  removal's plan counts the changes of shape and the places that go (`shapeChangesGone`, `placesGone`). A shape made to
  hold other shapes, and a zone that "Put in…" draws round shapes, comes in with the earliest of them. What comes
  out of an unwrapped shape comes in with the later of its own phase and that shape's, and is gone from the
  earlier of the two: it is there in the phases it was there in, and in no other.
  A copy takes what is drawn: a connector between two copied shapes that the phase in hand does not draw (it
  is gone from it, or comes in later) stays behind, so that two shapes with no line between them get none
  between their copies (`drawnInHand`); a Cut copies as Copy does.

**The rule**, in three clauses:

1. **A shape or a connector, by its own two fields** (`thereAsOf`): with every phase's place in the order as its
   rank, it is there as of the phase of rank k when the rank of its `phase` is at most k and k is less than the
   rank of its `until`. No `phase`: from the first. No `until`: for ever.
2. **A connector is there only when both its ends are** (`thereIn`). A connector that says nothing of phases goes
   with a shape that is gone and comes with a shape that comes.
3. **A diagram inside a shape is there when any shape that leads to it is there** (one diagram may be held by
   several shapes). Of a diagram that is not there, nothing is there. The main diagram is always there.

`thereIn(doc, phaseId, diagramId)` reads one diagram (null: the main one), whichever diagram is open: the shapes
and connectors that are there, and `gone`, the connectors that are not there though both their ends are.

`docAsOf(doc, phaseId)` is the whole document as of a phase: a new document without what is not there, in the
main diagram and in every diagram inside; what the scenarios say of those things is cleaned as a deletion cleans
it (a story's step that loses its last hop keeps its caption); then the `changes` of every phase up to and
including this one are laid in order, a later phase winning over an earlier one. A change of a thing that is not
there is passed over. Before the changes are laid, each shape is what `shapeAsOf(doc, shape, phaseId)` answers: the
shape itself, or a copy on which every entry of its `later` up to this phase is laid whole in order: its change
of shape by `become`, the rule of "Change shape…", then its place. A connector of which the shape at an end
then stands at another place than its diagram has it is there without its `waypoints` (`connectorAsOf`), so
the router draws it between its shapes as they are drawn. A document with
no phases, and a word that is no phase's id, answer the document itself.

On the stage a shape is what `shapeOnStage` answers (src/store/shapeOnStage.ts: `shapeAsOf` for the phase that
holds the stage, the shape of the file itself where none does), and the connectors are routed from the document
with those shapes (`withShapesOnStage`), in which a connector of which an end stands elsewhere has no bend
points, so that it has no dot of one and a pull on its line writes nothing and says why (`bendsAsideOf`,
src/scene/handles/laterShape.ts), and every command that would take or write the bend points of the file asks
that one question (`bendsAsideAmong` there; `showsBends` of src/ui/connectors/handling/shownBends.ts); the readable names (src/scene/names) are laid out from the same
document, and one test lists who on the stage reads it, one reader a line with what it is
(src/store/shapeOnStage.sources.test.ts).
The document of the store stays the file: showing a phase writes
nothing, and every edit goes to the shape of the file. While a shape is drawn at a place that an entry of its
`later` says, a move, Align or Space evenly that takes a zone along while no later phase is in hand
and a pull on the frame of several shapes with a bar of a Sankey among them write nothing and say that an earlier phase is the place for
it (`otherPlaceAmong`, src/scene/handles/laterShape.ts).

While a story is told (the view Story, somebody presenting, a clip that plays in steps) a shape also wears what
the steps told so far say of its name and its fill colour (`looksAt`, src/factory/story/looksAt.ts); a look
that says `forThisStep` counts only at the stop that tells its step. The
playback hands it to src/store/shapeOnStage.ts with the story's set of shapes, and it is laid there over the
shape as the phase draws it. The order is the file, then the phase, then the step. Nothing of it is written:
the document of the store, an export as of a phase and a run read the file.

An edit made while a later phase holds the stage can count from that phase on. A door that wants this passes
`fromPhaseOn` to `apply` (src/store/docStore.ts); the store then hands the recipe to `editFromPhase`
(src/model/phaseEdit.ts), which runs it on the drawing as that phase draws it (`withShapesAsOf`, the same
drawing the stage shows) and writes the result to the file in three ways. What an entry lets in
(`LATER_LETS_IN`, src/model/shapeDiffers.ts: a place, a name and a size; no entry says the name of a sticky
note: `laterLetsIn`) of a shape that an
earlier phase draws, and a change of its sort into something a shape can be from a later phase on, go into the
shape's `later` entry of that phase, so every earlier phase is drawn as it was. So they do for a shape that no
earlier phase draws, because its diagram comes in later, where it has an entry of that phase or of one before
it: that entry is drawn over the shape itself. The hand-made bends of a
connector that an earlier phase draws are not written. Everything else goes to the file as the edit left it and
holds in every phase. The function answers what it caught, so a door can tell the person which changes count
from the phase on and which hold in every phase. The operation `updateShape` with `fromPhase` asks the same
writer (src/api/shapeFromPhase.ts): it takes the fields that an entry can say, refuses every other by its name,
and leaves the file that a person leaves with that phase in hand.

The doors that say the word are those of a move made by hand (`movesFromPhaseOn`,
src/scene/handles/laterShape.ts; a move that takes a zone along says it only while a later phase is in hand, and
the zone then carries what that phase draws in it and what comes in after it, and leaves what the phase has
gone: `ridersOf`, `staysBehind`, `ridesUnseen`, src/model/goneByPhase.ts; with the first phase shown a zone
that is moved by a drag of its body, by the keys or by the handle carries, unseen, what stands in it and comes
in with a later phase): each step of a drag of shapes by their body and by the arrows and the square
of the 3D handle (`shapesMoved.step`, src/scene/shapesMoved.ts), the arrow keys (`nudge`,
src/commands/defs/edit.ts, through `applyBurst`), Align and Space evenly (`move`,
src/commands/defs/arrange.ts), Arrange the shapes and Arrange this layer (`arrangeShapes`, `arrangeLayer`,
src/ui/connectors/arrange/commands.ts: the plan is made on the drawing as the stage draws it, the places are
written through `placedFromPhaseOn`, and a route of the plan is written only for a connector that no earlier
phase draws and whose two ends stand where the file has them) and the fields X and Y of the options (`setPosition`,
src/ui/inspector/edits.ts). Such a move takes its starts from the drawing as the stage
draws it (`moveStartsIn`) and tells the router those drawings, and at its end each moved shape is held to what
a file is held to (`movedSettled`), so the file reads back with no repair. The status line says once which
shapes moved from the phase on (`movedFromPhaseOn`, src/ui/phases/statusVoice.ts).
A copy, a cut, a duplicate and a move to another layer write no place and take with a zone the riders of such a
move (`ridersTaken`, src/scene/handles/ridersInZone.ts, where `ridersOf` is asked too; a copy with the locks open): `withZonesCarried`
(src/commands/clipboard.ts) and, through `takenToLayer`, the keys that send a selection up or down a layer
(`sendSelection`, src/commands/defs/layers.ts), the menu of a layer (`moveSelectionTo`, src/ui/layers/layerOps.ts)
and the options, the bar over a selection and the right-click menu (`moveToLayer`, src/ui/inspector/edits.ts).
`takenToLayer` adds what the phase in hand has gone and the file has in the zone: a shape has one layer in
every phase, and left behind it would stand in its zone in no phase.
Shift and a drag of a zone up or down in the 3D view asks `takenToLayer` too, once, at its choice
(`alongTheStack`, src/scene/layerCarry/carry.ts), and keeps the filter of a drag: a shape that "show only" has
taken off the stage stays, and so does a selected shape that the stage does not draw.
With no later phase in hand they take what the file has in the zone.
With the first phase shown the carry and a drag of a zone by its body (`begin`,
src/scene/interaction/gestures/move.ts) also take, unseen, what stands in the zone and comes in with a later
phase (`comesInLater`, src/scene/handles/ridersInZone.ts; `comesAfterFirst`, src/model/goneByPhase.ts). A drag
that makes copies takes none of those, and the guides of a drag are judged by the shapes that the stage draws.
A size made by hand says the word as well (`sizedApart`, `sizesFromPhaseOn`, src/scene/handles/laterShape.ts):
a pull on a handle of the frame of a shape or of several and on the handle of the height (`startResize`,
`startGroupResize`, `startHeight`, src/scene/handles/nodeDrags.ts), Make taller, Make shorter and Make the same
size (src/commands/defs/arrange.ts) and the fields Width, Depth and Height of the options (`setSize`,
src/ui/inspector/edits.ts), which show the size that the phase draws. It starts from the drawing as the stage
draws it and ends as a move does (`settleSized`), in the same undo step. A bar of a Sankey is written without
the word, because its Sankey lays its width, its depth and its place. The writer catches the place and the size
of a zone as it does those of a shape; a zone has one name and changes into nothing in every phase. A turn is of every phase and pivots on the middle where the stage draws the shape. The status
line says once which shapes were resized from the phase on (`resizedFromPhaseOn`), and once each that a size
written into the file itself and a turn are of every phase (`resizedInEveryPhase`, `turnedInEveryPhase`).
A rename made by hand says the word too. The field on the stage and the field Name of the options ask one
reader and one writer (`nameInHand`, `nameShapes`, src/scene/overlay/labelCommit.ts): both show the name as the
phase in hand draws it, never the look that a step of a story lays over it, and both write a name that a file's
reader takes as it is (`storedLabel`: cut to the most a file holds, then cleaned). The text that the field on
the stage keeps while it is typed says the word as well; the shape is held to what a file is held to when the
edit ends, in its one undo step. A zone, a sticky note and a connector have one name in every phase. The status
line says once which shapes were renamed from the phase on (`renamedFromPhaseOn`).
A change of shape made by hand says the word too: "Change shape…" and "Change shape to" ask one place
(`changeShapes`, src/commands/changeShape.ts) and the store's one action `becomeShape`, whose recipe
(`shapesBecome`, src/model/shapesBecome.ts) lays the new shape on what the phase before draws where the phase in
hand itself made the shape another. They read the selected shapes as the stage draws them (`shapesDrawn`), so
the list opens on the shape that is seen and a pick of the old shape takes the change away. The act ends as a
move does (`shapesSettled`, src/model/shapesSettled.ts, in the same undo step), and the message says how the
change counts (`changeCounts`).

What a shape changes in a later phase is read and taken back in one file, src/model/laterSaid.ts.
`changesFrom(doc, shapeId)` answers the phases from which on a shape is drawn as another sort of shape or at
another place than in the phase before; the lines under "About it" in the options of a shape ask it
(`LaterLines`, src/ui/phases/marks.tsx). `takenBackFrom(ids, phaseId)` is the recipe of their button "Take it
back" (`takeBack`, src/ui/phases/actions.ts): it takes the entry of that phase from each shape and leaves the
shape as the door of a file would (`shapesSettled`), in one undo step.
`sameInEveryPhase(ids, phaseId)`, in the same file, is the recipe that makes each shape, in the file itself, what
one phase draws and takes what the shape says of later phases. The commands `phase.takeBack` and `phase.same`
ask the two recipes for the selected shapes and the phase on the stage (`takeBackShown` and `sameInEvery`,
src/ui/phases/actions.ts).

`newsOf(doc, phaseId)` is what a phase brings: what comes (there as of this phase and not as of the one before),
what leaves (the other way round; the first phase takes nothing away) and the phase's own changes, each by the
name a person reads. Its list `reshaped` holds every shape that is there as of the phase and as of the one
before and is another sort of shape in the two (`anotherSort`, the one question that `changesFrom` asks too):
`phaseBrings` counts it under "changed" and `newsSaid` lists it under "Changed", and a shape that only stands in
another place is not in it.

**The whole drawing is the factory of no phase** as soon as one thing is gone from a phase, a phase changes a
number or a shape is another shape or stands in another place from a later phase on: the file then holds the old
way and the new way at once
(`isNoMoment`). Whoever shows or runs the whole
drawing of such a document says so in words.

A word for a phase is read in one way everywhere (`phaseNamed`: an id first, then a name, letter case and blanks
aside) and refused in one sentence that names the phases there are (`noSuchPhase`): No phase “Pilto”. The phases
are “Today”, “Pilot”, “Scale”. A run and an operation add the nearest name and, on a drawing with no phases, how
to add one (`phaseMeant` of src/api/phases.ts). The operations `setPhase` and `removePhase` and the fields `phase`
and `until` of a shape and a connector are thin doors on these plans (src/api/phases.ts): they lay
`planSetPhases`, `planRemovePhase` and `planSetPhaseOf` as the page does and add no rule of their own.

The roadmap is a reading, not a view: `readRoadmap` of src/api/roadmap.ts runs the engine once on the model's
`docAsOf` for each phase and keeps nothing in the document; src/api/roadmapText.ts is the one writer of its
words, its Markdown and its table. The window works the rows out off the frame (src/ui/roadmap/numbers.ts) and
mounts on the phases' bar only through the bar's slot (src/ui/phases/barParts.ts).
What a phase brings in short ("6 new, 1 taken away"; the first phase: "5 shapes and 4 connectors", what the
drawing starts with) has one reader, `phaseBrings` of `src/api/roadmapText.ts`: the bar, the table before a
room and the design document say it alike.

The list of what to fix is made as of the phase on the stage: Build hands the runtime
`asOfPhaseOnStage(adviseFactory)` (src/ui/phases/advice.ts), which asks the advice of the drawing as the stage
shows it (`docOnStage`, src/store/docOnStage.ts: `docAsOf(doc, phase)` while `useUI.phaseHolds` is set, else
the document itself), and hands it over again when the phase or a mark of a phase changes. A run asks the same
function: where a phase holds the stage the run store reads its graph, its record and the engine's own
`useRun.problems` from the drawing as of that phase, and another phase makes the run old as an edit does
(src/factory/runStore.ts). Whoever lays a drawing or a graph beside a run asks the store: `drawingOfRun` for
the drawing, `graphOfRun` for its graph, and `runNamesGraph` for the graph that the run on the stage names its
shapes in (the open diagram's own for a run of that diagram alone). `factoryGraph` is the graph that the panels
and the commands edit by, with every phase. Presenting's slides have a third maker, registered
by `registerSlides` (src/commands/slides.ts): in the view Phases, on a drawing with two phases or more, a
slide is a phase (src/ui/phases/walk.ts), and a plate on the stage says it (Plate.tsx). The phase in hand is
kept for the tab by the drawing's id (remembered.ts), never in the document.
Delete and Cut with a later phase in hand remove only what came in with
that phase: what was there in a phase before stays there, gone from the phase in hand on, the two as one undo
step (`sortedForDelete`; `takeOut` of `src/commands/takeOut.ts`, which both call).

**The window's files**, `src/ui/phases`: `hold.ts` holds the stage to the phase in hand (who writes the phase's
set: §4.17; `useUI.phaseHolds?.phase` is the one reader of which phase holds the stage, if any),
`PhaseBar.tsx` the window (the kit's `FloatWindow`; `Picker.tsx` its radios and the chip's
arrows, `keyboardAsked.ts` where a command puts the keyboard), `windowKept.ts` whether a person put the window
away, where they moved it and the corner of the chip (the one reader and writer of the browser's key), `windowFrame.ts` where it may
stand, `ChipSeat.tsx` the one seat of the chip that stays while the window is put away, in every view where a
phase holds the stage: a corner of that frame, the bottom right until a person moves it, or the next corner round where something
stands there already (`chipCorner.ts`); a person drags the chip, taken anywhere but on the arrows of its picker,
and let go it rests in the nearest corner that is free (`useChipDrag.ts`); the chip ends nothing of the stage's
top and takes no room from a fit,
`commands.ts` the nineteen commands `phase.*` (the window has four: `phase.window` to show it and
`phase.windowHide` to hide it, each of which can run where the other cannot, `phase.windowMove` and
`phase.windowHome`; the chip has one, `phase.chipCorner`, which takes it one corner on while the window is away), `words.ts` every sentence, and `barParts.ts` the slot other parts mount through
(`registerBarPart`, `registerPhaseFact`, `registerClosingSlide`). `there.ts` counts what is there, `arrive.ts`
brings what came into the drawing clear of the window, and what another phase adds into view while it is drawn
in: `hold.ts` asks the camera's least move for arriving shapes as the phase on the stage turns, also where a
person placed the view (the window's seat still asks for every shape of a phase that is shown outside the view
"Phases" while the framing is the automatic one), and `statusVoice.ts` is what the status line says of phases.

**The view's files**, `src/ui/factory/phases` (`index.ts` registers the view with no `needsRun`, no side tab
and no maker of slides; `Card.tsx` is the card on a drawing with no phases and nothing in sight otherwise (`Chip.tsx` is the
chip, which the window's files seat in a corner while the window is put away), and keeps the view's ONE word to the stage's room mounted
(`BarInRoom.tsx`: the window at its tallest, with no pin's room under it; put away or moved, the same thing
with no height, so the fit stays the room's sum; under the floor of `roomFloor.ts`, 20 per cent, judged on all
phases at once by `fitPercentOfDrawing` of `src/scene/stage/Rig.ts`, the same thing says `room: 'none'`: the
view still frames the drawing itself and the fit is the free part); `Present.tsx` mounts “Present” in the
window through the window's slot; `Dock.tsx` mounts `RoadmapTable` and `PhaseLists` of `src/ui/roadmap`, which
the sheet mounts too). Where a phase holds the stage (the Basic interface, and Build, Story, Simulate, Observe and
Phases of AI factory) is asked
of `phaseHoldsIn` (`src/ui/phases/hold.ts`), and whether the open view is Phases itself (presenting that walks the
phases, an example that opens on its first phase, which first asks `staysHereForPhases` whether the person stays
where they are, a drawing's first phases) of `inViewOfPhases` beside it; outside
that view the window's word to the stage's room and its chip are mounted through `registerWindowSeat`
(`src/ui/phases/barParts.ts`);
where “show this phase” goes of `toWhereAPhaseHolds` (`src/ui/phases/actions.ts`), and what “Show the roadmap”
brings up of `roadmapShowsIn` (`src/ui/roadmap/show.ts`).

### 4.31 Patterns, the gallery and blocks

Patterns (src/patterns, pure: a row of src/layering.test.ts, and src/patterns/pure.test.ts holds what comes along).
A pattern is a maker with at most seven questions; `makeFrom` (make.ts) is the one way in for the page and every
door and answers the drawing with its sentence, the answers as used, what is left to fix (the advice, then the
document's check), the scorecard's verdict of its load and the figures the verdict stands on. A pattern is parts
laid in a row (`layRow`, row.ts); a part laid alone is a block (`blockDocument`). street.ts is the one place that
writes a coordinate or a bend; words.ts holds every sentence. Two patterns ship (registry.ts): Ticket to
production with its six parts (parts.ts) and Mailbox to reply with its five (mailParts.ts; its batch stands only
where the answers ask for it). `PARTS` lists the parts of both, each a block; the dialog Insert a block offers
`OFFERED_PARTS`, the six of the first pattern, because its list has room for six rows.
A reference factory is data somebody signed, answers
or a drawing (`readReference`); `REFERENCES` ships empty. src/samples/standards.ts makes the examples' standards
callable on any document (`drawingProblems`, `factoryProblems`); tests alone import it (it reads the scene's label
layout). `superglass pattern` (cli/commands/patterns.ts) builds in its own process and hands the document to the
workspace.
The server lists the patterns and makes one over HTTP (server/patternRoutes.ts: `GET /api/patterns`,
`POST /api/patterns/:id/make`): it builds with the same maker, holds what a request sends to bounds
(src/patterns/sentAnswers.ts) and makes one factory at a time, in the line of runs.

The Examples dialog has one strip of tabs (src/ui/patterns/GalleryTabs.tsx) and draws only the tab in front. The
examples' tabs are src/samples/browser. Patterns, the last tab (src/ui/patterns), shows a
card for each pattern of src/patterns and for each reference factory (the ones that ship and the ones this browser
keeps under `superglass.references.v1`, each read by `readReference`), a pattern's questions as rows of a pure form
(form.ts) beside a picture drawn by `thumbnailMarkup` from what `makeFrom` answers 150 ms after the keys rest, and
under it what is to fix, the verdict and what the last answer changed (`whatChanged`). The last answers given to
each pattern are kept under `superglass.patterns.v1`. A made drawing opens through `openMade` of
src/samples/browser/open.ts, which shares `putOnStage` with `openSample`. Nothing of a pattern is worked out in
src/ui/patterns.

A drawing made from a pattern carries one saved view, its start view (`openingView`, src/patterns/opening.ts):
flat, at 85 per cent, over its first four columns. The reader of a drawing's own start view (src/ui/canvas/startView.ts)
shows it whichever door made the drawing; key 1 shows the whole.

### 4.32 Decisions on the drawing

The decisions recorded on a drawing are a table of the document: a number given once, what a record is about
by `NodeRef`/`EdgeRef` with the name kept. `src/model/decisions.ts` holds the table `DecisionTable`, the
readers `decisionsOf`, `aboutReader`, `decisionsHere` and the edits; `decisionsRead.ts` is the one reader of
what comes from outside, with every limit; `decisionsFollow.ts` is what the records follow from one edit to
the next, the name and the diagram of what a record is about (`followDecisions`, called in the store's
`apply`); `decisionsText.ts` is the one writer of the words: `decisionsText(doc, { whole })` hands out plain
lines and `recordParts` a record part by part, and whoever writes them into Markdown or HTML escapes them
there. `src/ui/decisions` holds the dialog and its form, the Design tab's fold, the card's two parts and the
three commands; `src/scene/decisions` the tag.

### 4.33 The design document

The design document of a drawing is made by one pure function, `designDocument(doc, told)` of
`src/api/document`: it reads the drawing once into a `Telling`, runs each scenario by the doors' own run and
writes the sections of `SECTIONS`, one file a section. Its answer is data (sections of blocks), and every
string of it is plain words. `told` holds `made`, the moment as it is handed in (pure code reads no clock:
the same drawing and the same `made` give the same bytes), and, where they are given, `sections`,
`scenarios`, `inBasic`, `phase` and `visitsAtMost`. `documentMarkdown(document)` and
`documentHtml(document, pictures)` write it out, the second with the pictures inline and the print style;
`mdText` and `htmlText` are the one way words enter a format, and only an explanation's blocks become markup
(`src/model/explanationWords.ts`, their one writer as Markdown, HTML and plain lines).
`picturesAsked(document)` lists the pictures to hand in. `src/model/cover.ts`: the three typed things of the
first page (`ArchDocument.cover`), which the window writes and the operation `setFactory` (`cover`, read by
`src/api/coverDoor.ts`). `src/ui/deliver`: the two commands, the dialog, the page's maker of the
pictures (the export's `renderSvg`), save, and print through a hidden frame.

A starter repository is made by ONE pure function, `scaffoldOf` of `src/api/scaffold`: a drawing in, a list
of paths and texts out, with no clock and no run; the folder imports no window, no store and nothing of
Node. `PLACES` (places.ts) is the one table from a concept's group to a place; `reading.ts` walks the main
diagram and each diagram a working shape opens, once. `index.ts` is the folder's face:

- `scaffoldOf(document, told?)`: the starter as data, `{ name, files: [{ path, text, toWrite }], names,
  shapes, toWrite, homes, leftOut, whole, notMeantToRun }`. `told.phase` is a phase's id; `told.names` are
  the names of the mark file and of the drawing's file that the starter gets, and `names` says the two that
  it has.
- `scaffoldSays(scaffold)` (tree.ts): the one writer of the lines that are shown: the head line, what holds
  of the drawing, the tree.
- `scaffoldRefused(document)`: the one sentence for a drawing with no shapes, or null.
- `phaseAsked(document, word)`: a phase by its name or id, or the refusal.
- `pathPart`, `pathsRefused`, `TO_WRITE`.

The command line is the one door: `cli/commands/scaffold.ts` is the command, and `cli/scaffoldFolder.ts` the
only writer of a folder: it looks first, keeps what a person changed and deletes nothing (docs/scaffold.md).
Beside the face that writer reads `mark.ts` and `sum.ts`. The writer says which names the starter of a folder
has (`starterNamesIn`), and the command hands them to the maker: a starter keeps the names that it was made
with.

### 4.34 Teams, the hand-offs between them, and lanes

Teams (src/factory/teams, pure): a shape's team is its fact `team`; ONE rule, `teamOf`, says which team a shape
is of (its own, its zone's, the person's it keeps work for, its holder's) and everything asks it. `teamsOf`
lists the drawing's teams in reading order with their colours; `betweenOf` the hand-offs and calls between two
teams. The lens `teams` is read by `teamsLens`, which src/factory/lenses/read.ts asks and hands its `group`
helper (`lens.ts` imports types alone from the lenses). ONE writer, `giveTeam` and `renameTeam` (write.ts);
every sentence in
words.ts. The page's side is src/ui/teams: the command `teams.set`, its menu at the selection, the row of the
Design panel.

Hand-offs between teams in a run (src/factory/teams/run, pure): `crossingsOf` reads a run's spans once and lists
every arrival of work at a shape of another team with how long it stood before that team began; `betweenInRun`
adds them up by pair of teams and receiving shape, up to a moment. The legend of the lens Teams, its badge
(src/factory/lenses/badge.ts asks `teamBadge`), Observe's look `between` (one entry of `LOOKS` that is handed
what it needs: types alone cross back) and the texts read that one count; every sentence is runWords.ts. The
width of a connector between teams is src/scene/teams/crossingWidth.ts.

Lanes (src/lanes, pure): `planLanes` plans the open diagram in strips across the flow, one strip a key in the
order handed in, a lane is one row whatever the layers, by the ranking of src/api/layout.ts over all shapes; a
zone that stands in no other moves whole, as it stands (`stripOf` is the one rule of its strip). `applyLanes`
carries a plan out; `placesOf` reads what an arrangement changed and `putBack` is the one writer of the way
back; `lanesOf` reads from where the shapes stand whether the strips are apart. Nothing of lanes is kept in a
file. The page's side is src/ui/lanes (the commands `arrange.lanes.team` and `arrange.lanes.back`, the teams as
lanes, the places kept under `superglass.lanes.v1` by document and diagram); src/ui/lanes/fit.ts fits the drawing
beside the legend after the press. The stage's is src/scene/lanes (`<Lanes />`: one title a lane and a hair
line, while the lens is Teams, the strips are apart and a press of this browser laid them, `laidHere` of
src/ui/lanes/memory.ts): a title stands on the sheet that holds most of its
lane's shapes and lies on no other title; the hair lines lie on the lowest shown sheet.

### 4.35 The business case

The business case (src/factory/case, pure): `casePage(doc, run, graph, told)` is the page as data: today
(`FactoryDoc.today`, src/model/today.ts, read by `before`) against one run (`after`), with what it rests on;
`caseText` its plain lines. src/factory/words/perDay.ts is the one rule of 'done a day' (working days).
src/export/case/layout.ts is ONE layout on 960 x 540, read by the PDF page (pdf.ts) and by the dialog's picture;
src/ui/case holds the dialog 'case', the commands `deliver.case` and `deliver.case.save`, and the card's link.

---

## 5. Interface language

Read `docs/ui-kit.md` and build every piece of chrome from the kit. Tokens live in `src/styles/tokens.css`.

- "Blueprint studio": dark = chalk on a blueprint (deep navy, amber accent); light = ink on drafting vellum (cool
  paper, drafting-blue accent). Barlow for text, Barlow Semi Condensed for titles and key caps.
- Compact and flat: 28px controls, 12–13px text, hairlines, no shadows except on floating things.
- The edge of a floating thing (a card, a menu, a toolbar, a tooltip) is `--line-float`, drawn round it by
  `--shadow-pop`; in the dark theme a dark line lies outside the light one (`--line-float-outer`), because no
  single quiet colour is three to one against a canvas of every colour a person may choose.
  `src/styles/floatEdge.test.ts` reads the style sheets themselves and holds the edge against a sweep of
  canvas colours, with `contrast` of `src/model/colors.ts`.
- Sentence case. No all-caps labels, no decorative eyebrows, no middle-dot separators, no "→" on buttons.
- Words: name things the way a person drawing a diagram would. *Shape*, *connector*, *layer*, *sheet*, *data flow*,
  *packet*. A button says what it does ("Add layer above", "Export", "Play data flow"). Errors say what happened
  and what to do. Empty states invite the next action.
- Every control that runs a command shows its shortcut in its tooltip (`shortcutLabel(id)`), and menus show it on
  the right.
- The floating selection toolbar stands where the stage's room puts it
  (`src/ui/inspector/useFollowSelection.ts`). The room reads each bar and card that the page lays out by its
  row of `READ_AS_FIXED` in `src/stageRoom/ranks.ts` (the view bar, the breadcrumb of an inner diagram, the
  flow bar or, in AI factory, the playback bar and the open view's card), and the toolbar keeps off every one
  whose row does not say `bar: 'pass'`. Something new that floats on the stage is a row of that file. The
  show-only bar's row says `bar: 'pass'`: it makes room for itself by moving the top of the page's overlay
  down (`src/scene/overlay/overlay.css`). A `[role="toolbar"]` (a kit `Toolbar`) and an element that carries
  `data-stage-bar` in an `.app__overlay` are what `stageBars()` measures for the free part of the stage
  (§4.1).
- The properties panel commits the field being typed in before any press outside it does anything (so a width
  typed for one shape never goes to the shape clicked next), except a press inside `[role="separator"]` (an
  edge dragged to resize, such as the side panel's) or `[role="log"]` (the messages): those act on nothing,
  and the field keeps the keyboard and what was typed.

---

## 6. Commands and keyboard map

`src/commands/registry.ts` is the registry. `runCommand(id)`, `shortcutLabel(id)`, `getCommand(id)`,
`allCommands()`. Chrome never hard-codes behaviour that should be a command: it calls `runCommand`.
Chord syntax is documented at the top of the registry. `Mod` = ⌘ on macOS, Ctrl elsewhere.

A command declares its chords once, in `keys`, and they hold on every computer. A command whose chords on
Windows and Linux are others adds `keysElsewhere`: the whole list for those computers, the first one shown. The
registry stores each command with `keys` set to the list of the computer it runs on, so whatever reads `keys`
asks nothing more; `keysOn(id, platform)` answers what was declared for a Mac or for the others. Only `edit.redo`
has such a list: Ctrl+Y leads on Windows and Linux, Shift+Cmd+Z on a Mac, and both chords run on both.

The registry is also the one place that words a key. `formatChord` and `chordTokens` print a chord, and
`keyWord('Alt')` gives a held key's word for a sentence: "Option" on a Mac, "Alt" elsewhere. `keyWord('Enter')`
words the Enter key for a sentence: "Return" on a Mac, "Enter" elsewhere. Each answers for
the person's own keyboard, or for the platform that is asked for. No other source types such a word:
`src/commands/chordsByHand.test.ts` reads the quoted texts of the sources and fails on one that does, "Return"
for the Enter key among them. Enter and
Backspace are printed as the signs ⏎ and ⌫ on a Mac and as the words "Enter" and "Backspace" elsewhere, as each
keyboard marks them.

The registry holds more commands than the ids below: in the running app
`window.__app.allCommands()` gives every one. An id with no chord after it has none.

**Tools** `tool.select` V · `tool.hand` H · `tool.connect` C · `tool.cancel` Escape
(one press gets out of one thing, in this order: text selected on the page, which the press lets go of and
does nothing more, §4.8; the selected shape that an armed one would join, the gesture or armed shape, a
tool other than Select, adding to the selection, the selection, "show only" while it is the person's and not a
story's, the layers an agent set aside, a pinned cut, the open inner diagram; with
none of these and a tutorial in hand, the keyboard moves to the card's "Leave". IN THE SIMPLE UI (UI-v2) TWO
RUNGS FOLLOW the drawing's own, before that last one: the panel under the drawing where it is on the screen,
then the page at the right where a person sees it, never a chat whose agent is at work; and each press says
what it let go where the place line speaks ("Back to the Select tool.", "Out of Review agent.", "Showing every
layer again.", "Closed the record. Y opens it again.", "Closed Layers."; a selection, a drag and a shape in the
hand say nothing, and the classic two sentences are the command's own in both interfaces). A TOOL THAT ESCAPE PUTS
DOWN IS SAID WHICHEVER TOOL IT IS: by the key the stage itself puts down an armed shape and the Connect tool and
keeps the key (`cancelActiveGesture`; with a press down, the press and its armed shape together), and its key
handlers tell the door "tool" (`cancelByEscape` of `src/scene/interaction/controller.ts`); by the command's own
road `cancel()` asks the stage first and answers "tool", not "gesture", where that put a tool down (the one
small rule stands in both places: a tool was armed and Select stands after); a drag that is called off says
nothing, whichever tool is in hand. `cancel()` answers what it
let go, one word a rung, and asks ESCAPE'S DOOR of `src/ui/chrome/leanPlace.ts` (`escCloses`, `escLetGo`), which
the simple UI's folder lays as it starts (`src/ui/lean/letsGo.ts`): in the classic UI, and until the folder has
come, the door is empty and nothing new is closed or said. Dialogs and the inline text
editor take Escape themselves before it gets here)

**Insert** (arms the place tool) `insert.roundedBox` R · `insert.box` B · `insert.diamond` D · `insert.ellipse` O ·
`insert.hexagon` X · `insert.parallelogram` I · `insert.cloud` A · `insert.cylinder` S · `insert.pipe` Q ·
`insert.person` U · `insert.actor` Shift+U · `insert.note` N · `insert.text` T · `insert.zone` Z ·
`insert.image` Shift+I (file picker) · `insert.artwork` M (an SVG file becomes an artwork shape) ·
`insert.concept.<conceptId>` for every entry of `CONCEPTS` (no keys), of `AWS_CONCEPTS` and of
`AWS_RESOURCE_CONCEPTS` (AWS's services and their parts, no keys; in the palette a service of AWS stands behind
what the app's and the catalogue's own words found, unless its own name was typed, and a part of one last) ·
`insert.aws` Alt+A (opens
the door "AWS", AWS's services category by category: on the rail, and on "Shape…" of the tool line where the
simple UI has no rail, by the holder `src/ui/lean/AwsHolder.tsx`; not while presenting, which hides both).
Add a connected shape next to the selection, already in text-edit mode: `insert.connected.east|west|north|south`
Mod+→ ← ↑ ↓ · on the layer above / below (creating the layer when needed): `insert.connected.above|below`
Alt+Mod+↑ ↓ · `insert.connector` Shift+C (connect the selected shapes, in the order they were selected; in AI
factory it also ends the keeping of `select.add`: the shapes stay selected, and the next Tab walks on from the
last) · `insert.connectTo` ("Connect this shape to…": a connector from the one selected shape to another,
chosen by its name; no key; in Basic as in AI factory; §4.18) · `insert.homeLoop` Alt+Shift+L ("Add a loop": with
two shapes selected a loop from the first selected to the second, with one a loop to a shape chosen by its name;
a zone counts as a shape; the right-click menu of exactly two selected has it as a row)
· `edit.homeLoop.hideArch` and `edit.homeLoop.hideShadow` ("Hide the arch of the loop", "Hide the shadow of the
loop": the picked loop is drawn without that part until the command is chosen again; no key; the right-click
menu of a loop has both as rows, under the rows that colour the loop and turn it round and above the rows that
add a point and put the loop back to its plain shape, and Delete)
· `edit.homeLoop.textOut` and `edit.homeLoop.textBack` ("Loop: text on the way out", "Loop: text on the way
back": the field in place opens on that trip of the picked loop; no key; "Rename" with a loop picked opens the
way out, and the first row of the right-click menu of a loop, "Text", is that command)
· `edit.homeLoop.plainShape` ("Put the loop back to its plain shape": the picked loop that says a width of its
own is as wide again as it is by itself, and one that says points on a side has that side plain again, both in
one undo step; greyed with its reason on a loop that says neither; no key; the right-click menu of a loop has
it as a row)
· `edit.homeLoop.addPoint` ("Add a point to the loop": the picked loop gets one point more, at the middle of
the widest free stretch of the first side that takes one, the way out before the way back, with its line where
it lay, in one undo step, and the point is in hand; greyed with its reason in the 3D view and on a loop of
which no side takes one more; no key; the right-click menu of a loop has it as a row, "Add a point", above the
row of the plain shape)
· `edit.homeLoop.reverse` ("Reverse the loop": the picked loop runs from its other shape and lies where it
lay, in one undo step; greyed with its reason where a loop already runs the other way between the two shapes;
no key; the right-click menu of a loop has it as a row, under "Colour")
· `edit.homeLoop.colour.cyan` and five more ("Loop colour: Cyan", Mint, Lilac, Rose, Peach, Azure: the picked
loop is drawn in that one of the six colours of loops, in one undo step; ticked on the colour that the loop
has; no key; "Colour", the first row of the right-click menu of a loop, opens the six, each with a sample)
· `shape.putIn` Alt+I ("Put in…": a zone of a kind
that fits is drawn round the selected shapes, which stay on the drawing; AI factory alone, `src/ui/putIn`)
· `insert.legend` ("Add a legend of the lines": runs the operation `addLegend` on the open diagram, in one undo
step: a zone named Legend with a sample of each kind of line, on the layer in hand; run again, it makes the legend
that stands anew in its place; greyed with its reason where the diagram has no connector to list; no key: a row of
the list of commands alone, in Basic as in AI factory; `src/commands/defs/legendOfLines.ts`)
· `insert.legendOfColours` ("Add a legend of the colours…": a window with a row for each fill in use and an empty
field for what it means; the legend that is laid is the same one, each command keeps the rows of the other; no key;
`src/ui/legendColours`)
· `notation.c4`, `notation.threat`, `notation.plain` and `notation.none` ("Write as a C4 model", "Write as a threat
model", "Write in plain shapes", "Write as it was before": each runs the operation `setNotation` on every diagram of
the drawing, in one undo step, by the table of `src/model/notations.ts`, and says how many shapes turned and why
others stay; ticked where every shape that has a counterpart is written so; greyed with its reason where no shape
would turn; no key; in the View menu, under "Icon set", the submenu "Notation" holds the four as "C4 model", "Threat
model", "Plain shapes" and "As it was"; `src/commands/defs/writeAs.ts`)
· `shape.standUp` ("Stand it up in 3D": the SVG picture of the selected shape becomes a solid body by the reader of the
part `svg`, in the colours that the shape shows and as large as it lay) and `shape.layFlat` ("Lay it flat": a body whose
parts are all upright outlines is written as a flat picture again, from those outlines): each runs the operation
`updateShape`, in one undo step; greyed with its reason; no key; a row under "More" of the right-click menu and a button
under the shape's artwork in its options, on such a shape alone; `src/commands/defs/standPicture.ts`, `uprightOutlines.ts`.
Insert a block… (`insert.block`, no chord; Insert, Connected shape, the last row): a part of a factory lands at the
selection, wired, with its steps in the stories, in one undo step. `planInsert` and `applyInsert`
(src/model/block.ts) lay the block's diagram under a holder shape and bring it out by the unwrap's own plan; between
the two the store's `insertBlock` hands the plan to `blockTurned` (src/look/joins.ts), which lays what the block
brings into the look of the drawing, and calls nothing else; src/ui/blocks holds the dialog, every sentence
and the hints the app hands the model (the engine's count of steps that cannot happen, the grid, the names and the
lines under shapes, the pointer's place).

**Edit** `edit.undo` Mod+Z · `edit.redo` Shift+Mod+Z, Mod+Y (on Windows and Linux Mod+Y, Shift+Mod+Z) · `edit.cut` Mod+X ·
`edit.copy` Mod+C · `edit.paste` Mod+V · `edit.duplicate` Mod+D · `edit.delete` Backspace, Delete · `edit.text` ("Rename") Shift+Enter, F2 ·
`edit.drop` (hidden) Enter, Shift+Enter, F2: drops the shape in the hand, §4.18 · `edit.name` (hidden) Enter
("Open the name in place": in the simple UI, in Build and on a plain diagram, with one shape or one connector
selected, Enter opens its name in place as "Rename" does, and a double press on a connector does the same; a
double press on a shape opens "Options…" everywhere; in the other places of the simple UI, with several things
selected and in the classic UI both open "Options…": `nameLeads`,
`src/ui/chrome/leanPlace.ts`) · `edit.text.several` (hidden)
Shift+Enter, F2: with several things selected says why · `edit.options` Enter ("Options…": everything the selected shapes have, or the
one selected connector has, in one dialog, `src/ui/shapeOptions`: the lists `SHAPE_PARTS` and `CONNECTOR_PARTS`
of `src/ui/inspector` drawn a second time, each part through its list's one mount; a press beside closes it,
but for a press on a control that turns the phase shown and wears the mark of `src/ui/turnsPhase.ts`,
`src/ui/shapeOptions/pressBeside.ts`) ·
`edit.nudge.left|right|up|down` arrows · `edit.nudgeBig.*` Shift+arrows ·
`edit.lock` Shift+Mod+L · `edit.unlockAll` · `edit.undo.previousDiagram` Mod+Z (hidden: it answers only when
there is nothing to undo and a previous diagram to reopen, and says so) · `flags.next` (go to the next thing
somebody else changed while the page looked or while its tab was behind: its flag goes; what has no place on the stage is said in one
sentence; a decision is said so too, and the stage goes to the first shape or connector that it is about and
that is in the drawing, where it can) ·
`flags.clear` (take every flag off the drawing in front; both rest while nothing is flagged:
`src/ui/flags/commands.ts`)

**Select** `select.all` Mod+A · `select.none` Shift+Mod+A · `select.next` Tab · `select.previous` Shift+Tab
(in AI factory the walk goes along the connectors, from where work starts: one cycle through every shape Tab
can stop at, the same whichever layer is in hand, `flowOrder` of `src/commands/navigate.ts`; in Basic it goes
by places, the layer in hand first, `cycleOrder`; while only connectors are selected Tab walks the connectors) ·
`select.left|right|up|down` Alt+arrows (nearest shape in that direction) · `select.add` K (keeps what is
selected while Tab and Alt+arrows walk to another shape, which joins it) · `select.layer` (everything on the
active layer) · `select.connectors` (the connectors of the selected shapes) · `select.sameKind` (every shape
of the same kind)

**Arrange** `arrange.group` Mod+G ("Group": the selected shapes of one layer become one group, with every shape
of the groups they were in) · `arrange.ungroup` Shift+Mod+G ("Ungroup": every group that a selected shape is in
becomes separate shapes again) ·
`arrange.alignLeft|alignRight|alignTop|alignBottom` Shift+Mod+arrows · `arrange.alignCenterX` Alt+Shift+H ·
`arrange.alignCenterZ` Alt+Shift+V · `arrange.distributeX` · `arrange.distributeZ` · `arrange.rotateCw` Shift+R ·
`arrange.rotateCcw` Alt+Shift+R · `arrange.resetRotation` · `arrange.liftUp` PageUp ·
`arrange.liftDown` PageDown · `arrange.dropToLayer` (lift back to 0) · `arrange.taller` Shift+PageUp ·
`arrange.shorter` Shift+PageDown · `arrange.matchSize` · `arrange.tidyConnectors` Alt+Shift+T (the connectors routed
anew) · `arrange.shapes.right` · `arrange.shapes.down` (the shapes laid out along the connectors) ·
`arrange.layer.right` · `arrange.layer.down` (the shapes of one layer laid out so, lined up with the layers that stay).
These five plan first and write once. A plan that may take longer than a third of a second (`mayTakeLong`,
src/ui/connectors/arrange/planAsked.ts: told from the shapes and connectors that are due, never by a clock) is
reckoned in a worker of its own (`whenPlanned`, besidePage.ts, and arrange.worker.ts), which is handed the drawing and
the pictures of its shapes, for its build holds none. Meanwhile a line says how many shapes or connectors it is about,
and `arrange.stop` (Esc, or the line's button) ends it. So does `edit.undo`, which then takes nothing back. A plan is let go where the drawing or the phase in hand changed
meanwhile or another drawing came to the front (said then, and once more when the drawing is back), waits for the end of a gesture, and is one undo step. With no worker to be had the page plans once the line
is drawn; with no stage on the page, and for a small drawing, it plans in the press.
Where an arrangement moves no shape, the connectors of the shapes that were asked for are tidied by the careful rules
of Tidy with nothing selected, and only where the drawing is clearer by it (`clearedUp`, arrangeShapes.ts): the next
press changes nothing. With a later phase in hand they stay, for their routes are of every phase.
The align and distribute commands and `arrange.matchSize` rest while the selected shapes are one whole group.
Among other selected shapes a group that is selected whole is one block: it is moved by one distance and resized
by one factor (`resizeTogether`); a group whose shapes cannot get the size that Make the same size asks stays as it
is, whole, and a message says so.

**Style** `style.bold` Mod+B · `style.italic` Mod+I · `style.fontLarger` Shift+Mod+. · `style.fontSmaller`
Shift+Mod+, · `style.fill.<swatchId>` · `style.text.auto` · `style.text.<swatchId>` ("Text colour: White": the colour of what is
written ON the selected shapes; it never colours a name under a shape; in both interfaces, `src/ui/shapeColours`) · `style.line.<colourId>` (connector colour: `auto` and every entry of
`LINE_COLORS`) · `style.shape.<kind>` (every kind but artwork) · `shape.turnInto` Alt+T ("Change shape…": the
list of every shape, open on what the selected shapes are; in both interfaces, §4.18) · `shape.setState` ("Set state…":
a menu beside the selected shapes with "None", the ready states, the other states that the drawing uses and a field
for a word of one's own; it writes what the row "State" of the properties panel writes; no key; in both interfaces,
`src/ui/setState`) · `style.cycleDash` Shift+D ·
`style.zoneDash` ("Next zone dashes: solid, dashed, dotted, corner brackets": the outline of every selected zone; no key) ·
`style.cycleRouting` Shift+E ("Next connector path: right-angled, straight, curved"; round to right-angled it
gives back the bend points that would make the line loop, as the bar's picker does) · `style.cycleArrows` ·
`style.reverse` Shift+X (swap a connector's direction) ·
`style.copy` Alt+Mod+C · `style.paste` Alt+Mod+V · `edge.endsAuto` (attach both ends of the selected
connectors automatically again, §4.14) · `edge.clearBends` Alt+Shift+B (take every bend point off the selected
connectors; their ends stay on their sides) · `edge.bend.remove` Backspace, Delete (remove the bend point in hand
and not the connector; hidden, and heard before `edit.delete` while a bend point is in hand) ·
`edit.homeLoop.point.remove` Backspace, Delete (remove the point of a picked loop in hand and not the loop;
hidden, and heard before `edit.delete` while a point is in hand) ·
`edit.homeLoop.point.nudge.left|right|up|down` arrows · `edit.homeLoop.point.nudgeBig.*` Shift+arrows (move
the point in hand one step of a nudge, or five; hidden, and heard before `edit.nudge.*` while a point is in hand) ·
`edit.homeLoop.point.next` Tab · `edit.homeLoop.point.previous` Shift+Tab (go from point to point of the picked
loop; hidden, and heard before `select.next` and `select.previous` while the picked loop wears a dot)

**Layers** `layer.addAbove` L · `layer.addBelow` Shift+L · `layer.up` ] · `layer.down` [ (make the layer above /
below active) · `layer.sendUp` Shift+] · `layer.sendDown` Shift+[ (move the selection to the floor above / below) ·
`layer.reorderUp` Alt+] · `layer.reorderDown` Alt+[ · `layer.toggleVisible` Shift+H · `layer.solo` Shift+S ·
`layer.showAll` Shift+A (shows every layer, also after `layer.solo`; only while the layers that
`layer.showOnlyTicked` was asked for are alone does it give back what was visible before) ·
`layer.toggleLock` Shift+K · `layer.rename` Shift+Enter, F2 (with nothing selected and
no shape in the hand: the three of `edit.text` stand before it) · `layer.colour.next` · `layer.colour.previous` ·
`layer.duplicate` · `layer.delete` · `layer.spreadMore` Alt+= · `layer.spreadLess` Alt+- ·
`layer.raise` Alt+Shift+] · `layer.letDown` Alt+Shift+[ (in the 3D view the active layer goes up by one step with
the layers above it, and comes down again: a way of looking, §4.9) · `layer.putAllBack` (no key: every raised
layer comes down and every layer hidden in this window comes back) ·
`layer.hideHere` Alt+Shift+U (the active layer goes from this window alone, with nothing saved: a way of looking) ·
`layer.mergeDown` Alt+M (the active layer into the one below it, which stays and keeps its name; with nothing
ticked, and not on the bottom layer or with a locked one) · `layer.split` (no key: the selected shapes of the
active layer that are not locked go to a new layer right after it in the list, on the same storey, and with none
selected that layer is empty; each of the two keeps a box of its sheet from then on; not a locked layer, and not
every shape of the layer; `src/model/layerSplit.ts`) · `layer.cut` Alt+B ("Show this layer and those
beneath": pins the cut at the active layer, and takes it away when it is already there. With a cut at a layer,
every layer of the storeys above it is not on the stage, flat or 3D, as if its eye were closed, and the layers
that stand beside it on its own storey stay, whichever of them the cut is at (`layersAboveCut`; the sentences
of the cut name them with "on the same floor"). Nothing is written to the document: `useUI.layerCutId`, an input of `scene/layerDive.ts` (`setLayerCut`). Pressing a layer's
name tab or its row for 350 ms holds the cut there for as long as the button is down (`useUI.layerCutHeldId`),
and letting go on the pin keeps it; `scene/stage/sheets/layerCut.ts`. While it stands `layer.up` stops at the
last layer of the storey the cut is at, `layer.showAll` takes it away, and so does Escape after the selection and "show only", in
`tool.cancel`'s own order. A fit and the formats an export draws from the document read the document as the cut
leaves it (`withoutCut`); JSON never does) · `layer.sheetSolid` Alt+O ("Make this layer’s sheet solid": the
active layer's sheet, or the ticked layers' sheets, becomes a floor that hides what lies under it in the 3D view,
and see-through again when every one of them is solid; one undo step. The number is the document's,
`Layer.solid`, 0 to 1 and absent for a see-through sheet; `src/ui/layers/sheetSolid.ts` has the pane's sliders and
`src/scene/stage/sheets` draws it. A row's slider and the two sheet items of its menu act on the layers
`rowTargets` names: the row's own layer, or every ticked layer where the row is ticked among others (they take
the one number; a drag or a held key is one undo step); the slider at the pane's foot sets the ticked layers,
else all) · `layer.sheetOutline` ("Show only the outline of this layer’s sheet", no key: the active layer's
sheet, or the ticked layers' sheets, keeps only its striped edge and its name tag; again brings the see-through
sheet back; `Layer.outlineOnly`, §4.9) · `layer.sheetsSeeThrough` ("Make every
sheet see-through": the way back in one step).
The ticked layers, for doing one thing to several (the boxes of the layers pane: a box, a Cmd- or Ctrl-click on
a row, a Shift-click for a run, the box above the list for all or none; in the list Space, Shift+arrows, Mod+A,
and Escape to untick; in the 3D view a Cmd- or Ctrl-click on a layer's name on the stage. The set is the pane's
own, `src/ui/layers/ticks.ts`: not saved in the file, not part of undo, and ticking changes nothing of the
drawing: in the 3D view a ticked layer's name wears a tick): `layer.tick` (the active layer) · `layer.tickAll` ·
`layer.tickNone` · `layer.showOnlyTicked` Alt+S (hides every other layer and shows the ticked ones; again, or
`layer.showAll`, gives back what was visible before: one mechanism with `layer.solo`, and like it no undo step; a
layer added meanwhile shows beside them and ends nothing) ·
`layer.showTicked` Alt+Shift+A · `layer.hideTicked` Alt+H · `layer.lockTicked` Alt+K (locks them, or unlocks
them when all are locked) · `layer.merge` Alt+Shift+M (two ticked layers or more become one: every shape moves,
where it stands, to the topmost of them, which keeps its name; one undo step; refused, with the reason, while
one of them is locked) · `layer.deleteTicked` Alt+Backspace, Alt+Delete (one undo step; never the last layer;
when the active layer goes with them, work carries on with its neighbour that stays, as after `layer.delete`).

**View** `view.fit` 1 · `view.2d` 2 · `view.3d` 3 · `view.toggleMode` \` · `view.top` 4 · `view.front` 5 ·
`view.side` 6 · `view.iso` 7 · `view.fitSelection` F · `view.zoomIn` =, Shift+=, Mod+=, Shift+Mod+= ·
`view.zoomOut` -, Mod+-, Shift+Mod+- · `view.zoomReset` Mod+0, 0, Shift+Mod+0 (zoom to 100%) ·
`view.pan.left|right|up|down` arrows when no shape is selected, or where a run is watched in the simple UI ·
`view.panPressed.left|right|up|down` arrows · `view.panPressed.shift` Shift+arrows (in the simple UI where a run
is watched, with a shape selected: the view moves one step and the shape stays, with Shift nothing moves; hidden,
and heard before `edit.nudge.*` and `edit.nudgeBig.*`, whose keys rest there) ·
`view.orbit.left|right|up|down` Alt+Shift+arrows ·
`view.projection` Shift+O · `view.grid` G · `view.snap` Shift+G · `view.sheets` Alt+U (the layer sheets on and
off; in the flat view, which draws no sheet, it says the new state in one sentence) · `view.shadows` Shift+W (off by
default) · `view.labels` Shift+B (labels face the camera, or lie flat) · `view.names` Alt+N (readable names:
a name smaller than 11 pixels is drawn once more at 11; this browser's switch, on at first) · `view.gizmo` W ·
`view.ui` Mod+\ ("Hide or show the panels and bars") · `view.shell.lean` ("Change to simple UI") ·
`view.shell.full` ("Change to advanced UI": the two switch between the advanced UI and the simple one and have no
key; each runs only while the other is in use, neither in a tutorial; the choice is this browser's, kept as
`superglass.shell`; the switch never waits for the simple UI's two lines, which `src/App.tsx` asks of their door) · `view.shell.more` ("More of this place": the simple UI's own, registered only while that interface is in use and forgotten at the switch back, by `src/ui/lean/leanCommands.ts`; no key; it opens the list "More" at the end of the place line with its first row lit, and cannot run while that line is away) · `view.shell.bars` ("Use the advanced bars here": the simple UI's own, as the next two; the open place's advanced bars on and off; ticked while on) · `view.shell.keepSide` ("Keep the side panel open here": the open place keeps the page that stands at its right, any but the chat, and lets it go; ticked while that page is kept) · `view.shell.keepUnder` ("Keep the panel under the drawing open here": the same for the open place's panel, while it is on the screen) · `view.shell.letters` ("Typed letters run shortcuts": in the simple UI a letter typed on the drawing opens the list of shapes with that letter in its field, by one branch of the registry's own key listener; this command gives the letters back to their shortcuts, and run again to the list; ticked while the shortcuts have them, and kept in this browser; while a typed letter starts a name, the menus, the tips and key caps of buttons, the list of commands and the sheet of keys show no single letter as a shortcut, only the other key of a command where it has one, by one answer of the registry, `chordRuns`, which the key listener reads too, and they show the letters again the moment this command gives them back) · `view.panel.side` Alt+\ ("Show side panel": hides the
side panel while a person sees it and brings it back as it was otherwise, §4.16; not while presenting) ·
`view.panel.side.fromField` Alt+Mod+\ (hidden: the same from inside a text field) · `view.panel.layers` Alt+X ·
`view.panel.inspector` Alt+C (each shows its panel and, pressed again, hides it; in the simple UI one page
stands at the right at a time, so each key puts its page in the other's place) · `view.theme` · `view.background.<presetId>` · `view.background.custom` ("Choose a
canvas colour…") · `view.background.gradient` ("Add a gradient to the canvas"; it reads "Remove the gradient from the canvas" while the canvas has one, and waits while a look of the drawing colours the canvas) · `view.background.picture` ("Choose a canvas picture…": a file chooser for one picture) · `view.canvas` ("More canvas properties…": the Design tab) · `view.startView` ("Set this
view as the start view") · `view.startView.clear` ("Remove the start view"; each for the diagram on the stage: inside
a shape, that shape's own, §4.27) · `view.startView.slowTurn` ("Open with a slow turn": a switch with a tick on the start view of the drawing) · `stage.menu` Alt+Shift+Enter, Shift+F10 ("Open the right-click menu": for what is selected, or for the canvas
when nothing is) · `view.fullScreen` Alt+Enter ("Full screen": the app on the browser's whole screen with
everything where it is; again leaves) · `view.buildOnly` Shift+Mod+\ ("Distraction-free build": most of the
windows away; again brings them back. Full screen runs in both interfaces, the distraction-free build in AI
factory alone, greyed in Basic; neither has its key in Basic, and both are greyed while presenting, §4.28) ·
`view.saveView` Alt+Shift+S · `view.saved.<n>` Alt+1…9 · `theme.<themeId>` for every icon set ("Icon
set: Pictograms") · `theme.next` Shift+T (step through the icon sets) · `view.reveal` (lower layers
appear as you zoom in, §4.9) · `view.showOnlySelection` Alt+Q · `view.showAll` Alt+Shift+Q (§4.17)

**Flow** (the data flow of the Basic interface, §4.5: in AI factory the first six are disabled, and Space, Shift+P,
E, . and , are the playback keys of **Factory**) `flow.toggle` Space · `flow.stop` Shift+P · `flow.burst` E ·
`flow.faster` . · `flow.slower` , · `flow.counters` Shift+N · `flow.liveFeed` (runs in both interfaces: in
AI factory it turns the feed on and off, §4.5)

**Factory** (the AI factory interface, §4.20. All but presenting and the commands that choose
the interface or the view are enabled only in AI factory and have their chords only there: in Basic the
registry holds them without chords, `boundHere` in `src/commands/defs/factory.ts`, so that they take no key
of Basic) `factory.interface.basic` Shift+0 · `factory.interface.factory` ·
`factory.view.build|story|simulate|observe` Shift+1, Shift+2, Shift+3, Shift+4 (from Basic they lead to AI
factory as well) · `factory.view.bottleneck` Alt+Shift+5 · `factory.view.movie` · `factory.view.phases`
(the fifth, sixth and seventh views, Bottleneck, Movie and Phases; the last two have no chord; from Basic as the
four) · `factory.panel` Shift+J (the open view's own tab of the side
panel; again goes back to Design) · `factory.dock` Y (the dock under the stage) · `factory.present` Shift+5
(presents on a bare stage, in every view and in Basic; again stops. `src/commands/present.ts` holds the one way in,
`startPresenting()`, and the one answer to presenting being over: whatever ends it only sets `useUI.presenting` to
false) · `factory.present.spotlight` ("Spotlight while presenting": a switch with no key, kept in this browser,
in both interfaces and filed under View in Basic; for a run in steps and a run in time alike, and in Basic for what
the saved view in hand shows whole, §4.20) · `factory.lens.next` 9 (the next lens: what the shapes show
and what is lit; a lens that needs a run is passed over while no run is on the stage) ·
`factory.lens.none|setup|by|memory|unattended|record|people|waiting|load|cost|time|outcomes|teams` (the thirteen
lenses, one list for every view; each view remembers its own) · `factory.waits` Alt+W (what work waits for:
shows or hides the
signs a run draws on the stage; this browser's switch) · `factory.waits.next` Alt+G (goes to what holds work up at
the playhead's moment, the bottleneck first; again the next) · `factory.waits.previous` (the one before) ·
`factory.stream` (plays the whole stream: opens Bottleneck with the load at its start; greyed while the
scenario in hand has no load) ·
`run.toggle` Space · `run.restart` Shift+P · `run.stepForward` ' · `run.stepForward.page` PageDown (hidden: the same
while nothing is selected) · `run.stepBack` ; · `run.stepBack.page` PageUp (hidden, likewise) · `run.faster` . ·
`run.slower` , · `run.sendOne` E · `run.follow` 8 · `run.compare` Shift+M · `run.again` · `run.keep` · `run.save` ·
`run.luck.worst` · `run.luck.typical` · `run.luck.best` · `run.luck.own` (which of the forty lucks of Simulate's
count is on the stage: the worst, the typical one, the best, the scenario's own) · `run.open` (opens a recorded run:
a trace file from a real system, read in this browser and shown in Observe) · `scenario.pick` \ · `scenario.next`
Shift+' · `scenario.previous` Shift+; · `scenario.new` · `scenario.fromHere` Shift+7 (a scenario from what is here:
told along the selected shapes, or the path the followed piece of work took, as steps) · `scenario.new.day` ·
`scenario.new.week` (a copy of the scenario in hand with a load: its sources send work for a working day, for a
working week) · `scenario.duplicate` · `scenario.rename` · `scenario.delete`

The commands that are heard first while presenting (the keys of a clicker, and Escape to end it) are a block
of their own at the head of `commandDefs()` (`src/commands/defs/index.ts`), before the tools, so that they are heard
first (Rules, below). They are hidden, and they are
`presentCommands()` of `src/commands/present.ts`: `factory.present.end` Escape ("Stop presenting": before Escape
does anything else, the key goes back out of the diagram inside a shape, one level a press, and ends presenting on
the top diagram; run any other way it ends presenting) · `run.stepForward.present` → ↓ Enter PageDown ·
`run.stepBack.present` ← ↑ Backspace PageUp · `run.restart.present` Home (these three run only while presenting,
whatever is selected, once for each press).

The commands a view of the AI factory interface adds for itself come in through `registerViewCommands`
(`src/commands/defs/factory.ts`) and are not in this list. They are named `<view>.<verb>` (five of the seven
views have such a list: `build`, `story`, `simulate`, `observe` and `bottleneck`), are enabled only while that
view is open, and have
no chords but the six of `VIEW_CHORDS`: Shift+6, Shift+8, Shift+9, Shift+Y, Shift+Z and Shift+Q, which each
of the seven views may use, since one view is open at a time. A list with a command on any other chord is refused
whole, and so is a list for a view that was added (§4.21): such a view has no commands of its own. Each of the five
keeps its list in the `commands.ts` beside it (`src/ui/factory/<view>/commands.ts`, which exports
`<view>Commands()`), and the registry is the list of them: 134 (Build 23, Story 25, Simulate 33,
Observe 29, Bottleneck 24). In the running app `window.__app.allCommands()` has them with the rest, each
under its view's prefix, and the cheat sheet lists the open view's.

Those six and the two shared chords beside them are **one grammar for the keys**: each of the eight means the
same in every view (a view's `commands.ts` names the command that it puts on each of the six).

| Chord | In every view it means | Whose |
|---|---|---|
| Shift+5 | Present | shared: `factory.present` |
| Shift+6 | Add one of what this view makes | the view's |
| Shift+7 | Make a scenario from what is here | shared: `scenario.fromHere` |
| Shift+8 | Previous in this view's list | the view's |
| Shift+9 | Next in this view's list | the view's |
| Shift+Y | Go to the next thing that needs a look | the view's |
| Shift+Z | Do what is offered here | the view's |
| Shift+Q | Edit what is here | the view's |

The cheat sheet (`src/commands/cheatsheet/model.ts`) opens, in AI factory, on a band of its own: Factory, which
ends with these eight chords, and the open view's own commands after it (`SheetSection.band`), above the other
groups. What the filter finds is one run of sections with no band, and so is Basic's sheet.

**Phases** (§4.17, §4.30) the nineteen commands `phase.start`, `phase.next`, `phase.back`, `phase.everything`,
`phase.add`, `phase.comesIn`, `phase.leaves`, `phase.always`, `phase.takeBack`, `phase.same`, `phase.rename`, `phase.earlier`, `phase.later`,
`phase.remove`, `phase.window`, `phase.windowHide`, `phase.windowMove`, `phase.windowHome`, `phase.chipCorner`: group Factory, no
key, in both interfaces. `phase.comesIn`, `phase.leaves` and `phase.always` run
in every view; outside the view the first two open the right bar on the field's row (`keyboardOnMark` of
src/ui/phases/actions.ts).

**File** `file.new` Alt+Mod+N · `file.open` Mod+O · `file.save` Mod+S · `file.saveAs` Shift+Mod+S ·
`file.reopenPrevious` Alt+Mod+Z (the diagram that was open before the last New, Open or example) ·
`file.recent.1…9` · `file.examples` Alt+Mod+O · `file.export` Mod+E · `file.embed` (no chord: the Export
dialog opened on its row Embed in HTML) · `file.export.<format>` (png has
Shift+Mod+E) · `file.copyImage` Alt+Shift+C · `file.copyImage.selection` Alt+Shift+Mod+C (the selected shapes
alone, with the connectors between them) · `file.rename` · `file.downloadSetAside` (a copy this browser
kept and could not open at all) · `file.downloadAsFound` (the diagram as it was before the repairs: enabled
while the diagram on the stage was restored from the browser with repairs) · `file.repairs` (the list of what
was repaired) · `extend.manage` (File, Extensions: what the app is made of and what was added) ·
`extend.addFile` (an extension from a file; both are in Basic as in AI factory) ·
`file.patterns`, “Start from a pattern…” (no chord): opens the Examples dialog with its tab Patterns in front.

**Diagrams** (group 'View'; titled as the menus word them; "explode" and "collapse", the words of §4.10,
find these in the palette too) `diagram.open` Mod+Enter ("Open the diagram inside": explodes the selected
shape, creating its diagram the first time) · `diagram.close` Shift+Mod+Enter ("Back to the diagram above";
and Esc when there is nothing else to cancel) · `diagram.root` ("Back to the top") · `diagram.rename` ("Rename
this diagram": enabled inside a diagram, sets `useUI.renamingDiagram`) · `diagram.create` ("Create a diagram
inside") · `diagram.remove` ("Remove the diagram inside") · `diagram.applySimilar.type|shape|text|colour`
("Use this diagram for everything of the same type", and so on) · `diagram.wrap` ("Wrap the selection in
a new shape": with two shapes or more selected, a dialog asks what the new shape is, its name and, for shapes
of several layers, the layer it stands on; the selection becomes the diagram inside it) · `diagram.unwrap`
("Unwrap this shape": with one shape selected that has a diagram inside with something in it, that
diagram comes back onto this diagram and the shape goes, in one undo step, with no dialog) · `view.dive` Shift+V
(fade layers as you zoom through them, §4.9)

**Layer focus** `layer.focus` Shift+F (focus the ticked layers, or the active one when none is ticked; again turns
focus off) · `layer.focusToggle` Shift+Mod+F (add or remove the active layer from the focus set)

**Agent** (§4.16) `agent.chat` J, Mod+J (open the side panel's Agent tab with the cursor in the message box;
again goes back to Design) · `agent.chat.fromField` Mod+J (hidden: the same from inside a text field) ·
`agent.stop` (stop the agent that is working) · `agent.newChat` · `agent.chooseAgent`, `agent.chooseModel`,
`agent.chooseEffort` (no keys: each opens the Agent tab on one of the three selects of the chat's header, its
list showing; docs/agent.md, "Choosing the agent, the model and the effort") · `agent.chooseFolder` (no keys:
opens the Agent tab on the field of the folder the agent is started in, its text selected; docs/agent.md, "The
folder the agent works in") · `agent.addFiles` ("Add files to the message…", no keys: opens the browser's file
chooser, and each chosen file that the server finds in the chat's folder waits above the message box)

**Help** `help.palette` Mod+K, / · `help.palette.fromField` Mod+K (hidden: the same from inside a text field) ·
`help.shortcuts` Shift+/ · `help.singleKeys` ("Use single-key shortcuts", a switch) · `help.tutorials` Alt+Mod+/, F1 ·
`help.learnView` Alt+Shift+Mod+/, Shift+F1 · `help.tutorial.<tutorialId>` · `help.askAboutTutorial` ("Ask the agent about this
tutorial", no key; listed while a tutorial is in hand, §4.22) · `focus.next` Alt+Mod+., F6 ·
`focus.previous` Alt+Mod+,, Shift+F6 (move the keyboard to the next / previous part of the window, also from inside a text
field; the parts, in order: the stage, the menu bar, in the simple UI the place line, the tools and shapes, the
bars on the stage, in AI factory the dock while it is open and the open view's own tab while it shows, the layers,
the properties,
the agent chat, the status bar) · `focus.layers` · `focus.properties` · `focus.stage` · `help.menuBar` F10,
Alt+/ (open the menu bar) · `help.messages` (show recent messages). Chrome registers the last two. The
palette reads ’ and ' as one character and finds a title of several words that is typed as one: "autoscaling" is
AWS Auto Scaling (`src/commands/fuzzy.ts`); in Basic it lists no command that is a
view's own, and the commands every view shares are found there greyed, saying whose they are
(`src/commands/palette/model.ts`). A row that cannot run says on the row what it waits for, in place of what
it would do; the line under the list says both, what the command does and then what it waits for (`aboutRow`
in the same file), since a person who looks a command up wants to know what it is.

**A renamed command is still found by the title it had.** `OLD_TITLES` of `src/commands/oldTitles.ts` is the
one table of the titles commands had before they were renamed. The list of commands reads it through
`oldTitlesOf`, in `src/commands/palette/order.ts` alone: where it gathers what a command is found by (`foundBy`,
for `searchRows` of `src/commands/palette/model.ts`) and where it asks whether what was typed is a title
whole (`asksToTakeAway`), so no
old title is written into a command's keywords. **The rule a maintainer keeps: a command that is renamed
gains a row there in the same change, and its title of today is written once**: in its definition, or in a
constant of its area's words file that the definition reads (`src/ui/factory/whatIfWords.ts`, `shellWords.ts`,
`src/ui/factory/observe/lookWords.ts`). `src/commands/oldTitles.test.ts` types every old title into the list,
holds that no old title is a command's title today but "Focus on this layer", which is `layer.solo`'s, and
that one test file at the most, its area's own,
spells a renamed title: every other test reads the title from where the app reads it.

Rules: one-shot commands must not fire on key auto-repeat (`repeat: true` only for nudge / pan / orbit / zoom /
spread, for stepping through a scenario with ' and ; and, of the views' own commands, for stepping through
Observe's lists: `observe.problem.next` on Shift+Y and `observe.work.previous|next` on Shift+8 and Shift+9).
Single-key shortcuts never fire while typing in a field. Off a Mac a key pressed with AltGr is typing: in a text
field it runs no command and nothing cancels it (`typedWithAltGr` in the registry, asked by the hotkeys and by the
kit's `isAppChord` and `isCommandChord`). On the drawing such a press is first Ctrl+Alt with the key at its place (a
letter, a digit, period, comma or slash) where a command stands on that chord, and is else read by its character
(`ctrlAltAtPlace` in the registry). Windows reports the Ctrl and Alt left of the space bar as AltGr where the two
type a character, so read by the character alone Ctrl+Alt+N could not be pressed on a Polish or Czech keyboard.
Alt+← and Alt+→ in a text field are
cancelled off a Mac (`src/commands/staysOnPage.ts`), so the browser does not leave the page; on a Mac they move the
caret by a word. Avoid chords that a browser or the system keeps (⌘N, ⌘T, ⌘W, ⌘L, ⌘R, ⌘Q
and friends): `src/commands/browserKeys.ts` lists them for a Mac and for Windows and Linux, and
`src/commands/defs/platformKeys.test.ts` fails when a command stands on one. When several commands share a chord, the first registered one that is enabled wins.

The hotkey dispatcher (`installHotkeys` in the registry) also holds to these:

- A focused control (button, slider, menu item…) keeps Tab, Enter, Space, the arrows, Home, End, the Page keys,
  Backspace and Delete for itself, unless Mod or Alt is held. Space, which plays everywhere else, stays with a
  control only where the keyboard reached it: after a press of the pointer it plays and presses nothing. A list
  whose rows have no use for Space hands it on (`spaceGoesOn`), and it plays from there too. The time line of the
  run bar and the time ruler over the list of work in Observe hand it on as well.
- `help.singleKeys` turns the shortcuts that are a single character off (V, R, 3, /, Shift+L…) and is
  remembered in this browser; chords with Mod, Alt or Ctrl and the named keys work either way.
  `singleKeysEnabled()` / `setSingleKeysEnabled(on)`; `isSingleKey(chord)` is exported for whatever lists chords
  itself (the cheat sheet, the palette's key caps), so that it shows only those that work.
- **Holds.** `holdInput(reason)` (the graphics are gone, §4.1) makes every command outside the File, Help and
  Agent groups unavailable everywhere: keyboard, palette, menus and buttons (`isHeldBack(cmd)`,
  `isEnabled(cmd)`). A swap of diagrams (`useUI.diagramTransition`, §4.10) stops key presses only, and not
  those of a command in the same three groups (Mod+S, Mod+K, / and J still run) or of one marked `duringSwap`
  (for the playback of a scenario: such a command moves the playhead and edits nothing): a command run by id
  during it still runs. `inputHeld()` is true in both cases.
- A word that is being typed while one diagram is swapped for another is dropped: once a key of it was
  swallowed for the swap, the keys that follow without a pause (`TYPING_PAUSE_MS`, 400 ms) are swallowed too,
  so the end of a name does not run as shortcuts on the diagram that has just arrived. A key whose command
  runs during a swap (J, /, Shift+/) is the exception: it runs in the middle of such a word too.
- Escape is the one key a swap of diagrams does not lose: pressed while `useUI.diagramTransition` is set it is
  kept (one at most) and runs when the swap is over, on the diagram that has arrived. Escape twice in a hurry
  goes up two levels; Escape straight after opening a diagram comes back out.
- Keyboard layouts: chords are written for a US keyboard, but a key press is read by the character it types
  wherever the keyboard has that character, else by the key's position. With a layout that does not type Latin
  letters every key goes by its position; which kind is in use is learnt from the letter keys as they are
  pressed and remembered in this browser (`localStorage` `superglass.keyboardLayout`). In AI factory the top row
  with Shift is the factory's also when no command on the key can run right now: a key of the digit row can
  be read two ways, and `installViewChords` (`src/commands/defs/factory.ts`, ahead of the dispatcher) takes
  it before it is read the other way, so that the press runs no other command, as the key of any greyed
  command, and says why where the command on the chord gives a reason.
  Shift+9 pressed while there is nothing to step to is not the plain 9, and where the keyboard types the
  digit itself with Shift held the camera's digits are not run.

---

## 7. What tests share

Section 3's row "what tests share" lists the helpers
that are no test themselves. A module's own testkit is not in that row (a `testkit.ts`, `*.testkit.ts` or
`fixtures.ts`, and a `testing.ts` or `testing/` that the row does not name): it lies beside that module's code.
Three of the row's helpers are rules:

- **A bound of time is held of the quickest of several runs** (`quickestOf(runs, work)` of
  `src/testing/time.ts`; `quickestAndLast` where the test also needs what the work answered). A machine that is
  busy with other work makes a run slower and never faster, so the least is what the code can do; the head of
  the file says how many runs. The helper refuses work that answers a promise, and a clock that stands still
  under fake timers.
- **A rule of a style sheet is read through one reader** (`src/styles/testing/sheet.ts`): it reads the text of
  the sheets and lays nothing out, for the tests that hold a rule by what a sheet says (the edge of a floating
  thing, the tutorials' ring, the line round the tutorial's card). What a page paints is measured in the
  running app.
- **A test that reads every command of the app** registers them through `registerEveryCommand` of
  `src/commands/defs/everyCommand.ts`: the app's own commands, then the five views' own as the views register
  them; `defs/standIns.ts` stands in for persistence, export and the stage's interaction meanwhile (section 3,
  commands).
