import { hasDashes, standsByDrawing } from '../../look/dashesTravel'
import type { StandsByDrawing } from '../../look/dashesTravel'
import type { EdgeItem, ID } from '../../model/types'
import { Field, Segmented } from '../kit'
import type { SegmentedOption } from '../kit'
import { patchEdges } from './edits'
import { common, isMixed } from './mixed'
import { DASHES_MOVE, DASHES_STAND, MOVEMENT_NOT_DRAWN, MOVING_DASHES, NO_DASHES_TO_MOVE } from './movingDashesWords'

/** The word of a connector's style that this row lays: its dashes travel along the line. */
const TRAVELS = 'march'

const OFF = 'off'
const ON = 'on'
/** What the control holds where neither choice is true of every selected connector. */
const NEITHER = ''
type Choice = typeof OFF | typeof ON | typeof NEITHER

const CHOICES: Array<SegmentedOption<Choice>> = [
  { value: OFF, label: DASHES_STAND },
  { value: ON, label: DASHES_MOVE },
]

/** What the row says for a reason why a line stands as it is drawn. A reason that is not here says nothing. */
const SENTENCES: Partial<Record<StandsByDrawing, string>> = {
  'word not drawn': MOVEMENT_NOT_DRAWN,
  'no dashes': NO_DASHES_TO_MOVE,
}

/** The sentence of a reason why a line stands, or nothing where the row has none for it. */
// oxlint-disable-next-line react/only-export-components -- the sentence is asked beside the one table that holds it
export const standingSentence = (reason: StandsByDrawing): string | undefined => (Object.hasOwn(SENTENCES, reason) ? SENTENCES[reason] : undefined)

/** The first sentence that is true of one of these connectors as it is drawn. */
function whyStanding(edges: readonly EdgeItem[]): string | undefined {
  for (const edge of edges) {
    const reason = standsByDrawing(edge.style)
    const sentence = reason === null ? undefined : standingSentence(reason)
    if (sentence !== undefined) return sentence
  }
  return undefined
}

/**
 * One row of a line's look: whether the dashes of the selected connectors move while the drawing is open. It
 * stands only where one of them has dashes or dots, or says a movement already. "On" lays the movement on all of
 * them and "Off" takes it off; neither is lit where they differ, or where all say a movement that is not this
 * one. The hint says why a line that is set to move stands all the same.
 */
export function MovingDashesRow({ edges, ids }: { edges: EdgeItem[]; ids: ID[] }) {
  if (!edges.some((edge) => hasDashes(edge.style.dash) || edge.style.animate !== undefined)) return null
  const word = common(edges, (edge) => edge.style.animate)
  const lit: Choice = word === undefined ? OFF : word === TRAVELS ? ON : NEITHER
  return (
    <Field label={MOVING_DASHES} hint={isMixed(word) ? 'Mixed' : whyStanding(edges)}>
      <Segmented
        fill
        value={lit}
        options={CHOICES}
        onChange={(next) => {
          if (next !== NEITHER) patchEdges(ids, { style: { animate: next === ON ? TRAVELS : undefined } })
        }}
      />
    </Field>
  )
}
