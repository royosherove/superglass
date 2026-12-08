import type { FormEvent, KeyboardEvent } from 'react'
import type { Answer } from '../../patterns/types'
import { Checkbox, cx, Field, NumberField, Segmented, Select } from '../kit'
import { arrowStays, typedNumber } from './form'
import type { NumberRow, Row } from './form'
import { makeAsked } from './make'
import { rangeSays } from './words'

export interface QuestionRowProps {
  row: Row
  onAnswer: (answer: Answer) => void
  /** A choice of a question that takes several, ticked or not. */
  onTick: (choice: string, ticked: boolean) => void
}

/** A number's field with its unit, and its least and most beside it. */
function NumberAnswer({ row, onAnswer }: { row: NumberRow; onAnswer: (answer: Answer) => void }) {
  // A number typed digit by digit is an answer at once, so the picture follows the typing; anything else typed
  // (a sum, a comma) is the field's to read when it is kept.
  const onInput = (event: FormEvent<HTMLDivElement>): void => {
    const typed = event.target instanceof HTMLInputElement ? typedNumber(event.target.value) : null
    if (typed !== null) onAnswer(typed)
  }
  // Before the field reads it: an arrow that would step past the least or the most is not taken.
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || event.metaKey || event.ctrlKey || arrowStays(row, event.key, event.shiftKey)) return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <div className="pt-number" onInput={onInput} onKeyDownCapture={onKeyDownCapture}>
      <NumberField value={row.value} step={row.step} precision={0} suffix={row.unit} disabled={!row.shapes} onChange={onAnswer} />
      <span className="pt-number__range">{rangeSays(row.least, row.most)}</span>
    </div>
  )
}

/** The control a row answers with: a number's field, choices side by side, a list to open, or ticks. */
function AnswerOf({ row, onAnswer, onTick }: QuestionRowProps) {
  if (row.kind === 'number') return <NumberAnswer row={row} onAnswer={onAnswer} />
  if (row.kind === 'several') {
    return (
      <div className="pt-ticks">
        {row.choices.map((choice) => (
          <Checkbox key={choice.id} checked={row.value.includes(choice.id)} label={choice.name} disabled={!row.shapes} onChange={(ticked) => onTick(choice.id, ticked)} />
        ))}
      </div>
    )
  }
  if (row.as === 'select') {
    return <Select value={row.value} options={row.choices.map((choice) => ({ value: choice.id, label: choice.name, description: choice.hint }))} disabled={!row.shapes} onChange={onAnswer} />
  }
  // Enter on a choice makes the drawing: the choice is made by the arrows, so the key is free for it.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    makeAsked()
  }
  return (
    <div className="pt-choices" onKeyDown={onKeyDown}>
      <Segmented value={row.value} options={row.choices.map((choice) => ({ value: choice.id, label: choice.name }))} disabled={!row.shapes} onChange={onAnswer} />
    </div>
  )
}

/** The hint under a row: the question's own, then the chosen choice's. */
function hintOf(row: Row): string | undefined {
  const chosen = row.kind === 'one' ? row.choices.find((choice) => choice.id === row.value)?.hint : undefined
  return [row.hint, chosen].filter((one) => one !== undefined).join(' ') || undefined
}

/**
 * One question as one row: its sentence as the label, its answer in the control its kind takes, its hint under
 * it, and under that, where the answer is not offered, the reader's own sentence of what is.
 */
export function QuestionRow(props: QuestionRowProps) {
  const { row } = props
  return (
    <div className={cx('pt-row', !row.shapes && 'pt-row--idle')} data-question={row.id}>
      <Field stack label={row.ask} hint={hintOf(row)}>
        <AnswerOf {...props} />
      </Field>
      {row.refused && (
        <p className="pt-refused" role="alert">
          {row.refused}
        </p>
      )}
    </div>
  )
}
