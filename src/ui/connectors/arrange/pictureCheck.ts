import { applyOps } from '../../../api/ops'
import { checkReport } from '../../../api/check'
import type { Finding } from '../../../api/check'
import { CURED_KINDS, findingKey, planCures } from '../../../api/cures'
import { FIXING_STEPS_AT_MOST } from '../../../api/fixOperation'
import { currentDoc, reachableEdges, revealNodes, selectFromKeyboard, toast, untoast } from '../../../commands/context'
import { layDrawing } from '../../../commands/layDrawing'
import { shortcutLabel } from '../../../commands/registry'
import { MAIN_DIAGRAM } from '../../../api/asked'
import type { ArchDocument, ID } from '../../../model/types'
import { bendsAsideAmong, tidyRefusedSays } from '../../../scene/handles/laterShape'
import { useUI } from '../../../store/uiStore'
import { CHECK_COMMAND } from './checkCommands'
import { fixedToast, foundAt, foundSaid, leftToast, NOTHING_TO_FIX } from './foundSaid'
import { sayOfStep } from './saidOfStep'

/**
 * "Check the picture" and "Fix lines and layers": the check and the cures of `superglass check` (api/check.ts,
 * api/cures.ts), asked of the open diagram by a person. Neither has a judge of its own. Loaded when one of the
 * two is run, not with the page.
 */

/** What the check finds in the open diagram. */
export function foundNow(): Finding[] {
  const doc = currentDoc()
  return checkReport(doc, { diagram: doc.openDiagramId ?? MAIN_DIAGRAM }, undefined, { notes: false }).findings
}

/** True where a finding is of a kind that "Fix lines and layers" may cure. */
export const mayBeFixed = ({ kind }: Finding): boolean => CURED_KINDS.some((cured) => cured === kind)

/** The finding a person last went to: the next opening of the window has the one after it in hand. */
let last: { drawing: ID; diagram: ID | null; at: number; key: string; said: string } | null = null

/** Takes the sentence of the finding gone to last off the page: another is said, or the drawing is mended. */
const takeBackLast = (): void => {
  if (last) untoast(last.said)
}

/** The place in `found` that the window opens at: after the finding gone to last, and at its place where it is gone. */
export function nextInHand(found: readonly Finding[]): number {
  const doc = currentDoc()
  if (!last || last.drawing !== doc.id || last.diagram !== (doc.openDiagramId ?? null)) return 0
  const { key, at } = last
  const stands = found.findIndex((finding) => findingKey(finding) === key)
  return (stands < 0 ? at : stands + 1) % found.length
}

/** Opens the window of what is found, or says that nothing is. */
export function checkPicture(): void {
  if (foundNow().length === 0) toast(NOTHING_TO_FIX, 'success')
  else useUI.getState().openDialog('checkPicture')
}

/** The shapes that show where a finding is: its own, and the ends of its connectors. */
function shapesToShow(doc: ArchDocument, { shapes, connectors }: Finding): ID[] {
  const ends = connectors.flatMap((id) => (doc.edges[id] ? [doc.edges[id].source.nodeId, doc.edges[id].target.nodeId] : []))
  return [...new Set([...shapes, ...ends])].filter((id) => doc.nodes[id])
}

/** Goes to one finding: selects its connectors, else its shapes, else takes its layer in hand, brings it into view and says it. Nothing is written. */
export function goToFound(found: readonly Finding[], at: number): void {
  const doc = currentDoc()
  const finding = found[at]
  const said = foundAt(at, found.length, foundSaid(doc, finding))
  takeBackLast()
  last = { drawing: doc.id, diagram: doc.openDiagramId ?? null, at, key: findingKey(finding), said }
  const connectors = finding.connectors.filter((id) => doc.edges[id])
  if (connectors.length > 0) selectFromKeyboard([], connectors)
  else if (finding.shapes.length > 0) selectFromKeyboard(finding.shapes.filter((id) => doc.nodes[id]))
  else if (finding.layers?.[0] !== undefined) useUI.getState().setActiveLayer(finding.layers[0])
  revealNodes(shapesToShow(doc, finding))
  toast(said, 'info', found.length > 1 ? CHECK_COMMAND : undefined)
}

/**
 * Cures what the check finds in the open diagram with no shape moved, in one step of Undo, and says what is left.
 * Only connectors that a person can reach are turned. With a later phase in hand it writes nothing where Tidy
 * the connectors writes nothing: a route is of every phase.
 */
export function fixLinesAndLayers(): void {
  const doc = currentDoc()
  const connectors = new Set(reachableEdges().map((edge) => edge.id))
  const aside = bendsAsideAmong([...connectors])
  if (aside) {
    toast(tidyRefusedSays(aside))
    return
  }
  const { operations, left, before, ended } = planCures(doc, { diagram: doc.openDiagramId ?? null, connectors, stepsAtMost: FIXING_STEPS_AT_MOST })
  // A drawing that is held read only takes nothing and says so.
  if (operations.length > 0 && !layDrawing(applyOps(doc, operations).doc)) return
  takeBackLast()
  const facts = { before, left: left.length, ended }
  const fixed = fixedToast(facts, shortcutLabel('edit.undo'))
  const more = leftToast(facts)
  if (operations.length > 0) return sayOfStep([fixed, 'success'], [more, 'info', CHECK_COMMAND])
  // No step was made: there is none that these sentences go with.
  toast(fixed)
  if (more) toast(more, 'info', CHECK_COMMAND)
}
