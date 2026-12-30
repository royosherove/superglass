# Show something without changing the diagram

What moves the view of the person who has the diagram open, and what saves a view.

## The view: showing, not changing

The person usually has the diagram open in the app, and sees every change as it is made (new shapes arrive, moved
ones glide; their Undo takes back what you did). To answer **"show me…", "only the…", "where is…", "zoom to…"**
change their VIEW and leave the diagram alone:

| | MCP tool | Command line |
| --- | --- | --- |
| what they are looking at and have selected ("this", "these"), which phase they have in hand (`The phase in hand is “Pilot”, phase 2 of 3`), and while they present the slide in hand (`slide in hand: view 2 of 5, "Detail"`), and at a breakpoint where the run paused, and how their page stands (dark or light, the signs for waiting work, the spotlight, moving lines) | `get_view` | `superglass view <diagram>` |
| select shapes | `select` | `superglass view <diagram> select <shape>…` |
| show only some shapes; everything again | `show_only`, `show_all` | `… show-only <shape>…`, `… show-all` |
| dim all layers but some; hide layers on their screen; bring one back | `focus_layers` | `… focus <layer>…`, `… hide <layer>…`, `… show <layer>…` |
| raise a layer to look under it; let it down; put all layers back | `focus_layers` with `raise`, `letDown` or `putAllBack` | `… raise <layer>`, `… let-down <layer>`, `… layers-back` |
| show only one layer and those beneath it; every layer again | `focus_layers` with `cut` | not on the command line |
| 2D or 3D, a viewpoint, what fills the view, a zoom, a step sideways or round | `set_view` | `… 3d --viewpoint iso --frame all`, `… frame <shape>…`, `… frame --saved <view>`, `… zoom in\|out\|<percent>`, `… pan left`, `… orbit left` |
| play, pause or stop the data flow of Basic; send one burst of packets; show only the data that some shapes send (each by its label in the colour legend above the play bar, or by its id; `Loops` names the row Loops, which keeps the arrowheads on loops moving); every colour again. Where packets show: `connector-operations.md` | `set_view` with `flow`, `flowOnly` | `… flow play --only "Rider [Person]"`, `… flow pause`, `… flow burst`, `… flow --all` |
| record what happens on the canvas of a tab that is open in Basic: start a take, stop it (or a replay, or a saving), play it, discard it; the answer says how the take stands, and the person saves it as a film with Save beside Play | `set_view` with `record` | `… record start`, `… record stop`, `… record play`, `… record discard` |
| show the drawing as of one phase on the person's canvas, the next phase or the one before, or every phase again; lay their camera at a position that you give, as `get_view` says a camera | `set_view` with `phase`, or with `pose` | `… phase Pilot`, `… phase next`, `… phase none`, `… pose '<json>'` |
| open the diagram inside a shape; go back | `open_inner_diagram`, `close_inner_diagram` | `… open <shape>`, `… close` |
| a short message on their screen | `say` | `… say "<message>"` |
| a presentation: start it where their tab is, turn its slide (`next`, `back`, `first` or its number), end it | `show_scenario` with `present: true`, with `slide`, with `present: false` | `… present`, `… present next`, `… present end` |
| send one more piece of work into the run; light the whole route of a story so far, or only its step again | `show_scenario` with `sendOne: true`, with `route` | `… scenario <name> --send-one`, `… scenario <name> --route on`, `… scenario <name> --route off` |
| one of the 40 runs of the load on their stage: the worst, the typical one, the best, or the scenario's own run again (the 40 are worked out in the Simulate view; done at once or not at all; another run once in two seconds, and 8 times until the person presses a key or a button of their page) | `show_scenario` with `luck` | `… scenario <name> --luck worst` |
| a switch of their page: dark or light, the signs for waiting work, the spotlight while presenting (done at once or not at all; their browser keeps it; not while they present or record) | `set_view` with `theme`, `waits` or `spotlight`, alone in its call | `… theme dark`, `… waits off`, `… spotlight on` |
| the dashes that travel and the glows that pulse on their page: held still, or moving again (a switch of the page, done at once or not at all; no browser keeps it and no diagram is changed; not the `animate` of a connector, which `updateConnector` sets for good) | `set_view` with `moving`, alone in its call | `… moving off`, `… moving on` |
| how fast a scenario plays: one of the seven steps of the playback bar, or one step faster or slower; stop following a piece of work | `show_scenario` with `speed`, with `work: "none"` | `… scenario <name> --speed 2`, `… scenario <name> --speed faster`, `… scenario <name> --work none` |

Never delete, hide or restyle shapes to answer a "show me": that changes the diagram for good. The view tools say
when nobody has the diagram open (then give the person the address). While the person presents, `select`,
`show_only`, `focus_layers`, `set_view`, `open_inner_diagram` and `close_inner_diagram` leave their view alone and
answer `The person is presenting: their view was left alone. Use show_scenario to drive the
talk.` (their commands print it and end 5); a scenario, the data flow, a message, a slide and the end of the
presentation are still taken.

## Saved views: the operations

`!` marks a required field. The rules of every batch: `shape-operations.md`, "Operations".

| `op` | Fields |
| --- | --- |
| `saveView` | `name`, `view` (the saved view to change, by its id or name: `name` is then its new name; it keeps its id, and its camera unless one is sent; none is made; where two views have one name, send the id), `look`: `iso` (default) \| `top` \| `front` \| `side`, or `position` and `target` (each `[x, y, z]`, y up), `projection` (`perspective` or `orthographic`; it goes with `look` too), `zoom`, `start`: `true` makes it the start view, the view the drawing opens with (one at the most for each diagram: with `diagram` it is the view from which a person who goes inside that shape is shown its diagram; `false` takes the mark off; with `start` and nothing of the camera a view that is there keeps its camera), `slowTurn`: `true` with `start: true`, or for the view that is the start view, makes the drawing open turning slowly once round that view; `false` takes it off (the turn goes where the mark goes, and the result says where it went or that it ended) |
| `removeView` | `view`! |
