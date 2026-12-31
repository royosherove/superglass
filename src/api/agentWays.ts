import type { OpName } from './ops'
import type { UiAction } from './view'

/*
 * What an agent does in place of each command of the app.
 *
 * A person works by commands: the list of commands, the menus, the keys. An agent works by the operations of
 * apply_ops, by actions on the person's view and by the tools of the MCP server. This table says, command by
 * command, which of those does the command's work, or why the command stays with the person. One test walks
 * every command of the app against it (src/commands/agentWays.test.ts), so a new command comes with its row.
 * A row names a way; it does not say that the way does everything the command does.
 */

/** Why a command stays with the person. There are four reasons and no other. */
export const PERSON_REASONS = {
  browser: 'A browser gives it only to the press of a person: a file picker, the clipboard, full screen, the microphone.',
  hand: 'It belongs to the machine or the hand of the person: the tool of the pointer, the layer in hand, what this browser alone keeps.',
  destroys: 'It destroys something and cannot be undone.',
  sends: 'It sends a request to a host on the network.',
} as const

export type PersonReason = keyof typeof PERSON_REASONS

/** What a command with no way for an agent waits for, in one word; `unplanned` where nothing is planned for it. */
export type OwedWord = 'copy' | 'tidy' | 'picture' | 'linkTo' | 'noDoor' | 'fromPhase' | 'unplanned'

/**
 * The way of one command: an operation of apply_ops, an action on the person's view, a tool of the MCP server
 * (`chat`: whether the chat of the app has that tool), or the reason why the command stays with the person.
 */
export type AgentWay =
  | { readonly op: OpName }
  | { readonly view: UiAction['type'] }
  | { readonly tool: string; readonly chat: boolean }
  | { readonly person: PersonReason }

export interface AgentWayTable {
  /** The way of a command, by its id, and of a family of commands, by what their ids begin with. */
  readonly ways: Readonly<Record<string, AgentWay>>
  /** The commands, and the families, that have no way for an agent. */
  readonly owed: Readonly<Record<string, OwedWord>>
  /** What the ids of a family begin with: commands that are made while the app runs, from a list no file types. */
  readonly families: readonly string[]
}

const WAYS: AgentWayTable['ways'] = {
  // The tools of the pointer are of the person's hand. What the Connector tool is for, an agent does by connecting.
  'tool.select': { person: 'hand' },
  'tool.hand': { person: 'hand' },
  // Going from point to point of a picked loop moves the hand of the person and writes nothing.
  'edit.homeLoop.point.next': { person: 'hand' },
  'edit.homeLoop.point.previous': { person: 'hand' },
  'tool.connect': { op: 'connect' },
  // Lets go of several things in turn; the selection is the one its title names.
  'tool.cancel': { view: 'select' },
  'edge.bend.remove': { op: 'updateConnector' },
  'edge.endsAuto': { op: 'updateConnector' },
  'edge.clearBends': { op: 'updateConnector' },
  // An agent names what it selects: the action takes the whole list.
  'select.all': { view: 'select' },
  'select.none': { view: 'select' },
  'select.next': { view: 'select' },
  'select.previous': { view: 'select' },
  'select.left': { view: 'select' },
  'select.right': { view: 'select' },
  'select.up': { view: 'select' },
  'select.down': { view: 'select' },
  'select.add': { view: 'select' },
  'select.layer': { view: 'select' },
  'select.connectors': { view: 'select' },
  'select.crossing': { view: 'select' },
  'select.sameKind': { view: 'select' },
  'select.byName': { view: 'select' },
  'diagram.open': { view: 'openDiagram' },
  // The view action with "tab": true: one page goes inside and gives the diagram its tab on the strip.
  'diagram.openInTab': { view: 'openDiagram' },
  'diagram.close': { view: 'closeDiagram' },
  'diagram.root': { view: 'closeDiagram' },
  'diagram.rename': { op: 'rename' },
  'diagram.create': { op: 'createSubDiagram' },
  'diagram.remove': { op: 'linkSubDiagram' },
  'diagram.checkLinked': { person: 'sends' },
  'diagram.updateLinked': { person: 'sends' },
  'diagram.previousLinked': { person: 'sends' },
  'diagram.itselfLinked': { person: 'hand' },
  'diagram.forgetLinked': { person: 'destroys' },
  // An agent reads which copies are kept (list_diagrams with "linked") and never forgets one: forgetting is the row above.
  'diagram.keptLinked': { tool: 'list_diagrams', chat: true },
  'diagram.applySimilar.type': { op: 'linkSubDiagram' },
  'diagram.applySimilar.shape': { op: 'linkSubDiagram' },
  'diagram.applySimilar.text': { op: 'linkSubDiagram' },
  'diagram.applySimilar.colour': { op: 'linkSubDiagram' },
  'diagram.goOutside': { view: 'closeDiagram' },
  'diagram.wrap': { op: 'wrapShapes' },
  'diagram.unwrap': { op: 'unwrapShape' },
  'diagram.moveInto': { op: 'moveInto' },
  'diagram.putCopy': { op: 'insertDiagram' },
  'diagram.updateCopy': { op: 'updateFromOriginal' },
  'insert.roundedBox': { op: 'addShape' },
  'insert.box': { op: 'addShape' },
  'insert.diamond': { op: 'addShape' },
  'insert.ellipse': { op: 'addShape' },
  'insert.hexagon': { op: 'addShape' },
  'insert.parallelogram': { op: 'addShape' },
  'insert.cloud': { op: 'addShape' },
  'insert.cylinder': { op: 'addShape' },
  'insert.pipe': { op: 'addShape' },
  'insert.person': { op: 'addShape' },
  'insert.actor': { op: 'addShape' },
  'insert.note': { op: 'addShape' },
  'insert.text': { op: 'addShape' },
  'insert.zone': { op: 'addShape' },
  'insert.image': { op: 'addShape' },
  'insert.artwork': { op: 'addShape' },
  'insert.connected.east': { op: 'addShape' },
  'insert.connected.west': { op: 'addShape' },
  'insert.connected.north': { op: 'addShape' },
  'insert.connected.south': { op: 'addShape' },
  'insert.connected.above': { op: 'addShape' },
  'insert.connected.below': { op: 'addShape' },
  'insert.connector': { op: 'connect' },
  'insert.loop': { op: 'connect' },
  // Opens the list of AWS shapes for the person; an agent reads the same list from the catalogue.
  'insert.aws': { tool: 'get_catalogue', chat: true },
  'insert.connectTo': { op: 'connect' },
  'insert.homeLoop': { op: 'addLoop' },
  // The row of a person runs this very operation; sent again, it makes the legend that stands anew.
  'insert.legend': { op: 'addLegend' },
  // The window hands the words that a person typed to the same operation, as "colours".
  'insert.legendOfColours': { op: 'addLegend' },
  // The table of the clipboard is the person's; an agent sends its links.
  'sankey.add': { op: 'setSankey' },
  'sankey.style.ribbons': { op: 'setSankey' },
  'sankey.style.paper': { op: 'setSankey' },
  'sankey.colours.drawing': { op: 'setSankey' },
  'sankey.colours.meaning': { op: 'setSankey' },
  'sankey.colours.one': { op: 'setSankey' },
  'sankey.steps': { op: 'setSankey' },
  // The order "tidy" of the operation runs the same search.
  'sankey.tidy': { op: 'setSankey' },
  'sankey.copyTable': { person: 'browser' },
  'sankey.selectWhole': { view: 'select' },
  // The value null makes a band a plain connector; "back" says which band of a ring goes back.
  'sankey.plain': { op: 'updateConnector' },
  'sankey.back': { op: 'updateConnector' },
  // A family: the command and the keys of the dot in hand. The keys move the bend of the band whose dot is in hand by steps and stop
  // where the band keeps its width; Delete and "Straighten this band" take the bend off. The field "bow" writes the number that it
  // is sent, and nought or null straightens the band.
  'sankey.bend.': { op: 'updateConnector' },
  // The amounts that a person types into the options are the links that an agent sends.
  'sankey.amounts': { op: 'setSankey' },
  // The arch and the shadow of a person are a trip of the loop for an agent: "hidden" says which.
  'edit.homeLoop.hideArch': { op: 'updateLoop' },
  'edit.homeLoop.hideShadow': { op: 'updateLoop' },
  // The text of a trip of a loop is a field of the loop for an agent: "outLabel" and "backLabel".
  'edit.homeLoop.textOut': { op: 'updateLoop' },
  'edit.homeLoop.textBack': { op: 'updateLoop' },
  // The plain shape of a loop is a loop that says no width and no points for an agent: "wide", "outBends" and "backBends" as null.
  'edit.homeLoop.plainShape': { op: 'updateLoop' },
  // A person lays a point on a side of a loop, moves the point in hand and takes it off. An agent sends the whole
  // list of the points of that side, "outBends" or "backBends": with one point more, with other numbers, or
  // without one. Which point is in hand is of the hand of the person: the list names each point by its numbers.
  'edit.homeLoop.addPoint': { op: 'updateLoop' },
  'edit.homeLoop.point.remove': { op: 'updateLoop' },
  'edit.homeLoop.point.nudge.left': { op: 'updateLoop' },
  'edit.homeLoop.point.nudge.right': { op: 'updateLoop' },
  'edit.homeLoop.point.nudge.up': { op: 'updateLoop' },
  'edit.homeLoop.point.nudge.down': { op: 'updateLoop' },
  'edit.homeLoop.point.nudgeBig.left': { op: 'updateLoop' },
  'edit.homeLoop.point.nudgeBig.right': { op: 'updateLoop' },
  'edit.homeLoop.point.nudgeBig.up': { op: 'updateLoop' },
  'edit.homeLoop.point.nudgeBig.down': { op: 'updateLoop' },
  // A loop turned round is the same loop for an agent, sent with "reverse".
  'edit.homeLoop.reverse': { op: 'updateLoop' },
  // A colour of a loop is a field of the loop for an agent: "color".
  'edit.homeLoop.colour.cyan': { op: 'updateLoop' },
  'edit.homeLoop.colour.mint': { op: 'updateLoop' },
  'edit.homeLoop.colour.lilac': { op: 'updateLoop' },
  'edit.homeLoop.colour.rose': { op: 'updateLoop' },
  'edit.homeLoop.colour.peach': { op: 'updateLoop' },
  'edit.homeLoop.colour.azure': { op: 'updateLoop' },
  'insert.file': { op: 'addShape' },
  'insert.asPicture': { op: 'addShape' },
  // The shapes that a person keeps are kept by their browser alone.
  'insert.myShapes': { person: 'hand' },
  'insert.keepShape': { person: 'hand' },
  'insert.unkeepShape': { person: 'hand' },
  // A family: one command for each shape of the catalogue, and for each shape of a pack that the person copied.
  // get_catalogue lists the id of such a shape with "packs" and "pack"; its pack must stand in the workspace of the batch.
  'insert.concept.': { op: 'addShape' },
  'edit.undo': { tool: 'undo_change', chat: true },
  // Says only why Undo has nothing to undo: it has the key of Undo, and its row.
  'edit.undo.previousDiagram': { tool: 'undo_change', chat: true },
  'edit.delete': { op: 'removeShape' },
  // Cut is a batch: copyShapes with "into", then removeShape of the originals. Copy and Paste are one copyShapes.
  'edit.cut': { op: 'copyShapes' },
  'edit.copy': { op: 'copyShapes' },
  'edit.paste': { op: 'copyShapes' },
  'edit.pasteAsText': { op: 'addShape' },
  'edit.makeSankey': { op: 'setSankey' },
  'edit.duplicate': { op: 'copyShapes' },
  'edit.text': { op: 'updateShape' },
  'edit.drop': { op: 'addShape' },
  'edit.name': { op: 'updateShape' },
  'edit.amount': { op: 'setSankey' },
  // Says only why Rename cannot run: it has the key of Rename, and its row.
  'edit.text.several': { op: 'updateShape' },
  'edit.nudge.left': { op: 'updateShape' },
  'edit.nudge.right': { op: 'updateShape' },
  'edit.nudge.up': { op: 'updateShape' },
  'edit.nudge.down': { op: 'updateShape' },
  'edit.nudgeBig.left': { op: 'updateShape' },
  'edit.nudgeBig.right': { op: 'updateShape' },
  'edit.nudgeBig.up': { op: 'updateShape' },
  'edit.nudgeBig.down': { op: 'updateShape' },
  'edit.lock': { op: 'updateShape' },
  // The operation writes the word that it is sent: true, false, or null to take it off. The command sets the point where not every
  // selected shape is one, removes it where all are, and leaves the word out where the drawing reads the same.
  'startEnd.start': { op: 'updateShape' },
  'startEnd.end': { op: 'updateShape' },
  'edit.unlockAll': { op: 'updateShape' },
  'edit.options': { op: 'updateShape' },
  // Says only why the options cannot open: it has the key of the options, and their row.
  'edit.options.several': { op: 'updateShape' },
  'edit.mark': { op: 'updateShape' },
  'edit.mark.sources': { op: 'updateShape' },
  'edit.mark.clear': { op: 'updateShape' },
  'arrange.rotateCw': { op: 'updateShape' },
  'arrange.rotateCcw': { op: 'updateShape' },
  'arrange.resetRotation': { op: 'updateShape' },
  'arrange.liftUp': { op: 'updateShape' },
  'arrange.liftDown': { op: 'updateShape' },
  'arrange.dropToLayer': { op: 'updateShape' },
  'arrange.taller': { op: 'updateShape' },
  'arrange.shorter': { op: 'updateShape' },
  'arrange.group': { op: 'groupShapes' },
  'arrange.ungroup': { op: 'ungroupShapes' },
  // Left, right, top and bottom are the sides of the drawing for an agent, as the flat view has them.
  'arrange.alignLeft': { op: 'alignShapes' },
  'arrange.alignRight': { op: 'alignShapes' },
  'arrange.alignTop': { op: 'alignShapes' },
  'arrange.alignBottom': { op: 'alignShapes' },
  'arrange.alignCenterX': { op: 'alignShapes' },
  'arrange.alignCenterZ': { op: 'alignShapes' },
  'arrange.distributeX': { op: 'alignShapes' },
  'arrange.distributeZ': { op: 'alignShapes' },
  // The size of the first shape is a field for an agent: it reads it and sends "size" to the others.
  'arrange.matchSize': { op: 'updateShape' },
  'arrange.shapes.right': { op: 'layout' },
  'arrange.shapes.down': { op: 'layout' },
  'arrange.layer.right': { op: 'layout' },
  'arrange.layer.down': { op: 'layout' },
  // "connectorsOnly" tidies every connector of the diagram, and with "connectors" the ones it names, as a selection.
  'arrange.tidyConnectors': { op: 'layout' },
  // Stops what the page of a person reckons for them.
  'arrange.stop': { person: 'hand' },
  'arrange.fixLines': { op: 'fix' },
  'arrange.checkPicture': { tool: 'check_diagram', chat: true },
  'style.bold': { op: 'updateShape' },
  'style.italic': { op: 'updateShape' },
  'style.fontLarger': { op: 'updateShape' },
  'style.fontSmaller': { op: 'updateShape' },
  'style.cycleDash': { op: 'updateConnector' },
  // The four choices of the zone dashes: style.dash for solid, dashed and dotted, style.frame for the corner brackets.
  'style.zoneDash': { op: 'updateShape' },
  'style.cycleRouting': { op: 'updateConnector' },
  'style.cycleArrows': { op: 'updateConnector' },
  'style.reverse': { op: 'updateConnector' },
  'style.copy': { op: 'updateShape' },
  'style.paste': { op: 'updateShape' },
  'style.fill.white': { op: 'updateShape' },
  'style.fill.smoke': { op: 'updateShape' },
  'style.fill.slate': { op: 'updateShape' },
  'style.fill.ink': { op: 'updateShape' },
  'style.fill.red': { op: 'updateShape' },
  'style.fill.orange': { op: 'updateShape' },
  'style.fill.yellow': { op: 'updateShape' },
  'style.fill.green': { op: 'updateShape' },
  'style.fill.teal': { op: 'updateShape' },
  'style.fill.sky': { op: 'updateShape' },
  'style.fill.blue': { op: 'updateShape' },
  'style.fill.violet': { op: 'updateShape' },
  'style.fill.pink': { op: 'updateShape' },
  // A fill that runs from one colour into another is three words of the style of a shape.
  'style.gradient': { op: 'updateShape' },
  // The person chooses a file of their computer; an agent names a picture of the drawing or brings its card in the style of the shape.
  'style.picture': { op: 'updateShape' },
  // The part "svg" stands the picture of the shape up; "artSvg" gives it a flat one.
  'shape.standUp': { op: 'updateShape' },
  'shape.layFlat': { op: 'updateShape' },
  'style.line.auto': { op: 'updateConnector' },
  'style.line.ink': { op: 'updateConnector' },
  'style.line.white': { op: 'updateConnector' },
  'style.line.slate': { op: 'updateConnector' },
  'style.line.red': { op: 'updateConnector' },
  'style.line.orange': { op: 'updateConnector' },
  'style.line.yellow': { op: 'updateConnector' },
  'style.line.green': { op: 'updateConnector' },
  'style.line.teal': { op: 'updateConnector' },
  'style.line.blue': { op: 'updateConnector' },
  'style.line.violet': { op: 'updateConnector' },
  'style.line.pink': { op: 'updateConnector' },
  'style.noTextBackground': { op: 'updateConnector' },
  'style.shape.roundedBox': { op: 'updateShape' },
  'style.shape.box': { op: 'updateShape' },
  'style.shape.diamond': { op: 'updateShape' },
  'style.shape.ellipse': { op: 'updateShape' },
  'style.shape.hexagon': { op: 'updateShape' },
  'style.shape.parallelogram': { op: 'updateShape' },
  'style.shape.cloud': { op: 'updateShape' },
  'style.shape.cylinder': { op: 'updateShape' },
  'style.shape.pipe': { op: 'updateShape' },
  'style.shape.person': { op: 'updateShape' },
  'style.shape.actor': { op: 'updateShape' },
  'style.shape.note': { op: 'updateShape' },
  'style.shape.text': { op: 'updateShape' },
  'style.shape.zone': { op: 'updateShape' },
  'style.shape.image': { op: 'updateShape' },
  'style.text.auto': { op: 'updateShape' },
  'style.text.white': { op: 'updateShape' },
  'style.text.smoke': { op: 'updateShape' },
  'style.text.slate': { op: 'updateShape' },
  'style.text.ink': { op: 'updateShape' },
  'style.text.red': { op: 'updateShape' },
  'style.text.orange': { op: 'updateShape' },
  'style.text.yellow': { op: 'updateShape' },
  'style.text.green': { op: 'updateShape' },
  'style.text.teal': { op: 'updateShape' },
  'style.text.sky': { op: 'updateShape' },
  'style.text.blue': { op: 'updateShape' },
  'style.text.violet': { op: 'updateShape' },
  'style.text.pink': { op: 'updateShape' },
  'layer.addAbove': { op: 'addLayer' },
  'layer.addBelow': { op: 'addLayer' },
  // The layer in hand is the person's: an operation names its layer.
  'layer.up': { person: 'hand' },
  'layer.down': { person: 'hand' },
  'layer.sendUp': { op: 'moveToLayer' },
  'layer.sendDown': { op: 'moveToLayer' },
  'layer.reorderUp': { op: 'updateLayer' },
  'layer.reorderDown': { op: 'updateLayer' },
  'layer.toggleVisible': { op: 'updateLayer' },
  // Which layers show is written in the drawing: an agent writes it layer by layer.
  'layer.solo': { op: 'updateLayer' },
  'layer.showAll': { op: 'updateLayer' },
  // The cut writes nothing in the drawing: it is a way of looking, laid and taken away by "cut" of the same action.
  'layer.cut': { view: 'focusLayers' },
  // Hiding a layer in one window writes nothing in the drawing either: an agent hides layers on the page with the same action.
  'layer.hideHere': { view: 'focusLayers' },
  // Room under a layer on the stage is a way of looking too, kept by the page alone. The action does less than the
  // command: it names its layer and never moves the layer in hand; it never waits for the hand of the person (it is
  // done at once or not at all); and where the layers lie together it is refused and spreads nothing.
  'layer.raise': { view: 'raiseLayer' },
  'layer.letDown': { view: 'raiseLayer' },
  'layer.putAllBack': { view: 'raiseLayer' },
  'layer.showOnlyTicked': { op: 'updateLayer' },
  'layer.showTicked': { op: 'updateLayer' },
  'layer.hideTicked': { op: 'updateLayer' },
  'layer.toggleLock': { op: 'updateLayer' },
  'layer.lockTicked': { op: 'updateLayer' },
  'layer.focus': { view: 'focusLayers' },
  'layer.focusToggle': { view: 'focusLayers' },
  'layer.rename': { op: 'updateLayer' },
  'layer.colour.next': { op: 'updateLayer' },
  'layer.colour.previous': { op: 'updateLayer' },
  'layer.delete': { op: 'removeLayer' },
  'layer.delete.inHand': { op: 'removeLayer' },
  // A batch: addLayer, then copyShapes with "layer".
  'layer.duplicate': { op: 'copyShapes' },
  'layer.merge': { op: 'mergeLayers' },
  'layer.mergeDown': { op: 'mergeLayers' },
  'layer.split': { op: 'splitLayer' },
  'layer.deleteTicked': { op: 'removeLayer' },
  // The ticks of the Layers pane are the person's: an operation names its layers.
  'layer.tick': { person: 'hand' },
  'layer.tickAll': { person: 'hand' },
  'layer.tickNone': { person: 'hand' },
  'layer.sheetSolid': { op: 'updateLayer' },
  'layer.sheetOutline': { op: 'updateLayer' },
  'layer.sheetsSeeThrough': { op: 'updateLayer' },
  'layer.sheetShape.square': { op: 'updateLayer' },
  'layer.sheetShape.rounded': { op: 'updateLayer' },
  'layer.sheetShape.circle': { op: 'updateLayer' },
  'layer.sheetShape.diamond': { op: 'updateLayer' },
  'layer.sheetShape.hexagon': { op: 'updateLayer' },
  'layer.sheetGlow': { op: 'updateLayer' },
  'layer.sheetsNoGlow': { op: 'updateLayer' },
  'layer.spreadMore': { op: 'setSettings' },
  'layer.spreadLess': { op: 'setSettings' },
  // A family: one command for each icon set. The icon set is a setting of the drawing: "shapeTheme".
  // The rows of a person run this very operation, on every diagram.
  'notation.c4': { op: 'setNotation' },
  'notation.threat': { op: 'setNotation' },
  'notation.plain': { op: 'setNotation' },
  'notation.none': { op: 'setNotation' },
  // A family: one command for each brand of the workspace. The brand is a setting of the drawing: "brand".
  'brand.lay.': { op: 'setSettings' },
  'brand.none': { op: 'setSettings' },
  // "artSvg": "brand:logo".
  'insert.brandLogo': { op: 'addShape' },
  // The chat of the app has no tool that writes over a brand: it would have no undo.
  'brand.make': { tool: 'save_brand', chat: false },
  'theme.': { op: 'setSettings' },
  'theme.next': { op: 'setSettings' },
  // The data flow plays, pauses and stops by one action. Its speed and its counters are settings of the drawing: "sim".
  'flow.toggle': { view: 'flow' },
  'flow.stop': { view: 'flow' },
  // The verb "burst" of the flow. It does less than the command: it never waits for the hand of the person (it is
  // done at once or not at all), and it is not done while a film or a picture of the stage is made.
  'flow.burst': { view: 'flow' },
  'flow.faster': { op: 'setSettings' },
  'flow.slower': { op: 'setSettings' },
  'flow.counters': { op: 'setSettings' },
  // Connects the page to a feed of events on another host.
  'flow.liveFeed': { person: 'sends' },
  // The scenario in hand is a field of the action: an agent names it. One operation makes, copies, renames and changes a scenario.
  'scenario.pick': { view: 'factory' },
  'scenario.next': { view: 'factory' },
  'scenario.previous': { view: 'factory' },
  'scenario.new': { op: 'setScenario' },
  'scenario.fromHere': { op: 'setScenario' },
  'scenario.new.day': { op: 'setScenario' },
  'scenario.new.week': { op: 'setScenario' },
  'scenario.duplicate': { op: 'setScenario' },
  'scenario.rename': { op: 'setScenario' },
  'scenario.delete': { op: 'removeScenario' },
  // The list of commands, the menu bar and the messages said earlier are where the keyboard of the person is and what their page shows.
  'help.palette': { person: 'hand' },
  'help.palette.fromField': { person: 'hand' },
  'help.menuBar': { person: 'hand' },
  'help.messages': { person: 'hand' },
  // Whether single keys are shortcuts is kept by this browser alone.
  'help.singleKeys': { person: 'hand' },
  // The talk of a person with their agent is the person's own: the chat and its history, and which program, model and effort answer.
  'help.askAboutTutorial': { person: 'hand' },
  'agent.chat': { person: 'hand' },
  'agent.chat.fromField': { person: 'hand' },
  'agent.stop': { person: 'hand' },
  'agent.newChat': { person: 'hand' },
  'agent.history': { person: 'hand' },
  'agent.showWork': { person: 'hand' },
  'agent.chooseAgent': { person: 'hand' },
  'agent.chooseModel': { person: 'hand' },
  'agent.chooseEffort': { person: 'hand' },
  'agent.chooseFolder': { person: 'hand' },
  'agent.ownShape': { person: 'hand' },
  'agent.connect': { person: 'hand' },
  'agent.liveEvents': { person: 'hand' },
  // A file picker.
  'agent.addFiles': { person: 'browser' },
  // One action plays, pauses, steps and restarts the scenario in hand, and follows a piece of work that an agent names.
  'run.toggle': { view: 'playback' },
  'run.restart': { view: 'playback' },
  'run.restart.present': { view: 'playback' },
  'run.stepForward': { view: 'playback' },
  'run.stepForward.page': { view: 'playback' },
  'run.stepForward.present': { view: 'playback' },
  'run.stepBack': { view: 'playback' },
  'run.stepBack.page': { view: 'playback' },
  'run.stepBack.present': { view: 'playback' },
  'run.follow': { view: 'playback' },
  // The verb "speed" of the playback: one step by the command itself, or one of the seven steps by its number. It
  // does less than the command: it never waits for the hand of the person (it is done at once or not at all), and
  // it leaves the speed alone while a film or a picture of the stage is made.
  'run.faster': { view: 'playback' },
  'run.slower': { view: 'playback' },
  // The verb "sendOne" of the playback. It does less than the command: it never waits for the hand of the person
  // (it is done at once or not at all), and it is not done while a film or a picture of the stage is made.
  'run.sendOne': { view: 'playback' },
  // The verb "luck" of the playback, with the word of the run. It does less than the command: it never waits for
  // the hand of the person (it is done at once or not at all), and is not done while a film or a picture is made.
  'run.luck.worst': { view: 'playback' },
  'run.luck.typical': { view: 'playback' },
  'run.luck.best': { view: 'playback' },
  'run.luck.own': { view: 'playback' },
  // An agent runs a scenario by a tool and reads the answer: with other chances ("seed"), beside another run ("compare"), kept under a name ("keep").
  'run.again': { tool: 'run_scenario', chat: true },
  'run.compare': { tool: 'run_scenario', chat: true },
  'run.keep': { tool: 'run_scenario', chat: true },
  // A download, and a file picker.
  'run.save': { person: 'browser' },
  'run.open': { person: 'browser' },
  // One action sets the interface, the view, the lens and presenting. A family: one command for each view, also for a view that an extension adds.
  'factory.interface.basic': { view: 'factory' },
  'factory.interface.factory': { view: 'factory' },
  'factory.view.': { view: 'factory' },
  'factory.present': { view: 'factory' },
  'factory.present.end': { view: 'factory' },
  'factory.lens.next': { view: 'factory' },
  'factory.lens.none': { view: 'factory' },
  'factory.lens.setup': { view: 'factory' },
  'factory.lens.by': { view: 'factory' },
  'factory.lens.memory': { view: 'factory' },
  'factory.lens.unattended': { view: 'factory' },
  'factory.lens.record': { view: 'factory' },
  'factory.lens.people': { view: 'factory' },
  'factory.lens.waiting': { view: 'factory' },
  'factory.lens.load': { view: 'factory' },
  'factory.lens.cost': { view: 'factory' },
  'factory.lens.time': { view: 'factory' },
  'factory.lens.outcomes': { view: 'factory' },
  'factory.lens.teams': { view: 'factory' },
  // A batch: the action factory with the view, then the playback from the start.
  'factory.stream': { view: 'playback' },
  // Goes to a shape that holds work up: an agent reads which one it is and picks it by the playback.
  // The signs for waiting work and the spotlight are switches of the page of the person: the words `waits` and `spotlight` of the action `view` set them.
  'factory.waits': { view: 'view' },
  'factory.present.spotlight': { view: 'view' },
  'factory.waits.next': { view: 'playback' },
  'factory.waits.previous': { view: 'playback' },
  // Which panels show is of the page of the person.
  'factory.panel': { person: 'hand' },
  'factory.dock': { person: 'hand' },
  // A tool makes a new drawing; it does not put the drawing on the stage of the person.
  'file.new': { tool: 'create_diagram', chat: true },
  // Opens the examples browser for the person; an agent starts a drawing from an example of the same list by the tool ("example"). No tool lists the examples: an id that is not of the list is answered with every id.
  'file.examples': { tool: 'create_diagram', chat: true },
  // Opens the gallery of patterns for the person; an agent reads every pattern with its questions from the catalogue and makes the factory by the tool ("pattern", "answers"). No tool lists the reference factories that the gallery shows beside the patterns.
  'file.patterns': { tool: 'create_diagram', chat: true },
  'file.rename': { op: 'rename' },
  // The server saves what an agent changes at once. A file on the disk of the person is opened and written by their press: a file picker, a download.
  'file.open': { person: 'browser' },
  // An agent asks for either reading where it reads the draw.io file: "asShapes" and "asSankey" of the tool.
  'file.openAsShapes': { tool: 'create_diagram', chat: true },
  'file.openAsSankey': { tool: 'create_diagram', chat: true },
  'file.openInTab': { person: 'browser' },
  'file.save': { person: 'browser' },
  'file.saveAs': { person: 'browser' },
  'file.download': { person: 'browser' },
  'file.downloadSetAside': { person: 'browser' },
  'file.downloadAsFound': { person: 'browser' },
  'file.repairs': { person: 'browser' },
  // The clipboard.
  'file.copyImage': { person: 'browser' },
  'file.copyImage.selection': { person: 'browser' },
  // An agent names the diagram of the workspace that it opens and walks no list of the browser. A diagram that this browser alone keeps, and a file on the disk of the person, have no id in the workspace: those the person opens.
  'file.reopenPrevious': { view: 'openDrawing' },
  'file.recent.1': { view: 'openDrawing' },
  'file.recent.2': { view: 'openDrawing' },
  'file.recent.3': { view: 'openDrawing' },
  'file.recent.4': { view: 'openDrawing' },
  'file.recent.5': { view: 'openDrawing' },
  'file.recent.6': { view: 'openDrawing' },
  'file.recent.7': { view: 'openDrawing' },
  'file.recent.8': { view: 'openDrawing' },
  'file.recent.9': { view: 'openDrawing' },
  // Opens the window of all recent diagrams for the person; an agent reads the diagrams of the workspace from a tool.
  'file.recent.all': { tool: 'list_diagrams', chat: true },
  // Forgets what this browser opened lately, with no way back.
  'file.recent.clear': { person: 'destroys' },
  // Opens the Export window for the person, and no action opens that window on their page; an agent exports by a
  // tool, which the chat of the app does not have. The tool makes every format that the window lists, of the
  // diagram and of each other entry of its switch ("what"). The entry of a take that the page holds is the
  // window's own: the tool exports the recordings that the server keeps.
  'file.export': { tool: 'export_diagram', chat: false },
  // A command for each format of the diagram: the same tool.
  'file.export.png': { tool: 'export_diagram', chat: false },
  'file.export.jpeg': { tool: 'export_diagram', chat: false },
  'file.export.webp': { tool: 'export_diagram', chat: false },
  'file.export.svg': { tool: 'export_diagram', chat: false },
  'file.export.pdf': { tool: 'export_diagram', chat: false },
  'file.export.pptx': { tool: 'export_diagram', chat: false },
  'file.export.mp4': { tool: 'export_diagram', chat: false },
  'file.export.webm': { tool: 'export_diagram', chat: false },
  'file.export.gif': { tool: 'export_diagram', chat: false },
  'file.export.glb': { tool: 'export_diagram', chat: false },
  'file.export.json': { tool: 'export_diagram', chat: false },
  // Opens the window that exports several diagrams for the person; an agent exports them one after the other by the same tool.
  'file.exportSeveral': { tool: 'export_diagram', chat: false },
  // Opens the Export window on the block to paste into a page; an agent makes the block by a tool, which the chat of the app does not have.
  'file.embed': { tool: 'embed_diagram', chat: false },
  // One action frames, zooms and pans, sets the flat or the 3D view and a viewpoint, and goes to a saved view.
  'view.fit': { view: 'view' },
  'view.fitSelection': { view: 'view' },
  'view.2d': { view: 'view' },
  'view.3d': { view: 'view' },
  'view.toggleMode': { view: 'view' },
  'view.top': { view: 'view' },
  'view.front': { view: 'view' },
  'view.side': { view: 'view' },
  'view.iso': { view: 'view' },
  // Dark or light is a switch of the page of the person: the word `theme` of the action sets it.
  'view.theme': { view: 'view' },
  'view.zoomIn': { view: 'view' },
  'view.zoomOut': { view: 'view' },
  'view.zoomReset': { view: 'view' },
  'view.pan.left': { view: 'view' },
  'view.pan.right': { view: 'view' },
  'view.pan.up': { view: 'view' },
  'view.pan.down': { view: 'view' },
  'view.orbit.left': { view: 'view' },
  'view.orbit.right': { view: 'view' },
  'view.orbit.up': { view: 'view' },
  'view.orbit.down': { view: 'view' },
  'view.projection': { view: 'view' },
  'view.panPressed.left': { view: 'view' },
  'view.panPressed.right': { view: 'view' },
  'view.panPressed.up': { view: 'view' },
  'view.panPressed.down': { view: 'view' },
  'view.panPressed.shift': { person: 'hand' },
  'view.saved.1': { view: 'view' },
  'view.saved.2': { view: 'view' },
  'view.saved.3': { view: 'view' },
  'view.saved.4': { view: 'view' },
  'view.saved.5': { view: 'view' },
  'view.saved.6': { view: 'view' },
  'view.saved.7': { view: 'view' },
  'view.saved.8': { view: 'view' },
  'view.saved.9': { view: 'view' },
  'view.showOnlySelection': { view: 'showOnly' },
  'view.showAll': { view: 'showAll' },
  // A person sees the flows that cross a trust boundary stand out; an agent picks them out by selecting them: no action makes a set stand out.
  'threats.crossings': { view: 'select' },
  // What a shape reaches is shown to a person; an agent picks the same shapes and flows out by selecting them.
  'view.reachFrom': { view: 'select' },
  'view.reachTo': { view: 'select' },
  // A reach shown up to one of its steps is the same to an agent: the shapes and flows of that step, selected.
  'view.reachStepOn': { view: 'select' },
  'view.reachStepBack': { view: 'select' },
  // A saved view and the start view are written in the drawing: "start" marks the view that a drawing opens with.
  'view.saveView': { op: 'saveView' },
  'view.startView': { op: 'saveView' },
  'view.startView.clear': { op: 'saveView' },
  // The slow turn that a drawing opens with is a word on its start view: "slowTurn".
  'view.startView.slowTurn': { op: 'saveView' },
  // The grid, the sheets, the shadows, how labels lie and the colour of the canvas are settings of the drawing.
  'view.grid': { op: 'setSettings' },
  // The style of the grid is the setting "gridStyle": null says lines again.
  'view.gridStyle.lines': { op: 'setSettings' },
  'view.gridStyle.dots': { op: 'setSettings' },
  'view.gridStyle.scanlines': { op: 'setSettings' },
  // The colour of the grid is the setting "gridColor": null says the usual colour again.
  'view.gridColour': { op: 'setSettings' },
  'view.snap': { op: 'setSettings' },
  'view.sheets': { op: 'setSettings' },
  'view.bundles': { op: 'setSettings' },
  'view.layersApart': { op: 'setSettings' },
  'view.shadows': { op: 'setSettings' },
  'view.labels': { op: 'setSettings' },
  'view.background.blueprint': { op: 'setSettings' },
  'view.background.paper': { op: 'setSettings' },
  'view.background.graphite': { op: 'setSettings' },
  'view.background.white': { op: 'setSettings' },
  'view.background.black': { op: 'setSettings' },
  // Open the colour and the properties of the canvas for the person; an agent writes the same settings.
  'view.background.custom': { op: 'setSettings' },
  // An agent names the diagram beside the colour, and null takes the colour off it.
  'view.background.onlyHere': { op: 'setSettings' },
  // An agent sends the two colours and the direction of the gradient by the same settings, and null at the second colour takes it off.
  'view.background.gradient': { op: 'setSettings' },
  // The person chooses a file; an agent brings the bytes as the card an upload answered, or names a file of the drawing.
  'view.background.picture': { op: 'setSettings' },
  'view.canvas': { op: 'setSettings' },
  // Which panels and bars show, the simple or the advanced interface and the move arrows are of the page of the person.
  'view.ui': { person: 'hand' },
  'view.panel.side': { person: 'hand' },
  'view.panel.side.fromField': { person: 'hand' },
  'view.panel.layers': { person: 'hand' },
  'view.panel.inspector': { person: 'hand' },
  'view.windowBack': { person: 'hand' },
  'view.buildOnly': { person: 'hand' },
  // The view action record starts a take, stops it, plays it and discards it, and its start turns the tab Record on; the window of kept recordings is the person's, and an agent reads their list by the export of what recording.
  'view.record': { view: 'record' },
  'view.recordings': { person: 'hand' },
  // A take that the list of commands starts or stops is one that the view action record starts or stops.
  'view.record.take': { view: 'record' },
  'view.shell.lean': { person: 'hand' },
  'view.shell.full': { person: 'hand' },
  'view.shell.more': { person: 'hand' },
  'view.shell.bars': { person: 'hand' },
  'view.shell.keepSide': { person: 'hand' },
  'view.shell.keepUnder': { person: 'hand' },
  'view.shell.letters': { person: 'hand' },
  'view.gizmo': { person: 'hand' },
  // Three switches that this browser alone keeps for the person: layers that fade as the view zooms through them,
  // lower layers that show as it zooms in, and readable names.
  'view.dive': { person: 'hand' },
  'view.reveal': { person: 'hand' },
  'view.names': { person: 'hand' },
  // The wireframe of the 3D view is a switch of the page of the person: no drawing and no file holds it.
  'view.wireframe': { person: 'hand' },
  // Whether what moves on the lines holds still is a switch of the page of the person: the word `moving` of the action `view` sets it, and no drawing and no file holds it.
  'view.stopMoving': { view: 'view' },
  'view.fullScreen': { person: 'browser' },
  // The what-ifs of a scenario are written in the drawing: one operation tries, changes, joins and keeps them, and another writes one into the drawing.
  'bottleneck.try': { op: 'setScenario' },
  'bottleneck.play.edit': { op: 'setScenario' },
  'bottleneck.prove': { op: 'setScenario' },
  'bottleneck.keep': { op: 'setScenario' },
  'bottleneck.back': { op: 'setScenario' },
  'bottleneck.join': { op: 'setScenario' },
  'bottleneck.load.stream': { op: 'setScenario' },
  'bottleneck.adopt': { op: 'adoptWhatIf' },
  // Which what-if is on the stage is a field of the action: null for none.
  'bottleneck.none': { view: 'factory' },
  // Goes to the shape that limits the factory, and to its worst moment: an agent reads which and when from a run, and goes there by the playback.
  'bottleneck.go': { view: 'playback' },
  'bottleneck.worst': { view: 'playback' },
  // The thing to try in hand is of the person: an operation names its what-if. What is set aside is kept by this browser alone.
  'bottleneck.play.new': { person: 'hand' },
  'bottleneck.play.previous': { person: 'hand' },
  'bottleneck.play.next': { person: 'hand' },
  'bottleneck.aside': { person: 'hand' },
  // The headings, the card and the table of what was tried are where the keyboard of the person is and what their page shows.
  'bottleneck.find': { person: 'hand' },
  'bottleneck.most': { person: 'hand' },
  'bottleneck.pace': { person: 'hand' },
  'bottleneck.add': { person: 'hand' },
  'bottleneck.again': { person: 'hand' },
  'bottleneck.tried': { person: 'hand' },
  'bottleneck.card': { person: 'hand' },
  // Puts a question in the chat of the person with their agent.
  'bottleneck.ask': { person: 'hand' },
  // The clipboard.
  'bottleneck.copy': { person: 'browser' },
  // What a shape or a connector does in a run is written on it: "factory". The first fix of a finding is such a change: an agent reads it and writes it.
  'build.edit': { op: 'updateShape' },
  'build.fix': { op: 'updateShape' },
  'build.intended': { op: 'updateShape' },
  // Every listed finding at once: one operation marks each that can be left as it is, in every diagram.
  'build.intendedAll': { op: 'markIntended' },
  'build.by.agent': { op: 'updateShape' },
  'build.by.code': { op: 'updateShape' },
  'build.by.person': { op: 'updateShape' },
  'build.usual': { op: 'updateShape' },
  'build.leaveOut': { op: 'updateShape' },
  'build.status.built': { op: 'updateShape' },
  'build.status.planned': { op: 'updateShape' },
  'build.status.borrowed': { op: 'updateShape' },
  'build.status.none': { op: 'updateShape' },
  'build.role.next': { op: 'updateConnector' },
  'build.role.flow': { op: 'updateConnector' },
  'build.role.call': { op: 'updateConnector' },
  'build.role.uses': { op: 'updateConnector' },
  'build.role.link': { op: 'updateConnector' },
  // The office hours and the kinds of work are written in the drawing, each by an operation of its own.
  'build.hours': { op: 'setFactory' },
  'build.kinds': { op: 'setWorkKind' },
  // An agent reads what there is to fix from the factory, finding by finding.
  'build.findings': { tool: 'get_factory', chat: true },
  'build.finding.next': { tool: 'get_factory', chat: true },
  'build.finding.previous': { tool: 'get_factory', chat: true },
  // The clipboard.
  'build.copy': { person: 'browser' },
  // The playback follows a piece of work that an agent names, and picks a shape with its first row.
  'observe.problem.next': { view: 'playback' },
  'observe.problem.previous': { view: 'playback' },
  'observe.work.previous': { view: 'playback' },
  'observe.work.next': { view: 'playback' },
  // The verb "allWork" of the playback lets go of the piece of work that is followed: in Observe by the command,
  // in another view by the run. It does less than the command: it never waits for the hand of the person.
  'observe.allWork': { view: 'playback' },
  'observe.show': { view: 'playback' },
  'observe.pick.selected': { view: 'playback' },
  // The part of the scenario on the stage is a field of the action. Highlighting, and what the bars show, lay a lens on the shapes.
  'observe.part.lead': { view: 'factory' },
  'observe.part.load': { view: 'factory' },
  'observe.look.next': { view: 'factory' },
  'observe.look.all': { view: 'factory' },
  'observe.look.memory': { view: 'factory' },
  'observe.look.people': { view: 'factory' },
  'observe.look.blind': { view: 'factory' },
  'observe.look.between': { view: 'factory' },
  'observe.bars.next': { view: 'factory' },
  'observe.bars.time': { view: 'factory' },
  'observe.bars.cost': { view: 'factory' },
  'observe.fix': { op: 'updateShape' },
  // The list of work is of the page of the person: where the keyboard is, its order, what it folds, its captions and the zoom of its bars.
  'observe.trace': { person: 'hand' },
  'observe.properties': { person: 'hand' },
  'observe.order.failures': { person: 'hand' },
  'observe.order.slowest': { person: 'hand' },
  'observe.order.costliest': { person: 'hand' },
  'observe.fold': { person: 'hand' },
  'observe.captions': { person: 'hand' },
  'observe.zoomRow': { person: 'hand' },
  'observe.zoomFit': { person: 'hand' },
  // The clipboard.
  'observe.copy': { person: 'browser' },
  // One operation makes, renames, copies, keeps and deletes a what-if, changes what a shape does in it, and sets the load and the length of a run.
  'simulate.whatIf.new': { op: 'setScenario' },
  'simulate.whatIf.rename': { op: 'setScenario' },
  'simulate.whatIf.delete': { op: 'setScenario' },
  'simulate.whatIf.duplicate': { op: 'setScenario' },
  'simulate.whatIf.keep': { op: 'setScenario' },
  'simulate.try': { op: 'setScenario' },
  'simulate.push': { op: 'setScenario' },
  'simulate.here': { op: 'setScenario' },
  'simulate.here.reset': { op: 'setScenario' },
  'simulate.here.more': { op: 'setScenario' },
  'simulate.here.fewer': { op: 'setScenario' },
  'simulate.here.slower': { op: 'setScenario' },
  'simulate.here.faster': { op: 'setScenario' },
  'simulate.here.skip': { op: 'setScenario' },
  'simulate.load.stream': { op: 'setScenario' },
  'simulate.load.listed': { op: 'setScenario' },
  'simulate.length.day': { op: 'setScenario' },
  'simulate.length.fullDay': { op: 'setScenario' },
  'simulate.length.week': { op: 'setScenario' },
  'simulate.length.fullWeek': { op: 'setScenario' },
  'simulate.length.month': { op: 'setScenario' },
  'simulate.length.untilDone': { op: 'setScenario' },
  'simulate.whatIf.adopt': { op: 'adoptWhatIf' },
  'simulate.whatIf.previous': { view: 'factory' },
  'simulate.whatIf.next': { view: 'factory' },
  'simulate.whatIf.none': { view: 'factory' },
  // Goes to where work waits most: an agent reads which shape it is and picks it by the playback.
  'simulate.bottleneck': { view: 'playback' },
  // An agent runs a scenario beside another run by a tool and reads both ("compare").
  'simulate.compare.with': { tool: 'run_scenario', chat: true },
  'simulate.swap': { tool: 'run_scenario', chat: true },
  // The table of shapes, the scorecard and the tabs of the results are what the page of the person shows.
  'simulate.shapes': { person: 'hand' },
  'simulate.card': { person: 'hand' },
  'simulate.results.next': { person: 'hand' },
  // The clipboard.
  'simulate.copy': { person: 'browser' },
  // A story is a scenario: one operation adds, words, moves and removes a step, says what a step shows, what else it lights and how a shape looks from it on, and makes or copies a story.
  'story.caption': { op: 'setScenario' },
  'story.addStep': { op: 'setScenario' },
  'story.wayOn.first': { op: 'setScenario' },
  'story.note': { op: 'setScenario' },
  'story.shows': { op: 'setScenario' },
  'story.fold': { op: 'setScenario' },
  'story.deleteStep': { op: 'setScenario' },
  'story.stepEarlier': { op: 'setScenario' },
  'story.stepLater': { op: 'setScenario' },
  'story.removeImpossible': { op: 'setScenario' },
  'story.nameWork': { op: 'setScenario' },
  'story.new': { op: 'setScenario' },
  'story.branch': { op: 'setScenario' },
  'story.retell': { op: 'setScenario' },
  'story.look': { op: 'setScenario' },
  'story.lights': { op: 'setScenario' },
  // Recording turns the presses of the person into steps: an agent adds each step by the operation.
  'story.record': { op: 'setScenario' },
  // Opens the Export window on the story; an agent exports the story by a tool ("what"), in each of the six
  // formats of the window. The chat of the app does not have the tool.
  'story.export': { tool: 'export_diagram', chat: false },
  // Goes to a step by the playback, and to another scenario by the action that sets the scenario in hand.
  'story.problem.next': { view: 'playback' },
  'story.end': { view: 'playback' },
  // The verbs "route" and "stepOnly" of the playback. They do less than the command: the route is named, not
  // turned; they never wait for the hand of the person, and are not done while a film or a picture is made.
  'story.route': { view: 'playback' },
  'story.otherWay': { view: 'factory' },
  // Where the keyboard is, and how a story is told on this page: this browser keeps it.
  'story.steps': { person: 'hand' },
  'story.dim': { person: 'hand' },
  'story.nameTag': { person: 'hand' },
  'story.camera': { person: 'hand' },
  // The clipboard.
  'story.copy': { person: 'browser' },
  // One action sets and clears a breakpoint, clears them all or puts them back, and puts the run at the next arrival at one or back at the stop that it left.
  'debug.breakpoint': { view: 'breakpoint' },
  'debug.breakpoints.clearAll': { view: 'breakpoint' },
  'debug.toBreakpoint': { view: 'breakpoint' },
  'debug.backToBreakpoint': { view: 'breakpoint' },
  // The playback steps the run on and back by one step: it does not choose between over, into and out. It follows a piece of work that an agent names.
  'debug.over': { view: 'playback' },
  'debug.into': { view: 'playback' },
  'debug.out': { view: 'playback' },
  'debug.back': { view: 'playback' },
  'debug.pov': { view: 'playback' },
  // The stepping card and the watch window are what the page of the person shows.
  'debug.card': { person: 'hand' },
  'debug.watch': { person: 'hand' },
  'debug.watchAway': { person: 'hand' },
  // One operation makes, names and moves a phase, and another removes one. When a shape comes in and when it is gone is written on the shape: "phase" and "until".
  'phase.start': { op: 'setPhase' },
  'phase.add': { op: 'setPhase' },
  'phase.rename': { op: 'setPhase' },
  'phase.earlier': { op: 'setPhase' },
  'phase.later': { op: 'setPhase' },
  'phase.remove': { op: 'removePhase' },
  'phase.comesIn': { op: 'updateShape' },
  'phase.leaves': { op: 'updateShape' },
  'phase.always': { op: 'updateShape' },
  // The field "phase" of the view action puts a phase in hand on the canvas of the person: one on, one back, or every phase again.
  'phase.next': { view: 'view' },
  'phase.back': { view: 'view' },
  'phase.everything': { view: 'view' },
  // The window of the phases and its chip are what the page of the person shows, and where.
  'phase.window': { person: 'hand' },
  'phase.windowHide': { person: 'hand' },
  'phase.windowMove': { person: 'hand' },
  'phase.windowHome': { person: 'hand' },
  'phase.chipCorner': { person: 'hand' },
  // Back and forward go through the places that the person visited: their page alone knows them.
  'visited.back': { person: 'hand' },
  'visited.forward': { person: 'hand' },
  // The flags on what somebody else changed are kept by the page alone: going to the next one and clearing them are of that page.
  'flags.next': { person: 'hand' },
  'flags.clear': { person: 'hand' },
  // The team of a shape is a fact written on it: "factory".
  'teams.set': { op: 'updateShape' },
  // Opens the list of every decision of the drawing for the person; an agent reads the same list by the tool: its outline says each decision by its tag, its state, what was decided and what it is about, and its JSON holds each record whole. No action opens the window on the page of the person.
  'decisions.open': { tool: 'get_diagram', chat: true },
  // Opens the form of a new decision for the person; an agent writes the decision.
  'decisions.add': { op: 'setDecision' },
  // The clipboard.
  'decisions.copy': { person: 'browser' },
  // Downloads: the design document, the business case and the definition, each as a file.
  'deliver.document.save': { person: 'browser' },
  'deliver.case.save': { person: 'browser' },
  'definition.save': { person: 'browser' },
  // Opens the design document for the person; an agent takes its text by the tool that exports ("document" as
  // "md"), which the chat of the app does not have. The tool does less than the window: it makes the text alone.
  // What a person types into the window an agent writes by setFactory ("cover"); the file with its pictures and
  // the sections they choose are the window's.
  'deliver.document': { tool: 'export_diagram', chat: false },
  // What a shape stands for in AWS is a fact written on it: "factory".
  'aws.standsFor': { op: 'updateShape' },
  // The explanation of a shape is a field of the shape; an agent names the shapes that are alike.
  // The words of a sticky note are its label.
  'note.edit': { op: 'updateShape' },
  'explain.write': { op: 'updateShape' },
  'explain.remove': { op: 'updateShape' },
  'explain.applySimilar.type': { op: 'updateShape' },
  'explain.applySimilar.shape': { op: 'updateShape' },
  'explain.applySimilar.text': { op: 'updateShape' },
  'explain.applySimilar.colour': { op: 'updateShape' },
  // An agent reads the extensions by a tool. Adding one from a file is a file picker.
  'extend.manage': { tool: 'get_extensions', chat: true },
  // The list ends with what no tool makes and where its steps are: what the window of Help says.
  'help.extend': { tool: 'get_extensions', chat: true },
  'extend.addFile': { person: 'browser' },
  // The font is the word "font" of a style: of updateShape for the name or the words of a shape, of updateConnector for the label of a connector, of updateWhere for many. The way of the icons is "iconMode" of the style of a shape. For the whole drawing an agent changes every shape that matches, in every diagram.
  'look.font.mono': { op: 'updateShape' },
  'look.font.usual': { op: 'updateShape' },
  'look.icons.mono': { op: 'updateShape' },
  'look.icons.made': { op: 'updateShape' },
  'look.icons.mono.all': { op: 'updateWhere' },
  'look.icons.made.all': { op: 'updateWhere' },
  'look.icons.outline': { op: 'updateShape' },
  'look.icons.outline.all': { op: 'updateWhere' },
  // How the name of one shape is shown, whatever the drawing says: style.labelMode, and null for as the drawing has it; over the whole drawing by updateWhere.
  'look.label.billboard': { op: 'updateShape' },
  'look.label.flat': { op: 'updateShape' },
  'look.label.drawing': { op: 'updateShape' },
  'look.label.drawing.all': { op: 'updateWhere' },
  // The title of a zone on a tab: style.titleAs, "tab" to lay it, "corner" or null to take it off.
  'look.zoneTitle.tab': { op: 'updateShape' },
  // The sign that the first line of one shape keeps: style.prompt, and null to take it off; the label follows in the same operation.
  'look.prompt.sign': { op: 'updateShape' },
  'look.prompt.none': { op: 'updateShape' },
  // The colours of the label of one shape: style.inks, "shell" for commands and answers in two colours, "code" for comments, quoted text and numbers each in a colour of its own, "none" or null for one colour.
  'look.inks.shell': { op: 'updateShape' },
  'look.inks.none': { op: 'updateShape' },
  // The look of the whole drawing, and how far the rest steps back while a step is lit, are settings of the drawing: "palette" and "dimLevel".
  'look.drawing.dark': { op: 'setSettings' },
  'look.drawing.neon': { op: 'setSettings' },
  'look.drawing.none': { op: 'setSettings' },
  'look.stepBack.auto': { op: 'setSettings' },
  'look.stepBack.more': { op: 'setSettings' },
  'look.stepBack.less': { op: 'setSettings' },
  // A connector from a shape back to itself says its logic in a field of the connector: "logic".
  'loop.while': { op: 'updateConnector' },
  'loop.recursive': { op: 'updateConnector' },
  'loop.none': { op: 'updateConnector' },
  // Open a chooser for the person; an agent writes what the chooser writes: the colours, the kind and the shape that another is put in.
  'shape.colours': { op: 'updateShape' },
  'shape.coloursAsDrawn': { op: 'updateShape' },
  'shape.turnInto': { op: 'updateShape' },
  'shape.setState': { op: 'updateShape' },
  'shape.putIn': { op: 'updateShape' },
  // Offers the shapes that go with a shape; an agent adds a shape and connects it.
  'suggest.open': { op: 'addShape' },
  // Whether those offers come by themselves beside a new shape is kept by this browser alone.
  'suggest.switch': { person: 'hand' },
  // The card of a shape is opened with the keyboard of the person in it.
  'whatIs.open': { person: 'hand' },
  // Where the keyboard is, and the right-click menu, are of the hand of the person.
  'focus.next': { person: 'hand' },
  'focus.previous': { person: 'hand' },
  'focus.layers': { person: 'hand' },
  'focus.properties': { person: 'hand' },
  'focus.stage': { person: 'hand' },
  'stage.menu': { person: 'hand' },
  // The size of the text of the interface and what the wheel does are kept by this browser alone.
  'settings.textLarger': { person: 'hand' },
  'settings.textSmaller': { person: 'hand' },
  'settings.textUsual': { person: 'hand' },
  'settings.scrollZooms': { person: 'hand' },
  'settings.scrollPans': { person: 'hand' },
  'settings.scrollByDevice': { person: 'hand' },
  // Opens Settings at the text sizes of the drawing for the person; an agent writes the same three settings: "shapeFontSize", "connectorFontSize" and "layerFontSize". No action opens Settings on the page of the person.
  'settings.drawingTextSizes': { op: 'setSettings' },
  // Opens Settings at what is saved with the drawing for the person; an agent writes the same four settings: the look ("palette") and the three text sizes. No action opens Settings on the page of the person.
  'settings.thisDrawing': { op: 'setSettings' },
  // A tool makes a new drawing; it does not put the drawing on a tab of the person.
  'tabs.new': { tool: 'create_diagram', chat: true },
  // The same tool makes a copy of a whole drawing ("copyOf"); the copy is a new drawing of the workspace.
  'tabs.duplicate': { tool: 'create_diagram', chat: true },
  // Which tabs stand, which are pinned and which is in front are of the page of the person.
  'tabs.close': { person: 'hand' },
  'tabs.closeOthers': { person: 'hand' },
  'tabs.closeRight': { person: 'hand' },
  'tabs.pin': { person: 'hand' },
  'tabs.unpin': { person: 'hand' },
  'tabs.next': { person: 'hand' },
  'tabs.previous': { person: 'hand' },
  'tabs.go.1': { person: 'hand' },
  'tabs.go.2': { person: 'hand' },
  'tabs.go.3': { person: 'hand' },
  'tabs.go.4': { person: 'hand' },
  'tabs.go.5': { person: 'hand' },
  'tabs.go.6': { person: 'hand' },
  'tabs.go.7': { person: 'hand' },
  'tabs.go.8': { person: 'hand' },
  'tabs.go.9': { person: 'hand' },
  // The microphone.
  'voice.listen': { person: 'browser' },
  // Whether the answers of the agent are read aloud is kept by this browser alone.
  'voice.aloud': { person: 'hand' },
  // What is sent to a speech service goes at a press of the person, one answer at a time.
  'voice.answerOnce': { person: 'sends' },
  'voice.answerOnce.cartesia': { person: 'sends' },
  // The action "open" puts one of six windows on the page of the person, by the door of the command. It does less
  // than the command: it never closes a window (the commands of the shortcuts, of the list of tutorials and of
  // Settings are switches: the same command closes the window again); it opens over no window that stands; and
  // the agent of the chat of the app is held to a turn that the person typed.
  'help.shortcuts': { view: 'open' },
  'help.tutorials': { view: 'open' },
  // The command goes to the next tutorial of the view in hand. The action starts no tutorial: the agent names one, and the list opens at its row.
  'help.learnView': { view: 'open' },
  // A family: one command for each tutorial, which starts it. The action opens the list at its row and starts none.
  'help.tutorial.': { view: 'open' },
  'file.openFactoryFolder': { view: 'open' },
  'file.settings': { view: 'open' },
  'roadmap.show': { view: 'open' },
  // The picture of the explanation of the selected item, shown large.
  'explain.showPicture': { view: 'open' },
  // Settings at one of its parts: the action names the part.
  'settings.zoneWalls': { view: 'open' },
  'settings.cardStay': { view: 'open' },
  'settings.connections': { view: 'open' },
  'settings.iconPacks': { view: 'open' },
  'settings.textSize': { view: 'open' },
  'voice.hearing': { view: 'open' },
  'voice.choose': { view: 'open' },
}

const OWED: AgentWayTable['owed'] = {
  'insert.block': 'unplanned',
  'edit.redo': 'unplanned',
  'arrange.lanes.team': 'unplanned',
  'arrange.lanes.back': 'unplanned',
  // "fromPhase" of updateShape writes what a shape says from a later phase on. No action takes a word of a phase back by its name, or makes every phase draw what one draws.
  'phase.takeBack': 'fromPhase',
  'phase.same': 'fromPhase',
  // The business case is made on the page of the person: no tool, no route of the server and no command of the command line makes it.
  'deliver.case': 'noDoor',
  // Plays a recorded request on the stage: no action plays one.
  'aws.playRecorded': 'unplanned',
}

const FAMILIES: AgentWayTable['families'] = ['insert.concept.', 'theme.', 'brand.lay.', 'help.tutorial.', 'factory.view.', 'sankey.bend.']

export const AGENT_WAYS: AgentWayTable = { ways: WAYS, owed: OWED, families: FAMILIES }

/**
 * What the table says of a command: its way, or the word of what it waits for; undefined where it says nothing.
 * The id itself is asked first, then the longest family that the id begins with.
 */
export function agentWayOf(id: string, table: AgentWayTable = AGENT_WAYS): AgentWay | { readonly owed: OwedWord } | undefined {
  const family = table.families.filter((start) => id.startsWith(start)).sort((a, b) => b.length - a.length)[0]
  for (const key of family === undefined ? [id] : [id, family]) {
    if (Object.hasOwn(table.ways, key)) return table.ways[key]
    if (Object.hasOwn(table.owed, key)) return { owed: table.owed[key] }
  }
  return undefined
}
