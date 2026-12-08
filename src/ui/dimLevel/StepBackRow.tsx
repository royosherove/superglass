import { runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { oneUndoStep } from '../inspector/bind'
import { Field, Segmented, Slider } from '../kit'
import type { SegmentedOption } from '../kit'
import { LEAST_PERCENT, MOST_PERCENT, setStepBack, stepBackOf } from './stepBack'
import { AUTOMATIC, BY_HAND, REST_KEEPS, standsAt, STEP_BACK_HINT, STEP_BACK_LABEL } from './words'

type Way = 'auto' | 'hand'
const WAYS: Array<SegmentedOption<Way>> = [
  { value: 'auto', label: AUTOMATIC },
  { value: 'hand', label: BY_HAND },
]

/**
 * The row "While a step is lit" of the Diagram panel: how strongly the rest of the drawing is still drawn.
 * Automatic says the level it reckoned; by hand a slider stands under it, which starts where automatic stood. The
 * stage answers while the slider moves, and a drag is one undo step.
 */
export function StepBackRow() {
  const byHand = useDoc((s) => stepBackOf(s.doc).byHand)
  const percent = useDoc((s) => stepBackOf(s.doc).percent)
  // "By hand" starts where automatic stood, so that nothing on the stage jumps.
  const choose = (way: Way): void => {
    if (way === 'auto') runCommand('look.stepBack.auto')
    else setStepBack(percent)
  }
  return (
    <>
      <Field label={STEP_BACK_LABEL} stack hint={byHand ? STEP_BACK_HINT : `${STEP_BACK_HINT} ${standsAt(percent, false)}.`}>
        <Segmented fill value={byHand ? 'hand' : 'auto'} options={WAYS} onChange={choose} />
      </Field>
      {byHand && (
        <Field label={REST_KEEPS}>
          <Slider min={LEAST_PERCENT} max={MOST_PERCENT} step={1} value={percent} format={(value) => `${value}%`} onChange={setStepBack} {...oneUndoStep} />
        </Field>
      )}
    </>
  )
}
