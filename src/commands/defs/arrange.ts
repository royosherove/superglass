import { hasOfficialArt } from '../../art'
import { kindHasBody } from '../../geometry/shapes3d'
import { isNodeEditable } from '../../model/layers'
import type { ArchDocument, NodeItem, Vec2 } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { looksDownTheUpright } from '../../scene/handles/heightStand'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bendsGivenBack } from '../../ui/connectors/handling/moved'
import { groupHeldNow } from '../../ui/groups/heldNow'
import { UNGROUP_TO_LINE_UP } from '../../ui/groups/words'
import {
  alignPositions,
  distributePositions,
  HEIGHT_STEP,
  matchFootprints,
  stepHeight,
  stepLift,
  stepRotation,
} from '../arrange'
import type { AlignEdge, Axis, Positions } from '../arrange'
import { applyBurst } from '../burst'
import { currentDoc, editableSelection, keyHint, selectedNodes, toast, untoast } from '../context'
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

function hasEditable(): boolean {
  return editableSelection().length > 0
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

function move(positions: Positions): void {
  const moves = planMoves(currentDoc(), positions)
  if (moves.size === 0) return
  // A bend point beside a shape that moves alone goes where the line would loop back on itself, in this step.
  const given = bendsGivenBack(currentDoc(), moves)
  useDoc.getState().apply((draft) => {
    applyMoves(draft, moves)
    given.write(draft)
  })
  if (given.says) toast(given.says)
}

function tellLocked(): void {
  toast(`Locked shapes stay where they are. Unlock them${keyHint('edit.lock')} to arrange them.`)
}

function align(mode: AlignMode): void {
  const doc = currentDoc()
  const nodes = selectedNodes()
  const fixed = nodes.filter((node) => !isNodeEditable(doc, node))
  if (fixed.length === nodes.length) return tellLocked()
  const { axis, edge } = alignTarget(mode)
  // Shapes that cannot move become the reference: the others line up with them.
  move(alignPositions(nodes, axis, edge, fixed.length > 0 ? fixed : nodes))
}

function distribute(along: 'right' | 'up'): void {
  if (!hasEditable()) return tellLocked()
  const axes = currentAxes()
  move(distributePositions(selectedNodes(), axisOf(along === 'right' ? axes.right : axes.up)))
}

/** Changes one number on every editable selected shape; quick repeats are a single undo step. */
function step(name: string, change: (node: NodeItem, doc: ArchDocument) => void, applies?: (node: NodeItem) => boolean): void {
  const editable = editableSelection()
  if (editable.length === 0) return tellLocked()
  const ids = editable.filter((node) => !applies || applies(node)).map((node) => node.id)
  if (ids.length === 0) return
  applyBurst(`${name}:${ids.join(',')}`, (draft) => {
    for (const id of ids) {
      const node = draft.nodes[id]
      if (node) change(node, draft)
    }
  })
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
 * Makes every editable selected shape that has a height taller or shorter by one step. Where nothing of it is
 * seen to change one message says what the press did, in the place of the one a press before left up.
 */
function changeHeight(delta: number): void {
  const heights = () => selectedNodes().map((node) => node.size.height)
  const before = heights()
  step('height', (node) => void (node.size.height = stepHeight(node.size.height, delta)), hasBody)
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

/** A whole group stays as it was made: nothing lines up, spaces or sizes its shapes one by one. */
const wholeGroupSelected = (): boolean => groupHeldNow()?.kind === 'whole'

/**
 * A command that lines the selected shapes up, spaces them or makes them one size: it takes `least` shapes or
 * more, and rests while they are one whole group. Resting, it says to ungroup first, or else its own sentence
 * of too few shapes.
 */
function liningUp(least: number, def: CommandDef): CommandDef {
  return {
    ...def,
    enabled: () => selectedCount() >= least && !wholeGroupSelected(),
    meta: { ...def.meta, unavailable: () => (wholeGroupSelected() ? UNGROUP_TO_LINE_UP : reasonOf(def.id)) },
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
    liningUp(2, {
      id: 'arrange.matchSize',
      title: 'Make the same size',
      group: 'Arrange',
      keywords: 'equal width depth resize match uniform',
      run: () => {
        const doc = currentDoc()
        const sizes = matchFootprints(selectedNodes())
        const ids = Object.keys(sizes).filter((id) => isNodeEditable(doc, doc.nodes[id]))
        if (ids.length === 0) return
        useDoc.getState().updateNodes(ids, (node) => ({ size: sizes[node.id] }))
      },
      meta: { hint: 'As wide and deep as the first one selected' },
    }),
  ]
}
