import { connectInOrder, ledToFrom } from '../../commands/connectedShape'
import { currentDoc, onlySelectedNode, reachableNodes, toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { shortcutLabel } from '../../commands/registry'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import type { DialogId } from '../../store/uiStore'
import { offStage } from '../neighbours/map'
import { asPhaseDraws } from '../find/drawingItems'
import { shapeName } from '../wrap/words'
import { keptFromHand } from './reach'
import { BY_NAME_HINT, BY_NAME_KEYWORDS, BY_NAME_TITLE, connectedToast, HINT, KEYWORDS, NO_OTHER, NO_SHAPES, NONE_ON_STAGE, SELECT_ONE, TITLE } from './words'

/**
 * The two commands that find a shape by its name, in one dialog (./ConnectToDialog.tsx): a search
 * field over the list of the open diagram's shapes.
 *
 * "Connect this shape to…": with one shape selected, a connector from it to another shape, chosen by its name.
 * It is how two shapes that both exist are joined from the keyboard knowing no key but the list's: the way back
 * from a reviewer, a join. The connector is the one "Connect the selected shapes" draws for a pair
 * (`connectInOrder`); the command line, the agent's tools and a script had the operation `connect` already.
 *
 * The command that goes to a shape (`BY_NAME`; its words are ./words.ts'): a shape found by its name or by the
 * kind of shape it is, highlighted and brought into view (src/ui/find/go.ts), with no walk to it: the shape to
 * connect FROM, to rename or to delete, on a drawing where Tab would be pressed fifteen times.
 *
 * Both are in Basic as in AI factory: finding a shape by its name is no part of the AI factory.
 */

export const CONNECT_TO = 'insert.connectTo'
export const BY_NAME = 'select.byName'

/** What the dialog is asked for, by the id its command opens it with: a shape to connect to, a shape to select, or the shape a loop goes to. */
export type Ask = Extract<DialogId, 'connectTo' | 'shapeByName' | 'loopTo'>

/**
 * The shapes the one in hand can be connected to (those the keyboard can reach), and those a connector leads to
 * already. The command greys itself by it, and the dialog greys by `joined` the rows of the shapes already
 * connected (./asks.ts): what the rows say and how typing narrows them comes with the dialog's body, not with
 * the app's first download.
 */
export function othersOf(doc: ArchDocument, from: NodeItem): { others: NodeItem[]; joined: Set<ID> } {
  return { others: reachableNodes().filter((node) => node.id !== from.id), joined: ledToFrom(doc, from.id) }
}

/** Why "Connect this shape to…" cannot run now, as an instruction; null while it can. */
function whyNot(): string | null {
  const from = onlySelectedNode()
  if (!from) return SELECT_ONE
  const { others, joined } = othersOf(currentDoc(), from)
  return others.some((node) => !joined.has(node.id)) ? null : NO_OTHER
}

/**
 * Draws the connector from one shape to the other and says so. The selection stays as it was: the shape in hand
 * is still in hand, so that a second connector can follow. One undo step. The message calls the two by the names
 * that the phase in hand draws, as the dialog and the list do.
 */
export function connectTo(fromId: ID, toId: ID): void {
  const { nodes } = asPhaseDraws(currentDoc())
  const from = nodes[fromId]
  const to = nodes[toId]
  if (!from || !to || connectInOrder([fromId, toId]) === 0) return
  toast(connectedToast(shapeName(from), shapeName(to), shortcutLabel('edit.undo')), 'success')
}

/** True where the open diagram has a shape at all. Cheap on purpose: it is asked whenever a row of the command is drawn. */
function anyShape(): boolean {
  for (const _ in currentDoc().nodes) return true
  return false
}

/** True where a shape of the open diagram is on the stage: it can be gone to, in hand or not (a locked, a dimmed or a faded layer). One walk of the drawing. */
function anyOnStage(): boolean {
  const doc = currentDoc()
  const kept = keptFromHand(doc)
  return Object.values(doc.nodes).some((node) => !offStage(kept(node)))
}

/** True while a caller that has just seen a shape on the stage runs the command that goes to one: its run takes that answer. */
let seenOnStage = false

/**
 * Runs `go`, which runs the command that goes to a shape, where a shape of the open diagram is on the stage, and
 * answers whether one is. The drawing is walked once, here: the command opens its dialog on this answer. For a
 * caller that does something of its own where the answer is no, with nothing said: a letter that finds a shape
 * (src/ui/lean/leanCommands.ts).
 */
export function goWhereOnStage(go: () => void): boolean {
  if (!anyOnStage()) return false
  seenOnStage = true
  try {
    go()
  } finally {
    seenOnStage = false
  }
  return true
}

/** The two commands, for the app's list (`commandDefs`). */
export function connectToCommands(): CommandDef[] {
  return [
    {
      id: CONNECT_TO,
      title: TITLE,
      group: 'Insert',
      keywords: KEYWORDS,
      enabled: () => whyNot() === null,
      run: () => useUI.getState().openDialog('connectTo'),
      meta: { hint: HINT, unavailable: () => whyNot() ?? undefined },
    },
    {
      id: BY_NAME,
      title: BY_NAME_TITLE,
      group: 'Select',
      keywords: BY_NAME_KEYWORDS,
      enabled: anyShape,
      // Which shapes are on the stage is read when it runs: a dialog whose every row is greyed would be a dead end.
      run: () => (seenOnStage || anyOnStage() ? useUI.getState().openDialog('shapeByName') : toast(NONE_ON_STAGE)),
      meta: { hint: BY_NAME_HINT, unavailable: NO_SHAPES },
    },
  ]
}
