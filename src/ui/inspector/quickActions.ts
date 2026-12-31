import { nameInMarksWhole } from '../../api/labelSaid'
import { copyOffset } from '../../commands/copyBeside'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { stepFontSize } from '../../commands/styleOps'
import { similarNodes } from '../../model/diagrams'
import type { SimilarBy } from '../../model/diagrams'
import { isNodeEditable } from '../../model/layers'
import { drawnInHand } from '../../model/phases'
import { TEXT_SIZE_FIELD } from '../../model/textSize'
import type { Color, ID, NodeItem } from '../../model/types'
import { goInsideByPress } from '../linked/goInside'
import { useDoc } from '../../store/docStore'
import { selectedEdges, selectedNodes } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { patchByRule } from '../shapeColours/write'
import { arrangeNeeds, arrangePositions } from './arrange'
import type { ArrangeMode } from './arrange'
import { diagramInside } from './diagramLinks'
import {
  attachEndsAutomatically,
  clearBends,
  patchNodes,
  reverseEdges,
  setShapeTheme,
} from './edits'

/**
 * One-click actions of the floating toolbar (and the action buttons in the panel).
 *
 * Each maps to a command, so the button, the hotkey and the palette always do the same thing.
 * When the command is not registered the action falls back to editing the store directly, which keeps
 * the toolbar working on its own. Like commands, these act on the current selection. The text size's fallback
 * steps by the commands' own ladder (`stepFontSize` of commands/styleOps.ts), and Duplicate's lays its copy by
 * the commands' own rule (`copyOffset` of commands/copyBeside.ts): one list and one rule, so that a button and
 * its command cannot come to differ.
 */

/** Runs the command when it is registered (it may still decline because it is disabled); otherwise `fallback`. */
export function runOr(id: string, fallback: () => void): void {
  if (getCommand(id)) runCommand(id)
  else fallback()
}

/** False only when the command exists and says it cannot run right now. */
export function commandAllows(id: string): boolean {
  const command = getCommand(id)
  return command ? isEnabled(command) : true
}

function selectedNodeIds(): ID[] {
  return selectedNodes().map((n) => n.id)
}

function selectedEdgeIds(): ID[] {
  return selectedEdges().map((e) => e.id)
}

/* -------------------------------------------------------------- text size */

/**
 * What the text size field accepts: a little beyond both ends of the ladder (`FONT_STEPS` of commands/styleOps.ts).
 * The two numbers stand once, in the model, where the reader of a file asks them too.
 */
export const FONT_SIZE_MIN = TEXT_SIZE_FIELD.least
export const FONT_SIZE_MAX = TEXT_SIZE_FIELD.most

function changeFontSize(direction: 1 | -1): void {
  const ids = selectedNodeIds()
  if (ids.length === 0) return
  useDoc.getState().updateNodes(ids, (node) => ({ style: { fontSize: stepFontSize(node.style.fontSize, direction) } }))
}

/** Bold / italic: on for everything unless everything already has it. */
function toggleFlag(flag: 'bold' | 'italic'): void {
  const nodes = selectedNodes()
  if (nodes.length === 0) return
  const on = !nodes.every((n) => n.style[flag])
  patchNodes(
    nodes.map((n) => n.id),
    { style: flag === 'bold' ? { bold: on } : { italic: on } },
  )
}

/* ------------------------------------------------------- duplicate, delete */

function mayChange(node: NodeItem): boolean {
  return isNodeEditable(useDoc.getState().doc, node)
}

function duplicateSelection(): void {
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  const nodes = selectedNodes()
  if (nodes.length === 0) return
  const inside = new Set(nodes.map((n) => n.id))
  // Connectors between duplicated shapes come along, selected or not: a copy of a group stays a group. Those the phase in hand does not draw stay behind.
  const edges = drawnInHand(doc, Object.values(doc.edges).filter((e) => inside.has(e.source.nodeId) && inside.has(e.target.nodeId)), useDoc.getState().phaseForNew)
  const created = useDoc.getState().insertFragment(
    { nodes, edges },
    { offset: copyOffset(nodes), fallbackLayerId: ui.activeLayerId, placesOf: 'file' },
  )
  if (created.nodeIds.length > 0) ui.select(created)
}

function deleteSelection(): void {
  const nodeIds = selectedNodes()
    .filter(mayChange)
    .map((n) => n.id)
  useDoc.getState().removeItems(nodeIds, selectedEdgeIds())
}

function toggleLock(): void {
  const nodes = selectedNodes()
  if (nodes.length === 0) return
  const locked = !nodes.every((n) => n.locked)
  patchNodes(
    nodes.map((n) => n.id),
    { locked },
  )
}

/* -------------------------------------------------------------- connectors */

/** Opens the editor on the line for the one selected connector, as Shift+Enter and F2 do. */
function editConnectorText(): void {
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  if (edgeIds.length === 1 && nodeIds.length === 0) ui.setEditing({ type: 'edge', id: edgeIds[0] })
}

/* ------------------------------------------------------------------ align */

function arrangeSelection(mode: ArrangeMode): void {
  const nodes = selectedNodes()
  const moves = arrangePositions(nodes, mode)
  const ids = nodes.filter((n) => moves.has(n.id) && mayChange(n)).map((n) => n.id)
  if (ids.length === 0) return
  useDoc.getState().updateNodes(ids, (node) => ({ position: moves.get(node.id) }))
}

/** Whether an align / distribute entry can do anything for the current selection. */
export function canArrange(mode: ArrangeMode, shapeCount: number): boolean {
  return getCommand(`arrange.${mode}`) ? commandAllows(`arrange.${mode}`) : shapeCount >= arrangeNeeds(mode)
}

/* ---------------------------------------------------------- diagram inside */

/** The shape the diagram actions are about: the selected one, when it is the only thing selected. */
function onlyShape(): NodeItem | undefined {
  const nodes = selectedNodes()
  return nodes.length === 1 && selectedEdges().length === 0 ? nodes[0] : undefined
}

function createDiagram(): void {
  const node = onlyShape()
  if (node) useDoc.getState().createSubDiagram(node.id)
}

/** Explodes the shape into its diagram, with the animation (and, like the command, an empty diagram the first time). */
function openDiagram(): void {
  const node = onlyShape()
  if (!node) return
  goInsideByPress(node.id).catch((err: unknown) => {
    console.error('Opening the diagram inside a shape failed', err)
    useUI.getState().toast('The diagram could not be opened. Try again.', 'error')
  })
}

function removeDiagram(): void {
  const node = onlyShape()
  if (node?.explodesTo) useDoc.getState().linkSubDiagram([node.id], null)
}

/** Gives the shape's diagram to every other shape of the open diagram that is the same in one way: one undo step. */
function applyDiagram(by: SimilarBy): void {
  const node = onlyShape()
  const { doc } = useDoc.getState()
  const diagram = diagramInside(doc, node)
  if (!node || !diagram) return
  const ids = similarNodes(doc, node, by)
    .filter((other) => other.explodesTo !== diagram.id)
    .map((other) => other.id)
  if (ids.length === 0) return
  useDoc.getState().linkSubDiagram(ids, diagram.id)
  useUI.getState().toast(`Applied ${nameInMarksWhole(diagram.name)} to ${ids.length === 1 ? '1 more shape' : `${ids.length} more shapes`}.`)
}

/* ---------------------------------------------------------------- actions */

export const quick = {
  /** A palette swatch as the fill of the selected shapes. */
  fill: (swatchId: string, color: Color) =>
    runOr(`style.fill.${swatchId}`, () => patchByRule(selectedNodeIds(), () => ({ fill: color }))),
  /** A palette swatch as the colour of what is written or drawn on the selected shapes: the command's work, which knows which shapes have such a thing. */
  text: (swatchId: string) => void runCommand(`style.text.${swatchId}`),
  fontLarger: () => runOr('style.fontLarger', () => changeFontSize(1)),
  fontSmaller: () => runOr('style.fontSmaller', () => changeFontSize(-1)),
  bold: () => runOr('style.bold', () => toggleFlag('bold')),
  italic: () => runOr('style.italic', () => toggleFlag('italic')),
  /** The whole document drawn in another shape theme. Not about the selection: it re-skins every concept shape. */
  shapeTheme: (themeId: string) => runOr(`theme.${themeId}`, () => setShapeTheme(themeId)),
  duplicate: () => runOr('edit.duplicate', duplicateSelection),
  lock: () => runOr('edit.lock', toggleLock),
  remove: () => runOr('edit.delete', deleteSelection),
  reverse: () => runOr('style.reverse', () => reverseEdges(selectedEdgeIds())),
  /** Both ends of the selected connectors find their own side again (docs/ARCHITECTURE.md §4.14). */
  endsAuto: () => runOr('edge.endsAuto', () => attachEndsAutomatically(selectedEdgeIds())),
  /** Every bend point of the selected connectors is given back; their ends stay on their sides. */
  clearBends: () => runOr('edge.clearBends', () => clearBends(selectedEdgeIds())),
  /** The text of the one selected connector, typed on the line. */
  editText: () => runOr('edit.text', editConnectorText),
  arrange: (mode: ArrangeMode) => runOr(`arrange.${mode}`, () => arrangeSelection(mode)),
  createDiagram: () => runOr('diagram.create', createDiagram),
  openDiagram: () => runOr('diagram.open', openDiagram),
  removeDiagram: () => runOr('diagram.remove', removeDiagram),
  /** The selected shape's diagram for every shape like it: of the same type, shape, text or colour. */
  applyDiagram: (by: SimilarBy) => runOr(`diagram.applySimilar.${by}`, () => applyDiagram(by)),
}
