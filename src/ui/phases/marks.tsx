import { useId } from 'react'
import { flushSync } from 'react-dom'
import { onlySelectedNode } from '../../commands/context'
import { changesFrom } from '../../model/laterSaid'
import { kindName } from '../../model/shapeWords'
import type { ID, Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Field, Select } from '../kit'
import { comeInWith, goneFrom, takeBack } from './actions'
import { commonMark, noneCanBeGoneFrom } from './barMath'
import { MARK_ROW } from './store'
import * as words from './words'
import './phases.css'

/**
 * The two fields of whatever is selected, "Comes in with" and "Gone from": one choice is one undo step for the
 * whole selection. They stand in the phases' window (./PhaseBar.tsx), in the view Phases, and as two rows in the options of
 * a shape and of a connector (`PhaseRows`), which is where they are set in every other view: one pair of fields,
 * so both places show and write the same thing. Under the two rows the options of one shape say each later
 * phase from which on it moves or changes shape, with a button that takes that change back (`LaterLines`).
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

/** The class of the lines under the two rows. */
const LATER_LINES = 'ph-later'

/**
 * Where exactly one shape and nothing else is selected: one line for each later phase from which on it moves,
 * changes shape, has another size or bears another name, in the order of the phases, each with "Take it back". Nothing for any other selection and for
 * a shape that is the same in every phase.
 */
function LaterLines() {
  const id = useId()
  const only = useUI(() => onlySelectedNode()?.id)
  // One text out of the store for all the lines, so that they are drawn again only when what they say changes.
  const said = useDoc((s) =>
    JSON.stringify(only === undefined ? [] : changesFrom(s.doc, only).map(({ phase, sort, differs }) => [phase.id, words.changesFromSays(phase.name, sort && kindName(sort), differs.position !== undefined, differs.size !== undefined, differs.label !== undefined)])),
  )
  const lines = JSON.parse(said) as Array<[phase: ID, sentence: string]>
  if (only === undefined || lines.length === 0) return null

  /** After a press the button is gone with its line: the keyboard goes to the line that took its place, else to the one before, else to "Gone from". */
  const press = (phase: ID, at: number, pressed: HTMLElement): void => {
    const rows = pressed.closest(`.${LATER_LINES}`)?.parentElement
    flushSync(() => takeBack(only, phase))
    const left = rows?.querySelectorAll<HTMLElement>(`.${LATER_LINES} button`) ?? []
    ;(left[at] ?? left[at - 1] ?? rows?.querySelector<HTMLElement>(`.${MARK_ROW.goneFrom} [role="combobox"]`))?.focus()
  }
  return (
    <div className={LATER_LINES}>
      {lines.map(([phase, sentence], at) => (
        <div key={phase} className={`${LATER_LINES}__line`}>
          <p id={`${id}-${at}`}>{sentence}</p>
          <Button size="sm" aria-describedby={`${id}-${at}`} onClick={(event) => press(phase, at, event.currentTarget)}>
            {words.TAKE_IT_BACK}
          </Button>
        </div>
      ))}
    </div>
  )
}

/** The options of what is selected: the two fields as rows, on a drawing that has phases, and the lines of a shape that changes in a later phase. */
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
      <LaterLines />
    </>
  )
}
