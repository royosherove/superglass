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
export type OwedWord = 'copy' | 'align' | 'tidy' | 'picture' | 'points' | 'moveInto' | 'linkTo' | 'packShape' | 'raise' | 'unplanned'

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
  /** The namespaces (the letters of an id before its first dot) whose commands have no rows. */
  readonly unclassed: readonly string[]
}

const WAYS: AgentWayTable['ways'] = {
  // The tools of the pointer are of the person's hand. What the Connector tool is for, an agent does by connecting.
  'tool.select': { person: 'hand' },
  'tool.hand': { person: 'hand' },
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
  'select.sameKind': { view: 'select' },
  'select.byName': { view: 'select' },
  'diagram.open': { view: 'openDiagram' },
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
  // The arch and the shadow of a person are a trip of the loop for an agent: "hidden" says which.
  'edit.homeLoop.hideArch': { op: 'updateLoop' },
  'edit.homeLoop.hideShadow': { op: 'updateLoop' },
  // The text of a trip of a loop is a field of the loop for an agent: "outLabel" and "backLabel".
  'edit.homeLoop.textOut': { op: 'updateLoop' },
  'edit.homeLoop.textBack': { op: 'updateLoop' },
  // The plain shape of a loop is a loop that says no width for an agent: "wide" as null.
  'edit.homeLoop.plainShape': { op: 'updateLoop' },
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
  // A family: one command for each shape of the catalogue.
  'insert.concept.': { op: 'addShape' },
  'edit.undo': { tool: 'undo_change', chat: true },
  // Says only why Undo has nothing to undo: it has the key of Undo, and its row.
  'edit.undo.previousDiagram': { tool: 'undo_change', chat: true },
  'edit.delete': { op: 'removeShape' },
  // Cut is a batch: copyShapes with "into", then removeShape of the originals. Copy and Paste are one copyShapes.
  'edit.cut': { op: 'copyShapes' },
  'edit.copy': { op: 'copyShapes' },
  'edit.paste': { op: 'copyShapes' },
  'edit.duplicate': { op: 'copyShapes' },
  'edit.text': { op: 'updateShape' },
  'edit.drop': { op: 'addShape' },
  'edit.name': { op: 'updateShape' },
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
  'arrange.shapes.right': { op: 'layout' },
  'arrange.shapes.down': { op: 'layout' },
  'arrange.layer.right': { op: 'layout' },
  'arrange.layer.down': { op: 'layout' },
  'style.bold': { op: 'updateShape' },
  'style.italic': { op: 'updateShape' },
  'style.fontLarger': { op: 'updateShape' },
  'style.fontSmaller': { op: 'updateShape' },
  'style.cycleDash': { op: 'updateConnector' },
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
  // The cut writes nothing in the drawing: it is a way of looking.
  'layer.cut': { view: 'focusLayers' },
  // Hiding a layer in one window writes nothing in the drawing either: an agent hides layers on the page with the same action.
  'layer.hideHere': { view: 'focusLayers' },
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
  'layer.deleteTicked': { op: 'removeLayer' },
  // The ticks of the Layers pane are the person's: an operation names its layers.
  'layer.tick': { person: 'hand' },
  'layer.tickAll': { person: 'hand' },
  'layer.tickNone': { person: 'hand' },
  'layer.sheetSolid': { op: 'updateLayer' },
  'layer.sheetOutline': { op: 'updateLayer' },
  'layer.sheetsSeeThrough': { op: 'updateLayer' },
  'layer.spreadMore': { op: 'setSettings' },
  'layer.spreadLess': { op: 'setSettings' },
}

const OWED: AgentWayTable['owed'] = {
  'diagram.moveInto': 'moveInto',
  'insert.block': 'unplanned',
  // A family: the shapes of a pack that a person copied. No operation takes such a shape.
  'insert.concept.x-': 'packShape',
  'edit.redo': 'unplanned',
  'arrange.alignLeft': 'align',
  'arrange.alignRight': 'align',
  'arrange.alignTop': 'align',
  'arrange.alignBottom': 'align',
  'arrange.alignCenterX': 'align',
  'arrange.alignCenterZ': 'align',
  'arrange.distributeX': 'align',
  'arrange.distributeZ': 'align',
  'arrange.matchSize': 'align',
  'arrange.tidyConnectors': 'tidy',
  'arrange.lanes.team': 'unplanned',
  'arrange.lanes.back': 'unplanned',
  // Room under a layer on the stage is kept by the page alone: no operation and no action lays it.
  'layer.raise': 'raise',
  'layer.letDown': 'raise',
  'layer.putAllBack': 'raise',
  // The point of a loop in hand is of the person's hand, and no operation writes a point of a loop.
  'edit.homeLoop.addPoint': 'points',
  'edit.homeLoop.point.remove': 'points',
  'edit.homeLoop.point.nudge.left': 'points',
  'edit.homeLoop.point.nudge.right': 'points',
  'edit.homeLoop.point.nudge.up': 'points',
  'edit.homeLoop.point.nudge.down': 'points',
  'edit.homeLoop.point.nudgeBig.left': 'points',
  'edit.homeLoop.point.nudgeBig.right': 'points',
  'edit.homeLoop.point.nudgeBig.up': 'points',
  'edit.homeLoop.point.nudgeBig.down': 'points',
}

const FAMILIES: AgentWayTable['families'] = ['insert.concept.', 'insert.concept.x-']

const UNCLASSED: AgentWayTable['unclassed'] = [
  'agent',
  'aws',
  'bottleneck',
  'build',
  'debug',
  'decisions',
  'definition',
  'deliver',
  'explain',
  'extend',
  'factory',
  'file',
  'flags',
  'flow',
  'focus',
  'help',
  'look',
  'loop',
  'observe',
  'phase',
  'roadmap',
  'run',
  'scenario',
  'settings',
  'shape',
  'simulate',
  'stage',
  'startEnd',
  'story',
  'suggest',
  'tabs',
  'teams',
  'theme',
  'view',
  'visited',
  'voice',
  'whatIs',
]

export const AGENT_WAYS: AgentWayTable = { ways: WAYS, owed: OWED, families: FAMILIES, unclassed: UNCLASSED }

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
