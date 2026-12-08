import type { Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Field, Select } from '../kit'
import { comeInWith, goneFrom } from './actions'
import { commonMark, noneCanBeGoneFrom } from './barMath'
import { MARK_ROW } from './store'
import * as words from './words'

/**
 * The two fields of whatever is selected, "Comes in with" and "Gone from": one choice is one undo step for the
 * whole selection. They stand in the phases' window (./PhaseBar.tsx), in the view Phases, and as two rows in the options of
 * a shape and of a connector (`PhaseRows`), which is where they are set in every other view: one pair of fields,
 * so both places show and write the same thing.
 */

/** "Gone from: it stays", as a value of the field: no phase's id. */
const STAYS = 'it-stays'

interface MarkFieldProps {
  phases: readonly Phase[]
  /** The field's id on the bar, where a command puts the keyboard on it. */
  id?: string
}

export function ComesInField({ phases, id }: MarkFieldProps) {
  const selection = useUI((s) => s.selection)
  const comes = useDoc((s) => commonMark(s.doc, selection, 'phase', phases[0].id))
  const named = phases.map((phase) => ({ value: phase.id, label: phase.name }))
  return <Select id={id} size="sm" aria-label={words.COMES_IN_WITH} value={comes} placeholder={words.SEVERAL} options={named} onChange={comeInWith} />
}

export function GoneFromField({ phases, id }: MarkFieldProps) {
  const selection = useUI((s) => s.selection)
  const goes = useDoc((s) => commonMark(s.doc, selection, 'until', STAYS))
  // A thing is gone from a phase after the one it comes in with: never from the first. A phase that nothing of the
  // selection can be gone from is greyed and says why. One letter a phase, so that the field is drawn again only
  // when a phase is greyed or freed.
  const greyed = useDoc((s) => phases.slice(1).map((phase) => (noneCanBeGoneFrom(s.doc, selection, phase.id) ? 'x' : '-')).join(''))
  const later = phases.slice(1).map((phase, at) => ({ value: phase.id, label: phase.name, ...(greyed[at] === 'x' && { disabled: true, description: words.NOT_GONE_FROM }) }))
  return (
    <Select
      id={id}
      size="sm"
      aria-label={words.GONE_FROM}
      value={goes}
      placeholder={words.SEVERAL}
      options={[{ value: STAYS, label: words.IT_STAYS }, ...later]}
      onChange={(until) => goneFrom(until === STAYS ? null : until)}
    />
  )
}

/** The options of what is selected: the two fields as rows, on a drawing that has phases. */
export function PhaseRows() {
  const phases = useDoc((s) => s.doc.phases)
  if (!phases || phases.length === 0) return null
  return (
    <>
      <Field label={words.COMES_IN_WITH} className={MARK_ROW.comesIn}>
        <ComesInField phases={phases} />
      </Field>
      <Field label={words.GONE_FROM} className={MARK_ROW.goneFrom}>
        <GoneFromField phases={phases} />
      </Field>
    </>
  )
}
