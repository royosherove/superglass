import type { WaitSign } from '../../factory/stage'
import { sayInOne } from '../../factory/waits'
import type { WaitCard } from '../../factory/waits'
import type { ID } from '../../model/types'
import type { AnyView } from '../../store/uiStore'

/**
 * What the status bar and the page's live region say of what work waits for (docs/design/ai-factory-toc.md,
 * T2.5, T2.6 and T6.3): the sentence of the wait where the person is, so that the keyboard and a finger have what
 * the pointer has in the card on the stage, and no card is pinned there.
 *
 * - **A selected shape that carries a sign**, or a selected connector that carries a tie: the card of that shape
 *   or connector, in every view.
 * - **A step that rests in Build**, with nothing selected: the card of the shape at which the one piece of work
 *   stands still. Story says it in its caption, so the bar does not say it there; in the views that play the
 *   load there are many signs at once, and the bar speaks for the one that is selected.
 *
 * Nothing here says what work waits for: the stage does (`waitCard`, `stationLook` and `connectorLook` of
 * src/factory/stage.ts, which ask the one reader, src/factory/waits), and the reader's own writer makes the one
 * sentence of a card (`sayInOne`). This only chooses whose card it is. Pure: the stage comes in as three
 * functions, so every case can be tested.
 */

/** The stage's own answers, as this asks them. */
export interface WaitStage {
  /** The sign a shape carries (`stationLook(id).wait`); undefined for none. */
  sign: (node: ID) => WaitSign | undefined
  /** True for a connector that carries a tie (`connectorLook(id).tie`). */
  tied: (edge: ID) => boolean
  /** The card of the wait at a shape or along a connector (`waitCard`); null for none. */
  card: (at: { node: ID } | { edge: ID }) => WaitCard | null
}

/** Where the person is. */
export interface WaitPlace {
  /** The AI factory interface is in use: Basic says nothing of a run. */
  factory: boolean
  view: AnyView
  /** The signs are on (`useUI.waits`): with them off the bar is today's bar. */
  waits: boolean
  /** A run is on the stage. */
  run: boolean
  selection: { nodeIds: readonly ID[]; edgeIds: readonly ID[] }
  /** The shapes of the diagram on the stage: where a step may rest. */
  shapes: readonly ID[]
}

export interface WaitVoice {
  /**
   * Whose wait it is and why: the shape or the connector, the sign and its cause. Two answers with one key say
   * the same thing but for a count or a length of time, which the live region does not say again (a count
   * changes four times a second in a load).
   */
  key: string
  /** The card's title and first line as one sentence. */
  sentence: string
}

/**
 * The card as the bar says it: its title and first line as one sentence (T6.3: "Reviewers holds up 403: closed
 * until Mon 09:00."). The one writer of that sentence is `sayInOne` of src/factory/waits:
 * nothing is joined here. On one line; null for no card and for a card that says nothing.
 */
function inOne(card: WaitCard | null): string | null {
  if (!card) return null
  return sayInOne(card).replace(/\s+/g, ' ').trim() || null
}

/**
 * Which of the signs on the stage is the one piece of work's own, at the step that rests: the shape it stands
 * still at. Held there (the dotted sign: an answer, the other parts, a machine) before in line somewhere (the
 * hatched one: its ask in an inbox), before the shape that holds it up where it stands in that shape's own line
 * or is held by it (a person's hours, a timer, a crash: the filled sign). A wait it has passed is not where it
 * rests.
 */
function restsAt(shapes: readonly ID[], stage: WaitStage): { node: ID; sign: WaitSign } | null {
  let best: { node: ID; sign: WaitSign; rank: number } | null = null
  for (const node of shapes) {
    const sign = stage.sign(node)
    if (!sign || sign.past) continue
    const rank = sign.sign === 'waits' ? (sign.line ? 1 : 0) : 2
    if (best === null || rank < best.rank) best = { node, sign, rank }
  }
  return best
}

/** What the bar and the live region say of a wait right now; null when they say nothing of one. */
export function waitVoice(place: WaitPlace, stage: WaitStage): WaitVoice | null {
  if (!place.factory || !place.waits || !place.run) return null
  const { nodeIds, edgeIds } = place.selection
  if (nodeIds.length === 1 && edgeIds.length === 0) {
    const node = nodeIds[0]
    const sign = stage.sign(node)
    if (!sign) return null
    const sentence = inOne(stage.card({ node }))
    return sentence === null ? null : { key: `node ${node} ${sign.sign} ${sign.cause}${sign.past ? ' past' : ''}`, sentence }
  }
  if (nodeIds.length === 0 && edgeIds.length === 1) {
    const edge = edgeIds[0]
    if (!stage.tied(edge)) return null
    const sentence = inOne(stage.card({ edge }))
    return sentence === null ? null : { key: `edge ${edge}`, sentence }
  }
  if (nodeIds.length > 0 || edgeIds.length > 0 || place.view !== 'build') return null
  const rest = restsAt(place.shapes, stage)
  if (rest === null) return null
  const sentence = inOne(stage.card({ node: rest.node }))
  return sentence === null ? null : { key: `step ${rest.node} ${rest.sign.sign} ${rest.sign.cause}`, sentence }
}
