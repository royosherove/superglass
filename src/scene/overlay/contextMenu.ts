import { CROSSING } from '../../commands/defs/crossesWords'
import { REACH } from '../../commands/defs/threatReachWords'
import { whyNoGradient } from '../../commands/defs/gradientCommand'
import { GRADIENT_COMMAND, NO_GRADIENT_HERE } from '../../commands/defs/gradientWords'
import { ADD_HOME_LOOP, HIDE_LOOP_PART, twoShapesAlone } from '../../commands/defs/homeLoop'
import { LOOP_COLOURS, REVERSE_LOOP } from '../../commands/defs/homeLoopChange'
import { ADD_POINT, PLAIN_SHAPE } from '../../commands/defs/homeLoopShape'
import { ADD_POINT_ROW, COLOUR_ROW, HIDE_ROW, LOOP_MENU, PLAIN_ROW, REVERSE_ROW, TEXT_ROW } from '../../commands/defs/homeLoopWords'
import type { LoopPart } from '../../commands/defs/homeLoopWords'
import { PICTURE_FILL_COMMAND } from '../../commands/defs/pictureFillWords'
import { hasOwnPicture, hasStandingPicture } from '../../commands/defs/standPicture'
import { LAY_FLAT, STAND_UP } from '../../commands/defs/standPictureWords'
import { pickedSankeys, SANKEY_BACK, SANKEY_COLOURS_CHOICES, SANKEY_COPY_TABLE, SANKEY_PLAIN, SANKEY_SELECT_WHOLE, SANKEY_STEPS, SANKEY_STRAIGHTEN, SANKEY_STYLE_CHOICES, SANKEY_TIDY, undrawnColours, undrawnStyles } from '../../commands/defs/sankey'
import type { LookChoice, UndrawnWord } from '../../commands/defs/sankey'
import { SANKEY_ADD } from '../../commands/defs/sankeyAddId'
import { AMOUNT_ROW, BACK_ROW, COLOURS_ROW, COPY_TABLE_ROW, fromNewer, PLAIN_CONNECTOR_ROW, SANKEY, SELECT_WHOLE, STEPS_ROW, STRAIGHTEN_ROW, STYLE_ROW, TIDY_ROW } from '../../commands/defs/sankeyWords'
import { keyLandsOn } from '../../commands/layerSend'
import { inputHeld } from '../../commands/registry'
import { RENAME } from '../../commands/renameId'
import { EDIT_LABEL } from '../../commands/renameWords'
import { doerWords } from '../../factory/words'
import { BASIC_KINDS, KINDS } from '../../model/defaults'
import { similarNodes, subDiagramsOf } from '../../model/diagrams'
import type { SimilarBy } from '../../model/diagrams'
import { snap } from '../../model/geometry'
import { isOneGroup } from '../../model/group'
import { isNodeEditable, layerById, layerElevation } from '../../model/layers'
import { addressLinkedBy, OPEN_LINKED, opensItsLink } from '../../model/linkedDiagram'
import type { Doer, ID, NodeItem, ShapeKind, SubDiagram } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { takeLayerOfPlace } from '../../store/partOfPage'
import { stands } from '../../store/stands'
import { useUI } from '../../store/uiStore'
import { explainRows } from '../../ui/explain/menuRows'
import { NOTE_EDIT } from '../../ui/noteDoc/noteDocCommands'
import { GROUP, UNGROUP } from '../../ui/groups/commands'
import { insideRows } from '../../ui/inside/insideMenu'
import { hasWorkspace } from '../../ui/insideCopy/insideCopyCommands'
import { PUT_COPY, UPDATE_COPY } from '../../ui/insideCopy/insideCopyWords'
import { moveToLayer } from '../../ui/inspector/edits'
import { isChecking } from '../../ui/linked/asking'
import { inPlace, useMetCopies } from '../../ui/linked/opened'
import { pressedFor } from '../../ui/linked/rowPress'
import { yesStands } from '../../ui/linked/standingYes'
import { COPY_ROWS } from '../../ui/linked/words'
import { WORK_MARK } from '../../ui/workMark/ids'
import { breakpointRows, clearAllRows } from '../../ui/breakpoints/menuRows'
import { AMOUNT_COMMAND } from '../../ui/chrome/sankeyPicked'
import { laterRows } from '../../ui/phases/menuRows'
import { startEndRows } from '../../ui/startEnd/menuRows'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { PUT_IN } from '../../ui/putIn/commands'
import { EDIT_OPTIONS } from '../../ui/shapeOptions/commands'
import { TURN_INTO } from '../../ui/turnInto/commands'
import { screenToPlane } from '../bridge'
import { goInsideByClick } from '../clickGoesInside'
import { newTextLook } from '../interaction/newText'
import { canvasRows, withSample } from './canvasRows'
import { diagramPlace, quoteName } from './diagramPlace'
import { connectorsOf, LINK_ROLES, roleInForce, writeRole } from './linkRole'
import { chordOf, choices, command, grouped, inFactory, ofRegistry, pointAt, present, SEPARATOR, submenu, titled } from './menuRows'
import type { MenuTarget, Point } from './menuTarget'
import { keyHint, notify } from './notify'
import { EXPLAIN_AND_PLAY, MORE } from './shapeMenuWords'

/**
 * What the stage's context menu offers for the thing that was right-clicked (see menuTarget.ts for how that
 * thing is found). Build the menu after the target has been selected: the entries act on the selection.
 *
 * Almost every entry is a registry command, so the menu shows the same shortcut the keyboard uses and is greyed
 * out exactly when the command is. The exceptions are the two things only a pointer can say:
 * which layer to move to, and where on the stage a new shape should go.
 *
 * In the AI factory interface (docs/design/ai-factory-spec.md, 8.8) a connector's menu leads with "This is"
 * (Hand-off, Call, Uses, Relation: the words of the Design tab) and a shape's has the rows of what it does in a
 * run. Who does it depends on the view that is open:
 *
 * - **Build**: every one of these entries is a command of the registry and nothing else (`ofRegistry`). Its
 *   words are the command's title, so the menu, the palette and the cheat sheet cannot differ; its chord, its
 *   tick and the reason it is greyed with are the command's own; a command that is not registered leaves its
 *   entry out. A shape's menu has the view's group: "Done by" (`build.by.*`),
 *   `build.addNext` and `build.leaveOut`; the empty stage has `build.block`. The menu writes nothing itself.
 * - **Story, Simulate, Observe**: Build's commands cannot run there, so "This is" writes the role itself, by
 *   the one function that says what a role changes (`writeRole` in linkRole.ts, over Build's `roleChange`).
 * - **Every view, and Basic**: a shape's menu leads with "Rename" and then "Options…",
 *   each the command's own row (`titled`); a connector's has the same two, and says "Edit label" for the first.
 * - **Every view**: a shape's menu can make a scenario from what is here, the shared `scenario.fromHere`. And
 *   the chord beside any entry, new or old, is one that works with the keys as they are set (`chordOf`).
 *
 * In Basic the menus are what they were, and nothing of a factory is read.
 *
 * A shape's menu is short: ten rows at the most at its first level, so that in a window as low as a laptop's it
 * has room over the shape's toolbar or under it and never has to lie on it (ui/kit/placement.ts: `clearOf`). What
 * a person reaches for most stands there; everything else stands one level down, under a name that says what it
 * holds: "Explain and play" (the shape's explanation, what it does in a run, its breakpoint) and "More".
 */

/** True in the AI factory interface while Build is the view that is open: where the Build view's commands run. */
function inBuild(): boolean {
  return inFactory() && useUI.getState().factoryView === 'build'
}

/* ------------------------------------------------------------------ shapes */

function moveToLayerItems(nodeIds: readonly ID[]): MenuActionItem[] {
  const { doc } = useDoc.getState()
  const nodes = nodeIds.map((id) => doc.nodes[id]).filter(Boolean)
  const movable = nodes.filter((n) => isNodeEditable(doc, n))
  const home = nodes.length > 0 && nodes.every((n) => n.layerId === nodes[0].layerId) ? nodes[0].layerId : null
  // The layers that the two keys would land the selection on, a floor above and a floor below, are one keystroke away; show which.
  const byKey = new Map<ID | null, string>()
  if (home) {
    byKey.set(keyLandsOn(nodeIds, 1), 'layer.sendUp')
    byKey.set(keyLandsOn(nodeIds, -1), 'layer.sendDown')
  }

  // Top of the stack first, the way the layers are stacked on screen.
  return doc.layers
    .map((layer): MenuActionItem => {
      const key = byKey.get(layer.id)
      return {
        id: layer.id,
        label: layer.name,
        checked: layer.id === home,
        shortcut: key ? chordOf(key) : undefined,
        disabled: movable.length === 0 || layer.locked || layer.id === home,
        // The bar's own door: a hidden layer is shown first, in the same undo step, and one sentence says what was done.
        onSelect: () =>
          moveToLayer(
            movable.map((n) => n.id),
            layer.id,
          ),
      }
    })
    .reverse()
}

/** The ways a shape's diagram can be handed to the shapes that are like it, as the menu words them. */
const SIMILAR: ReadonlyArray<{ by: SimilarBy; label: string }> = [
  { by: 'type', label: 'Shapes of the same type' },
  { by: 'shape', label: 'Shapes of the same shape' },
  { by: 'text', label: 'Shapes with the same text' },
  { by: 'colour', label: 'Shapes of the same colour' },
]

/**
 * The entries about the copy that the workspace keeps of the diagram a Diagram shape links to by a web address:
 * whether it has changed online, whether the app checks that by itself when the person goes inside the shape
 * (ticked while it does), and, where the page knows of them, the changed diagram and the copy before the last
 * update; last, where the page has met a copy, forgetting it. Each runs its command, which nothing but a
 * person's press runs.
 */
function copyRows(node: NodeItem, at: Point): MenuItem[] {
  const asked = addressLinkedBy(node)
  if (!asked) return []
  const met = useMetCopies.getState().met[asked.address]
  // A row names the host of the address it was worded for, and hands that address to its command at the press.
  const row = (id: string, label: string, extra?: Partial<MenuActionItem>): MenuItem => {
    const made = command(id, label, at, extra)
    return { ...made, onSelect: (click) => pressedFor(asked.address, () => made.onSelect?.(click)) }
  }
  return [
    row('diagram.checkLinked', isChecking(asked.address) ? COPY_ROWS.stop(asked.host) : COPY_ROWS.check(asked.host)),
    row('diagram.itselfLinked', COPY_ROWS.itself(asked.host), { checked: yesStands(asked.address) }),
    ...(met?.changed ? [row('diagram.updateLinked', COPY_ROWS.update(asked.host))] : []),
    ...(met?.previous ? [row('diagram.previousLinked', COPY_ROWS.previous(asked.host, inPlace(met)))] : []),
    ...(met ? [row('diagram.forgetLinked', COPY_ROWS.forget(asked.host))] : []),
  ]
}

const diagramIn = (node: NodeItem): SubDiagram | undefined => (node.explodesTo ? subDiagramsOf(useDoc.getState().doc)[node.explodesTo] : undefined)

/** The row that puts a copy of a diagram of the workspace inside the shape. A page with no workspace has none to copy: the row is not there, and the list of commands says why. */
const putCopyRow = (at: Point): MenuItem[] => (hasWorkspace() ? present([ofRegistry(PUT_COPY, at)]) : [])

/**
 * The entries about the diagram inside a shape (the one it explodes into). A shape without one is offered one;
 * a shape with one can open it, share it with the shapes that are like it, or give it up. The first is the one
 * that opens: the menu shows it at its first level, and every other one level down.
 */
function diagramItems(node: NodeItem, at: Point): MenuItem[] {
  const { doc } = useDoc.getState()
  const inside = diagramIn(node)
  // Opening makes the diagram the first time, so one command serves both and both entries say "Open"; the
  // words after it say whether there is a diagram to go into yet. Not "Create a diagram inside": in the
  // properties panel, the selection toolbar and the View menu those words run `diagram.create`, which adds an
  // empty diagram and stays where it is, and this entry goes in (visual-chrome-2).
  if (!inside) return [command('diagram.open', opensItsLink(node) ? OPEN_LINKED : 'Open a new diagram inside', at), ...copyRows(node, at)]

  const similar = SIMILAR.map(({ by, label }): MenuActionItem => {
    // How many shapes choosing this would change, so the choice can be made without counting them on the
    // stage. Shapes that already open this diagram are not among them: there is nothing left to do for those.
    const count = similarNodes(doc, node, by).filter((other) => other.explodesTo !== inside.id).length
    const item = command(`diagram.applySimilar.${by}`, `${label} (${count})`, at)
    return count === 0 ? { ...item, disabled: true } : item
  })
  const open = command('diagram.open', 'Open the diagram inside', at)
  return [
    // Chosen by a click with Ctrl held (Cmd on a Mac), the row gives the diagram its tab as well.
    { ...open, onSelect: (click) => goInsideByClick(click, node.id, () => open.onSelect?.()) },
    // The same diagram with a tab of its own on the strip: greyed with its reason where no tab can be laid.
    ...present([ofRegistry('diagram.openInTab', at)]),
    // There on a copy alone, and on a page with a workspace to read its original from.
    ...(inside.copyOf !== undefined && hasWorkspace() ? present([ofRegistry(UPDATE_COPY, at)]) : []),
    submenu('similar', 'Use this diagram for', similar),
    ...putCopyRow(at),
    command('diagram.remove', 'Remove the diagram inside', at, { danger: true }),
    // Its diagram can come back onto this one (ui/wrap): there with its command, greyed with its reason.
    ...present([ofRegistry('diagram.unwrap', at, { label: 'Unwrap' })]),
  ]
}

/**
 * An entry of the AI factory that the menu does itself, in the views where the Build view's command for it
 * cannot run. Greyed, and idle, while the editor takes no editing at all.
 */
function own(id: string, label: string, at: Point, run: () => void, extra?: Partial<MenuActionItem>): MenuActionItem {
  return {
    id,
    label,
    disabled: inputHeld(),
    onSelect: () => {
      pointAt(at)
      if (!inputHeld()) run()
    },
    ...extra,
  }
}

/** Who can do the work at a shape, in the order the submenu "Done by" lists them. */
const DOERS: readonly Doer[] = ['agent', 'code', 'person']

/** "An agent", "Code", "A person": the words of the Design tab's "Done by". */
function doerLabel(by: Doer): string {
  const words = doerWords(by)
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * AI factory: what a shape's menu has about a run, a group of "Explain and play". While Build is open, that
 * view's commands: who does the work ("Done by"), what usually comes next, and "Leave it out of runs". In every
 * view, the one way to make a scenario from what is here (`scenario.fromHere`, the specification's 2.4). Each is
 * its command and nothing else: one that is not registered is left out, one that cannot run for this selection
 * is greyed and says why (who does the work, at a shape that does none).
 */
function runItems(at: Point): MenuItem[] {
  const ofView = inBuild()
    ? (() => {
        const doers = present(DOERS.map((by) => ofRegistry(`build.by.${by}`, at, { label: doerLabel(by), choice: true })))
        return present([
          doers.length > 0 ? choices('doer', 'Done by', doers) : undefined,
          ofRegistry('build.addNext', at),
          ofRegistry('build.leaveOut', at),
        ])
      })()
    : []
  return [...ofView, ...present([ofRegistry('scenario.fromHere', at)])]
}

/**
 * The rows of one word of a Sankey's look: each choice that this build draws as its command's row, ticked where
 * every picked Sankey says it. A word of a newer version stands under them as text, ticked and greyed, and says
 * what is drawn in its place.
 */
function lookRows(at: Point, door: string, choices: readonly LookChoice<string>[], newer: readonly UndrawnWord[]): MenuItem[] {
  const drawn = present(choices.map(({ id, name }) => ofRegistry(id, at, { label: name, choice: true })))
  return [...drawn, ...newer.map(({ word, all, drawnAs }): MenuActionItem => ({ id: `sankey.${door}.${word}`, label: word, checked: all, disabled: true, description: fromNewer(drawnAs) }))]
}

/**
 * The row “Sankey” of a bar and of a band: the styles, the colours and “Steps down in 3D”, then what is done
 * with the whole Sankey: its order tidied, its amounts copied as a table, all of it selected. No row where
 * nothing of a Sankey is picked.
 */
function sankeyRows(at: Point): MenuItem[] {
  if (pickedSankeys().length === 0) return []
  const style = submenu('sankeyStyle', STYLE_ROW, lookRows(at, 'style', SANKEY_STYLE_CHOICES, undrawnStyles()))
  const colours = submenu('sankeyColours', COLOURS_ROW, lookRows(at, 'colours', SANKEY_COLOURS_CHOICES, undrawnColours()))
  const whole = present([ofRegistry(SANKEY_TIDY, at, { label: TIDY_ROW }), ofRegistry(SANKEY_COPY_TABLE, at, { label: COPY_TABLE_ROW }), ofRegistry(SANKEY_SELECT_WHOLE, at, { label: SELECT_WHOLE })])
  return [submenu('sankey', SANKEY, [style, colours, ...present([ofRegistry(SANKEY_STEPS, at, { label: STEPS_ROW })]), ...whole])]
}

/**
 * The rows of a band alone, above “Reverse”: a bent band made straight (only while a picked band says a bend:
 * then the command can run), which band of a ring goes back (ticked on the one that does, greyed with its
 * reason on a band that closes no ring), and the band made a plain connector. No row where no band is picked.
 */
function bandRows(at: Point): MenuItem[] {
  if (pickedSankeys().length === 0) return []
  const straighten = present([ofRegistry(SANKEY_STRAIGHTEN, at, { label: STRAIGHTEN_ROW })]).filter((row) => !row.disabled)
  return [...straighten, ...present([ofRegistry(SANKEY_BACK, at, { label: BACK_ROW }), ofRegistry(SANKEY_PLAIN, at, { label: PLAIN_CONNECTOR_ROW })])]
}

/** The way up for a shape with an SVG picture of its own, the way back for one whose picture stands; no row for any other. */
function standRow([node, ...more]: readonly NodeItem[], at: Point): MenuActionItem | undefined {
  if (!node || more.length > 0) return undefined
  if (hasOwnPicture(node)) return ofRegistry(STAND_UP, at)
  return hasStandingPicture(node) ? ofRegistry(LAY_FLAT, at) : undefined
}

function shapeMenu(at: Point): MenuItem[] {
  const { doc } = useDoc.getState()
  const { nodeIds, edgeIds } = useUI.getState().selection
  const nodes = nodeIds.map((id) => doc.nodes[id]).filter(Boolean)
  const allLocked = nodes.length > 0 && nodes.every((n) => n.locked)
  const several = nodes.length >= 2
  // A diagram belongs inside one shape. With more than that one shape selected there is no saying whose is
  // meant, and the commands refuse; a block of greyed-out entries would only be in the way.
  const [openDiagram, ...ofDiagram] = nodes.length === 1 && edgeIds.length === 0 ? diagramItems(nodes[0], at) : []
  // Several shapes can become a group, and the shapes of one whole group separate shapes again (ui/groups): one row,
  // which stands where the row that opens a diagram stands for one shape.
  const oneGroup = several && isOneGroup(doc, nodeIds)
  const groupOrUngroup = several ? present([ofRegistry(oneGroup ? UNGROUP : GROUP, at)]) : []
  // "Ungroup" one level down while it can run and is not that row: for one shape of a group, and for a group selected with more shapes.
  const ungroupBelow = oneGroup ? [] : present([ofRegistry(UNGROUP, at)]).filter((row) => !row.disabled)
  // Several shapes can become the diagram inside one new shape: one level down, in the last block.
  const wrap = several ? present([ofRegistry('diagram.wrap', at, { label: 'Wrap in a new shape' })]) : []
  // Two shapes or more can be arranged among themselves, along the connectors between them.
  // Exactly two shapes can have a loop between them: the command's row, in the command's words. It stands where
  // "Add connected shape" stands in every other menu: the four commands of that row need one shape.
  const loop = twoShapesAlone() ? present([ofRegistry(ADD_HOME_LOOP, at)]) : []
  const arrange = several ? present([ofRegistry('arrange.shapes.right', at, { label: 'Left to right' }), ofRegistry('arrange.shapes.down', at, { label: 'Top to bottom' })]) : []
  // The list of every shape, open on what this one is (ui/turnInto): the command's row, in the command's words. A
  // bar of a Sankey has the row “Sankey” in its place, and this row one level down: the first level stays at ten rows.
  const sankey = sankeyRows(at)
  const turnInto = present([ofRegistry(TURN_INTO, at)])
  const explainAndPlay = grouped([
    // A sticky note's own row, in its command's words and on a sticky note alone: the note as Markdown (ui/noteDoc).
    [...present([ofRegistry(NOTE_EDIT, at)]).filter((row) => !row.disabled), ...explainRows(at)],
    inFactory() ? runItems(at) : [],
    // Where a run starts and ends, as a person says it (ui/startEnd): the two commands' rows, in the commands' words.
    startEndRows(at),
    // One colour all the way for what leaves this shape (ui/workMark), then a breakpoint on this shape and the
    // way to clear them all while one stands (ui/breakpoints): the commands' rows, in the commands' words.
    [...present([ofRegistry(WORK_MARK, at)]), ...breakpointRows(at)],
  ])
  const more = grouped([
    // What a threat model is asked of the selection, each row in its command's words and only while it can answer: the flows that
    // cross one zone, selected and counted; what can be reached from one shape, and what can reach it.
    present([ofRegistry(CROSSING, at), ofRegistry(REACH.from, at), ofRegistry(REACH.to, at)]).filter((row) => !row.disabled),
    [command('edit.cut', 'Cut', at), ...present([ofRegistry('file.copyImage.selection', at)])],
    [
      // What usually goes with this shape (ui/suggest), then a sandbox, a runtime or another zone drawn round the
      // selection (ui/putIn): the commands' rows, in the commands' words; the second in AI factory alone.
      ...(sankey.length > 0 ? turnInto : []),
      ...present([ofRegistry('suggest.open', at), ofRegistry(PUT_IN, at)]),
      // The SVG picture of one shape stood up as a solid body, and laid flat again: the command's row, in its words,
      // on a shape that has such a picture or such a body and on no other, greyed with its reason.
      ...present([standRow(nodes, at)]),
      // A picture on the selected shapes and zones, only while one of them draws one: the command's row, in its words.
      ...present([ofRegistry(PICTURE_FILL_COMMAND, at)]).filter((row) => !row.disabled),
      // A gradient on the fill of the selected shapes: the command's row, in its words, greyed with its reason where a
      // look of the drawing coloured the fill, and left out only where the command says that no selected shape takes one.
      ...(whyNoGradient() === NO_GRADIENT_HERE ? [] : present([ofRegistry(GRADIENT_COMMAND, at)])),
      submenu('layer', 'Move to layer', moveToLayerItems(nodeIds)),
      // A shape's height, where a right click finds it in both views: the two commands' rows, in the commands' words.
      ...present([ofRegistry('arrange.taller', at), ofRegistry('arrange.shorter', at)]),
      ...(arrange.length > 0 ? [submenu('arrangeShapes', 'Arrange these shapes', arrange)] : []),
    ],
    [command('edit.lock', allLocked ? 'Unlock' : 'Lock', at)],
    ofDiagram,
    [...ungroupBelow, ...wrap],
    laterRows(at),
  ])
  return grouped([
    [
      titled('edit.text', at),
      titled(EDIT_OPTIONS, at),
      // A shape with nothing inside can have a new diagram or a copy of one that is there already.
      ...(openDiagram ? [openDiagram, ...(diagramIn(nodes[0]) ? [] : putCopyRow(at))] : groupOrUngroup),
      ...(loop.length > 0
        ? loop
        : [
            submenu('connected', 'Add connected shape', [
              command('insert.connected.east', 'To the right', at),
              command('insert.connected.south', 'Below', at),
              command('insert.connected.above', 'On the layer above', at),
              command('insert.connected.below', 'On the layer below', at),
            ]),
          ]),
      ...(sankey.length > 0 ? sankey : turnInto),
    ],
    [command('edit.copy', 'Copy', at), command('edit.duplicate', 'Duplicate', at)],
    [...(explainAndPlay.length > 0 ? [submenu('explainAndPlay', EXPLAIN_AND_PLAY, explainAndPlay)] : []), submenu('more', MORE, more)],
    [command('edit.delete', 'Delete', at, { danger: true })],
  ])
}

/* -------------------------------------------------------------- connectors */

/**
 * AI factory: what the selected connectors are in a run, in the four words of "This is".
 *
 * While Build is open each entry is that view's command (`build.role.*`): it is ticked when the command says
 * the connectors all are that, and the menu writes nothing. In the other views, where those commands cannot
 * run, the one in force is ticked (what was chosen, else what the drawing says; none when the connectors
 * differ) and the choice is written straight to the connectors (`writeRole`), which leaves each exactly as the
 * command would: what a connector is can be said from every view.
 */
function roleItems(at: Point): MenuActionItem[] {
  if (inBuild()) return present(LINK_ROLES.map(({ role, label }) => ofRegistry(`build.role.${role}`, at, { label, choice: true })))
  const { doc } = useDoc.getState()
  const edgeIds = connectorsOf(doc, useUI.getState().selection.edgeIds)
  const inForce = roleInForce(doc, edgeIds)
  return LINK_ROLES.map(({ role, label }) =>
    // Choosing the one in force is not idle: it stores what the drawing only implied.
    own(`role.${role}`, label, at, () => writeRole(edgeIds, role), { checked: role === inForce }),
  )
}

function connectorMenu(at: Point): MenuItem[] {
  const roles = inFactory() ? roleItems(at) : []
  return [
    ...(roles.length > 0 ? [choices('role', 'This is', roles)] : []),
    // What is changed of the Sankey of a band (its style, its steps down in 3D): the same row as a bar has.
    ...sankeyRows(at),
    // The amount of a band, in the field that Enter opens on it: the first of the edits of a connector, as “Rename”
    // is the first of a shape. Only while one band alone is picked: then the command can run.
    ...[command(AMOUNT_COMMAND, AMOUNT_ROW, at)].filter((row) => !row.disabled),
    command('edit.text', EDIT_LABEL, at),
    // Greyed while several connectors are selected, the row says why under its name: the command's own sentence.
    ...present([ofRegistry(EDIT_OPTIONS, at)]),
    ...explainRows(at),
    SEPARATOR,
    ...bandRows(at),
    titled('style.reverse', at),
    titled('style.cycleDash', at),
    titled('style.cycleRouting', at),
    // Only while a selected connector has a bend point: then the command can run.
    ...present([ofRegistry('edge.clearBends', at, { label: 'Remove all bend points' })]).filter((item) => !item.disabled),
    // The tidy where the hand is: the selected connectors are routed anew.
    ...present([ofRegistry('arrange.tidyConnectors', at, { label: useUI.getState().selection.edgeIds.length > 1 ? 'Tidy these connectors' : 'Tidy this connector' })]),
    SEPARATOR,
    // Where it goes in and comes out, for a connector with an end at a shape that has a diagram inside (src/ui/inside).
    ...insideRows(),
    command('edit.delete', 'Delete', at, { danger: true }),
  ]
}

/* ------------------------------------------------------------- empty space */

/** Drops a new shape where the stage was right-clicked, on the active layer, ready to be named. */
export function addShapeAt(kind: ShapeKind, at: Point): ID | null {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  // The flat view is looked at from straight above: every layer has the same place under the click.
  const clicked = screenToPlane(at.x, at.y, layerElevation(doc, ui.activeLayerId))
  const layer = layerById(doc, clicked ? takeLayerOfPlace(clicked) : ui.activeLayerId)
  if (!layer) return null
  // A hidden or locked layer would swallow the shape without a trace. Same words as the insert commands use.
  const name = layer.name.trim() || 'This layer'
  if (!layer.visible) {
    notify(`${name} is hidden. Show it${keyHint('layer.toggleVisible')} to add shapes to it.`, 'error')
    return null
  }
  if (layer.locked) {
    notify(`${name} is locked. Unlock it${keyHint('layer.toggleLock')} to add shapes to it.`, 'error')
    return null
  }
  const hit = screenToPlane(at.x, at.y, layerElevation(doc, layer.id))
  if (!hit) {
    // Looking along the layer, or away from it, the click does not land anywhere on it.
    notify('That spot is not on the layer. Look at the layer from above, then try again.', 'error')
    return null
  }
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : 0
  const spot = { x: snap(hit.x, grid), z: snap(hit.z, grid) }
  // A free text is as large as its words read at that spot, as one dropped with the place tool is.
  const id = useDoc.getState().addNode({ kind, layerId: layer.id, ...spot, ...newTextLook({ kind }, layer.id, spot) })
  if (!stands(id)) return null
  // As when a shape is dropped any other way: an armed tool has done its job.
  if (ui.tool !== 'select') ui.setTool('select')
  ui.select({ nodeIds: [id] })
  ui.setEditing({ type: 'node', id })
  return id
}

/**
 * AI factory, while Build is open: the Build view's ready-made blocks, with the other things the empty stage
 * can be given. The view's command, in its own words; left out for as long as the view has not registered it.
 */
function blockItems(at: Point): MenuItem[] {
  return inBuild() ? present([ofRegistry('build.block', at)]) : []
}

function stageMenu(at: Point): MenuItem[] {
  const canvas = canvasRows(at)
  // Inside a shape's diagram, the way back out comes first: it is the one thing only this stage can offer.
  // It names where it leads. A diagram without a name is called what the View menu and the breadcrumb call it.
  const place = diagramPlace(useDoc.getState().doc)
  const back = place
    ? [command('diagram.close', place.parent ? `Back to ${quoteName(place.parent)}` : 'Back to the diagram above', at), SEPARATOR]
    : []
  return [
    ...back,
    command('edit.paste', 'Paste', at),
    SEPARATOR,
    submenu(
      'add',
      'Add shape',
      [
        ...BASIC_KINDS.map((kind) => ({
          id: kind,
          label: KINDS[kind].name,
          // The key arms the same shape for placing; here it lands straight on the clicked spot.
          shortcut: chordOf(`insert.${kind}`),
          onSelect: () => {
            addShapeAt(kind, at)
          },
        })),
        // A Sankey, as the command “Add a Sankey” lays one: of the table on the clipboard, else a starter.
        ...present([ofRegistry(SANKEY_ADD, at, { label: SANKEY })]),
      ],
    ),
    ...blockItems(at),
    command('layer.addAbove', 'Add layer above', at),
    command('layer.addBelow', 'Add layer below', at),
    SEPARATOR,
    // "Clear all breakpoints", while one stands anywhere: no shape is under the hand here to clear one by (ui/breakpoints).
    ...clearAllRows(at),
    command('select.all', 'Select all', at),
    command('view.fit', 'Zoom to fit', at),
    // One row for all: the connectors routed anew, and the shapes laid out along them, all of them or those of the layer in hand.
    ...[present(['arrange.tidyConnectors', 'arrange.shapes.right', 'arrange.shapes.down', 'arrange.layer.right', 'arrange.layer.down'].map((id) => ofRegistry(id, at)))]
      .filter((rows) => rows.length > 0)
      .map((rows) => submenu('autoArrange', 'Auto arrange', rows)),
    // The canvas's own group, in its settled order: its colour, its properties, the view the drawing opens with.
    ...(canvas.length > 0 ? [SEPARATOR, ...canvas] : []),
    SEPARATOR,
    command('file.export', 'Export', at),
  ]
}

/**
 * The menu of a picked loop: Text, which opens its text in place as Enter does, since two clicks on the line of a
 * picked loop lay a point; Colour, which opens the six colours of loops, each under its name with a sample of
 * it, and Reverse, which turns the loop round; under a line its arch or its shadow hidden; under a line the row
 * that adds a point to a side and the row that puts it back to its plain shape; under a line Delete. Each row is its command: ticked as it is, and greyed
 * with its reason. Nothing else.
 */
function loopMenu(at: Point): MenuItem[] {
  const hide = (part: LoopPart) => ofRegistry(HIDE_LOOP_PART[part], at, { label: HIDE_ROW[part] })
  const colours = present(LOOP_COLOURS.map(({ id, name, color }) => withSample(ofRegistry(id, at, { label: name }), color)))
  const change = present([ofRegistry(RENAME, at, { label: TEXT_ROW }), colours.length > 0 ? submenu('loopColour', COLOUR_ROW, colours) : undefined, ofRegistry(REVERSE_LOOP, at, { label: REVERSE_ROW })])
  return grouped([change, present([hide('arch'), hide('shadow')]), present([ofRegistry(ADD_POINT, at, { label: ADD_POINT_ROW }), ofRegistry(PLAIN_SHAPE, at, { label: PLAIN_ROW })]), present([ofRegistry('edit.delete', at)])])
}

/** The menu for a target, built from the current document, selection and commands. Select the target first. */
export function buildContextMenu(target: MenuTarget, at: Point): MenuItem[] {
  if (target.type === 'node') return shapeMenu(at)
  if (target.type === 'edge') return connectorMenu(at)
  if (target.type === 'loop') return loopMenu(at)
  return stageMenu(at)
}

/** Accessible name of the menu. */
export function menuLabel(target: MenuTarget): string {
  if (target.type === 'node') return 'Shape menu'
  if (target.type === 'edge') return 'Connector menu'
  if (target.type === 'loop') return LOOP_MENU
  return 'Stage menu'
}
