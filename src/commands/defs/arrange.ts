import { hasOfficialArt } from '../../art'
import { kindHasBody } from '../../geometry/shapes3d'
import { isNodeEditable } from '../../model/layers'
import { blocksOf } from '../../model/group'
import { canChange, fixedBlocksStay, oneDistanceABlock as asOne } from '../../model/lineUp'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { looksDownTheUpright } from '../../scene/handles/heightStand'
import { giveBackBesideMoved, movedShapeSays } from '../../scene/handles/bendRemoval'
import { movedSettled, moveStartsIn, movesFromPhaseOn, placeRefused, settleSized, sizedApart, sizesFromPhaseOn, staysBehind } from '../../scene/handles/laterShape'
import { layResizedTogether } from '../../scene/handles/layResized'
import { resizeTogether } from '../../scene/handles/resizeMath'
import { nodeReacts } from '../../scene/interaction/reach'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bendsGivenBack } from '../../ui/connectors/handling/moved'
import { AS_THE_GROUP_FIRST, GROUP_KEEPS_PROPORTIONS, groupAmongTooFew, groupsStaySays, UNGROUP_TO_LINE_UP } from '../../ui/groups/words'
import {
  alignPositions,
  distributePositions,
  HEIGHT_STEP,
  matchFactors,
  matchFootprints,
  stepHeight,
  stepLift,
  stepRotation,
} from '../arrange'
import type { AlignEdge, Axis, Positions } from '../arrange'
import { applyBurst } from '../burst'
import { currentDoc, editableSelection, keyHint, selectedNodes, toast, transact, untoast } from '../context'
import { HANDLE_HINT, heightChangeSays, heightKeptSays, saysAHeightChange, TEXT_HAS_NO_HEIGHT } from '../heightSays'
import type { HeightUnseen } from '../heightSays'
import type { CommandDef } from '../meta'
import { applyMoves, planMoves } from '../move'
import { currentAxes, directionVector } from '../screenAxes'
import { selectionIsTheStorys } from '../storySelection'
import { reasonOf } from './reasons'
import { whyNoShapeChanges } from './style'

function selectedCount(): number {
  return useUI.getState().selection.nodeIds.length
}

/**
 * Why a shape cannot be lifted or lowered right now. A shape that a story left selected when it came back out of
 * the diagram inside it is not the person's selection: Page Up and Page Down go on stepping through the story
 * then (../storySelection.ts), and lifting waits for the person to select the shape.
 */
function whyNoLift(otherwise: string): string {
  return selectionIsTheStorys() ? 'The scenario left this shape selected. Click it first' : otherwise
}

function axisOf(v: Vec2): Axis {
  return v.x !== 0 ? 'x' : 'z'
}

/** The footprint edge that faces a layer-plane direction: the high edge when the direction is positive. */
function edgeToward(v: Vec2): { axis: Axis; edge: AlignEdge } {
  return { axis: axisOf(v), edge: v.x + v.z > 0 ? 'max' : 'min' }
}

type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'centre' | 'middle'

/**
 * Left, right, top and bottom are the sides of the screen: min X, max X, min Z, max Z in the 2D view and
 * from the usual side of the 3D view, and the matching edges once the camera has been walked round.
 */
function alignTarget(mode: AlignMode): { axis: Axis; edge: AlignEdge } {
  const axes = currentAxes()
  switch (mode) {
    case 'left':
      return edgeToward(directionVector('left', axes))
    case 'right':
      return edgeToward(directionVector('right', axes))
    case 'top':
      return edgeToward(directionVector('up', axes))
    case 'bottom':
      return edgeToward(directionVector('down', axes))
    case 'centre':
      return { axis: axisOf(axes.right), edge: 'center' }
    case 'middle':
      return { axis: axisOf(axes.up), edge: 'center' }
  }
}

/**
 * The blocks that the selected shapes make, in the order they were selected: a group that is selected whole is
 * one block, and every other shape is a block of its own. A shape can be selected where a press on the stage
 * would reach it. The shapes are read from `doc`: the file, unless another drawing of it is handed over.
 */
function selectedBlocks(doc: ArchDocument = currentDoc()): NodeItem[][] {
  return blocksOf(doc, useUI.getState().selection.nodeIds, (id) => nodeReacts(doc, doc.nodes[id])).map((ids) => ids.map((id) => doc.nodes[id]))
}

/** What Align and Space evenly line up: the selected blocks, in the drawing that their move takes its starts from. */
interface LinedUp {
  /** Whether the move counts from the phase in hand on (`movesFromPhaseOn`). */
  fromPhaseOn: boolean
  doc: ArchDocument
  blocks: NodeItem[][]
}

/**
 * The selected blocks as the stage draws them where their move counts from the phase in hand on, so that what
 * is lined up is what is seen; as the file has them where a zone is among them while no later phase is in hand
 * and the move is of every phase.
 */
function linedUp(): LinedUp {
  const fromPhaseOn = movesFromPhaseOn(selectedBlocks().flat().map((node) => node.id))
  const doc = moveStartsIn(fromPhaseOn)
  return { fromPhaseOn, doc, blocks: selectedBlocks(doc) }
}

/** Whether every block is one that may not be changed: the commands then move nothing and say so. */
function allFixed({ doc, blocks }: LinedUp): boolean {
  return blocks.every((block) => !canChange(doc, block))
}

/**
 * Sends the shapes of the blocks to their places, in one step of Undo. With a later phase in hand the shapes
 * stand there from that phase on and earlier phases keep them where they were; as after an arrow key, the bend
 * points beside a shape that moved alone are asked of the drawing as it is then drawn, and the file is left as a
 * file is read. A zone carries what the phase in hand draws in it. With no later phase in hand a move that takes
 * a zone along is of every phase: where it would write a shape that is drawn at a place of a later phase,
 * nothing is written and a message says where it is moved.
 */
function move(positions: Positions, { fromPhaseOn, doc, blocks }: LinedUp): void {
  if (!fromPhaseOn && placeRefused(blocks.flat().map((node) => node.id), 'arrange')) return
  const moves = planMoves(doc, fixedBlocksStay(doc, positions, blocks), undefined, staysBehind())
  if (moves.size === 0) return
  asOne(moves, blocks)
  const says = fromPhaseOn ? writeFromPhaseOn(doc, moves) : writeInEveryPhase(doc, moves)
  if (says) toast(says)
}

/** Writes the moves for every phase. Answers what to say of the bend points that went, null where none did. */
function writeInEveryPhase(doc: ArchDocument, moves: ReadonlyMap<ID, Vec2>): string | null {
  // A bend point beside a shape that moves alone goes where the line would loop back on itself, in this step.
  const given = bendsGivenBack(doc, moves)
  useDoc.getState().apply((draft) => {
    applyMoves(draft, moves)
    given.write(draft)
  })
  return given.says
}

/** Writes the moves from the phase in hand on. Answers what to say of the bend points that went, null where none did. */
function writeFromPhaseOn(doc: ArchDocument, moves: ReadonlyMap<ID, Vec2>): string | null {
  const starts = new Map([...moves.keys()].map((id) => [id, doc.nodes[id].position]))
  const gone = transact(() => {
    useDoc.getState().apply((draft) => applyMoves(draft, moves), { fromPhaseOn: true })
    const given = giveBackBesideMoved(starts)
    useDoc.getState().apply(movedSettled([...moves.keys()]))
    return given
  })
  return gone > 0 ? movedShapeSays(gone) : null
}

function tellLocked(): void {
  toast(`Locked shapes stay where they are. Unlock them${keyHint('edit.lock')} to arrange them.`)
}

function align(mode: AlignMode): void {
  const lined = linedUp()
  if (allFixed(lined)) return tellLocked()
  const fixed = lined.blocks.filter((block) => !canChange(lined.doc, block))
  const { axis, edge } = alignTarget(mode)
  // Blocks that cannot move become the reference: the others line up with them.
  move(alignPositions(lined.blocks, axis, edge, fixed.length > 0 ? fixed : lined.blocks), lined)
}

function distribute(along: 'right' | 'up'): void {
  const lined = linedUp()
  if (allFixed(lined)) return tellLocked()
  const axes = currentAxes()
  move(distributePositions(lined.blocks, axisOf(along === 'right' ? axes.right : axes.up)), lined)
}

/** The corner that a group is resized from where the middle of its box stays: any corner answers alike. */
const ANY_CORNER = { x: 1, z: 1 } as const

/**
 * Gives the selected blocks the size of the first one, in one step: a shape gets its width and depth and keeps
 * its centre; a group that is selected whole is made larger or smaller as one, about the middle of its box, as
 * a drag of a corner of its frame with the middle held does, until its box fits within the first. A group whose
 * shapes cannot get that size stays as it is, whole, and one message says so.
 *
 * With a later phase in hand the sizes are those that the stage draws, and the blocks have the size of the first
 * from that phase on: earlier phases keep them as they were. With a bar of a Sankey among the shapes the command
 * is of every phase and reads the file (`sizesFromPhaseOn`).
 */
function matchSize(): void {
  const fromPhaseOn = sizesFromPhaseOn(selectedBlocks().flat().map((node) => node.id))
  const doc = moveStartsIn(fromPhaseOn)
  const blocks = selectedBlocks(doc)
  const sizes = matchFootprints(blocks)
  const ids = Object.keys(sizes).filter((id) => isNodeEditable(doc, doc.nodes[id]))
  const answers = matchFactors(blocks).flatMap(({ shapes, factor }) => {
    const next = canChange(doc, shapes) ? resizeTogether(shapes, ANY_CORNER, factor, Object.values(doc.edges), true) : null
    return next ? [{ shapes, next, asked: factor }] : []
  })
  // An answer that was held short of the factor that was asked: a shape of that group cannot get the size.
  const groups = answers.filter(({ next, asked }) => next.factor === asked)
  const stay = answers.filter(({ next, asked }) => next.factor !== asked)
  if (ids.length > 0 || groups.length > 0) {
    transact(() => {
      useDoc.getState().apply(
        (draft) => {
          for (const id of ids) Object.assign(draft.nodes[id].size, sizes[id])
          for (const { shapes, next } of groups) layResizedTogether(draft, shapes, next, doc.files)
        },
        { fromPhaseOn },
      )
      settleSized([{ ids: [...ids, ...groups.flatMap(({ shapes }) => shapes.map((shape) => shape.id))], fromPhaseOn }])
    })
  }
  const small = stay.filter(({ asked }) => asked < 1).length
  if (stay.length > 0) toast(groupsStaySays(small, stay.length - small))
}

/** The fewest blocks that Make the same size takes. */
const LEAST_TO_MATCH = 2

const AS_THE_FIRST = 'As wide and deep as the first one selected'

/**
 * The second line of Make the same size, true of what is selected: what gives the size, and that a group after
 * the first keeps its proportions. Where the command rests it says what it says of shapes.
 */
function sameSizeHint(): string {
  const blocks = selectedBlocks()
  if (blocks.length < LEAST_TO_MATCH) return AS_THE_FIRST
  const [first, ...later] = blocks.map((block) => block.length > 1)
  const measure = first ? AS_THE_GROUP_FIRST : AS_THE_FIRST
  return later.some(Boolean) ? `${measure}. ${GROUP_KEEPS_PROPORTIONS}` : measure
}

/**
 * Changes one number on every editable selected shape; quick repeats are a single undo step. `sized`: the number
 * is a size that a hand makes. It is then one that a hand sets on a bar of a Sankey too, and the record of its
 * Sankey says it; and with a later phase in hand it is changed on the shape as the stage draws it and counts
 * from that phase on, but for a bar (`sizedApart`), each shape then held to what a file is held to.
 */
function step(name: string, change: (node: NodeItem, doc: ArchDocument) => void, applies?: (node: NodeItem) => boolean, sized = false): void {
  const editable = editableSelection()
  if (editable.length === 0) return tellLocked()
  const ids = editable.filter((node) => !applies || applies(node)).map((node) => node.id)
  if (ids.length === 0) return
  const key = `${name}:${ids.join(',')}`
  const parts = sized ? sizedApart(ids) : [{ ids, fromPhaseOn: false }]
  for (const part of parts) {
    applyBurst(
      key,
      (draft) => {
        for (const id of part.ids) {
          const node = draft.nodes[id]
          if (node) change(node, draft)
        }
      },
      part.fromPhaseOn,
      sized,
    )
  }
  settleSized(parts, (recipe) => applyBurst(key, recipe))
}

/** Free text has no body to make taller. */
function hasBody(node: NodeItem): boolean {
  return kindHasBody(node.kind)
}

/** The selected shapes whose height the two commands change: those that may be edited and have one. */
function tallSelection(): NodeItem[] {
  return editableSelection().filter(hasBody)
}

/**
 * Where a height is not seen to change, null where it is seen: the flat view, and the 3D view where it looks
 * down the upright, as the Top view does (scene/handles/heightStand.ts). A height runs along the line of sight
 * in both.
 */
function heightUnseen(): HeightUnseen | null {
  if (useUI.getState().viewMode === '2d') return 'flat'
  const camera = bridge.root?.camera
  return camera && looksDownTheUpright(camera) ? 'above' : null
}

/**
 * Makes every editable selected shape that has a height taller or shorter by one step, a bar of a Sankey as the
 * handle of its height does. Where nothing of it is seen to change one message says what the press did, in the
 * place of the one a press before left up.
 */
function changeHeight(delta: number): void {
  // The heights that the stage draws: those are the ones that the press changes.
  const heights = () => selectedNodes().map((node) => (moveStartsIn(true).nodes[node.id] ?? node).size.height)
  const before = heights()
  step('height', (node) => void (node.size.height = stepHeight(node.size.height, delta)), hasBody, true)
  const unseen = heightUnseen()
  const says = unseen && heightChangeSays(before, heights(), unseen)
  if (!says) return
  for (const up of useUI.getState().toasts) if (saysAHeightChange(up.message)) untoast(up.message)
  toast(says)
}

/** Why Straighten is greyed: nothing to straighten is selected, or what is selected stands straight already. */
function whyNotStraighten(): string {
  const count = selectedCount()
  if (count === 0) return 'Select a shape that is turned first'
  return count === 1 ? 'The selected shape is not turned' : 'None of the selected shapes is turned'
}

/**
 * Why Make taller and Make shorter are greyed: no shape is selected, or none that may be changed (the sentence
 * every change of a shape is greyed by, ./style.ts); or what may be changed is text, which lies flat: then the
 * reason is that of the selected shapes that have a height, where there are any.
 */
function whyNoHeight(): string {
  const tall = selectedNodes().filter(hasBody)
  return whyNoShapeChanges() ?? (tall.length > 0 ? heightKeptSays(tall) : TEXT_HAS_NO_HEIGHT)
}

/** Where else the height is changed, said with the two commands; nothing where they are greyed, so that the reason stands alone. */
function heightHint(): string | undefined {
  return tallSelection().length > 0 ? HANDLE_HINT : undefined
}

/**
 * Why a command that lines shapes up rests: its own sentence of too few shapes; one whole group alone is
 * ungrouped first; and a group among too few blocks is said to count as one shape, with both ways on.
 */
function whyNotLinedUp(id: string): string | undefined {
  const blocks = selectedBlocks()
  const few = reasonOf(id)
  if (!blocks.some((block) => block.length > 1)) return few
  return blocks.length === 1 ? UNGROUP_TO_LINE_UP : few && groupAmongTooFew(few)
}

/**
 * A command that lines the selected shapes up, spaces them or makes them one size: it takes `least` blocks or
 * more, a group that is selected whole being one block. Resting, it says why.
 */
function liningUp(least: number, def: CommandDef): CommandDef {
  return {
    ...def,
    enabled: () => selectedBlocks().length >= least,
    meta: { ...def.meta, unavailable: () => whyNotLinedUp(def.id) },
  }
}

function alignCommand(id: string, title: string, mode: AlignMode, key: string, keywords: string): CommandDef {
  return liningUp(2, {
    id: `arrange.${id}`,
    title,
    group: 'Arrange',
    keys: [key],
    keywords: `${keywords} line up edge tidy`,
    run: () => align(mode),
  })
}

export function arrangeCommands(): CommandDef[] {
  return [
    alignCommand('alignLeft', 'Align left', 'left', 'Shift+Mod+ArrowLeft', 'edges'),
    alignCommand('alignRight', 'Align right', 'right', 'Shift+Mod+ArrowRight', 'edges'),
    alignCommand('alignTop', 'Align top', 'top', 'Shift+Mod+ArrowUp', 'edges'),
    alignCommand('alignBottom', 'Align bottom', 'bottom', 'Shift+Mod+ArrowDown', 'edges'),
    alignCommand('alignCenterX', 'Align centre', 'centre', 'Alt+Shift+H', 'center horizontal centres column'),
    alignCommand('alignCenterZ', 'Align middle', 'middle', 'Alt+Shift+V', 'center vertical centres row'),
    liningUp(3, {
      id: 'arrange.distributeX',
      title: 'Space evenly left to right',
      group: 'Arrange',
      keywords: 'distribute horizontally spacing gaps equal spread tidy',
      run: () => distribute('right'),
      meta: { hint: 'The outer two stay put' },
    }),
    liningUp(3, {
      id: 'arrange.distributeZ',
      title: 'Space evenly top to bottom',
      group: 'Arrange',
      keywords: 'distribute vertically spacing gaps equal spread tidy',
      run: () => distribute('up'),
      meta: { hint: 'The outer two stay put' },
    }),
    {
      id: 'arrange.rotateCw',
      title: 'Rotate right',
      group: 'Arrange',
      keys: ['Shift+R'],
      keywords: 'clockwise turn spin angle 15 degrees',
      // AWS's icons are not turned (AWS's own rule for its icons): the command passes over one, and says so when it turns nothing.
      run: () =>
        selectedNodes().every(hasOfficialArt)
          ? toast("AWS's icons are not turned.")
          : step('rotate', (node) => void (node.rotation = stepRotation(node.rotation, 1)), (node) => !hasOfficialArt(node)),
      enabled: () => selectedCount() > 0,
      meta: { hint: 'To the next 15°' },
    },
    {
      id: 'arrange.rotateCcw',
      title: 'Rotate left',
      group: 'Arrange',
      keys: ['Alt+Shift+R'],
      keywords: 'anticlockwise counterclockwise turn spin angle 15 degrees',
      run: () =>
        selectedNodes().every(hasOfficialArt)
          ? toast("AWS's icons are not turned.")
          : step('rotate', (node) => void (node.rotation = stepRotation(node.rotation, -1)), (node) => !hasOfficialArt(node)),
      enabled: () => selectedCount() > 0,
      meta: { hint: 'To the next 15°' },
    },
    {
      id: 'arrange.resetRotation',
      title: 'Straighten',
      group: 'Arrange',
      keywords: 'reset rotation unrotate zero angle upright square',
      run: () =>
        step('straighten', (node) => {
          node.rotation = 0
        }),
      enabled: () => selectedNodes().some((node) => node.rotation !== 0),
      meta: { unavailable: whyNotStraighten },
    },
    {
      id: 'arrange.liftUp',
      title: 'Lift up',
      group: 'Arrange',
      keys: ['PageUp'],
      keywords: 'raise elevate higher float hover above layer 3d',
      run: () =>
        step('lift', (node, doc) => {
          node.lift = stepLift(node.lift, Math.max(1, doc.settings.gridSize))
        }),
      enabled: () => selectedCount() > 0 && !selectionIsTheStorys(),
      meta: { hint: 'One grid step above its layer', unavailable: () => whyNoLift('Select a shape first') },
    },
    {
      id: 'arrange.liftDown',
      title: 'Lower',
      group: 'Arrange',
      keys: ['PageDown'],
      keywords: 'drop sink down lift layer 3d',
      run: () =>
        step('lift', (node, doc) => {
          node.lift = stepLift(node.lift, -Math.max(1, doc.settings.gridSize))
        }),
      enabled: () => selectedNodes().some((node) => node.lift > 0) && !selectionIsTheStorys(),
      meta: {
        hint: 'One grid step back toward its layer',
        unavailable: () => whyNoLift('Select a shape that is lifted off its layer first'),
      },
    },
    {
      id: 'arrange.dropToLayer',
      title: 'Set down on its layer',
      group: 'Arrange',
      keywords: 'reset lift ground floor land drop zero',
      run: () =>
        step('land', (node) => {
          node.lift = 0
        }),
      enabled: () => selectedNodes().some((node) => node.lift > 0),
    },
    {
      id: 'arrange.taller',
      title: 'Make taller',
      group: 'Arrange',
      keys: ['Shift+PageUp'],
      keywords: 'height thicker extrude raise 3d increase higher tall bigger grow size resize',
      run: () => changeHeight(HEIGHT_STEP),
      enabled: () => tallSelection().length > 0,
      meta: { hint: heightHint, unavailable: whyNoHeight },
    },
    {
      id: 'arrange.shorter',
      title: 'Make shorter',
      group: 'Arrange',
      keys: ['Shift+PageDown'],
      keywords: 'height thinner flatter lower 3d decrease reduce low smaller shrink size resize',
      run: () => changeHeight(-HEIGHT_STEP),
      enabled: () => tallSelection().length > 0,
      meta: { hint: heightHint, unavailable: whyNoHeight },
    },
    liningUp(LEAST_TO_MATCH, {
      id: 'arrange.matchSize',
      title: 'Make the same size',
      group: 'Arrange',
      keywords: 'equal width depth resize match uniform',
      run: matchSize,
      meta: { hint: sameSizeHint },
    }),
  ]
}
