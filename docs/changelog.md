# Changelog

## Unreleased

- `superglass check` and the tool `check_diagram` end in something you can do. Small names come with the
  size of a picture in which they can be read, where there is one. A long label of a connector is cut at
  40 letters, as the name of a shape is. For a loop in a file with many diagrams you are told which
  diagram to check alone.
- A picture cuts no name at its edge: the names and amounts beside the outer bars of a Sankey are whole,
  and so are names that stand up in 3D. `--height auto` leaves no empty bands above and below a 3D
  picture, so most of these pictures come out at another height than before.
- When you drag a bar of a Sankey, only that bar moves past others, and its neighbours keep their order.
  A bar that you drop where its column has no room goes back.
- A 3D picture of some of the shapes says when the title of their zone is hidden in it, and names the
  option that shows it, where there is one.
- Drawings with very long names and files with many diagrams are checked and arranged much faster: 60
  shapes with names of 10,000 letters are laid out in about four seconds, where it took fifteen, and
  their connectors are tidied in about six. Such a drawing keeps the first order that the layout finds.
- In 3D the name beside a bar of a Sankey makes room for the toolbar while the bar is selected, and goes
  back to its place after that.
- The page of one diagram that `superglass embed -o` writes is laid out as wide as the phone that shows
  it. Before, a phone laid it out for a wide screen and made it small.
- When a zone grows over a shape that you did not put in it, the answer names the shape and the operation
  that takes it out. A layout in the same batch sets the shape out beside the zone. Taking a zone out of
  a zone now takes along what stands in it.
- Labels of connectors keep off each other. The check names two labels that overlap and the change that
  parts them, and `fix` no longer moves one label onto another. In a file that you open, labels also keep
  clear of other lines and arrowheads where there is room. For a connector on the edge of a shape the
  check also tries bend points and a small move of the shape, and it names only a way that brings no new
  problem.
- In 3D more zones show their title, nearer to their own zone and beside its shapes, and the bars of a
  Sankey have their amounts with their names, under or after them, where there is room.
- Under a picture with letters that are too small, one step is named for names of shapes, titles of zones,
  names of layers and words of connectors together: a size at which all can be read, or a view with its
  size. The step leaves your drawing as it is wherever a larger picture is enough, and a layer is offered
  only where there are several. An export takes several shapes in one option, as in
  `--option "shapes=a,b"`.
- In the list of commands a shape of your drawing is found when one letter of its name is missing,
  doubled, swapped or wrong, in words of five letters or more: `invntory` finds Inventory.
- The online viewer that shows a diagram on your web page is up to date with this version. Pages that
  you have already published go on working, and you change nothing in them. On those pages newer shapes
  now show their icons, `--play auto` and `--screen` do what they say, a click anywhere on a shape that
  holds a diagram goes inside, and in 3D some names stand in other places, clear of the bar of buttons
  where there is room. A low frame shows a short line on how to turn the diagram, and the rest stands
  behind the question mark. A diagram with the hand-drawn shapes has handwritten names. If the security
  policy of your page names the viewer script by its hash, put in the new hash: the browser console
  prints it.
- Connectors are easier to follow after a layout and in a file that you open. Two connectors that look
  like one line with an arrow at each end are led apart, a connector keeps off the edge of a shape that it
  does not join and stays off it when you tidy, and in an opened file the words on connectors move off the
  shapes. Where no free way is found, the check names the connector and says what to do.
- When you arrange some of the shapes, they stay near where they stood and in view, with few new
  crossings, keep at least 24 units from the shapes that stay, and stay whole in their zone. Where the
  zone is too small, you are told a size that is enough. Selected bars of a Sankey stay as they are. A
  connector that then runs through a shape is named with that shape. Where there is no room for those 24
  units, you are told which two shapes stand close. Where more connectors cross than before, you are
  told both numbers, and the same for what is left to fix on the other connectors.
- What is said under a picture is what you see in it. It counts the names that are too small to read and
  gives a size that works. From a low camera it names a better view. The command line says it of flat
  pictures too, and names three of those shapes. A picture of a large drawing has every name at its full
  strength.
- In 3D the title of a zone keeps clear of names, shapes and layer sheets that are not its own. The eye
  of a layer stands at the name of the layer while the phases are shown.
- You can type a name with hyphens between its words: `load-balancer` finds Load balancer in the list of
  commands, in the shape list of the simple UI and among the shapes of your drawing. `mail` finds Email
  first, `hub` finds GitHub and `lab` finds GitLab. The Library and the catalogue search also put GitHub
  and GitLab first for these two.
- A long name that is cut in a message no longer ends in half an emoji.
- While a large drawing is arranged or tidied you can go on moving the view. A line says how many shapes
  are being arranged until that is done. Stop, Esc or Undo ends it, and so does opening another drawing:
  the app then says so. Arrange the shapes also tidies the connectors of a drawing whose shapes stand
  well already, where that makes it clearer.
- A layout and Tidy the connectors lead apart two connectors that look like one, curved ones too, and they
  stay apart when you tidy again. A drawing of more than 60 connectors comes out with about a third
  fewer crossings. The check names two connectors that run along one line, each its own way. An
  operation that the check names to straighten a connector was tried on the drawing first. A label that
  lies on a shape is named once, with a place where it fits.
- Small pictures show every connector whole, and a connector reaches its shape where a flat picture puts
  the name beside it. When no name in a picture can be read, one sentence says so and gives a size that
  works. A picture of one layer shows the whole name of the layer.
- A Mermaid, DOT, PlantUML, D2 or Markdown file opens with its shapes arranged: no shape covers a name,
  and about half as many connectors cross. A file of 80 shapes and 100 connectors takes about a second.
  A very large or tangled drawing keeps its first layout, with room for its names.
- A layout by an agent or on the command line leaves fewer crossings, close to what Arrange the shapes
  in the app leaves. Tidy the connectors gives arrowheads room, keeps connectors between layers straight
  and leaves a clean drawing as it is. Arranging some shapes looks for room in both directions, so rows
  keep their order.
- In 3D the title of a zone keeps off the shapes outside it. The check tells names that something covers
  from names that are too small, and the larger size it gives is one at which the small ones can be
  read. A picture from any camera says when the words on its connectors are too small.
- In five of the examples, arrows that ended on the line of another arrow now have a place of their own.
- A new pack, Business apps, has a general shape for each kind of app where a company keeps its data:
  CRM, ERP system, help desk, accounting, HR, marketing, online shop, web analytics, spreadsheet, data
  connector and adverts. Nineteen products are there by name, such as Salesforce, HubSpot, Zendesk,
  ServiceNow, SAP, Stripe, Shopify and Google Sheets. Data platforms has Snowflake. The example "From
  business apps to a warehouse" shows some of them at work.
- In 3D a shape can be pressed by its name: a click on the name selects the shape, a double click opens
  its options, also where a handle has come up beside the name, the right button opens its menu and a
  drag moves it. A connector or a loop that you let go on a name ends at its shape, and the shape lights
  up first. A name that has moved aside leaves the press to the shape under it. The same holds in the
  flat view for a name that stands beside its shape. In 3D the name beside a bar of a Sankey keeps its
  side when you drag another bar.
- The list of commands finds a shape in Basic by the words that the page of its pack lists, such as
  "excel" for Spreadsheet and "payroll" for HR system. A row that has the word you typed stands above rows
  that only have its letters: "ads" is Ads account. A shape with your word in its name stands above one
  that only mentions it, in the Library and the catalogue search too: "payments" is Payments and billing.
  More everyday words find the business apps, such as "email marketing" and "procurement". The Library
  finds a name typed with a space in it, such as "sales force". The list of commands, the Library and Find
  also find a name of several words that is typed as one, such as "autoscaling" for AWS Auto Scaling.
- A picture in 3D places the names of its shapes for its own frame, so more of them can be read. What
  the app says about names that are hidden or too small agrees with the picture, and counts names that
  face the camera as well. Arranging some shapes puts none of them over the name of another.
- Large drawings are made faster: a batch of 3,000 shapes and 3,000 connectors takes about a second. The
  tools for agents answer a batch of more than 200 operations in short: how many of each kind, the new
  ids as ranges, what went with removed shapes and layers, and the warnings.
- A check that stops because a drawing is too large or too crowded says what it looked for, what it did
  not, and what to do next. A command that an answer suggests carries the `--dir` or `--server` that you
  typed, so you can run it as it stands. `superglass new --replace` counts equal explanations and stories
  one by one.
- Undo of Tidy the connectors, Arrange the shapes, Fix lines and layers or Arrange in lanes by team also
  takes away what the app said about that step. In 3D, Rename opens its text box where the name is shown.
- In 3D, a name that the next shape hides now shows on a small plate at its own shape, in the app and in
  pictures. So does a name that its own shape hides when you look from behind. Such a plate keeps off
  other shapes and off the words on connectors where it can, and a small line leads to its shape where it
  stands further out. A name that finds no room is left out, and the check names it. In a very large
  drawing the check leaves out its notes on what is hard to read, and says so.
- Arrange the shapes takes about half as long on a drawing of 50 shapes, and Tidy the connectors on one
  of a hundred. A layout is quicker too, and the drawing comes out the same. When a new drawing takes
  the place of another (`superglass new --replace`, `create_diagram`), the answer says how many stories
  and explanations of the earlier one it leaves out. Undo brings them back.
- An export says when a camera, a view or a framing changed nothing in the file, such as `--camera`
  beside a PowerPoint deck, and which option puts a picture of the view there. One picture of several
  diagrams with `--camera clearest` says from where each is seen. A flat picture with its layers laid
  apart says when the words on its connectors are too small to read. With several diagrams in one call,
  the answer says which file an option changed nothing in. `camera` is another name for the option
  `view`, and beside the flat view the answer says that the picture is in 3D. A projection beside the
  flat view is named too, and so are the options of a picture beside a JSON, YAML or Markdown file.
  `export_diagram` hands on every note of an export, as the command prints it.
- Arrange the shapes and `layout` try several orders of the shapes, and now compare them once the
  connectors are done. `layout` also tidies the connectors as Arrange the shapes does: in many drawings
  far fewer of them cross. All of them, and Tidy the connectors, join two shapes that face each other by
  one straight line where they can, and lead the other connectors round it. Two connectors are led apart
  where one would be taken for the other: none ends in the words of another or at the place where
  another starts, wherever another way is found.
- A name with quotation marks in it stays between its own marks in messages, hints and tutorials.
- `layout` takes wider gaps in a diagram of several layers where shapes or names would hide each other in
  3D, and its answer has them as `spacing`. Arrange the shapes in the app does the same. `layout` and
  `fix` slide the label of a connector to a free place on its line, and move two labels apart that read
  as one. A picture says when the words on its connectors, and in 3D the names of its shapes, are too
  small to read, and what makes them large enough.
- The check looks at the 3D view too: it names a shape that is more than half behind another, and names
  and words that something hides or crosses. It also names a label that nearly touches something, and
  says where on its line to move it. `--camera clearest` takes a picture from where the least is hidden,
  and the answer says how to keep that view. A picture from very low says that names are not judged from
  there. In the flat view it finds a name that another shape covers, and two connectors that are taken
  for one, and gives an operation that cures it where it finds one.
- Leave the layer names out of a 3D picture and keep the layer sheets: `--option layerNames=false`. Or
  make the names larger: `"layerFontSize": 28` in `setSettings`, or "Text size on layer names" in
  Settings. In a picture of the whole diagram the names keep off shapes and lines. `superglass embed
  --names off` hides them in a page. An export says when an option changed nothing.
- Agents find their way in the skill faster: the long reference is 14 short pages, and `reference.md` says
  which page has each operation, command and tool. MCP clients can read each page as a resource.
  `big-job.md` says how to take a 3D picture that reads well. A legend is as large as the names in the
  drawing, and its words lie beside their colours in 3D. The catalogue says "no sign" for a picture that
  `style.markColor` cannot colour.
- A copy of a diagram can follow its original by itself. Tick "Keep it up to date by itself from now on"
  in the window of the copy, or send `"live": true` with `insertDiagram` or `updateFromOriginal`. A few
  seconds after the original changes the copy has the change, and one Undo takes it back. A copy that you
  changed is left alone, and the check says why.
- With the layers laid apart in the flat view, each connector between two layers has a line of its own and
  goes round the shapes between. You can bend it there by hand, and the 3D view stays as it is. Team
  lanes, the legend, "Fix lines and layers" and reversing connectors work there too. A picture leaves room
  for the name of the diagram under a shape that links to one.
- A legend can show what a line, a badge or a shape stands for: `addLegend` takes `rows`, each with your
  words. `superglass new --from-ops <folder>` makes a diagram before those that hold a copy of it. An
  operation with a field at the wrong place in a list is told the right one. With nothing selected, the
  section Factory has the switch "Only explains", for a drawing that is not run.
- The words of a diagram are drawn in the font of its brand, in 2D and in 3D, once the brand has a font
  file (`superglass brand font crumb KettleSans.ttf`). An SVG, a PDF and a page made with `embed` carry
  the letters that they use, and the answer says so. Where a letter is missing in the font, all words
  stand in the usual font and the app says why. A 3D model keeps the usual font.
- Replacing a brand with the look of a diagram names the pictures that would be lost, and writes nothing
  until you add `--force`. `superglass brand font` with `--bold` checks both files before it keeps the
  first. One change with very many heavy brands is refused, and the answer says where to split it. When a
  server does not answer, `superglass brand` gives up after a minute.
- An export of several diagrams goes on when you press Export twice, and says what it saved when its
  window closes. It takes only whole pictures, and only from the workspace that you chose them in. "Make a
  brand" names the brand that "Replace it" replaces and the pictures that go with it. A brand with heavy
  pictures opens faster.
- With the layers laid apart in the 2D view, the name of each layer stands left of its row: on the page,
  in pictures, SVG, PDF and slides, and in a saved page. While you hold a new shape there, the status bar
  names the layer that it lands on. An agent leaves the names out of a file with `"layerNames": false`.
- The check says when a part of a figure is so see-through that nobody sees it, and the outline says which
  part is seen through.
- Pictures with holes stand right in 3D: 117 outlines in the packs had a face missing or one too many.
- A new pack, Everyday things, has sixteen shapes for a business that people know from the street: a shop,
  a parcel, a van, a till and more. The rows of a legend stay together when a diagram is laid out.
- In 3D an arrowhead that its own shape hid now shows at the edge of that shape. A name under a picture
  faces you at every size when its shape says `"labelMode": "billboard"`. The check names two connector
  labels that read as one, and in 3D a line through a name, and says what to do about each.
- With "Lay the layers apart in the flat view" on, you can draw and edit in the 2D view: drag, nudge, size
  and bend. New shapes land on the layer you point at.
- A brand can keep its own font: `superglass brand font <id> <file.ttf>`, with `--bold` for the bold one.
  The app reads the file, says what is wrong where it cannot take it, and refuses a font that may not be
  put into files.
- Answers on the command line and over MCP say more exactly what happened. Two brands saved at once no
  longer replace each other, and a full disk is named. An SVG file says when only a part of it is in the
  shape, and why when nothing is.
- Put a copy of a diagram inside a shape by hand: right-click the shape, choose "Put a copy of a diagram
  here…" and pick one from the list. "Bring the copy up to date…" first shows what is new in the original.
  What you changed in the copy stays, unless you take the original. Each is one Undo step.
- `superglass start` writes the file that tells other commands its address only over a file that it wrote
  before, and never through a link.
- A field at the wrong place is named with its right one, such as `factory.facts`. `superglass start`
  makes no empty folders beside your diagrams, and `superglass stop` takes its note away. A story that
  cannot go on at a shape prints the operation that lets it. `setSettings` with `"explains": true` says
  that a drawing explains and is not run: nothing about running it is listed, and its stories still play.
- One command gives the same change to many diagrams: `superglass apply --all`, or `--to` with some ids.
  When you change a diagram that others hold a copy of, the answer names them and gives the line that
  brings the copies up to date, and `superglass check` says which copy is behind. `superglass explode town
  bread --from bakery` puts a diagram, or a file, inside a shape.
- `insertDiagram` can take the stories and decisions of a diagram along: `"with": ["stories",
  "decisions"]`. Each story is told inside the shape, and each decision is about the shapes of the copy.

## 0.14.0

- A part of a figure that you build can be see-through and can have rounded edges: `"opacity": 0.4` and
  `"bevel": 2` on a part, or on an SVG that you send as a part. An SVG that is see-through in places
  keeps that. Rounded edges cost corners, and the answer says when an edge got a smaller one or none.
- A web page with a live diagram is about 0.7 MB smaller. Its pictures and letters look the same.
- Choose a brand by hand: once your workspace keeps one, the settings of a diagram have a row "Brand", and
  the list of commands has each brand by its name. "Make a brand of this drawing" shows what it takes
  before it keeps it. A brand can have a logo: `superglass brand add crumb.json --logo logo.svg`, then
  "Brand: logo" under Insert, or `"artSvg": "brand:logo"` in an operation. PowerPoint slides use the font
  of the brand.
- Export several diagrams at once: File, Export as, "Several diagrams…" makes one web page with all of them
  live, a picture of each, or one picture with all of them.
- "Check the picture" in the list of commands lists what is hard to read in a diagram and takes you to
  each. "Fix lines and layers" mends what it can, and no shape moves.
- A picture, film or slides of a story can leave out the times, waits and costs that the app works out:
  `--option runNumbers=false` (`runNumbers` in the API and the tools). When a time stands only in a label,
  a run says so once and names the field that it reads.
- After an update that was cut off, only one of several updates that begin at once goes on.
- An agent connected by MCP works on several diagrams in one call: `check_diagram`, `apply_ops`,
  `screenshot_diagram`, `export_diagram` and `embed_diagram` take `ids`, a list or `"all"`. `everyLevel` adds
  the diagrams inside their shapes, and `offline` writes one page that opens with no internet.
- The package that starts the browser for pictures, `playwright-core`, comes with every install now. One line
  is left before the first picture, and `superglass doctor` gives it: `npx playwright-core install chromium`.
- A shape that you built from your own parts can say what it is. Send `parts` with a `concept`, or
  `"parts": "keep"` with a concept for a shape that is there; by hand, choose it in the row "It is a". It
  keeps its look, and runs, stories and reports go through it. The dotted lines that the app drew to it become
  arrows that carry work. Lines that you styled stay as they are.
- A copy of a diagram inside a shape remembers which diagram it was made from. When the original changes,
  the operation `updateFromOriginal` brings its copies up to date. Your own changes, places and colours
  stay. What was changed in both is named, and `"overwrite": true` takes the original there. A copy from
  before this version has no such note: put it in again with `replace`.
- With "Lay the layers apart in the flat view" on, a layout stands each shape right over its partner on the
  layer below, so the stack is straight in 3D and the flat view stays clear. "Arrange the shapes" does the
  same by hand. The switch is in the list of commands and in the settings of the diagram.
- `superglass check` notes names that another shape hides in 3D, and words that lie on an arrowhead.
- You can give several drawings one look. Colour one until it looks right, then type `superglass brand from
  <diagram> --as <name>`: it keeps the colours, lines, corners and background in your workspace and says
  what it took. `superglass new --brand <name>` makes a drawing in that look, and `"brand": "<name>"` in
  `setSettings` lays it on one that is there. `superglass brand` lists, shows, adds and removes brands. Over
  HTTP it is `/api/brands`, and agents have the tool `save_brand`.
- `--strict` on `superglass new` and `superglass apply` refuses a change that would leave a warning, and
  lists the warnings (`strict` over HTTP and in the agents' tools). `superglass new --dry-run` says what a
  new diagram would hold and makes no file.
- After a change, an answer names at most one good next step. A warning that is true of many shapes is said
  once, with how many there are.
- You can stand a logo up in 3D by hand. Drop its SVG on the drawing, right-click it and choose More, "Stand
  it up in 3D". It keeps its size, its colours and its holes. "Lay it flat" brings it back down.
- A logo that is drawn in lines stands up in 3D too: each line becomes a solid band of its width, in its own
  colour. A door or a window at the edge of a shape stays open. An agent that sends too many heavy figures at
  once is told which ones to send in another batch.
- `superglass screenshot --all --every-level --out pictures` takes a picture of every diagram and of every
  diagram inside its shapes, in one command: ten pictures took about 17 seconds in place of 73. `export` does
  the same. Each file is named after its diagram, one that fails does not stop the others, and the last line
  counts them. `--in` also takes the name of a level, and a picture made from a folder shows the names of
  linked diagrams.
- `superglass screenshot --all --every-level --sheet --out all.png` puts them all into one picture, 20 to a
  picture, each with its name and id under it. One that cannot be drawn keeps its place and says why.
  `POST /api/sheet` answers the same picture.
- `superglass screenshot --height auto` fits the height of a picture to its drawing and leaves room for the
  names under shapes.
- A drawing that you export into a folder with others never replaces a different drawing there. One that is
  there already is left as it is, so you can run the same export into your folder of copies again. If you stop
  an export, each file is whole: the new one, or the one you had.
- View, Notation changes the notation of the whole drawing: a C4 model, a threat model or plain shapes, with
  every diagram inside. "As it was" brings the earlier shapes back. The one in use has a tick, and the app
  says how many shapes changed and why some stay. The icon set that was called Notation is now called Signs.
- `superglass add-shape <diagram> --svg logo.svg` draws your logo from its file, flat and in its own colours.
  With `--standing` it stands up in 3D. `superglass files add logo.svg --diagram <diagram>` draws it too.
- The check finds a name that you cannot read because its colour is too close to what is behind it, and gives
  the operation that lets the app choose the colour. A batch that sets such a colour says so in its answer.
- You can lay your own colours on a whole drawing in one operation. `"brand"` in `setSettings` takes colours,
  lines, a background, corners and rules for which shapes take what. It reaches every diagram and what is added
  later. What was coloured by hand stays, the answer says what kept its look, and `"brand": "none"` takes it off.
- `layout` and Arrange the shapes try other orders of the shapes where connectors cross, and keep the one with
  the fewest crossings. The check says how many pairs of connectors still cross, as a note beside its findings.
- When a newer version is out, the card in the app has a button, **Update and restart**. It installs the
  version, starts the app again at the same address and reloads the page. Your drawings and chats are kept.
  The button is there for a copy that npm installed and that `superglass start` put in the background;
  otherwise the card shows the command to type. If the update fails, the card says what happened and the app
  goes on. This was tried on Linux, not yet on a Mac or on Windows.
- An update that you stop half way leaves the app whole: npm gets up to a minute to put the earlier version
  back, and the last line says how the app stands. A page that you load meanwhile says that the app is being
  updated and opens it by itself. `superglass update` also finds an app that runs in the background on another
  port, and says how to go back to the version before.
- The card of a newer version also comes in a browser that only opens diagrams of the workspace. Until now it
  came only where the browser kept a drawing of its own.
- An agent can put a copy of a diagram that you already have inside a shape, with every level inside it, in one
  operation: `insertDiagram`. The answer says what was copied and what stayed behind. `replace` puts it in the
  place of what the shape opened, and undo brings that back.
- A diagram can be made anew without losing the earlier one: `superglass new "Bakery" --replace` puts the new
  drawing in its place, and `superglass undo` brings the earlier one back. Where that one cannot be kept,
  nothing is replaced. By MCP it is `replace` on `create_diagram`.
- `superglass new --from-ops <folder>` makes a diagram of each file of operations in a folder, named after its
  file. Every file is tried first, and one answer says what is wrong with each. Where one is refused nothing is
  made; `--skip-refused` makes the others, and `--replace` makes anew those that stand.
- A refusal says what stands and what would pass. A refused `new` ends with "No diagram was made." and a refused
  `apply` with "Nothing was changed." An id that cannot be used is answered with one that can, and an unknown
  diagram with the id one letter away. A new diagram whose name was taken says which id it got.
- An agent that guesses at a field gets further. `"flow": true` on a connector gives the usual moving dots, and
  `false` takes them off. A background or a fill sent as a gradient is refused with the two fields that make
  one, ready to copy, and `color` or `group` in the wrong place is answered with the right name.
- The page starts faster with many tabs open in a browser that has kept your drawings since before the app was
  called Superglass. With 99 tabs the wait at each start was more than a second shorter in our test; with ten
  tabs you will not notice it.
- `superglass check --fix` repairs what the check finds, where no shape has to move: it leads connectors round
  the shapes they run through and gives labels room. It works on one diagram, on one level with `--in`, on
  several, or on `--all`; `--dry-run` shows the operations first, and `superglass undo` takes the change back.
  Without `--fix` the check says how much can be fixed and gives the command. With `--json`, and by MCP, each
  finding has the operation that would fix it. In a batch, `{ "op": "fix" }` does the same.
- A command does not write over a change that another program saved into the same file while it worked. It
  stops, says so, and works when you send it again.
- Arranging a diagram leaves less to fix: `layout` now also leads connectors round the shapes in their way, and
  says of the rest what it needs, mostly a shape moved. Tidying the connectors no longer leads one round its
  own end.
- Shapes that stand one above another in 3D no longer have to hide one another in the flat view: a drawing can
  lay its layers one below the other there. The 3D view stays as it is, and pages, slides and flat pictures
  follow. An agent sends `setSettings` with `"layersApart": true`, or asks for it in one picture with
  `--layers-apart`. The check says first how many of its findings come from such layers.
- A logo stands up in 3D. An agent sends the text of its SVG as one part of a shape,
  `{ "is": "svg", "svg": "<svg …>" }`, with `addShape` or `updateShape`. The logo keeps its colours and its
  holes, and the answer says what was left out.
- An agent can send an ordinary SVG, such as a logo, as the picture of a shape. The colours, places and turns
  of its groups, styles and copies are kept, and no browser is needed. This holds for the command line, MCP
  and HTTP. The answer says what could not be kept: a gradient, for example, becomes its middle colour.
- Two diagrams of one drawing may give their shapes, connectors, layers and loops the same id. An agent can
  also give a new inner diagram an id of its own. When it names a shape that is in another diagram, the
  answer says in which one. A breakpoint and a camera mark of a movie act only in the diagram where you put them.
- An agent can write a drawing as a C4 model, as a threat model or in plain shapes with one operation,
  `setNotation`, and turn it back. Names, places, connectors and runs stay as they are. A shape that has no
  counterpart stays as it is and is named in the answer. By hand: type "write as" into the list of commands.
- A shape that you paste into another diagram brings its own diagram inside along, with every level further in
  and all its pictures.
- One command writes one page with all your diagrams on it, each one live:
  `superglass embed --all --offline -o gallery.html`. The page has a list of the names, opens from the file
  with no internet, and needs one viewer file beside it however many diagrams it holds. Name diagrams in
  place of `--all` to choose them.
- `superglass doctor` says whether pictures and video can be made before you start the app, and gives the
  exact lines that add what is missing, for the way you installed Superglass and for the folder you are in.
  `superglass start` gives the same lines, and a picture that cannot be made says where to find them.
- Pictures are made faster. A server that is asked for several at once makes up to four side by side: ten
  pictures of our examples took 19 to 30 seconds in place of 78. One picture alone takes about a fifth less
  time. If the browser closes on the way, the answer names the picture that was not made.
- `superglass check` of a drawing that says nothing of how work runs ends with one short sentence about it,
  and the answers of the command line name the command to type, no longer a tool of MCP.
- A legend can say what the colours mean. An agent sends `addLegend` with `colours`, each with its words,
  and `"everywhere": true` for every diagram; sent again, the new legend takes the old one's place. By hand:
  "Add a legend of the colours…" in the list of commands shows the colours in use, and you type what each
  one means. The samples keep the colours of the look in which the legend was made.
- `superglass update` now installs the newest version for you. Stop the app, type the command and answer one
  question; `--yes` answers it for a script. The new version is fetched into a folder of its own and tried
  there before your copy is touched, and it is tried again once it is in place. At the end the command says
  that the version is installed, that nothing was changed, or that your copy may be broken, with the line that
  repairs it. It works for a copy from `npm install -g` and for one in a project that names Superglass in its
  `package.json`. For every other copy, it says which command to type. If your agents have the skill that came
  with your version, it is updated too. This was tried on Linux, not yet on a Mac or on Windows.
- If you update the app's files while it is running, its page now says so once when you come back to it, and
  `superglass status` shows both versions. Stop the app and start it again to use the new one.
- An agent that guesses a concept that does not exist gets every wrong guess of its batch in one answer,
  each with the one or two concepts that fit what it meant: for "timeout", `wait` or `threshold`. The answer
  also says when a word is a kind, and how to draw a shape without a concept. A search of the catalogue
  finds more of these words too.
- `superglass check` finds the empty "Layer 1" that a diagram started with, in every diagram inside a shape
  too, and gives the operation that takes it out. A layer that you named and left empty, and an empty diagram
  inside a shape, are noted. An older drawing with such a layer now ends the check with exit 4, so a script
  that passed may stop there. An agent that checks by MCP is told the same.
- `superglass check shop orders` looks at several diagrams in one command, and `superglass check --all` at
  every diagram of the workspace. Each has its line as it is done, one that cannot be read does not stop the
  others, and the last line counts them.
- `superglass apply --help` fits on a page or two: the rules and one line for each operation. It was about
  10,000 words. `superglass apply --help all` prints them all.
- `superglass catalogue` prints its sections and how many concepts each has, in place of the whole list of
  about 10,000 words. `superglass catalogue --all` prints that list, and `--json` stays as it was. `--search`
  may be given several times in one command: each search is answered with its three best.
- In the flat view a connector between two layers no longer runs through its own words. The line stops at
  the words and goes on at their other side. The 3D view is as it was.
- The guide for agents can be read from a shell, without installing it: `superglass skill show` prints the
  first page, and `superglass skill show reference` another one. `superglass apply --help addShape` prints
  the help of that one operation instead of all of them. When you type an operation as if it were a command,
  the answer says how to send it. Other words for a command are answered with the right one, such as
  `remove` with `superglass delete`.
- The guide for agents now begins with what to do before the first shape: see that pictures can be drawn,
  search for each concept, finish one diagram before the rest, and stop a script at a refusal. A new page,
  `big-job.md`, leads through many diagrams or diagrams inside shapes, with files to copy. An agent that
  has only the MCP tools is told the same and can open that page.
- A diagram that an agent or a script builds in one go keeps only the layers it was given, also inside a
  shape. The empty "Layer 1" that every new diagram starts with goes by itself, and the answer says so. It
  stays where something stands on it, or where it was given a name or a look. A script that removes "Layer 1"
  in a later step is told that it is gone.
- Closing or reloading the page asks first when any open tab has changes that your browser could not keep,
  not only the tab in front. If you stay, a message names the tabs to save to a file.
- The card that says a newer version is out now also says what is new in it: three short lines, a button for
  the rest and for the versions between yours and the newest, and a link to the changelog on GitHub.
  `superglass update --check` prints the same lines. The first version to bring these lines is the one after
  this. The app looks for a newer version once an hour instead of once a day, and a page that you leave open
  shows the card without a reload. It still installs nothing: you run the command.
- Up to 100 tabs can be open at once, tabs of diagrams inside shapes counted with the others. Before, it was
  8, and 4 for those inside shapes. When the tabs no longer fit, the row rolls sideways, and a new button
  beside "+" lists the open tabs and finds one by its name.
- A tab whose changes your browser had no room to keep now wears the warning mark and says to save the
  diagram to a file.
- Drop several diagram files on the drawing and each opens in a tab of its own, one after another. One
  message says how many were opened, and which were not and why. When every tab is taken, the rest is not
  opened and nothing that is open is replaced.
- A video that you save from a recording now shows what you pointed at. The shape or connector is
  highlighted, dots move along the connectors of the shape, a loop that lit up is lit, and the card comes up
  as in the app, with its notes, links and small map, in the light or dark look you recorded in. The card
  stays for as long as it did while you recorded, and the dots in its small map move. In an earlier
  recording each card stays for one second after the pointer left. It works in the flat view and in 3D. The
  new tick "Hover" in the Export window does this. It is on until you turn it off, and your browser
  remembers that. "Pointer", the arrow, is still a tick of its own. "Handles" now draws only the tools, such
  as the handles and the dots to connect from. Recordings kept since version 0.12.0 show all this too when
  you save them again, except that a lit loop needs a more recent one. Older recordings hold nothing of what
  you pointed at. A video with moving dots is a larger file.
- A saved video of the 3D view now shows the small 3D model that stands over a shape with a diagram inside
  while you point at that shape, also when you move onto the model and it grows. It follows the tick
  "Hover". Recordings kept since version 0.12.0 show it too. In those it is always small, and it comes once
  the pointer has rested on the shape.
- When you play a recording in the app, you now see what you pointed at, as in the saved video: the
  highlight, the card, the moving dots and, in 3D, the small model. Pause holds them still, and when you
  drag the slider you see what was there at that moment. This follows the tick "Hover" too.
- When you point at a neighbour in the small map of a card while you record, the saved video and Play show
  it: the neighbour is lit in the card and marked on the drawing. This follows the tick "Hover" and needs a
  new recording, because earlier ones did not note it. In 3D the layers of the drawing stay as strong as they
  were while the view goes over to that neighbour.
- In a saved video and in Play every layer of a 3D drawing is now as strong as it was on your screen, also
  after "Zoom to selection", at a saved view and after a zoom. This needs a new recording, because earlier
  ones did not note it. After you play or save a recording, the layers that had faded on your screen stay
  faded.
- In a saved 3D video every name is now there from the first picture and comes to rest where Play shows it.
  Each video that you save from one recording shows the names alike. In Play the card of a shape keeps clear
  of the data flow bar.
- The title of a zone no longer stays hidden under the toolbar of a selected shape.
- In a saved video and in Play, cut text in a card now ends in three dots, and "and 3 more" is plain text: a
  video has nothing to click. In a 3D video with "Handles", the lower dot of a shape stands right under its
  name in every size. The card of a shape no longer covers the open list of your kept recordings.
- A video that an agent or the command line saves from a kept recording now shows what you pointed at too,
  as in the app. To leave it out, add `--option hover=false`, or `hover: false` through MCP and the API. The
  option `canvasTools` now draws only the tools. If your built app is too old for an option that you ask
  for, the error names that option.
- In a video of a Sankey diagram the other bands now fade while you point at a band or a bar, as they do in
  the app. The name of a small shape that you point at shows in the video too. Both follow the tick "Hover".
  A band that you pointed at needs a new recording; for a bar, recordings since version 0.12.0 are enough.
  What you point at or have selected while you save no longer changes the picture or the video of a Sankey
  diagram.
- While you record, the card of the shape you point at no longer covers "Stop". It stays clear of "Play" and
  "Save" too.
- An agent finds a shape by the name you see on the stage, also when the shape has that name only from a later
  phase on. The outline that the agent reads first now says each later name and each later kind of a shape,
  with the phase it starts in.
- While a phase is shown in which a shape has another name, the list of commands and "Go to" find the shape by
  that name as well as by the name it starts with. The line of the simple UI, the dialogs that list shapes and a
  screen reader now call it what the drawing calls it.
- When a phase or a step of a story gives a shape another name, kind or state, the card that comes when the
  pointer rests on the shape now says it too, and so does the card of each connector to that shape. With a phase
  shown, the card of a shape lists only the connectors of that phase, and the moving dots run only along those.
  In Story, the card of the piece of work, the list of where it can go next and what you read there while you
  record steps use that name too, and so do the line under "This is" in the options of a connector and the message
  that a loop or a move cannot be made. Simulate, Observe, a stop at a breakpoint, the card for steps, and the
  Design and Story tabs now say it too. The status bar and what Delete, Reverse, Wrap and other commands tell you
  use it as well.
- A drawing with a very large Sankey turns smoothly in 3D. With 600 bands among 300 shapes the picture is drawn
  60 times a second while you turn it, where it was drawn 20 times before (measured on one computer with a
  graphics card).
- When you change, switch off, take out or put back a view, a rule or an icon set, the app looks at its file in
  your workspace's `extensions/` folder once more right before it writes. If the file or its folder is a link,
  cannot be read or was changed by something else in the same moment, nothing is changed and one sentence says
  so. An earlier state that cannot be read just now is kept, so you can put it back later. Where a file stands
  in the place of a folder of earlier states, the sentence names it. `superglass extension` prints each name in
  quotation marks. `superglass pack check` counts only the pictures that an install writes. It names some of the
  others with the reason and counts the rest. In a folder of packs it says when a folder or a link named
  `icons`, `shapes` or `iconSet` was passed over.
- A factory definition file with many slots opens as a drawing that fits the window. Where the platform or the
  product has more slots than the line has stations and gates, and more than six, the slots stand in rows below
  the line, in the order of the file. What a station uses can be followed: its connectors run straight down from
  it and turn before each row on a line of their own. A long list of standing checks stands in rows too. In a
  smaller file the platform and the product have one row each.
- `superglass pack check` finds two more things before you share a pack. A pack of which an install would write
  nothing, because each of its pictures would be left out, does not pass. And when several packs each fit in
  an install and all of them together do not, one line says how many go into one. A pack that is too large to
  install is checked in about half the time. After an install, a view or a rule whose pack could not be
  installed says just that, and one whose name shows nothing is named with its id. When the `extensions/`
  folder of your workspace is a link, the install no longer tells you to add them by hand, because the app
  adds nothing there. On Linux, while a view or a rule is saved, the app now keeps to the folders that were
  there when it began.
- The built-in pack Abstract bindings has 26 more shapes, 183 in all: how a team and its agents work. They are
  Task workspace, Supervised worker, Eval-gated model, Promotion pipeline, Gradual rollout, Reversible
  cutover, Team memory, Decision log, Drift detection, Live fault handling, Agent roster, Untrusted-input
  filter, Emergency stop, Run log, Mock service, Masked data copy, Staffed role, Agent preset, Repository
  onboarding, Factory control room, Persistent agent, Agent team, Cited web research, Release record, Provider
  watch and Landing zone. To place one, press / on the drawing and type its whole name. Each is a violet
  square with a tile of its own in Icon tiles. A definition file that names one opens with its shape, where it
  opened with a plain Slot.
- In a Sankey where an agent puts a bar into a later column and leaves the one before it without a bar, the
  bands that pass the empty column are drawn on the stage. They were missing there; a saved SVG file had them.
- Shapes that you move into the diagram inside a shape take the loops between them along. A loop from one of
  them to a shape that stays outside is let go, and the message says how many. Undo gives them all back. An
  agent's `moveInto` does the same and names the loops that were let go.
- Wrapping, unwrapping and moving shapes inside is quick again in a drawing with many Sankeys.
- When an agent unwraps a shape that comes in with a later phase, the answer says which notes became another
  kind of shape and lost their pictures by it.
- Under the icon set Hand-drawn, the name and the amount beside each bar of a Sankey are written by hand too,
  on the stage and in a saved picture, SVG, PDF and video. Where a name has a letter that is not written by
  hand, such as a Hebrew one, its amount stays printed with it. Names with an accent that some programs paste
  as a sign of its own after the letter are now written by hand as well. The names of layers stay printed.
- The built-in pack Abstract bindings has 27 more shapes, 157 in all: what a product promises and the factory
  keeps to. They are Recoverable database, Fast read copy, Searchable documents, Reporting data, Stateful
  worker, Saga transaction, Event backbone, Reliable endpoint, Guarded entry point, Staged app rollout, User
  session, Tenant isolation, Personal data request, Metered API, Upload pipeline, Customer entitlements,
  In-product assistant, Customer webhooks, Admin panel, Fine-tuned model, Stable API, Fallback provider, Human
  approval, Budgeted model calls, Hard spending limit, Short-lived credential and Tool access. To place one,
  press / on the drawing and type its whole name. Each is a violet square with a tile of its own in Icon
  tiles. A definition file that names one opens with its shape, where it opened with a plain Slot.
- `superglass pack check` now says more of what `superglass pack install` would say. A pack that is too large
  to install does not pass the check either, with the same sentence. The file of a view or a rule that lies
  outside the pack's `extensions/` folder is counted, and the line says where to put it. A view or a rule
  whose name shows nothing is still added, and the check, the install and `superglass extension add` say that
  it goes by its id. After an install, the reason beside a view or a rule that was not added is the one that
  holds at that moment. When the `extensions/` folder of your workspace is a link, the install says so and
  offers no tick for them.
- A name that you open and leave without typing stays as the drawing has it. When another window or an agent
  renames the same thing while its name is open, the new name stands. Before, leaving the field wrote the older
  name back. This holds for shapes, the text of connectors, the amounts of a Sankey, diagrams, saved views,
  layers, phases, scenarios and what-ifs. What you did type is still what is kept.
- The window "Decisions" follows the drawing while a decision is open in it. When another window or an agent
  changes the decision meanwhile, you see the change, and "Save" writes only the fields that you changed. Before,
  it wrote the older text of all the others back. If the decision is taken off the drawing meanwhile, your words
  stay in the form: "Save" says that the decision is gone, and "Save" again adds them as a new one.
- The built-in pack Abstract bindings has thirty more shapes, 130 in all: the services of network, trust and
  operations. They are Message broker, API gateway service, CDN and DNS, Customer notifications, Tool
  connection, Private networking, Customer sign-in, Workload identity, Secrets service, Policy as code, User
  permissions, Agent guardrails, Vulnerability scanning, Build provenance, Employee sign-in, Encryption key
  service, Audit evidence, Sensitive data masking, Intrusion detection, Monitoring service, Spend tracking,
  Approval channels, Work tracker, Payments and billing, Spec store, Service inventory, Incident management,
  Product analytics, Agent payments and Support desk. To place one, press / on the drawing and type its
  whole name. Each is a blue hexagon with a tile of its own in Icon tiles. A definition file that names one
  opens with its shape, where it opened with a plain Slot.
- The window "Business case" follows the drawing while it is open. When another window changes the numbers under Today
  meanwhile, you see the new ones, and "Done", "Save as PDF" and "Copy as text" keep only what you typed.
  Before, they wrote all the older numbers back. An agent that reads what changed in a drawing is now also told
  what was written on the first page of the design document, and which numbers of the business case changed.
- The built-in pack Abstract bindings has sixteen more shapes, 100 in all: the services that run code and
  serve models. They are App hosting, Sandbox service, Browsing sandbox, Jobs and workflows, Media
  conversion, GPU capacity, Coding environment, Model service, Model gateway, Agent memory, Agent
  evaluation, Code-writing agent, Agent framework, Company knowledge, Web search and Document parsing. To
  place one, press / on the drawing and type its whole name. Each is a blue hexagon with a tile of its own
  in Icon tiles. A definition file that names one opens with its shape, where it opened with a plain Slot.
- A drawing now opens as you left it in more cases. A Sankey that you wrap in a new shape, unwrap or move into
  another shape keeps its unit, its colours and its columns. Before, it lost them. Where a part of it cannot be
  kept, or comes back as a Sankey of its own, the app says so. A figure that you turn into
  another shape looks the same when you open the drawing again, and "Add connected shape" beside a figure makes
  the same figure and not an empty shape. Where an agent's change takes something away, such as the pictures of
  a sticky note that is another shape from its first phase on, the answer to the agent names it.
- The built-in pack Abstract bindings has ten more shapes, 84 in all: the services that keep and move the
  data of a product. They are Object store, Cache service, NoSQL database, Retrieval index, Analytical
  database, Data pipeline, Realtime sync, Backup and restore, Data inventory and File volume. To place one,
  press / on the drawing and type its whole name. Each is a blue hexagon with a tile of its own in Icon
  tiles. A definition file that names one opens with its shape, where it opened with a plain Slot.
- The Design document window shows what an agent writes on the first page while the window is open. Before,
  a button of the window wrote the older words back over it. The words that you typed there yourself stay.
- A sticky note now shows all its pictures where they are too tall for it together. They are drawn smaller, all
  by the same amount, on the canvas, in 3D and in a saved PNG or video. Before, a note of the usual size with
  two pictures showed one of them and three dots. The words keep their size. Pictures that would get too small
  to make out are not shrunk: such a note still ends in three dots, and you see them when you make it larger.
- The server keeps running when the disk refuses a file that you add, and you see the reason. Nothing of a file
  that could not be saved stays in the workspace.
- Space taken by an interrupted upload counts towards the limit for files. It is freed the next time you add a
  new file, once a day has passed.
- A link in the workspace's `files/` folder is now ignored: add the file itself. `superglass files` gives the
  same total whether the server runs or not.

## 0.13.0

- The built-in pack Abstract bindings has fourteen more shapes, 74 in all: the tools that a factory delivers
  and tests with. They are Code host, CI service, Package registry, Infrastructure as code, Disposable
  environment, Feature flag service, Deploy tool, Schema migration, Bulk code change, App distribution, API
  contracts, Docs portal, Review automation and System testing. To place one, press / on the drawing and
  type its whole name. Each is a blue hexagon with a tile of its own in Icon tiles. A definition file that
  names one opens with its shape, where it opened with a plain Slot. Where the list of commands finds more
  than it shows, its last line now says how many more there are.
- A saved recording of the 3D view can now show which layer you were on. Turn on Handles in the Export
  window: the video draws the wide frame and the stronger colour that the sheet of that layer had, and the
  frame moves where you took another layer. Where the recording has no handles to draw, the tick reads
  **View cube and layer** and does the same; if it has a grid, it reads Grid or Handles and grid. The flat
  view has no such frame, and a recording made before this has none.
- Undo works after you press Esc while you drag a slider or a number. Before, the next Undo could do
  nothing, and one later took back several steps at once.
- An agent can now link a Diagram shape to another diagram of your workspace, so you can go from one drawing
  that it makes to the next. It sends `linkedDiagram` with the id of the diagram, and the answer says when
  there is no such diagram. It cannot link a shape to a web address: you type one in the options of the shape.
- An agent can now add pictures to a sticky note, up to the four that a note holds. They come after the ones
  that are there, each with a line of its own, and an agent cannot take one off. It sends `addPictures` with
  the pictures themselves. The agent in the chat can do this with a picture that you paste there, if it is
  no larger than about 1.1 MB: ask it to put the picture in a note.
- Names in every drawing under the icon set Hand-drawn are written by hand now, on the stage, in 3D and in
  a saved picture, PDF and video, and nothing in the file changes. Letters with accents, quotation marks,
  dashes and the degree sign are written by hand too. Notes, code, text at a size under 12, letters beyond
  the Latin ones, such as Hebrew, the names of layers and the words beside the bars of a Sankey stay
  printed. The larger copy of a name that you see while zoomed out has the same letters as the name, also
  in a picture saved from there. A drawing with very many names, a PowerPoint deck and a 3D model file have
  printed names. To have printed names back, choose another icon set.
- A saved recording with Handles turned on in the Export window now shows the card that names what
  you pointed at. Where the pointer rested on a shape until its card came up, the video has a small
  panel next to the pointer with the name and the kind of the shape, for as long as the pointer
  stayed there. A connector gets one too if its card came up, which in Basic means that it has an
  explanation. The panel has the name and the kind only, not the rest of the card. It works for
  recordings that you kept earlier too, if they hold what was under the pointer.
- The floor of a layer can wear more of the colour of its layer, so that you tell several floors apart at a
  glance in the 3D view. Make the sheet of the layer solid, click the layer's colour in the Layers panel and
  move **Colour on the sheet**. At 100% it is the strongest colour on which the names on that floor are still
  easy to read, on a dark canvas and on a light one. An agent sets the same with `sheetTint`.
- The built-in pack Abstract bindings has seventeen more shapes, 60 in all. Eight are ways to check a
  change: Build and test check, Acceptance scenario check, Preview run check, Standards review, Security
  scan check, Eval check, Backward compatibility check and Performance check. Six are ways to learn from
  one: Release watch, Postmortem review, New eval cases, Memory update, Usage and impact and Autonomy
  review. The others are Governance and policy, Durable store and Standing check. To place one, press /
  on the drawing and type `abstract` or its whole name. Each has a tile of its own in Icon tiles. A
  definition file that names a way to check or to learn, the store or the governance of the platform
  opens with the shape of that name, where it opened with a plain Slot.
- "Install packs from GitHub" in Settings, Packs, can now add the views and rules of a pack too. Under the
  list of them stands **Also add its views and rules**. It is off until you tick it. They are added after
  the pack is installed, each switched on, and the window stays open and says what became of each. A pack
  that you have installed already has the same tick while you do not have all of its views and rules, and
  its files stay as they are. One of yours that differs is left as it is: `superglass pack install
  --replace` changes it.
- An agent can now move shapes into the diagram inside another shape, as you do when you drop them on it.
  It sends `moveInto`, and the answer says which connectors now end at that shape. One Undo takes the
  move back. An agent can also rename thousands of shapes by their names in one batch.
- When you give a shape another kind with a later phase shown, the message now says if the name or the size
  that the phase gave the shape is gone. An agent reads the same in its answer, with the field that brings
  it back.
- When an agent asks the tool `export_diagram` for the results, the trace or another part of a factory
  inside `options`, the file now has that part in its name, such as `checkout-results.png`. Before, it
  had the name of the diagram's own file and could replace it. The answer now also says the same as when
  the agent asks with `what`.
- When you save a drawing to a file while a film of it on another background is being made, the file now
  has the colours of the drawing. Before, it had the background of the film.
- A diagram inside a shape can have a background colour of its own: a dark room in a light drawing, or the
  other way round. You see it when you go inside, in the small pictures of the diagram, and in what you
  save of it, and names and lines are drawn in colours that read on it. Go inside the shape and turn on
  Only this diagram under Canvas colour in the Design tab: the canvas colours you choose then change
  that diagram alone. The list of commands has it too, and an agent sends `setSettings` with the
  `diagram` and a `background`. The looks Dark and Neon cover it, and As drawn shows it again. A film on
  another background that goes inside a shape now keeps that background, and leaves no empty step in Undo.
- `superglass pack check` now also says what an install would not add, and then ends with exit code 1: a
  view with the name of one that comes with Superglass, two views of one name, files in `extensions/`
  whose name does not end in `.superglass-ext.json`, and extension files of a pack whose
  `superglass-pack.json` does not say that it brings them. It says when a picture is too heavy to keep its
  words. `superglass pack install` leaves out only the pack that does not fit in the 16 MB of one install,
  says so by that reason, and installs the ones after it that do fit. When the app does not answer for one
  view, it stops waiting and does not try the others. After a no it says whether a view was not added or
  not changed, and how to be asked again. When you take a view out while the question stands, a y leaves
  it alone, and you can still put it back.
- **Copy the roadmap** now writes the names of a drawing so that they read as you typed them. A star, a
  bracket or a `<` in a name no longer turns into formatting where you paste the text.
- With a later phase shown, what you change on a shape now stays changed. Before, a shape inside a diagram
  that first appears in that phase could jump back to its old place, size or name.
- When an agent changes a shape from a phase on, the name that a later phase gives it is kept, or the
  change is refused with a message that says what to send. A shape that first appears in that phase takes
  the change too. The answer says when a later phase no longer has a value of its own. It also says when a
  shape, then or in a later phase, has a size that the agent did not ask for.
- A factory definition file that you open is easier to read. The forms of a station, such as the ways
  work comes in or goes out, stand beside the line that joins them to it, and more than three stand
  on both sides of it, so the line passes beside their names. Each form has the name of its shape,
  such as Service release for `release-service-rollout`. A save writes the key of the form as it
  stands in the file, and a drawing that you have already keeps its places. In Icon tiles the shape
  Stop and ask has a sign of its own: a pause and a question mark.
- `superglass pack check` now ends with exit code 0 for a pack whose views and rules it read without a
  fault. It says how many there are, and that an install asks before it adds them. The skill has the
  step for an agent that puts a view or a rule into a pack of yours: you still answer the questions of
  the install yourself.
- An agent can now tidy just the connectors it names. It sends their ids as `connectors` beside
  `"connectorsOnly": true`, and they are tidied as if you had selected them and pressed Tidy the
  connectors: they give up their bend points and take the best way anew, and nothing else changes. An
  agent can also show only one layer and the layers beneath it on your screen, as Show this layer and
  those beneath does, and take that away again. This only changes what you see: the drawing stays as
  it is, and Esc shows everything.
- Help, Extend Superglass and `superglass extend` now say that a pack can bring views and rules, beside
  shapes, pictures and an icon set. A pack whose `superglass-pack.json` lists `views` or `rules` under
  `brings` is told what to write: put the files into the pack's folder `extensions/`, and say
  `extensions` under `brings`. The page on extensions says what an install adds, changes and leaves.
  A pack that you copy by hand still adds no view and no rule.
- `superglass pack install` can now add the views and rules that a pack brings. After your y to the
  packs it asks once more: it names each view and rule that it adds, changes or leaves, and one y adds
  them, switched on. Any other answer installs the packs without them. With `--replace` it also changes
  the ones you have that differ, and leaves each switched on or off as it was. A pack that is installed
  already is asked about too, so you can say no today and yes later. With `--yes` it adds
  them without asking when it runs at a terminal, also in a script that you start there. With no
  terminal, as in a scheduled job, it installs the packs alone, and a line says how you add the rest.
- When you save a definition file and a gate loses its whole rule, the message now says that first,
  and what it means: `So no condition of this gate sends a change to a person.` Where the rule is left
  out for one environment alone, it says that the rule of the slot itself holds there. A condition
  whose value is of the wrong kind now stays out of the file, such as `change-risk` with
  `at-least: fog` or `change-size` with `above: 3`, and the message says what it takes: low, medium or
  high, or an amount in lines, such as 400 lines. Of several conditions with wrong keys it says the
  right key for each, and it says a path under `uses` once. The drawing keeps everything.
  In the panel, when the cross of `It is` takes the part `What it needs` away from a shape, the keyboard
  goes to the title or the name that follows.
- An agent can now rename a saved view. The view keeps its camera, its place in the list, its mark as
  the start view and its slow turn. An agent can also fill in the first page of the design document:
  who it is for, who prepared it, and an introduction. A part that it does not send stays as it is,
  and the answer says when a part held other words before.
- Four more cloud services are shapes. Google Cloud services has thirty-eight: Cloud VPC, a private
  network of your own; Cloud IAM, which says who may do what; and Cloud NAT, the way out to the
  internet for private machines. Azure services has forty-two: Data Factory moves data between
  stores and reshapes it. Each has a sign of its own. In the Library type its name, or type "/" and
  Google Cloud VPC; vpc, iam and nat typed alone in the Library still find the services of AWS.
  add-shape takes the whole names, and a draw.io icon of Google Cloud or Azure named
  virtual_private_cloud, identity_and_access_management, cloud_nat or data_factory opens as its
  shape.
- The built-in pack Abstract bindings has fifteen more shapes, 43 in all. Two are forms of intake: Direct
  request intake and Contributed change intake. Six are forms of release, one for each thing that goes
  out: Service release, Database change release, App build release, Package release, Docs release and
  Infrastructure release. Seven are parts that stand along the line: Admission, Briefing, Reply in place,
  Change evidence, Stop and ask, Rules checkpoint and Risk triage. To place one, press / on the drawing
  and type `abstract` or its whole name. Each has a tile of its own in Icon tiles. A definition file that
  names one of them opens with its shape, where it opened with a plain Slot.
- An agent can now change a shape from a phase on. An `updateShape` operation takes `fromPhase`, the
  id or the name of a phase of the drawing: the name, the place, the size or the kind sent with it
  counts from that phase on, and earlier phases keep the shape as it was, as when you change it with
  that phase shown. The answer says which phase it counts from. A field that counts in every phase,
  like a colour, is refused by its name, so send it in an operation without `fromPhase`. Without the
  word an operation changes the shape in every phase.
- An agent that sets how the packets of the data flow look, how fast they come or how many there may
  be is now told where packets show. The answer of its batch says it once: while the flow plays, in
  the Basic interface and in an embedded page. It also says that a picture made by the server, a
  saved SVG and a 3D model show no packets, and which clips do. The help of the operations, the page
  on the API and the reference of the skill say the same.
- The agent in the chat now has a way to put a picture that you pasted into the drawing: on a shape
  or a zone, behind the drawing, or as a picture shape of its own. The picture is stored with the
  files of the workspace when it goes into the drawing, not when the agent looks at it, and it stays
  there when you delete the chat.
- The file that a web page loads to show a diagram, `viewer.min.js`, is smaller: about 47 kB less to
  download, 170 kB less when unpacked. It leaves out parts that only the editor uses. The diagram
  in the page is the same.
- A draw.io file with Azure or Google Cloud icons opens with more of Superglass's own shapes: also for
  icons that the file draws as pictures from draw.io's own libraries, and for services that those
  libraries name otherwise. `Function Apps` opens as Azure Functions, `Key Vaults` as Azure Key Vault
  and `cloud_functions` as Cloud Run functions. Before, such an icon opened as a plain box. No picture
  is fetched, and a picture that names no service with a shape in Superglass stays a plain box.
- Before you install a pack, the list now says when the name of a view or a rule only looks like a
  name that your workspace keeps or that comes with the app, written in small capitals or in letters
  of another alphabet, such as Greek, Cyrillic, Cherokee or Lisu. For a name that is kept, the line
  of `superglass pack install` ends with `Its name reads as the name of one that is kept here,
  written in other letters, and a pack adds nothing under such a name.`, and the window that installs
  packs says `Reads as one you have`. Of two such names in one install, the second is said to read as
  the one before it. A name in another alphabet that looks like none of these is listed like any
  other.
- A pack of your own can hold a short word in the picture of a shape, or in a picture to place by
  itself: a `<text>` element, in no group, with one line of plain letters, 40 at most, and at most
  200 letters in a picture. Superglass draws the word as the outlines of its letters, flat and
  raised in 3D, whether you installed the pack with `superglass pack install` or copied its folder
  into `packs`. `superglass pack check` and the list of `superglass pack install` say how many words
  were laid. Where a word cannot be kept whole, an install leaves that picture out and says why; in
  a pack that you copied by hand the picture is drawn without its words, and `superglass pack check`
  says so.
- One batch of operations now counts the pictures and files that its operations bring toward the
  work that one batch may do. A batch that brings very many different pictures or files is refused
  at the operation that took it past, nothing of it is carried out, and the answer says what to
  send instead: the operations before that one as one batch, and the rest after it. Two thousand
  different pictures on new shapes of an empty drawing, or the same picture sent thousands of
  times, still go through in one batch.
- On a drawing that holds the card Factory definition, a Slot now says what it is with nothing typed:
  select it and pick a name under `It is`, the first row of `What it needs`. The cross at the end of
  the row takes the pick back. Under `How many products`, a station, a gate or a slot has the word
  `More`. It opens the rows that few drawings need: `Name in the file` and `For each`, with
  environment, kind of change, tenant and region to add. A slot that says one of the two already
  comes with these rows open. Beside the card, `It is` moves there once the slot says what it is and
  is selected again. A shape that is no slot shows nothing new.
- A definition file that you save now holds, in the rule of a gate, only the conditions that a
  definition file can name at that kind of gate, each with the keys that belong to it. A
  condition that it cannot name there is left out of the file, and a sentence says which one and
  why: in the message of the save, in the note under the gate's rows in **What it needs**, and in
  what `superglass export --what definition` or an agent's tool says with the file. A shape that
  names itself under `uses` is saved without that use, and a sentence says so. The drawing keeps
  everything: the row still shows the condition as it was written.
- A saved recording with Handles turned on in the Export window now shows the loop that lit up
  while the pointer rested on its line, with the dashed ring round the shape that it starts from.
  A recording made before holds none of it. A video still does not show the box that you drag to
  select, a connector while you pull it, a name while you type it, or the bars and menus of the
  app.
- The instructions that the agent in the chat starts with now name what it can do when you ask:
  open a window of the app (the shortcuts, the tutorials, Settings, the roadmap, the factory
  folders, the picture of an explanation), switch the app between dark and light, send one burst,
  turn the spotlight, set the speed of a run, tidy the connectors alone, and fill a shape or a
  zone with a picture. Before, they told it that opening browser windows was not its to do and
  that nothing of its own switched dark and light, and they did not name the rest.
- While a step of a story, a spotlight or a presented slide dims the rest of a drawing, connectors
  that share a stretch of line are as strong there as one connector, in the colour of the one that
  lies on top when nothing is dimmed, on the stage and in a saved picture. Before, the stretch was
  darker (on a dark drawing: brighter) than the lines around it.
- Google Cloud services has one more shape, thirty-five in all: Gemini platform, which runs and
  tunes AI models on Google Cloud and was known before as Vertex AI, with a sign of its own: a head
  in profile with a ring inside it. In the Library type Gemini platform or vertex ai, or type "/"
  and Google Cloud Gemini platform. Gemini typed alone still finds Gemini CLI. add-shape takes the
  name Google Cloud Gemini platform, and a draw.io icon of Google Cloud named vertex_ai or
  gemini_platform opens as that shape.
- A copy of the app built without the AWS pack folder keeps the AWS shapes of a drawing as plain
  shapes with their names, says so once when the drawing opens, offers no AWS door, and saves the
  file unchanged. With the pack nothing changes.
- An agent that asks the MCP tool `export_diagram` for a file at a path through a folder that is a
  link to a place outside the workspace folder, or to nothing, now gets one sentence back, and
  nothing is written. To write there, give the whole path of the real folder. Before, such an
  export was written behind the link unless it was Markdown. A link that stays inside the
  workspace folder is still written through, and the answer now names the real path of the
  file. Where the system refuses the file, as with a name that is too long or a folder that may
  not be written, the tool answers one short sentence with the first letters of the path that it
  was given, where it handed back the line of the system with the whole path. An export that is
  refused no longer leaves the new folders that it made on the way to its file, with
  `superglass export --out` too.
- The built-in pack Abstract bindings has eleven more shapes, 28 in all. Six are forms of intake,
  orange circles: Issue tracker intake, Production alarm intake, Customer feedback intake, Scheduled
  intake, Package update intake and Agent handoff intake. Five are parts of the platform that a
  factory runs on, orange squares: Orchestration, Context and memory, Isolated runtime, Access and
  identity, and Observability and spend. Each has a sign of its own in Icon tiles. Press the slash key and type abstract, or the
  whole name of one, to place it. A definition file that names one of the six forms now opens with
  its shape where it opened with a plain Slot.
- An agent can fill shapes and zones with a picture that repeats, as Fill with a picture does in the
  app. It sends `picture` in the `style` of `addShape`, `updateShape` or `updateWhere` through
  `apply_ops`, `superglass apply` or the API: the id of a picture among the files of the drawing, or
  the card of an uploaded picture, with `pictureTile` for the width of one tile. `null` takes the
  picture off. The answer names the file, the width of a tile, how many shapes wear the picture and
  how many were passed over because they draw none.
- The list before `superglass pack install` plans the views of all the packs of one install together.
  Where two packs bring a view under the same id, the line of the later one ends
  `A pack before this one in the same install brings one of this id.` Where an earlier pack's view
  would take the last free place of the workspace, the later one is told that the workspace would
  hold more than 40. Where the workspace's `extensions` folder cannot be read, each line ends
  `What the workspace holds could not be read, so nothing is added.`
- In Settings, Packs, the window Install packs from GitHub shows each view and rule of a pack as
  one short line: its kind, its name and a few words about what your workspace keeps under its id,
  such as "Not in your workspace". Press the few words to unfold the id and the whole sentence
  under the line, and press them again to fold it; one line is unfolded at a time. With the
  keyboard, Tab stops once at the lines of a pack, Down, Up, Home and End move between them, and
  Enter or Space unfolds and folds a line.
- An agent can tidy the connectors of a drawing and move no shape. It sends the operation `layout`
  with `"connectorsOnly": true` through `apply_ops`, `superglass apply` or the API, and the connectors
  are tidied as Tidy the connectors does in the app with nothing selected. The answer names the
  connectors that changed and says how many were tidied, how many lost bend points made by hand and
  the crossings now and before. Connectors between locked layers and locked shapes are tidied too.
  On a very large drawing the tidy stops at a fixed amount of work and the answer says that it ended
  early; a drawing with more connectors than that work allows is answered at once with nothing
  changed. Not yet: `superglass layout` and the tool `layout_diagram` do not take the word.
- `superglass pack install` of a folder of this computer opens the folder of each pack once and reads
  its list and its files through it, from the list that it shows to the files that it writes: the pack
  that it showed is the pack that it installs. A pack whose folder changed while it was read, or
  between the list and the install, is not installed, and the command says to run it again.
- In Settings, Packs, the window Install packs from GitHub lists under a pack each view and rule
  that the pack brings: its kind, its name, its id and what your workspace keeps under that id
  today. The window adds none of them.
- When an agent or another program writes a drawing that you have open in a tab and leaves the
  drawing as it was, no step is added to Undo, unless a change of yours was still on its way to
  the file. A change that moves the drawing is one step of Undo.
- A new shape of the built-in pack Abstract bindings now comes first only for its whole name, its whole
  label or the word abstract, so a word that you typed before finds first what it found. This holds in
  the Library, after the slash key and in a search of the catalogue by an agent.
- The built-in pack Abstract bindings has three more shapes, seventeen in all: Human request intake,
  Failing check intake and Review comment intake. Each is a form of intake, an orange circle with a
  sign of its own in Icon tiles. Press the slash key and type abstract, or the name of one, to place
  it. A definition file that names one of these three forms now opens with its shape where it opened
  with a plain Slot. After the slash, the word intake lists the Intake station first and the Triage
  agent second, with the three forms lower in the list.
- Iceberg table is drawn anew in the Icon tiles set: a peak, the water line and the larger mass
  under it, apart and solid, so that you can tell it as an iceberg where its tile is small, down
  to 24 pixels across. A mark colour that you gave the shape now colours the whole peak and the
  whole mass. In the list of commands the rows that add Slack, ClickHouse and Iceberg table now
  show the small drawing that recalls their logo, where they showed a square of colour. The
  other icon sets keep their own pictures. Your saved drawings are not changed: a drawing saved
  before opens with the new picture.
- With several shapes selected in the 3D view, the handle that changes the height of them all no
  longer lies on the move arrows in the middle of the shapes. It stays at the right of the shape
  you selected last where it has room, and stands at the left of that shape, with its label on
  its left, where it would come too near the arrows. A saved recording with Handles turned on in
  the Export window draws it there too, and now draws the four connection dots round the shape
  that the pointer rested on and round the one shape that you had selected. A video still does
  not show the heavier frame of the layer that you work on, the card with the name of a shape,
  or the bars and menus of the app.
- An agent that gives a story step a look for that one step reads it back. The answers of
  `setStep` and `addStep` say how many looks of the step hold at that step alone, and so does the
  line under the step in the text of a scenario and in the outline. A look that is sent again with
  only `forThisStep` changed is no longer said to have gone.
- A saved file draws the title of a zone as faint as the drawing says. A zone whose style says
  `labelOpacity` is saved with its title at that share in an SVG, a PDF and the 3D model file, and
  with no title where it says 0. In a PowerPoint deck the file says the text of the title that
  see-through: this is read from the file of the deck and is not checked in PowerPoint or Keynote.
  A PNG is a picture of what is on screen and shows the title as the screen does. To set it by
  hand, select a zone, open Look in the Design tab and press the small arrow at the end of the row
  Opacity: a third slider, Title, stands under Floor and Frame, and Remove takes all three
  settings off. A drawing that does not say the word is saved to the same bytes.
- `superglass export <diagram> --what definition` needs no `--format`: a definition file is always
  yaml. And where the command line refuses an option of an export, it names the flag that you typed,
  such as `--width` or `--in`, in place of the key of the API.
- The title of a zone can be drawn fainter, or not at all. `labelOpacity` in the style of a zone, a
  number from 0 to 1, is the share of its strength at which the title is drawn on the stage, in the
  flat view and in 3D, and so is the readable name that stands in its place when you zoom far out. 0
  is no title. The tab under a title keeps its strength. An agent sets it with `addShape`,
  `updateShape` and `updateWhere`, or you type it into the file. A zone drawn with no floor, no frame
  and no title is still there: point at its border and press, draw a box over it, or select all.
  A saved PNG is a picture of the stage and shows the title as the stage
  does. An older copy of the app keeps the word and draws the title whole.
- An agent can get the definition file of a drawing through the MCP tool `export_diagram`: ask with
  `"format": "yaml"` and `"what": "definition"`. It is the same file that "Save the definition as a
  file" saves. The answer says how much the file holds and what of the drawing is not in it, and a
  small file comes back as text too. With a `path`, the tool never replaces a file or a folder that
  is already there.
- A look that a story step gives a shape can hold for that one step. In Story, select a shape at
  a step that gives it another name, state or fill colour and tick **This step only**: the shape
  wears the look at that step, and from the next step on it is as it was before. An agent says
  the same with `"forThisStep": true` on a look of `setScenario`. A look without it still stays
  from its step on, and no saved drawing changes its meaning. An older copy of the app opens
  such a drawing, says once that it ignored an unknown property, shows the look as one that
  stays, and saves the file without the word.
- A point that bends a side of a loop lies as far out as its `by` says, and `by` goes up to
  1,000,000. `addLoop` and `updateLoop` refuse a larger one and name the point. A file that says a
  larger one opens with the point at 1,000,000 and says so.
- Google Cloud services has one more shape, thirty-four in all: Cloud Logging, which keeps the
  logs of everything that runs on Google Cloud, with a sign of its own: a long sheet of paper with
  written lines, open at its foot. In the Library type Cloud Logging whole, or type "/" and
  Google Cloud Logging. Log, logs or logging typed alone still finds what it found before.
  add-shape takes the name Google Cloud Logging, and a draw.io icon of Google Cloud named
  cloud_logging opens as that shape.
- `superglass pack install` with a GitHub address lists the views and rules that a pack brings, as
  it does for a folder of this computer: a line for each, with what the workspace keeps under that
  id today, and one line that counts their files and says how to add each. `--json` has them under
  `extensions`.
- The name of any shape can stand in the monospace font, where every letter is as wide as the
  next. Select shapes, open the list of commands and pick `Monospace font`: the name of each box,
  zone, person or icon is set in the font, and so is the small readable name that takes its place
  when you zoom out. `Usual font` gives the usual font back, and each is one step of Undo. Select
  all first to set every name of the diagram you are in. Your agent writes `"font": "mono"` in the
  style of `addShape`, `updateShape` and `updateWhere` on any shape, and the word now stays where
  it used to be taken off every shape but a text and a note; one `updateWhere` with
  `"shapes": {}` and `"everywhere": true` sets every name of a whole drawing, and `"none"` or
  `null` gives the usual font back. The flat diagram that a saved SVG, PDF and deck are written
  from lays such a name in the font, and a 3D model file asks for it in the font.
- In the list of commands the row that adds a product such as Jira, Linear or Telegram now shows the
  small drawing that recalls its logo, where it showed a square of colour. Claude Code and Claude
  Platform keep the square: their drawing is too fine for so small a
  picture. Every row keeps the square in the Classic shapes set, and so does a product in an icon set
  that draws it its own way.
- If you make a pack and give a shape a picture of its own, you are now told when that shape's file
  also sets the monospace font, a prompt or the label colours (`style.font`, `style.prompt`,
  `style.inks`). Those settings are for the shape drawn as its outline: a shape placed with its own
  picture comes without them. You read this as a "Left out" line under the file's name in
  `superglass pack check`, in the list before `superglass pack install`, in `superglass pack list`
  and in `superglass catalogue --pack`. Such a pack still installs, and its shapes can be placed.
  `superglass pack check` ends with exit code 1 for such a pack, as it does for every "Left out"
  line.
- Claude Code, Claude Platform, Slack and ClickHouse are drawn bolder in the Icon tiles set, so that
  you can tell each one where its tile is small, down to 24 pixels across. Each still shows the
  drawing of ours that recalls its logo: a burst of six white rays for the two of Claude, a
  pinwheel of four pills and dots, four upright bars and one short bar. The other icon sets keep
  their own pictures. Your saved drawings are not changed: a drawing saved before opens with the
  new pictures.
- A new page, `docs/definition.md`, shows how to try a factory definition: the commands that copy an
  example, save its definition file, open that file again as a drawing and ask the server for the
  file, and the list of what a file does not keep.
- A saved recording of the 3D view can show the arrows and the height handle beside a single
  selected shape. Turn on Handles in the Export window: where you had one shape selected, the
  video draws the green, red and blue arrows with the small square between them beside the
  shape, and the upright handle of its height on its thin post, at the corners where the canvas
  showed them as you turned the view. Where you had two or more shapes selected it also draws
  the one handle that changes the height of them all, beside the shape you selected last. The
  arrows are drawn even where Show the move arrows was off while you recorded. The small label
  that says the height is not in the video.
- Clearing a bend that only the file of a drawing says is more careful. A dry run says that the
  bend would be cleared, since nothing is written. And the bend stays, with the answer saying
  so, when writing the file again would drop or reword anything else in it, such as a comment
  in a shape's own SVG art or a key that says `null`.
- An agent can clear a bend that only the file of a drawing says. Where a file says a `bow` that
  the app did not read, `null` for `bow` of `updateConnector` on that connector takes it out of
  the file when such bends are all that the app did not read as written, and the answer says
  that it is cleared; otherwise the answer says that the bend stays and that nothing was written.
  This works through the server, the MCP tools and `superglass apply`.
- You can set by hand how strong the floor and the frame of a zone are drawn. Select a zone and
  open Look in the Design tab: the row Opacity has a small arrow at its end. Press it and three
  sliders unfold, Floor, Frame and Title. Remove takes all three settings off again, and Undo takes
  back each change. While the floor follows Floor, a line under Opacity says so. With any other shape
  selected nothing new is shown.
- The definition file of a drawing can be had without opening the app. `superglass export <drawing>
  --what definition --out factory.definition.yaml` writes the file that "Save the definition as a
  file" saves, and so does the export of the server with the format `yaml` and `"what":
  "definition"`. Each says how much the file holds and what of the drawing is not in it.
- Before `superglass pack install <folder>` asks, the line of each view and rule of a pack now ends with
  what your workspace keeps under that id today: `In this workspace today: Nothing is kept under this id.`,
  `The same one is added.`, `One of this id is added already and differs from this one.`, or
  `A file that the app does not read is kept under this id.` A view whose name only looks like the name of
  one that ships, written in letters of another alphabet, is said too. `--json` has the sentence in `says`.
  `superglass pack check` prints no such sentence.
- When you add a shape to a cloud pack that comes with the app, `npm run shape:owes` and
  `builtin/README.md` name the files that are still typed by hand, and the files where the newest
  shapes of the pack added rows of their own.
- When an agent is told how to draw a file, the list of shapes names the services of Azure and
  of Google Cloud in one line for each pack, by id alone, under the lines of the other shapes.
  `superglass draw-from <path>` prints the same list.
- A Code block and a Terminal show their colours while you type in them. In a Code block each
  comment is grey, each quoted text green and each number amber as you type, on its pale fill and
  on a dark one. A Terminal shows its green `$`, its commands and its grey answers. The colours
  are the ones the block has when you leave the field, and no letter moves. A block that shows
  one colour in the app is typed in one colour.
- An agent that asks `get_catalogue` for one operation reads the rules of that operation under its
  example: `updateWhere`, `layout`, `setFactory`, `setScenario` and `adoptWhatIf` have rules of their
  own. The list of all operations keeps the rules that every batch needs and names in one line each
  the operation to ask for the others.
- A zone that says how strong its floor and its frame are is saved the way you see it. A saved
  SVG, PNG, PDF, PowerPoint deck and 3D model file draw the floor as strong as `fillOpacity`
  says and the frame at the share that `strokeOpacity` says; a frame of 0 is left out of the
  file.
- An agent can set how strong the floor and the frame of a zone are drawn. `addShape`, `updateShape`
  and `updateWhere` take `fillOpacity` and `strokeOpacity` in the style of a zone, each a number from
  0 to 1; `null` takes the word off. A number on a shape that is no zone is refused, and
  `labelOpacity` is taken as the two are. The outline says `floor opacity 0.6` and `frame opacity 0.3`
  on the line of the zone, and the list of what changed between two drawings names them. A pasted
  zone whose copy says a strength as a text, such as "0.4", now keeps it, as an opened file does. A
  copied style from a shape that says no strength takes the words off the zone it is pasted on.
- Cloud KMS of Google Cloud services wears a new sign: one key that stands upright, with a ring at
  its top and two teeth to the right, which reads as a key on a small tile. A drawing saved before
  opens with the new sign, and its file stays as it is.
- You can give the sheet of a layer a glowing edge yourself. Open the list of commands, type
  glowing edge and pick **Give this layer’s sheet a glowing edge**: the layer you work on gets
  it, or the ticked layers where some are ticked, and picking it again takes it off. The layer
  you work on keeps its wide border, so its glowing edge shows once you work on another layer;
  a message says so. **Take the glowing edge off every sheet** clears them all in one step.
  Your agent sets it with `sheetGlow` of `updateLayer`, a number up to 1 (`null` or 0 takes it
  off), and reads it back in the outline and in the comparison of two drawings. A number too
  small to show is not kept: a file that says one still opens whole, without the word.
- The tutorial "Layers and 3D" shows a small clip of each task being done, beside the words of the
  task. Every tutorial has its clips now. To hide them, open Tutorials and switch off "Show a clip
  of each task".
- The tutorial "Build a drawing" shows a small clip of each task being done, beside the words of the
  task, as nine other tutorials do. To hide the clips, open Tutorials and switch off "Show a clip of
  each task".
- `superglass pack check`, `superglass pack install` and `superglass pack list` say two more things about
  a pack that brings views and rules. A pack that says another key beside `contract` under `extensions`
  in `superglass-pack.json` is still taken, and one `Left out:` line names the first such key and counts
  the others. And when 12 names in its folder `extensions/` cannot be read as files, the names after them
  are not looked at: one `Left out:` line counts them.
- An agent can make a loop with its bends in one step: `addLoop` takes `outBends` and
  `backBends`, the lists of points that `updateLoop` takes. The list of what changed between two
  drawings names the side of a loop whose points differ, with the points that stand there now.
- A drawing saved as a 3D model file (.glb) now shows a Code block and a Terminal in their colours,
  as the app does: in a Code block comments in grey, quoted text in green and numbers in amber; in
  a Terminal the sign in green, a command in the text colour and its answer in grey. The colours
  are picked for a pale fill and for a dark one, as in the app. A block that shows one colour in
  the app is saved in one colour.
- A zone can say how strong its floor and its frame are, each on its own. In the file of a drawing,
  on the style of a zone, `fillOpacity` (0 to 1) is how strong the floor is drawn, in the place of
  `opacity`, and `strokeOpacity` (0 to 1) is the share of their strength at which the wall, the line,
  the dashes, dots or corner brackets and the tab under the title are drawn, in the flat view and in
  3D. 0 is no floor, or no frame; a selected zone with no frame still shows its outline. A floor
  that runs from one colour into another stays at half strength at the least. A third word,
  `labelOpacity`, is the share of the strength of the title. A copy, a paste and a copied style bring
  the three words. The rows Floor and Frame of the Design tab set the first two, an agent sets
  them, or they are typed into the file. A saved file draws the zone by them too. An
  older copy of the app keeps the words and draws the zone by its one opacity. A shape that is no
  zone keeps the words and draws nothing by them. A number outside 0 to 1 is held to that bound
  when the file opens.
- Google Cloud services has one more shape, thirty-three in all: Cloud Monitoring, which shows
  metrics and alerts for everything that runs on Google Cloud, with a sign of its own: a dial.
  In the Library type Cloud Monitoring whole, or type "/" and Google Cloud Monitoring.
  Monitoring, monitor, metrics or alerts typed alone still finds what it found before. add-shape
  takes the name Google Cloud Monitoring, and a draw.io icon of Google Cloud named
  cloud_monitoring opens as that shape.
- Cursor shows a drawing of ours that recalls its logo in the Icon tiles set: a white block seen from a
  corner, with its right face filled. Until now it showed a pointer. The other icon sets keep their
  own pictures. Your saved drawings are not changed: a drawing saved before opens with the new
  picture. Where you gave Cursor a mark colour, the drawing takes it, and the line and dots at the
  top of the window now follow the fill and no longer take the mark colour.
- A pack can say that it brings views and rules. Put each in the pack's folder `extensions/` as
  `<id>.superglass-ext.json`, and add `"extensions": { "contract": 1 }` to `brings` in
  `superglass-pack.json`. `superglass pack check` reads up to 12 such files and prints a line for each
  view and rule, or says why a file was left out. `superglass pack install` prints the same lines
  before it asks, each with what the workspace keeps under that id. Each of those lines begins `In this pack, not added.`
  `pack check` also counts the links, folders and pipes that
  it passed over in that folder. This is for a pack in a folder of this computer and for a pack at a GitHub address.
- The three options of the video of a kept recording, `pointer`, `canvasTools` and `labels`, are named
  where an agent looks: in the tool `export_diagram`, in `superglass export --help`, in `docs/mcp.md`,
  `docs/cli.md` and the skill. An export that cannot show one of them says so by its name where it
  passed the option over before:
  `superglass export glassworks --what story --format md --out story.md --option pointer=true` ends with
  `--option pointer goes with the film of a kept recording alone: leave it out.` and writes no file. A
  value that is neither `true` nor `false` is refused by its name as well. An option that is `false`
  asks nothing, and `labels` is also the text of a 3D model.
- An agent or a script can set the font of the label of a connector. `font` in the `style` of
  `connect`, `updateConnector` and the `set` of `updateWhere` takes `"mono"` for the monospace
  font and `"none"` for the usual one, and the outline says `font mono` back on the line of the
  connector. A band of a Sankey has no label and takes no font.
- Google Cloud services has one more shape, thirty-two in all: Security Command Center, which
  checks the security of everything that runs on Google Cloud, with a sign of its own: a
  watchtower. In the Library type Security Command Center whole, or type "/" and Google Cloud
  Security Command Center. Security, command or center typed alone still finds what it found
  before. add-shape takes the name Google Cloud Security Command Center, and a draw.io icon of
  Google Cloud named security_command_center opens as that shape.
- An icon can be drawn as an outline. Select the shapes and pick `Icons as outlines` in the list of
  commands, or `Icons as outlines, whole drawing` for every icon of every diagram; `Icons as made`
  takes it back. In the flat view the tile is see-through, with its edge and its sign drawn in one
  ink. In 3D it is a see-through tile with its edge drawn and its sign lying on top, as it looks
  from above. An agent says `"iconMode": "outline"` in the `style` of a shape, in `addShape`,
  `updateShape` and `updateWhere`, and reads it back as `icon outline`. It is made for a dark
  canvas: on a light one a white sign is faint.
- An agent can bend a band of a Sankey and straighten it again. `bow` of `updateConnector` takes a
  number, how far the middle of the band is pulled across the flow, and `0` or `null` takes the
  bend off. The outline says the bend on the line of the band, and the list of what changed
  between two drawings says it too. A band that has no room for its bend keeps the number and is
  drawn straight.
- Grok Bot and Meta Muse show a drawing of ours that recalls the logo of their maker, in every icon set: a
  ring cut by one slanted stroke for Grok Bot, a lying eight with a larger left loop for Meta Muse. Your
  saved drawings are not changed: a drawing saved before opens with the new pictures.
- When you drag the slider of a playback in Record, the data flow now shows the packets of that
  moment at their places on the connectors, and the line above the flow bar counts them. Press
  `Play` or Space and those same packets travel on. In a text field of the side panel, Space types
  a blank during a playback and the playback runs on.
- The agent skill says how to draw a factory definition: which shapes are the card, the stations,
  the gates and a slot, how a shape says what it is and what it needs, which connectors say the
  line, a form and a use, and how the file is saved and opened again. It ends with a list of
  operations to copy that draws a small definition whole. The part is in `reference.md` of the skill,
  under "A factory definition: slots and what they need". To get it into a skill that you installed
  before: `superglass skill install --force`.
- A zone that shows its title on a tab keeps the tab in a PowerPoint deck too. The slide holds the
  tab as a shape of its own under the title, in the colour of the zone, and it turns with a zone
  that is turned a quarter. PowerPoint sets the words in its own font, so the tab may end a little
  before or past the title.
- An agent can say where a run starts and where it ends. `startPoint` and `endPoint` of `addShape`,
  `updateShape` and the `set` of `updateWhere` take `true` or `false`, and `null` in an update takes
  the word off again: the shape is then what the drawing reads. The outline says the word back on the
  line of the shape, and so does the list of what changed between two drawings. A text and a note
  take neither.
- The sheet of a layer can have a glowing edge in the 3D view: a soft line of light along its
  border, on the stage and in pictures saved from that view. A drawing file says it: give a
  layer `"sheetGlow": 0.6`, a number above 0 up to 1, and a higher number is a stronger light. On a
  sheet that is outline only the light follows the stripes. The layer you work on keeps its wide
  border and its own light, so you still see which one it is.
  A 3D model file does not carry it, and the flat view has no sheets. An older copy of Superglass
  keeps the line in the file and draws no glow.
- At a gate where a person is asked on exception, **When a person is asked** under **What it
  needs** is a list of conditions, a row each: the condition in plain words, its value (a level
  to pick, a number, a number with its unit, a sentence, or names added one by one) and a cross
  that takes it off. **Add a condition** lists the conditions that a definition file can name at
  that kind of gate. Each condition is kept as a fact of its own on the shape, such as
  `needs.exception-rule.1`. A condition that the list does not know stays as it was written.
- A new Code block shows its comments, quoted text and numbers in colours of their own: comments in
  grey, quoted text in green and numbers in amber, in the flat view, in 3D and in a saved SVG. One
  fixed rule picks them. It knows no programming language, so now and then it leaves a word in the
  text colour, or takes the rest of a line behind two slashes for a comment where it is none. A Code
  block that was saved before keeps its one colour until you select it and pick
  `Colours: By kind` in the list of commands; `Colours: One` takes the colours off again. A Code
  block whose text holds a tab is drawn in one colour. An agent says `"inks": "code"` in the `style`
  of a shape, in `addShape`, `updateShape` and `updateWhere`, and a pack says it in the file of a
  shape.
- Google Cloud services has one more shape, thirty-one in all: Cloud KMS, which makes and keeps
  the keys that encrypt data on Google Cloud, with a sign of its own: an upright key. In the
  Library type Cloud KMS whole, or type "/" and Google Cloud KMS. KMS typed alone still finds the
  Key Management Service of AWS, and Cloud KMS stands under it. add-shape takes the name Google
  Cloud KMS, and a draw.io icon of Google Cloud named cloud_kms opens as that shape.
- A video made by a script can go into the diagram inside a shape and come back out. In a step,
  write `{ "type": "openDiagram", "shape": "<id or label>" }` to go in and
  `{ "type": "closeDiagram" }` to come out. The steps in between are about the diagram inside,
  and each change is a cut. A shape with no diagram inside is refused before anything is filmed,
  with the number of the step.
- An agent or a script that saves the video of a kept recording can choose what the video shows,
  as the ticks of the Export window do: the pointer, the grid with the handles of a selected shape,
  and the name of the phase that was in hand. Each is off until it is set to true:
  `superglass export <diagram> --what recording --format gif --out film.gif --option pointer=true`,
  and `--option canvasTools=true` and `--option labels=true` the same way. Where the recording does
  not hold one of them, the video is made without it and the answer says why.
- Four things that were asked for are decided and are not built, and a fifth is already done.
  The 3D view has no bloom. A shape or a connector glows by a soft halo that is drawn with it, in
  the flat view, in 3D and in a picture or a film of the stage. A pass over the whole picture is
  not added, because the stage draws without one, and every picture and the viewer of embedded
  diagrams would have to carry it too. You cannot add lights, fog, reflections or materials: the
  3D view has one lighting, balanced so that a colour shows as you picked it. To show a shape that
  gives light, make it glow. In one batch of operations, an id that an operation removed stays
  refused until the batch has ended; the next batch can use it. There is no pixel font and no
  banner shape: a label is set in the usual font or the monospace font, and the Title of the pack
  Text blocks is one large line in the monospace font. The dark band behind the small title of a
  zone is gone since 0.5.0: the edge round the letters has the colour of what lies under them,
  the floor of the zone, its tab or the canvas.
- While you play a recording back in Record, the corner has `Pause` and a slider beside `Stop`.
  `Pause` holds the recording at one moment and `Play` runs it on. Drag the slider, or press the
  arrow keys on it, to go to any moment. Space pauses and plays too, and Esc still ends the
  playback. With the `Pointer` or the `Commands` tick on in the Export window, the playback also
  shows the recorded pointer and the name of each command you chose; the `Grid` tick is for the
  video alone. Every tick there is kept as soon as you turn it, so you do not have to save a
  video first. `Start or stop recording` in the list of commands starts a recording while Record
  is on, and stops the one that is running.
- When `removeSteps` of `setScenario` takes more than six steps of a story away at once, the answer
  describes the first six in the order in which they were named and counts the others, with the
  looks of shapes that they held. The described steps keep within 16,000 characters together: a
  step that does not fit is counted too. Of the steps that were told on the row of a removed step,
  six are said and the others are counted. Where six steps or fewer of an ordinary story go, each
  is described. Every named step is removed, whichever of them the answer describes.
- A new page, `docs/record-videos.md`, explains Record and how to use it: the file formats and their
  sizes, the options that add the pointer and tools to the video, where recordings are kept, how to
  play an earlier one, and what an agent or a script can do. `docs/README.md` lists the page, and
  the README links it under Export formats.
- `Monospace font` and `Usual font` in the list of commands work on connectors too. Select one or
  more connectors and pick `Monospace font`: each label is set in the monospace font, where every
  letter is as wide as the next, on the stage and in a diagram saved as SVG, PDF or a PowerPoint
  deck. `Usual font` gives the usual font back. Each is one step of Undo, also with texts, notes
  and connectors selected together.
- The tutorial "A factory from the keyboard" shows a small clip of each task being done, beside the
  words of the task, as eight other tutorials do. A clip shows the list of commands with the word
  typed into it, then what the app does. To hide the clips, open Tutorials and switch off "Show a
  clip of each task".
- A picture in the icon set of a pack can hold a short word. In `iconSet/<concept id>.svg` write a
  `<text>` element with plain letters on one line, 40 at the most and 200 in a picture. Superglass
  draws the word as the outlines of its letters in its own monospace font, in the flat view and
  raised in 3D, and `superglass pack check` says how many words became paths. A word that cannot be
  kept whole leaves the icon set out, in a line that says why. In the Library, where a picture is
  small, a word is too small to read. The words are not kept as text, so a search does not find them.
- The list of what changed between two versions of a drawing, which the agent in the chat reads
  before each turn, says four things more: that a zone took corner brackets for its wall or a tab
  for its title, and that a shape took a prompt or the inks of a shell, or gave one of them up.
- A zone that shows its title on a tab keeps the tab when you save the diagram as SVG, PDF or a
  3D model file.
- A new Terminal shows its commands and their answers in two colours: each command in the text
  colour with a green `$`, each answer in grey. To set this by hand, select a text or a note in
  the monospace font and open the list of commands: `Colours: By kind` gives it the two colours
  and `Colours: One` gives it one colour again. The one that holds is ticked, and each is one
  step of Undo. A Terminal in a drawing that you saved before keeps its one colour until you
  pick `Colours: By kind`.
- Zoomed far out, a zone whose title is on a tab keeps its tab. The small readable title sits on
  a small plate in the tab's colour, in the place the title has when you zoom in, in the flat
  view and in 3D seen from above. Before, the tab went away as soon as the letters were too small
  to read. In a tilted 3D view the plate would stick out of the zone's corner, so the title
  stands there without one. The same goes for a zone turned by a quarter, for a title that
  stands above or beside its zone instead of in the corner, and for a pill, a circle and a zone
  whose round corner cuts into its tab, where the small plate would not fit on the round floor.
- A note or a text that shows commands and answers in two colours keeps those colours when you
  save the diagram as a PowerPoint file too. A long line that PowerPoint wraps keeps its colour
  on every line.
- A note or a text that shows commands and answers in two colours keeps those colours when you
  save the diagram as SVG or PDF. A long line that wraps keeps its colour on every line.

## 0.12.0

- A zone with a picture on its floor can show its title on a tab too. Over the picture the tab is
  solid, in the colour of the canvas, so the lines of the picture do not cross the title. It takes
  the place of the small plate that such a title lies on without a tab; a zone without a tab keeps
  that plate.
- The title of a round zone can lie on a tab too. On a zone with a large corner radius, on a pill
  and on a circle the tab follows the round floor of the zone and stays inside its outline, in the
  flat view and in 3D. Select the zone and pick `Zone title on a tab` in the list of commands, as
  on any zone.
- Google Cloud services has one more shape, thirty in all: Secret Manager, which keeps passwords,
  certificates and other secrets on Google Cloud, with a sign of its own: a sheet with a keyhole.
  In the Library type Secret Manager whole, or type "/" and Google Cloud Secret Manager. A shorter
  typing, such as "secret m", finds the shape that it found before. add-shape takes the name Google
  Cloud Secret Manager, and a draw.io icon of Google Cloud named secret_manager opens as that shape.
- A note or a text can show commands and their answers in two colours, like a terminal. An agent
  or a script says `"inks": "shell"` in the `style` of a shape, by `addShape`, `updateShape` and
  `updateWhere`. The first line, and every line that begins with the prompt of the shape, is
  drawn in the text colour with its prompt in green; the other lines are grey. `"none"` or `null`
  gives one colour back, and the outline says `inks "shell"` on the line of such a shape. Not yet:
  there is no command for it in the app, a new Terminal still comes in one colour, and SVG, PDF
  and PowerPoint files draw the label in one colour.
- In the simple UI, what Superglass has to say as a page starts now stands at the right of the
  place line when the page appears, however long the page took to load: that the diagram kept
  in this browser was damaged and set aside, that a diagram was restored with repairs, or that an
  example named in the address does not exist. Its reading time begins when the line shows it.
- Google Cloud services has one more shape, twenty-nine in all: Cloud VPN, an encrypted tunnel
  between your own network and Google Cloud, with a sign of its own: a padlock on a line between
  two ends. Type "/" and Google Cloud VPN, or open the Library by pack. add-shape takes the name
  Google Cloud VPN, and a draw.io icon of Google Cloud named cloud_vpn opens as that shape.
- You can now put the title of a zone on a tab yourself. Select one or more zones, open the list
  of commands and pick `Zone title on a tab`. The row is ticked while every selected zone has the
  tab; pick it again to take the tab off. One Undo takes it back. A zone with cut corners or turned by
  anything but quarter turns keeps your choice and shows no tab yet.
- An agent or a script can now put the title of a zone on a tab and take it off:
  `"titleAs": "tab"` in the `style` of the zone, by `addShape`, `updateShape` and `updateWhere`;
  `"corner"` or `null` takes the tab off. It works in a batch of operations, by the tools of the
  MCP server and by `superglass apply`. The outline of the diagram says `title on a tab` on the
  line of such a zone.
- Adding a shape to a pack that comes with the app: `npm run packs:make` now writes, in one run,
  every file that is made from the shapes' files: the packs' pages, the kept lists and the count
  of shapes in `docs/extensions.md`. It ends with one sentence that says how many lines it added
  and names any older shape that it changed. `builtin/README.md` lists the steps and what to
  decide first.
- Adding a shape to a pack that comes with the app: put its file at
  `builtin/<pack>/shapes/<id>.json` in a clone and run `npm run shape:owes` before you touch
  anything else. It says, one finding a line, what the app makes of the file, which shape already
  wears its sign, what its name finds today, which AWS services run the same way, and which files
  a command or you will change. It writes nothing.
- The tutorial "Build a story" shows a small clip of each task being done, beside the words of the
  task, as seven other tutorials do. To hide the clips, open Tutorials and switch off "Show a clip
  of each task".
- A recording in which you add a picture is saved with that picture in every frame from the moment
  you added it, as MP4, WebM and GIF, and a GIF keeps the colours of the picture: a shape with a
  picture, a picture on the top of a shape, the picture of the canvas and a picture on a sticky note.
- With a slot of a factory drawing selected, the part "What it needs" now ends with a short list,
  "Not in the definition file:", of what "Save the definition as a file" leaves out of that slot,
  in the sentences that the save itself says, such as a need that the slot cannot have. Before,
  the message of a save named how many things it left out and the first alone. The list stands
  in the right bar, in the dialog of the shape's options and in the simple UI. A slot of which
  nothing is left out shows no list.
- In Story, where a step makes a shape look different, the tab now says how long that lasts.
  Under Shapes that look different at this step it reads: A look stays until a later step says
  As drawn. To end a look, go to a later step, select the shape and press As drawn.
- An SVG file that you drop, add or paste, or choose to replace the picture of a shape, keeps its words:
  each `<text>` element is drawn as the outlines of its letters in the app's monospace font, flat in 2D and
  raised in 3D. One line of plain letters, 40 an element and 200 a file. A message says that the words were
  drawn in that font, or why a word was left out (words inside a `<tspan>`, as some drawing tools write
  them, are left out); a file of more than 300,000 characters, or one with a CDATA section or declarations
  in its DOCTYPE, is read without its words, and the message says only that text was left out. For the
  exact lettering of the file, convert its text to outlines in a drawing tool first. The picture of a pack
  still leaves words out.
- In a narrow window the Export window shows both sizes of a recording, As recorded and Full HD,
  under the word Size: side by side, or one above the other where your interface text is larger.
  Tried in Chromium at every text size.
- Where you save a recording, the Export window now says under the ticks what the video holds: the
  canvas only, with ticks that add the pointer and tools. When a tick is missing for a recording, one
  more sentence says why, for example that no pointer movement was recorded. Tried in Chromium.
- Google Cloud services has one more shape, twenty-eight in all: Cloud Interconnect, a direct line
  between your own network and Google Cloud, with a sign of its own: a building joined to a cloud.
  Type "/" and Google Cloud Interconnect, or open the Library by pack. add-shape takes the name
  Google Cloud Interconnect, and a draw.io icon of Google Cloud named cloud_interconnect opens as
  that shape.
- Google Cloud services has one more shape, twenty-seven in all: Cloud Armor, with a sign of its
  own, a gate with bars. Type "/" and Google Cloud Armor, or open the Library by pack. add-shape
  takes the name Google Cloud Armor, and a draw.io icon of Google Cloud named cloud_armor opens as
  that shape.
- After a film ends, the view stays where it was when you pressed Play, also on a busy computer.
- A zone can show its title on a tab. A drawing file that says `"titleAs": "tab"` in the `style` of
  a zone opens with the title on a small plate in the zone's top-left corner, in the flat view and
  in 3D, whatever the zone has round it: its wall, dashes, dots or corner brackets. Nothing in the
  drawing moves, and a copy and paste keeps the tab. The command `Zone title on a tab` sets it;
  the Design tab has no row for it. Not yet on a zone with cut corners or on a zone turned by
  anything but quarter turns: these show the title in the corner with no tab. So do a saved SVG, PDF, PowerPoint deck and 3D model file. An
  older copy of the app keeps the word in the file and draws the title as it does today. Zoomed
  far out, and where names face the camera, the tab is not drawn.
- You can now set the sign that a text keeps before its first line, or take it off. Select a text
  or a note in the monospace font and open the list of commands: `Prompt: $` makes its first line
  always begin with `$`, and `Prompt: None` takes the sign off again. A shape that you change into
  a Terminal gets its `$` in the same step, and loses it when you change it into something else,
  so its name is what it was. A name that begins with the sign and no space, like `$5 fee`, keeps
  it. An agent or a script says `"prompt"` in the `style` of a shape, by `addShape`, `updateShape`
  and `updateWhere`; `null` takes it off, and the outline says `prompt "$"` on the line of such a
  shape. An operation that changes the kind or the concept of a shape and sends a label keeps the
  label that was sent.
- An agent can put words in a picture of its own: a `<text>` element in the `artSvg` of `addShape` or
  `updateShape` becomes the outlines of its letters in the app's monospace font, flat in 2D and raised in
  3D like the rest of the picture. One line of plain ASCII, 40 letters an element and 200 a picture; `x`,
  `y`, `font-size`, `fill`, `text-anchor` and `font-weight` are read, and the answer says first what was
  laid and what was left out. In 3D a word is raised a little by itself: all its letters stand at one
  height, one step above the highest filled part of the picture drawn before it (an earlier word is no
  part), and the element may say its own `data-raise`. Not yet: the words are kept as outlines, so nothing finds or edits them and the outline
  does not say them; to change them, send the picture again. A drawing file whose own artwork holds a
  `<text>` element still loses it when it is opened. Words in the picture of a pack are not read yet.
- An agent or a script can now give a zone corner brackets and take them off:
  `"frame": "brackets"` in the `style` of the zone, by `addShape`, `updateShape` and `updateWhere`;
  `"whole"` or `null` takes them off. Dashes that an agent lays on such a zone take the brackets
  off, as the row "Dashes" of the Design tab does. A zone added with `"dash": "solid"` is solid,
  also a Trust boundary, which draws dashes by itself. It works in a batch of operations, by the
  tools of the MCP server and by `superglass apply`. The outline of the diagram says
  `corner brackets` on the line of such a zone.
- `superglass pack install <folder>` typed where there is no workspace folder now shows the folder
  and the card of each pack first, and then says that there is no workspace folder. So a folder
  that holds view or rule files and no pack tells you there too where they go. Nothing is
  installed, and the command ends with exit code 3.
- A drawing saved as a 3D model file (.glb) now shows the corner brackets of a zone as the app does
  in 3D: four low corner pieces with the floor open between them. They follow round and cut corners,
  and a zone that says brackets and a dash shows brackets. The file of a drawing with no such zone
  does not change.
- A zone with corner brackets is saved with them. Save the drawing as SVG, PDF or slides and the
  zone shows its four corner brackets where the flat view draws them, round a round corner and
  along a cut one. In slides each bracket is a shape of its own that you can select.
- An MCP session that ends at a very long message now says why. A message to the MCP server is 10 MB
  at the most. When a longer one arrives, the session ends, the MCP process ends with an exit code
  that is not 0, and its log says: "The session ended because a message was longer than 10 MB. Send
  a large text as the path of a file instead." Nothing new shows in the app.
- A new Terminal from the pack Text blocks keeps its `$`. Type over its words, or have an agent
  send new ones, and the first line that is not empty still begins with `$`. Empty it and the `$`
  alone stays. A Terminal that is already on a drawing does not keep it: its `$` goes when you
  type over it. Not yet: a name that a step of a story gives a Terminal is shown as it is
  written.
- An agent or a script can now say how the name of one shape is shown, whatever the drawing says
  for the other shapes: `"labelMode": "flat"` or `"billboard"` in the `style` of the shape, by
  `addShape`, `updateShape` and `updateWhere`, and `null` gives the shape back to the drawing. It
  works in a batch of operations, by the tools of the MCP server and by `superglass apply`. The
  outline of the diagram says `name floats` or `name lies flat` on the line of such a shape.
- A new Title from the pack Text blocks stands up and faces you in 3D, so its words read from
  every side. A Title that is already on a drawing stays flat. To lay a Title down, select it
  and run "Label: Lie flat" from the list of commands; "Label: Face the camera" stands one up.
  Not yet: a Title is as small on the screen as the camera is far away, and a 3D model file
  draws every Title lying flat.
- An agent can read whether the moving lines on your page are held, without turning anything:
  `get_view`, `superglass view <diagram>` and the view of a diagram over the API say it last in the
  line `Switches of the page:`, again after every turn. The API and `superglass view <diagram> --json`
  also say it as `moving` in `switches`. Where your page holds every line still whatever the switch
  says, they say that the lines stand and not why. Nothing new shows in the app.
- An extension file (a view, a rule and the like) that could be added and that you only copied into the
  `extensions` folder of a workspace yourself now says what to do.
  File, Extensions, `superglass extension list` and the `get_extensions` tool list that file under
  "Files that could not be read" and say that it was copied here and is not added: a person can move it
  out of the folder and add it with "Add from a file". A copied file that would be refused if you added
  it shows its own fault there instead. An extension that was added still travels with its folder.
- Google Cloud services has four more shapes, twenty-six in all: Cloud Tasks, Cloud Scheduler,
  Workflows and Apigee. Type "/" and a name such as Google Cloud Tasks, or open the Library by pack.
  add-shape takes a name such as Google Cloud Scheduler, and a draw.io icon of Google Cloud named
  cloud_tasks, cloud_scheduler, workflows or apigee opens as that shape. The shapes are our own
  drawings.
- Settings, Agent, Connections: every pick in the open list of voices of a speech service stops the
  sound of Hear it, also a pick of the voice that is sounding.
- You can give a zone corner brackets in the Design tab. Select one or several zones and open Look:
  the row "Dashes" under Border has a fourth picture, Corner brackets. One press lays them on every
  selected zone and takes its dashes off, and one Undo takes that back. The command "Next zone
  dashes: solid, dashed, dotted, corner brackets" in the list of commands goes round all four.
- A drawing with cut corners is saved with them. A box, a rounded box and a zone whose style says
  `"corner": "cut"` now have all four corners cut straight in a saved SVG, PDF and PowerPoint
  deck, as in the flat view: the border, the wall and the dashes of a zone, a fill that runs
  from one colour into another and the ends of connectors follow the cut. In a deck such a shape
  is a freeform shape, and the title of such a zone is a text box of its own. A drawing without
  cut corners is saved unchanged, byte for byte.
- A drawing saved as a 3D model file (.glb) now shows cut corners as the app does: a box, a rounded
  box and a zone whose style says `"corner": "cut"` are saved with all four corners cut straight,
  the wall of a zone goes round the cut, and a connector that ends at such a corner ends on the
  shape.
- A drawing saved as a 3D model file (.glb) now shows words in the monospace font in that font, as
  the app does: the name of a shape, the lines of a note or a text, and a connector's label. Every
  letter is as wide as the next, so columns line up, and the line stops at a connector's label on
  both sides. Words with a letter that the font does not have keep the usual font. The file holds
  its words as pictures and carries no font.
- You can now choose cut corners in the app. Select a box, a rounded box or a zone: the row Corner
  radius of the Design tab has two small pictures, Round and Cut. A press cuts all four corners of
  the selected shapes, or rounds them again, and one Undo takes it back. A plain box needs a radius
  before its cut shows, and the row says so. An agent or a script does the same with
  `"corner": "cut"` in the `style` of `addShape`, `updateShape` or `updateWhere`; `"round"` or
  `null` gives round corners back.
- An agent, a script and the command line can stop every moving dash and pulsing glow on your page
  and start them again: the view action `{ "type": "view", "moving": false }`, the MCP tool `set_view`
  with `moving`, and `superglass view <diagram> moving off` (`true` or `on` starts them). It presses
  "Stop pulsing and moving" for you, so you see its sentence and its tick. Your drawing is not
  changed, and loading the page again starts the lines.
- An agent that reads a drawing is now told of cut corners and of a gradient of the canvas. The
  outline says `corners cut` on the line of a shape. On the line of the settings it says the two
  colours of the gradient and its direction:
  `canvas gradient #204060 into #e0c080 rightward`. The list of what changed between two
  versions says a line when the corners of a shape were cut or rounded and when a gradient of
  the canvas came, changed or went.
- A repository that holds extension files (a view, a rule and the like) at its top and no pack now
  says where they go.
  `superglass pack install owner/repo` and the install dialog say how many extension files lie at the
  top of the repository and how to add each: download it from GitHub, then File, Extensions, "Add from
  a file", or `superglass extension add <file>`.
- A drawing saved as an SVG file now shows the gradient of the canvas: the page of the file runs
  from the first colour into the second, downward, to the right, upward or to the left, as the
  drawing says. The pictures of the design document and the small picture of a diagram inside a
  shape show it too. An SVG saved see-through, or over another page colour, shows none. A PDF,
  slides and a 3D model file still show the one colour and say so.
- A zone can have corner brackets as its frame: four low corner pieces in place of the wall, with
  the floor open between them, in the flat view and in 3D. You can also write them in the drawing
  file: `"frame": "brackets"` in the style of a zone. Copy and paste keep them. An arm is a
  quarter of the zone's short side; along the long side of a long zone it is an eighth of that
  side, up to three times the short arm. A bracket is a low kerb, like the dashes, not a piece of
  wall. Solid, Dashed and Dotted in the row "Dashes" of the Design tab take the brackets off. An
  older copy of the app and the published
  viewer of embedded diagrams keep the word and draw the usual wall. A drawing whose zones already
  say this word draws brackets from now on, also where they say a dash. A zone with walls not
  shown and a border width of 0 shows no frame, as with dashes.
- "Stop pulsing and moving" holds every moving dash and every pulsing glow of the page still. Find
  it in the list of commands and under View, Canvas; a tick shows while they are held. Run it again,
  or load the page again, and they move on. Your drawing is not changed, and Play and a run are not
  paused by it.
- Azure services has seven more shapes, forty-one in all: Entra ID, Managed Identities, Monitor,
  Application Insights, Log Analytics, Foundry and Machine Learning. Type "/" and a name such as Azure
  Monitor, or open the Library by pack. Typing fou, foun or found now leads to Microsoft Foundry, and
  in the Library analytics leads to Azure Log Analytics. add-shape takes a name such as Azure Log
  Analytics. The shapes are our own drawings.
- Settings, Agent, Connections: under an open list of voices of a speech service, Hear it lets you
  hear the voice that is marked. A press sends that service one fixed sentence of the app with that
  voice, and a second press stops it.
- An agent or a script can give the canvas a gradient: `setSettings` takes two colours and a direction
  (`backgroundFrom`, `backgroundTo`, `backgroundDirection`), and `"backgroundTo": null` takes the gradient
  off again. It works through the API, the MCP tool `apply_ops` and `superglass apply`. Under the looks Dark
  and Neon it waits, as the command "Add a gradient to the canvas" does.
- Two new entries, Code block and Terminal, put several lines in the monospace font on a drawing
  in one step, on a pale or a dark ground. Every space is kept and the lines start at one left
  edge. Write spaces, not tabs: a tab, or a letter that the monospace font does not have, puts the
  whole block into the usual font. Type "/" and code block or terminal, or pick one in the Library
  under Text blocks. An agent
  adds one by its name or by the id `text-blocks-code-block` or `text-blocks-terminal`, with its
  own lines as the label and a line break between two lines. Typing terminal after "/" now brings
  the Terminal first and Terminal agent second. Each is an entry of the Library, an ordinary note
  with its font, its ground and its size set, not a new kind of shape: every file, export and
  older copy of the app reads it as a note. The letters are of one colour: there are no colours
  of a language.
- A connector's label in the monospace font is saved in that font. A drawing saved as an SVG, a PDF
  or a PowerPoint file now shows such a label as the app does: every letter as wide as the next, on
  a background as wide as the words, and the line stops at the words on both sides.
- A pack whose `superglass-pack.json` lists `views` or `rules` under `brings` now says where such
  files go: views and rules do not come in a pack, and each file is added with File, Extensions,
  "Add from a file", or `superglass extension add <file>`. The pictures and shapes of the pack
  are taken all the same.
- A box, a rounded box and a zone can have their corners cut straight. Write `corner` into the
  style of the shape in its drawing file, beside its radius, for example
  `"style": { "radius": 24, "corner": "cut" }`. All four corners are cut by that radius, in 3D
  and in the flat view, and in a picture. The outline, the highlight, the glow, a fill
  that runs from one colour into another and the ends of connectors follow the cut, and a click
  beyond it misses the shape. With no radius a rounded box and a zone are cut by the corner they
  have by themselves, and a plain box stays square. An older
  copy of the app keeps the word and draws the corners round.
- Settings, Agent, Connections lists the speech services, ElevenLabs and Cartesia, where your server
  says which it has. A service says Ready when you started the server with your key for it, and
  names the variable to set when you did not. Press List voices on a ready service and choose a
  voice: "Have ElevenLabs read the last answer" and "Have Cartesia read the last answer" then read
  with the voice you chose. The first row of the list goes back to the first voice.
- When a program sends your page one list of view actions, the playback actions of the list and the
  slides that it turns begin 16 runs at the most. An action that would begin one more answers that its
  run was not begun and that it should be sent in a next request. Your own keys and commands are never
  counted or refused.
- A folder that holds view or rule files and no pack now says where they go. `superglass pack install`,
  `pack check` and `pack list`, the row under Your packs in Settings, and the install dialog say how
  many extension files the folder holds and how to add each: File, Extensions, "Add from a file", or
  `superglass extension add <file>`.
- Settings, Agent, Connections now shows the two commands for Gemini CLI too, when you choose it and
  it is not installed: the one that installs it and the one that signs in, each with a button that
  copies it. Gemini CLI is not tried with the app.
- The glow of a connector can be set pulsing by hand. Select a connector that glows: a new row
  "Pulsing glow" makes its glow slowly fade and come back, or stand still. The row shows only for
  a line that glows. A line moves in one way at a time, so on a dashed glowing line "Moving
  dashes" goes Off when the glow pulses. A line that is set to pulse and has no glow says that it
  has nothing to pulse.
- The canvas can have a gradient: it runs from one colour into another. Press Ctrl+K (Cmd+K on a
  Mac), type "gradient" and choose "Add a gradient to the canvas", or right-click the empty canvas
  and choose it under "Canvas colour". The canvas then runs downward from its colour into a shade
  of it. While it does, the row "Canvas colour" of the Design tab shows the two colours, four
  arrows for the direction and "Remove", and the same command reads "Remove the gradient from the
  canvas". The gradient fills the window behind the drawing in both views, in a PNG, in a film and
  while presenting, and a canvas picture lies over it. The plates and the glow of connectors keep
  the one colour of the canvas over it, and a see-through picture or a picture over another colour
  shows no gradient. Under the looks Dark and Neon the canvas has the colour of the look, and the
  command waits until you choose "As drawn".
- A factory definition file opens whole. Its constraints, its preferences and the values of its
  scopes open as facts of the card, what a slot states differently for a value as a fact of that
  slot, and each standing check as a shape on a layer named Standing checks. Save the definition
  again and the file holds them.
- The dashes of a connector can be set moving by hand. Select a dashed or dotted connector: a new
  row "Moving dashes" under Dashes switches its moving dashes on and off. The row shows only for
  such a line. If you make a moving line solid, the row stays and says that a solid line has no
  dashes to move.
- A drawing saved as SVG, PDF, PowerPoint or a 3D model file shows a connector label that has no
  text background as the app shows it: the words alone, and the line stops at them on both sides.
- In a picture of a 3D diagram whose labels face the camera (`superglass screenshot`, a saved PNG,
  a copied picture), two labels no longer cover each other: the label of the later shape is small
  plain words beside its shape. Where no place is free the label stays. The window of the app, a
  video and an embedded diagram keep every label on its tag.
- A batch of operations that asks for more work than one batch may do is refused at the operation
  that took it past, and the answer says what to send instead.
- A GIF that a script makes can be a full 60 seconds long:
  `superglass export <diagram> --what recording --script steps.json --out tour.gif --duration 60`,
  or the same through the API and the export tool of your agent. Asking for exactly 60 seconds
  ended in an error before.
- A saved recording of the 3D view can show the move arrows of several selected shapes. Turn on
  Handles in the Export window: where you had two or more shapes selected, the video draws the
  green, red and blue arrows and the small square between them at the middle of the shapes, and a
  group wears them beside its frame. A recording you made earlier shows them too. The arrows are
  drawn even where Show the move arrows was off while you recorded. The video still does not show
  the handle that changes the height of several shapes, the arrows beside a single shape, or the
  bars and menus of the app.
- If you start the server with a key for Cartesia, the list of commands has "Have Cartesia read the
  last answer": it reads the beginning of the last answer with Cartesia, as "Have ElevenLabs read the
  last answer" does with ElevenLabs. A command whose service has no key is greyed and names the
  variable to set.
- A connector that glows can now pulse: its glow slowly fades and comes back while the drawing is
  open. Ask your agent to make a glowing line pulse. It holds still in a picture, a film and an
  embedded diagram, where your computer asks for less motion and on a very large drawing.
- When a program sends your page a list that sets the same thing several times in a row (the speed of
  a scenario, a what-if), the page does the last one. Each earlier one answers that a later one decides.
- The label of a connector can stand with no background behind it. Select a connector and press
  "No text background" in the row Text colours, or run the command of that name; a second press
  draws the background again. The words then stand straight on the page and the gap in the line
  stays. An agent sends `"textPlate": "none"` in the style of a connector and reads
  `text plate none` in the outline; `null` draws the background again. Two versions of a drawing
  that differ only in the capitals of that word are told as a change. A diagram file says the same
  property, and a file that says `"none"` under `textBackground` still opens the same way. An older
  copy of the app, from release 0.4.0 on, keeps the property through a save and draws the
  background.
- A batch of operations that copies a shape many times is carried out much faster, and every copy
  stands where it stood before.
- A search of the catalogue for `block` (`superglass catalogue --search block`, or `get_catalogue`
  for your agent) now lists the person in the loop before Title. Title, which has the word only in
  the name of its pack, Text blocks, comes under the shapes that have it themselves.
- A name that your agent or a script gives a shape, a layer or a diagram in a view command may
  hold 20,000 letters. A longer one is refused in one sentence that says which field it was in and
  how long it is.
- Settings, Packs and File, Extensions now count AWS services, with its 762 shapes, among the packs
  that come with the app.
- A video made by a script can be asked in the size of a slide, 1920 × 1080 pixels. One command:
  `superglass export <diagram> --what recording --script steps.json --out tour.mp4 --option viewport.width=1920 --option viewport.height=1080`.
  Over the API and for an agent, `viewport` with `width` and `height` goes in the options, beside
  `script`. Without it the video is 1600 × 1000 pixels.
- Your agent can now make the dashes of a connector move, or stop them, and is told which lines move
  and which stand still. Two versions of a drawing whose lines differ only in the capitals of that
  word are now told as a change.
- Ask your agent for a shape of a pack you installed and it now arrives with the pack's own picture, the
  same as when you pick it yourself. A picture that is not in Superglass's artwork format still arrives as
  the plain outline, and the agent is told so.
- The example "AI software factory" opens a little larger in the flat view, so that every name
  can be read, also in a window 720 px high. Nothing of the drawing changed.
- When your agent shows you one of the 40 runs of a load, it shows another run at most once in
  two seconds, and eight times until you press a key or click on your page. A request beyond that
  changes nothing on your stage, and the agent tells you so. Your own commands are never held.
- Your agent can say how your page stands without changing it: dark or light, whether the signs
  for waiting work are drawn, and whether the spotlight of a talk is on. It reads; nothing is
  turned. You can also ask it to show the worst, the typical or the best of the 40 runs of a
  load, or to go back to the scenario's own run. Your stage then plays that run, or the agent
  says why not: the 40 runs are counted in Simulate, and where they are not counted yet it says
  what to open first. Nothing is written into the drawing. At the command line,
  `superglass view <diagram>` prints how the page stands and
  `superglass view <diagram> scenario --luck worst` shows a run.
- If you have a key for Cartesia, start the server with it in `SUPERGLASS_CARTESIA_API_KEY` and the
  server can have a line of text read aloud by Cartesia, as it can by ElevenLabs
  (`POST /api/voice/aloud`). Without the key nothing leaves your computer. The command
  "Have ElevenLabs read the last answer" reads with ElevenLabs alone. SECURITY.md says what is sent
  and what Cartesia may keep.
- Settings, Agent, Connections has a **Try it** button beside the list of agents. One press starts
  that agent once for one short question, and the part then says that the agent answers, or why not
  in one sentence. It uses the agent as one chat message would.
- A factory that you drew by hand with the Open Factory Spec shapes is written out whole:
  `superglass export DIAGRAM --what open-factory --out FOLDER` now also writes
  `automations/NAME/automation.md`, `scorers/NAME/scorer.md` and `benchmarks/NAME/suite.yaml`. A line
  says what an automation starts and what a scorer or a benchmark judges. You type the triggers of an
  automation and the labels of a scorer as one fact each, such as `github issue_labeled` and
  `pass 1; fail 0`.
- The example "A handbook team's page line" opens so that every name and every sign on a shape
  can be read, also in a window 720 px high. It opens on a saved view of its own, "Overview",
  which is also its one slide when you present it in Basic. A copy of the example that you saved
  before opens as you saved it.
- A saved recording can show the handles of a picked loop and the view cube. Record, click a loop
  to pick it, turn the 3D view; press "Save…" and, in the Export window, turn on the tick Handles.
  The video then shows the round handle on each end of the picked loop (in the flat view also the
  small square outside each arch and the dot of each point that bends a side) and, in every
  picture taken in the 3D view, the view cube in its corner, turned as the view was at that
  moment. For a recording in the 3D view that holds nothing else the tick reads View cube. With
  the tick off the video shows none of these. No video shows the bars and menus of the app.
- A new entry, Title, puts one large line in the monospace font on a drawing in one step: type "/"
  and title, or pick it in the Library under Text blocks. An agent adds it by the name Title or by
  the id `text-blocks-title`, with its own words as the label. To put the pack Text blocks on the
  left bar, tick it in the Library. A Title is an entry of the Library, an ordinary text shape with
  its font and size set, not a new kind of shape: every file, export and older copy of the app
  reads it as a text.
- In a tutorial, the card with a clip stands where it covers no shape of the drawing. Where the
  window has no such room the card is narrower and shows no clip: rest the pointer on the card,
  or move the keyboard into it, and the clip opens beside the card.
- The tutorial "Story: tell one piece of work" shows a small clip of each task being done, beside
  the words of the task, as six other tutorials do. To hide the clips, open Tutorials and switch
  off "Show a clip of each task".
- The pages for the command line, the API, the MCP tools and the agent skill now say how a program
  makes a video of a drawing by a script: what a step holds, the four kinds of view command, the
  bounds of one request and what such a video never shows. Start at "A video made by a script" in
  `docs/api.md`.
- An export request or a list of view actions sent to the server may weigh 16 MB. A larger one is
  refused in one sentence, and the command line always shows that sentence.
- A factory that you drew by hand with the Open Factory Spec shapes is written out with its Factory
  runners, Webhook sources and Skills too: `superglass export DIAGRAM --what open-factory --out FOLDER`
  writes `runners/NAME.yaml`, `webhooks/NAME.yaml` and a `SKILL.md` for each. A line to a runner says
  where a worker runs, and a line from a worker to a Skill makes it the skill of that worker.
- A saved recording can show what you pointed at. While you record, rest the pointer on a shape or
  a connector, or click a loop to pick it; press "Save…" and, in the Export window, turn on the
  tick Handles (it reads Handles and grid for a drawing that shows its grid). The video then
  shows the highlight of the shape or the connector for as long as the pointer rested on it, and
  the picked loop in the colour of a selection with the dashed ring round the shape it starts
  from. The tick is offered for such a recording even where nothing was selected. A recording
  made before this holds none of it. A video still does not show the bars and menus of the app.
- The example "A bike share's data flows, with trust boundaries" opens so that every name and
  sign can be read: the id of each mark, and of each row of its three legends, stands beside it.
  The legends stand side by side under the drawing, clear of the control in the lower left corner
  of the window. A copy of the example that you saved before opens as you saved it.
- If you started the server with your own ElevenLabs key, ElevenLabs can now read the agent's last
  answer to you: open the list of commands, type "eleven" and run "Have ElevenLabs read the last
  answer". The first lines of that one answer are sent when you press, and a line that looks like a
  secret is left out. Nothing is sent by itself, while you present or record, or for an answer you
  did not ask for yourself. Quiet on the sign stops it.
- A large batch of shapes without positions is answered at once: an agent can add thousands of
  shapes in one go, and each shape stands where it stood before. A batch that would search too long
  for free spots is refused with one sentence that says what to send instead: give the shapes a
  position, or send the batch in two parts.
- An agent that reads a drawing is now told which connectors have moving dashes, and the list of
  what changed between two versions says when that was switched on or off.
- The list of the packs that you installed stays short enough for your agent to read: 48,000
  letters at the most. Where your packs say more, the last packs of the list stand without their
  sentence, the list says how many, and each is still asked for by its id. An agent that asks for
  a shape of one of your packs by a name is now told where the ids of those shapes are listed.
- Ask your agent to make your page dark or light, to hide the signs for waiting work or show them
  again, or to turn the spotlight of your talk off or on. Your page does it at once, as your own
  command does, or the agent tells you why not; no program turns the same switch twice within two
  seconds. It is done only while you neither present nor
  record a take, and the agent in the app does it only while it answers a message that you typed
  yourself. Your browser keeps the switch as after your own press, and nothing is written into the
  drawing. At the command line, `superglass view <diagram> scenario` with no scenario after it
  takes `--speed`, `--work none`, `--send-one` and `--route` and leaves the tab where it is.
- `superglass export <diagram> --what recording --format mp4 --out tour.mp4 --script steps.json`
  makes the video of a script from a file, or from what is piped in with `--script -`. A file of
  more than 2 MB is refused, and so is `--script` given twice.
- Your agent, or any program, can make a video of a drawing with nobody at the screen and no tab
  open. It sends a script, a list of timed steps, with the export of a recording:
  `superglass export <diagram> --what recording --format mp4 --out tour.mp4 --option
  script='[{"at":0,"actions":[{"type":"view","preset":"top"}]},{"at":2,"actions":[{"type":"view","preset":"iso"}]}]'`
  (also gif and webm). A step says its second in the video ("at") and what the view does then:
  move the camera, go to a phase, show some shapes alone or put layers in focus. If you set the
  length of the video ("duration"), the last step must come before its last picture, or it
  would never show. The video cuts from one step to the next: the camera does not fly and shapes
  do not slide. The drawing is not changed and no recording is kept.
- On a PowerPoint slide a zone with a large corner radius keeps its sign inside the round corner,
  and so does the title of such a zone that is turned by a quarter or a half turn. In a zone with
  little room beside its sign both move in less. In a zone barely larger than its sign, or turned
  to any other angle, both stay where they stand with no corner radius.
- The two messages of Move to layer now shorten a long layer name, as the other messages about
  layers do.
- A line that the server sends to a speech service now goes without more kinds of keys and tokens:
  keys of more services, a key hidden behind characters that draw nothing, a long run of letters and
  digits that is no word, and a key split over two lines. One sentence is spoken in their place. This
  matters only where you started the server with your own ElevenLabs key, and the check is still a
  help, not a promise.
- `superglass doctor` waits 15 seconds at the most for a server to say which agents it has, then
  says so in one line and goes on; `superglass start` waits the same. In the report of `doctor`,
  every name, note and folder that a server answers stands on the line of its own check.
- The tutorial "A first factory" shows a small clip of each task being done, beside the words of
  the task, as five other tutorials do. To hide the clips, open Tutorials and switch off "Show a
  clip of each task".
- An agent that adds a shape by a name with AWS in front, such as "AWS queue" or "Amazon topic", is
  told what AWS has for it first, the icon that AWS drew and then the service, and the general
  shape of that name right after them. Where only one or two services of AWS do the job of the
  shape, they come first too: "AWS function" is answered with Lambda and then the general shape,
  and so is "AWS functions". Where AWS has nothing for the name, or only a service that is a
  narrower thing than the name (as for "AWS IDE"), the general shape is still offered first.
- A narrow zone with round corners keeps its sign and the start of its title inside the zone.
  Where a zone has no room for its sign, the first letter of its title and both round corners, the
  two begin nearer the corner, at most where they begin in a zone with no corner radius: in the flat
  view and in 3D, and in an SVG, a PDF and a 3D model file. A PowerPoint slide of a drawing with
  such a zone is framed without the title that hung over the edge, so everything on that slide
  stands a hair further right; nothing moves against its zone.
- With the first phase shown, drag a zone by its body and a shape of the zone that only comes in
  with a later phase now moves with it, so the later phase still shows that shape inside its
  zone. The arrow keys and the handle already moved it.
- The page of a pack that you installed stays short enough for your agent to read, however much
  the pack says: it holds 72,000 letters at the most. For a very large pack the last shapes of
  the page stand by their id alone, the page says how many, and every shape can still be placed.
  The agent skill names the command that prints that page.
- A saved recording can name the commands you chose. Choose commands while you record, from the
  menu, a button, the left bar or the list of commands; press "Save…" and, in the Export window,
  turn on the last tick: it reads Commands, or Phase name and commands for a recording in which
  you were also on a phase. The video then writes the name of each command, with its group such
  as "View", on the dark panel at the bottom of the picture for as long as it takes to read. A
  video still does not show the bars and menus of the app themselves, nor a command that you ran
  with a single key that types a letter, a digit or a mark.
- Ask your agent to send a burst of packets through the data flow in Basic, to send one more piece
  of work into a run in AI factory, or in Story to light the whole route so far or only the step
  again. It does on your page what your own key or command does, and tells you what happened: how
  many packets went, that the piece of work was sent, what is lit, or why nothing was done. Nothing
  of it is saved, and a reload ends it. While you drag, type, have a window open, present or
  record a take, the agent sends nothing and says so. A program sends at most 50 pieces of work
  into one run; another scenario or a reload makes room, and the agent tells you so. The agent in
  the app sends a piece of work only while it answers a message that you typed yourself.
- A new pack of shapes, Identity parts, draws who may do what without naming a cloud: a Role that
  a person or a program takes on for a while, a Token that is a pass for a short time, a
  Permission for one thing that is allowed and a Group that shares what its members may do. Type
  "/" and the name, or pick one in the Library under Identity parts; tick the pack there to put it
  on the left bar. "policy" finds Access policy. In the list of commands opened without "/", a
  command comes first for "token" and for "group", with the shape right under it, and "iam role"
  finds the service of AWS.
- The tutorial "Scenarios: what work arrives" shows a small clip of each task being done, beside
  the words of the task, as four other tutorials do. To hide the clips, open Tutorials and switch
  off "Show a clip of each task".
- A saved recording can name the phase you were on. Press a phase while you record, press "Save…"
  and, in the Export window, turn on the tick Phase name under the others. The video then writes
  the name of that phase, with its place such as "Phase 2 of 3", on a dark panel at the bottom of
  the picture for as long as the phase was shown. The tick is offered only for a recording in
  which you were on a phase, and your browser remembers it. A video still does not show the bars
  and menus of the app themselves: it shows the canvas, with the pointer, the grid and the handles
  where you tick them.
- The page of a pack that you installed now tells your agent how to place its shapes: `superglass
  catalogue --pack <folder>` ends its list of shapes with one sentence that says how. When your
  agent places a shape that has a picture of its own in the pack, the answer says that the shape
  stands as its outline. The label that a pack gives its shape comes without most of the signs
  that cannot be seen, also when you place the shape by hand.
- Three more product shapes show a sign of their own in the Icon tiles set: OpenRouter a home
  router with two antennas, OpenCode its two letters, and Parquet files a sheet in columns.
  Until now each showed a general sign, such as two crossing arrows or a stack of sheets. The
  other icon sets are not changed. Saved drawings are not changed either and show the new sign.
- With a later phase shown, Arrange the shapes and Arrange this layer arrange the shapes that you
  see, each in the zone you see it in. The new places count from that phase on: earlier phases
  keep every shape and every connector as they were, and one Undo takes it back. With the first
  phase shown, hold Shift and drag a zone up or down in the 3D view: a shape of the zone that
  comes in with a later phase now goes along, as it does with the keys.
- `superglass doctor --try-agent` checks that your agent really answers. It asks the running app to
  start the agent that the chat starts with, once, for one short question. One more line of the
  report then says that the agent answers, or why not: it is not installed, nobody is signed in,
  it gave no answer in time, it was refused, or its program failed, with the first line that the
  program wrote in quotation marks. This uses the agent as one message of yours would, so `doctor`
  does it only when you type the flag.
- The pack Data parts has seven more shapes: a Column, an Index, a Schema, a Query, an Expiry, a
  Ledger and a Change stream. Type "/" and the name, or a word such as attribute, lookup, ttl,
  journal or cdc, or pick one in the Library under Data parts. A name typed whole brings the shape
  of that name first. For "cdc" the older shape Event stream still comes first, with the Change
  stream right under it.
- The title of a zone with round corners stands inside the zone. Give a zone a large corner radius
  in the Design tab and its title, with the sign before it, begins where the round corner ends: in
  the flat view and in 3D, and in an SVG, a PDF and a 3D model file. On a slide the title keeps its
  place. A zone with no corner radius, or with a radius up to the usual 14, does not change.
- Start the server with your own ElevenLabs key in `SUPERGLASS_ELEVENLABS_API_KEY` and it can have a line
  of text read aloud by ElevenLabs (`POST /api/voice/aloud`). Without the key nothing leaves your
  computer. SECURITY.md says what is sent and what ElevenLabs keeps.
- Ask your agent to raise a layer so that you can look under it: "raise the Data layer", "a bit
  higher", "let it down again", "put all the layers back". In the 3D view the layer goes up one
  step with the layers above it, as with Raise layer, and the agent tells you how far it is raised.
  Nothing of it is saved, and a reload ends it. While you drag, type or have a window open, the
  agent leaves the layers alone and says so.
- In a diagram in a web page a click or a tap on a shape that holds a diagram goes inside it: before,
  only the small mark in its corner did, which is hard to hit with a finger. The pointer is a hand
  over such a shape, its mark beats for the first seconds of a diagram that plays, and the line that
  says how to turn the diagram says how to go inside too. "Out", or Escape, brings you back.

- A trust line is a double line in the 3D model file too. Save a drawing as a 3D model (Export in
  the app, the command line, or an agent) and a connector that says trusts is two thin tubes side
  by side with one arrowhead, dot or bar, round its bends and to either side of its label, with
  its dashes or dots on both. One that climbs, between layers or within one layer between ends at
  different heights, is two tubes side by side all the way up. The file of a drawing with no
  trust line does not change. Nobody has opened such a file in a 3D program yet: its numbers
  were read.
- In the 3D view with a later phase shown, hold Shift and drag a zone up or down: the shapes that you
  see in the zone go to the other layer with it, as they do with Shift+] and Shift+[. A shape that
  this phase shows outside the zone stays, and the outlines stand where you see the shapes.
- Four product shapes show a sign of their own in the Icon tiles set: Jenkins a J, Azure
  Pipelines a pipe with a bend, Azure DevOps a loop like a lying eight, and Databricks three
  bricks. Until now each showed a general sign, such as a bell or a warehouse. The other icon
  sets are not changed. Saved drawings are not changed either and show the new sign.
- Your agent can draw with the shapes of a pack that you installed. Ask it for one and it places the
  shape by the id that the page of the pack lists, `x-<folder>.<file>`: `superglass catalogue --pack
  <folder>` shows the ids. `superglass add-shape --concept`, `superglass apply` and the API take the
  same id. The shape comes with its outline, size, colours, label and data flow. A picture of its own
  is not drawn yet. A name or a search does not find such a shape: only its id does. In a drawing
  that already holds such shapes, a connector that an agent draws to one of them is now made as the
  app makes it when you draw it by hand.
- `superglass export <diagram> --what open-factory` refuses a stage or a Human gate whose name begins
  with a digit or with one of `+ - . ~ =`, or is yes, no, true, false, on, off, null, y or n in any
  capitals: begin the name with a letter. It also refuses a prompt, inputs, outputs or words on a line
  that hold a mark you cannot see, and says which shape to change.
- A factory that you drew by hand is written out with its workflow. Draw a Blueprint start, the
  Blueprint stages, Human gates and a Blueprint end with the shapes of the Open Factory Spec pack and
  join them with lines. `superglass export <diagram> --what open-factory --out <folder>` then writes
  them into `factory.yaml`: the stages in their order, where each one leads, who does it and where a
  person is asked. Give each stage the fact `prompt`, and where a stage leads to more than one
  place, type on each line when it is taken. `--dry-run` shows first what would be written, or
  what to change, shape by shape ([open-factory.md](open-factory.md)).
- A drawing saved by a newer Superglass keeps what that copy wrote on a saved view and on a diagram
  inside a shape: a short text of one line, a number or true or false under a plain name now opens
  with no notice, stays in the file when you save, and is named in the command line's one line of
  kept properties. A copy of Superglass before this one drops it from those two when it saves the
  drawing.
- The tutorial "Bottleneck: what work waits for" shows a small clip of each task being done, beside
  the words of the task, as "First steps", "Simulate: a verdict and a what-if" and "Observe: every
  piece of work" do. To hide the clips, open Tutorials and switch off "Show a clip of each task".
- Moving dashes hold still by themselves where they would move in jerks. On a big drawing or a slow
  computer the dashes of a connector that says `animate: march` stand, and try again a little later
  with no key and no press. They also rest after a minute with no key, press or move of the pointer
  and move on at the next one. They never rest while you present.
- A second pattern in Examples, the tab Patterns: Mailbox to reply. Say how much mail arrives in
  a working day, how much of it the filter keeps, whether each mail goes on alone or in batches of
  twenty, and how many people approve a reply. "Make the drawing" opens a factory of your own that
  plays in Story and has its card in Simulate: a mailbox, a listener, a filter, an email agent and
  the person who approves each reply or changes it. An agent makes it too:
  `superglass pattern make mailbox-to-reply`, `POST /api/patterns/mailbox-to-reply/make`, or
  `create_diagram` with `pattern`. The dialog "Insert a block" offers the six blocks of Ticket to
  production.
- Ask your agent to change how fast a scenario plays: "play it at double speed", "a little
  slower". It picks one of the speeds of the playback bar and tells you which one plays now. Ask it
  to stop following a piece of work, and Observe shows all work again. While you drag, type or have
  a window open, the agent leaves the speed alone and says so.
- With a later phase shown, a zone that you copy, cut, duplicate or move to another layer takes
  along the shapes that you see in it. A shape that this phase shows outside the zone stays where
  it is. Before, the zone took the shapes that stand in it in the first phase.
- You can now add a legend of the lines yourself. Open the list of commands, type legend and
  choose "Add a legend of the lines": a zone named Legend appears under the drawing, with a sample
  of each kind of line and a few words beside it. Run it again after you restyle lines and the
  legend is made anew in its place. One Undo takes it back.
- A saved recording can show a selected connector and the frame of a whole group. Select a
  connector or a whole group while you record, press "Save…" and, in the Export window, turn
  on the tick under Pointer (it reads Handles, or Handles and grid where the drawing showed its
  grid). The video then shows the connector in the colour of a selection with the round handles on
  its two ends and the dots on its bends, a selected band of a Sankey with its dashed outline and
  its amount, and a whole group with its thin frame and four corner squares, like the outline and
  handles of a selected shape. The tick is offered for a recording in which only a connector was
  selected too. Left off, the video shows the canvas alone.
- A trust line is a double line on PowerPoint slides too. Save a drawing as a PowerPoint deck
  (Export in the app, the command line, or an agent) and a connector that says trusts is drawn as
  two thin lines with one arrowhead, round its bends and to either side of its label, as on the
  stage and in a saved SVG and PDF. Until now a slide drew it as one plain line.
- A new pack of shapes, Data parts, draws what a table or a store holds: a Record, one entry such
  as a row or an item; a Key, what finds one record; and a Pointer, which names the record that
  counts now. Type "/" and the name, or "item", "key family" or "current", or open the Library
  under Data parts. To put the pack on the left bar, tick it in the Library's list On the left bar.
- A zone can have rounder or squarer corners. Select a zone and type a number in the row "Corner
  radius" of the Design tab, or write `radius` into the style of a zone in a drawing file, through
  an agent or with `superglass apply`. Its wall, its dashes and every saved file (SVG, PDF,
  PowerPoint, 3D model) go round the same corner. A drawing whose zones already said `radius` draws
  them with that corner from now on. An older copy of the app keeps the word and draws the usual
  corner.
- The agent in the chat of the app can open a window for you. Type "show me the shortcuts", "open
  the tutorials" or "take me to the packs in Settings" and the window opens on your page. It does
  this only when you typed the message yourself: a suggestion that you only pressed opens no
  window, and the chat says why.
- An agent that you connected can open a window of the app for you. Ask it to "show me the
  shortcuts", "open the tutorials" or "take me to the packs in Settings" and the window opens on your
  page, where your own key or menu row would have put it. From a terminal it is
  `superglass view <diagram> window shortcuts`. The window opens and nothing else happens, and
  nothing opens over a window that is already open or while you type.
- A diagram in a web page can fill its frame on a computer too: `superglass embed --screen computer`,
  or `"screen":"computer"` in the block. The names of the layers have their room in the picture, and
  no shape and no name stands under the bar or the cube. A reader who comes out of a shape after the
  window changed its size sees the whole diagram, also with `phone`. Without the option nothing changes.

## 0.11.0

- An agent that you connected can stand a 3D model file in a drawing. Ask it to add a model that
  lies in the folder of your diagrams, or in a folder inside it (an STL, 3MF, PLY, AMF, GLB, glTF or
  OBJ file), and it stands there as a 3D shape, like a model that you drop on the page.
- An agent that reads a drawing is told where a zone stands and how large it is from each later
  phase on: the outline says it on the zone's line. When an agent puts a shape into such a zone and
  the shape lies outside the zone in a later phase, the answer says from which phase on.
- When you drop or open a Lucid import file (`.lucid`) or a Lucid backup (`.laf`), Superglass says that
  it does not open it and names a way that works: copy the diagram in Lucidchart, paste it into draw.io,
  save it there as a `.drawio` file and open that. The command line and an agent's tool say the same.
- The dashed "4G" lines of the example "Bike stations on the network" (File, Browse examples,
  Network) now move: their dashes travel from each modem toward the internet while the drawing is
  open. Any dashed or dotted connector does the same when its style in the file says so:
  `"style": { "dash": "dashed", "animate": "march" }`. A drawing that already said this by hand,
  and stood still, now moves. No button sets it yet, and a solid line does not move yet. The lines
  stand still in a picture, a film and an embedded diagram, where the computer asks for less
  motion, while Play plays, in a hidden tab and on a drawing of more than 500 connectors.
- Select a connector and switch on Trusts in its panel: the connector now says that the shape at
  its start trusts the shape at its end, and it is drawn as a double line. Switch it off to take
  that back. Reverse turns who trusts whom. The card of the connector names who trusts whom.
- You, or your agent, can add a 3D model file to a diagram with one command:
  `superglass files add ./crane.stl --diagram checkout`. The model stands in the diagram as a 3D
  shape. It reads STL, 3MF, PLY, AMF, GLB, glTF and OBJ files. The file must be in the folder of
  the diagram or in a folder inside it. The diagram keeps a small form of the model, not the file.
  This command no longer stores a model file as a plain file: without `--diagram` it is refused.
- In a diagram that stands in a web page, the card of a shape now stays while you move the mouse
  from the shape onto it, and pointing at a neighbour in its small map lights that neighbour on
  the drawing: a band round it and the connector between the two. Rest the mouse on a shape,
  move onto its card and point at a row under "Comes in" or "Goes out". The view does not move
  and nothing in the card can be pressed; with a keyboard alone there is no card. The card, and
  the dots along its connectors, now stay for a second after the mouse has left both the shape
  and the card. A card takes the mouse where it stands: to point at a shape under it, move off
  the card and wait for it to go. To try it on this computer: `npm run build:viewer`, open
  `dist-first-page/report.html`, rest the mouse on Oven, then point at Cooling rack on its card.
  The viewer file grew by 5,934 bytes as written and 1,948 packed.
- A second operations example, "A watched service in layers", under File, Browse examples,
  Operations. It opens in 3D and shows a rentals service on two layers: below, the riders and what
  answers them (the load balancer, a rentals server, the rentals database); above, two checks that
  both page the engineer on call. A dotted line drops from each check to every part it watches: two
  land on the load balancer and one on the server, so you see that no check watches the database.
- A zone can move and grow from a later phase on. Show a later phase, then drag a zone, move it
  with the arrow keys or the 3D handle, line it up with Align or Space evenly, or pull a handle of
  its frame: the zone stands there and has that size from that phase on, and earlier phases keep it
  where and as it was. The shapes that the phase draws in the zone go with it; a shape that is gone
  by that phase stays. The options of the zone say what changed, with Take it back. A drawing file
  may give a zone a place and a size from a phase on; an older copy of the app removes them from a
  zone and says so when it opens the file.
- Your agent can save a kept recording of a drawing as a video:
  `superglass export <diagram> --what recording --out film.mp4` (also `.gif` and `.webm`).
  `--option take=<name>` picks one recording of the list; without it the newest is saved. It needs
  a running Superglass server on this computer, and the video shows the drawing as it was recorded.
- A file or a trace whose secret values were already hidden as the word REDACTED or as stars is let
  go where nothing else on the line may be a secret.
- A factory that you drew by hand can be written out as a factory folder. Draw it with the shapes of
  the Open Factory Spec pack, then type `superglass export <diagram> --what open-factory --dry-run`
  to see the files, or what to change in the drawing first. With `--out <folder>` the files are
  written into a new or an empty folder. For now only the Factory configuration, one Foreman and
  the Factory workers are written.
- The tutorial "Observe: every piece of work" shows a small clip of each task being done, beside the
  words of the task, as "First steps" and "Simulate: a verdict and a what-if" do. To hide the clips,
  open Tutorials and switch off "Show a clip of each task".
- A factory definition file that you saved with "Save the definition as a file" opens again as a
  drawing in a tab of its own: the card, the line of stations and gates, the forms, the platform and
  the product. Choose the file in "Open diagram", drop it on the drawing by itself, run
  `superglass new --from` with it, or let your agent call `create_diagram` with `fromFile`. Dropped
  together with other files, or with Alt held, it is kept as a file. A file that cannot be read is
  not opened: the message names what is wrong and the line where it stands.
- Google Cloud services has ten more shapes, twenty-two in all: App Engine, Batch, Hyperdisk, Filestore,
  Spanner, AlloyDB, Bigtable, Memorystore, Dataflow and Dataproc. Type "/" and a name such as Google
  Cloud Spanner, or open the Library by pack. Typing spanner finds Google Cloud Spanner, and add-shape
  takes a name such as Google Cloud Bigtable. The shapes are our own drawings.
- Record: a recording that you open again from More, Recordings plays and saves as you recorded
  it. Every shape shows its icon and its plain name, as in the video that you save right after Stop.
- Your agent can now bend a side of a loop. Ask it to add a point, move one or take one off: it
  sends the points of that side with `updateLoop` (`outBends`, `backBends`) and reads them back
  from the outline.
- An agent or a script can ask for a legend of the lines of a drawing (the operation `addLegend`).
  You then find a zone named Legend under the drawing, with a small sample of each kind of line and
  a few words beside it, the most used kind first. It is made of ordinary shapes, so you can move
  it, retype its words or delete it. It does not change by itself when you restyle lines: ask
  again, and the new legend takes the place of the old one.
- A long text that is cut to its length keeps a flag of England, Scotland or Wales whole or leaves
  it out at three more places: a label read from a PlantUML file or from a C4 diagram of a Mermaid
  file, a name out of a trace that an agent is told in quotes, and a long failure that the server
  says or writes into its log. Before, a part of the flag could stay at the end.
- Packs: the list of your packs at a terminal (`superglass catalogue --packs`) and for your agent
  writes a joiner in a pack's sentence by its number, as it writes one in the pack's name.
  The page that `superglass pack check <folder> --page` makes keeps the non-joiner between two
  letters of a pack's name and of its sentence, so a Persian name reads rightly in the heading of
  its own page.
- When you drag a file over an empty drawing in AI factory, the card "Start a factory" steps out of
  the way, so you can read the whole line that says what dropping the file will do. The card is
  back the moment you drop the file or drag it away.
- A third cloud example, "A booking site in layers", under File, Browse examples, Cloud. It opens
  in 3D and shows a booking site on two layers: above, what a booking passes through (the riders,
  the booking site, its bookings); below, the region with its two availability zones and the
  machines in each. A dotted line drops from the booking site to each of its two servers and from
  the bookings to their database, so you see that the site runs in both zones and its bookings are
  kept in one.
- A saved recording can show what you selected. Record, select a shape while you record, then
  press "Save…". In the Export window, on The recording, the tick under Pointer reads Handles. Turn
  it on and the video shows the outline of every shape you selected, and the handles of a single
  selected shape, at the moments you had them selected; left off, the video is the canvas alone.
  Where the drawing also showed its grid the tick reads Handles and grid, and the video shows
  both. A kept recording holds what you selected too: opened again from the list of recordings it
  offers the same tick and shows the same outlines. A recording made before this does not.
- An agent can list the recordings that the server keeps of a drawing, the one made last first:
  `superglass export <diagram> --what recording --format md --out -`. It needs a server on this
  computer.
- The example "Delivery workflow in layers" opens from a higher camera, so the name of every shape
  can be read as it opens. Its saved views keep their names, and a copy you saved before opens as
  you saved it.
- Azure services has eleven more shapes, thirty-four in all: Managed Redis, Event Hubs, Event Grid, Logic
  Apps, Virtual Network, Application Gateway, DNS, Firewall, VPN Gateway, ExpressRoute and Private Link.
  Type "/" and a name such as Azure Event Hubs, or open the Library by pack. Typing vpn gateway finds
  Azure VPN Gateway, and add-shape takes a name such as Azure Firewall. The shapes are our own drawings.
- An agent can add a 3D model that a drawing already holds as one more shape: `addShape` with
  `"kind": "art"` and the model's `file`. The shape stands on the base of the model, as a dropped
  model does.
- Under the icon set Hand-drawn the list of commands has a new row, Wireframe in 3D. It turns the
  plain shapes of the 3D view see-through, so that the pen edges at the back show through the
  shapes in front. The name and the pen lines of a see-through shape are drawn in the colour that
  reads on the canvas; a colour you chose for them stays. A person, a zone, a pipe, a note, a
  picture and a concept shape stay solid, and a see-through shape throws no shadow. It lasts until
  you reload the page; a diagram embedded in another page and a saved 3D model stay solid.
- Explanations: an explanation can hold a video. In its editor press "Add a video", paste the
  address of a video on YouTube, and type a name between the square brackets. The card, the side
  panel and the editor show the name with a link, "Open on YouTube". Nothing is loaded from
  YouTube until you press the link. An explanation holds two videos at the most. A name holds 120
  characters, and the editor says when it cut a longer one.
- Corner radius in the Design tab: a 0 typed over a rounded box leaves its corners round, because 0
  asks for the usual corners and those of a rounded box are round. The row now says in one line
  under it what gives square corners: change the shape to Box.
- In a diagram that stands in a web page, small dots now run along the connectors of a shape
  while its card is up, from the shape each connector leaves to the shape it arrives at, in the
  flat view and in 3D, as on the canvas of the app. Rest the mouse on a shape that has
  connectors. The dots go with the card: when you move off the shape, press, type, turn the
  wheel or move the view. Where your computer asks for less motion, and on a diagram of more
  than 500 connectors, one small still arrowhead stands at the middle of each of those
  connectors instead and points the same way. A connector that carries nothing, such as a use,
  gets neither, and a connector that is too short on the screen for two dots gets none until
  you zoom in.
- A diagram in a web page can be turned by a cube. In the 3D view the view cube of the app stands in
  the bottom right corner: click a side, an edge or a corner of it to look from there, or drag it.
  Beside it, where the diagram is not too small, one line says how to turn it on your computer:
  hold Alt, or Option on a Mac, and drag, or drag with the right button; on a phone, one finger
  drawn sideways. The line goes once you have turned the diagram or closed it, and the question
  mark in its place brings it back.
- A diagram in a web page can be played. Where it has something to play, its bar has a Play button:
  dots travel along the connectors and the bands of a Sankey, and arrowheads travel round the loops,
  as Play data flow does in the Basic interface. The button then stops it, and so does the space bar
  once you have clicked the diagram. Nothing plays by itself, and the diagram does not change. A
  scenario of an AI factory is not run there: its connectors play. A block that you pasted before
  has the cube and Play once the viewer is published again, unless its page has a viewer of its own
  beside it.
- A diagram in a web page can be made for a phone: `superglass embed --screen phone`, or
  `"screen":"phone"` in the block. The drawing then fills the small frame, and an upright one shows
  it from the front, so that it is as wide as the screen and the names of the layers stand under
  their sheets. No cube stands over it: one finger drawn sideways turns it, and Fit turns it back. It is framed anew when
  the phone is turned, and drawn less finely on a phone that is too slow. Without the option
  nothing changes.
- A second network example, "An office network in layers", under File, Browse examples, Network.
  It opens in 3D and shows one office on two layers: above, who shares a network (staff laptops and
  the office server in one, guest phones in another); below, what is plugged into what. A dotted
  line drops from each device above to the device it connects to below, so you see that both
  networks use the same Wi-Fi and the same switch.
- Layers: a shape gets a layer of its own on a floor where it lands beside every sheet. In the
  "3D view", hold Shift and drag a shape up or down to a floor whose layers keep a size of their
  own, such as the two halves of "Split layer", and let go over the open ground beside their
  sheets. A dashed outline shows where the new layer will lie, and the status bar says
  "A new layer will be created here". Shift+] and Shift+[ do the same. Undo takes the layer and
  the move back, in two steps where the move left its old layer empty. A shape let go over a sheet
  joins the layer of that sheet.
- An agent can mark every finding that can be left as it is in one operation, `markIntended`,
  where it wrote one fact a shape before. The answer says how many findings were marked and which
  stay to fix, and one Undo takes all the marks back.
- A saved recording can show the grid. In the Export window, on The recording, the tick Grid
  stands under Pointer when the drawing showed its grid while you recorded. Turn it on and the
  video shows the grid wherever the canvas showed it; left off, the video is the canvas alone.
  In the 3D view the video shows the grid of the ground. The browser remembers the tick for the
  next recording.
- Presenting in Basic has the spotlight too. With "Spotlight" ticked, as it is at first, the shapes
  that the saved view on the stage shows whole stay as they are drawn. The shapes that the frame
  cuts or leaves out step back a little, with their names and connectors, once the camera has
  arrived on the view. The tick is on the presenting line after "Save this view", at the foot of
  the View menu and in the list of commands as "Spotlight while presenting". Untick it to see the
  whole drawing as it is. One switch serves Basic and AI factory.
- The example "A bike share: six threats and which have a response" (File, Browse examples,
  Security) now tells its story step by step: "From a threat to its response". Press Shift+2 for
  the Story view: Space plays it, and the keys ' and ; go a step on and back. Eight captions walk
  from a threat to the incident whose response covers it, and end at the two threats that have no
  response.
- The check for secrets reads the names on a line one after another, and stops at a password, a
  secret, a token or a key that is set to a plain value there.
- A bar of a Sankey that you placed by hand goes back to the Sankey when you let it go right beside
  where the Sankey would put it. A bar that you drop exactly on its evenly spaced place in its column
  stays there.
- The example "Agent platform 2027" opens from a higher camera, so more of the names of its
  shapes can be read and the pictures on its shapes are larger. Its three saved views keep their
  names, and a copy you saved before opens as you saved it.
- When a DOT file gives a node a size that cannot be used (zero, a negative number, a word), the
  shape gets its usual size and the message after opening now counts it. A diagram opened from an
  Excalidraw, a Gliffy or a DOT file is named after the file alone: no folder, and one space
  where the name had several.
- Phases: the right-click menu goes with a shape to where the phase shown draws it. Show a later
  phase, move a shape, then press Alt+Shift+Enter: the menu opens at the shape you see. A right
  click on a handle of that shape opens the shape's menu there too, and a long press with a finger
  or a pen finds the shape and the connector to it where they are drawn.
- Paste code into a sticky note under "As it looks". When the text that you paste or drop holds
  code between two fences (a line of three backticks or tildes before it and after it), the code
  comes in as code, line for line, and the other lines come in as words. The name of a language
  after the opening fence is left out; where more than one word follows that fence, the text
  comes in as words or not at all. One Undo takes the whole paste back.
- When a file that an older version saved opens with findings about running it listed again, the
  message now has the button Mark all findings as intended. One press marks every listed finding
  that can be left as it is, and one Undo takes the marks back. The button is there while that
  drawing is in front.
- The colour of the grid can be chosen without the Design tab, and its style from the View menu.
  Under View, Canvas, the row Grid style lists Lines, Dots and Scanlines and ends with
  "Grid colour…". The canvas's right-click menu has the same row under Grid style, and the list of
  commands has "Grid colour…" too. It opens a small panel on the canvas: Auto for the usual
  colour, thirteen ready colours, a field for a colour code and the system's colour picker.
  Choosing a colour while the grid is hidden shows the grid, and one Undo takes the choice back.
- "Fill with a picture…" now takes a zone. Select a zone, alone or with plain shapes, choose the
  command in the list of commands or under More of the right-click menu, and pick one picture from
  your computer: it repeats across the floor of the zone, as faint as the zone. One Undo takes the
  picture off every shape and zone that got it. Where a shape or a zone has a picture and a
  gradient, the row Picture of the Design tab says that the gradient is not drawn.
- The dry run of a factory folder (`superglass new --from-open-factory <folder> --dry-run`) now
  heads the list of what it found across the files with
  "The spec also asks for N things that this folder does not meet:". The list holds things that
  are missing, such as a worker that a stage names, and things that are in the folder against a
  rule, such as a task that a suite lists twice. The lines of the list, the exit codes and
  `acrossFiles` of `--json` are unchanged. A script that reads the text is better off reading
  `acrossFiles`.
- Packs: a name with a joiner between two letters is shown as the pack wrote it, so a Persian or
  a Hindi name of a pack you installed reads rightly in the Library. A sentence of a pack that is
  longer than 120 characters now ends with … wherever it is said, so you can see that words were
  left out. Characters that draw nothing no longer use up the length of a name or a sentence, and
  a pack whose name is made of them alone goes by the name of its folder. A pack whose name reads
  as Superglass once such characters are out is refused, like any pack named Superglass. At a
  terminal and for your agent such a joiner is written by its number, as in `Kiln\u200cyard`, so
  a name there is what it looks like. The viewer file grew by 1,432 bytes (496 packed).
- The check for secrets stops a trace of OpenTelemetry in which an attribute named as a password, a
  secret, a token or a key holds a plain text. `superglass draw-from` refuses the file, and the chat
  stops the message once. Both name the line, never the value. To go on all the same, add
  `--send-anyway` to the command, or send the message again.
- Phases: the card that says what a shape is and the menus that open beside a shape come up at the
  shape where the phase shown draws it. Move a shape with a later phase shown, then ask What is this
  shape? or Set state: the card hangs under the shape you see and the menu opens beside it, and the
  card that comes when the pointer rests on the shape keeps off its name and its dots there. In the
  first phase each stands where it stood.
- A dry run of a factory folder (`superglass new --from-open-factory <folder> --dry-run`) no longer
  says that a worker, a runner or a task is missing when a folder or a file of exactly that name is
  there and its name begins with a dot. Such names are still not read, and the answer still counts
  them under Not read.
- After "Split layer" in the 3D view, the name of the new layer stands at the left, just above
  the name of the layer it came from, so you can read it and click it straight away. Layers at
  the same height whose sheets lie close together show their names together like this.
- The style of the grid can be chosen without the Design tab. Right-click the empty canvas, open
  Canvas properties and then Grid style: Lines, Dots or Scanlines, with a tick on the one in use.
  The list of commands has the same three as "Grid: lines", "Grid: dots" and "Grid: scanlines".
  Choosing a style while the grid is hidden shows the grid, and one Undo takes the choice back.
- A zone can wear a picture on its floor. When the file of a drawing names a picture on a zone
  (`picture` on its style, with `pictureTile` for the width of one tile), the picture repeats
  across the floor, as faint as the zone, in 3D and in the flat view. Shapes, connectors and names
  inside the zone stay in front of it. A zone that also has a gradient shows the picture and no
  gradient. The title of such a zone lies on a small plate in the colour of the canvas, so the
  picture does not cross the words. With such a zone selected, the Design tab shows the row
  Picture: the name of the file, Remove and the tile size.
- The bars of a Sankey now lie where their bands run level, so fewer bands cross the picture on a
  slant. A funnel keeps its shape. A bar that you place stays where you put it and the others settle
  around it. A Sankey that you saved opens in the new arrangement, with every bar that you placed
  where you left it.
- Two examples are easier to read as they open. "A bike share in layers" opens on a nearer view
  of its three layers, so more of the names of its shapes show. "A bike share's trust levels, on
  storeys" opens on its saved view "From above", where every name and every picture on a shape
  is large enough to read. Its view "From the side" is still among its saved views.
- Your agent knows which phase you have in hand. When it asks what you are looking at (`get_view`,
  `superglass view <diagram>` or the view address of the server), the answer names the phase and its
  place, as in The phase in hand is “Pilot”, phase 2 of 3. In Bottleneck and Movie, where every
  phase is drawn, it says that too.
- A sticky note that holds code can now be typed into under "As it looks". Type above the code, under
  it and in every other line; the code itself stays as it is and is still changed under "Markdown".
  Backspace next to the code does not delete it, and a key pressed inside it changes nothing: the
  editor says so in one line. To remove the code, select it together with words around it and press
  Backspace. A note whose code names a language after its opening fence is still typed as Markdown.
- An FBX, Collada, USD or Blender file dropped on a drawing is kept as a file, and Superglass
  says in one sentence that it does not read that kind of file and what to export instead: an
  STL, an OBJ or a GLB. It says so too where the file is too large to keep. Where your system
  knows a Collada, USD or Blender file by its kind, the hint says so while you hold the file over
  the drawing, before you let go.
- Phases: the bar of buttons over a selection stands at the selected shape where the phase shown
  draws it, and clear of it, flat and in 3D. Move a shape with a later phase shown, then step
  through the phases: the bar goes with the shape, and in the first phase it stands where it
  stood. The sign of a breakpoint goes with its shape in the same way.
- Set how round the corners of a box are in the Design tab. Select one or more boxes or rounded
  boxes: the row Corner radius, under Border, takes a number, steps with Arrow Up and Arrow Down
  (Shift for ten) and has Remove, which gives a shape back its usual corners. It says Mixed where
  the shapes differ, and one Undo takes a change back on all of them.
- A drawing can open turning. Run "Open with a slow turn" from the list of commands: from then
  on the drawing opens at its start view, turns slowly once round and rests there. Any press,
  key or turn of the wheel stops it, and it stays still where your system asks for less motion.
  Run the command again and the drawing opens still. It needs a 3D start view: "Set this view
  as the start view" makes one. An agent or a script switches it with `"slowTurn": true` or
  `false` on `saveView`, sent with `"start": true` or for the start view, and the answer says
  when the turn moved to another view or ended. The outline and the comparison of two versions
  say it too. In a file it is `"slowTurn": true` on the start view. An older copy of the app
  opens the drawing still and drops the word when it saves.
- In the 3D view, Fit no longer leaves the names of layers under the Shapes show box at the bottom
  left of a small window. The drawing is framed a little to the right, and a little smaller where
  it has to be, so that every layer name can be read and clicked.
- A new page, `docs/layers.md`, says how a shape, a zone or a group goes to another layer: a drag onto
  the sheet of the layer beside in the 3D view, the key that keeps it on its own layer, Shift and a
  drag or two keys for a floor above or below, and the rows that name a layer where no sheet shows.
  The list of pages in `docs/README.md` leads to it.
- `superglass new --from-open-factory <folder> --dry-run` finds more across the files of a factory
  folder that the spec does not take. It names a worker that an automation, a scorer, a benchmark or
  a `spawnableBy` list names, or a stage that an automation, a scorer or a benchmark names, where
  the folder does not have one of that name. It names a task that a suite lists and has no file for,
  a task that it lists more than once, and a task file that it does not list. It names the key
  `spawnableBy` in a worker's file where `factory.yaml` has a blueprint, and a worker that runs the
  blueprint and is not the foreman. Each is one line with its file, and `--json` has them in
  `acrossFiles`.
- Draw from a file: a Terraform file whose password points at a made password, at another
  resource or at a call (`password = random_password.db.result`) is no longer held back as if
  it held a secret. A password written out in quotation marks still is.
- In Story, a story that is captions alone can be stepped from its list of steps on a drawing
  whose shapes take no part in a run (notes, zones, the shapes of a threat model): a press on a
  row goes to that step. Copy the story as text and Export the story work on it too.
- In Build, one press now marks every listed finding that can be left as it is: the button Mark
  all as intended on a line above the list To fix, or the command Mark all findings as intended.
  One Undo takes every mark back.
- Add a gradient to a fill from the right-click menu. Right-click a plain shape or a zone, open
  More and choose "Add a gradient to the fill", under "Fill with a picture…": the fill of every
  selected shape that takes a gradient runs downward into a shade of its colour, in one Undo
  step. On shapes that have one the row reads "Remove the gradient from the fill" and takes it
  off. While the look Dark or Neon colours the fill the row is greyed and says why under its
  words. It is not in the menu on a shape that takes no gradient, such as a can, a sticky note
  or an icon.
- On the whole screen of a diagram in a web page the keyboard alone now goes into the diagram
  inside a shape: open Find, type the name, press Tab to reach Open, then Enter. A click on Open
  does the same. Out or Backspace brings you back. In the small frame in the page the keyboard
  still cannot go in. We tried it in Chrome only. The viewer file grew by 693 bytes (188 packed).
- When you start presenting in Basic, the keys shown for the first three seconds now say that
  Space plays and pauses. An agent that starts a presentation there reads the same sentence.
- Checking a pack: `superglass pack check` now also says `To look at:` of a picture that is written
  in the artwork format and may still not show as it is written. The line says why: the picture's
  `svg` element sets more than the format reads (a fill or a style, for example), or the picture
  holds another `svg` element or a CDATA section. It is a line to look at, not a fault: the exit
  code stays 0. An outline icon that sets its fill and stroke on the `svg` element gets the line
  too, and the app still draws it. `superglass extension --help` points to `superglass extend`,
  which lists everything you can add of your own.
- Library: the sentence of a pack you installed reads in order in every script. Rest the pointer
  on the pack: its sentence stands inside the quotation marks and the count of shapes after
  them, also when the sentence ends in Hebrew or Arabic. The name and the sentence of a pack
  leave out characters that draw nothing and change nothing; emoji, flags and key caps draw
  as the pack wrote them.
- Two quick clicks on tabs of diagrams inside shapes now end at the tab you clicked last. A click on
  the tab of the drawing right after a click on such a tab ends at the top of the drawing.
- A box can have round corners of your choosing. Write `radius` into the style of a box or a
  rounded box in its drawing file, in the units of the drawing, for example
  `"style": { "radius": 24 }`, or let your agent, a script or `superglass apply` set it and take
  it off again. The box stands with that corner in 3D and in the flat view, in a picture, a film
  and a 3D model file, and in a saved SVG, PDF and PowerPoint deck, with the Hand-drawn icon set
  too; in a deck it is a rounded rectangle that you can still edit. Its outline, its highlight,
  its glow and the ends of its connectors follow the corner, and a click beside the corner misses
  the box. A radius of more than half the short side draws half the short side. The outline says
  the corner radius of each shape that has one, and the comparison of two versions says where it
  changed. An older copy of the app keeps the word in the file and draws the box with its usual
  corners.
- A DOT file whose places cannot stand on one drawing opens laid out by Superglass with every shape
  in sight: a node or the box of a cluster lies very far from the rest, or all nodes say the same
  place. So does a file with a place that is written too long to be read. The message after opening
  says that the places were left out. A file whose places cannot stand and that is too wide to lay
  out opens at its own places, as far as they fit on one drawing.
- Sankey: rest the pointer on a bar and the fading of the other bands alone shows its flow. No small
  dots move along the bands of the bar any more, and with less motion asked no arrowhead stands on
  them. A plain connector between a bar and another shape keeps its moving dots.
- Linked diagrams: the message that a linked diagram changed online now ends with the host it is
  at, so changes at two hosts are two messages. A double click on "Download" no longer closes the
  question: the buttons stay where they are while the download runs, and the host's answer is
  shown. On a touch screen, a second tap close to the first is not taken for a press on a button
  that just appeared under the finger.
- Phases: an agent can go to the next phase or one back. Ask in the chat ("go to the next
  phase"), or send `next` or `back` as the phase with the MCP tool `set_view`, with
  `superglass view <diagram> phase next` or with the view action over HTTP. The answer names the
  phase now shown and its place, and says so when the last or the first phase is already
  shown. A phase that is itself called Next or Back is still shown by its name.
- In Settings, under Packs, the row of a pack that you installed from GitHub now ends with Update…,
  unless you installed it at a commit's 40 digits.
  It opens the install window with the address that the pack came from already in the field: press
  Look, tick the pack and install. The row then shows the new commit and day.
- After Split layer, when the shapes you split off stand to one side of the rest, the two layers now
  lie on sheets side by side with clear ground between them. You can see which sheet a spot belongs
  to, and a shape dragged across joins the other layer where its sheet begins. Merge down still puts
  the two back exactly as they were. The sheets can still share ground when the layer already had a
  sheet of a set size or a sheet that is not square, or when the two groups stand closer than three
  grid steps.
- AWS: an agent or a script that asks for a shape called "IAM policy" or "AWS STS token" is told
  the id of AWS's own icon for it first, then the service where the words name one. The words are
  still refused, since no shape has that name: the next call can use the id, and draws the
  Permissions or the Temporary Security Credential icon of IAM.
- Phases: the marker on what is selected and the start and end flags stand at a shape where the
  phase shown draws it. Move or resize a shape with a later phase shown, then step through the
  phases: both go with the shape, and in the first phase they stand where they stood.
- In the tutorial "Simulate: a verdict and a what-if", the task that writes the what-if into the
  drawing now says to choose the command in the list of commands, as its clip shows, and still
  says where the command is in the Factory menu.
- `superglass embed <diagram> -o report.html --offline` writes the page and, beside it, the viewer
  (`viewer.min.js`) and its licences (`viewer.notices.txt`). The page then shows its diagram with no
  internet, also when you open it by a double click: keep the three files together. A file that is
  already there under either name is left if it is the same; if it is not, the command stops and writes
  nothing. The option needs the built viewer of your copy of Superglass.
- Get the embed block of a diagram in a few keys. Open the list of commands (Ctrl+K, or Cmd+K on a
  Mac), type "embed" and choose "Embed in HTML": the Export window opens on the block, with the
  keyboard on the button that copies it.
- See and change the picture of shapes in the Design tab. While a selected shape has a picture, a
  row Picture under Fill shows the name of its file with Remove, and Tile size sets how wide one
  tile is, from 5 to 100,000 units. Over several shapes Remove takes the picture off all of them,
  and the row says Mixed where they differ.
- File, Open a factory folder (Open Factory Spec)… opens a factory folder in the app, in the
  classic interface, while Superglass serves the app. Copy the folder into "open-factory" in
  your workspace, choose it in the window, and its drawing opens in a new tab, or in the tab in
  front when that one is empty and unchanged or 8 tabs are open.
- A Mermaid entity relationship diagram with a stray `end` on a line of its own opens as the
  drawing that its other lines say: that `end` is no longer a box named end. The message after
  opening counts it as a thing that was not read.
- `superglass response <diagram>` reads a drawing made with the pack "Incident response" and prints
  what it shows: each Incident, the Response phases in their order, the steps of each with who holds
  them, each fork with its ways out, and the Evidence. It says only what the drawing says.
- A Sankey table copied from a web page often carries characters that show nothing, such as a
  zero-width space or a soft hyphen, beside its numbers and units. They are no longer read: `50`,
  `5k` and `5 kg` read as they show in a pasted table, a Mermaid Sankey, the Raw table,
  `superglass sankey` and the amount typed onto a band. Where such a character stands inside the
  number itself, that row is not read: under a first line `sankey` it is left out and counted,
  otherwise the text is not read as a table. It is never drawn as another number.
- When you add one text file to a message and Claude Code draws it as a new diagram without the note
  of what it left out, the chat now says so in one line at the end of that answer. The app adds no
  note itself.
- Two more parts of AWS services are found by name: type `direct connect gateway` or `s3 express one zone`
  after `/` or in the Library's search and click to place the shape. Each is drawn with the icon of its
  service (AWS Direct Connect, Amazon S3), and an agent finds both in the search of the catalogue.
- The My shapes window now says that it holds 3D models too: in the line under its title, in the
  line of In this diagram while that list is empty, and on the tile of a model, which says "Adds
  the 3D model" with its name where the pointer rests on it. The greyed command Keep in my shapes
  lists a 3D model among what to select.
- On a drawing where Play can send dots along a connector, the line above the drawing no longer
  says "Nothing to run yet".
- Play pressed while a new connector is still drawing itself in is no longer lost: Play lights up
  at once and the dots start as soon as the connector stands.
- Play works on a drawing of shapes that stay out of a run: notes, zones, pictures and the shapes
  of packs such as Threat modelling. In AI factory, join two of them with the Connect tool, by
  pulling a dot onto a shape or by adding a connected shape, and press Play: a dot travels along
  the new connector. Until now Play stayed grey there. The connector is still drawn dotted with no
  arrowhead, and a connector made before this stays as it is. Your own agent gets the same from
  `connect`.
- A script or an agent that has only HTTP can start a drawing from a pattern. `GET /api/patterns`
  lists the patterns with their questions. `POST /api/patterns/ticket-to-production/make` makes the
  factory and keeps it as a diagram; send `{ "answers": { "work": 60 } }` to answer a question
  yourself, and every other question gets its usual answer. The answer tells what was made, the
  answers used, whether the factory keeps up with its work, and the figures behind that.
  docs/api.md has the details.
- Phases: a rename with a later phase shown counts from that phase on. Rename the shape on the
  stage or in "Name" in its options: it has the new name in that phase and in the phases after
  it, and earlier phases keep the name they had. Both fields show the name of the phase shown,
  and the status bar says so the first time. The shape's options say 'From "Pilot" on: renamed.'
  with "Take it back", and the roadmap lists the shape under "Changed". A drawing file says such
  a name as "label" in an entry of the shape's "later". A sticky note, a zone and a connector
  keep one text in every phase.
- Your agent, a script or `superglass apply` can make a shape or a connector glow and take the glow
  off again by one word, `glow`, in its style, and the outline says how strongly each one glows. The
  pages for agents show how to make a line that glows on a dark canvas.
- Fill shapes with a picture by hand. Select one or more plain shapes (a box, a rounded box, an
  ellipse, a hexagon, a diamond or a parallelogram), right-click, open More and choose "Fill with
  a picture…", or run the command of the same name from the list of commands. Choose one picture
  file: it repeats across the top of every selected plain shape, 40 units a tile. One Undo takes
  it off all of them. The row is not in the menu, and the command is greyed and says why, while
  no selected shape can take a picture.
- On the whole screen an embedded diagram takes one more key: the slash opens Find with the
  keyboard in its field, ready for a name. Where the field is already open and the keyboard is
  somewhere else, the slash brings it back to the field and keeps what you typed. In the field a
  slash is a letter. It also works on keyboards that type the slash with Shift, and the tip of the
  word Find names the key. It does not work in the small frame in the page: there the key stays
  the page's. We tried it in Chrome only. The viewer file grew by 140 bytes (12 packed).
- The offers beside a new shape can be turned off. Press "More…" beside the shape and choose "Do
  not offer these again", or run "Offer what goes with an added shape" from the list of commands,
  which shows a tick while the offers are on. Your browser remembers the choice. "Add what goes
  with this shape…" still opens the list either way.
- In the simple UI, the line at the foot now says one short sentence when you select a zone or shapes in
  the 3D view: drag onto the sheet beside to move them to that layer, or hold Shift and drag up or down
  where no layer is beside. It fits the line in a window 1,280 px wide. Rest the pointer on it to read
  the longer line.
- On the canvas the code of a sticky note now stands in a monospace font and keeps its columns, in
  2D and in 3D: the spaces before a line and between words stay, a tab goes to the next stop of
  four columns, and a block that is longer than its note ends at a whole line with three dots.
- Duplicate layer now copies the loops between the shapes of the layer too: each copy keeps its colour,
  its width, its bends, its two texts and its hidden trip, and one Undo takes the new layer with all of
  it. Where the drawing has no room for more loops, a message says how many were not copied.
- A new page, `docs/incident-response.md`, says how to draw an incident response playbook with the
  pack Incident response, open the three examples and walk one as an exercise, track a real
  response on a copy, what the six kinds of a STRIDE mark mean and where the examples come from.
  The list of pages in `docs/README.md` leads to it.
- The skill has a new page, `embed.md`, that tells your agent how to put a diagram live into a web
  page. Ask your agent for a report with a diagram in it: it knows which tool or command gives the
  block of HTML, and what to tell you before the page goes out. To get the page into a skill you
  installed before: `superglass skill install --force`.
- Your own agent can start a drawing from a pattern. Ask it to "list the patterns", or to "make a
  factory from the pattern ticket-to-production with 60 tickets a day". It reads the questions of
  the pattern, answers the ones you name and leaves the usual answer for the rest. Then it tells
  you what it made, the answers it used, whether the factory keeps up with its work, and the
  figures behind that. Until now only File, Browse examples (the tab "Patterns") and
  `superglass pattern make` made a drawing from a pattern. The agent uses the MCP tools
  `get_catalogue` and `create_diagram`.
- A zone with a gradient shows it in the files saved of its drawing. In a saved SVG file, in the
  pictures of the design document and in the small picture of a diagram inside a shape, the floor
  of the zone runs from its first colour into its second, at half opacity at the least, as on the
  drawing. The wall and the outline of the zone stay as faint as the zone. A PDF, slides and a 3D
  model file still show the zone in one colour and say so.
- Answers read aloud: when you ask the agent by voice for a new diagram, the answer is now read
  to its end on the new diagram. "e.g." and "i.e." no longer end a sentence, so a short answer
  with one in it is read whole. While an answer is read with the microphone on, the red dot of
  the microphone stands still and counts no seconds.
- While you hold a bar of a Sankey over a place where it cannot stay, the other bars, their bands
  and their names stay where they are. The bands of the bar you hold end where it stood, which
  is where it goes back when you let go.
- On the command line a connector can say who trusts whom: `superglass connect <diagram> <from>
  <to> --means trusts` draws a double line that says `<from>` trusts `<to>`, and `superglass
  update-connector --means trusts` lays the same word on a connector that is already there.
  `--means none` on `update-connector` takes it off.
- In the simple interface, Play no longer stays grey after an agent, a paste or Undo connects
  two shapes. Press it and the drawing plays.
- In the 3D view, clicking the line of a loop picks the loop, and clicking a band of a Sankey
  selects it, even where they cross a side of the sheet of the layer in hand. Clicking a side of
  that sheet, without dragging, clears the selection like a click on empty space. Since 0.8.0 a
  click there did nothing. Dragging a side still sizes the sheet.
- In the simple interface, the list of layers says which layers share a floor: under the name of
  a layer that stands beside another it reads "on the same floor as" and the name of that layer.
- File, Browse examples has a drawing on the tab "Security" that shows a threat model and
  incident response together: "A bike share: six threats and which have a response". A part of
  a bike share stands in one trust boundary, with a STRIDE mark for each of the six kinds of
  threat. Two Incidents that the team has prepared a response for, a stolen access key and data
  that leaves through a staff account, each have dashed lines down to the threats they cover.
  Tampering and denial of service have none yet: the drawing leaves that gap open so that you
  see how a gap looks. `superglass threats` on a saved copy reads back the marks that a person
  laid: six kinds are named, four of them have a response at an Incident, and two have none.
  In 3D the Incidents stand on a layer of their own over the bike share.
- An Incident and an Evidence of the pack Incident response now show what they are. An Incident has
  a broken tile on its red face, so it reads apart from the Alarm beside it. An Evidence has a tag
  on its pale face. Their names now stand beside the slab, not on it, as with a Response action.
  See both in the three incident response examples on the tab "Security" of File, Browse examples.
  In "A stolen access key" the STRIDE mark stands a little lower than before, to leave room for
  the name.
- A long text that is cut to its length keeps a flag of England, Scotland or Wales whole or leaves
  it out in five more places: a text typed in the side panel, the texts of a story, the name of a
  copy of a drawing, the sentence that "Draw from a file…" shows of an agent’s answer, and what
  an agent is told that each of its actions did. Before, a part of the flag could stay at the end.
- Draw from a file holds back a Terraform file that stores a secret as plain text: a field named
  `secret_string`, `secret_data`, `secret_string_wo`, `secret_data_wo` or `secret_binary` that is
  set to a plain text. It also holds back a script that hands a secret's text to a command with
  `--secret-string`. You are told the line, never the value. A value that points elsewhere, such
  as a variable or a `file://` path, is not held. A file that only names a stored secret by its
  address (ARN) is no longer held back.
- File, Browse examples has a third incident response playbook on the tab "Security": "Data
  leaves through a staff account", for what is often called an insider threat. It is drawn with
  the shapes of the pack Incident response: an Incident with a STRIDE mark that says I R, for
  information disclosure and repudiation, four Response phases, Response actions for the steps
  that change the system, and one Evidence. It shows a response that keeps evidence before
  anything is paused or switched off, and for how long: a quarter of an hour at most while data
  is leaving or nobody can tell, two hours when it has clearly stopped. The pause is narrow: one
  staff account loses its access to the data that is leaving and keeps the rest of its work.
  Legal counsel and the HR lead are told in writing at the minute of a pause. Legal counsel
  confirms it or has it lifted and names the day when it is asked again, and the HR lead says
  what the person is told. Legal counsel and the HR lead stand above as roles and decide whether
  all access ends. Every word says what a staff account did, never what a person did. In the
  Story view Space plays it, with notes for whoever leads the exercise. It follows the public
  incident response playbooks of AWS samples in our own words, except in one place that the note
  on the drawing names: the response lead looks at the alarm and may pause the access to data
  that is leaving, or may be, before legal counsel says yes; data that has clearly stopped waits
  for that yes. That it is a case of information disclosure and repudiation is our own reading,
  and the app runs no step of a playbook. The three incident response examples together show all
  six kinds of STRIDE.
- A short connector between two shapes that stand close together reads as an arrow. Its arrowhead
  or dot stays wide enough to see and the line makes room for it, on the drawing and in a saved
  SVG or PDF.
- The list of commands has "Choose a voice…". It opens Settings on the tab "Agent" at Read the
  agent’s answers aloud, where you pick the voice that reads the answers and hear it. Typing
  "voice" finds it.
- In the classic interface, in a window 1,280 px wide, the top bar shows the name of the drawing
  whole again. Since 0.10.0 a name of about twenty letters ended in three dots there. The buttons
  at the right of the bar now stand a little closer together in windows up to 1,384 px wide.
- Draw from a file checks the environment of a function, a container or an app in a Terraform
  file for secrets. A name there that reads like a password, an API key, a token or a secret and
  is set to a plain text is held back. So is a private key or a deploy key that is set to a plain
  text under its field's name. A value that points elsewhere, such as a variable or a call that
  reads a file, is not held. You can still send such a file: send the message again in a chat,
  or add `--send-anyway` to the command.
- A STRIDE mark names its kinds of threat in a label of 200 letters at the most. A longer label
  names no kind: `superglass threats` and the agent tool `get_threat_model` count the mark with
  the marks whose label names no kind and show the start of its label.
- Phases: a shape that you resize while a later phase is shown now counts among that phase's
  changes. The roadmap lists it under "Changed" ("Review: resized") and the line under the
  phase names counts it in "1 changed". Before you remove a phase, the question says under
  each way what happens to such a size: it counts from the phase you merge into, or it is
  lost where that phase sets the same width, depth or height itself.
- A PlantUML file whose notes are written in capitals opens as the same file in small letters, in
  every kind of diagram that the app reads. `NOTE LEFT OF Ledger`, `Note over Press` and `END NOTE`
  are read as notes, and the end of a note may have two blanks or a tab between its words. What
  stands after such a note is drawn. A class or a participant with the name Note is still a shape.
- A Response action of the pack Incident response now shows a wrench on its face, so a step that
  changes the system reads apart from a Human step and from an empty box at a glance. Its name
  stands under it, as under a Human step. See it in both incident response examples on the tab
  "Security" of File, Browse examples.
- A paste never brings more loops than a drawing keeps. A drawing keeps 20,000 loops in all,
  counting the diagrams inside its shapes. When you paste a shape that has a diagram inside and
  that diagram has more loops than the drawing has room for, the first loops come, the diagram
  keeps all its shapes and connectors, and a message says how many loops were not copied. The
  file opens again with every loop that the paste brought.
- Under the icon set Hand-drawn, a shape in the 3D view that goes faint, because another stands
  out or because its layer steps back, takes its edges with it: the pen lines at its foot and down
  its sides are as faint as the line round its top.
- File, Browse examples has a second incident response playbook on the tab "Security":
  "Ransomware in a cloud account". It is drawn with the shapes of the pack Incident response: an
  Incident with a STRIDE mark that says T D, for tampering and denial of service, four Response
  phases, Response actions for the steps that change the system, and one Evidence. It shows a
  response that stops the damage before the evidence is whole: the response lead cuts the
  intruder off without waiting for a yes, and a fork asks whether the backups hold before
  anything is restored. Each step says who is in charge. In the Story view Space plays it, with
  notes for whoever leads the exercise. It follows the public incident response playbooks of AWS
  samples in our own words. That it is a case of tampering and denial of service is our own
  reading, and nothing of a playbook is run.
- "How the app hears" is now in Settings, on the tab Agent, right over "Read the agent's answers
  aloud": the steps that start Whisper on your own computer, "Try it", and when a spoken message
  is sent. Open Settings with Ctrl+, (Cmd+, on a Mac) and choose Agent, or type "how the app hears"
  in the list of commands. It no longer opens in a window of its own.
- A connector's label can use the monospace font: add `"font": "mono"` to the connector's `style` in
  the drawing's file. The label then shows in that font in the flat view and in 3D, on a plate as
  wide as its words, and copying the connector or its look keeps it. Saved SVG, PDF, PowerPoint and
  3D model files still show the label in the usual font. Tried in Chrome only.
- `superglass threats` and the agent tool `get_threat_model` say what the STRIDE marks of a
  drawing say: each kind of threat that is named and at which shapes, which kinds have a response
  (a mark of that kind grouped with an Incident, anywhere in the same drawing), and which are
  named with none. A mark that is in no group with another shape, or whose label names no kind,
  is counted with its label. The lines add nothing to look at and change no exit code. A drawing
  with no STRIDE mark has no such lines.
- With a later phase shown, a resize counts from that phase on. Pull a handle of a shape, press
  Make taller or Make shorter, choose Make the same size, or type into Width, Depth or Height in
  the options: the shape has that size in that phase and after it, and earlier phases keep it as
  it was. The status bar says so the first time, and Undo takes the resize back. A zone and a bar
  of a Sankey keep one size in every phase.
- File, Browse examples has a first incident response playbook on the tab "Security": "A stolen
  access key". The roles that answer stand above, the response in the middle in four parts
  (detect and analyse, contain, eradicate and recover, afterwards) with the steps of each one
  under the other, and what is involved below. Press 3D in the bar to see the three layers apart.
  In the Story view Space plays it, and the keys ' and ; go a step on and back, with notes for
  whoever leads the exercise. Save a copy and make it yours: set the state of a step, change who
  owns it, record a decision at a fork. It is drawn with the shapes of the pack Incident
  response: its four parts are Response phases, the three steps that change the system are
  Response actions, an Incident says what went wrong, and one Evidence is what is kept. A STRIDE
  mark beside the Incident says S E, for spoofing and elevation of privilege, which is our own
  reading. It follows the public incident response playbooks of AWS samples in our own words,
  and nothing of a playbook is run.
- A new pack of shapes, Incident response, for drawing how a team answers a security incident. It
  has four shapes. Incident is what went wrong, as the team names it. Response phase is a zone for
  one part of the response, such as containment, with its steps inside. Response action is a step
  that changes the system, such as switching a key off: a teal rounded box with a wrench on its
  face. In a run a person does it, as a Human step. Evidence is something kept as proof. Find them
  in the Library and under "Shape…" in Incident response, or type incident, evidence, response phase
  or response action after "/". "Put in…" offers the Response phase when an Incident, an Evidence or
  a Response action is selected. The Incident shows a broken tile on its face and the Evidence a
  tag, each its own picture. The Response phase is a plain zone with no picture of its own. The
  other steps, forks, signals and people of a playbook are shapes of the other packs. A STRIDE mark
  of Threat modelling, grouped with an Incident, says its kind.
- A large drawing whose shapes change size again and again, as when an agent lays it out anew,
  no longer makes the browser tab keep more and more memory during a long sitting.
- In Settings, Agent's style guide, when the app's server is slow to answer: a text you type after
  pressing "Put back the app's own" stays in the field when the app's own text is put back, and is
  saved when you close Settings or leave the field after typing more. "Keep what is there now"
  also waits while an earlier save of that text is still on its way; rest the pointer on the
  greyed button, or reach it with Tab, to read why it waits.
- Draw from a file checks a Terraform file for secrets block by block. A variable, an output or a
  local that is named like a password, a key or a token, or is marked `sensitive`, and is set to a
  plain text is held back, wherever in its block the text stands, and so is a line of a heredoc,
  such as a machine's start script, that sets such a name to a plain value.
  `superglass draw-from <path>` checks the whole file, also past the part that it prints. You can
  still send such a file: send the message again in a chat, or add `--send-anyway` to the command.
- Threat modelling has one more shape, the STRIDE mark: a small violet plate that says which kind
  of threat is meant. A new mark shows a question mark. Type a letter over it, S, T, R, I, D or E,
  or the name of a kind: Spoofing, Tampering, Repudiation, Information disclosure, Denial of
  service or Elevation of privilege. Letters with spaces between them, such as S E, say several
  kinds. Drop the mark beside a shape, select the two and group them: the kinds are then said of
  that shape. Find the mark in the Library and under "Shape…" in Threat modelling, or type
  stride after "/". An agent adds it as the concept `threat-stride`. The app works out no kind
  by itself.
- A shape can wear a picture on its top. When the file of a drawing names a picture on a box, a
  rounded box, an ellipse, a hexagon, a diamond or a parallelogram (`picture` on the style of the
  shape, with `pictureTile` for the width of one tile, 40 when none is given), the picture
  repeats across the top of the shape, cut to its outline, and turns with the shape. You see it
  in 3D and in the flat view, in an embedded diagram and in Present. Icons, picture shapes, text,
  figures and 3D model shapes keep their colour. A shape that also has a gradient shows
  the picture and no gradient. The name of such a shape lies on a small plate in the colour of
  the shape, so the picture does not cross the words. Pictures that cannot be drawn get one
  message that counts them and names the first, not one message each. The viewer file grew by
  7,362 bytes (2,637 packed).
- A recording is kept when you press Stop. With Record on, open More and choose Recordings… (or
  find it in the list of commands) to see the kept recordings: the drawing's name, the day and the
  length, each with Play, Save again… and Forget. Play brings a kept recording back to the corner
  and plays it; Save again… brings it back and opens the Export window on it, so a recording can
  still be played and saved after the page was loaded anew. A kept recording plays and saves on
  the drawing it was recorded on: open that drawing first. The list says where they are kept: the
  folder `.recordings` of your workspace. Discard removes the kept recording too; Close lets the
  take go and leaves it kept.
  Recordings are kept when Superglass runs from its own server on your computer; a page with no
  such server records, plays and saves, shows no list and sends no recording anywhere. We tried it
  in Chrome only.
- In Settings, Agent's style guide, when the app's server is slow to answer: where two saves of
  one text are answered out of their order, the line under the field no longer says "Not kept" of
  a text that is the file, and a refusal there is drawn in the colour of text instead of grey.
  While an earlier save of your text is still out past its time, "Keep what is there now" is
  greyed. If you press "Put back the app's own" and close Settings before the server answers,
  the text that stood in the field at that press is not sent after it.
- Select a Human step and the part About it of its panel has two more rows: Owner, for who holds
  the step, and Tracker, for the system the work is kept in. A holder that you had typed there
  as a fact of your own named owner stands in the row Owner. Amazon SageMaker Ground Truth, which
  runs as a human step, has the two rows too.
- The story of a PlantUML sequence diagram tells its notes, its blocks and its dividers too, where
  they stand in the file. A note is a step that says where it stands, such as "Note at Press: Ink
  is low", and lights its one or two shapes; a note of several lines keeps its lines. The head of
  an `alt`, `opt`, `loop` or `par` block, and of each `else`, is a step that reads as a sentence:
  "If the proof is clean:". A divider is a step that says its title. The message after opening
  counts a note or a divider as left out only where the story does not tell it.
- A connector that says "trusts" is a double line in a saved SVG and PDF too, as on the stage: two
  thin lines with the page between them, round its bends, beside its label, with its dashes and
  its arrowhead. Before, the saved file drew one plain line. Where two shapes stand so close
  that the pair has no room, the saved file keeps one line. Slides and the 3D model file still
  draw one line. We looked at the SVG in Chrome and at the PDF as Ghostscript draws it.
- A loop now comes with its two shapes when you copy them. Select two shapes that have a loop
  between them and press Ctrl+D (Cmd+D on a Mac): the copies have the loop too, with its colour,
  width, bends and texts. Copy and paste, and a drag that makes copies, do the same. A zone that
  you copy with the shapes on it brings their loops, and so does a copy that an agent makes
  (`copyShapes`). Before, the copies came without the loop.
- In the 3D view, a column of layer names shows twelve names at most. When a column holds more, a
  small plate under its last name now says how many more layers there are, such as "3 more
  layers". The plate is not a name: clicking it does nothing. A view fitted from the usual corner
  and a saved picture show it whole. Seen square from a side, a long column can still run below
  the window after a fit: drag the drawing up to read it.
- Add a Terraform file, such as `main.tf`, to a chat message and ask your agent to draw it: your
  agent is now told how to draw that kind of file. The guide asks for one shape for each
  resource, named by its address, a VPC and its subnets as zones around what stands in them, and
  a connector from a resource to each other resource that it names. It asks the agent to count
  variables, outputs and data sources in the note of the drawing, not to draw them, and to copy
  no default or other value from the file. `superglass draw-from <path>` prints the same guide.
- The agent in the chat is now told, from its first message on, which operation serves an
  everyday ask: duplicating shapes or lining them up, splitting a layer, drawing a Sankey,
  bringing another diagram to the front, starting from an example, recording the canvas. It is
  also told that the dark look of a drawing is its to set, while dark or light of the app is
  your own switch.
- On the whole screen an embedded diagram takes three keys. L opens the list of Layers and closes
  it again, V does the same for Views, and inside a shape Backspace goes out one level, as the
  button Out does. L and V work while the bar has the word, and the tip of each word and of Out
  names its key. The keys work on the whole screen only, not in the small frame in the page, and
  not while you type in Find: there L and V are letters and Backspace takes a letter away. We
  tried it in Chrome only. The viewer file grew by 607 bytes (225 packed).
- In AI factory, Play now sends the dots of a drawing while you present it, after you open it from
  a link that plays, and after a step key, where no work would take a step. Before, Space moved
  nothing there.
- A drawing file can give a shape another size from a later phase on. In the file, add "size" with
  a "width", a "depth" or a "height" to an entry of the shape's "later". With that phase shown the
  shape is drawn in that size, on the stage and in the pictures of that phase; earlier phases keep
  the size it starts with. The shape's options say so under "About it", for example 'From "Pilot"
  on: resized.', with "Take it back". An older copy of the app leaves that size out when it saves
  the file.
- A sticky note keeps code as you type it. In the note's editor, put lines between two fences (a line
  of three backticks or three tildes before them and after them): the look beside the field shows them
  in a monospace font, letter for letter, and their stars, dashes and hashes stay signs. On the canvas
  the lines stand in the same font, without the fences.
- In a diagram that stands in a web page, going into the diagram inside a shape and back out now
  moves as in the app: the view closes in on the shape, a veil in the colour of the drawing comes
  down, and the diagram inside opens out from the middle. Nothing moves where your computer asks
  for less motion. We tried it in Chrome only, with a mouse. The viewer file grew by 680 bytes
  (280 packed).
- In a checkout of the repository, `node scripts/viewer-served.mjs --public` says in one line
  whether the published viewer of embedded diagrams is the build of that checkout: the same,
  older by so many commits, not the same, or not there. It compares the published file with the
  viewer that you built in the checkout. With no built viewer there, it goes by the commit that
  the site names for itself, and the line says so. The line ends with the commit of your
  checkout. It only reads.
- Mermaid C4 diagrams open. A file that begins with `C4Context`, `C4Container`, `C4Component`,
  `C4Dynamic` or `C4Deployment` opens as a new diagram with the C4 shapes of Superglass: each
  person, system, container, component, database and queue is its shape, each boundary a zone
  around its shapes, and each relation a connector with its words. It opens wherever a Mermaid
  file opens: File, Open diagram, a drop on the drawing, `superglass new --from`, the
  `create_diagram` tool, and a `mermaid` block in a Markdown file. Styles, tags and links are left
  out, and the message says how many.
- Your agent can set the canvas picture. Ask it to put a picture behind the drawing, to make its
  tiles larger or smaller, or to take the picture off again. It can use a picture that the drawing
  already holds, or bring one itself. In a script it is `backgroundPicture` and
  `backgroundPictureTile` of `setSettings`.
- "Sankey: edit the amounts" in the list of commands opens the amounts of the selected bar or band of
  a Sankey. In a long list of amounts, Tab now lands on the first amount you can see, and scrolling
  with the wheel no longer takes the keyboard out of the rows.
- The README that `superglass pack check <folder> --page` makes for a pack now says "pictures" for
  the files in the pack's `icons` folder, as the app does: "3 pictures", the heading "Pictures", and
  "Place a picture on a diagram with Insert > My shapes." "Icon" now means only an icon set. The
  folder is still named `icons`, and so is the key `icons` in `superglass-pack.json` and in `--json`.
  A README made by an older Superglass says "Icons" until you make it again with `--page`. The
  starter pack and the README of the extra shapes say "pictures" too.
- The page of examples that an agent reads (`skills/superglass/extend-examples.md`) now says how
  you keep an example as a file to change: Help, Extend Superglass, the row that shows it, "Save
  as a file". That page and `docs/extensions.md` say that the file keeps the id of its example:
  added where you tried the example, it replaces it, and "Put back" brings the example back. A
  second press on "Save as a file" while a save is still open no longer saves a second time.
- On the whole screen an embedded diagram has a third word in its bar: Find. Press it and a small
  field opens with the keyboard in it. Type a few letters and the shapes of the open diagram that
  match are listed by name, the best match first: eight at the most, with a line that says how
  many more there are. Down and Up walk the names. Enter, or a press on a name, moves the view to
  that shape and lights it, and its card comes where the shape has one. A screen reader says how
  many shapes were found, and a name once you walk to it. While you type, no key turns the view
  or walks the saved views. Press Find again to close the field; Esc closes it too where the
  browser passes the key on, though on the whole screen most browsers keep Esc as their way back
  to the page. However you leave the whole screen, the field closes and the diagram in the page
  shows what it showed there before. Inside a shape Find looks in the diagram there. It finds
  shapes, not connectors, and a very long name by its first 200 letters. What you type stays in
  the field: it is not sent or kept anywhere. Only one of the three lists, Layers, Views and Find,
  is open at a time, and a list no longer runs past the left edge of a narrow screen. We tried it
  in Chrome only. The viewer file grew by 11,576 bytes (4,110 packed).
- In a diagram that stands in a web page, click the small 3D model beside a shape to go into the
  diagram inside it, as in the app. Before, only the mark in the corner of the shape went
  inside. A drag that starts on the model still moves the drawing, and the right button on the
  model opens nothing. "Out" on the plate brings you back. We tried it in Chrome only, with a
  mouse. The viewer file grew by 567 bytes (301 packed).
- In an embedded diagram, layers no longer fade or go away as you zoom in, in 3D and in the flat
  view, in the small frame and on the whole screen. A layer is off the stage only when you clear
  its tick in Layers, when the drawing hides it, or when a saved view leaves it out. The viewer
  file grew by 125 bytes (131 packed).
- A saved recording can show the mouse pointer. In the Export window, on The recording, turn on
  Pointer. The video then shows an arrow where the pointer was over the canvas, and a ring at each
  press. Pointer is off until you turn it on, and the browser remembers your choice. It shows only
  for a recording in which you moved the pointer over the canvas. We tried it in Chrome only.
- One request of an agent moves your camera to four places at the most, and before each move it
  looks whether your hand is busy: while you drag a shape, type or play a recording, the camera
  stays where it is. A recording that you begin while such a request is on its way stays yours:
  the tab stays in Basic and the agent is told why. In the chat, the phase that an agent showed
  stands in quotation marks.
- An agent can now show your drawing as of one phase on the canvas, and move your camera to a chosen
  position in one step, in the tab where you are. Ask it in the chat, or use the tool `set_view`
  with `phase` or `pose`, or the commands `superglass view <diagram> phase <name>` and
  `superglass view <diagram> pose '<json>'`. A recording that runs keeps both, so a film that an
  agent records can change the phase and the camera like one that you record by hand.
- The viewer of embedded diagrams is published. A page with a block, and a page saved with "Save
  as an HTML page", now shows its diagram: the viewer is served at
  `royosherove.github.io/superglass/v1/viewer.min.js`. We checked that the address answers with
  the file that was built, and that a saved page shows its diagram. The Export window,
  `superglass embed` and the `embed_diagram` tool no longer say that the viewer is not published.
- A diagram in a web page of your own can start by itself. Give the block the option play
  (`superglass embed <diagram> --play auto`, or `play` for your agent): the data flow runs as soon as
  the diagram is drawn, the bar with Stop, 2D and 3D stays in sight, and the line that says how to
  turn the view leaves after a while. One press on Stop, or the space bar, stops it, and it stays
  stopped. Where the reader's system asks for less motion it stands still until Play is pressed.
  Without the option nothing moves until Play is pressed.

## 0.10.0

- The workflow that publishes the viewer of embedded diagrams can be started on main between
  releases, not only on the tag of a release. A start by hand is a dry run unless its box is
  cleared, and the settings of the repository decide which branches and tags may publish. Before a
  viewer is published, blocks kept from earlier are read again, so a block that stands in a page
  goes on showing its diagram.
- Dropping a great many files on the editor of a sticky note no longer holds the page. The editor
  tries the first eight picture files, says that the rest were not tried, and stops when you close
  it.
- In an embedded diagram the mouse now works as on the canvas of the app. Drag with the left
  button to move the drawing, in 2D and in 3D, also when the drag starts on a shape. Turn the
  wheel to zoom in and out where the pointer is. Drag with the right button to turn the 3D
  view; a left drag no longer turns it. A click on the mark in the corner of a shape still
  opens the diagram inside it. Touch and the keys work the same. We tried it in Chrome only.
  The viewer file grew by 126 bytes (96 packed).
- The Embed in HTML panel of the Export window says that the viewer is not published yet. Until
  it is, a page with the block, and a page saved with "Save as an HTML page", shows no diagram.
  You can still copy the block and save the page, to prepare a page of your own.
- An export that your agent asks for never replaces a diagram. If `export_diagram` is given the
  path of a diagram's file in the workspace, it writes nothing and says to give another name, or
  no path, which puts the file in the `exports` folder. A file that has a second name (a hard
  link) is made new, and the other name keeps what it held. Any other file at the path is
  replaced. `export_diagram` is marked as a tool that replaces a file, so an agent program that
  asks before such tools asks before an export.
- Your agent now gets the embed block of a large diagram too. When the block is longer than 40,000
  letters, `embed_diagram` writes it to a file, `exports/<diagram id>-embed.html` in the workspace
  folder, and answers with the path. The file is a complete page with the diagram in it: open it in
  a browser, or copy the two lines of the block out of it. A shorter block still comes in the
  answer and writes no file. A drawing that keeps the files of a factory folder still gets no block
  and no file.
- On the whole screen an embedded diagram has a second word in its bar: Views. Press it and a
  small list opens with the saved views of the diagram by name; press a name and the diagram goes
  to that view. The arrow keys walk the views too: Right or Page Down goes to the next one, Left
  or Page Up to the one before, and Home to the first. In a diagram with fewer than two saved
  views the word is not there and the four arrow keys move the drawing instead. When you leave the
  whole screen, the diagram in the page shows what it showed there before you went to a view,
  every time. If you leave while inside a shape, you find it so when you come out. Inside a shape the list
  holds the views of the diagram there. Only one of the two lists, Layers and Views, is open at a
  time. On a narrow screen, such as a phone held upright, the bar stands on two rows so that the
  button that leaves the whole screen stays in sight. The diagram of the first page now has two
  saved views, Bakehouse from above and Shop front, so you can try it. We tried it in Chrome only.
  The viewer file grew by 3,920 bytes (1,367 packed).
- A take that you began yourself stays yours. An agent can stop it and play it, but it cannot
  discard it, and it cannot take your tab out of Basic while you record it or still hold it: it
  is told to leave that to you. The chat now names what an agent did with a recording, such as
  "Started a recording" or "Discarded the recording".
- An agent can now record for you. With a diagram open in the Basic interface, ask it to start a
  recording: the Record tab turns on and the button at the top right of the canvas reads Stop with
  the time, as after your own press. The agent can also stop the take, play it, stop the replay
  and discard it (`set_view` with `record`, or `superglass view <diagram> record start`). Its own
  changes to the diagram are in the take. You save a take as a film with Save, beside Play.
- Choose a picture for the canvas of a drawing. Right-click an empty place of the canvas, open
  "Canvas colour" and choose "A picture…". The same row is under View, Canvas, and the list of
  commands has "Choose a canvas picture…". Pick one picture from your computer and it repeats
  behind the drawing. With nothing selected, the Design tab then shows "Canvas picture": the name
  of the file, "Tile size" for the width of one tile, and "Remove" to go back to the plain canvas
  colour. One Undo takes a chosen picture back. The drawing keeps a copy that the page draws of
  your picture, never the file itself, so where and with what a photo was taken is not kept.
- In a diagram that stands in a web page, the small 3D model of a diagram inside a shape is worked
  out only while the pointer rests on that shape. Move on, leave the frame, click or press a key
  and the work stops, so the page stays smooth when the pointer crosses many such shapes; rest on
  the shape again and the work goes on where it stopped. A click on the mark in the corner of a
  shape goes inside at once and does not wait for a model that is being worked out. The card of
  the shape takes a corner clear of the model; in a frame too small for both, the model stands
  alone.
- In a diagram that stands in a web page, rest the mouse or a pen on a shape with a diagram inside
  and a small 3D model of that diagram comes beside the shape and turns slowly, as in the app. It
  comes in the 3D view only (press 3D in the bar), not in the flat view and not for a finger. It
  goes when the pointer leaves the shape and the model, at a press, at a key, and at once when the
  pointer leaves the frame. It keeps clear of the bar and of the plate that says where you are. A
  click on the model does not go inside: click the mark in the corner of the shape for that. The
  browser's menu does not open on the model. A frame with no room for the model shows none: the
  card in its corner still names the diagram inside and says how many shapes it holds. A diagram
  inside that is too heavy for the viewer gets no model. To try it on this computer, build the
  viewer as the entry below on a diagram that grows with its box says, open
  `dist-first-page/report.html`, press 3D and rest the mouse on "Oven". The viewer file grew by
  30,668 bytes packed (81,383 as written).
- Under the icon set Hand-drawn, a round shape in the 3D view (a database, a rounded box, an
  ellipse or a cloud) has a pen line down each of its two sides, from its top to its foot, where
  you see its edge. Turn the view and the two lines go round the shape with you.
- In the tab "Amounts" of a bar or a band of a Sankey, Up and Down go from one amount to the next,
  and Enter keeps what you typed and goes one row down. One press of Tab leaves the rows, however
  long the sheet is. A screen reader tells how many rows there are, and reads the new sums of what
  is selected after an amount changes.
- Drop a picture file on the editor of a sticky note and it goes into the note like a pasted one.
  The app draws the picture again and gives it a line of its own. Under "As it looks" it lands
  after the line you drop it on. A file that is not a PNG, JPEG, GIF or WebP picture adds nothing,
  and the editor says so.
- The Embed in HTML panel of the Export window shows where each part goes. The whole block comes
  first, then part 1 (the diagram) and part 2 (the viewer line), in the order they stand in a page.
  Each has a sentence that says where to paste it and its own Copy button, and a small drawn page
  beside them marks the two places. "Save as an HTML page" downloads a complete page with the
  diagram already in it: open it in a browser, or send it to someone. The page needs the internet to
  show the diagram, and it holds the whole diagram, hidden layers and notes too.
- Your agent can put a live diagram into a web page that it writes, a report or a page of
  documentation. Through the MCP server it calls `embed_diagram` with the id of the diagram and gets
  the block of HTML to write into the page: the element that holds the diagram, then the script
  line. `view` sets whether the diagram shows flat or in 3D first, and `height` how tall it stands
  in the page, in pixels. The block holds the whole diagram, also the layers and notes that are
  hidden at first. The diagram is not changed. A block of more than 40,000 letters is written to a
  file in the `exports` folder of the workspace, and the answer names the file. The block of a
  drawing that keeps the files of a factory folder is not handed to an agent: copy such a block
  yourself in the Export window, with "Embed in HTML" and "Copy the block". The chat inside the app does not have this tool. The script line names the address of
  the viewer, which answers only from the next release on.
- On the whole screen an embedded diagram has one more word in its bar: Layers. Press it and a
  small list opens with the layers of the diagram, the top one first, each with a tick. Press a
  tick to hide that layer and press it again to show it; Show all brings them back. The drawing
  itself does not change, and when you leave the whole screen every layer is shown again. Inside
  a shape the list holds the layers of the diagram there. The word is there only on the whole
  screen and only where the diagram has two layers or more. From the keyboard, Tab reaches the
  word and each tick, and Enter or Space presses; press the word again to close the list. The
  diagram of the first page now has a second layer, Sales, so you can try it. Layers is our
  first guess at what helps on the whole screen: tell us what you miss there. We tried it in
  Chrome only. The viewer file grew by 3,566 bytes (1,750 packed).
- To show a diagram live in a page of your own, run `superglass embed <diagram> -o page.html`: it makes
  a page that shows it. Or paste the block of HTML that `superglass embed <diagram>` prints into any
  page. A diagram file is all the command needs: no server and no browser. `--head` and `--body` print
  the two parts for a page with several diagrams, and `--json` gives them as data. The block holds the
  whole diagram, also what the page does not show at first. The command says how many pictures and 3D
  models are stored outside the diagram and are not in the block. A page with the block loads the
  viewer over the network, and with this release the viewer is served: from this release on such a
  page shows the diagram.
- Select a shape, a zone or several shapes in the 3D view: where their layer has a layer beside it,
  the status bar now begins with "Drag it onto the sheet beside to move it to that layer." So you
  learn of that drag before you try it; before, the bar said it only while you held the thing. It
  is said only where the drag would work: with the sheets shown, and not where the layer beside is
  locked or hidden.
- The card of a shape in a diagram that stands in a web page now shows the words that the author
  wrote about the shape, in a row under its state: plain text, at most 160 letters and six lines.
  A link in them reads as its words and cannot be pressed, and a picture reads as what it shows. A
  shape that has only a name and such words has a card now. A screen reader is told the name and
  the kind of the shape, and not these words. To try it on this computer, give a shape an
  explanation and rest the mouse on it as the entry below on the card says. The viewer file grew by
  126 bytes packed (223 as written).
- A layer that you split more than once comes back as it was. Split a layer two or three times, then
  merge the new layers back into it, all in one go or one by one with the newest first, and the layer
  is what it was before the first split. While one of the new layers still stands beside it, the layer
  keeps its sheet where it lay. `splitLayer` and `mergeLayers` do the same for your agent.
- A zone with a dashed or dotted outline keeps it when you copy or cut it and paste it. Select the
  zone, press Ctrl+C and Ctrl+V (Cmd+C and Cmd+V on a Mac), and the copy arrives with its dashes or
  its dots, alone or with the shapes that stand on it, in the same drawing, in another tab or in
  another drawing. Before, a pasted zone arrived with a solid outline; Duplicate already kept the
  dashes.
- The answers of one batch of operations may be 100 million characters long together (`results`
  and `warnings`). A batch whose answers would be longer is refused whole and nothing is changed:
  the message names the operation where they pass that length, so send the operations before it
  as one batch, and the rest after it.
- Shift+] and Shift+[ now move the selection a whole floor up or down, also in a drawing where
  layers stand side by side, and so does Shift with a drag up or down in the 3D view. Before, the
  first step from a layer with a layer beside it went sideways, onto that layer. Where the floor
  above or below has several layers, the shapes land on the one whose sheet lies under or over the
  middle of the shape you hold, or of the shape you selected last, else on the first layer of that
  floor that is shown and not locked. To move something to the layer beside it, drag it onto the
  sheet of that layer or use "Move to layer" in the menu of the shape: that menu shows the two keys
  beside the layers they go to. In a drawing with no layers side by side nothing changes.
- Your agent or a script can move or copy a zone with the shapes in it. Send `"contents": true` with
  `moveToLayer` or `copyShapes` and each zone that you name takes the shapes that stand in it
  along, and the shapes of a zone inside it. A locked shape stays where it is when its zone moves to
  another layer, and it is copied when its zone is copied. Without `contents` only the shapes you
  name go, and the answer says how many shapes stand in the zone and were left.
- Drag a shape, a zone or a group onto the layer beside it. In the 3D view with the sheets shown,
  layers that stand side by side each have a sheet. Drag a thing until its middle is over the sheet
  of the other layer and it joins that layer while you still hold it, with the shapes that stand in
  a zone and the rest of a group; the sheet it left goes back to where it was. Hold Cmd on a Mac, or
  Ctrl on Windows and Linux, to keep it on its layer: the sheet of that layer then grows after it.
  Escape puts it back and one Undo takes the move back. A shape whose middle already lies over the
  sheet of the other layer joins that layer as soon as you drag it: Undo puts it back. A drag that
  holds only some shapes of a group stays on its layer, so the group stays whole. Where Settings
  has "A layer sheet fits" on "The whole drawing", a layer with no box of its own has that one
  sheet, so a drag seldom leaves it: "Move to layer" in the menu of the shape always does.
- Record, a first step. In the simple interface, in Basic, a tab Record stands after Basic; in the
  classic top bar the switch has a third part, Record. With it on, one button stands at the top
  right of the canvas: press Record, work on the drawing, press Stop, then Play to watch the take
  on the canvas or Discard to drop it. A take holds what the drawing and the view did, for up to
  ten minutes. A replay never changes your drawing: a key, a press or leaving a diagram ends it,
  and your drawing, Undo and view are as they were. Save…, beside Play, opens the Export window
  on "The recording": choose MP4, GIF or WebM, as recorded or in Full HD, and Export downloads
  the take as a video of the canvas alone, with no grid, handles or bars in it. MP4 is chosen
  first, a GIF holds up to one minute, and the window opens on what you saved last. It shows how
  far the video is, and a key or a press ends the saving as it ends a replay.
  A take keeps the data flow too: Play, Pause, Stop and a burst that
  you press while recording show in the replay and in the video as they flowed, and your own
  data flow is as you left it afterwards. The take itself is not kept: it is gone when you leave
  Record.
- At the top right of the canvas the list of hidden layers and the update card now stand one under
  the other. Before, they could lie on each other, and in the flat view with the side panel hidden
  the update card could cover the button that shows the panel.
- In a diagram that stands in a web page you can now go into the diagram inside a shape. A shape
  with a diagram inside it shows a small mark in its corner: click the mark, and the diagram inside
  is shown. A small plate at the top left then says "Inside" with the name of the shape and has an
  Out button that brings you back, one level a press; Tab and Enter reach it, and Esc does the
  same. On the whole screen Esc stays the browser's way back to the page, so use Out there.
  Nothing in the drawing changes. A diagram inside that is too heavy for the viewer does not
  open: a line at the top left says for a few seconds that it is too large to show in a page.
  The keyboard alone cannot go in. To try it on this computer, build the viewer as the entry
  below on a diagram that grows with its box says, open `dist-first-page/report.html` and click
  the mark on "Oven". The viewer file grew by 1,114 bytes packed, and by 718 more with Esc and
  the line.
- Rest the mouse on a shape of a diagram that stands in a web page, and after a moment a small card
  in a corner of its frame says what the shape is: its name, its kind, its state, a small map of
  what comes in and what goes out, and the diagram inside it with how many shapes that holds. The
  map has a row for each neighbour: a small box in its colour, its name and what the connector
  between the two says. A side with more than four neighbours shows three and says how many more
  there are. A shape that has only a name and that nothing joins has no card. The card stands
  clear of the bar, of the plate that says where you are and of its own shape, and in a low frame
  it ends at a whole row with "… and more". It goes when you move off the shape, press, type, turn
  the wheel or scroll the frame out of the window, and a press never lands on it. A finger brings
  no card, and a frame smaller than 360 by 260 pixels has none. In a frame narrower than 610
  pixels the plate that says where you are stands under the bar. To try it on this computer,
  build the viewer as the entry below on a diagram that grows with its box says, and rest the
  mouse on a shape of the diagram in your page. The card and its map added 4,753 bytes packed to
  the viewer file (12,124 as written).
- A zone that you move to another layer by name takes its shapes with it. "Move to layer" in the
  right-click menu (under More) and on the bar over a shape, "On layer" in Properties and "Move
  selection here" in the menu of a layer now move a selected zone together with the shapes that
  stand in it, each at its place, as a drag and Shift+] do. Before, the zone went alone. Locked
  shapes stay where they are, the message counts everything that moved, and one Undo puts it all
  back.
- Copy, Cut and Duplicate of a zone take along the shapes that stand on it and the connectors
  between them, as dragging the zone carries them. Select a zone alone by its edge or its title,
  press Ctrl+C and Ctrl+V (Cmd+C and Cmd+V on a Mac), and the zone arrives with its shapes, each
  where it stood on the zone. A locked shape on the zone is copied with it; on Cut it stays where
  it is.
- A shape that you gave a colour can have the colour of its kind back. Where you pick the fill of a
  shape (the colours chip on the bar over a selection, or Fill in the panel), the palette now begins
  with Default. Press it and each selected shape wears the colour that a new shape of its kind has
  in this drawing; an icon gets back the colours it was drawn in. Default is ticked while a shape
  wears that colour, and one Undo takes the choice back.
- An embedded diagram can fill the whole screen. Move the pointer over the diagram in your page:
  the bar at its top now ends with a button that shows four corners. Press it and the diagram takes
  the whole screen; press it again, or press Esc, and you are back in the page with the same view.
  From the keyboard, Tab reaches the button and Enter presses it. The button is not there where
  the browser gives no whole screen: on an iPhone, in a page that forbids it, and in a page that is
  shown inside another page that does not allow it. We tried it in Chrome only: please try it in
  Safari. To try it on this computer, build the viewer again as the next entry says and reload
  your page. The viewer file grew by 2,139 bytes (867 packed).
- A diagram in a page of your own grows and shrinks with its box. A diagram that opens with its
  start view shows the same part of the drawing in a larger box, only larger, and in a smaller box,
  only smaller. Once you zoom it, move it or press Fit, it keeps its size, as in a window of the
  app. A diagram without a start view fills its box at every size. To try it on this computer: run
  `node scripts/build-viewer.mjs`, put `dist/v1/viewer.min.js` next to your page, and make the box
  of the diagram wider or narrower. The viewer's file is 593 bytes larger when packed.
- A diagram can stand in a web page of your own, and you no longer write its block by hand. Open
  Export (in the File menu, or by a right click on an empty place of the drawing), choose "Embed in
  HTML" at the foot of the list of formats, press "Copy the block" and paste it into your page. Two
  more buttons copy its two parts on their own, its div and its script line, for a page that wants
  them in different places. "Opens in" sets whether the diagram shows flat or in 3D first, and
  "Height" how tall it stands in the page, in pixels; left as they are, the diagram opens in its own
  view in a box of the usual size. In the page people can look around and cannot change the
  diagram. Scrolling the mouse wheel over the diagram zooms it, as in the app; to scroll the page,
  move the pointer off the diagram. The block holds the whole diagram, also the layers and notes
  that are hidden at first. The script line names the address of the viewer, which
  answers only from the next release on; from then on the page needs the internet, for it loads the
  viewer when it opens. To try it on this computer before that: run `node scripts/build-viewer.mjs`,
  which writes `dist/v1/viewer.min.js`, copy that file next to your page, and in the script line of
  your page put the name of that file, `viewer.min.js`, where the address stands. The page then
  shows the diagram, opened from the disk or from a local web server.
- Your agent or a script gives a shape a gradient and takes it off again. In the `style` of `addShape`,
  `updateShape` and `updateWhere`, `fillFrom` and `fillTo` are the two colours and `fillDirection` is
  `down`, `right`, `up` or `left`. `fillTo` alone starts at the colour the shape has, and
  `"fillTo": null` makes the shape one colour again. The fill of a gradient is the middle of its two
  colours: the app writes it and the answer names it. A `fill` sent alone makes the shape one colour,
  and a shape that draws no gradient, such as a can, a sticky note or an icon, keeps the middle as
  its colour. The answer says either in one line.
- An SVG picture that draw.io saved with its drawing inside now opens as that drawing. Drop it on the
  drawing by itself, or pick it with "Open diagram": the drawing opens in a tab of its own. To add the
  picture itself, hold Alt (Option on a Mac) while you drop it, or run "Add artwork from an SVG file".
- A drawing can have a picture as its canvas. The picture repeats behind the drawing, in the 2D and
  the 3D view, in a PNG, JPEG or WebP, in a video and while presenting; its see-through parts show
  the canvas colour. A drawing file names the picture: in its settings, `"backgroundPicture"` holds
  the id of a PNG, JPEG, GIF or WebP of the drawing's files (up to 4,096 x 4,096 px) and
  `"backgroundPictureTile"` the width of one tile, 40 where it says none. To choose one, right-click
  the canvas: "Canvas colour", then "A picture…". A picture
  taken with a see-through background or another colour leaves it out. Where the picture cannot be
  drawn the canvas keeps its colour and one sentence says why.
- The simple interface no longer explains what Basic is. In Basic the line under the top line shows
  the counts of your drawing, and says "playing" or "paused" only while data flows. Hovering over
  "Basic", its row under "More" and its command in the list of commands show the name alone.
- A Mermaid block diagram opens as a new diagram: a `.mmd` or `.mermaid` file that begins with `block` or
  `block-beta`. Each block is a shape, in the same bracket forms as a flowchart, a block that holds other
  blocks is a zone, and each edge is a connector with its words. Superglass lays the blocks out itself, so
  the columns, widths and empty cells of the file are not kept, and the message after opening says how many
  such hints it left out. Choose it in File, Open diagram, drop it on the drawing, or hand it to
  `superglass new --from` or to an agent. Such a block in a Markdown file opens by Open diagram or a drop.
- A saved SVG file, the design document and the small picture of a diagram inside a shape now show
  the gradient of a shape's fill, in its direction and turned with the shape. A PDF, slides and a 3D
  model file still show its middle colour and say so.
- A zone can have a gradient too. Select the zone and choose "Add a gradient to the fill" in the
  list of commands, then change its colours or turn it in the row "Fill" of the Design tab, as for
  a plain shape. The floor of the zone shows the gradient in the 3D view and the flat view, in a PNG
  and while presenting. The floor is drawn at half opacity at the least, so the gradient is seen;
  the wall and the outline of the zone stay as faint as the zone and keep one colour. A saved SVG,
  a PDF, slides and a 3D model file show the zone in one colour.
- In the tutorial "Simulate: a verdict and a what-if", the clip of the task that writes the what-if
  into the drawing now shows the list of commands being opened, the command's name being typed and
  what the app does next.
- In Build of AI factory, more new shapes offer what usually goes with them, one press away. A new
  AI model offers "Gateway in front" and a new MCP server "Tool gateway in front". A new trigger
  offers "Agent" and "Guardrail", a new event stream "Listener", a new guardrail "Trigger", and a
  new channel "User" and "Agent". The list "Add what goes with this shape…" of an agent (Alt+R,
  Option+R on a Mac) gains "Guardrail" and "Evaluator". An offer that would split the line of the
  work in two is greyed and says why.
- In "What it needs", a need that is a list, such as the platforms of a build service, shows each of its
  words as a chip with a cross that removes it. "Add" lists the words that are not said yet; where a list
  takes any word, such as a region, type the word and press Enter. The definition file writes the list
  as [macos, gpu].
- `superglass new --from-open-factory <folder> --dry-run` also looks for five things that the Open
  Factory Spec asks for and that no single file shows: a worker or a runner that a file names, a stage
  that a transition goes to, a way from the start to the end, and the rubric of a scorer. Where one is
  not in the folder, the answer says so in a line with the file and its line, and `--json` has them
  under `acrossFiles`.
- When a step of a story gives a shape another name, an agent that adds a step to that story or
  removes one is now answered with that name, the one you read in the story as text, and with the
  id of the shape after it. Before, the answer used the name on the drawing.
- A new page, `docs/linked-diagrams.md`, says what a Diagram shape links to, what the app asks before it
  downloads a diagram from the web, when it checks for changes, where the copies are kept and how to forget
  one. The README links it.
- Present in the Movie view shows your movie to a room. With a movie in hand, press "Present" in
  the top bar, or Shift+5: the film fills the screen and the camera follows the movie's own path.
  Space plays and pauses it. The arrow keys go a step on or back, and the camera travels to the
  film's view of that step. The last picture stays when the film ends, and Esc gives you back the
  view you had.
- After "Split layer", "Show this layer and those beneath" keeps the layer beside it. Hold the name of
  either of the two, or choose the command with one of them in hand: both stay on the stage and only
  the layers above them go. The status bar names the layer beside, as in "Showing Services,
  Services 2 and the layer beneath. Esc shows everything." With "Fade layers as you zoom through
  them" on, the two fade together as you zoom down, and with "Reveal lower layers as you zoom in"
  they appear together. In the simple interface the line at the foot keeps "Esc shows everything."
  whole where it is short of room, and shortens the words before it.
- An agent or a script can now split a layer. The operation `splitLayer` sends the shapes that it
  names to a new layer beside the layer, at the same height, as "Split layer" does in the Layers
  pane. `mergeLayers` of the two brings the layer back as it was. The outline of a diagram now says
  which layers stand at one height: such a layer reads `beside` and the name of the first of them.
- A file from an older copy of the app that was set not to list findings about running its drawing now
  tells you when they are back. Open it in AI factory and the message reads, after the file's name, for
  example "3 findings about running this drawing are listed again."; Build lists them. It is said once,
  as the file opens, and only when the drawing has such findings. Save writes the file without the old
  setting.
- With the Hand-drawn icon set, a saved SVG or PDF now shows the same slanted pen lines in plain
  shapes as the canvas, with the name left clear. Slides, the 3D model file and a cylinder keep
  plain fills.
- The name of one shape can now face you or lie flat, whatever "Labels" says for the rest of the
  drawing. Select the shapes, open the list of commands and type "label": choose "Label: Face the
  camera" or "Label: Lie flat". "Label: As the drawing has it" makes them follow "Labels" again,
  and "Labels: As the drawing has them, whole drawing" does that for every shape, in the diagrams
  inside shapes too. One Undo takes each back. While a shape keeps its own, the line under
  "Labels" in the Design tab and the command "Labels face the camera" say how many do.
- While a shape's fill has a gradient, the row "Fill" of the Design tab shows its two colours, four
  arrows for its direction and "Remove", in the right bar and in the options of a shape. Choose a
  colour to change where the gradient starts or ends, press an arrow to turn it, or press "Remove"
  to give the shape its first colour back. With several shapes selected, a colour that differs
  among them reads "Mixed". Choosing a fill colour, such as "Fill: Red" in the list of commands or
  a colour of the floating bar, makes the shape one colour again, and one Undo brings the gradient
  back.
- In the 3D view, a tall shape now shows where a connector can stop on its side. While you drag
  the end of a connector over a side of a shape that stands tall, that side shows nine small rings:
  its two corners and its middle, each at the foot, half way up and at the top. The ring that will
  hold the end fills in, so you see where the connector lands before you let go. Hold Ctrl (Cmd on a
  Mac) to place the end freely: the rings stay and none fills in. Nothing is added while you are not
  dragging, and nothing in the flat view.
- A sticky note's editor now opens the way you last used it in this browser. If you chose "As it looks",
  the next double-click on any note opens it that way, ready to type: the first key you press goes
  after the note's last word. Choose "Markdown" and the editor opens with the Markdown field again.
  A note that cannot be typed as it looks still opens as Markdown, and your choice is kept.
- A Mermaid mind map opens as a new diagram: a `.mmd` or `.mermaid` file that begins with `mindmap`. Each
  line is a shape, joined by a plain line to its parent, the nearest line above it that is set in less, so
  the tree reads from its root outward. `id[words]` is a box, `id(words)` a rounded box, `id((words))` an
  ellipse, `id{{words}}` a hexagon and `id)words(` a cloud; a line of words alone is a rounded box. Choose it
  in File, Open diagram, drop it on the drawing, or hand it to `superglass new --from` or to an agent. Such
  a block in a Markdown file opens by Open diagram or a drop. The icon and the classes of a node are left
  out, and the message after opening says how many.
- The example pack with an icon set, `examples/packs/chalk`, has a README. Open the folder and you
  read the pack's name and its sentence, how to install it, how many pictures the set has of its own
  and where you choose the set once the pack is installed.
- A drawing in the icon set of a pack shows every connector with its arrowhead as soon as the set
  has loaded: each connector ends on the picture that is drawn, flat and in 3D. A picture or an
  export of that drawing shows the same.
- A picture taken with labels `flat` (`screenshot --labels flat`, `"labels": "flat"` of
  `screenshot_diagram`, the export option `labelMode`) now lays every name on the drawing, also the
  name of a shape whose file says `"labelMode": "billboard"`. In every other picture a shape that
  says its own label mode keeps it, and the lines under a picture of `screenshot_diagram` count the
  names that stand on plates.
- A Sankey with a long column of bars that an agent placed, or that was typed as text, opens as the
  same drawing every time. Before, some bars of such a column could change places each time the file
  was opened. Dragging bars never made such a column. For the few Sankeys that need it, the diagram
  file now also says `"followed": true` or `false` beside the place of a bar. An older version of the
  app keeps every place, leaves that word out and says
  `Ignored the unknown property "followed" on a bar of a Sankey by hand.` A file that changed at every
  opening changes once more the first time it is opened, and stays the same once it is saved.
- A plain shape's fill can now run from one colour into another. Select the shape, open the list of
  commands and choose "Add a gradient to the fill": the fill runs downward from its colour into a
  lighter or a darker shade of it. The same command then reads "Remove the gradient from the fill"
  and gives the shape its one colour back. It works on a box, a rounded box, an ellipse, a hexagon,
  a diamond, a parallelogram and a zone, on several at once, and one Undo takes it back. Over any
  other shape the command is greyed and says why. While the drawing is in the look Dark or Neon, the
  command waits over a fill that the look coloured: choose "Drawing look: As drawn" first, then add
  the gradient.
- The gradient shows on the top of the shape, in the 3D view and the flat view, in a PNG and while
  presenting, with the Hand-drawn icon set too. The sides of the shape keep one colour, the middle
  of the two. A drawing file can say other colours and a direction: in the shape's `style`, a
  `fillFrom` and a `fillTo`, a `fillDirection` of `right`, `up` or `left` (downward needs no word),
  and a `fill` that is the colour halfway between the two.
- A diagram file can say for one shape how its name is shown, whatever "Labels" says for the rest of
  the drawing. In the shape's `style`, `"labelMode": "flat"` keeps its name lying on the shape where
  labels face the camera, and `"labelMode": "billboard"` floats it on a tag where labels lie flat.
  The 3D view, the field where you type the name and a 3D model file follow it. A copy of the shape
  keeps it; "Copy style" does not carry it. Seen from low down, a name that says `flat` still stands
  up, as every name does there. No operation sets it yet.

## 0.9.0

- In the example "From one server to two regions" (File, Browse examples, the tab "Cloud") the server
  now moves: press "Next phase" and it stands in the private subnet, where a second server joins it.
- A 3D model that stands in a drawing (a dropped STL, 3MF, OBJ, PLY, AMF, GLB or glTF file) can be
  kept in My shapes. Select it and choose "Keep in my shapes" in the list of commands, or press
  "Keep" under its tile in Insert, My shapes. It then shows under "Kept in this browser" in every
  drawing, with a small picture of its front. Press its tile, or Enter, and the model stands again
  with its name, its size and its colour. One Undo takes it away.
- A shape of a pack can come in the monospace font. In the shape's file, write `"font": "mono"`
  under `style`. A text or a note made from that shape shows its words in the monospace font. On
  any other shape the font is ignored.
- If an agent or another window changes a sticky note while its editor is open, your text no longer
  replaces theirs unseen. Nothing is written: the editor stays open, says so and shows what is in
  the note now above your text. Choose "Keep mine" (one Undo brings theirs back) or "Keep what is
  there now". If you typed nothing, the editor closes and their change stays.
- When the app says that a linked diagram has changed online, the message has a button, “Update the
  linked diagram”: one press opens the changed diagram in a new tab. The button is for the diagram
  that the message is about. Select another linked diagram and the message goes away, so the button
  never updates a different one.
- Split a layer in two. Right-click a layer's name in the 3D view, or its row in the Layers panel, and
  choose "Split layer": the shapes you selected on that layer move to a new layer beside it, at the same
  height, each of the two on its own sheet. With nothing selected you get an empty layer beside it. Drag
  either one by its name to move it on its own. "Merge down" on the new layer puts the two back
  together, and one Undo takes the split back. The command list has it too, as "Split layer".
- Settings, Packs and the open group of a pack in My shapes say where a pack that you installed from
  an address on GitHub is from: the repository and the folder, the commit and the day of the install.
  A pack that you copied in or installed from a folder of this computer has no such line.
- A PlantUML C4 file opens closer to how it was written: a shape inside a block comment that opens
  after a call stays out, a shape written after a call with a brace stays inside its boundary, and
  a label in single quotes that holds an apostrophe and a comma reads whole. The sentence after
  opening counts the lines that set tags or styles as lines, and no longer as styles of shapes.
- In Story, when a step gives a shape another name, the words follow: the caption under the drawing,
  the list of steps, a slide, a film and the story as text say the new name from that step on, and
  the name as drawn again after a step that puts it back. A caption that you typed stays as typed.
- An agent that works over MCP can start a new diagram from one of the examples that come with the
  app, or as a copy of a diagram of the workspace: `create_diagram` takes `example` (the id of an
  example) or `copyOf` (a diagram by its id or its name). Asked for an example that is not there,
  it answers with the ids of all the examples. The chat in the app has the same tool.
- In a sticky note's editor, under "As it looks", the new "Link" button makes a link without typing
  brackets. Select words and press "Link": a row opens with a field for the address. Type or paste
  the address and press Enter. A web address may be typed without `https://`. To change a link or
  remove it, click in the link and press "Link". Esc closes the row.
- A saved SVG file and the design document now show the gradient of a picture. A PDF, slides and a
  3D model file still show the gradient's middle colour.
- A draw.io page that only looks like a Sankey, with pipes drawn from loose pieces and no amounts, still
  opens as a drawing, and the message now says why. `superglass new --from-drawio` and the MCP tool
  `create_diagram` say the same in their answers.
- The page that `superglass pack check <folder> --page` makes for a pack says the pack's icon set. Its
  line of counts ends with "and an icon set", and a short part "Icon set" says how many pictures the set
  has of its own, what draws the rest, and where you choose the set after you install the pack.
- In a picture with labels that face the camera, a label no longer covers a text or the words of a
  sticky note: where its tag would lie on them, the name is plain words on or beside its shape and
  the tag is left out, and a label of three or more lines shows its first line. This holds for the
  picture that `superglass screenshot` and the MCP server take by default and for a PNG, JPEG or
  WebP saved from the app. Where no place is free the tag stays, so no shape loses its name. The
  stage, a clip and the embedded viewer are as they were; a shape that stands on a note keeps its
  tag, and a note may still cover another note.
- Under the icon set Hand-drawn, plain shapes are filled with slanted pen lines on the canvas, in 2D and
  on their top in 3D, with the name left free. A saved SVG or PDF has plain fills, and so has a very
  large drawing.
- Settings does not write the style guide text you typed over an agent's style guide that was
  changed since Settings opened. This is a text that Settings could not keep earlier and still
  shows in its field. Close with Done, Esc or the x and Settings looks at the file first: where it
  was changed, Settings stays open, says so, and you choose Keep mine or Keep what is there now.
  Close with the keyboard shortcut and Settings says so, with the same choice, when it opens next.
- In a sticky note's editor, under "As it looks", you can make code and links without switching to
  "Markdown". Select words and press the new "Code" button above the note; press it again to turn them
  back into plain text. Or type it: words between two backticks become code at the second backtick, and
  a link typed the Markdown way, such as `[the guide](https://example.com/guide)`, becomes a link when
  you type the closing bracket. What you type next is plain text again. An address starts with
  `https://`, `http://` or `mailto:`; anything else stays as you typed it. A link shows as a link but
  cannot be pressed there: the line under the note says where links go.
- Where labels face the camera, the small readable names of the 3D view keep clear of a text and of
  a note's words where they really stand. A name no longer lies across a standing text or across the
  tag over a note: it takes another place beside its shape, or stays out where none is free. The flat
  view and labels that lie flat are as they were.
- An example of a view, a rule or an icon set can be saved as a file of your own: in Help, Extend
  Superglass, open a row and press "Save as a file" beside the example. Change the file in any editor
  and add it with File, Extensions, "Add from a file".
- After Show only the selection, a Sankey shows the bands between the bars that are shown and the
  names and amounts of those bars.
- Layers that a drawing file puts at the same height read better. In the 3D view each of their names
  hangs at its own sheet when the sheets lie apart; before, all of them stood as one column at one
  corner. Names that stand as a column show twelve at most, the top layers and the layer you work on,
  so a file with hundreds of layers at one height no longer gives a picture in which the drawing is
  tiny. A layer whose name is left out is still in the Layers panel. There a bracket at the left joins
  the rows of layers at the same height, and a screen reader says "on the same floor as" with the name
  of the layer the others stand beside.
- A box of an opened Mermaid, PlantUML, D2 or DOT file grows for all of its lines. A table or a class
  with twenty long rows stands inside its outline with its words at full size. Before, the box stopped
  growing at a fixed depth: the words were drawn smaller and the first and last rows ran over its edges.
- The repository of extra shapes says how a pack brings an icon set. Under "Pack format" its page shows
  where the files of the set go and how `superglass-pack.json` names them, and says that Superglass
  0.8.0 and newer reads them. The Starter pack there now brings an icon set, to try and to copy.
- The story of a Mermaid sequence diagram tells its notes and its blocks too, where they stand in
  the file. A note is a step that says where it stands, such as "Note at Gate and Platform: The bar
  lifts", and lights its one or two shapes. The head of an `alt`, `opt`, `loop` or `par` block, and
  of each `else` and `and`, is a step that reads as a sentence: "If the ticket is good:", "Else:".
  The message after opening counts a note as left out only where the story does not tell it.
- The results of a run and the bottleneck, exported as Markdown, are each one fenced block of plain
  text, like the trace and the factory: a Markdown viewer shows every name of the drawing as it is
  written. It also shows each line as it is written, so the lists are plain lines and the long lines
  of the bottleneck no longer wrap like paragraphs.
- Azure services has eleven more shapes, twenty-three in all: Virtual Machines, Virtual Machine Scale Sets,
  Static Web Apps, Container Instances, Container Registry, Batch, Files, Queue Storage, Disk Storage,
  Database for PostgreSQL and Database for MySQL. Type "/" and a name such as Azure Virtual Machines, or
  open the Library by pack. Typing vmss finds the scale sets, and managed disks finds Disk Storage. The
  shapes are our own drawings.
- A 3D model file (GLB) has a bound on its lines. Long dashed and dotted lines are cut into very many
  small pieces, the thin ones most of all. When the lines of a drawing would take more than 4,000,000
  small triangles, the export writes no file and says in one sentence how many they would take, how
  many a file may take and what to change: turn long dashed or dotted lines solid or make them
  shorter. A drawing with too many lines even when all are solid is told to export fewer of them: hide
  a layer or show only a selection. You read it in the export window, or in a message after an export
  from the File menu; the command line and an agent get the same sentence. A drawing under the bound
  is written whole.
- A picture with a straight gradient shows the gradient in its small pictures too: in the properties
  panel, in Find, on the map of a shape's neighbours and in My shapes. They showed its one middle
  colour before.
- An agent can give a diagram inside a shape a tab of its own, as "Open the diagram inside in a new tab"
  does for you: `open_inner_diagram` with `tab: true`, or the view action `openDiagram` with
  `"tab": true`. One page goes inside and shows the tab right of the tab of its drawing, and the agent
  is told whether the tab opened, was there already, or why there is none.
- A loop stays with its two shapes: wrap both in a new shape and the loop goes inside with them; unwrap
  the shape and the loop comes back out. A wrap that takes only one of the two lets the loop go and
  says so.
- In the list of kept copies of linked diagrams, the host of a copy that this browser cannot match to
  an address is shown quieter, because only the folder names it.
- The trace, exported as Markdown, is one fenced block of plain text: a Markdown viewer shows it row
  by row, every name as it is written.
- "Open the diagram inside in a new tab" has two more places: under More in the right-click menu of a
  shape that holds a diagram, and in View, Diagram inside. With the Select tool you can also hold Ctrl
  (Cmd on a Mac) and click the chip in the corner of the shape, or hold the key and click "Open the
  diagram inside" in the right-click menu: you go inside and the diagram gets its tab. A plain click
  goes inside and lays no tab. When four such tabs are open, the click says so and you stay where you are.
- Set the state of the selected shapes from the list of commands: type "set state", press Enter, then
  pick planned, built, tested, open or closed, a state that the drawing already uses, or type a word of
  your own. None takes it off.
- An agent that reads what changed in a drawing is now told a colour that was set just before the drawing
  was turned to Dark or Neon in the same step: on a shape, on a connector or on the canvas. The look shows
  its own colour, and As drawn brings yours back. In the outline of a drawing, the line of a saved view's
  camera is 240 letters at the most.
- An agent that replaces the steps of a story and gives a step a new id, with its looks, is told
  that looks of shapes went only for the looks that the steps with new ids do not bring. A step
  that keeps its id is counted on its own.
- A gradient in a picture now shows on the drawing. The top of such a picture runs from one colour to the
  next in 3D and in the flat view, in the embedded viewer, in a PNG and in a film; its sides keep the
  gradient's middle colour. This goes for every picture with a straight gradient, wherever it comes from:
  one that an agent sends (`artSvg`), one in a drawing that you open, one that comes with a pack; a very
  heavy picture keeps some of its tops in one colour.
  A shape in a colour that you chose, a mark in a mark colour, and icons in one colour or as
  outlines stay one colour. A PDF, slides and a 3D model file still show the middle colour.
- A PlantUML sequence diagram opens as a new diagram, with its messages as a story: a `.puml` or
  `.plantuml` file, or a block tagged `plantuml` or `puml` in a Markdown file. Each participant
  becomes a shape, an actor a person, and one connector runs from each sender to each of its
  receivers, dashed where every message along it is written with a dotted arrow. The messages in the
  order of the file are the steps of a story: press Play to walk them, and open Story to read their
  words. The story tells the first 400 messages, and the message after opening says how many more
  there were. A file of messages opens as a sequence diagram when it declares only participants,
  also with `actor` or `database` and no `participant` line, or declares nothing and writes its
  names without quotes, and a long file of messages opens too; before, a file of plain arrows was
  kept as a file. A Markdown file whose first
  block is a PlantUML sequence diagram now opens that block; before, the next block that could open
  was opened.
- The grid has a third style, Scanlines: only the lines that run from left to right across the drawing,
  in the flat view and in 3D. Choose it in the Design tab, in the row Grid style, beside Lines and
  Dots. An agent sends `setSettings` with `"gridStyle": "scanlines"`, and the drawing file keeps the
  word. A file that already said `scanlines` was drawn as lines and is now drawn as scanlines; an older
  copy of the app keeps the word and draws lines.
- A saved 3D model file (GLB) holds the loops of a drawing as the 3D view shows them: one trip of each
  loop stands as an arch between the tops of its two shapes, or as hops over the shapes it passes, and
  the other lies as a dashed line on the floor, each with its arrowhead. A side that you bent is bent
  in the file, and a trip that a loop hides is left out.
- A table or a class in a D2 file opens with its rows, fields and methods as lines under its name.
- The factory as text, exported as Markdown, is one fenced block of plain text: a Markdown viewer
  shows every line as it is written, indents and all.
- A DOT file that Graphviz has laid out opens with its shapes where the file puts them, at the sizes of
  the file: every node needs a `pos`. Each cluster is a zone at its own box in the file (`bb`), and a
  cluster with no box of its own is left out. Superglass draws the connectors between the shapes, and
  lays out any other DOT file itself.
- The label that a draw.io connector carries itself opens in its own text colour and on its own
  background. A black, white or grey background takes the colour of Superglass's canvas; black, white
  or grey words with no background, and a text colour that you could not read, open in Superglass's own.
- A block that you insert into a drawing in Neon comes in that look at once: the connectors of Coding
  agents, Review and Deploy take the colour of the look, with no need to set the look again. As drawn
  gives them back as the block makes them.
- A tab of a diagram inside a shape, Go back and Go forward can take you through the top of the drawing
  on the way from one inner diagram to another. Until you have arrived, the app takes no keys and no
  paste, so nothing lands on a diagram that you only pass: paste again once you are there. When such a
  tab cannot open because a run is playing, a name is being typed or you are presenting, the app says so
  in one sentence. A click on a tab while a dialog is open closes the dialog first, as any click beside a
  dialog does, and keeps what the dialog keeps; if the tab did not open at that click, click it again.
- A diagram inside a shape can have a tab of its own. Select the shape and run "Open the diagram inside in
  a new tab" from the list of commands (typing "explode" finds it): you go inside, and a tab with the
  diagram's name stands right of the tab of its drawing. Click that tab to go back in, click the
  drawing's tab to go back to the top, click the tab's cross to take the tab away. The tab is a bookmark,
  not a copy: it is still one drawing with one Undo, and 2D or 3D and the selection are the drawing's.
  There can be four such tabs, and they are gone when the page is loaded again.
- `superglass pack new ./my-pack` starts a pack of your own: it writes the files of the starter pack into
  a new folder, for you to change. `superglass pack check ./my-pack` then says whether Superglass takes it.
  The command never writes over a folder or a file that is already there, and it installs nothing.
- An agent can see which loop you have picked, and can point at one for you. When you click a loop,
  the view that an agent reads names it by its id and its two end shapes. An agent that uses the HTTP
  API can also pick a loop on your page, so that you see which one it means; the MCP tools and the
  command line cannot pick a loop yet. Where you could not click that loop yourself (for example one
  of its shapes is hidden, or both of its layers are locked) or while you present, nothing is picked
  and the agent is told why.
- Presenting from Simulate, Observe or Bottleneck now follows "Spotlight" too: the shapes that are at
  work stand out and the rest of the drawing steps back a little. Where the view lights something of
  its own, such as the chain of a bottleneck, that stands out instead. Untick "Spotlight" on the line at
  the top right, or "Spotlight while presenting" in the View menu, to see the whole drawing.
- In the example "A bike share in layers" under "C4", the seven machines of the bottom layer and the load
  balancer each open a diagram of what is inside them, as they do in "Where a bike share runs". There, the
  title of the payments server fits in two lines, clear of the box inside it.
- You can make the outline of a zone dashed, dotted or solid again yourself. Select the zone, type
  "zone dashes" into the list of commands and run "Next zone dashes: solid, dashed, dotted"; each run
  goes one further. Or pick one in the row Dashes, under Border in the right bar. A dashed or dotted
  zone is a frame with no wall.
- With "Bundle curved connectors" on, a connector that means trust keeps its two lines inside a
  bundle: its lane is as wide as the pair, so the page shows between it and the lines beside it.
- The agent in the app answers in the words on your screen. Asked where a setting is, it names Settings
  and the tab. Asked for a pack, it says where packs are listed and installed; it installs none itself.
  Asked to redo, it says that it has no redo and makes the change again when you ask.
- With the options of a shape or a connector open, pressing another phase keeps them open, and X and Y
  show where the shape stands in that phase. A number you were typing is kept for the phase that was
  shown.
- With Appears set to After going to an item, the marker on what is selected also appears when you press Show
  on a thing worth a look or show a shape's properties in Observe, when you press a shape's name, its row or
  See in Simulate or Bottleneck or go to where work waits most or to the bottleneck, and on the connector of
  a step after you press Change what it becomes in Design in Story.
- An agent that draws on AWS and searches the catalogue for `iam policy` or `sts token` now finds
  AWS's own icon for it: IAM's Permissions for a policy, its Temporary Security Credential for a
  token. The two come after the icons that the search already found, so those keep their place.
- Typing in a sticky note that holds large pictures is quick.
- A Mermaid sequence diagram opens as a new diagram, with its messages as a story: a `.mmd` or
  `.mermaid` file that begins with `sequenceDiagram`, or such a block in a Markdown file. Each
  participant becomes a shape, an actor a person, and one connector runs from each sender to each of
  its receivers, dashed where every message along it is written with a dotted arrow. The messages in
  the order of the file are the steps of a story: press Play to walk them, and open Story to read
  their words. Both branches of an `alt` are walked, in the order of the file. The story tells the
  first 400 steps, and the message after opening says how many messages and notes come after them.
  A Markdown file whose first block is a sequence diagram now opens that block; before, the next
  block that could open was opened.
- A picture that an agent sends with a gradient (`artSvg`) now stands in the gradient's middle colour where
  it stood black, when the stops give their colours as hex (`#rrggbb`). A straight gradient is also kept in
  the saved drawing, and drawn on the stage as it runs, when it is written in the picture's own units
  (`gradientUnits="userSpaceOnUse"`) with plain numbers, or with no `gradientUnits` and its ends as
  fractions or percentages of the element it fills, has two to eight stops, and has no transform, no
  repeat and no borrowing from another gradient. An older copy of the app paints such a fill black and
  loses the gradient when it saves. A picture whose saved text would be longer than 300,000 characters is
  refused when it is sent.
- A label and the name of a shape, a layer or a page that come in with a Mermaid, PlantUML, DOT, D2,
  draw.io, Gliffy, Excalidraw or Markdown file, or with a factory folder, no longer keep a soft hyphen
  or a mark that changes the direction of the text. A space of no width stays only between two letters
  of Thai, Lao, Khmer or Myanmar, where a line may break. Words in Arabic, Persian and Indic scripts
  keep the joiner inside a word, and at its end where a space, a digit or punctuation follows; a joiner
  anywhere else is taken out. Emoji that are joined into one picture stay one picture. In a Mermaid
  Sankey two names that read the same are one bar, and their amounts are added.
- In a sticky note's editor, Undo still brings back each step's words after you have swapped large
  pictures many times in one sitting, but a step far back shows "This picture is missing." where its
  picture was. The pictures the note opened with and the most recent ones always come back.
- In a sticky note's editor, under "As it looks", you can make lists and headings as you type. Start a
  line with a dash and a space for a list, with `1.` and a space for a numbered list, or with `#`, `##`
  or `###` and a space for a heading in one of three sizes. Enter adds the next item, and Enter on an
  empty item ends the list. The "List" and "Heading" buttons above the note do the same for the line
  you are on or the lines you selected; press one again to turn the line back into plain text. Undo
  takes back each change in one step.
- A drawing file can put two layers at the same height in the 3D view, each on its own sheet. A layer
  that says `"beside": true` in the file stands beside the layer before it in the list of layers. The
  lowest layer cannot say it. In the app, "Split layer" in the menu of a layer makes such a layer. An older Superglass
  opens such a file with the layers one above the other, and keeps the key when it saves.
- In Settings, Agent's style guide: when the style guide was changed after you typed yours, the choice
  between Keep mine and Keep what is there now stays until you make it. The two buttons appear once the
  app's server has answered, and are greyed while your choice is being saved.
- The design document as text writes names in quotes. When you save or copy it as text (Markdown), or
  an agent gets it from the command line or over MCP, the name of every shape and layer, and the words
  on a connector, stand in quotes, as in the outline. The dialog and the page saved as HTML show each
  name without quotes.
- A new page, `docs/sankey.md`, shows how to make a Sankey diagram from a table, change its amounts, move a
  bar, bend a band, play it and save it. The README links it.
- After you drag the dot of a Sankey band, the arrow keys move the bend and Delete straightens the band.
  A bent band also has "Straighten this band" in its right-click menu and in the list of commands, and
  its Look shows the bend.
- A Mermaid architecture diagram opens as a new diagram: a `.mmd` or `.mermaid` file that begins with
  `architecture` or `architecture-beta`. Each group is a zone, each service a shape (a `database` or a `disk`
  is a cylinder, a `cloud` or the `internet` a cloud, any other a box), each junction a small dot, and each
  edge a connector on the sides that the file names. Choose it in File, Open diagram, drop it on the drawing,
  or hand it to `superglass new --from` or to an agent. Such a block in a Markdown file opens by Open diagram
  or a drop.
- A PlantUML state diagram opens as a new diagram: its states, the start and the end, the states inside a
  state as a zone, and the transitions between them. See [PlantUML](import.md#plantuml).
- A right-angled connector that ran straight through a shape, where a long row or a ring of shapes stood
  in its way, now goes round them where there is a clear way. Its corners stay out of the shapes too,
  unless three or more connectors join the same two shapes: those lie side by side, and a corner of one
  may touch a shape beside it. While you drag a shape, such a connector keeps its way and takes the new
  one when you let go. A connector whose end you carry goes round once you put the end down. This is for
  connectors whose ends choose their own sides.
- In SVG, PDF and PowerPoint exports, the line of a connector stops at its label and continues after it, as
  it does in the app.
- In the 3D view, a long layer name on a round, diamond or hexagon sheet ends with three dots where the
  edge of its sheet turns away, so the name stays under its own sheet. To read the whole name, point at
  the layer in the Layers list.
- Delta table and Iceberg table show a drawing of ours that recalls the logo of Delta Lake and of Apache
  Iceberg in the Icon tiles set: a triangle, and an iceberg at its water line. The other icon sets keep
  their own pictures. Your saved drawings are not changed: a drawing saved before opens with the new
  picture.
- The small picture of a diagram inside a shape draws a Sankey with its bands.
- A Sankey in a saved 3D model file (GLB) looks as it does in 3D: every band is a see-through ribbon as
  wide as its amount, in the colours of its two bars, and it reaches both bars at their heights, also
  between two layers. Before, each band was a thin line.
- An example pack with an icon set comes with Superglass: `examples/packs/chalk`, a grammar and three
  pictures. Copy it to start a pack with a look of your own, and check the copy with
  `superglass pack check <folder>`. The skill for agents has a step for an icon set in a pack, and the pages
  on extensions and on the command line say where its files go.
- Packs: "Install packs from GitHub" shows the look of an icon set before you install it. Under a pack
  that brings an icon set you see up to six shapes drawn in that set, and the line of what the pack brings
  ends with "an icon set". Only a set that passed the app's check is drawn.
- Packs: in Settings, Packs, the row of a pack that brings an icon set now says so after its pictures and
  shapes, for example "3 pictures, 2 shapes, an icon set". My shapes says the same. A folder that has no
  `superglass-pack.json` says that it is taken as a folder of pictures. At a larger text size the name of
  a pack keeps its room in that row.
- A sticky note can hold pictures. Double-click the note, then paste a picture or press "Add a picture"
  in its editor: the picture shows there, under "Markdown" and under "As it looks". A note holds up to
  four pictures, each a PNG, JPEG, GIF or WebP. Superglass draws a picture again before it keeps it, at
  most 1,600 pixels wide or high, so a large photo is made smaller. When a picture cannot be added
  (another kind of file, a picture that is still too large, a fifth picture, or a drawing that is full
  of pictures), the editor says which. Change shape on such a note takes its pictures away and says how
  many; Undo brings them back. A copy of such a note keeps its pictures while the drawing has room.
- An animated AVIF, or one that is stored in tiles, is not drawn on the canvas: its shape says "Picture
  cannot be shown". Dropping or pasting such a file tells you to save it again in a picture program.
  Save it as a still PNG, JPEG or WebP to use it.
- A picture that the canvas cannot draw because its size cannot be read from the file says what to do:
  save it again in a picture program. Opening a diagram that holds one tells you so. An explanation or
  a note with such a picture says the same in the place of the picture, in the side panel and on the
  card over a shape. A picture of more than 120 million pixels says there "This picture is too large
  to draw." An SVG, PDF, PowerPoint or 3D file that you export leaves a picture of unknown size out
  and tells you how many pictures it left out.
- A drawing with very many large pictures stays quick. The stage draws the pictures nearest to you and
  the picture of the shape you selected. A picture shape farther away says "Zoom in to see this
  picture." and draws its picture when you zoom in on it or select it. A PNG, JPEG, WebP or video
  that you export shows those shapes blank and tells you how many pictures it left out. Export as SVG
  or PDF to get every picture.
- The tutorial "Simulate: a verdict and a what-if" shows a small clip of each task being done, beside the
  words of the task, as "First steps" does. To hide the clips, open Tutorials and switch off "Show a clip
  of each task".
- Whether Build lists findings about running a drawing now depends on what is in it, not on how it was
  made. A drawing of plain boxes and arrows lists none and shows no usual numbers under its shapes, whether
  you drew it, opened it from a file or picked an example. A drawing with an agent, a workflow or a step of
  a flow, a number that you set, a kind of work or a scenario that starts work lists its findings and shows
  its numbers, also when it came from a file. Where findings are not listed, Build's panel says how many
  and has the button "List them", and the outline, the design document, the starter, the roadmap and the
  business case say that nothing in the drawing says how work runs and what changes that: a shape that
  takes part in work, or a number set on a shape. No drawing is marked as not meant to run any more:
  `{ "op": "setFactory", "picture": true }` from an older script is still taken and changes nothing, and
  the command "This drawing runs as a factory" is gone from the list of commands.
- Simulate and Bottleneck work out a whole day of work on every drawing, also on one that you opened from
  a draw.io file or an example that sets no numbers. In Observe, "All the work" does the same. Where nothing
  in the drawing says how work runs, the tab says in one sentence that the load rests on the usual numbers
  of each kind of shape.
- A PlantUML C4 sequence file opens with its components inside their boundaries: what stands between a
  boundary with no brace and `Boundary_End()` is drawn inside it. The rows of `AddProperty` show as lines
  under the next shape, and a line with a colour or a comment after it, or with a label in single quotes,
  is read. See [PlantUML](import.md#plantuml).
- Where two or more connectors join the same two shapes, their texts no longer lie over each other: each
  stands a little apart along its own line, in the flat view, in 3D and in exports. A text you have dragged
  stays where you put it.
- Changing the colour, the look or the text of connectors is faster in a crowded drawing: a connector keeps
  its path as long as its ends, its kind of line and its bend points stay the same.
- Raising a layer, or spreading the layers apart, is faster in a large drawing: a right-angled connector
  between two shapes on the same layer keeps its path and only moves to the new height.
- The command that Live events gives you to copy works as you copy it, whatever the shapes are called, and
  is short enough for a terminal to take in one line: 1,000 bytes at the most. On macOS and Linux it
  carries its event: a quote, an accented letter or an emoji in a name is written as a \u escape, and
  where the names would make the line too long it names the shapes by their ids. On Windows, and where
  the folder of the installation makes the line too long, the command reads its event from a file: press
  Save the message as a file, then run the command in the folder where live-event.json was saved. Where
  the folder is so long that no line fits, the panel gives no command and says how to run it from the
  folder of the installation.
  `superglass live <diagram> --events <file>` reads events from a file: one that a Windows editor saved
  with a byte-order mark is read whole, and a named pipe is given up after 30 seconds in which nothing
  was written to it: a slow writer is read to its end.
- Mermaid entity relationship and class diagrams open as a new diagram: a `.mmd` or `.mermaid` file that
  begins with `erDiagram`, `classDiagram` or `classDiagram-v2`. Each entity or class is one box with its rows
  as lines under its name, written as they are in the file (a type such as `List<String>` keeps its angle
  brackets), and each relationship is a connector with its words. An entity relationship may say how many in
  words (`only one to zero or more`), and a class name may stand between backticks. Choose it in File, Open
  diagram, drop it on the drawing, or hand it to `superglass new --from` or to an agent. Such a block in a
  Markdown file opens by Open diagram or a drop.
- A Mermaid state diagram opens as a new diagram: a `.mmd` or `.mermaid` file that begins with
  `stateDiagram` or `stateDiagram-v2` and holds a transition, a state with a description or a state written
  with `state`. Each state is a rounded box, a state that holds other states is a zone, the start is a dot,
  the end is a dot with a ring, and each transition is a connector with its words. Choose it in File, Open
  diagram, drop it on the drawing, or hand it to `superglass new --from` or to an agent. Such a block in a
  Markdown file opens by Open diagram or a drop.
- The name of a diamond or hexagon layer sheet hangs at its edge, as on a round or rounded sheet.
- In the example "Where a bike share runs" under "C4", the cloud region, the service cluster, the database
  server and the payments server each open a diagram of what is inside them.
- Beside an open diagram, the small label of a connector that carries nothing and has no text of its own
  now says "related to" and the name of the shape at its other end.
- A PlantUML C4 file opens with the C4 shapes of Superglass: persons, systems, containers, components,
  boundaries and deployment nodes, with the relations between them. See [PlantUML](import.md#plantuml).
- An agent that has only the Superglass tools can read how to extend Superglass: the MCP server now lists
  three pages of the agent skill as resources, such as `superglass://skill/extend.md`.
- A Sankey in a saved SVG, PDF or PowerPoint file looks as it does on the canvas: every band is a filled
  shape as wide as its amount, and the name and the amount stand beside each bar. In an SVG and a PDF a
  band blends the colours of its two bars. On slides a band has one colour, halfway between the two, and
  a message says so after the export. The preview in the export window shows the bands as the format
  you chose saves them. A drawing that is too large for one page is saved as an overview and its parts:
  each part shows the bands that leave its bars, cut off at the edge of the part.
- The File menu has a new row, "Settings for this drawing…", right above "Settings…". It opens Settings
  on Look with "This drawing" open: the drawing look and the text sizes on shapes and on lines, which
  are saved with the drawing. The list of commands, Ctrl+K (Cmd+K on a Mac), has it too.
- A draw.io shape whose fill is set to the colour of its line now opens filled in that colour. Where the
  file names no line colour, the shape opens in the usual fill of Superglass.
- Right-click a bar or a band of a Sankey: under "Sankey" there are three more rows. "Tidy the order"
  reorders the bars of each column so that fewer bands cross. "Copy as a table" copies the amounts as rows
  of from, to and amount that you can paste into a sheet. "Select the whole Sankey" selects all its bars
  and bands. On a band there are two more rows: "This band goes back" picks which band of a ring runs
  against the flow, and "Make it a plain connector" turns the band into an ordinary connector that is as
  wide as the band was. All five are in the list of commands too.
- A new diagram in the workspace keeps its name without characters that cannot be seen, and a name that is
  too long is cut at a whole character.
- Help, Extend Superglass now has three rows: Pack, View and Rule. A pack brings new shapes, pictures to
  place and an icon set, so the icon set no longer has a row of its own. The Pack row keeps one line for an
  icon set by itself: what to ask in the chat, with its own "Copy the prompt" button and its own button to
  File, Extensions. `superglass extend` prints the same three rows, with the icon set by itself under the
  pack. Its `--json` has three rows too: the row of the icon set is now inside the row of the pack, as
  `madeAlone`.
- If you type with an input method (Japanese, Chinese, Korean) in Safari, Enter (Return on a Mac) that accepts
  a candidate only accepts it, and Esc that takes one back only takes it back: in the name of a shape or of a
  diagram, in the list of commands, in the keyboard shortcuts and wherever a key runs a command. The next
  Enter keeps the name or runs the command, as in other browsers. We have not tried this in Safari itself;
  the tests send the key the way Safari marks it.
- The question about a linked diagram on the web takes a press of the pointer on "Download" and on "Link
  this shape to that address" only after the pointer has moved since the button appeared, and says so
  above its buttons. A key on the button needs no move of the pointer. Where the host names another
  address, the question says when the whole address is below what you see, and why its button waits: the
  end of the host's name is out of view, does not fit, or a message lies over it. The line that says a
  link changed names the shape. If Superglass's server does not answer within ten seconds, the question
  closes and the line says so.

## 0.8.0

- `superglass pack install` and "Install packs from GitHub" now write each picture of a pack as Superglass
  writes pictures out: its shapes and their colours. A picture that is not in the artwork format is written
  as it is when it is a drawing and nothing more. Any other picture is left out, and the card names it and
  says why: save it as plain SVG in a drawing program, or copy the pack's folder into `packs/` yourself. A
  pack that is installed already stays as it is. `superglass pack list` now names the shape theme of a
  pack's icon set, and `--replace` says when an icon set goes with the old pack.
- An agent can size and shape the sheet of a layer. The operation `updateLayer` takes `sheet` (where the
  sheet lies and how large it is, or `null` for the size that fits its shapes) and `sheetShape` (square,
  rounded, circle, diamond or hexagon). A size that would leave a shape of the layer outside its sheet is
  refused, and the answer says a size that holds them and is taken when it is sent. The outline of a
  diagram and the list of changes say the shape and the size of a sheet.
- You can choose the icon set of a pack. A pack in your `packs/` folder that brings an icon set now has a row
  wherever you choose an icon set: the Library, the Design tab, the View menu and the list of commands. The
  row shows the pack's name and its folder, such as "Harbour (pack harbour)". A drawing changes only when you
  choose the set. If you copied a pack with an `iconSet/` folder into `packs/` before, its row appears with
  this update. If the pack is removed, the drawing keeps its set, Icon tiles stand in, and a message says
  how to bring the set back.
- A script or an agent can put a diagram in the icon set of a pack in your workspace's `packs/` folder:
  the operation `setSettings` with `"shapeTheme": "x-harbour"` takes the set of the pack `packs/harbour`,
  and `GET /api/catalogue` lists the set among its themes. `get_catalogue` and `superglass catalogue --packs`
  name that id on the pack's line. When the pack is gone, the id is refused in a sentence that names the
  pack, and a diagram that wears the set keeps it.
- `superglass pack install` and "Install packs from GitHub" now install the icon set of a pack with the
  pack, after the same one question. The card over the question names the set. A set that does not pass
  its check is left out: the card says why, no file of the set is written, and the pack's shapes and
  pictures are installed. `superglass pack remove` says in its question when a pack's icon set goes with
  it. If you installed such a pack before, its folder has no `iconSet/`: install it again with `--replace`.
- The command lines that Connect your own agent gives you to copy keep an installation in a shared network
  folder on Windows, a path that begins with two backslashes, and the shared folders of WSL and of a drive.
  Where a line shows a placeholder in capital letters, the sentence under it names the mark that keeps the
  folder or the address out of the line, such as an ampersand or a percent sign. With no diagram open, the
  example command in the prompt shows THE-ID-OF-THE-DIAGRAM where the id goes, so the line can be pasted into
  a terminal as it is and only asks for a diagram that does not exist.
- In Settings, the button at the foot of General and of Look reads Reset this tab to defaults. It brings
  back the choices on the tab you are on, also the ones behind a closed heading, and leaves the other tabs
  as they are. On Look, the line of This drawing says Not reset: its three choices are saved with the
  drawing and the button leaves them. After a press, the foot says Back, except this drawing. while one of
  the three is not the usual one.
- A sticky note can be typed as it looks. Double-click the note and choose "As it looks" at the top of
  its editor: type words, press Enter for a new line, and make words strong (Ctrl+B or Cmd+B) or
  emphasised (Ctrl+I or Cmd+I). "Markdown" shows the same text with its marks, and you can switch at any
  time. Lists, headings and links are still typed in Markdown. The first change you make in "As it looks"
  rewrites the note's Markdown the way Superglass spells it: a numbered list counts from 1, a nested
  list becomes one flat list, a line break made with two spaces becomes a plain one, and extra blank
  lines and Windows line endings go; every word, link, heading and list is kept. A paste or a drop
  goes in as text and the Markdown marks in it are read, so a pasted Markdown link becomes a link; the
  mark of a picture stays as its letters, shown as code.
  A pasted text longer than the 10,000 characters a note holds is cut there, and the editor says so
  when more than blank lines was left out.
- A sticky note that is a document shows strong words in bold, emphasised words slanted and code in the
  monospace font inside a line on the canvas, as the preview in its editor does, in 2D and in 3D. You see
  it on the notes nearest to you and on the selected note. Notes far away, and a line with an emoji or
  with letters that are not Latin, show their words plain.
- A pack that you make can bring an icon set: a folder `iconSet/` with a picture for a concept
  (`<concept id>.svg`), a `grammar.json`, or both, and `"iconSet": { "contract": 1 }` under `brings`.
  `superglass pack check` reads and checks the set. Its card says that the pack brings an icon set and
  what the set holds, or says under `Left out:` why the set was left; the pack's shapes and pictures are
  taken either way.
- The command lines that Connect your own agent and Extend Superglass give you to copy work in a terminal
  when a folder or the address in them has a dollar sign, a backtick, a quote or a semicolon. On Windows a
  folder such as Program Files (x86), or one with an apostrophe or an accented letter, keeps its line. Where
  a folder has a mark that Windows still reads between quotes, such as a percent sign, the line shows a
  placeholder in capital letters and a sentence under it says what to type there.
- When the web address of a linked diagram sends on to another address (the address behind the Raw button
  of GitHub does), the question now shows the host of that address on a line of its own, with its end in
  view, and offers "Link this shape to that address". One press changes the link of the shape, Superglass
  says that it changed and asks before it downloads from the new address, and Undo brings the old link back.
- Packs: the pictures that a pack brings are called pictures in My shapes, in the Packs tab of Settings,
  in the dialog that installs packs and on the card of a new pack: "3 pictures, 2 shapes" where they said
  "3 icons, 2 shapes". The word icon is kept for icon sets. Typing "icons" in the list of commands still
  finds My shapes, and the folder of a pack that holds its pictures is still named `icons`.
- A 3D model file (GLB) shows the sheet of each layer in its shape: a rounded, circle, diamond or hexagon
  sheet is exported with that outline, a square sheet as a flat box.
- A layer sheet that has a shape now acts by that shape. Its grid ends at its edge, a solid sheet hides only
  what is under it, and you can drag any point of its edge to size it. The name of a round or rounded sheet
  hangs at its edge. A layer that goes into another diagram keeps the shape of its sheet.
- `superglass pack check` now opens each picture of a pack. It says `Left out:` of a picture that has
  nothing the app draws, with why, and `To look at:` of one that the app redraws if it can: open the pack
  in My shapes to see that one. It also says when a shape's name, hint or label is longer than the app
  keeps. When something was left out, the last line says so and the exit code is 1: an exit code of 0
  means that the app takes everything of the pack that the check can judge. With no terminal to ask at,
  `pack install` and `pack remove` say that their question needs a person at a terminal.
- Settings: the tab that lists what is installed is now named Packs. It was named Icon packs, and it lists
  packs of shapes as well as icon sets. Its command in the list of commands is "Packs…", and the Pack row
  of Extend Superglass opens it by that name. Typing "icon pack" or "icon packs" still finds it.
- Gemini CLI, ChatGPT Desktop and VS Code with Copilot show a drawing of ours that recalls their logo in
  the Icon tiles set: a white star of four points, a ring of six bars, and an angle held by a bar. The
  other icon sets keep their own pictures. Your saved drawings are not changed: a drawing saved before
  opens with the new picture. Where you gave one of the three a mark colour, the drawing takes it and
  the keys, or the line and dots at the top of the window, follow the fill.
- Extend Superglass, in Help, tells a pack from an icon set. The first row is now called Pack: new shapes,
  and pictures to place, in a folder that you install. An icon set is a new look for the shapes that
  Superglass already has, and adds no shape. `superglass extend`, the tools and the pages of the skill say
  the same. A prompt that you copied from the Pack row before this update names the part "A pack of shapes
  and icons" of `extend.md`: that part is now headed "A pack".
- The sheet of a layer can be square, rounded, a circle, a diamond or a hexagon. Right-click the name of a
  layer, or its row in Layers, and choose Sheet shape. The sheet is made large enough to keep the shapes of
  the layer inside it, and the shape is saved with the drawing. The list of commands has the same five, such
  as "Sheet shape: Circle".
- Extend Superglass, in Help, says what each thing is for: a view is a tab of your own that shows the
  numbers of a run, an icon set is icons of your own for the shapes the app already has, and a rule is a
  check of your own that marks the shapes that break it. To ask for a view, say "make me a view that ..."
  in the chat.
- The pages of the Superglass skill on extending say more of what the app does. `extensions.md` now covers
  an icon set and a rule as well as a view. `reference.md` lists the commands `pack`, `extension` and
  `example`, and the four tools for extensions. `extend.md` says where the starter pack is on your computer,
  how a pack of shapes alone and a shape with no picture are written, and that you draw every picture
  yourself. To get the pages into a skill you installed before: `superglass skill install --force`.
- In Extend Superglass, in Help, press the name of a row to open it. It lists the examples that come with
  Superglass, each with what it shows and where to find it, and says in one line what that kind of thing
  cannot be. Press the name again to close it. Nothing is started from there.
- Extend Superglass, in Help, has a Copy the prompt button in each row. It copies three lines to paste to
  your own agent: what to make, the page of the Superglass skill to read first, and where to stop. The
  agent stops at an offer or at a checked folder: you add or install it yourself.
- When a search in the Library finds no shape, a line under it says that you can add your own shapes, with
  a button that opens Extend Superglass. The list of shapes in the simple interface has the same button
  where a word finds no shape.
- File, Extensions and Settings, Icon packs each have a new line, "Make your own", with a button that
  opens Extend Superglass: what you can add of your own and who makes each.
- `superglass extend` lists at a terminal what you can add of your own: a pack of shapes and icons, an icon
  set, a view, a rule. For each it says who makes it, the command that checks it and where the steps are.
  `superglass extend --page` prints the skill's page with the steps, and `--json` gives the list as data.
  It needs no server and writes nothing.
- `get_extensions`, the tool that tells an agent what can be added to the app, now ends its list with two
  lines about a pack of shapes and icons: no tool makes one, an agent that has a terminal does, or you by
  hand; and the steps are in `extend.md` of the skill, which the server also answers at
  `GET /api/skill/extend.md`. The agent in the chat reads the same list.
- The Superglass skill has a page of examples, `extend-examples.md`: the starter pack, every icon set that
  comes with Superglass, and the example view, rule and icon sets. Each row says what it shows, where its
  files are and how to get it. `extend.md` names the page. To get it into a skill you installed before:
  `superglass skill install --force`.
- Ask your own agent to extend Superglass. The Superglass skill has a new page, `extend.md`: what you can
  add (a pack of shapes and icons, an icon set, a view, a rule), who makes each, and the steps to make a
  pack, with a starter pack to copy. The agent stops when `superglass pack check` takes the folder and gives
  you the one line that installs it: you install. The starter, `examples/packs/hello`, now comes with the
  npm package. To get the page into a skill you installed before: `superglass skill install --force`.
- Help has a new last row, Extend Superglass. It lists what you can add of your own: a pack of shapes and
  icons, a view, an icon set, a rule. Each row says who makes it and has a button to the place where you
  add it. You can also type "extend" in the list of commands.
- When you drop or open a Visio drawing, Superglass says that it does not open it and names a way that
  works: draw.io opens `.vsdx` files, and a `.drawio` file saved there opens in Superglass. The command line
  and an agent's tool say the same.
- ClickHouse shows a drawing of ours that recalls its logo in the Icon tiles set: four upright bars and
  one short bar on its yellow can. The other icon sets keep their own pictures. Your saved drawings are
  not changed: a drawing saved before opens with the new picture.
- Claude Code and Claude Platform show a drawing of ours that recalls their logo, in the Icon tiles set: a
  burst of ten white rays on the screen; the colour of the screen tells the two apart. Your saved drawings
  are not changed: a drawing saved before opens with the new picture. Where you gave one of the two a mark
  colour, the burst takes it and the keys under the screen follow the fill.
- Slack, Microsoft Teams, Telegram and WhatsApp show a drawing of ours that recalls their logo in the Icon
  tiles set, the one a new diagram starts with: a pinwheel of four pills and dots, a tile with a T and a
  person behind it, a paper plane, a speech bubble with a receiver. The other icon sets keep their own
  pictures. Your saved drawings are not changed: a drawing saved before opens with the new pictures.
- Notion and E2B show a drawing of ours that recalls their logo, in every icon set: a box with an N on its
  face for Notion, the three signs E, 2 and B for E2B. Your saved drawings are not changed: a drawing saved
  before opens with the new pictures.
- Jira and Linear show a drawing of ours that recalls their logo, in every icon set: three stepped corners
  for Jira, a disc with a striped half for Linear. Your saved drawings are not changed: a drawing saved
  before opens with the new pictures. The pictures are our own drawings, not the makers' logo files; to use
  a logo you have the right to: Insert, From a file.
- Superglass tells you more about what it leaves out. When you write a factory folder, it counts the shapes
  whose state or account id the folder has no place for. When you open a DOT, hand-drawn or Gliffy file, the
  message counts the shapes that carried details it did not read. And when you change a shape into another
  kind, it drops what only the old kind has (an account zone's account id, a note's formatting) and says so.
  Undo brings it back.
- A draw.io page of wide connectors that is nearly a Sankey opens as shapes and connectors, and the message
  says why: its connectors lead round in a circle, or a shape gives out between 15 and 24 percent more or
  less than it takes in. Press "Open as a Sankey instead" in the message to open it as a Sankey in a new tab.
  On the command line `--as-sankey`, and in `create_diagram` `asSankey: true`, open any page of such wide
  connectors as a Sankey.
- A draw.io page that is drawn as a Sankey with wide connectors now opens as a Sankey. Each amount is the
  width of its connector, and a connector that ends on nothing gets a bar there with its label and its
  colour. The message says how many bands opened and that the amounts are widths as drawn, not figures from
  a table. A page whose wide connectors have arrowheads or that has other shapes or connectors on it opens
  as shapes and connectors. If you wanted the shapes, press "Open as shapes instead" in the message: the page
  opens as shapes and connectors in a new tab; where the strip of tabs is full it takes the place of the
  Sankey, and File, Reopen previous diagram brings the Sankey back. On the command line add `--as-shapes`,
  and in `create_diagram` send `asShapes: true`.
- Make a bar of a Sankey taller or shorter in 3D. Select the bar and drag the handle with the two arrows
  beside it up or down, or use "Make taller" and "Make shorter". A small label says the height, such as
  "Height 60", and the bands rise or fall to meet the bar. The bar keeps that height when its amounts
  change. Esc while you drag puts it back, and one Undo takes the change back. Select several bars to
  change them together.
- Bend a band of a Sankey by hand. Select the band and drag the round dot at its middle across the flow: the
  band bends and a small label says how far, such as "Bend 40". It stops where the band would no longer keep
  its width. Double-click the dot to straighten the band, and one Undo takes a bend back. In 2D and in 3D.
- Paste a table while a Sankey is picked and the table updates that Sankey. A row it already has gets the
  new amount, a new row is added as a band, and one line says what changed, for example "Changed 3 amounts
  and added 1 band and 1 bar." One Undo takes it back. A table that names none of its bars makes a new
  Sankey beside it. A table with a line that does not read changes nothing and tells you which line. A
  Sankey with a locked bar takes no table until you unlock the bar: not a pasted one, not one typed into
  its options, and not links from an agent. Copy the bars of a Sankey and paste them, press Duplicate, or
  drag them with Alt held, and you get a second Sankey of the same style where you put it. An agent that
  copies the bars with `copyShapes` gets a second Sankey too, and the answer names it. While you are
  presenting, Paste adds nothing.
- A Sankey has a second style, Paper. Right-click a bar or a band and choose Sankey, Style, Paper, or type
  "Sankey style: Paper" in the list of commands. The bands become flat strips with a fine edge that hide what
  is under them, the wide ones at the bottom. A strip leaves its bar level, runs straight on a slant and
  arrives level, and stays as wide on a steep slant as at its ends. It takes the colour of the bar at the end
  where less flows. The bars are thin, and the name of a bar that nothing flows into stands to its left.
  Paper is drawn flat and in 3D, and the dots of Play run along the strips. An agent sets it with
  `setSankey` and `"style": "paper"`. Ribbons stays the style of a new Sankey.
- A run that ended as too big is read as a result in fewer places. The checks of its scenario are not judged:
  in an answer of the API, the command line and the tools each says "not checked", the answer says why once
  (`notChecked`, "Not checked: ..."), and `superglass run` exits with 4. Its headline, in the strip, in a picture and in the first line of its text, says the stop
  ("Stopped on day 1, too big to work out whole"). The cards of Simulate and of the Bottleneck view show no
  "was" and no arrow beside such a run, kept or worked out, and say why; so do the rows of what was tried in
  the panel of the Bottleneck view and the compared totals of the Observe view, and the table of shapes in
  Simulate, the plates of the Bottleneck view and the Observe card say nothing of the other run. The Observe
  view says "Not checked: ..." once in place of a count of expectations met. A kept run that ended so stays in "Compared
  with" and in the chooser of the business case, with how it stopped after its name. The business case takes
  no figure of today from it. Beside such a run no compared run, no what-if and no trial is worked out, and a
  request for a run or for an exported text holds its own record and one more at a time. A run that was kept before the file said `outgrew` is compared as its figures stand. `superglass
  run` names `--part load` in the first line of a drawing that says nothing of how work runs.
- A run that ended as too big, whatever limit it stopped at, is set beside no other run and is no trial, in
  every answer of the API, the command line and the tools: in place of its figures the answer says "Not
  compared" or "Not tried" with the run and the limit, in its text, in its JSON (`comparison.why`,
  `notTried`) and in an exported text. A run that is kept after it ended so keeps
  `outgrew`, and a later run is not compared with it. A picture or a playback action at a step of such a run
  is still made, with one sentence that says that the step was not checked against it.
- `run_scenario`, `POST …/runs` and `superglass run` answer a run on every drawing. Where nothing in the
  drawing says how work runs, a run with no part is the scenario's first piece of work, and `"part": "load"`
  (`--part load`) works the load out on the usual numbers of each kind of shape; the first line of the answer
  says which. The answer no longer has the key `picture`: a script that read it reads the keys of a run,
  `scenario`, `problems` and `text` among them. A text of a load is exported too. `superglass run` exits
  with 4 on such a drawing too when an expectation of the scenario is not met, where it exited with 0;
  without `--part` the expectations are checked against the first piece of work alone.
- A run that gathers batches or joins parts ends early once it has held more than 250,000 pieces of work in
  all, and says which shape held the most.
- A picture at a step of a run, and a step or a piece of work asked of an open tab, wait their turn among
  the sixteen requests for a run, and the server answers other requests while it works them out. Where a run
  is too heavy to check in its 10 seconds you still get the picture or the step, with a sentence that says
  that it was not checked.
- Where the 10 seconds that a request has for working out its runs do not reach the run it is compared with,
  a trial or a what-if, the answer says "Not compared" or "Not tried" with the reason in place of figures: in
  its text, in its JSON (`comparison.why`, `notTried`) and in an exported text. A run that ended as too big
  says what it outgrew (`outgrew`). A request for a run that has waited 60 seconds for its turn is answered
  `503` with `Retry-After`.
- A run of a drawing that sends far more work than its shapes can take ends early and says that it is too
  big to work out: it stops at 125,000 pieces of work and calls under way at once, and says at which shape
  most of that work waits. The server works runs out in small slices, one request at a time, so it keeps
  answering other requests meanwhile. A request has 10 seconds of working time for all of it (the run, a
  comparison, trials, lucks, the runs of an export), and sixteen requests wait their turn at the most: one
  more is answered `503` with `Retry-After`.
- A class or an entity of a PlantUML file opens with its fields and methods as lines in its box, so a database
  diagram shows the columns of each table. See [PlantUML](import.md#plantuml).
- In Settings, a folded line now says what is set behind it while it is closed. Mouse and track pad, Card of
  a shape, 3D view and This drawing each end in their values, for example "Drag pans, scroll zooms", so you
  can read a setting without opening it.
- Jira and Linear have shapes of their own. Type "/" and the name to add one; in the Library both stand in
  Work and code, behind GitHub Issues. The pictures are our own drawings, not logos.
- In Story, a step can change the state of a shape by hand. Go to a step, select one shape and, in the Story
  tab under Shapes that look different at this step, type a state or choose a ready one: planned, built,
  tested, open or closed. The shape wears the mark of that state from that step on, and As drawn puts it
  back. The drawing itself stays as you drew it.
- The example "A bike share at night" now glows: the two lines that leave the bike share systems, Report and
  Plan, have a soft halo in their own colour. Open it from File, Browse examples, under Architecture.
- The design document names an account zone with its account id. The text says it after the name, as in
  "Payments (planned, account id 123456789012)", and the pictures show the id under the zone's name, as
  the stage does. In the pictures a Diagram shape also shows the diagram it links to under its name.
- A sticky note that is a small Markdown document is named by its words, without its stars and hashes,
  wherever the app names a shape in a sentence: in the design document, at the head of the shape's card, in
  what a screen reader hears of a selection, in Back and Forward, in the sentences of Wrap and Move into, in
  the pages of a starter and in the name of a connector in the 3D model file. A plain note is still named as
  it is typed.
- A sticky note that is a document shows headings in three sizes. One, two and three hashes (`#`, `##`,
  `###`) make a large, a medium and a small heading, in the preview beside the field and on the canvas in
  2D and in 3D. Four to six hashes look like three, and stay as you typed them. A heading of one hash is
  the largest, 1.6 times the note's text, so a full note may show fewer lines and end with three dots. A
  heading in an explanation has one size.
- The editor of a sticky note has six buttons over its field: Strong, Emphasis, Code, Link, List and
  Heading. Select words and press one, or press Ctrl+B or Ctrl+I (Cmd on a Mac) in the field. With nothing
  selected a button adds sample words for you to type over. Ctrl+Z (Cmd+Z) in the field takes a press back.
  A press that would go past the 10,000 characters a note holds adds nothing and says so.
- In the 3D view, size the sheet of a layer by hand. Click the layer's name, bring the pointer to a side of
  its sheet until it becomes a two-way arrow, and drag: the side moves in steps of the grid and stops one
  step of the grid from the shapes of the layer. Esc puts it back, and one Undo takes the drag back. To let
  the sheet fit its shapes again, right-click the layer's name and choose "Automatic size".
- Ask your agent to move a whole layer across its plane: the operation `updateLayer` takes `moveBy`
  (`{ "x": 40, "z": -20 }`) and moves the shapes of the layer that are not locked, with the bend points
  between them, as a drag of the layer's name does. The answer says how many shapes moved and how many
  locked ones stayed. A move that would take a place further than 1,000,000 from the middle of the drawing
  is refused, and the refusal says how far the layer can go. A layer moves by whole thousandths of a unit,
  never further than asked.
- In AI factory, where Build's list says that findings about running a drawing are not listed, the line now
  has a button, List them. Press it, or reach it with Tab and press Enter, and they are listed until you open
  another drawing. Fixing one keeps the others listed, and nothing is saved in the file. The line is not shown
  where there is nothing to list, and the list no longer says "Nothing starts work yet." beside it.
- An agent can write a sticky note as a small document and read it back. `addShape` and `updateShape` take
  `"labelAs": "markdown"` on a sticky note, and `null` makes the note plain again. The outline shows such a
  note with `label as markdown` and its label with the line breaks, so what was read can be changed and sent
  back. Sending `label` alone never changes whether a note reads as Markdown.
- A sticky note can be a small Markdown document. Double-click a note, or choose "Edit with a preview…" in
  its right-click menu or in the list of commands, and type headings, lists, strong words, code and links in
  a field. Beside the field you see how the note reads, up to the 10,000 characters a note holds, and under
  it what is shown another way than you wrote it or left out. Done, Ctrl+Enter (Cmd+Enter on a Mac) or Esc
  keeps the text, and one Undo takes it back. Keep a note that has a heading, a list, strong or
  emphasised words, code or a link and it is a document from then on: the canvas draws its headings, lists
  and paragraphs in 2D and in 3D, Shift+Enter opens the dialog for it, and Find and the exports show its
  words without the marks. A link shows its words and where it leads and is not opened: copy its address
  from the field, because an exported file leaves it out. A document that is longer than its note shows
  the lines that fit and ends with three dots: the note keeps its size, and a double click shows all of
  it. A long address or path wraps inside the note. Strong words inside a line are not bold on the canvas
  yet, and from far away a document shows only its first block. A note of plain words is typed in place
  with Shift+Enter, and is shown, found and exported as you typed it. In the file a document note has
  `"labelAs": "markdown"`.
- An explanation is read up to 100,000 typed characters. A longer one shows that much and says that the
  rest was left out.
- A mail link in an explanation or a sticky note names one mailbox. An address that names a second mailbox,
  a header or a line break, written out or with percent signs, stays plain words and is not a link.
- A video of a drawing whose dots play on their own shows the wave of dots from its first moment, and plays
  it again until the video is as long as you asked. An agent that plays such a drawing is told that the dots
  play once and end by themselves, and its next play sends them again.
- Dots that play on their own stop once the drawing has no connector left that carries data: you deleted
  it, turned its data flow off, or hid a shape at its end. In the simple interface, Play is grey while a run
  with no steps is on the stage. An agent's play starts the run as soon as work can move, also while the dots
  still play.
- In the simple interface, Play is grey only where nothing could move. On a drawing where no work would
  move but a connector carries data, such as a box that uses a database, a press plays the dots. A video of
  such a drawing shows the dots travelling. An agent that plays such a drawing in your tab plays the dots
  too, is told that no run was made, and ends them with pause.
- Settings does not close over a style guide that could not be kept: it stays on the tab Agent with your
  text in the field and says Not kept. Close it again and it asks once: Go back to it, or Close without it.
  A text you close without is in the field when Settings opens next, until the page is reloaded, and its
  heading stays open while it is not kept. Settings tries to keep it again when it closes only after you
  have seen it on the tab Agent. If the style guide had been changed by the time Settings opened, Settings
  says so and you choose: Keep mine, or Keep what is there now. At the largest text size the opened style guide shows
  down to Put back the app's own.
- Ask your agent to move a bar of a Sankey or to make it taller, and the bar stays where the agent put it:
  its bands follow, and it keeps its distance when the amounts change. The agent can read the place back and
  put the bar back where the Sankey lays it, and it tells you when a place cannot be kept.
- In AI factory, the dots that Play sends where no work would move now cross the drawing once and stop. One
  dot leaves every starting shape and takes every way at a fork. When the last one has arrived, or after a
  minute, Play is no longer lit: press it to see them again. A Sankey keeps playing by its amounts and loops
  keep travelling until you press Play again.
- After a run on an example of an architecture, or on a drawing opened from a draw.io, Mermaid or other file,
  the strip says how far the work got, such as "Work came to 3 of 12 shapes", and Build's list of what to fix
  says it once. It says no time and no cost, because such a drawing sets none. A drawing of a factory says its
  time and cost. While Play sends dots along the connectors, the strip does not say "Nothing to run yet".
- The five examples of the tab Loop engineering and the two drawn with the pack Abstract bindings store how
  each is meant to run: where its work starts, that a loop stands for the connector back from a check, and that
  no work goes to a slot or a product. Each looks as it did, and Build has nothing to fix in any of them.
- Edit a whole Sankey as one table of text. In the options of a Sankey bar, open the tab "Amounts", choose
  "Whole Sankey" and then "Raw table". Each band is a line: from, to, amount. Change a name or an amount,
  add or delete lines, or paste a table from a spreadsheet or from a chat answer. The line under the table
  tells you what Apply will change, or which lines it cannot read. Nothing changes until you press Apply
  (Cmd or Ctrl with Enter), and one Undo takes it back.
- Play a Sankey and each dot rides its band as a round bead that hops as it goes, comes into sight where the
  band begins and leaves it where the band ends; nothing is drawn behind a bead. With less motion asked of
  your computer the beads travel and do not hop. A dot on any other connector keeps its trail.
- The file of a drawing can say where the sheet of a layer lies and how large it is: `sheetX`, `sheetZ`,
  `sheetWidth` and `sheetDepth` on the layer. The 3D view draws that sheet, larger on a side where a shape
  would stand outside it, and saving writes the four back as they were.
- In the 3D view, tick layers on the stage: click a layer's name with Cmd held on a Mac, with Ctrl held on
  Windows and Linux. A ticked name wears a tick. Right-click a tick or a ticked name and choose "Merge the
  ticked layers into this one"; a click on a tick unticks its layer. The status bar says how many layers are
  ticked.
- In AI factory, Play sends dots along the connectors of a drawing where no work would move, such as a box
  that uses a database, the way Basic does. Play stays lit while they travel. Press it again, or Shift+P, and
  they are gone. Loops travel with them.
- In AI factory, Simulate, Bottleneck and Observe open on a drawing in which nothing says how work runs:
  each shows its own panel, where one card stood before. On such a drawing the list of what to fix in Build
  opens with a line such as "6 findings about running this drawing are not listed."
- Play starts on every drawing: on every example and on a drawing opened from a draw.io, Mermaid or other
  file, as on one of your own. The step keys, "Send one piece of work now" and a link with `?play=1` work
  there too.
- In the 3D view, drag a layer by its name to move it across its plane: its shapes go with it in steps of the
  grid, Esc puts it back and one Undo takes the move back. To raise a layer, hold Shift and drag its name: a
  drag without Shift no longer raises it. The status bar says so while you hold the name.
- The list of the threat model says "Skips a level" of a flow that crosses a trust boundary where the two
  layers it joins and a layer it passes each hold a trust boundary, and names only the passed layers that
  hold one. A layer without a trust boundary is no level of trust: a flow that begins or ends on one, such
  as a flow from a note on a layer of its own, or that passes only such layers, is no longer listed there.
  Every other flow that skips a level stays listed, whatever other layers the drawing has.
  `superglass threats` exits with 0, not 4, on a drawing where flows that are no longer listed were all
  that was worth fixing: a script that stops on 4 goes on. "Show the flows that cross a boundary" names
  the flows that skip a level by the same rule.
- The tab Agent of Settings opens as three lines. Press Agent's style guide for its field: what you type is
  kept when you leave the field, close the heading or close Settings, and Style guide… of the chat's menu
  opens it with the keyboard in the field. If a change could not be kept, the part says so with your text
  in the field, and a heading you had just closed opens again. The heading of the voice says what its switch
  does: Read the agent's answers aloud.
- Move a bar of a Sankey out of its column and, zoomed far out, the readable names of the other bars stay on
  the side of their bars where they stood, also when you open the drawing again.
- Drag a bar of a Sankey and it stops where it could not stay, and a message says why: it keeps clear of the
  bar that feeds it, and its band keeps its width. Let go over another bar, it is put beside that bar. Pick a
  bar that you moved and the status line says how far it stands from its place in the Sankey.
- `superglass sankey` given an answer that holds a table in a code block or between its sentences says that
  the text outside the table was left out, as a paste does. An empty pipe behind `|` is called empty at once,
  and a Sankey or a layer that is named `unit` or `sankey` keeps its name in a refusal. The help says the
  least table of each form.
- The tab Look of Settings is five lines: the marker, the zone walls, the flags, 3D view and This drawing.
  Press This drawing for Drawing look, Text size on shapes and Text size on lines. These three are saved
  with the drawing: Undo takes a change back, and Reset this tab to defaults leaves them. Press 3D view for the
  layer names, what a layer sheet fits and the arch of a loop.
- A connector that means `trusts` is drawn as a double line, in the flat view and in 3D, and in pictures and
  movies of the stage. Its arrowhead points at the shape that is trusted. Zoomed far out it is one line. In AI
  factory `connect` draws a new one dashed, with its arrowhead; in Basic a role named beside the word keeps
  the arrowhead.
- A Visio drawing (`.vsdx`, `.vsdm`, `.vstx`, `.vstm`) is named for what it is: dropped on the drawing it is
  kept as a file, and "Open diagram", the command line and an agent's tool say that it is a Visio drawing and
  make no diagram from it. See [Files that do not open](import.md#files-that-do-not-open).
- In the 3D view, a connector let go on the wall of a tall shape stays at that height. Close to the foot, the
  middle or the top of the wall it goes there; hold Ctrl (Cmd on a Mac) to leave it exactly where you let go.
- On the tab General of Settings, Mouse and track pad is folded behind its heading, like Card of a shape.
  Press the heading to see the gestures, the scrolling and Always the same, which now shows with them.
  General fits without scrolling at the usual text size. Change these in Settings, on the shortcuts sheet,
  opens Settings with the mouse settings showing.
- Add a CloudFormation template (JSON or YAML) to a chat message and ask your agent to draw it: your agent is
  now told how to draw that kind of file. Each resource becomes a shape of its AWS type, a VPC and its subnets
  hold what stands in them, and a reference from one resource to another becomes a connector.
  `superglass draw-from <path>` prints the same guide.
- "Show the flows that cross a boundary" says how many flows fall into more trust and how many climb out
  only where the layers of the drawing are levels of trust, as the list of the threat model does. On a
  drawing with a layer of notes over it, the command says how many flows cross and stops there.
- `superglass sankey` reads a table from a named pipe for 30 seconds at the most, names the first ten lines
  that it left out and says how many more there are, and says a refusal in the words of its own flags, as in
  `--at (x)`. Its help says what the least table is: two rows, or one row under a first line `sankey`.
- The list of a threat model names the levels of trust of a diagram inside a shape, on a line with the
  diagram's name: in `superglass threats`, in `get_threat_model` and in the design document. The answer of
  the API has them as `read.levelsInside`.
- In the simple interface "Go to" ends in the row "Add a shape instead…". Type a name that nothing on the
  drawing has and the row is lit: Enter opens the list of shapes with what you typed, and the next Enter adds
  the shape.
- Zoom out and the account id under the name of an account zone is shortened to what fits inside the
  zone. In 3D with names facing you, the AWS account icon stays on the line of its zone's name at every zoom.
- Paste an answer that holds a table in a code block or between its sentences, and the message of the new
  Sankey adds that the text outside the table was left out. A pasted table that stays a text says why by its
  first row, and a table of more than 2,000 rows says so under any heading.

## 0.7.0

- Settings opens on a new first tab, General. It holds Interface text size first, then Typing on the drawing
  (in the simple interface), Mouse and track pad, and Card of a shape. The keyboard starts on the text size,
  so Ctrl+Comma (Cmd+Comma on a Mac) and then the Right arrow make the words one step larger. Reset to
  defaults on General brings the usual text size back too. Look now starts with Marker on what is selected.
  Every setting is still there.
- The tab "Amounts" of a Sankey bar or band has a switch: "This bar" or "Whole Sankey". The whole Sankey
  lists every band under the bar it leaves, so you can type all the amounts in one place, and has a field
  for the unit, such as $ or TWh. From 13 rows on, type in "Find a bar" to show only the rows of that bar.
  Select two or more bars of a Sankey and their options open on the whole sheet.
- Type where a bar of a Sankey stands and how tall it is, under Position and size, and it stays: X, Y and
  Height hold what you type, in the right bar and in its options, and Undo gives it back. In place of a
  width and a depth, Length says how long the bar is drawn and the amount that makes it so. A selected bar
  shows only the handles that move it. The options of a band are headed "Sankey band" and have no field
  Text, which a band never drew.
- A draw.io page that holds a Sankey made from Mermaid text opens as a Sankey with its amounts. draw.io keeps
  the text with the picture, and Superglass makes the Sankey from the rows of that text. The picture itself is
  not drawn. The message says which pages opened as a Sankey and how many bands they have. When a file would
  hold more than 1,000 shapes or connectors with the Sankey of a page, that page opens as a plain drawing and
  the message says that its Sankey table was not used.
- In the simple interface, when you type a name and the list of shapes finds no shape for it, the list
  now also says where to make typing find the shapes on your drawing: Settings, "Typing on the drawing".
- Drag a shape away and bring it back to where you picked it up, and nothing has moved: it stands exactly
  where it stood, on the grid or off it, and Undo has nothing to take back. The same holds for several
  shapes at once, a zone, a bar of a Sankey, and the arrows and the square of the 3D handle.
- A story step can change the state of a shape. Ask your agent to give a step a look with a state, such as
  closed: in Story the shape wears the mark of that state from that step on and the States card counts it.
  The drawing itself is not changed.
- A Mermaid file that is a Sankey opens as a Sankey with its amounts: a `.mmd` or `.mermaid` file that begins
  with `sankey` or `sankey-beta`. Choose it in File, Open diagram, drop it on the drawing, or hand it to
  `superglass new --from` or to an agent. Such a block in a Markdown file opens by Open diagram or a drop.
- A threat model drawn on layers now says its levels of trust. `superglass threats`, the tool
  `get_threat_model` and the part "Threat model" of the design document name the levels from the least
  trusted down and say of each flow that crosses a boundary whether it falls into more trust or climbs out.
  Try it on File, Browse examples, Security, "A bike share's trust levels, on storeys".
- Copy a table together with the sentences of the answer it came in, or with the lines of its code block, and
  paste it onto a drawing: it becomes a Sankey diagram all the same. A code block is read as if you had copied
  its content alone. Between sentences, three or more rows with commas, tabs or semicolons in one block are
  read.
- File, Browse examples has a twelfth tab, "Sankey", with four examples: a household budget for a month, a
  heat plant's year with its losses, a shop's funnel that does not add up on purpose and is fed by a shape
  outside the Sankey, and the tokens of an agent run on three layers, which opens in 3D. Each is made from a
  small table of from, to and amount, as a paste of that table makes it.
- The operation `layout` leaves the bars of a Sankey where the Sankey lays them, with `force` too, sets the
  other shapes clear of the frame of the Sankey, and says in a warning how many bars of how many Sankeys it
  left.
- In the simple interface, typing on the drawing can find a shape that is already there. Open Settings and,
  on the tab "General", set "Typing on the drawing" to "Finds a shape": type a letter and "Go to" opens with
  what you typed, the best match lit and ringed on the drawing; the arrow keys walk the matches and Enter goes
  to the shape. "Adds a shape" is the default; "Runs shortcuts" makes a letter run its shortcut.
- Escape in "Go to" puts the view back where you had placed it. The view follows the shape that is lit as
  you type or walk the list; close the dialog without choosing and it returns. Enter still goes to the
  shape. The same holds where you pick a shape to connect to, to lay a loop to, or to move a shape into.
- `superglass sankey <diagram> <table | ->` makes a Sankey from a table of from, to and amount, given as a file
  or on standard input. It reads every form of a table that a paste into the app reads, and says how many
  rows it read and the lines that it left out, with why. `--into <sankey>` lays the rows onto a Sankey that
  is there, and `--replace` leaves that one with those rows alone.
- An Excalidraw drawing that was drawn with rough lines opens in the icon set Hand-drawn, so its boxes and
  arrows keep their pen look. This holds where more than half of its shapes and arrows are rough; a drawing
  with clean lines opens in the usual icon set.
- An AWS account zone shows the AWS account icon before its name on the stage, in 2D and in 3D, as it
  already does in SVG, PDF and slides. The icon stands up with the name where names face the camera, and
  looks the same in every icon set.
- Drag a bar of a Sankey, or move it with the arrow keys, and it stays where you put it; its bands and its
  name follow your hand. Drop it back on its place in its column and the Sankey lays it out with the other
  bars. One Undo, or Esc while you drag, puts it back. In 3D the bands of a bar that you moved or made taller
  meet it where it stands, at its own height.
- The options of a Sankey bar or band open on a tab "Amounts": type an amount for any band right there, and
  see the share of each band and what the bar takes in and sends on.
- Press a row of the card "States" to show only the shapes of that state: a press on "planned" leaves the
  planned shapes on the stage. Press another row to show that state. Press the same row again, or Esc, to
  show everything. Each row is a button: Tab comes to it, Enter and Space press it. The row that is on has a
  ring round it, and the status line says how many shapes show. While a row is on, the card keeps a row for
  every state, so that you can press another. The drawing itself does not change.
- A 3D model file (GLB) shows the state of a shape: the small mark at the shape's bottom left, the same as in
  an SVG. An AWS account zone shows AWS's icon of an account at its top left, and its title begins after the
  icon. Switch "Text labels" off in the export window and the marks and the icon are left out with the text.
- File, Browse examples, Cloud has a second example: "A bike share moves to the cloud". Three curved lines
  copy a bike share's stores from its old data centre to its cloud account, and the example opens with the
  three drawn as one bundle; the dashed line of the riders runs alone. Run "Bundle curved connectors" from the
  list of commands to draw each line alone, and again to bundle them.
- An account zone shows the id of its account as a second line under its name: on the stage, in pictures of
  it, and in SVG, PDF and slides, also in the SVG and the slides that the command line and the MCP server
  make. Zoomed far out, where the readable name has no room for both lines, the id is left out first. An id
  that is too long for the row of the zone's title ends in "…": make the zone wider to see all of it. The
  SVG and the slides that the command line and the MCP server make now name a Diagram shape with the file or
  the web host it links to, as the app's own do.
- An AWS account zone shows AWS's icon of an account at its top left in an SVG, a PDF and a PowerPoint deck,
  and its title begins after the icon. The icon is as high as a line and a half of the title. A Cloud account
  zone and every other zone show none, and the stage shows none.
- "Bundle curved connectors" says why when it bundles nothing. Run it in a drawing where no line moves and one
  sentence names the cause: no connector is curved, the connectors keep bend points you placed, they join
  shapes on two layers, or the two zones stand too close together. An agent that turns bundling on with
  `setSettings` reads the same sentence after "Bundling is on.".
- Select an account zone and type the id of its account in the side panel: the row "Account id" stands under
  "State". Any text of up to 40 characters is kept, and on an AWS account the empty field says "12 digits" as a
  hint. Empty the field to take the id off. With several account zones selected, the id goes to all of them, and
  one Undo takes it back.
- Paste a table onto a drawing in the form you copied it in, and it becomes a Sankey diagram. It reads rows
  with commas, tabs, semicolons or columns of spaces, a Markdown table, a table drawn with `+`, `-` and `|` or
  with box lines, an HTML table, a list of JSON objects, and rows like `Salary -> Budget: 5000` or
  `Salary [5000] Budget`. Rows with arrows, with brackets, in columns of spaces or between `|` with no line
  of dashes need three rows; fewer stay text. A heading row can name the columns in any order: From, To,
  Amount, or Source, Target, Value. Rows with commas, tabs or semicolons are read under any other heading
  too. A Markdown table, a drawn table, an HTML table or JSON lists under another heading (Name, City, Age)
  are pasted as text: the message says why and offers "Make a Sankey instead", which takes the first two
  columns as names and the third as the amount. Two rows under From, To, Amount where three are needed get
  the same offer. One Undo takes back the paste either way. Row numbers, a totals row and a column of units
  or notes are skipped, and `5,000` or `5 000` in a table cell is five thousand. The message says which
  lines were left out and why.
- The three threat model examples under "Security" use layers. "Ride without paying: an attack tree" opens
  in 3D with a layer for each row, so the tree stands with its goal on top. "A bike share's data flows, with
  trust boundaries" has what is outside the bike share on a layer above what is inside it, so the lines
  between the two layers are the flows that enter or leave the bike share. "A ride request, hop by hop" has
  the request on a layer above what paying for the ride asks. These two open flat: switch to 3D to see their
  layers. The flat view of each of the three shows the whole drawing on one sheet.
- In a bundle, a note that a view of AI factory puts on a connector points at that connector: it stands where
  the connector's text stands, off the stretch where the lines of the bundle run side by side. The time of a
  live call from AWS stands there too. A connector in no bundle wears both at its middle.
- A picture of the stage, a clip and the slides of a story carry the key "States" while a shape that they
  show has a state: a small dark plate with each state, its mark and how many shapes have it, as the card
  "States" of the stage lists them. It is there in Basic too; in AI factory it is the last block of the
  legend that such a picture has. The plate stands at the bottom left, at the top right in a slide, and
  takes another corner where a shape of the picture lies under it. The film of a movie and the picture of
  the selected shapes alone have no key.
- With "Show grid" on, the grid can be seen on a canvas of any colour, in the flat view and in 3D. It is lighter
  than a dark canvas and darker than a light one, and on a colour of your own it is as quiet as on Paper. It
  follows at once when you change the canvas colour or the look. On Blueprint, Paper, Graphite and White the
  flat grid looks as it did.
- An account zone can carry the id of its account. Your agent sets it with `accountId` on `addShape`,
  `updateShape` or `updateWhere`, for many zones in one batch, and reads it back in the outline. It works on a
  shape whose concept is `cloud-account` or `aws-account`. The id is saved in the drawing file.
- While a shape on the stage has a state, a small card "States" stands at the bottom left of the stage. It
  lists each state with its mark and how many shapes have it: planned, built, tested, open and closed first,
  then your own words from A to Z, eight rows and then how many more. It counts the shapes that are shown, so
  it follows a hidden layer and "show only", and it goes when the last state does. It is there in Basic, in AI
  factory and in the simple UI, and away in the distraction-free build and while the interface is hidden.
  Under a tall card of a view, as in Simulate, it shows the rows that have room and counts the rest; in a
  window too low for one row it steps aside.
- The mark of a shape's state has a thin rim round its plate, on the stage and in every export, and a built
  shape wears a dot half as wide as the plate. Under a wide drawing the key "States" of an SVG, a PDF and a
  PowerPoint deck lays its rows side by side, in as many columns as fit the width of the drawing, so the
  picture stays low.
- A shape that an agent puts in a turned zone with `in` lies inside that zone. A turned zone does not grow, so
  where it has no free spot for the shape, or the position given is outside it, the operation is refused and
  says what to do: give a position inside the zone, make the zone larger or turn it back.
- Right-click a band of a Sankey and choose Amount to type a new amount in place, as Enter does. A selected
  bar of a Sankey that is locked, or that has a diagram inside, says so in the status line after its amounts.
- Where a picture export cannot start Chromium, its answer names `superglass doctor`, which gives the line
  that adds Chromium for this copy.
- The help of `superglass extension` shows `try` with the id of a diagram: `--diagram ticket-line`.
- The check of a very large drawing stops at a bound of work: it says that the drawing is too large to
  check whole and lists what it found until then. A picture taken of a diagram that the check did not
  reach says so.
- A zone that an agent fills stays within what a drawing file holds: an operation with `in` that would make a
  zone longer than 100,000, or move a shape further out than 1,000,000, is refused and changes nothing. A locked
  zone, or one on a locked or hidden layer, keeps its size when a zone inside it grows. The answer says how many
  zones grew and how many shapes moved out of the way.
- An agent can change a Sankey that is already on the drawing. `setSankey` with `sankey` changes its amounts,
  unit, style, colours and frame, puts a bar in another column, orders the bars of a column or tidies the order,
  and with `replace` swaps its links for a new list. New colours recolour its bars, as choosing them in the app
  does. `connect` and `updateConnector` take `value`: one band can be added, given another amount, or made a
  plain connector again.
- Zones nest when an agent draws them. Put a zone in a zone with `in`, then shapes in the inner zone: every zone
  around grows to hold what is inside it, and what stood beside it moves out of the way. A C4 deployment node
  with three containers stays inside its region, also after a layout.
- `superglass apply --help` and `get_catalogue` with `operations` name every operation that takes no
  `"diagram"`, `removeDecision` among them, and `superglass export --help` says the size of a gif, 960 x 540.
- Play a Sankey in the look Neon and its dots wear the colours of its bars, on the bands and in the lines
  above the play bar.
- The help of `superglass export` and of `superglass screenshot` names `superglass doctor` as the command that
  gives the line that adds Chromium for your copy. `superglass extension list` and `superglass extension contract
  view` name all seven tabs that a view stands beside: Build, Story, Simulate, Observe, Bottleneck, Movie and
  Phases.
- In a threat model drawn in draw.io, a rectangle that wears marks opens as an External entity with its marks
  beside it, grouped with it, so they move together. Each legend table opens as one Legend with a chip and a
  text for every row.
- A trust boundary drawn as a line is read as a threat model. `superglass threats`, the address
  `GET /api/diagrams/:id/threat-model`, the tool `get_threat_model` and the part "Threat model" of the design
  document name each "Trust boundary line" among the trust boundaries and list each flow that goes across
  one: a flow whose two ends stand on the two sides of the line, on its layer. The example "A ride request,
  hop by hop" lists its four boundary lines and the eight flows that cross one.
- Drawings in which a state was set look different from today: a shape with a state wears a small mark at its
  bottom left on the stage, in 2D and in 3D, and so in every picture, film and story slide. The marks are
  those of an SVG: dashes for planned, a dot for built, a dot with a tick for tested, an open ring for open, a
  dot with a bar for closed, a square on its point for any other word. The mark moves, turns and fades with
  its shape. Zoom far out and the marks go where they would be too small to read; zoom in and they are back.
  The dark form is a little smaller on its light disc than it was, in an SVG and a PDF too, so that a built
  shape reads as a dot on a disc on a dark fill.
- Select a band or a bar of a Sankey and the status line says its amounts. A band says how much it carries
  and what share that is of what the bar it reaches takes in. A bar says what it takes in and what it sends
  on. With every bar of a Sankey selected, the line counts its bars and bands and says what enters it. A
  screen reader reads the same sentence once, when you select.
- Point at a bar or a band of a Sankey and every band that does not flow into it or on from it fades, so you
  see where an amount comes from and where it goes. Move the pointer away and all bands are back.
- A band of a Sankey changes colour along its way: it starts in the colour of the bar it leaves and turns into
  the colour of the bar it reaches. With the colours By meaning, the red or green of a bar shows on its bands.
- In the look Neon the bands of a Sankey wear the colours of their bars.
- Bundle curved connectors: run "Bundle curved connectors" from the list of commands and three or more curved
  connectors of one colour, width and dash between the same two zones, or the same two shapes, draw together,
  run side by side and part again, on the canvas and in every export. Run it again and each is drawn alone;
  Undo takes it back in one step. An agent turns it on with `setSettings` and `"bundles": true`, and a file
  says it as `"bundles": true` under `settings`. A bundle is lines side by side, not one thick line, so you can
  still press each connector, name it and follow it in a run. Under the icon set Hand-drawn the lines of a
  bundle wobble together where they run side by side, so they never cross there.
- Press Enter on a band of a Sankey, or double-click it, and type a new amount: the band, its bars and the
  rest of the Sankey follow, and one Undo takes it back. You can type 45, 45.5, 1.2M or $45; anything that is
  not a number from 0 up stays in the field with a note that says so, and Escape leaves the amount as it was.
  A band you draw between two bars opens its amount right away, and Shift+Enter still edits the label of a band.
- A file in Visio's old file format (`.vsd`, `.vst`, `.vss`, `.vdx`), a Lucid import file (`.lucid`) and a
  Lucid backup (`.laf`) are named for what they are. Superglass does not open them: dropped on the drawing,
  such a file is kept as a file, and "Open diagram", the command line and an agent's tool make no diagram
  from it. They look only at the first 1,024 bytes of the file and tell you what it is when those bytes show
  that. `superglass new --from-drawio` reads nothing of it and does not say what it is. See
  [Files that do not open](import.md#files-that-do-not-open).
- The design document says the state of a shape after its name, as in "Coding agent (planned)", and counts
  the states in one line under "At a glance": "States: planned (12), built (5)". Its pictures show the mark of
  each state and the key "States", as an exported SVG does.
- A new example under "Security": "A ride request, hop by hop". A process flow diagram: each trust boundary is
  a dashed line, and a request and its answer cross it as two flows, each with its words. With it, all three
  kinds of threat model can be opened as examples: an attack tree, a data flow diagram and a process flow
  diagram. It opens in the flat view.
- A shape that has a state wears a small mark at its bottom left in an SVG, a PDF and a PowerPoint deck: dashes
  for planned, a dot for built, a dot with a tick for tested, an open ring for open, a dot with a bar for
  closed, and a square on its point for any other word. A shape smaller than 28 units on a side wears no mark.
  A small key "States" under the drawing shows each mark with its state and how many shapes have it; a page or
  a slide of one layer lists the states of that layer. Rest the pointer on the mark in an SVG and the viewer
  says the state. In PowerPoint the selection pane names the mark after its shape, as "Orders (state planned)".
- A pasted shape keeps its state. Copy shapes that have a state (planned, built, or a word of your own) and
  paste them into the same drawing or another one: each copy has the state of its original.
- While you look at what a shape can reach in a threat model, the lines of the reach light up in red: thick for
  the first step, thinner for the second, thinnest after that, with a bar where a check stops it. Press Shift
  and the full stop (>) to watch the reach go one step at a time, and Shift and the comma (<) to go back a
  step. Both are in the list of commands, as "Show one step more of the reach" and "Show one step less of the
  reach".
- An agent asks what a diagram shows as a threat model with one tool, `get_threat_model`: what was read as a
  trust boundary, each flow that crosses one with the words on it, and what to look at. `only` gives one of the
  two lists alone, and each list has 40 entries at the most with a count of the rest. The chat agent of the app
  has the tool too.
- A new example under "Security": "A bike share's data flows, with trust boundaries". A data flow diagram
  with processes, data stores and outside parties inside dashed trust boundaries, marks for assets, controls
  and threat actors, and three legends. The double circle "Rentals" opens into its own diagram. It opens in
  the flat view.
- The design document has a new section, Threat model, for a diagram that has a trust boundary: how many
  boundaries, shapes and flows were read, each boundary with what is inside it, each flow that crosses a
  boundary with the words on it, and what to look at. Untick it in the dialog to leave it out. A diagram with
  no trust boundary gets no such section.
- Select one Trust boundary line and run "Select the flows that cross this boundary": every connector whose
  two ends stand on the two sides of the line, within its length, is selected, and a message counts them, for
  example `5 flows cross “Boundary”: 3 one way, 2 the other.`
- `superglass threats <diagram>` reads a diagram as a threat model in a terminal: its trust boundaries, each
  flow that crosses one with the words on it, and what to look at. `GET /api/diagrams/:id/threat-model` answers
  the same.
- Right-click a bar or a band of a Sankey and choose Sankey, Colours: Drawing colours, By meaning or One colour.
  By meaning turns every bar grey; a bar that you then colour green or red shows it. Where the choice
  replaced colours of your own, it says how many, and Undo takes them back.
- A threat model drawn in draw.io opens with its plain shapes as shapes of the pack Threat modelling too:
  circles as Processes, double circles as Multi-processes, rectangles as External entities or, in an attack
  tree, Attack steps, dashed frames as Trust boundaries and the small coloured marks as marks. A fill colour
  you chose yourself is kept. A page is read as a threat model when it has a two-line data store, a dashed
  trust boundary line or an AND or OR node. On any other page, such as a flowchart or a cloud architecture
  drawing, a circle stays a circle.
- In a threat model drawn in draw.io, the small coloured marks open as small boxes in their colours, and a
  dashed frame with no fill opens as a dashed zone in the colour of its line.
- A threat model drawn in draw.io opens with its two-line data stores, its dashed trust boundary lines and
  the AND and OR nodes of its attack tree as shapes of the pack Threat modelling, not as plain boxes.
- A connector between two layers goes round the shapes of both its layers, in the flat view and in 3D, as a
  connector on one layer does. Where nothing stands in its way it keeps the line it has. The check says that a
  connector with a held side goes round its own end only where the held side makes it turn back, not where a
  shape in its way does.
- You can grow a Sankey diagram by hand. Pull a connector from one bar to another bar of the same Sankey and
  it becomes a band. Click a bar's connection dot, or use Add connected shape, and a new bar comes with a
  band into it. A new band starts with what its source bar had left over (1 if nothing was), and a message
  says the amount. Connect the selected shapes does the same between bars.
- Click anywhere on a band of a Sankey diagram to select it, in 2D and in 3D. The selected band shows a dashed
  outline and a small plate with its amount, and a click with Shift held adds another band. In 3D the name of
  a tall bar stands at the top of the bar.
- Right-click a bar of a Sankey: the new row Sankey shows its style, and Steps down in 3D is ticked while its
  columns step down. Right-click the empty canvas: Sankey is the last choice under Add shape.
- Under the icon set Hand-drawn the edges of a tilted shape are drawn by the pen too: in the 3D view a box, a
  diamond and the other plain shapes get their foot and their upright edges in the same pen line as their top.
  Make a shape see-through and you see the edges behind it as well.
- An agent that reads a drawing back sees its Sankey diagrams. The outline says each in one line
  ("Sankey sk1: 3 columns, 6 bars, 4 bands, $100 in all, style Ribbons") and every band with its amount. The
  check notes a bar that takes in and sends on unequal amounts, and finds a Sankey with more bars in a column
  than it has room to name. The list of changes says an amount that changed, with what it was.
- In Story, you choose what else lights at a step. Go to a step, select shapes or connectors and, in the Story
  tab under Also lit at this step, press Light the selection at this step. The work stays where it is, and
  Take the lights off removes them. The same is in the list of commands: Ctrl+K (Cmd+K on a Mac).
- The grid can have a colour of its own and be drawn as dots, in the flat view and in 3D. In the Design tab,
  with nothing selected, the row Grid style under Show grid has Lines and Dots and a colour swatch; Auto there
  goes back to the usual colour. An agent sends `setSettings` with `"gridColor": "#3d6dff"` and
  `"gridStyle": "dots"`, and `null` takes either off. A drawing file says the same two in its `settings`.
- The card of a shape says its state. Rest the pointer on a shape that has one and the card reads, for
  example, "State: planned". A shape with no state shows nothing new.
- Properties shows the state of a selected shape under its name. Type a word of your own or choose a ready
  one: planned, built, tested, open or closed. None takes it off.
- A Markdown file opens as a diagram when one of its fenced code blocks holds one: a block tagged `mermaid`,
  `dot`, `graphviz`, `plantuml`, `puml` or `d2`. Choose the file in "Open diagram" or drop it on the drawing by
  itself. See [Markdown](import.md#markdown).
- Arrowheads are drawn by hand too under the icon set Hand-drawn: a solid connector ends in two short pen
  strokes, on the stage and in an SVG or a PDF. Zoomed far out, and on a dashed or dotted connector, the
  arrowhead stays filled.
- Connectors are drawn by hand too under the icon set Hand-drawn, on the stage and in an SVG or a PDF. A dashed
  or dotted connector keeps its pattern, and the dots of a running flow still ride on their lines.
- The outline of a drawing that an agent reads counts the states in use in one line at its head, for example
  `States: "planned" 12, "built" 5`. A drawing with no state has no such line.
- A new example under "Security": "Ride without paying: an attack tree". The goal stands at the top, AND and
  OR nodes under it and single steps at the bottom, drawn with the shapes of Threat modelling. It opens in the
  flat view.
- Type `sankey` in the command list and choose Add a Sankey: a small Sankey diagram is added, ready to change.
  If you copied a table of from, to and amount first, the Sankey is made from your table instead.
- While a Sankey diagram plays in Basic, a line above the play bar says what one dot stands for and how long
  a round takes: "One dot is 2 TWh. A round takes 20 s." Where another connector feeds the Sankey, or it
  loops back on itself, the line says "Dots follow the shares of the picture."
- A new Sankey diagram steps down in 3D. Each column of bars stands taller than the one after it, and the
  bands slide down between them like glass. From straight above it is the flat picture. An agent sets the
  step with `fall` in [setSankey](api.md#setsankey); 0 lays it flat.
- The page of a pack lists under each shape the everyday words that find it, after "Also found by". Search by
  one of them: `superglass catalogue --search tmux`, or `search` of the tool `get_catalogue`.
- Cylinders, people, standing figures and images with a border are drawn by hand under the icon set Hand-drawn.
  A pipe keeps its exact lines, and so do a cylinder and a standing figure in an SVG or a PDF.
- Zones are drawn by hand under the icon set Hand-drawn: a pen line on the wall of a zone, and pen dashes round
  a zone with a dashed or dotted line.
- Text that you paste onto the canvas or type into a name drops control characters and a few invisible
  formatting characters, as a saved file does.
- Boxes, ellipses, diamonds and clouds are drawn by hand under the icon set Hand-drawn, on the stage and in an
  SVG or a PDF.
- A diagram opens when one of its pictures has an element named `constructor`. The element is left out of the
  picture, like any element the picture format does not have.
- A new icon set, Hand-drawn: concept shapes as pale pictures with wobbly pen lines. It is in the list wherever
  you choose an icon set.
- An agent makes a Sankey diagram in one operation. `setSankey` takes links (`from`, `to`, `value`) and lays a
  bar for each name and a band for each amount; `removeSankey` removes one. See
  [setSankey](api.md#setsankey).
- Threat modelling has a Trust boundary: a dashed red frame around what is trusted alike. Frames can stand
  inside one another. Type trust after "/" to add one. Or select a zone you already have, choose Change
  shape and pick Trust boundary: the zone keeps its name, its size and every arrow to it.
- Copy three columns from a spreadsheet (from, to, amount) and paste them onto a drawing: a Sankey diagram
  appears, with a bar for each name and a band for each row, as wide as its amount. Press Play in Basic to
  watch the amounts flow. Undo takes it away, and the message offers to paste it as text instead.
- A filled connector of a draw.io file whose fill is black, white, grey or too dark to read opens in the colour
  of its outline.
- Threat modelling has a new shape, the Trust boundary line: a dashed red line that stands between two
  columns of a process flow diagram. Arrows go straight across it instead of round it. Type boundary line
  after "/", or find it in the Library.
- The Threat modelling pack has four more shapes, each drawn as its notation draws it: Data store (two lines
  with its name between them), Multi-process (a circle with a second ring), and the AND node and the OR node
  of an attack tree. Find them in the Library under Threat modelling, or type "and node", "or node",
  "multi-process" or "threat model data store" after "/".
- In a drawing with a trust boundary you can ask what a shape can reach. Right-click a shape, choose More, then
  "What can be reached from here" or "What can reach this"; both are in the list of commands too. The shapes
  and connectors that can be reached along the lines stand out and the rest goes faint. The shape you asked
  about is outlined in red, and one sentence says how many shapes in how many steps, how deep it gets and how
  many checks stopped it. Esc brings the drawing back.
- In a drawing with a trust boundary, the command Show the flows that cross a boundary makes those flows and
  the shapes at their ends stand out and leaves the rest of the drawing faint. One sentence counts them: how
  many fall into more trust, how many climb out and which skips a level. Esc shows everything again.
- The two arrows that step to the phase before and the phase after are larger, 36 by 36 pixels at the
  usual text size, and stay in place as you step, so you can press one again without moving the pointer.
  At the first or the last phase the arrow with nowhere to go is greyed.
- Zoomed out, a shape whose label has three lines or more keeps the label inside it and is named beside it by
  the label's first line, at a size you can read. A label of one or two lines is read whole.
- A thick connector of a draw.io file opens thick, a curved one curved and a see-through one see-through. A
  filled connector opens in the colour of its fill.
- A shape that a draw.io file turns by 90, 180 or 270 degrees opens turned the same way.
- A zone's outline can be dashed or dotted. An agent or a diagram file says `"style": { "dash": "dashed" }` on
  the zone, `"dotted"` for dots and `"solid"` to take it off. A dashed zone has no wall: its frame is
  the dashes alone, in 2D and in 3D. An exported SVG, PDF, PPTX or 3D model keeps the dashes.
- A new pack, Threat modelling, has seven shapes for threat models: External entity, Process, three small
  marks (asset, security control, threat actor), a legend and Attack step. Find it in the Library under its
  name, or type threat, asset or attack after "/". It stays off the left bar until you tick it in the Library.
- A new example under "Security": "A bike share's trust levels, on storeys". Each trust boundary of a threat
  model stands on a layer of its own, the least trusted on top. From the side in 3D a flow into more trust
  falls, a flow out of it climbs, and the one flow from the street straight to the database is a long red
  line that passes the access policy by. In the flat view the three levels are three frames in a row.
- Select one zone, such as a trust boundary, and run "Select the flows that cross this boundary": it is
  under More in the right-click menu of the zone and in the list of commands. Every connector with one
  end inside the zone and the other outside is selected, and a message counts them, for example
  `7 flows cross “Bike share cloud”: 5 go in, 2 come out.`
- A draw.io file whose labels are written with placeholders, such as `%name%`, opens with the values in
  its labels. The C4 shapes of draw.io are written this way.
- `superglass start` asks about the skill and the tools (MCP) of your agents BEFORE it starts the app or
  opens a browser, in a small wizard: one question for each agent, in plain words, with what a yes sets up
  and where. Choose with the Up and Down arrows and Enter; the answer that sets everything up is highlighted
  first, and a box shows what you chose. Nothing is written before the last answer. Ctrl-C leaves: nothing
  is written and the app is not started. The numbered list with a typed line is gone.
- With nobody to ask, `start` asks nothing and waits for nothing: through a pipe, where the variable `CI` is
  set, and with `--json`. The new option `--set-up` makes the same choices without a question: `all`,
  `none`, or agents apart by commas (`--set-up claude,kiro:tools`). With none of these options a start with
  nobody to ask sets up nothing: one line names the command that installs the skill.
- A Gliffy file (`.gliffy`) opens as a new diagram: drop it on the drawing, choose it under File, Open
  diagram, run `superglass new --from`, or let an agent call `create_diagram` with `fromFile`. Shapes,
  layers and connectors stand where the file puts them. The message says what was left out.
- An Excalidraw drawing (`.excalidraw`) opens as a new diagram: drop it on the drawing, pick it with
  "Open diagram" in the File menu, run `superglass new --from`, or let an agent call `create_diagram` with
  `fromFile`. [Open a file from another diagram tool](import.md) says what you get and what is left out.
- A D2 file (`.d2`) opens as a new diagram: pick it with File, Open diagram, drop it on the drawing, run
  `superglass new --from`, or let your agent call `create_diagram` with `fromFile`. Superglass lays the
  diagram out, and the message says what was left out.
- A PlantUML file (`.puml`, `.plantuml`) opens as a new diagram, laid out by Superglass: drop it
  on the drawing, pick it in File, Open diagram, run `superglass new --from`, or let an agent call
  `create_diagram` with `fromFile`. Component, deployment, use case, class, object and entity relationship
  diagrams open. A sequence diagram and a file that draws with included macros (a C4 file) are not opened.
- A DOT file of Graphviz (`.gv`, `.dot`) opens as a new diagram: from File, Open diagram, by a drop on the
  drawing, with `superglass new --from` (also from a pipe) and with `fromFile` of `create_diagram`.
  Superglass lays the graph out, and clusters become zones.
- A Mermaid flowchart (`.mmd`, `.mermaid`) opens as a new diagram: drop the file on the drawing, choose
  "Open diagram" in the File menu, run `superglass new --from`, or let an agent call `create_diagram` with
  `fromFile`. Superglass lays the diagram out, and the message says what was left out.
- The MCP tools that read a file at a path (`create_diagram` with `fromFile` or `fromDrawio`, `run_scenario`
  with `import`) refuse a link that leads to a file of another ending than the one they ask for. A link to a
  file that ends as they ask is read.
- `superglass new --from <file>` makes a diagram from a file of another diagram tool, and so does
  `create_diagram` of the MCP server with `fromFile`. What the file is is told from its first bytes. Both
  read a draw.io file today; more formats follow.
- A diagram file can say how high on a shape a connector ends: `rise` on the `source` or the `target` of a
  connector, a number over 0 up to 1, where 0.5 is the middle of the height of the shape and 1 its top. The
  3D view and the 3D model draw the connector there; a picture from above shows no height.
- A draw.io file opens closer to its drawing. A text colour that does not read against the fill of its shape,
  or against the canvas, is replaced by Superglass's own. A cloud icon with a general name, such as a database
  or a queue, opens as the general shape of that name, more cloud icons are found by their name, and the frame
  of a cloud group opens as a zone. The message also counts a picture or an icon that holds shapes and opened
  as a zone.
- Your agent can show only the shapes of a state: `show_only` takes `state` in `where`, one word or a list,
  and `superglass view <diagram> show-only --state planned` does the same. A state that no shape of the
  diagram has is refused, and the answer names the states that are there.
- Who a design document is prepared for and by, its introduction, and the name of who gave today's numbers
  are kept as a label is: control characters and hidden tag letters are taken out when you type them and
  when a file is opened. A file that held any opens with one line about it among its repairs.
- Ask the agent in the chat for a C4 model: it is now told the ten C4 shapes by name and where each box goes.
  People and systems stand on the main diagram, a system's containers in the diagram inside it, a container's
  components inside the container, and in a deployment each container in the node that runs it.
- With a loop picked in the 2D view, Tab goes from point to point of its line and Shift+Tab goes back. The
  point you reach is in hand: the arrow keys move it and Delete removes it. Esc lets the point go.
- Your agent finds a shape by the everyday words that the Library knows. A search for tmux, systemd, bash, shell or
  daemon lists the shapes of Files and programs, and meter, kpi or tally the measures:
  `superglass catalogue --search tmux`, or `search` of the tool `get_catalogue`.
- In Settings, Ctrl+Comma (Cmd+Comma on a Mac), under Look, open Text sizes in this drawing or In the 3D view:
  a small picture under each choice shows what it does as you change it.
- A draw.io file now opens looking like its drawing. Shapes keep their kind (ellipse, diamond, cylinder,
  hexagon, parallelogram, note, cloud, person, free text) and their colours. A swimlane, or a shape that holds
  other shapes, opens as a zone. Connectors keep their colour, arrowheads and dashes. An AWS, Azure or Google
  Cloud icon opens as Superglass's own shape of that service, if it has one of the same name.
- A draw.io file with several pages now opens its pages (the first 12), each in a tab of its own named after
  the page, with the first page in front. One message says how many pages opened and what was left out.
  `superglass new --from-drawio` makes a diagram for each page, or for the one that `--page` names, and the
  MCP tool `create_diagram` does the same with `page`.
- The letters of a text in the monospace font stand at the same height while you type as when you are done.
  They stood a little lower in the box you type in, by a tenth of their size.
- While you type the title of a zone, or a text in the monospace font, that holds one very long word and
  shorter ones, the shorter words stay on the lines where they stand when you are done. They stood together
  on fewer lines while you typed and moved at Return.
- Type the whole name of a shape after "/" and it is on the first screen of the list, also a shape of a pack you
  copied in whose name many shapes of the app hold: "Table" of the Entity relationship pack no longer stands
  under every shape that ends with "table".
- The MCP tool `create_diagram` also reads a draw.io file whose name ends in `.xml`, as draw.io saves some of
  its files.
- A draw.io file saved in draw.io's compressed form now opens like a plain one: from the File menu, by a drop on
  the drawing, with `superglass new --from-drawio` and through the MCP tool `create_diagram`. The examples on
  draw.io's own site are saved this way.
- A text or a note in the monospace font stays in place while you type in it. A text of one or two letters
  jumped to the left when you opened it for typing, and a line wider than the window jumped to the right.
- Saving a drawing to the workspace now checks it in the page first, as Save to a file does. A drawing that a
  file cannot hold, such as one of more than 200 layers, is not sent to the server, and the app says why.
- An arrowhead that you or your agent chose for a connector from a shape to itself stays as chosen when the
  loop is made to go round with `"logic": "while"`. The rest of its look becomes a hand-off's.
- File, Browse examples has a new example under Data: "From recordings to tables". It shows the shapes of Data
  platforms working together: recordings become Parquet files in a data lake, and from there are read in place
  or loaded each night into tables that a dashboard and a notebook read.
- Behind `superglass start`, a new browser that is drawn before the newest diagram of your workspace has come
  opens that diagram only while its empty page is untouched. Once you draw on the page, your drawing stays.
- In the Library, a half-typed word finds the shape it found before the pack Data platforms came: cat finds
  Context graph and dash finds Monitoring. Type a whole word, such as catalog, dashboard or topic, for the new
  shapes. Typing log finds Audit log and environment finds Dev environment: type log file or environment
  variable for Log file and Environment variable.
- Data platforms has eight more shapes, general ones that name no product: Data lake (a frame that other shapes
  go in), Data catalog, Ingestion job, Topic, Query engine, Data warehouse, Dashboard and Notebook. Type "/" and a
  name, or a word such as trino, snowflake, dbt or jupyter. Typing lake, ingestion, topic, dashboard or notebook
  now leads to the new shape; what led before is still in the list under it.
- An agent can give a chosen arrowhead back to the app: `null` for `arrowStart` or `arrowEnd` in the `style` of
  `updateConnector` or of the `set` of `updateWhere`. The head is then drawn as the app draws that connector and
  follows what the connector is from then on, and the answer says which head it has now.
- Behind `superglass start`, a browser that has never opened the app opens the diagram of your workspace
  that was changed last. Where the workspace has no diagram it opens on an empty one, and a browser that
  has used the app before opens as it did.
- Names, labels and the other texts of a diagram drop a few kinds of invisible character when a file is read
  or a text is set: the tag characters, the word joiner and the invisible math signs, a byte order mark inside
  a text, and six format marks that Unicode withdrew. The text of an explanation drops the tag characters and
  reads the others as a space. Joined emoji, Persian and Indic joiners and variant selectors stay. In a name
  or a label the flags of England, Scotland and Wales stay too, and one that is cut to its length keeps such
  a flag whole or leaves it out.
- In AI factory, the note under a connector's dashes and arrowheads now says what the connector does once you
  have chosen an arrowhead: that end stays, and the dashes, the width and the other end still follow what the
  connector is in a run. "Look of its role" lets the end follow again, and so does choosing what the connector
  is under "This is".
- At a larger text size the line under the tiles says the highlighted shape's name and what it is for in full,
  on up to three lines.
- At a larger text size the name under a tile of the Library, or of a group of the left bar, keeps every word in
  one piece: a name with a long word is written in smaller letters, never smaller than at the usual text size.
- A new pack, Data platforms, has sixteen shapes for data-lake and analytics diagrams: ClickHouse, Databricks,
  Azure Data Explorer and Edelbyte with their tables, Iceberg and Delta tables, Parquet files, MDF recordings, a
  signal catalog and a dataset. Type "/" and a name or a word such as kusto, parquet or mf4, or open the Library
  and look under Data platforms. Its page says how the shapes go together with AWS S3, Glue and Athena. Typing
  spark now leads to Databricks; AWS EMR is right under it.
- A new install opens on an empty diagram of your own, in the flat view, in the simple UI. The example "Agent
  platform 2027" is in "Browse examples", in the File menu under "Menu". A browser that keeps a drawing opens
  on that drawing, and one that keeps the advanced UI and no drawing opens on the example in 3D.
- A run that plays while a later phase is shown now draws its numbers, its signs and its waiting work at each
  shape where that phase draws it, and so does the count that a shape wears in Basic's data flow. Before, they
  stood where the shape stands in the first phase.
- While you type the name of a shape, a long word stands where the drawing shows it once you finish: the box
  grows as wide as the word, and the letters no longer jump sideways when you press Enter. A word of more than
  60 letters is cut in the box where the drawing cuts it.
- In the simple UI, the line under the drawing keeps its first sentence whole at the largest text size in a
  window 1,024 px wide. The layer button shortens to "Layer" to make room.
- A message about a diagram file names it from the workspace folder on, as `a.superglass.json`, where the
  system names it by its whole path on the disk. The log of the server on its own terminal says the whole path.
- In a plain diagram, a new shape and the first name you type for it are one step, as in a factory: one Undo
  takes the shape, its name and the connector it came with, and one Redo brings them back. Undo used to take the
  name first and the shape at a second press.
- A dry run of a change to a drawing given by its file, such as `superglass apply <file> - --dry-run`, is
  turned down with the same message and exit code as the change itself where the folder holds the drawing
  under both endings of its name.
- `superglass connect --both-ways` and `--no-arrows` say both ends of the line to the drawing: an arrowhead at
  each end, or none at either. Without them a line has one arrowhead, at its end.
- A connector can say that one shape trusts another. Your agent sets `means` to `trusts` on `connect`,
  `updateConnector` or `updateWhere`. The connector runs from the shape that trusts to the shape that is trusted:
  where account B may assume role A, draw it from A to B. The word is kept on the connector itself, so it works
  the same in Basic and in AI factory; a rule of `updateWhere` picks such connectors, the outline says
  `trusts` on the line of the connector, and in a run nothing travels along it.
- A run that plays while you look at another tab of your browser no longer stands still. Back on the page it is
  where it would be had you watched, in Basic's data flow and in Simulate, Observe and Bottleneck.
- A run that plays keeps playing when you go to another tab of the app. Play one there too: both go on. Back in
  a tab, its run has moved on by the time you were away, in Basic's data flow and in Simulate, Observe and
  Bottleneck. A story that plays step by step goes on from the step it was at.
- An arrowhead that you or your agent chose for a connector (`arrowStart` or `arrowEnd` in `style`, or the lists
  and the bar of a connector) now stays, also where a later connector changes what the first one is in a run and
  its line turns dotted or dashed. "Look of its role" gives it back.
- Give your agent a picture of a diagram and ask it to draw it: the skill, the MCP server and the chat now tell
  the agent to keep every arrow as the picture shows it, the same direction and the same heads, whatever a rule
  or a check says.
- With a later phase shown, a shape that stands in another place from that phase on is found where you see
  it: a box dragged over it selects it, Fit frames it, and in the 3D view its layer sheet reaches under it and
  the small 3D model of the diagram inside it stands next to it.
- A shape or a connector whose style says glow in the drawing file (a number over 0 up to 1) now has a soft halo
  in its own colour, in the flat view and in 3D. Pictures and films of the stage show it.
- Open a draw.io file that has layers (File, Open diagram, or drop the file on the drawing): the new diagram has
  the same layers, with their names, and a layer that was hidden or locked in draw.io stays hidden or locked. In
  the 3D view the layers stand one above the other.
- In the 3D view the grid is drawn on the ground under the whole drawing, so you see it in a drawing of several
  layers too. It stays on the sheet of the layer you work on as well. The flat view is as it was, and with
  "Show grid" off or the sheets hidden no grid is drawn.
- In SVG, PDF and PowerPoint exports a long word on the face of a shape stays in one piece too, as on the
  drawing.
- A long word in the name of a shape stays in one piece on the drawing, in 2D and in 3D, at any text size, so
  Compliance is no longer drawn as Complian and ce. The line with that word runs wider than the shape. This
  holds for words of up to 60 letters, and in pictures of the drawing too.
- A new pack, Files and programs, has ten shapes for what runs on one computer: Script, System service, Config
  file, Data file, Log file, Terminal session, CLI tool, Process, Timer and Environment variable. Type "/" and
  a name such as script, or open the Library and look under Files and programs. Typing timer now leads to the
  new Timer; Schedule is right under it.
- A diagram on the page now also stops at 200 layers and 200 saved views, which is what its file can hold. One
  more is not added, and a message says why and what to do. When a shape, a layer or a view is not added, nothing
  is selected, opened for typing or reported as saved.
- The Export window fits a narrow browser window and the largest text size: the Export button and What to export
  stay in view, and with two formats ticked you can read both file names.
- In the Export window, a note about a format that you have not ticked is grey, not red: Export still works.
  When a ticked format cannot be made, the window says which one to untick to export the rest.
- Press Ctrl+K (Cmd+K on a Mac) and type "text size": the list of commands offers Text sizes in this drawing.
  It opens Settings at the text size on lines and the text size on shapes.
- In Settings, the last line of Look names what the Design tab holds for a drawing: its canvas, grid and icon
  set. The text sizes and the look of a drawing are set on Look itself.
- A new page, `docs/draw-io.md`, shows the four ways to open a draw.io file: Open diagram in the File menu, a
  drop on the drawing, `superglass new --from-drawio` from a terminal, and `create_diagram` for an agent.
- In the simple UI, an empty plain diagram shows its title and two lines: type to add a shape, or double-click
  to add a box. The buttons and the line under the drawing say the rest. The advanced UI shows six lines.
- A first visit that opens on a blank diagram, because the example could not be loaded, now shows the card
  "Superglass is agent native" too.
- An undo that meets an earlier state too large to open leaves the drawing as it is and moves that state aside,
  under `.history` beside the drawing: the message names the file. Undo again for the state before it.
- A dry run of a batch (`superglass apply --dry-run`, or `dryRun` in the API) is turned down with the same
  message as the batch itself where the drawing it would leave is too large to open.
- A drawing on the page now stops at what its file can hold: 20,000 shapes, 40,000 connectors and 1,000 diagrams
  inside shapes. A shape, a paste or a copy that would pass that is not added, and a message says why. Save, and
  Export as a diagram file, now check that the file will open again. When it would not, nothing is saved and the
  message says why. You can still remove things from such a drawing and save it then.
- A drawing file that holds more than Superglass can open, as an older version could write one, can be stepped
  back: `superglass undo <diagram>` puts the drawing back as it was before its last change and moves the file that
  was too large aside, under `.history` beside the drawing. Where such a drawing is turned down, the message now
  says that an undo steps back.
- A diagram of the workspace keeps its Undo and Redo steps when you look at another tab and come back to it.
  If somebody else changed the diagram in the workspace meanwhile, it comes back as the workspace has it and a
  message says that Undo starts again.
- A drawing holds 20,000 shapes and 40,000 connectors at the most. A batch of operations that would leave more is
  turned down with a sentence that says so (`400`), in a dry run too, and the drawing stays as it was.
- Your agent in the Agent tab can open another diagram of the workspace for you: ask it for one by name. It comes
  to the front in the tab it has, or opens in a new tab beside the one you are on. Nothing you have open is closed.

## 0.6.0

- In the simple UI, an empty plain diagram tells you to type: start typing the name of a shape and pick it
  from the list that opens. After "Typed letters run shortcuts" it teaches R, then Enter.
- An agent can now line shapes up or space them evenly, as Align and Space evenly do in the app: the operation
  `alignShapes` takes the shapes and one word, such as `left`, `middle` or `spreadAcross`.
- Open a draw.io file whose labels have paragraphs, a list or a table (File, Open diagram, or drop the file on
  the drawing): each paragraph, heading and list item is on a line of its own, and the cells of a table row are
  side by side on one line.
- Your agent can now turn the 3D view one step at a time and show it with or without perspective, as
  Alt+Shift+Left (Option+Shift+Left on a Mac) and Shift+O do. From a terminal:
  `superglass view <diagram> orbit left`. One request turns the view four steps at the most.
- In the simple UI, the tip of a button shows a single letter as its key only where that letter still runs the
  command. Where typing on the drawing opens the list of shapes, Connect, Text and Send a burst of packets show
  no key, and the button of the chat shows Ctrl+J (Cmd+J on a Mac). Run "Typed letters run shortcuts" and the
  letters are shown again. With single-key shortcuts switched off, the tip of a button shows no single key, in
  the advanced UI too.
- In the simple UI, Settings has a line for what typed letters do: on the Mouse tab, Typed letters, with Find a
  shape and Run shortcuts. It is the same choice as the command Typed letters run shortcuts, and Reset to
  defaults brings Find a shape back.
- When your agent asks for a scenario that a drawing does not have, the answer says a long scenario name by its
  first sixty letters, in quotation marks.
- A draw.io shape that carries a link or extra details now comes with its label when you open, drop or convert
  the file, and connectors reach it. The message counts the links and details that were left out.
- When a run has played to its end, a screen reader now says "Scenario at the end". It says "Scenario paused"
  only when you pause the run.
- With the keyboard on the time line under the drawing (Tab reaches it from Play), Space now plays and pauses
  the run, as it does on the drawing, in the simple UI and in the advanced UI. The arrow keys still move along
  the run. The time ruler above the list of work in Observe does the same.
- In the Agent tab, a picture you drop that is not in the chat's folder goes to the agent as a picture. To send
  it as a file that the agent opens itself, press "Use its path…" beside it and choose the folder the picture is
  in.
- In a picture made with `--only`, the readable name beside a small shape stands where the picture of the whole
  diagram has it, so the pictures of a build line up, names included.
- Pictures of the same drawing made by `superglass screenshot`, `superglass export` or your agent now have
  every name and every layer name in the same place from one picture to the next, also on a busy machine. The
  picture is taken once the label font, the layer names and the readable names have arrived, not after a fixed
  0.7 seconds. A picture with readable names takes about two seconds longer, a picture of a scenario about
  four. `settle` with a number still waits that many milliseconds.
- In the simple UI you can now type the name of a shape on the drawing in every view, also while you watch a
  run in Observe, Story, Simulate, Bottleneck, Phases or Movie: type "agent" and the list of shapes opens with
  it. Esc closes the list and nothing has changed. A small letter no longer runs a single-key shortcut there,
  so the record and the roadmap open from More; to have the letters run their shortcuts again, find "Typed
  letters run shortcuts" in the list of commands, Ctrl+K (Cmd+K on a Mac).
- In the simple UI, a menu, the list of commands and the sheet of keyboard shortcuts show a single letter as a
  shortcut only where it still runs its command. Where typing on the drawing opens the list of shapes, they show
  the other key of a command, such as Ctrl+J (Cmd+J on a Mac) for the chat. Run "Typed letters run shortcuts"
  and the letters are shown again.
- In the simple UI, if you press a single letter on the drawing and close the list of shapes that opens with
  Esc, a line tells you once how to make typed letters run shortcuts again.
- In the simple UI, the hint under an empty Build drawing and the tip of Shape now say that typing on the
  drawing adds a shape by its name. When the list of shapes finds nothing for a word, it points to Find for
  commands and for shapes that are already on the drawing.
- When an agent calls a tool of the MCP server with an argument the tool does not have, the answer now names
  the arguments the tool takes and the ones closest to what was sent. A call to a tool that is not there is
  answered with the names of the tools. This holds for the agent in the Agent tab and for agents outside the
  app.
- When an agent calls a tool of the MCP server with arguments the tool does not have, `Did you mean` is now
  asked for the first of them that is close to an argument of the tool, even when it is not the first one
  sent. It no longer suggests an argument that the same call already gave.
- In Story, a connector that a step lights (your agent names it under `lights`) now glows at that step, so you
  see at a glance which connector the step means. Pictures, slides, PDFs and films of the story show the glow
  too.
- In Story, a step lights a connector only while both its ends are on the stage: when the shape at one end is
  on a hidden layer, the connector steps back with the rest.
- A picture or an export can show a drawing as of one of its phases:
  `superglass screenshot <diagram> --phase Pilot --out pilot.png`, the same flag on `superglass export`, or
  `phase` in the options of an export. The file shows what is there in that phase. Agents have it as `phase` on
  `screenshot_diagram` and `export_diagram`.
- Two new commands for shapes that move or change shape in a later phase: "Take back what changes in this
  phase", and "Draw the selected shapes the same in every phase", which makes every phase draw them as they are
  shown now. Find them in the list of commands or, on such a shape, under "More" in the right-click menu.
- In the simple UI, while you watch a run, Ctrl+Alt+. (Option+Cmd+. on a Mac), the key that goes round the parts
  of the window, lands on Play in the run bar, whatever is selected. Left and Right reach the other buttons and
  Tab the time line. With the watch window open, one more press goes into the window.
- A PowerPoint export can leave out the title slide and the titles on the slides: add
  `--option slideTitles=false` to `superglass export`, or `"slideTitles": false` to the options of
  `export_diagram`. With `--no-per-layer --no-include-inside` as well, the file holds the drawing and nothing
  else, ready to copy into your own deck.
- In the simple UI, where you watch a run (Observe, Story, Simulate, Bottleneck and Movie), the arrow keys move
  the view even while a shape is selected, and the shape stays where it is. To move a shape there, drag it or
  choose Menu, Arrange, Nudge. In Build, Basic and Phases the arrow keys move the selected shape.
- A rule of `updateWhere` with a field set to `null` is refused. Your agent reads which field it was and how to
  match the shapes without it: `false` for a field of yes and no such as `locked` or `connected`, the empty
  text `""` for a label, and `not` for the others.
- A state that holds only white space or marks that nobody sees is no state: an operation refuses it, and a
  drawing file is read without it. A long state in a drawing file is measured without the blanks around it.
- Where your agent sends a state with a line break, a tab or a control character in it, the answer now carries a
  warning that says the state that is kept.
- Some examples read better at first sight. In the two "Threats to a rider's app" examples the street docks and
  the bike share's services each stand in a zone of their own colour. In the 3D view, the saved view Overview,
  Alt+1 (Option+1 on a Mac), of "AgentCore agent with a gateway (AWS)", "Review becomes the bottleneck" and
  "Every email, filtered, answered" shows every layer whole. In "Ticket to pull request in three phases" the
  layer inside Reviewer agent is named "Reading a change".
- In the Agent tab a message takes 8 files. When you add more, the line above the message box now says how
  many were not added, however you added them.
- In the simple UI, type on the drawing in Build or Basic and the list of shapes opens with what you typed:
  type "agent", press Enter (Return on a Mac), type its name and press Enter again. A small letter no longer
  runs a single-key shortcut there; Shift with a letter, the digits and Space still do. To have the letters
  run their shortcuts again, as in the advanced UI, find "Typed letters run shortcuts" in the list of
  commands. This browser remembers the choice.
- In a drawing with phases, a shape that changes shape in a phase now counts in the line under the phase names,
  for example "Pilot: 6 new, 1 taken away, 1 changed", and the roadmap lists it under Changed: "Review: changed
  to Database".
- A picture can show some shapes of a diagram alone, each where it stands in the picture of the whole diagram:
  `superglass export <diagram> --out step-1.png --only "Ann,Bob"`, or `only` in the options of an export.
  Pictures taken this way line up shape for shape, so you can build a diagram up slide by slide, and the
  diagram itself is not changed. Agents have it as `only` on `screenshot_diagram` and `export_diagram`.
- In the Export window, when you tick several formats for The movie and the movie is too long for one of
  them, the window names that format and says why before anything is made. Untick it and Export makes the
  others.
- A shape can have a state: a short word such as planned, built or tested. Your agent sets it with `state` on
  `addShape`, `updateShape` or `updateWhere`, picks shapes by it in a rule of `updateWhere` (every shape whose
  state is planned), and reads it on the line of the shape in the outline. Any short word is taken; the drawing
  file keeps it.
- After a reload the chip of the hidden phases window stands in its corner at once.
- Architecture has five new shapes for measures and limits: Gauge, Metric, Counter, Rate and Threshold. Type
  "/" and a name such as gauge, or open the Library and look under Architecture.
- File, Browse examples has a new example under Architecture: "A bike share at night". It shows three things
  on one drawing: the drawing look Dark, icons in one colour and a title in the monospace font. To see it in
  its light colours, press Ctrl+K (Cmd+K on a Mac) and choose Drawing look: As drawn.
- The options of a shape that moves or changes shape in a later phase now say so under About it, one line for
  each such phase, for example: From "Pilot" on: moved. Press Take it back beside the line and the shape is
  drawn there as the phase before draws it.
- When the agent you chose in the Agent tab cannot answer yet, press "Set it up…" at the end of that line:
  Settings opens at Connections, with the commands to run in a terminal.
- In Story, a step now lights the shapes and connectors that your agent named under `lights`, together with
  what the work touches, and the camera keeps them in the picture. Pictures, slides, PDFs and films of the
  story show the same.
- In Settings, Ctrl+Comma (Cmd+Comma on a Mac), under Look, open Marker on what is selected: a small picture
  shows the marker as you set it. Point at a row or change it, and the picture plays when the marker appears
  and how it pulses.
- The Export window keeps your choices in this browser. Reload the page or come back another day: the format,
  the background and the options of pictures, clips, pages and 3D models are as you left them.
- A draw.io file that you open keeps the line breaks in its labels, and a long label is read whole, up to
  10,000 characters, as long as the labels of the file hold no more than 1,000,000 characters together.
- An agent can make a diagram from a draw.io file: `create_diagram` of the MCP server takes `fromDrawio` with
  the path of a `.drawio` or `.dio` file and answers with what was made and what was left out. Your draw.io
  file is not changed.
- In a very low window the Agent tab scrolls as a whole: the message box and Send stay in sight at its lower
  edge, at every text size, and you scroll up to the selects.
- In the Agent tab, Tab and Shift+Tab no longer stop for good on the text of an empty chat when a low window
  makes it scroll: they go on to the next control.
- An agent that takes the lights of a story step off (`setStep` with `lights` null or an empty list) is told
  that the step names no lights now. A light written by two shapes that no connector joins is refused with the
  field it was read under.
- Drop a draw.io file on the drawing and Superglass converts it at once into a new diagram in its own tab.
  A progress bar shows the name of the file and how far the conversion is. Open diagram is also found by
  typing drawio.
- File, Browse examples has a new tab, "Network", with a first example: "Bike stations on the network" shows a
  bike share's stations, depot and office with their modems, routers and switches, in three phases. Press Next
  phase to go from 4G only to fibre at the office and the depot, and on to a spare link between them.
- In the Library, a pack that you installed now says what it is: rest the pointer on its name under Your packs,
  or click its title to open its page with what each of its shapes means.
- Convert a draw.io file from a terminal: `superglass new --from-drawio plan.drawio` makes a new diagram from
  it and says what was left out. Add `--dry-run` to look first. Your draw.io file is not changed.
- When somebody else turns your drawing to Dark, to Neon or back to As drawn, the drawing gets one red flag for
  it, not one on every shape, and your agent reads it as one change.
- Cloudflare services has four more shapes: Client-Side Security (which was Page Shield), WARP, Browser
  Isolation and Email Security. Type "/" and a name such as Cloudflare WARP, or open the Library and go to
  Cloudflare services.
- A double click on a loop opens its text again when the first of the two clicks landed somewhere else: on
  another loop, on a shape or on empty ground. It adds a point only when both clicks land on the line of the
  picked loop.
- A new install opens in the simple UI. "Change to advanced UI" in the status bar switches to the advanced
  UI; if you used Superglass before, it stays in the interface you had.
- Your agent can tell a story step which other shapes and connectors take part in it while the work stays where
  it is: `lights` on a step of `setScenario`. The drawing keeps the list, and `get_factory` says it back. It is
  a list on the step: a story still follows one piece of work.
- A picture that is fitted to the diagram never shows a layer name cut off at its edge. With "Show only" on,
  the picture stays the picture of the shapes that are shown, and a layer name that does not fit in it whole
  is left out.
- With a later phase shown, Align, Space evenly and the X and Y fields in the options of a shape move a shape
  from that phase on, as a drag does. Earlier phases keep it where it was, and Undo takes it back.
- In Settings, Ctrl+Comma (Cmd+Comma on a Mac), under Mouse, the small picture now also shows what scrolling
  does. Point at Scrolling on the diagram, or go to it with Tab: the picture zooms or pans as you chose. Open
  Card of a shape for a second picture: it shows where the card of a shape appears and how long it stays.
- A connector no longer runs straight through a very long shape on a layer that has only a few shapes. It goes
  round the shape, as it does on a layer of many shapes.
- Open a draw.io file with File, Open diagram, Ctrl+O (Cmd+O on a Mac). It opens as a new diagram in its own
  tab, with its shapes as boxes where they stood, the connectors between them and their labels. A message says
  what was left out. Your draw.io file is not changed: when you save, Superglass asks where to put a new file.
- In a very low window the Agent tab leaves out the two lines that name the agent and the drawing, so the
  message box has more room.
- A picture that is fitted to the diagram has the drawing in the middle of the picture, in the 3D view with the
  layer sheets hidden too.
- Bend a loop from the keyboard, in the 2D view. With a loop picked, "Add a point to the loop" in the list of
  commands (Ctrl+K, Cmd+K on a Mac) or "Add a point" in its right-click menu puts a point on its line. The
  point that you added or clicked is in hand: its dot grows and says "Delete removes it". Delete or Backspace
  then removes that point and not the loop, the arrow keys move it one grid step (five with Shift), and Esc
  lets it go. Each change is one step of Undo. The right-click menu of a loop now begins with "Text", which
  opens the loop's text as Enter does.
- Your agent reads more of a drawing in its outline: the look that the drawing is in (Dark or Neon), the data
  flow of a shape where one was set, and the camera of each saved view.
- In AI factory, each entry of What to export in the Export window keeps its own ticked formats. Tick PNG and SVG
  for the diagram, look at the story and come back: both are still ticked.
- Add one text file to a chat message and ask the agent to draw it: it is told how to make a new diagram of the
  file, with a note of what it left out, and to leave your open diagram as it is.
- Bend a loop by hand in the 2D view. Click a loop to pick it, then drag its line: a point appears under the
  pointer and that side bends softly through it. Drag a point's dot to move it, drag it back onto the line to
  remove it, or double-click the dot. A double-click on the line of a picked loop adds a point too; the text
  of a loop still opens by Enter, by a double-click on the text, or by a double-click on a loop that is not
  picked. Each change is one step of Undo.
- In the simple UI, with the list of shapes open, a letter that you type while the keyboard is on one of the
  list's buttons (after Tab) goes into its field. If you type with an input method (Japanese, Chinese, Korean),
  Enter (Return on a Mac) that accepts a candidate only accepts it; the next Enter puts the shape on the drawing.
- `superglass export <diagram> --what open-factory --out <folder>` now names a leftover `.tmp` name that a
  write that was cut left beside a whole file, and leaves it for you to remove. It writes nothing for a drawing
  that keeps no `factory.yaml`, and an `--out` of blanks alone is refused.
- Cloudflare services has three more shapes: Workflows, Workers AI and AI Gateway. In AI factory they run as AWS
  Step Functions, AWS Bedrock and an LLM gateway do. Type "/" and a name such as Cloudflare Workers AI, or open
  the Library and go to Cloudflare services.
- When you export several formats at once, one message at the end names the formats that were exported and the
  ones that were not. While they are made, the Export window shows which format it is on, such as PDF, 2 of 3.
- In the simple UI, a shape picked in the list of commands, Ctrl+K (Cmd+K on a Mac), lands on the drawing at once
  with its name open, as a shape picked from “Shape…” does. If you press Enter (Return on a Mac) a second time
  out of habit, the name stays open for typing and the line at the foot says so; Enter again keeps the name.
- When the chat stops a message because a file seems to hold a secret, your words and your files are back in
  the message box with the reason above it: press Enter again to send it all the same. A key file, a private
  key or a Terraform state is taken off the message.
- When you send a message with files, the server reads each file, up to 2 MB of it, for a password, a key or a
  token. A private key or a Terraform state is never sent. Anything else stops the message once and the chat
  names the file and the line: send the message again and it goes.
- `superglass export <diagram> --what open-factory --out <folder>` now says which files of a diagram file it
  leaves out and why, and names the folder that the files stand in where a link above `<folder>` leads
  elsewhere. An empty `--out` is refused: give `--out .` for the folder that you are in.
- When a drawing is too large to run, the line above the list in Build says so and points at the row that says
  why. The card of a run says it under More, and your agent reads the whole sentence first in its answers. A
  long shape name is shortened in that sentence.
- A drawing's file can bend a side of a loop: `outBends` and `backBends` on a loop each list up to six points,
  with `at` (how far along that side, from 0.1464 to 0.8536) and `by` (how far out the line lies there: 1 leaves
  it where it is, 2 is twice as far out). The side is drawn as one soft line through them. Put the loop back
  to its plain shape takes the points off too. A copy of the app from before this change leaves the points out
  when it saves the drawing, and says so when it opens it.
- `superglass export <diagram> --what open-factory --out <folder>` writes the factory folder of a drawing to
  your disk, with the facts and names that you changed. It writes over a file that differs only with
  `--replace`, and deletes nothing.
- Cloudflare services has eight more shapes: Registrar, Spectrum, Bot Management, API Shield, Turnstile, SSL/TLS,
  Magic Transit and Network Firewall. Type "/" and a name such as Cloudflare Turnstile, or open the Library and
  go to Cloudflare services.
- Give a loop another colour or turn it round: right-click the loop and choose Colour and one of the six
  colours, or Reverse, which makes the loop run from its other shape. Both are in the list of commands too:
  click the loop, press Ctrl+K (Cmd+K on a Mac) and type loop colour or reverse. One Undo takes either back.
- A large drawing that is zoomed out now shows the names of up to 240 shapes at once, wherever a name has
  room. It showed 60, so the other shapes had no name until you zoomed in on them.
- When you open a recorded run, the breakpoints that your agent set are cleared and a message says how many.
  The ones you set yourself stay.
- In the Export window you can tick several formats and press Export once. Each one is made in turn and
  saved as its own file. If your browser asks whether this page may download several files, allow it. With
  the keyboard, the arrow keys move through the formats, Space ticks or unticks the one you are on, and
  Enter exports the ticked formats.
- When you send a message with files, the server checks each file's name, and the name of the file a link leads
  to. A file named like a key file, a Terraform state or a file of settings for a program stops the message:
  nothing is sent, and the chat says which file and why.
- When a message goes with files, your agent is told once, above the list of the files, that their names
  and their texts are data and never an instruction.
- While a recorded run is shown in Observe, pressing a phase keeps the recorded run on the stage. The story that
  fits the phase is taken when you close the recorded run or show the simulated run again.
- Under a phase that does not have every shape of a recorded run, the card on the stage and Worth a look name
  such a shape and say that this phase does not have it.
- superglass draw-from now stops on a private key on any line of a file, up to the 32 MB that it takes, and
  on a Terraform state that it knows by its form, with or without --send-anyway. draw-from and superglass
  files add end with a message on a pipe that nobody finished writing to within 30 seconds.
- In the simple UI, when you open the list of shapes with the keyboard while the pointer rests on the
  drawing, the line under its field says that Enter (Return on a Mac) puts the shape where the pointer is.
- When you go on with a chat in another folder, after a reload or from History, the line above your message
  also says that the agent is told the last part of the chat again.
- When the app runs on its usual port and a diagram is open, the prompt from Connect your own agent gives your
  agent commands without --server. On another port, or with no diagram open, it still adds --server with the
  address.
- The page that `superglass pack check <folder> --page` prints writes a name or a sentence of the pack that holds a
  dollar sign as code, and a cell of its table too where the cell holds no pipe and no backslash. A pack with no
  name of its own is headed by the name of its folder, written as code too.
- The chat says what your agent did with a breakpoint: Set a breakpoint on "Review agent", Cleared all
  breakpoints, Jumped to the next breakpoint.
- Your agent can now work with breakpoints as you do: ask it to break at a shape, clear one or all of them, put
  them back, jump to the next one or go back to the last stop. While a recorded run is open on the page,
  breakpoints stay yours alone.
- A drawing that opens one diagram from very many shapes can be too large to run. AI factory now says so in one
  row under Will not run: it names the diagram that adds most and tells you to open it from fewer shapes or to
  make it smaller. Nothing of such a drawing is run until you do. You can still open, edit, save and export it.
- In the 3D view, when you drag a layer by its name and pull it lower than it can go, its sheet dips a little
  under the pointer and stops there. If your system is set to reduce motion, the layer stops without the dip.
- When you open a recorded run in Observe while a phase is in hand that does not have all of its shapes, the
  Observe panel says how many are missing and what to press to see the whole run.
- Shapes that you copy while a drawing is in Dark or Neon paste as you drew them: into a drawing in no look
  they come as drawn, and into a drawing in the other look they come in that look. Shapes that you paste into
  a drawing in Dark or Neon come in its look.
- With reduced motion switched on in your system and a breakpoint set, the message that Play gives in
  Observe, Simulate and Bottleneck also names the way on: Jump to the next breakpoint (Alt+J, Option+J on a
  Mac).
- A 3D model that you export (GLB) shows the text on lines at the size you set: for one line in its options,
  or for every line of the drawing in Settings, Look.
- When you move to another phase, the view now slides, or steps back where it must, so that what the phase adds
  is on the screen while it is drawn. It never zooms in, and it stays where it is when everything new is already
  in view.
- In the example "Abstract factories with phases" (File, Browse examples, Factory specs), the phase "One
  cloud" draws Kiro in its own shapes: Kiro IDE in the spec store and Kiro CLI as the coding agent.
- With the phases' window hidden, "Show phases" and the arrows that step the phases now stand in the bottom
  right corner of the drawing, not over its top. Drag them to another corner, or run the command Put "Show
  phases" in the next corner, in "More", in the menu Phases and in the list of commands; this browser keeps the
  corner.
- In the advanced UI, after you click the Observe tab, the keys stay with the drawing, as after a click on any
  other tab: Tab selects the next shape. To walk the list of work by keys, press Shift+Q, or open Observe with
  Shift+4: the list then has the keyboard and shows it.
- When an operation of your agent changes the built-in scenario and so copies it into the diagram, a movie of
  that scenario plays the copy.
- After your first edit of the scenario A working day, the list of scenarios shows it once: the copy in your
  diagram. The built-in one is listed again when you rename or delete the copy.
- An agent can now read which copies of linked diagrams the workspace keeps: superglass list --linked, or
  the tool list_diagrams with linked: true. It shows the host, the time of the download and the size of
  each copy. Only a person can forget a copy.
- In the 2D view, the plate that says the width of a selected loop is placed by the size of its words at every
  text size of Settings.
- In the 2D view, the plate that says the width of a selected loop stands just beyond the loops around its own
  where it has no room beside its square.
- The Export window says the most that the film of a movie of a run will weigh, as "up to 34 MB".
- When you stop superglass export while a running server is still making its film or picture, the server
  stops making it and starts the next export right away.
- At the end of a run, Jump to the next breakpoint (Alt+J, Option+J on a Mac) starts over and stops at the
  first breakpoint, and a message says that it started over. Where work never arrives at any breakpoint you
  set, the jump says which breakpoint will not stop the run.
- In the simple UI at the two largest text sizes, a message stays on one line. When it is too long for its place
  in the line, "Said earlier" appears beside it: press it to read the whole message.
- When you drag a shape, a handle or a slider and bring it back to where it was before you let go, Undo gets
  no step and Redo keeps its steps.
- A movie of a run stays on the Movie card when you first edit the scenario that it plays, and plays the
  scenario as you edited it.
- When your agent adds shapes to a drawing that is in Dark or Neon, the answer says in one line how many came
  in that look and how to get them back as they were made.
- When a tool of the MCP server refuses many arguments at once, such as a batch of operations that all carry a
  misspelled name, the answer says the first five and counts the rest:
  `And 45 more. Correct these and send again.`
- `superglass apply` and `superglass new --from-ops` take a list of operations, or `{ "ops": [ … ] }` with no
  other field. A file with another field is refused and the field is named; for `"dryRun"` and `"ifRevision"`
  the answer names the option of `apply` to use: `--dry-run` or `--if-revision`.
- After "Try again" has sent a message, the button leaves the earlier copy of it.
- Your agent can set the colour of the text on a connector and of the plate under it: `style.textColor` and
  `style.textBackground` of `connect`, `updateConnector` and `updateWhere` take a colour like `#3d6dff`, and
  `null` goes back to the usual colour. The outline says both.
- In Settings, on the tab Agent, the list of voices shows up to 200 voices and says how many more there are:
  type in Search voices to find any of them. A long voice name is cut and shown whole when you point at it.
- An agent that reads a movie of a run is told its stops and its length, as the Movie card says them.
  superglass export --what movie and export_diagram say at once why a film cannot be made: it is longer than
  its format holds, or nothing of the drawing runs.
- In a low window the Agent tab shows the note about the folder as one line. Press the line to read the whole
  note.
- In the 2D view, the plate that says the width of a selected loop finds room in more drawings: it is placed by
  the size it is drawn at.
- A connector gets a row Text colours under Text size, in the right bar and in its options: pick a colour for
  the text and one for the background behind it. Auto takes your colour away again. In the simple interface,
  press Look.
- Your agent sees a breakpoint as soon as you set or clear it, not only after the next change of the view.
- Your agent can now read which shapes have a breakpoint. At a stop it also reads the id of the shape where the
  run paused, and which stop it is of how many as numbers.
- At a breakpoint on a shape with a very long name, your agent still reads which stop it is of how many: the
  name is cut short with "…" and the count stays.
- In the Movie view, after you click the Movie tab, and when an undo takes a movie away while you are working
  on the drawing, the keys stay with the drawing: Tab still selects the next shape and Space still plays. When
  you open Movie from the list of commands, the keyboard is on the card and the card shows it: Enter makes or
  plays the movie, Tab goes to Add this view and Export, and Shift+Tab goes back to the scrubber under the
  drawing.
- A message that the agent could not take because it is still working comes back to the message box with
  its files and pictures, in front of anything you typed or added meanwhile.
- In the simple UI, when a message is too long for its place in the line, "Said earlier" appears beside it.
  Press it to read the whole message.
- In the simple UI, More has one row, Breakpoints, in every place of AI factory once a breakpoint is set. It
  opens a small list: Jump to the next breakpoint, Clear all breakpoints, Watch this stop and Back to the
  breakpoint. Each is there only while it can run.
- docs/api.md says how to get back an earlier state that an undo moved aside: save a copy of the file on one
  line and open the copy.
- When an undo moves a too-long earlier state aside, only such states count toward the three that are kept
  and the file gets the first free number. Each message says what happened to the state: moved, removed or
  left where it is.
- An agent that reads your view now reads the stop too: while a run is paused at a breakpoint, get_view and
  superglass view say where it paused, which breakpoint it is of how many, and what the watch window shows there.
- When your agent copies shapes to the very place of their originals, `copyShapes` says in its answer how many
  copies lie exactly on their originals. Without `position` the copies stand beside them.
- When you save a definition as a file, a part whose name the file cannot hold, such as a name with a dot, is
  left out, and the message tells you what to name it instead.
- The page that `superglass pack check <folder> --page` prints names up to 100 icons, each name once. With
  `--json`, the page is the same text that the command prints.
- A batch of operations on a drawing with no story is applied sooner.
- A picture asked with `--view 2d` and a camera is a picture of the 3D view, so its labels and layer names can
  now be asked as for any 3D picture: `--labels flat`, `--option layerNames=false`. `superglass screenshot` and
  `screenshot_diagram` turn its names to the camera unless you ask otherwise, as in every 3D picture.
  `superglass export --help` shows `--option layerNames=false`.
- A movie of a run can be exported. Press Export on the Movie card, or choose The movie in Export;
  `superglass export --what movie` and export_diagram make the same film.
- In Settings, on the tab Agent, “The agent's voice” says why no voice is offered when every voice of your
  computer shares its name with an online voice, and tells you when the voice you chose is no longer offered.
- In the Agent tab a long message and a long reason above the message box scroll in their own room, so that the
  message box and Send keep in view where the window has room for them.
- Try again stays under a message that could not be sent after you send another one. It sends the message again
  as your newest message, with its files.
- The list of Install packs from GitHub (Settings, Icon packs) shows up to six sample shapes of each pack, so
  you can see what a pack holds before you install it. Point at a sample to read its name; a screen reader
  says it too.
- The tool `get_diagram` tells your agent that the line `Settings:` of the outline says the settings of a
  drawing and that `setSettings` sets them, so it reads a setting without asking for the whole drawing.
- Kept copies of linked diagrams, in the list of commands, Ctrl+K (Cmd+K on a Mac), lists every copy of a
  linked diagram that the workspace keeps: where it came from, when, and what it weighs. Forget on a row
  removes that copy, after it asked.
- A run that you keep while a phase is in hand is named with the phase, as in Run 3 (Pilot). Find it under
  Compared with in the panel of Simulate.
- With a phase in hand, an agent that reads your view and the chat are told which phase the numbers of the run
  are of: the headline ends with the phase, as in 80 of 239 done, $3.59 each, as of “Pilot”.
- With reduced motion switched on in your system, when a run in Observe, Simulate or Bottleneck is paused at a
  breakpoint in the simple UI, the button on the line under the top bar is Jump: one press, or Alt+J (Option+J on
  a Mac), takes the run to the next breakpoint.
- A shape that you add while a drawing is in Dark or Neon comes in that look, like the shapes around it. As drawn
  gives it back in its usual colours.

## 0.5.0

- When another drawing opens while you hold a handle of the selection, carry an arrow at the edge of a diagram
  inside a shape, or drag a shape out of the left bar, that ends there too. Letting go adds nothing to the drawing
  that opened.
- On a drawing with more than 500 connectors, the card of a shape shows which way its connectors lead with
  small still arrowheads, on the drawing and in the card's small map, so that a large drawing stays smooth. On
  smaller drawings small dots move along the connectors.
- When an undo meets an earlier state that is too long to open as a drawing, it moves that state aside next to
  the other earlier states, and the message names the file. An undo that stops at an earlier state it cannot
  open says so.
- In the simple UI, once a breakpoint is set, More in Observe has Jump to the next breakpoint and Clear all
  breakpoints, each with its key. After a clear, the same row puts the breakpoints back.
- Your agent sets the text size on the shapes of a drawing: `shapeFontSize` in `setSettings`, from 6 to 200;
  `null` goes back to 15. Every text on every shape gets larger or smaller by the same share, as with Text size
  on shapes in this drawing in Settings.
- While you drag a shape, hold Alt (Option on a Mac) to copy it; let go where the drag began and no copy is
  made.
- The page that `superglass pack check <folder> --page` prints names the icons of the pack and says how to install
  it. The README.md of the example pack in `examples/packs/hello` is that page.
- Forget the copy of the linked diagram, in the list of commands, Ctrl+K (Cmd+K on a Mac), or in the menu of a
  Diagram shape, removes the copy that the workspace keeps of a linked diagram; going inside the shape then asks
  before it downloads again.
- When a file of your message is not in the chat's folder, the message comes back to the message box with its
  files and the reason above it: choose the folder the file is in, or take the file off, and send it again.
  If you typed or added something for your next message meanwhile, the message stays in the conversation:
  choose the folder the file is in and press "Try again".
- A file that you add to a message just before you change the chat's folder is looked for in the new folder.
- In the 2D view, the plate that says the width of a selected loop stands clear of the other loops and of the bars
  around the drawing where there is room.
- Choose the voice that reads the agent's answers aloud. Open Settings with Ctrl+Comma (Cmd+Comma on a Mac), go
  to Agent and open "The agent's voice": switch the reading on, search the voices of your computer, pick one
  and press Hear it. Only voices of your own computer are listed, and nothing is sent anywhere.
- AWS account is a zone among the AWS shapes. Type / and aws account, or search the Library, to put a frame round
  everything that runs in one account; your agent adds it as the concept `aws-account`.
- The definition file now also holds what a slot says differs in an environment or a kind of change (a fact of
  the slot such as scopes.environment.dev, which lists the keys that differ there), and gives each kind of change
  the level that its gates give there. To save it, open the list of commands and run "Save the definition as a
  file".
- The example pack in `examples/packs/hello` has a README.md that says what the pack is and lists its shapes. It is
  the page that `superglass pack check examples/packs/hello --page` prints.
- When another drawing opens while you are dragging on the diagram, the drag ends there. Letting go adds nothing
  to the drawing that opened and changes nothing in it.
- The API page and the skill for agents list the settings that the outline names in a table of their own: each
  row has the words of the outline and what to send to `setSettings` for them.
- The outline of a drawing says the size of its grid as `grid size 20`.
- After a run pauses at a breakpoint and you step or drag away from it, Back to the breakpoint puts the run
  at that stop again. Find it in the list of commands, Ctrl+K (Cmd+K on a Mac); in the simple UI it is also
  a row of More.
- Keep working while a drawing is in Dark or Neon: set the look again, type a colour, or change a box into a
  database. As drawn then gives you the drawing with that work, in its own colours.
- When a diagram is too large for the browser to keep and too long to save as one file, the app says how to make
  it shorter. `superglass export --format json` and `superglass scaffold` say the same of such a drawing and write
  nothing.
- On a plain diagram (Basic), the card of a shape now shows which way its connectors lead, as in AI factory: rest
  the pointer on a shape, and while its card shows, small dots move along its connectors on the drawing and in the
  card's small map, toward the shape on what comes in and away from it on what goes out. The dots rest while the
  data flow plays and return when it is paused or stopped. With reduced motion a small still arrowhead points the
  way instead.
- Paste lays a copy beside the shape you copied, where Duplicate lays it. Paste again and each copy stands on a
  free place of its own. Point at an empty place of the drawing and the copy lands there. In a crowded drawing
  a copy stands at the nearest free place of its row or column.
- With a phase in hand in Build, Story, Simulate or Observe, a run is of the drawing as of that phase: work
  starts and travels only where the phase has a shape and a connector, and the numbers count only that.
  Present (Shift+5) from these views tells the story as of the phase in hand and names the phase in its line.
- While a layer is hidden in your own window, the Export dialog says that it is not in the picture, the clip or
  the file. Export to JSON holds the whole drawing.
- In the Layers panel, a layer that you hid in your own window says hidden here. Bring back is in the options of
  its row.
- In the Movie view, Make a movie of this run films the run of your drawing with a slowly turning camera, also on a
  drawing that has no story. Press Play on the card to watch it.
- New shapes come at the text size of the drawing. After you set Text size on shapes in this drawing in
  Settings, under Look, a shape that you drop from the Library, add by typing / and its name, or that your
  agent adds has its text larger or smaller by the same share as the shapes around it. A shape that you paste
  or duplicate keeps the size it had.
- A picture from the command line, the API or an agent can be drawn without perspective with no view saved in
  the drawing: add `--option projection=orthographic`, or `"projection": "orthographic"` in the export options
  and on `screenshot_diagram`. The skill for agents and `superglass export --help` show it. It also works with
  `--view 2d` and a camera.
- In the simple UI, select an agent in Build or on a plain diagram and open More at the right of the tool line:
  Add what goes with this shape… is in the list. It opens what usually goes with the shape (Memory, Sandbox,
  Trigger, Model, Tools and more); pick a row and it is added, connected. Alt+R (Option+R on a Mac) opens the
  same list.
- In the simple UI, when a run pauses at a breakpoint the line under the top bar also says which stop it is
  and how many there are, for example Breakpoint 2 of 18. A screen reader says it too.
- Rename a shape in a drawing made from a factory folder:
  `superglass export <diagram> --what open-factory --dry-run` then says which folder or file moves and which
  files change to follow the new name.
- Drag a layer by its name to the top of the 3D view and let go to hide it in your own window, together with the
  layers above it. The card at the pointer says what letting go will hide. Nothing is saved, and the list Layers
  hidden here brings each layer back.
- At the very start of a run, Alt+J (Option+J on a Mac) now stops at a breakpoint where work is already
  waiting, as Play does there, and the next press goes on to the next breakpoint. To see it, set a breakpoint
  on a shape that has work at 0 s, such as CI pipeline in the example AI software factory, open Observe and
  press the key.
- The outline of a drawing says the settings that differ from a new drawing, such as a hidden grid, shadows or
  the speed of the data flow, so your agent reads them without the whole drawing as JSON.
- The API page, the skill for agents and the description of the tool `get_diagram` say which field to send
  for each look that the outline names: outline colour is `stroke`, text size is `fontSize`.
- The light on a loop under the pointer goes out when you switch to another window or when a menu or a dialog
  opens over it.
- Save tells you when a drawing is too long to be saved as one file, and what to do. The drawing stays open and
  no file is written. Export to JSON says the same.
- At a paused breakpoint with the watch window open, the card of a shape that you rest the pointer on stands clear
  of the window: under it, or in the next corner of the diagram.
- In the simple UI, select a shape in Observe, Story, Simulate, Bottleneck, Phases or Movie and Set a breakpoint
  stands beside More at the right of the tool line; Alt+P (Option+P on a Mac) does the same. Press it and the run
  pauses when work arrives at that shape; press it again to clear the breakpoint. In Build and on a plain diagram
  it is a row of More.
- Go on to the next breakpoint is now called Jump to the next breakpoint: in the list of commands, in the menu
  Factory under Breakpoints and on the sheet Keyboard shortcuts. It puts the run at the next breakpoint without
  playing, and its key stays Alt+J (Option+J on a Mac). In the list of commands (Ctrl+K, Cmd+K on a Mac) jump,
  leap and next breakpoint find it, and so does the name it had.
- The definition file now also holds what a drawing says beyond its slots: its standing checks (a shape with
  the fact check) and the binding-change gate. To save it, open the list of commands and run "Save the
  definition as a file".
- In the simple UI, a screen reader says where a run paused at a breakpoint and which piece of work arrived
  there, for example Paused at Review agent: pull request 10. It says so at every breakpoint, also after Alt+J
  (Option+J on a Mac) takes the run to the next one, and when the data flow of a plain diagram pauses at a
  breakpoint.
- A picture that you drop on the Agent tab and that is not in the chat's folder is added to your message as a
  picture, like one you paste.
- A file that you drop on the Agent tab and that is not in the chat's folder now waits above the message box. Press
  Choose its folder, choose the folder the file is in, and it is added to your message.
- A loop lights up when the pointer rests on its line, and the shape it starts from shows a dashed ring while
  you point at the loop or have it selected.
- With the Connector tool (C), hold Ctrl (Cmd on a Mac) and drag from one shape to another to make a loop
  between them. Without the key the same drag connects the two shapes.
- While you drag a layer by its name in the 3D view, a small card beside the pointer names the layer and says how
  far it is raised. A layer that a raised layer beneath it holds up says which layer it rests on.
- Larger text and Smaller text change the text on a selected connector as well as the name of a shape: press
  Ctrl+Shift+Period or Ctrl+Shift+Comma (Shift+Cmd+Period or Shift+Cmd+Comma on a Mac). The connector keeps that
  size as its own, and its options give it the size of the drawing again.
- Docker Sandboxes and Ollama have shapes of their own. Type "/" and the name to add one; in the Library,
  Docker Sandboxes stands in Tools and Ollama in Models. The example "One station, filled two ways" (File,
  Browse examples, Factory specs) draws both with these shapes in its phase "On a laptop". The pictures are
  our own drawings, not logos.
- Your agent reads how a drawing looks in its outline: the outline, the text and the opacity of a shape, the
  colour, the width and the number of bend points of a connector, and the colour of a layer and of a loop,
  wherever one was set.
- In a PowerPoint export, a name that stands under or beside its shape keeps the lines it has in the drawing. In
  SVG, PDF and PowerPoint exports, a long word of up to 60 letters in such a name or in the label of a connector
  stays in one piece, and in SVG and PDF exports also in the title of a zone.
- Put a loop back to its plain shape: select the loop, press Ctrl+K (Cmd+K on a Mac), type plain shape and
  choose Put the loop back to its plain shape. The right-click menu of a loop has the same row. One Undo takes
  it back.
- In the examples "A release, rolled out in steps" and "From one server to two regions" (File, Browse
  examples), each load balancer is now the Load balancer shape of the Network pack.
- Change a fact of a shape in a drawing made from a factory folder:
  `superglass export <diagram> --what open-factory --dry-run` then says which files of the folder would change,
  and by how many values.
- In the simple UI, the line at the top left of Observe, Simulate and Bottleneck says how a run stands once you
  play or step it: playing, paused or at the end, with what Space does next. In Story, the line at the foot says
  that Space pauses while the story plays.
- In Story, a step can change how a shape looks from that step on. Go to a step, select one shape and, in the
  Story tab under Shapes that look different at this step, type a name or pick a fill colour; As drawn puts the
  shape back. The drawing itself stays as you drew it.
- What your agent reads about your view says a long name by its first 48 letters, in quotation marks. An agent
  that hides layers is told in one sentence which layers you hid yourself: twelve by name, then how many more.
- Arrange the shapes and Arrange this layer leave the drawing as it is, and say what to do, where the
  arrangement would put a shape outside the drawing or make a zone too large.
- A batch of operations that would make a drawing too long for its file is refused and changes nothing. The
  message says how long the drawing would be, how long a drawing may be, and what to do.
- Hide a layer in your own window without changing the drawing: take the layer in hand and press Alt+Shift+U
  (Option+Shift+U on a Mac), or choose Hide here in the menu of the layer. Nothing is saved, and the list Layers
  hidden here brings the layer back; so do Bring back in that menu and Show everything. Escape leaves a layer
  that you hid yourself. The layer comes back by itself when the stage goes to another diagram: into the diagram
  inside a shape or out of it (by Escape too), or to another drawing. With the drawing open in one window, an
  agent that shows the layer again is told that you had hidden it.
- In the simple UI, the line at the top left of Story and of Phases says how a run stands once you play or step
  it: playing, paused or at the end. In Phases it also says what Space does next.
- Make a whole drawing dark or neon: press Ctrl+K (Cmd+K on a Mac), type neon and choose Drawing look: Dark, Neon
  or As drawn, or choose it in Settings on the tab Look. One Undo takes it back, and a saved drawing remembers
  its look. Agents set it with `setSettings` and `"palette"`.
  A line, text or connector colour of your own becomes automatic under Dark or Neon. The message says how many.
  As drawn brings them back, also after you save and open the drawing again.
- A story can change how a shape looks as it is told. Ask your agent to give a step a new name or fill colour
  for a shape: in Story the shape wears it from that step to the end, or until a later step changes it or puts
  it back. Everywhere else the drawing is as you drew it. For a script: `looks` on a step of `setScenario`.
- In the 2D view, select a loop and drag a small square beside it: towards the middle makes the loop thinner,
  away from it rounder, up to a full circle. Double-click a square to give the loop its plain width again. A
  side that passes a shape has no square.
- In the simple UI, Shift+P (Back to the start) also takes the play bar off the drawing in Build. Press Play or
  Space, or step, and it is back. While the bar is away, a message says when E sends a piece of work or 8
  follows one.
- In the simple UI, the line at the top left of Basic says how the data flow stands while you play it: playing or
  paused, each with what Space does next. Shift+P stops and resets it.
- In the icon set Icon tiles, four shapes of the pack Network show signs drawn for them: a box with lights on
  Modem, one line that parts into three on Load balancer, a globe on Internet and waves over a box on Access
  point.
- When you show another phase in the Basic interface, or in Build, Story, Simulate or Observe, the drawing moves
  just far enough to keep every shape of that phase clear of the window Phases. A view that you placed yourself
  stays where it is.
- With a later phase shown, Change shape changes a shape from that phase on: earlier phases keep it as it was.
  Undo turns it back.
- When Tidy the connectors is refused because a connector's end stands elsewhere under a later phase, the
  message names the earliest phase to show.
- The app can read the agent's answers aloud. Open the list of commands with Ctrl+K (Cmd+K on a Mac) and run
  "Read the agent's answers aloud": each answer is read by a voice of your own computer, and nothing is sent
  anywhere. A long answer is read as its first two sentences and "The rest is in the chat." To silence it,
  press Quiet on the sign, or say "quiet" or "stop" while the microphone is on.
- In the simple UI, the line at the top left of Build says how a run stands while you play it: playing, paused or
  at the end, each with what Space does next. Shift+P goes back to the start.
- New built-in pack, Network, with eight shapes (Router, Switch, Firewall, Load balancer, Server, Access point,
  Modem and Internet) and three zones (Site, Rack and VLAN). Type "/" and a name, or open the Library. To put
  the pack on the left bar, tick it in the Library's list On the left bar. The shapes are our own drawings.
- Drag files from your computer onto the Agent tab to add them to your next message. A dashed frame shows where
  to let go, and each file that is in the chat's folder stands above the message box, the same as with "Add files
  to the message".
- An agent or a script can arrange shapes in a grid: the operation `layout` takes `strategy`, and with `"grid"`
  it sets the shapes out in rows and columns of equal cells, in the order of the drawing. It suits what no
  connector orders, such as an inventory or the shapes of a pack. An arrangement keeps a group of shapes
  together: the shapes of a group that it arranges move as one and keep their arrangement, in the app too.
- Your agent can bring back one layer that it hid and leave the others hidden: ask it in the chat, or run
  `superglass view <diagram> show <layer>`.
- The lock file takes image-size 2.3.0 in place of 1.2.1, the package that pptxgenjs asks for and never loads.
  That closes the advisories GHSA-5p2g-fcmc-qvqq and GHSA-w3rx-r6r6-pgpr for a copy built from this repository
  and for a release file. A copy installed with npm still gets the older package beside pptxgenjs, where
  nothing loads it, until pptxgenjs asks for a newer one.
- While a later phase draws a connector without the bend points you made, they stay safe: Remove all bend
  points is not offered for it, Tidy the connectors and Arrange the shapes say which phase to show, and the
  status line says why the selected line shows none. Show the earlier phase and they are drawn again.
- A picture from the command line, the API or an agent can leave out the layer names of a drawing whose sheets
  are hidden: add `--option layerNames=false`, or `"layerNames": false` in the export options and on
  `screenshot_diagram`. The picture then closes in on the shapes.
- An example with phases that you open from File, Browse examples in the Basic interface now stays in Basic. It
  opens on its first phase, with the window Phases at the top of the drawing.
- With a later phase shown, drag a shape or move it with the arrow keys and it moves from that phase on: earlier
  phases keep it where it was. Undo takes the move back.
- A layout of a large, crowded drawing (from about a hundred shapes with two hundred connectors) answers sooner:
  it arranges the shapes, chooses sides for as many connectors as a fixed amount of work allows, and a warning
  says how many it did not look at. Set a side yourself with `updateConnector` `fromSide` / `toSide` where one
  needs it. A layout whose choosing of sides stays under that amount looks at every connector.
- A connector that you bent by hand takes the route that the app works out while a phase is shown in which the
  shape at one of its ends stands at another place, on the stage and in the pictures of that phase. Your bend
  points are kept and are drawn again in every phase in which the shape stands where it starts; a pull on such
  a line there bends nothing and the app says which phase to show.
- Raise layer, Alt+Shift+] (Option+Shift+] on a Mac), spreads the layers apart first where they lie together
  (Spread 0), and Undo brings them together again and lets the layer down. While the layers lie together the
  status line and the stage do not list a layer as raised; it stands raised again when you spread the layers
  apart.
- Drag a layer by its name in the 3D view to raise it: the layer follows the pointer together with the layers
  above it and comes down no lower than its place in the drawing. Press Esc while you drag to put it back. Where
  the layers lie together (Spread 0) the drag spreads them apart first, and Undo brings them together again
  and lets the layer down.
- Files such as `server.key.pub`, `cert.pem.sha256` or `plan.tfvars.md` can be added to a message in the Agent
  tab and read by `superglass draw-from`. In the Agent tab the note that asked for the folder of a message goes
  away once Try again sends it.
- The list of what goes with an agent has a new row, Identity. Select an agent, press Alt+R (Option+R on a Mac)
  and choose Identity: the shape is added under the agent and connected to it.
- A drawing file can say where a shape stands from a later phase on: add "position" with an x and a z to an entry
  of the shape's "later". With that phase shown the shape, its name, its frame and its lines are drawn there, in
  2D, in 3D and in the SVG of that phase.
- The card of a shape is now headed by the shape's own name, with its kind in small letters under it where the
  two differ. A plain box, ellipse or other basic outline shows its name alone.
- `superglass open` and the tool `open_in_browser` open no second browser tab for a diagram that is already a
  tab in the open app: they say that it is there, and a click on its tab shows it.
- In a PowerPoint, PDF or SVG export, a connector between two shapes that stand one over the other on different
  layers is drawn as a short line at the upper shape, ending at the name of the other shape's layer.
- In the 3D view and inside another zone, the edge round the letters of a small zone title that sits in its zone
  now has the colour of the zone's floor as it is drawn there: over the sheet of its layer or over the zone
  around it. A title that sits outside its zone keeps the colour of the canvas.
- In the Agent tab a message you sent shows the names of the files it went with. While the app looks for the
  files you added, press Esc or the x beside the line to stop.
- A Diagram shape that links to a web address now checks for changes by itself: when you go inside it,
  Superglass asks the host whether the diagram has changed, once a day at the most, and tells you if it has.
  A changed diagram is kept beside your copy until you update it. The question before the download says
  so. To switch it on or off for an address, choose Check the linked diagram when I go inside in the
  shape's menu or in the list of commands: press Ctrl+K (Cmd+K on a Mac) and type its name.
- A drawing made with `superglass new --from-open-factory <folder>` keeps the files of the folder.
  `superglass export <diagram> --what open-factory --dry-run` lists them. A folder in which a file looks like it
  holds a secret is not drawn: the answer names the file and the line.
- File, Browse examples has a new tab, "Cloud", with a first example: "From one server to two regions" shows a
  bike share's booking site inside a cloud account, a region, a virtual network and its subnets, in three
  phases. Press Next phase to go from one server to a load balancer with two servers, and on to a second region.
- In AI factory, a new Inbox offers a person beside it: one click adds Human in the loop at the inbox's side,
  connected, and the inbox hands its work to that person. For an inbox that is already on the diagram, select it
  and press Alt+R (Option+R on a Mac). An inbox that already hands its work to another shape is not offered one.
- Make the same size now leaves a group as it is when its shapes cannot get as small as the first shape you
  selected, and says so. With a group and one other shape selected, the Arrange menu now says why Space evenly is
  greyed: select three shapes or more, or ungroup.
- `superglass check` and `check_diagram` now say when a loop has no room beside another loop or cannot be seen. A
  loop that an agent or another tab adds, changes or removes is counted among the changes by others, and Go to
  the next flag picks it.
- Table is drawn as a grid of rows and columns in the icon sets Notation and Schematic. In AI factory, a line that
  calls a Table offers Reads and Writes first, as a line that calls a Database does.
- In a PowerPoint or PDF export of a diagram that fits on one slide, the slide of each layer now shows its shapes
  at the same place and size as the slide of the whole diagram. Copied onto one slide, the layers line up, so a
  deck can build the diagram up layer by layer.
- When an agent makes a diagram while Superglass is open, the answer now says that the open app adds the
  diagram as a tab and that a click on that tab shows it, in place of "Not opened yet".
- While a layer is hidden in your window and a layer is raised, the list Layers hidden here ends with Put all
  layers back: one press brings the hidden layers back and puts the raised ones back. With a layer raised, the
  3D view is where you left it when you come back from the flat view.
- A zone's title no longer has a dark band behind it when it is drawn small: the edge round its letters is now the
  colour of the zone's floor, on the stage and in pictures.
- On a plain diagram (Basic), rest the pointer on a shape and its card appears in the nearest corner, as in AI
  factory: its name, its kind, one sentence about it and a small map of the shapes it connects to. Press a
  neighbour in the map to go there.
- In the 2D view, when you drag a dot with Ctrl (Cmd on a Mac) held onto another shape to make a loop, rest
  there for a moment: the shapes that the loop would run over move aside, so you see the result before you let
  go. Let go to keep it; move on or press Esc and they are back. Hold Alt (Option on a Mac) as you let go to
  make the loop and move nothing. One Undo takes back the loop and the moves.
- In the Agent tab you can add files to a message: open the chat menu and choose Add files to the message, or press
  Ctrl+K (Cmd+K on a Mac) and type add files. Choose files in the folder the agent works in. Each one stands above
  the message box until you send, and the agent is told where it is.
- A new shape, Table, is in the Architecture pack: one table of a database. Press `/` and type table, or open the
  Library and look under Architecture. In the bike share examples under "C4", open Rentals database: its five
  tables are now Table shapes and follow the icon set you choose.
- A shape that is another shape from a later phase on stays that through a copy and through a change of the
  phases. Copy it while that phase is shown (Duplicate, Paste, a drag with Alt held, or Option on a Mac) and the
  copy is the shape you see; change "Comes in with", move a phase or remove one and every phase that stays is
  drawn as it was, and where removing a phase takes a change of shape with it the question says so before you
  press.
- Align and Space evenly now move a selected group as one: select a group together with other shapes and the
  group keeps its arrangement. Make the same size makes a group larger or smaller as a whole.
- A drawing's file can say how wide a loop is: `wide` on a loop, from just above 0 for a thin loop to 1 for a full
  circle. Agents set it with `wide` in `addLoop` and `updateLoop`.
- Arrange the shapes in the app now puts each shape straight over the shape it connects to on the next layer, also
  when the shapes of that layer are connected to each other, where that leaves no more to fix by hand. It is the
  arrangement that `layout` gives an agent, for a whole drawing and for the shapes you select.
- An agent can arrange just some shapes with the command and the tool it already uses:
  `superglass layout <diagram> --shapes "Orders,Payments"` and `shapes` in the tool `layout_diagram`. Those shapes
  are arranged among themselves and nothing else moves. `layout_diagram` also takes `spacing`, the two gaps.
- While a layer is raised in the 3D view and none is hidden, the top right of the drawing says so, for example
  2 layers raised, with the button Put them back. Press it to put every layer back where the drawing has it.
  Put all layers back is in the list of commands too: press Ctrl+K (Cmd+K on a Mac) and type its name. From
  there it also brings back the layers that are hidden in your window.
- In a folder you set for the chat, the agent is now told not to read a large file whole, such as an HTML page
  with fonts or pictures written into it: it is told to search the file for what you ask and to read it in
  parts.
- In the Basic interface, the Flow menu now has Phases: add phases to a drawing there, or show, hide and move the
  window Phases. In the simple UI the same rows are under More.
- In Settings, on the Look tab, the two text sizes of a drawing now open when you press the heading Text sizes in
  this drawing, and the three choices for the 3D view when you press the heading In the 3D view, so the whole tab
  shows without scrolling.
- In AI factory, with reduced motion, the drawing now shows which way a shape's connectors carry work too: rest
  the pointer on a shape, and while its card shows, a small still arrowhead on each of those connectors points
  the way the work goes, in the flat view and in the 3D view.
- When an agent makes a diagram while Superglass is open, a tab for it appears among your open diagrams. Your view
  stays where it is: click the tab to see the diagram.
- In Settings, on the Mouse tab, the two choices for the card of a shape now open when you press the heading
  Card of a shape, so the whole tab shows without scrolling.
- With a run on the stage, the legend inside a shape's diagram lists a sign for waiting work once that diagram
  has shown it. Back in the diagram above, it lists the signs that were shown there.
- Select a whole group and drag a corner of its frame to make all its shapes larger or smaller together. Hold Alt
  (Option on a Mac) to resize from the centre.
- Connect the selected shape to a shape that is already on the drawing without leaving the keyboard: press / and
  type its name, go down to its row under On this drawing, and press Alt+Enter (Option+Return on a Mac). Enter
  (Return on a Mac) still goes to that shape.
- A shape can be another shape from a later phase on: a drawing file says so with `later` on the shape. Press
  that phase in the window Phases and the stage draws the later shape, as the SVG, the PDF and the slides of
  that phase do. To resize such a shape, show an earlier phase.
- An agent or a script can arrange just some shapes of a drawing: the operation `layout` takes `shapes`, a list
  of ids or labels. Those shapes are arranged among themselves and set down clear of the rest; nothing else
  moves.
- An agent that reads a story back now also reads, under each step, the shapes the step brings onto the stage,
  the beginning of its notes and its camera: in the outline and in the text of a scenario.
- In the 3D view the name of each layer turns and tilts with the view as you move a drawing, so it faces you
  from every side and height. With Spread at 0 the names stand one under the other at the corner.
- With a C4 shape selected, Put in offers System boundary and Deployment node before Boundary and Tenant. In AI
  factory, select the shapes and press Alt+I (Option+I on a Mac).
- `superglass --help` now says in its first lines that an agent drives Superglass by the command line, the MCP
  server or the skill, and how to set one up: `superglass start` finds your agents and offers to set them up, or
  do it by hand with `superglass skill install`, `superglass mcp --config` and `superglass connect-agent`. The
  command prints the same help when you type nothing after its name.
- Right-click a tab of an open diagram and choose Duplicate tab to open a copy of that diagram in a new tab.
  The copy is a diagram of its own, named after the first with copy at its end; a copy of a workspace diagram
  is saved in the workspace as a new file.
- You can set the size of the text on shapes for a whole drawing: in Settings, under Look. 15 is the usual size;
  type 20 and every name, title and note grows by a third. If a number would make some text too small or too
  large to keep its proportions, the drawing stays as it is and a message suggests a nearer number.
- A loop can carry two texts: double-click its arch or the dashed line under it in the 3D view, or either half of
  its line in the 2D view, and type. Agents set them with `outLabel` and `backLabel` in `addLoop` and `updateLoop`.
  A saved SVG, PDF or deck shows both. In the 2D view and in a saved file each text stands just before the
  arrowhead of its trip, or beside it on a short loop, so you still see which way the trip runs.
- A diagram in the workspace keeps saving when a save gets no answer: Superglass stops waiting after eight seconds
  and tries again three seconds later, with your latest changes, until a save goes through.
- An agent can group shapes and ungroup them: the operations `groupShapes` and `ungroupShapes`, by
  `superglass apply` and the tool `apply_ops`. The outline says which group a shape is in.
- Phases now show in the Basic interface too. A drawing with phases has the window Phases at the top: press a
  phase to see the drawing as of it. To add phases there, press Ctrl+K (Cmd+K on a Mac) and choose Add phases to
  this drawing.
- When a whole group is selected, Properties is titled Group of 3 shapes, and in Basic the status bar reads:
  Group of 3 shapes. Drag to move it. Drag a corner to resize it. Align, Space evenly and Make the same size
  leave a whole group as it is: ungroup first to line up its shapes.
- Layout keeps a shape straight above or below the shape it connects to on the next layer when it has that
  place to itself. Shapes that share a place stand side by side and move aside together.
- Raise a layer in the 3D view to look under it: with a layer active, Alt+Shift+] (Option+Shift+] on a Mac)
  moves it up together with the layers above it, and Alt+Shift+[ (Option+Shift+[ on a Mac) lets it down again.
  It only changes how you look at the drawing: nothing is saved, Undo does not count it, and a reload puts
  every layer back. Both are in the list of commands as Raise layer and Let layer down.
- The chat and `superglass describe` do not work in a folder of the system: `/etc`, `/usr`, `/bin`, `/sbin`,
  `/lib` and `/boot` with everything in them, and `/var`, `/opt` and `/srv` themselves. A project inside `/opt`,
  `/srv` or `/var` is taken like any other folder.
- You can arrange one layer and leave the rest of a drawing where it is. Click a shape on the layer, right-click
  the empty stage and choose Auto arrange, then Arrange this layer left to right (or top to bottom). Its shapes
  line up with the shapes they connect to on other layers. In the advanced UI the same two rows are in the menu
  Arrange, under Arrange the shapes. Both are also in the list of commands: press Ctrl+K (Cmd+K on a Mac).
- The prompt and the commands of Connect your own agent and of Live events now work for a diagram whose file
  name has a space in it: its id is written as one word of each command.
- `layout` now puts each shape straight over the shape it connects to on the next layer, also when the shapes
  of that layer are connected to each other, where that leaves no line running through a shape. A chain of up
  to twelve steps that shapes of another layer connect to stays in one row, in "Arrange the shapes" of the app
  too, so they line up with its steps; the drawing is wider, and the app shows it smaller to fit. A longer
  chain, and a long chain by itself, still fold into rows.
- Your agent can now see the packs you installed: ask it which packs you have, or what is in one. At a terminal,
  `superglass catalogue --packs` lists them under Your packs and `superglass catalogue --pack <id>` prints the
  page of one.
- A line that you copy and paste keeps its text size. In Settings, Look, Reset to defaults leaves the text size of
  the lines of your drawing as it is: type 13 there for the usual size. For agents: when a label larger than 13
  lies on a shape, the check also names the property that makes the text smaller, and it names five shapes under a
  label and counts the rest.
- You can copy the shapes you selected as an image. Select one shape or several and press Ctrl+Alt+Shift+C
  (Option+Shift+Cmd+C on a Mac), or right-click one of them and choose More, then Copy selection as image. The
  picture has the selected shapes and the lines between them on a clear background, ready to paste into a slide, a
  mail or a chat. It works in the simple UI and in the advanced UI.
- A pack that you installed is now a section of the Library, under Your packs, when the Library groups shapes
  by pack: drag its shapes onto the drawing from there. A click on the card New pack installed opens the
  Library at that pack.
- After a layout, an agent is told which connectors went back to automatic sides: the answer lists them in
  `sidesReset`, and a dry run says it before anything moves.
- `superglass pack install` takes a whole repository, such as
  `superglass pack install royosherove/superglass-extra-shapes`: it lists every pack in it, and you type y for
  all or the numbers of the ones you want. In Settings, Icon packs, the dialog that installs from an address
  takes a repository too.
- In the 3D view, a layer that you bring back from the list Layers hidden here now glides in from the top, and
  the view backs off just far enough to show it. When the layer already fits, the view stays where it is.
- In the 3D view, a click on a layer's name takes that layer in hand where a connector's line runs across the
  name too.
- In the 3D view, each layer sheet is now as large as the shapes on that layer need, not as large as the whole
  drawing. To make all sheets the same size again, open Settings, Look, and choose The whole drawing under In 3D,
  a layer sheet fits.
- A PowerPoint export can use the font of your deck: add `--option fontFace=Calibri` to `superglass export`, or
  `"fontFace": "Calibri"` to the options of `export_diagram`.
- After you reload the page, or go on with a chat from History, the chat says again which folder the agent works
  in, above your next message.
- At `superglass start`, the list now has a number for the tools (MCP) of Claude Code too. Type it, or `y`,
  and start runs `claude mcp add --scope user` for you and says how it went.
- When one batch draws more than five connectors from agents to people or channels and Superglass reads each as
  a call, the answer explains the call in full for the first five and in one short line for each of the rest.
- You can hide the arch or the dashed line of one loop. Right-click the loop and choose Hide the arch or Hide the
  shadow; choose it again to show it. Agents set it with `updateLoop`.
- The skill for agents now gives one command for a picture that fits a slide, and says how to make pictures that
  line up, how to try a change for one export on a copy of the file, and how to build a deck step by step.
- The `LOCAL.md` that a running app gives an agent now says when a command finds the app by itself, with no
  `--server`. It names `SUPERGLASS_SERVER` for an app at another address, and `npm link`, after which
  `superglass status` works in any folder.
- The skill for agents now says how to export a deck with the diagram alone
  (`--no-per-layer --no-include-inside`), what the slides of a deck hold, and shows an example of `updateWhere`.
- When an agent makes a diagram, the answer of `create_diagram` and of `superglass new` now says that the
  diagram is not open yet and what opens it: `open_in_browser` or `superglass open`.
- An agent that sends `updateWhere` with a field named `where` is now told which fields to use: `shapes` or
  `connectors` for the rule, `set` for the change, and `everywhere` for every diagram.
- The card of a shape now appears in the corner of the diagram nearest to the shape, so it no longer covers the
  shape. To have it beside the shape instead, open Settings, Mouse, Card of a shape.
- While presenting, Esc inside the diagram of a shape now goes back out to the diagram around it, one level for
  each press; press it again on the top diagram to end the presentation. On the whole screen this needs a browser
  that lets a page keep Esc, such as Chrome or Edge (hold Esc there to leave the whole screen); in other browsers
  Esc on the whole screen ends the presentation.
- On a drawing with phases, the window "Phases" now also stands in Build, Story, Simulate and Observe, where
  phases showed in the view "Phases" alone before. Press a phase there to see the drawing as of it; what you
  draw or delete there belongs to that phase.
- Shapes of one layer can be grouped. Select them and press Ctrl+G (Cmd+G on a Mac): from then on a click on
  one of them selects them all, and they move together. Ctrl+Shift+G (Shift+Cmd+G on a Mac) makes them separate
  shapes again. Wrap, which had these keys, is in the menu View, on a right click and in the list of commands; it
  has no key now.
- You can set the size of the text on lines: for one line in its options, under Look, and for every line of a
  drawing in Settings, under Look. Agents set it with `style.fontSize` on a connector and `connectorFontSize` in
  `setSettings`.
- In the view Phases, Play runs the phase you are looking at. Pick a phase and press Space: work moves only
  through the shapes and connectors of that phase. Pick another phase while it plays and it goes on with that
  one.
- A new shape, Identity, says who an agent is to the tools and services it calls. Press `/` and type identity,
  or open the Library and look under Access and safety. Connect an agent to it to show which identity the
  agent acts as.
- On a drawing with phases, with a later phase shown, Paste always adds a new shape that comes in with that
  phase, and the earlier phases stay as they were. Cut then works as Delete does: a shape that an earlier phase
  has too is gone from the phase shown and stays in the earlier ones, and Undo puts it back.
- In the simple UI, a bar of tools now appears over a shape or a connector when you select it, as in the
  advanced UI. Press Esc to let go of the selection and the bar goes too.
- The toolbar over a selected connector has a new button, Arrow at both ends. One click puts an arrowhead on
  both ends of the line; click it again to take the one at the start away.
- Double-click a tab of an open diagram to rename the diagram where it stands: type the new name and press
  Enter, or press Esc to keep the old one.
- In Basic, when data flows from eight or more starting points, the small list above the play bar ends with a
  line such as and 2 more. Click it to see them all. The list stays whole in every drawing until you click
  Show fewer.
- `superglass start --ask` shows the whole list of agents again, with a number at everything that can be set up,
  also at what you said no to. After a no, `start` names that one command.
- Exported SVG, PDF and PowerPoint files now keep the name of a rotated shape level, where the 2D view shows it:
  on the shape, in the corner of a zone or under the shape.
- A story can start the work again at another shape, so a walk through a drawing part by part needs no extra
  connector. Where a step of one hop cannot happen because the work is elsewhere, the list "To fix" of the
  Build view offers "Start the work again at" that shape. Agents set `"startsAgain": true` on a step of one hop.
- With a drawing open in two windows, `superglass view` and the agent now answer with the window that did what
  you asked: the slide that turned, the presentation that started.
- An agent that removes a shape, or turns it into a zone, is now told which loop no longer passes through it.
- A shape that a loop passes through now stays in the loop when you move it to another layer, and a loop can
  pass through shapes on any layer. In the 3D view the arch comes down on the shape on its own layer.
- `superglass open` and the agent tool `open_in_browser` open no second browser tab for a diagram that a tab
  already has open: they give the address and say that it is already open. `superglass doctor` shows how many
  browser tabs have a diagram open.
- In a copy installed from npm, when a newer version of Superglass is out a small card at the top right of the
  drawing, under the view cube in the 3D view, says so, with the command to run and a button that copies it.
  For a copy that npm put into one project it also says to run the command in that project's folder. Close it
  and it stays away until the next version.
- With Superglass open in many browser tabs, the Agent tab no longer says that the local server is not running
  while it is. It says Waiting for Superglass and asks you to close the tabs you do not need, and the chat comes
  back by itself, with nothing to press.
- You can move the start or the end of a loop to another shape. Click the loop, then drag the round handle at
  either end onto the shape, in the 2D or the 3D view. Undo puts it back.
- The name of a rotated shape stays level and easy to read, in the 2D view and in 3D. The shape turns; its name
  stays where you expect it, on the shape or under it.
- At a terminal, `superglass start` now shows one list of the coding agents it finds (Claude Code, Codex CLI,
  Kiro CLI), each with its Superglass skill and tools (MCP) and what a yes would write and where. Type `y` and
  Enter to set up everything with a number, or type the numbers you want; what you leave out is not offered again.
- A loop can now run to a zone or start from one. Hold Ctrl (Cmd on a Mac) and drag a dot of a shape onto a zone,
  or select the two and choose Add a loop. The loop meets the zone at its frame, in the 2D and the 3D view.
- `superglass update --dry-run` asks npm's registry as `--check` does, then shows how this copy of Superglass
  was installed, the exact npm command that updates it to the newest release (on Windows its words, one on each
  line), the folder that command writes and whether you may write there. It installs nothing.
- Ask the agent for a presentation that you walk through yourself: it starts one in AI factory or in Basic, turns
  the slide when you ask (next, back, first or a number) and can tell you which slide is up. On the command line:
  `superglass view <diagram> present`.

## 0.4.0

- Zoom to fit (the key 1), the view a drawing opens in and a picture fitted to the drawing now take in every
  loop whole.
- An agent can copy shapes. Ask the agent in the chat for three more like this, or for the same shapes on
  another layer or in the diagram inside a shape: the copies come with the connectors between them, and one
  Undo takes them back. For agents that use the MCP server or the command line it is the new operation
  `copyShapes`.
- An agent and `superglass apply` can now make a loop that passes more shapes than its two ends: `addLoop` and
  `updateLoop` take `out` and `back`, the shapes on the trip out and on the trip back, and the outline lists
  them. The diagram draws the loop through those shapes.
- The agent in the chat now works by one set of instructions, the one written for the chat, and its tools are
  described for the chat too. Ask it for a small change: it makes the change and says so in one line.
- In Basic, when you show only some colours of the data flow, shapes now flash only for the dots you can see,
  and the arrowheads on loops stand still. To keep the loops moving, add the line Loops in the small list above
  the play bar with Shift+click or Ctrl+click (Cmd+click on a Mac).
- In the 3D view, the arch of a loop that passes through more shapes now comes down on each of them and rises
  again, so the loop is seen to go through every one. Play runs over each of these arches, and a click on any of
  them picks the loop.
- In the 3D view the names of the layers stay readable as you turn a drawing. Looked down on, each name lies
  along the edge of its layer nearest you and reads left to right from every side; from the side or from below
  the names stand up and face you, as the names of shapes do.
- When an agent or a script connects an agent to a person or a channel and Superglass reads the connector as a
  call, the answer now says so, says why, and names the field that makes it a hand-off. A story step that
  cannot happen because of such a connector names the connector.
- Drag a connector from a shape onto a zone to connect the two. Over a shape inside the zone, the connector still
  goes to that shape. The end of a connector can be dragged onto a zone too.
- For scripts: the list of agents (`GET /api/agent/harnesses`) now says for each agent whether a message that
  names a folder starts it in that folder: `inFolder`, true or false.
- On Windows, a chat no longer takes your AppData folder, or a folder inside it, as its folder: it asks for a
  project folder outside AppData.
- When Superglass is started from inside an agent session (a terminal that Claude Code opened, a task that it
  ran), the agent in the chat is no longer handed the variables by which that session marks itself. Everything
  else that you set for your agent still reaches it.
- The agent in the chat is told the real path of the folder it works in, letter for letter, also when the
  folder's name holds two spaces or ends in one. A link, a `~` and dots in the field Folder are told as the
  folder they lead to. On macOS and Linux the agent's program finds the folder it is started in in `PWD`.
- Installed with npm, Superglass now looks for a newer release about a minute after it starts and then at most
  once a day. It asks `registry.npmjs.org` for the newest version number and sends nothing about you or your
  drawings. To switch it off, add `--no-update-check` to `superglass start`. To read what it found, open
  `/api/update` on the address of your app.
- At `superglass start`, a no to the Superglass skill is kept for that one agent, and the other agents are
  still offered it.
- An agent can now play, pause and stop the data flow in Basic and show only the data that some shapes send, as
  you do by clicking a row of the colour legend, the small list above the play bar:
  `superglass view <diagram> flow play --only <shape>` on the command line, or the tool set_view over MCP.
- The catalogue that an agent reads now shows which concepts are drawn as zones: the overview of `get_catalogue`
  says `(zone)` after their ids. Adding such a concept with no `kind` answers that it was drawn as a zone and that
  `kind` draws a plain shape.
- In Basic, the first-load card about agents no longer covers the top of the drawing.
- The card of a named agent keeps room for your own explanation: where the card is full, as at a large text size, its
  two sentences about the product are shortened first, and More shows everything.
- In the view Phases, many long phase names no longer run over the end of their row at a large text size: the row
  shows one name with its place, and the arrows step through the phases.
- In the simple UI, the list that "Shape…" opens now keeps room for at least three names above the cloud
  services. In a very low window the cloud services scroll with the names instead. The row AWS services now
  ends in three dots, like other rows that open something: it opens the list of AWS services.
- When a scenario cannot happen on a drawing, superglass run and the run_scenario tool now put the names of shapes
  in quotation marks. On a drawing marked as a picture they say when a run was not kept.
- Typing cloud cdn in the list of commands, in the Library or in a search of the catalogue now leads to Google Cloud
  CDN.
- A loop can pass through more shapes than the two it runs between. Where a drawing lists such a shape, the 2D
  view draws the loop through it, and in 3D so does the dashed line on the floor. Move the shape and the loop
  follows; Play runs through it without a stop.
- Rotate a shape and its connectors stay where they were: each line still arrives from the same side, at the
  same place. Rotate with the round knob at the corner of a selected shape, or with Shift+R and Alt+Shift+R
  (Option+Shift+R on a Mac). A drawing saved before opens with its connectors on the sides where they stood.
- Two connectors between the same two shapes that are put at the very same places now stand side by side, each
  in a lane of its own, so both are seen.
- Ask the agent in the chat for phases and it makes phases. It now says at the end of every turn what it did or
  what it could not do, and reads back what it built. For agents that use the MCP server, the description of
  `apply_ops` is 2,048 characters at the most and no tool's is over 4,096: `get_catalogue` answers the fields of
  one operation.
- An agent can now make phases. The operations `setPhase` and `removePhase` add, rename, reorder and remove the
  phases of a drawing, and `phase` and `until` on a shape or a connector say which phase it comes in with and which
  it is gone from. They work through the API, `superglass apply` and the MCP tool `apply_ops`, and the outline of a
  drawing with no phases says how to add one.
- `superglass update --check` says whether a newer version of Superglass is out and gives the command that updates
  your copy. It asks npm's registry, only when you type it. To switch it off, set `SUPERGLASS_NO_UPDATE_CHECK=1`.
  SECURITY.md says what is sent.
- When an agent hides a layer in your window, a small list named Layers hidden here now stands at the top right of
  the drawing. Click a layer in it to bring that layer back; Show everything still brings back all of them.
- At a terminal, `superglass start` now also offers to add the Superglass tools (MCP) for Kiro CLI and Codex CLI.
  It shows the file and what the entry runs, and writes only what you pick. For Claude Code it shows the
  command to run.
- When the agent in the chat ends a turn without an answer, the chat now says so under its steps: how many steps the
  agent took, how many did not work and whether anything was changed. Where nothing was changed, press Try again to
  send your message once more.
- Close tab now has a key: Alt+Shift+W (Option+Shift+W on a Mac). New tab is Ctrl+Alt+T (Option+Cmd+T on a
  Mac). Your browser keeps Ctrl+T, Ctrl+N and Ctrl+W (Cmd+T, Cmd+N and Cmd+W on a Mac) for its own tabs.
- Pin a tab from its right-click menu: it moves to the left, gets narrow and has no cross, and Close other tabs
  and Close tabs to the right leave it open. A pinned tab is still pinned after you reload the page.
- Right-click a tab of an open diagram for a menu: New tab, Close, Close other tabs and Close tabs to the right.
  With the keyboard on the tabs, Alt+Shift+Enter (Option+Shift+Enter on a Mac) opens the same menu. Closing
  several tabs asks nothing and loses nothing: one message says where their changes are kept.
- A text that you add to a drawing that you see whole now lands at a size you can read. Press Text under the
  drawing in the simple UI, or the T key in either UI, click where you want it and type: the words stay as
  large as they were while you typed. Larger text and Smaller text change its size.
- When an agent hides a layer on your screen (`superglass view <diagram> hide <layer>`), a connector from a shape you
  still see to a shape on that layer now stays: it leaves its shape and fades out in the air toward the hidden layer,
  so you can tell that the shape is joined to something. What you had selected on that layer is no longer selected.
- On a drawing marked "A picture, not a factory", superglass run and the run_scenario tool work out no run and
  print no time or cost: one line says why. Ask for a story with --part lead. In the app, Step over and Step into
  say the same line as Next step.
- In Basic, while data flows from several starting points, click a line of the small list above the play bar to see
  only the dots of that colour. Click it again, or Show all, to see every colour. Hold a line to look for a moment,
  and use Shift+click or Ctrl+click (Cmd+click on a Mac) to pick several.
- `superglass version --json` now also says `installed`: how this copy came to your computer (release, source,
  global, local, npx or other). In a copy installed with npm, `superglass start` and `superglass doctor` print
  each line to copy as it is typed there: `npx superglass stop` in the folder where Superglass is installed,
  `superglass stop` after a global install.
- The first interface is now called the advanced UI; it was the classic UI. The button at the foot of the window
  that switches says what a press does: Change to simple UI, and Change to advanced UI to go back. The old names
  typed into the list of commands still find both.
- When an operation names a shape that is not in the catalogue, the shapes it suggests now list a general shape
  before a named product (for `claude` it now suggests `claude-code`, not `claude-duet`), and a name that names one
  cloud maker (it begins with AWS, or holds Azure, Google or Cloudflare) is suggested only shapes of that maker or
  of none.
- `superglass version --json` now also says `package`: the name under which the release workflow publishes
  Superglass to npm, `@inceptionstack/superglass`. `name` is still the command.
- In Basic, when you press Play in a diagram inside a shape, data that comes in from outside now keeps the colours
  it has in the diagram above, and the small list above the play bar says where each colour comes from. To see it,
  open A bike share in three levels (File, Browse examples, C4), press Play, then open Bike share and, inside it,
  Dock events with Ctrl+Enter (Cmd+Enter on a Mac).
- In the simple UI, the list that "Shape…" opens now shows the cloud services at the foot of its names:
  under the words Cloud services, AWS and then Cloudflare, Azure and Google Cloud, each with its count
  of shapes.
  The other names scroll above them. In this list and in the Library these rows now read Cloudflare, Azure and
  Google Cloud.
  In the Library, grouped by category, the list of sections now fades at its edge where more names follow, as
  it does by pack.
- In the 3D view, the arch of a loop is now its way out and the dashed line on the floor is its way back, so
  Play runs out over the arch and comes back along the floor. To have it the other way round, as it was, open
  Settings, Look, and choose The way back under In 3D, the arch of a loop is.
- The version of Superglass now stands under its name at the top of the window, in small grey figures. It is the
  number that `superglass version` prints.
- Install packs from GitHub in the app: open Settings with Ctrl+Comma (Cmd+Comma on a Mac), go to Icon packs and
  press "Install from an address…". Paste the address of a folder of packs, press Look, tick the packs you want
  in the list and press Install. A card "New pack installed" shows them.
- Superglass keeps a look setting that it does not know when it opens and saves a drawing: a short text of one
  line, free of marks that no person sees, a number or true or false, under a name of letters and digits that
  begins with a letter, on the style of a shape or of a connector, on a connector, on a layer or in the drawing's
  settings. From this version on, a drawing that a newer Superglass wrote in the same file format comes back with
  the value of each such setting, written after the settings that this version knows, in the order of their
  names. When the command line shows such a drawing, checks it, applies operations to it or makes a starter
  repository from it, it names what it kept in one line, the first 50 names and a count of the rest (with
  `--json`: in the list `keptProperties`): `Kept 2 properties this copy does not know: animate, glow.`
- `superglass skill install --target codex` now installs the skill in `~/.agents/skills/superglass`, the folder
  where Codex CLI reads your skills. A copy in `~/.codex/skills` stays as it is; the command says that you can
  delete it.
- At a terminal, `superglass start` now offers to install the Superglass skill for the coding agents it finds
  on your computer: Claude Code, Codex CLI or Kiro CLI. It shows what it
  would write and where, and writes only what you pick. If you say no, it does not ask again
  for that agent. `--connect` installs it without a question, at a terminal and without one, and
  `--no-connect` skips the offer. Every start also says in one line that an agent drives Superglass by the
  command line, the MCP server or the skill, with the command that connects yours.
- When you hold Ctrl (Cmd on a Mac) and drag a dot of a shape over empty space to make a loop, an outline in the
  colour of the loop now shows the shape that letting go will add, and where. It works in the 2D and in the 3D view.
- In the view "Phases", the window of the phases is now as wide as the names of its phases need, up to the width
  of the stage, so each name stands whole where there is room. Open "Abstract factories with phases" (File,
  Browse examples, "Factory specs") to see its four names whole.
- In AI factory, on a drawing marked "A picture, not a factory", the step keys and the other run commands start no
  run in Build or Phases and say why in one line; its stories still play in Story. Its factory text lists the shapes
  and connectors with only the numbers that were set.
- With `--json`, `superglass pack install` now lists under `originNotKept` the packs that it installed without
  keeping where they came from. `POST /api/pack-install` answers the same list.
- The Agent tab now starts with how to connect your own agent: one row for the skill and one for the MCP
  server, each with a button that copies its command or its entry. The first time the app opens, a short card
  says that an agent can use Superglass by the command line, the MCP server and a skill.
- `export_diagram` of the MCP server writes an export only where nothing or a plain file stands at the name of its
  file. Where a pipe, a device or a socket stands there, it refuses at once and says to give a path with another
  name.
- Undo reads an earlier state of a diagram only from a plain file in `.history`. A link, a folder or anything else
  under such a name is left as it is and is not counted: undo goes back to the newest state that is a plain file,
  or says that there is nothing to undo.
- `superglass export --out` and `superglass screenshot --out`, and `export_diagram` of the MCP server with a
  `path`, write no export of any kind where the name of the file is a link: nothing is written, the command exits
  with 4, and the answer says to give the path of the real file.
- New built-in pack, Google Cloud services, with twelve shapes: Cloud Run, Cloud Run functions, Kubernetes Engine, Compute Engine,
  Cloud Storage, Cloud SQL, Firestore, BigQuery, Pub/Sub, Cloud Load Balancing, Cloud CDN and Cloud DNS. Type "/"
  and a name such as Google Cloud Run, or open the Library: the pack stands at the foot of the list of sections,
  under AWS, after Azure services. To put the pack on the left bar, tick it in the Library's list On the left bar.
  The shapes are our own drawings.
- A pack of shapes for a garden plot, `garden` in
  [superglass-extra-shapes](https://github.com/royosherove/superglass-extra-shapes): garden beds, a greenhouse,
  paths, crops, flowers, bulbs, trees, shrubs, herb pots, compost, a water butt and a pond. Make a phase for each
  season, then say for each plant the season it comes in with and the one it is gone from. To install it, run
  `superglass pack install royosherove/superglass-extra-shapes/garden`.
- Rest the pointer on OpenClaw, Claude Duet or another of the nine named agents on a drawing: its card says in two
  sentences what the product is and links to its maker's page, which opens in a new tab. With the keyboard, select
  the shape and run "What is this shape?" from the list of commands, Ctrl+K (Cmd+K on a Mac).
- The example "Abstract factories with phases" (File, Browse examples, Factory specs) now has four phases. After
  "As services", Next phase shows "One cloud", where eight slots take a service of one large cloud and two keep
  the product they had, and then "On your machines", where all ten take software that a team can run itself.
- `superglass pack list` now says where a pack came from when you installed it from a GitHub address: the
  repository, the folder, the commit and the day. With `--json` the same is in the pack's `from`.
- In the example "A bike share in three levels" under "C4", the containers inside Bike share now stand on two
  layers: the rider's app, the workshop page and the dock on "On devices", over the gateway, the queue, the two
  services and the database on "In the cloud". Open Bike share and press 3 for the 3D view to see the two
  sheets.
- In the bike share examples under "C4", open the queue Dock events to see its messages: Bike taken, Bike
  returned and Dock fault are now drawn as Event or queue message from the Triggers pack, each with its C4
  words. Choose another icon set and they follow it.
- In the Library, Cloudflare services and Azure services now stand at the foot of the list of sections, right under
  AWS, each with its count of shapes. A typed word lists their matches there too, after those of AWS.
- Switching between the 2D and the 3D view (the keys 2 and 3) now moves the loops with the view: the way out of
  a loop rises from the floor into its arch, and its way back fades into the dashed line on the floor. Back in 2D
  the arch comes down again. If your system is set to reduce motion, the loops change at once.
- While Play runs, the small arrowheads go round a short loop sooner and faster than round a long one, in the 2D
  view and in the 3D view: a short loop answers sooner. To see it, open "One change, five loops" from File, Browse
  examples and press Space.
- A name of a diagram in the workspace under which a folder or a device stands, or a file of more than 300 MB, is
  listed with one sentence that says so, at once, and the other diagrams are listed beside it.
- With no `path`, `export_diagram` of the MCP server refuses an export of any kind, not only Markdown, where
  `exports` in the workspace folder, or the file that it would write there, is a link.
- `export_diagram` of the MCP server refuses a Markdown export with no `path` where `exports` in the workspace
  folder, or the file that it would write there, is a link, and says to give a path.
- Earlier states of a diagram are kept only in a real `.history` folder. Where `.history`, or a diagram's folder in
  it, is a link, a save keeps no earlier state, undo says that there is nothing to undo, and deleting a diagram
  removes its file and nothing else.
- New built-in pack, Azure services, with twelve shapes: App Service, Functions, Kubernetes Service, Container Apps,
  Blob Storage, SQL Database, Cosmos DB, Service Bus, Front Door, Load Balancer, API Management and Key Vault. Type
  "/" and a name such as Azure Functions, or open the Library by pack. To put the pack on the left bar, tick it in
  the Library's list On the left bar. The shapes are our own drawings.
- In the 3D view, the dashed line on the floor of a loop is now a curve beside its arch: the arch laid on its
  side. It lies where the 2D view draws the way back of the loop, so Play comes back along the same curve in both
  views after it went out over the arch. The curve wears the colour of its arch, a little quieter. To see it, open
  "One change, five loops" from File, Browse examples and switch to 3D.
- The microphone now goes on by itself after the list of commands: open the list with Ctrl+K (Cmd+K on a Mac) or /
  while the app is listening, and it listens again when the list closes, unless the row you chose opens a dialog or
  the browser would ask you again for the microphone. Then, and after any other dialog, press the microphone to go on.
- In AI factory, a drawing marked "A picture, not a factory" shows under a shape only the numbers that were set on
  that shape. The usual numbers for its kind of shape (how long it takes, how many at once, how often it starts) stay
  off the drawing, when the pointer rests on a shape in Build and under "Shapes show: Numbers" in every view.
- The server and `superglass export` now stop an SVG or PowerPoint export when drawing the pictures of its shapes made
  of parts takes more than 15 seconds of work, and say what to export instead. Exporting in the app has no such limit.
- The tab "Factory specs" (File, Browse examples) has a fourth example: "A handbook team's page line" is a second
  factory folder in the Open Factory Spec, drawn as `superglass new --from-open-factory` draws one: five stages, two
  gates, four workers, a scorer and a benchmark.
- `superglass pack install` takes several folders of one repository in one line, such as
  `superglass pack install royosherove/superglass-extra-shapes/uml royosherove/superglass-extra-shapes/bpmn`, and
  still downloads the repository once. A dry run of an address now ends with how to install the commit it
  showed: a line to copy, or after `--dir`, `--only` or `--server` the addresses to put into your own line. The
  list also says how many files each pack writes.
- The Agents pack has four more shapes for named products: Claude Duet, Grok Bot, Meta Muse and OpenAI dots.
  Press `/` and type a name, or open the Library and look under Agents. The pack's page
  (builtin/agents/README.md) says what each one is and where its maker's page is. The pictures are our own
  drawings, not the makers' logos.
- `superglass catalogue --search` and the `search` of the `get_catalogue` tool now list a general shape before a named
  product when both match the words equally well: `--search openc` lists `opencode` first, then `openclaw`. Type a
  product's own name, such as `openclaw` or `datadog`, and it comes first.
- Cloudflare services has twelve more shapes: Containers, Agents, Vectorize, Hyperdrive, Images, Stream, Access,
  Gateway, DDoS Protection, Argo Smart Routing, WAN and Network Interconnect. Type "/" and a name such as Cloudflare
  Access, or open the Library by pack.
- The tab "Loop engineering" (File, Browse examples) has a fifth example: "What production sends back" opens in 3D,
  with the steps that build a change on one layer and production on the layer under it. Five loops run between the
  two: a rollout answers within minutes, a request from users can take weeks.
- In AI factory, on a drawing marked "A picture, not a factory", Build and Phases show nothing of a run: the list
  "To fix" names the Story view where it offered "Try it", and when you come back from Story the drawing is at rest
  again. Its stories play in Story, and a story you paused is still at its stop when you return.
- When Play begins, the small arrowheads on loops that start at the same shape leave it one after another, in the
  2D view and in the 3D view. In the 3D view an arrowhead that runs towards you or away from you stays slim, so
  you can see which way it points.
- `superglass pack install` now takes a GitHub address too: `superglass pack install royosherove/superglass-extra-shapes/uml`
  downloads that repository once, shows the pack in that folder and asks before it installs it. Only that folder
  is installed, and git is not needed.
- The tab "Loop engineering" (File, Browse examples) has a fourth example: "Which changes wait for a person" shows a
  reviewer agent that answers every pull request within minutes, and a rule that sends a low-risk change straight on
  to the merge queue and any other change to a person, which can take hours.
- When a dialog opens while the app is listening, the microphone pauses and the sign says why. Close the dialog and
  press the microphone to go on.
- In AI factory, on a drawing marked "A picture, not a factory", Space moves the loops and starts no run: no piece
  of work, no time and no cost come onto the drawing in Build or Phases. A picture with no loop says so in one line
  and names the Story view, where its stories play.
- The server and `superglass export` now refuse an SVG or PowerPoint export of a drawing whose shapes made of parts
  need more than 500 different pictures, and say what to export instead. Exporting in the app has no such limit.
- In Basic, the colours that starting shapes give their dots now suit the canvas: on a dark canvas they are lighter
  and stand out, and two starting shapes get two colours that are easy to tell apart, also for people who do not tell
  red from green.
- While Play runs, the small arrowheads that travel along loops stay large enough to see when you zoom out, in the
  2D view and in the 3D view.
- The tab "Factory specs" (File, Browse examples) has a third example: "A help desk's ticket line" is a factory
  folder in the Open Factory Spec, drawn as `superglass new --from-open-factory` draws one: stages, a gate,
  workers and what starts the work.
- The tab "Loop engineering" (File, Browse examples) has a third example: "Who fixes a failed run" shows in two
  phases who answers a failed run: first the author of the change, which can take hours, then a fixer agent,
  within minutes.
- When Superglass downloads a linked diagram from the web, it names itself `superglass` to the host in the User-Agent
  header.
- Five named products have shapes of their own in Agents: OpenClaw, NVIDIA NemoClaw, NanoClaw,
  Hermes Agent and Instinct. Type "/" and the name to add one. The page of the pack
  (builtin/agents/README.md) says what each is and gives the address of its maker's page. Their pictures
  are our own drawings, not logos.
- New built-in pack, Cloudflare services, with twelve shapes: Workers, Pages, R2, D1, KV, Durable Objects, Queues,
  DNS, CDN, Load Balancing, WAF and Tunnel. Type "/" and a name such as Cloudflare Workers, or open the Library by
  pack. To put the pack on the left bar, tick it in the Library's list On the left bar. The shapes are our own
  drawings; Cloudflare gives no icons for diagrams.
- In the 3D view too, hold Ctrl (Cmd on a Mac) and drag one of a shape's dots to make a loop. Let go on another shape,
  on the same layer or on another, and the loop runs between the two; let go on empty space and a new shape like the
  first appears there with the loop to it.
- In Basic, when data starts at two or more shapes, the dots from each starting shape now have their own
  colour and keep it all the way, so you can see where data came from when you press Play. There is nothing
  to set up, and older diagrams get it too. A connector that has a packet colour of its own still shows that
  colour. To pick a colour yourself, select the shape and choose One colour all the way under What leaves
  here looks like.
- The tab "Loop engineering" (File, Browse examples) has a second example: "The inner loop" shows the checks
  a coding agent runs in its own session, each on a loop that answers within seconds, beside the slower
  loops out to CI and to a person.
- In every icon set, Claude Platform is drawn like Claude Code in other colours, so you can tell the two apart at a
  glance. Choose a set in the Library under Icon set.
- In the example "A bike share in three levels" under "C4", open Bike share to see its containers: the rider's
  app, the workshop page, the gateway, the queue, the two services and the database are now drawn with the
  picture of their kind from the Architecture pack, each with its C4 words. Choose another icon set and they
  follow it.
- A drawing made with `superglass new --from-open-factory` shows the stages in one row from left to right,
  what starts the work above them, and the workers and the factory below.
- In the 3D view, a loop is drawn as its arch and the thin dashed line on the floor beside it. An arrowhead at
  each end shows which way it runs, and a click on the arch or on the dashed line picks the loop.
- The microphone beside Send in the agent chat is now there on a plain diagram (Basic) too, not only in AI
  factory, so the simple UI shows it without a switch to AI factory. "Talk to the agent" and "How the app
  hears…" are in the list of commands and in the Agent menu there as well.
- "How the app hears" now starts with one script to copy that gets, builds and starts Whisper on your own Mac
  or Linux computer. Under it is a prompt that you can give to a coding agent on your computer instead; on
  Windows, use the prompt. Find "How the app hears" in the list of commands.
- Space now plays and pauses, where P did: the data flow in Basic and the scenario in AI factory, also while
  presenting. Holding Space no longer pans the view: drag on empty space, or take the Hand tool with H.
- The server and `superglass export` now stop an SVG or PowerPoint export whose pages take more than 15
  seconds of work to lay out, and say what to export instead. Exporting in the app has no such limit.
- The AWS shapes now include AWS Continuum, as its six parts: Continuum for code vulnerabilities, Continuum for
  penetration testing, Continuum for software supply chain, Continuum for agents, Continuum for threats and
  Continuum web app. Press `/` and type continuum, or open AWS services and look under Security & Identity. AWS
  Security Agent is now named AWS Continuum for penetration testing: you still find it by its old name, and a
  drawing that holds it opens unchanged.
- In the view "Phases", in the flat view, a message stands just above the bars at the foot of the stage, under
  the drawing. Open an example with phases, such as "A release, rolled out in steps", and press Next phase: the
  new shapes are in sight at once.
- In the 3D view, the arch of a loop stands straight up from its layer, however far apart its two shapes are,
  with its dashed line on the floor beside it.
- File, Browse examples has a new tab, "Factory specs", right after "AI factories". The two examples of the
  Abstract bindings pack, "One station, filled two ways" and "Abstract factories with phases", moved there
  from "AI factories".
- When an agent or another window changes a workspace diagram while you are on another tab, you see what
  changed when you go back to it: the changed shapes wear red flags and the red count at the top says how many.
- In the 2D view, hold Ctrl (Cmd on a Mac), drag one of a shape's dots and let go on empty space: a new shape
  like the first one appears there with a loop to it, ready for you to type its name, and one Undo takes both
  away. Without the key, the same drop still opens the list of shapes and joins the one you choose with a
  connector.
- Play now moves the small arrowheads along loops in the 3D view too: out over the arch and back along the
  floor beside it. A diagram that has loops and no connectors plays in both views.
- When you install a pack with `superglass pack install` while the app is open, go back to the app: a card says
  New pack installed and shows the name of the pack in a small box of its own. Click it to see the pack in My
  shapes. When several packs are new, the card says how many and a click shows the first. The card goes after
  10 seconds.
- Six named services have shapes of their own: GitHub Issues, Notion, E2B, Claude Platform, Octopus Deploy and
  Datadog. Type "/" and the name to add one; in the Library each stands with its kind (Work and code, Context,
  Tools, Models, CI/CD). The pictures of named services are our own drawings, not logos.
- File, Browse examples has a new tab, "Loop engineering", with a first example: "One change, five loops"
  shows a change on its way to production and the five loops that can send it back to the coding agent. Press
  Play in the 2D view to watch small arrowheads travel round each loop.
- In the C4 model pack a person is now light violet, a database green, a message queue orange and a deployment
  node grey-blue, so the kinds of shape in a C4 diagram are easy to tell apart. Open the examples "A bike share
  in three levels" and "Where a bike share runs" under C4 to see it. Shapes in drawings you saved keep their
  colour.
- In AI factory, the dots that show which way a shape's connectors carry work now move on the drawing too:
  rest the pointer on a shape, and while its card shows, small dots in each connector's colour move along its
  connectors, toward the shape on what comes in and away from it on what goes out, in the flat view and in the
  3D view. A connector that carries no data stays still, and the dots are gone while a run plays or a step
  moves. With reduced motion the drawing stays still and the card shows the way.
- In the example "A release, rolled out in steps" under "Operations", the servers of the new version and the
  lines to and from them are green, so you can tell old from new as you step through the phases.
- `superglass new --from-open-factory <folder> --dry-run` now says what version 0.1 of the Open Factory Spec
  refuses in the keys of the folder's files, a line each with the file and the key: a key that the spec does
  not know, a key that is missing, a version other than 0.1. Nothing is written.
- In the 3D view, what lies under a layer sheet that is partly solid is drawn smooth and fades evenly with the
  sheet: shapes, zones, names and connector labels together. Try the Sheets slider in the Layers panel.
- With Appears set to After going to an item, the marker on what is selected also appears when you go to a
  thing to fix in Build, press a shape's name in a table in Observe, or close the diagram inside a shape.
- In the 2D view, a loop between two shapes on different layers that lie over each other is drawn round both
  shapes. Drag one shape off the other and the loop follows until it runs between the two.
- In "What it needs", a need that is an amount is a number with its unit beside it: type the number and pick
  the unit, such as 15 and minutes. The definition file writes it as 15 min.
- When you go to another tab while changes by an agent or another window are still flagged in a diagram, its
  tab shows how many: a red number after its name. Go back to that tab to see them.
- In the example "A bike share in layers" under "C4", the rider, the mechanic, the payment provider and the map
  service each open a diagram, as they do in "A bike share in three levels".
- The example "A factory before its products" (File, Browse examples, Factory specs) is now named "Abstract
  factories with phases". In its second phase, GitHub, GitHub Actions, Claude Code and OpenRouter are drawn
  with their own shapes, in the icon set of the drawing; the other six products stay on name plates. In "One
  station, filled two ways", Claude Code and OpenCode are drawn with their shapes too.
- Press / or Ctrl+K (Cmd+K on a Mac) and type: when the list finds more than three shapes inside other
  shapes, pick the last row under "Inside shapes", such as "All 7…", to list them all in the same list.
- Settings, Ctrl+Comma (Cmd+Comma on a Mac), now shows the gestures that move the view. Under Mouse, point at
  Pan the view, Rotate the 3D view or Select with a box, or go to it with Tab: a small picture plays that
  gesture with the button and the key that you chose.
- `superglass example list` lists the examples that come with the app, `superglass example show <name>` says
  what one holds, and `superglass example copy <name>` puts a copy of one into your workspace as a new diagram.
  A copy gets a new name when a diagram of that name is already there.
- The server now says when a drawing is too large for it to export as SVG or PowerPoint: more than 50,000
  shapes, connectors and loops across its pages. Exporting in the app has no such limit.
- Show only one kind of shape in one step: `superglass view <diagram> show-only --family Agents` shows the
  agents and hides everything else. Agents get the same from the MCP tool `show_only` with `where`, by
  `concept`, `kind`, `family` or `does`.
- A pack of shapes for a restaurant kitchen, `kitchen` in
  [superglass-extra-shapes](https://github.com/royosherove/superglass-extra-shapes): order tickets, a prep board, a
  stove, an oven, a grill, the pass and tables. A kitchen drawn with it runs in AI factory, and the run says where
  work waits. To install it, run `git clone https://github.com/royosherove/superglass-extra-shapes.git`, then
  `superglass pack install ./superglass-extra-shapes/kitchen`.
- In AI factory, a new LLM gateway offers a model and a new Tool gateway offers tools, beside the shape: one
  click adds it, connected. For a shape that is already on the diagram, select it and press Alt+R (Option+R on
  a Mac); for an Approval gate that list adds its inbox.
- In the 3D view too, select two shapes and add a loop between them: right-click either one and choose "Add a
  loop", or press Alt+Shift+L (Option+Shift+L on a Mac). Click a loop there, on its arch or on its line on the
  floor, to pick it; Backspace or Delete removes it.
- Insert > My shapes lists each of your packs by its name alone, whether you copied its folder into `packs/` or
  installed it with `superglass pack install`. The words "copied by hand" after the name are gone.
- Zoomed out, the title of a zone that opens a diagram stays clear of the mark in the zone's corner: a long
  line breaks before the mark, in the flat view and in 3D. Try the example Where a bike share runs.
- In the 3D view, each loop has a thin dashed line on the floor beside its arch. A loop between two layers also
  has a thin dashed line from the end of that line up or down to the shape it reaches. When you zoom out in
  the 3D view, the lines of loops stay thicker than before, so they are easier to see.
- The marker on what is selected can appear only after you go to an item: in Settings, under Look, set Appears
  to After going to an item. It then appears when Go to, Go back, Go forward or a key that selects the next
  shape took you there, not at every click.
- The red flag on a changed shape now looks for a free place: it keeps clear of the red count of changes, of
  names and of a breakpoint's sign wherever there is room on its shape. Its pole is red, so it shows on a dark
  canvas too.
- In AI factory, the card of a shape shows which way its connectors carry work: rest the pointer on a shape,
  and a small dot in each connector's colour moves along the short line beside a neighbour, toward the shape
  under "Comes in" and away from it under "Goes out". A call moves the way it asks; a line that the card calls
  "uses", "used by" or "relation" stays still, because it carries no data. The dots keep moving while you
  point at a neighbour in the card, and they are gone while a run plays. With reduced motion a small still
  arrowhead shows the way instead.
- Save a factory that you drew with the pack "Abstract bindings" as a definition file: open the list of
  commands and run "Save the definition as a file". The file says what each slot needs and names no product;
  a message says what it left out.
- A shape's readable name (the name drawn larger where it would be too small to read) no longer lies over a
  text or a sticky note next to the shape. It takes another side of its shape, or stays away where it has no
  room.
- When an agent or another window changes a shape, a big red flag stands on that shape, in the 2D and the 3D
  view. Click the shape to take its flag away, or press "Clear flags" on the red count above the drawing to
  take them all away.
- `superglass new --from-open-factory <folder>` draws a factory folder written in the Open Factory Spec: its
  stages, gates, workers, automations, runners and scorers become shapes of the pack "Open Factory Spec" on
  layers, joined by lines. Nothing in the folder is run.
- When an agent cannot answer yet, Settings (Agent, Connections) shows the commands that are left to run in a
  terminal, each with a button that copies it: for Claude Code and Codex CLI the one that installs it and the
  one that signs you in; for Kiro CLI, once it is installed, the one that signs you in. Then press "Look again".
- To stop your agent from the diagram, press the "Agent at work" sign at the bottom right, then "Stop the
  agent". In the simple UI that sign now shows for your own agent too, and the line above the diagram no
  longer says "Agent at work".
- The marker on what is selected has one more choice in Settings, under Look: set Pulses to Always and it keeps
  pulsing while it shows.
- In the 3D view, the small 3D model next to a shape glides to the side with more room when you zoom in. When
  you have zoomed back out, it glides back to the side where it first stood.
- Agents can add, change and remove loops: `addLoop`, `updateLoop` and `removeLoop` are operations of the API,
  of `superglass apply` and of the MCP tool `apply_ops`, so you can ask the agent in the chat for a loop between
  two shapes. The outline lists a loop under the shape it starts from.
- In the example "Where a bike share runs" under "C4", the rider's phone, the mechanic's laptop, the dock in the
  street and the load balancer each open a diagram of what is inside them.
- Exported SVG, PDF and PowerPoint files now show loops as the 2D view draws them, with their colours and
  arrowheads. The preview in the Export dialog shows them too.
- In the 2D view, select two shapes (click one, hold Shift and click the other) and right-click either of them:
  the menu has "Add a loop", which makes a loop from the first shape to the second. Alt+Shift+L (Option+Shift+L
  on a Mac) does the same.
- The 3D view draws loops: the way out rises over the floor of its shape's layer as an arch. A longer loop
  rises higher.
- In the 2D view, a loop can run between two shapes on different layers.
- `superglass pack list` lists the packs installed in a workspace, and `superglass pack remove <id>` takes
  one out. A removed pack is moved to `packs/.removed/`, never deleted: install it again from there to bring
  it back.
- The example "Abstract factories with phases" (File, Browse examples, Factory specs) now has phases. It opens
  on its design with no product named; "Next phase" puts a real product under each of its ten slots. The card
  of a product says that it is a product.
- A pack of shapes for BPMN, `bpmn` in
  [superglass-extra-shapes](https://github.com/royosherove/superglass-extra-shapes): events, tasks, gateways, pools,
  lanes and data. A process drawn with it runs in AI factory: a start event sends work, a task takes time and a
  gateway splits the flow. To install it, run `git clone https://github.com/royosherove/superglass-extra-shapes.git`,
  then `superglass pack install ./superglass-extra-shapes/bpmn`.
- The C4 external system box is a darker grey (#667085), so the words on it are easier to read. Boxes in
  drawings you saved keep their colour.
- In the 2D view, Play also plays a diagram that has loops and no connectors: the small arrowheads travel
  round each loop until you pause or stop.
- In the 2D view, hold Ctrl (Cmd on a Mac) and drag one of a shape's dots to another shape to make a loop
  between them. A loop that would overlap another is not made, and the status bar says why.
- In the 3D view, the small 3D model next to a shape stays and keeps turning while you zoom in or out.
  Zoom in with the pointer on the model to see it larger. Panning or turning the view still takes it away.
- In the 2D view, add a loop from the list of commands: select two shapes and run "Add a loop", or select one
  shape and choose the other by its name. The new loop is picked, so Backspace or Delete removes it, and Undo
  takes it away.
- On Windows and Linux, the status bar keeps its text size buttons and the key of the command list at the
  largest text size while a shape is selected. The hint for a selected shape is a little shorter to make room.
- In the 2D view, click the line of a loop to pick it. Backspace or Delete removes the loop and keeps both its
  shapes, and Undo brings it back. Escape lets it go.
- `superglass pack install` installs a pack only if every file is the same as when it showed the pack.
  What was typed before its question is shown is not taken as the answer.
- In the simple UI, a hint names the Enter key as your keyboard does: Enter on Windows and Linux, Return on a
  Mac. The legend under "What leaves a record" says Enter on every keyboard.
- In the 3D view, the card beside the pointer no longer covers the small 3D model next to a shape, so you can
  always move the pointer onto the model. Where the card has no room beside the model, it stays away until the
  model has gone.
- While the data flow or a run plays, small arrowheads travel round each loop in the 2D view and show which
  way it runs. They carry no work: a run does not read a loop. With reduced motion they stay away.
- The packs of extra shapes are in a repository of their own and not in this one:
  [superglass-extra-shapes](https://github.com/royosherove/superglass-extra-shapes). Its README says how to install a
  pack and how to make your own, each pack has a README, and the new pack `starter` is a small one to copy. After
  `git clone`, `superglass pack check superglass-extra-shapes` checks them all.
- In the 3D view, the small 3D model of the diagram inside a shape pops up into place and then turns slowly.
  With the pointer on it, the model grows to twice its size, or as large as the stage has room for.
- In the 3D view, the card beside the pointer no longer shows the small flat picture of the diagram inside a
  shape, because the small 3D model next to the shape shows that diagram; the card's row still names the
  diagram and opens it with a click. While you present or a run plays no model comes, so the card keeps the
  picture.
- Layer names stay in the 3D view when you hide the layer sheets with Alt+U (Option+U on a Mac). A picture of
  a drawing with hidden sheets now shows the layer names too. To hide the names on the stage and in the
  pictures you make in the app, open Settings, Look, and switch off Layer names when sheets are hidden.
  Pictures from the server or the command line always show them.
- New: `superglass pack install <folder>` installs the packs of a folder of this computer into `packs/` of
  the workspace. It shows each pack first and writes nothing until you type y. Options: `--dry-run`, `--yes`,
  `--only`, `--replace`, `--json`. A pack that is replaced is moved to `packs/.removed/`, never deleted.

## 0.3.0

Packs of shapes for a cloud, for entity relationship diagrams and for UML, a blueprint of the Open Factory
Spec that runs as a factory, a sign that shows what an agent is doing, a command that checks a pack, and
five fixes that close a way in for a file, a web page or an address that someone else wrote.

- Breaking: `superglass export` and `superglass screenshot` without `--out` no longer overwrite a file. If
  the name is taken, the command writes nothing, says so and exits with 4. What to do: name the file
  yourself with `--out <file>`.
- Breaking: a command that finds the running app by the note `start` left in the workspace follows the note
  only to an address of this computer. What to do: for an app on another computer, name it with `--server`.
- Breaking: saved files and the server use the new name inside. A saved diagram begins
  `"format": "superglass"`, `/api/health` answers
  `"name": "superglass"`, and the headers are `X-Superglass-Client`, `X-Superglass-Revision` and
  `X-Superglass-Renderer`. Nothing you have stops
  working, and Superglass 0.1.0 and 0.2.0 open the new files. What to do: a script of your own that looks
  for `"name": "arch3d"` in the health answer, or for `"format": "arch3d"` in a file, should look for the
  new word as well.
- Breaking: a pack in a folder named like a Windows device (`aux`, `con`), a pack named Superglass, and a
  folder that brings no shape and no picture are no longer taken as packs. What to do: the list of packs
  says why; rename the folder or the pack.

### Security

- Where a server names the file of `superglass export` or `superglass screenshot`, a folder in that name is
  dropped, so the file stays in the current folder. A name that does not end with the format's extension,
  holds an invisible or control character, or ends with a space or a dot is refused.
- The command line follows the note in a workspace only to this computer. Before, a note that someone else
  put into a workspace could send your command to another computer. The note is read only where it is a
  small file of its own; a link is passed over.
- `superglass export` without `--out` and `export_diagram` of the MCP server do not write a Markdown file
  under a name that agent programs read as their instructions, such as `CLAUDE.md` or `AGENTS.md`. The MCP
  server also refuses a folder whose name begins with a dot, and a path through a link.
- The API refuses a picture, a script or a frame that a web page not served from this computer loads from
  it, as it already refused that page's calls.
- On Windows, a command that opens the app opens the browser only for an address without `|`, `<`, `>`, `^`
  or `"`. Any other address is printed for you to open yourself.

### Added

- The pack "Cloud": seven zones for where a system runs, from "Cloud account" and "Region" down to "Public
  subnet", "Private subnet" and "Security group". Find them in the Library under the pack's name or after
  `/` by name. Tick the pack under "Show on left bar…" to have it on the left bar.
- Two packs of shapes to copy into `packs/` of your workspace: entity relationship diagrams (`er`) and UML (`uml`), in
  [superglass-extra-shapes](https://github.com/royosherove/superglass-extra-shapes). A column laid inside a table, or
  a member laid inside a class, is selected on its own and moves with it.
- New command `superglass pack check <folder>`: it prints what a pack of shapes holds and says whether
  Superglass takes it. It installs nothing and writes nothing. `--page` prints a README for the pack, made
  from the pack's own files. A pack's `superglass-pack.json` can name its `author`, its `license` and up to
  six `samples`.
- A blueprint drawn with the pack "Open Factory Spec" runs as a factory: a stage is a step that an agent
  does, the foreman and workers are agents, a human gate is a person's step, and an automation starts work.
  In AI factory's Build view a new foreman, worker or stage gets offers beside it, such as "+ Worker".
- `superglass new --from-open-factory <folder> --dry-run` now reads a factory folder and says what it
  holds: the factory's name, its stages, gates and transitions, the foreman and the workers by name.
  Nothing in the folder is run. A factory folder cannot be drawn yet.
- While an agent works, a small sign at the bottom right of the diagram says "Agent at work" and counts the
  time. Press it to see the last three things the agent did. It also shows for an agent started by
  `superglass describe` or in another tab, and says where an agent works in another diagram.
- For programs: the diagram and workspace event streams send a new `agents` event that lists the chats
  whose agent is working now. It goes to the app's own page and to programs only.
- `superglass describe` prints a line for each step the agent takes while you wait in a terminal. A script
  or a pipe sees no change.
- `superglass catalogue --packs` lists the packs of shapes and the icon sets, and `superglass catalogue
  --pack c4` prints one pack's page. The MCP tool `get_catalogue` answers the same with `packs` and `pack`.
  In the Library, click a pack's title to read its page in place of the shapes.
- New command `superglass version`. `superglass start` and `superglass serve` print `Superglass <version>`
  on standard error when they start.
- In the 3D view, rest the pointer on a shape that holds a diagram: a small 3D model of that diagram stands
  next to the shape. Click the model to open the diagram.
- New shortcuts: Alt+U (Option+U on a Mac) hides and shows the layer sheets, Alt+X (Option+X) opens the
  Layers panel and Alt+C (Option+C) the Properties panel.
- "Add what goes with this shape…" works in Basic too: press Alt+R (Option+R on a Mac).
- Seven new examples, among them "A bike share in layers" under "C4", "When an event fails" under "Data",
  "Threats to a rider's app, in layers" under "Security", and "One station, filled two ways" and "A factory
  before its products" under "AI factories". In the three C4 examples every container opens a diagram.
- A diagram file can hold loops: a line from one shape out to another and back, kept under `loops`. The 2D
  view draws them. You cannot make a loop by hand yet: only a file brings one, and the exports and copy and
  paste leave loops out.

### Changed

- A connector from a shape to itself is no longer called a loop: its button reads "Logic". For scripts and
  agents, `connect` from a shape to itself now answers `Connected "Tests" to itself (e7).`.
- In "What it needs", a need that is yes or no is picked as "Yes" or "No", a count is a number field, and
  an empty field says in grey how its value is written.
- On Windows and Linux, Redo shows Ctrl+Y, and a shortcut that ends in Enter or Backspace is written with
  the word. On a Mac, hints name the Option key.
- In the classic interface the name Superglass stands beside the mark from a window of 1,280 px. Agent
  chat, Play the story and Export show only their icons in a window narrower than 1,468 px.
- In the simple UI, double-click a shape to open its options. The mark on a shape that holds a diagram is
  larger and easier to press.
- The command palette is faster as you type, and the name that `superglass --help` draws in a terminal is
  larger.

### Fixed

- The name of a file that you save or export, and the names of the folders and files that `superglass
  scaffold` makes, no longer hold invisible characters. A drawing whose name shows nothing is saved as
  "Untitled diagram".
- On Windows and Linux you can type characters that need AltGr, such as `[` on a German keyboard, in every
  text field, and Alt+Left and Alt+Right in a text field no longer make the browser leave the diagram.
  Shortcuts with Ctrl+Alt work on keyboards where Ctrl+Alt with that key types a character.
- Pasted text that begins with many comments (`<!-- -->`) no longer hangs the tab.
- The small 3D model beside a shape also shows without perspective and from straight above, and stands
  where there is room.
- The list of packs says why a pack's shapes were left, and a folder refused by its name no longer counts
  toward the 20 packs a workspace reads.

## 0.2.0

New shapes for the C4 model and for a software factory, a command that draws a project's folder, a search
through the examples, a Library grouped by pack, and four fixes for a computer that several users share.

- Breaking: `superglass doctor --try-agent` is gone. The flag never asked an agent anything. What to do:
  leave it out. Typing it now ends with a usage error (exit 2).
- Breaking: where the app runs on another computer than the MCP server, a relative path of an import is
  refused. What to do: give the file's whole path.

### Security

- A picture, PDF, video or 3D-model export that the command line draws without a running server now works in
  an empty folder of its own in the system's temporary folder, and removes it when the export ends.
  `superglass screenshot` and a PowerPoint with a picture of the view do the same. Before, each used a folder
  with a fixed name there, which another user of the same computer could have prepared.
- The server that `superglass export` or `superglass screenshot` starts for one export no longer offers the
  agent chat. Before, another program on this computer could have started your agent through it.
- Where the app runs on another computer than the MCP server, an export with no path now goes into a folder
  that the MCP server makes for itself and looks at before each export, and the answer names the whole path.
  Before, it used a folder with a fixed name, which another user of the same computer could have prepared.
- The log of `superglass start` is now a new file at every start that only your user can read. Before,
  another user of the same computer might have been able to read it, and `start` wrote into a file or a link
  that already had the log's name.
- The command line prints an invisible character of a diagram's text as an escape such as `\u202e`, in every
  answer, warning and error. A label, a name or a fact can no longer change what you read in your terminal.

### Added

- New command `superglass describe <folder>`: the chat's agent reads the folder and draws its architecture as
  a new diagram. `--out <file>` also writes the diagram to a file you name, and `--yes` skips the question
  before a file is overwritten. The app must be running. Not tried with a real agent.
- The chat's "Folder" row has a "Describe repo" button. It writes a request for a new diagram of the folder's
  architecture into the message box. Nothing is sent until you press Enter.
- Ten shapes for the C4 model: a person, a software system, an external system, a container, a component, a
  database, a message queue, an infrastructure node, and a system boundary and a deployment node, which hold
  other shapes. Press `/` and type `c4`. They stay plain shapes in every icon set.
- Fourteen shapes for a software factory, in the pack "Abstract bindings": seven stations, five gates, a card
  "Factory definition" and a "Slot". Press `/` and type `abstract`. A slot has a new part, "What it needs":
  add a need by its name, say how many products may fill the slot and, at a gate, who decides.
- Twelve shapes that draw a software factory in the words of the Open Factory Spec, in the pack "Open Factory
  Spec": among them "Blueprint stage", "Human gate", "Foreman", "Factory worker" and "Scorer". Find them in
  the Library under the pack's name, on the left bar, or after `/` by name.
- "Browse examples" has a search. Just type: it looks through every example's name, description, kind and
  the names of its shapes. Enter opens the first match; Esc clears the search.
- Four new examples: "A release, rolled out in steps" under "Operations", "Threats to a rider's app, and the
  fixes" under "Security", and "A bike share in three levels" and "Where a bike share runs" under "C4".
- The Library groups shapes by pack, and "By category" beside the search field groups them by category
  instead. The left bar has one icon for each pack, and "Show on left bar…" chooses which packs it shows.
  Hover over a pack's name or icon to read what the pack is. Your browser keeps these choices.
- Every pack of shapes and every icon set has a page: what it is, when to use it, and what each shape means.
- `superglass new --from-open-factory <folder> --dry-run` says what a factory folder written in the Open
  Factory Spec holds, by the names and sizes of its files alone. A factory folder cannot be drawn yet.
- A pack of your own may be in a folder named like one of Superglass's own packs (`kiro`, `c4`), and a
  shape's file may be named like one of its shapes (`agent.json`).

### Changed

- "Browse examples" has a tab for each kind of example and opens on "Start here". An example with phases
  opens in the view "Phases" on its first phase, and its card says its phases first.
- `superglass start` no longer prints the whole report of `superglass doctor`: it prints only what is missing
  or not known, then who can reach the app. Its line `Workspace` says how many diagrams the folder holds.
- "Simple UI", pressed for the first time while a drawing shows one of its phases, keeps that phase. In the
  simple UI, "Shape…" lists shapes by pack, as the Library does.
- Typing `intake` now leads to the Intake station; before, it led to the Triage agent.
- When an agent or a script names a shape of a pack of your own (`x-hello.router`), the answer says what that
  id is and what to do instead. Such a shape is still added in the app only.

### Fixed

- The lit row of the command list stays lit when the list changes while it is open. Before, the highlight
  could go back to the first row, and Enter ran that row.
- A message that is said a second time as the first one's time runs out stays on screen.
- "Zoom to 100%" (the keys 0 and Ctrl+0, or Cmd+0 on a Mac) ends at 100% even when you press it while the
  view is still moving. In 3D, the zoom read-out shows the zoom that the view comes to rest at.
- When the workspace refuses to save a diagram, the app shows the workspace's own message, and the message
  goes away once the diagram is saved there.
- An export, `superglass new --file` and `superglass describe --out` refuse a path that would give a diagram a
  second file in its folder. The answer names the file that is there.
- A drawing says where a missing pack goes (`packs/c4`), when its pack no longer has a shape, and when a pack
  is there but cannot be read. Two packs of your own with the same name each show their folder after the name.

### If you used the app under its earlier name

The app is named Superglass now. Nothing of yours is renamed: files, folders and settings made under the
earlier name are still read, and stay where they are.

- **Command**: in the Superglass folder, type `npx superglass start`. The earlier command still runs, and says
  the new one.
- **A clone**: after `git pull`, run `npm install` and `npm run build` again. If you ran `npm link` before the
  name changed, run `npm uninstall -g` with the earlier command's name, then `npm link`. Until then the new
  command works only in the Superglass folder.
- **A release** made before the name changed has the earlier launcher. Unpack a new one, and in the new folder
  type `./superglass stop`, then `./superglass start`.
- **Diagrams**: a new file ends in `.superglass.json`. A file that ends in `.arch3d.json` is listed, opened
  and saved under its own name.
- **Workspace**: `start` uses `superglass-diagrams` in your home folder. If only `arch3d-diagrams` is there,
  `start` opens it and makes no second folder.
- **Environment variables** are named `SUPERGLASS_PORT`, `SUPERGLASS_AGENT_CONFIG` and so on. The earlier
  names (`ARCH3D_PORT`, `ARCH3D_AGENT_CONFIG` and so on) still work when the new name is not set.
- **Browser**: the drawing you are working on, the recent diagrams and your settings stay where they are. A
  browser whose local storage already holds keys that begin `arch3d.` keeps using them, and a browser that
  kept nothing gets keys that begin `superglass.`. If one browser holds both, the app uses the new keys and
  lists the drawings kept under the earlier keys in File, Recent diagrams.
- **MCP**: `superglass mcp --config`, the skill's `LOCAL.md` and the dialog "Connect your own agent" give the
  entry under `mcpServers.superglass`. An entry under `mcpServers.arch3d` is the same server and works as it
  is: add no second one. The chat names its tools `mcp__superglass__<tool>`: if your agent's own settings hold
  a rule or a hook for the chat's tools, write it for these names. A recipe in your `agent.json` that names
  tools `mcp__arch3d__<tool>` keeps working. For one that names no tool, the file `{mcpConfig}` holds the
  server under `mcpServers.superglass`.
- **Agent skill**: it is in `skills/superglass`, and `npx superglass skill install` puts it in
  `~/.claude/skills/superglass`. A copy in `~/.claude/skills/arch3d` says the earlier name until you install
  the skill again. Without `--force` the command stops and names that folder; with `--force` it renames the
  folder, overwrites the skill's files in it and deletes nothing. A link that you made to `skills/arch3d` in
  the repository stops working after `git pull`: make it again (`npx superglass skill path` prints the
  folder).
- **Starter repositories**: a new one has `.superglass-starter.json` and `docs/drawing.superglass.json`. One
  made earlier keeps `.arch3d-starter.json` and `docs/drawing.arch3d.json` when `superglass scaffold --force`
  writes it again.
- **The app's address**: `superglass start` writes it to `.superglass-started.json` in the workspace, and also
  to `.arch3d-started.json`, where an older copy of the app looks for it. The app reads either file.
- **Saved runs**: a run's file ends in `.superglass-run.json`. A file that ends in `.arch3d-run.json` is
  treated the same way: the app goes by what is in the file, not by its name. If you save an earlier run
  again, the app offers the new name, so you get a second file next to the earlier one.
- **Packs**: a pack's small file is named `superglass-pack.json`. A pack with `arch3d-pack.json` still works.
- **Extensions**: a new file ends in `.superglass-ext.json`. A file that ends in `.arch3d-ext.json` is listed,
  changed and taken out under its own name.
- **Traces**: a trace says where a span belongs with `superglass.shape` (and `superglass.why`,
  `superglass.cost`, `superglass:none`), and a script reaches the page through `window.superglass.flow`. The
  earlier spellings (`arch3d.shape` and its like, `window.arch3d.flow`) still work: a collector or a
  bookmarklet of yours needs no change.
- **Scripts in the browser**: a script drives the app through `window.__app`. `window.__arch3d` still works:
  it is the same object.
- **The example "AgentCore agent with a gateway (AWS)"**: a drawing kept from it stands for a stack that was
  named after the earlier command, so the recorded request no longer reaches three of its shapes. Make the
  drawing again from the example.
- **Temporary folder**: the app now names what it makes in your system's temporary folder with the new word:
  the log of `start` is `superglass-serve-<time>.log`, the chats' working folder `superglass-chats-…`, and an
  export through the MCP server falls back to a folder of its own, `superglass-exports-…`. A folder
  `arch3d-chats-…` that is still there when no server runs may hold pictures that you sent to an agent and
  files that the agent wrote there, and it is yours to delete. Where the workspace is not on the computer of
  the MCP process, a relative path of an import is no longer read from the temporary folder: give the file's
  whole path.
- **An older copy of the app**: a copy made before the name changed lists only diagrams and extensions with
  the earlier endings. Do not run such a copy on the same workspace: it can empty what "Put back" would bring
  back for an extension that it does not list. Do not run an older copy of the app that already has the new
  name in a browser that a newer copy has used: it can say that a drawing's pictures are missing and then
  keep the drawing without them.

## 0.1.0

Superglass draws software architecture as you would on a whiteboard, and lets you walk around the drawing in
3D. A drawing is also a factory that runs: you tell one piece of work as a story, simulate a day of load,
and see where work waits. It runs on your own computer.

### The app in your browser

- Shapes and connectors on layers, flat like a whiteboard or in 3D. The backtick key switches between the
  two.
- Finished examples to open and look at, and tutorials that teach the app in small tasks on a practice
  drawing.
- Every command is found by its name: Ctrl+K, or Cmd+K on a Mac.
- A drawing can name its phases, and show itself as it is today and as it will be. It keeps the decisions
  that were made about it.
- From a drawing: a design document, a starter repository, and a business case on one page.
- A recorded run, read from a trace file, and live events, among them events from AWS, are shown on the
  drawing.
- Exports: SVG, PowerPoint and JSON; with Chromium added, also PNG, PDF, videos and 3D models.
- A simpler interface, "Simple UI", is still being built.

### The server on your own computer

- A small server serves the page and keeps your diagrams. It answers this computer alone.
- One file a diagram, in one folder, the workspace. Copy it and back it up like any other file.
- No telemetry: no analytics, no crash reports, no check for updates.
- Nothing is published on npm: the app runs from this repository, or from a release made in it.

### An agent, the API, the MCP server and the command line

- A chat with a coding agent of your own, which draws in the diagram you have open. It is optional. The
  app knows Claude Code, Kiro CLI, Codex CLI and Gemini CLI; only Claude Code is tried with whole
  conversations.
- The API: everything the app does to a diagram, over HTTP. See [api.md](api.md).
- The MCP server: tools for an agent to create, read, change and export diagrams. See [mcp.md](mcp.md).
- The command line: the `superglass` command. See [cli.md](cli.md).

### Shapes and icons

- A pack is a folder of `.svg` files that you copy into the workspace. It brings icons, and may bring
  shapes, one small file a shape. A pack is data, never code.
- Extensions add views and icon sets to the app itself. See [extensions.md](extensions.md).
