import { standsByDrawing } from '../../look/dashesTravel'
import type { StandsByDrawing } from '../../look/dashesTravel'
import { glowOf } from '../../look/glow'
import type { EdgeItem, ID } from '../../model/types'
import { Field, Segmented } from '../kit'
import type { SegmentedOption } from '../kit'
import { patchEdges } from './edits'
import { GLOW_PULSES, losesItsWord, readOfAll } from './oneMovementWord'
import { PULSE_ON, PULSE_OFF, NO_GLOW_TO_PULSE, PULSING_GLOW } from './pulsingGlowWords'

const OFF = 'off'
const ON = 'on'
/** What the control holds where neither choice is true of every selected connector. */
const NEITHER = ''
type Choice = typeof OFF | typeof ON | typeof NEITHER

const CHOICES: Array<SegmentedOption<Choice>> = [
  { value: OFF, label: PULSE_OFF },
  { value: ON, label: PULSE_ON },
]

/** What the row says for a reason why a line stands as it is drawn. A reason that is not here says nothing. */
const SENTENCES: Partial<Record<StandsByDrawing, string>> = {
  'no glow': NO_GLOW_TO_PULSE,
}

/** The sentence of a reason why a glow does not pulse, or nothing where the row has none for it. */
// oxlint-disable-next-line react/only-export-components -- the sentence is asked beside the one table that holds it
export const unpulsedSentence = (reason: StandsByDrawing): string | undefined => (Object.hasOwn(SENTENCES, reason) ? SENTENCES[reason] : undefined)

/** The first sentence that is true of one of these connectors as it is drawn. */
function whyNothingPulses(edges: readonly EdgeItem[]): string | undefined {
  for (const edge of edges) {
    const reason = standsByDrawing(edge.style)
    const sentence = reason === null ? undefined : unpulsedSentence(reason)
    if (sentence !== undefined) return sentence
  }
  return undefined
}

/**
 * One row of a line's look: whether the glow of the selected connectors pulses while the drawing is open. It
 * stands only where one of them glows, or is set to pulse already. "On" sets all of them to pulse; "Off" makes
 * the glow stand and leaves a line whose dashes move as it is. Neither is lit where they differ, or where all say
 * a movement of neither row. The hint says why a line that is set to pulse shows nothing.
 */
export function PulsingGlowRow({ edges, ids }: { edges: EdgeItem[]; ids: ID[] }) {
  if (!edges.some((edge) => glowOf(edge.style) > 0 || edge.style.animate === GLOW_PULSES)) return null
  const read = readOfAll(edges, GLOW_PULSES)
  const lit: Choice = read === 'stands so' ? OFF : read === 'moves so' ? ON : NEITHER
  return (
    <Field label={PULSING_GLOW} hint={read === 'differ' ? 'Mixed' : whyNothingPulses(edges)}>
      <Segmented
        fill
        value={lit}
        options={CHOICES}
        onChange={(next) => {
          if (next === ON) patchEdges(ids, { style: { animate: GLOW_PULSES } })
          if (next === OFF) patchEdges(losesItsWord(edges, GLOW_PULSES), { style: { animate: undefined } })
        }}
      />
    </Field>
  )
}
