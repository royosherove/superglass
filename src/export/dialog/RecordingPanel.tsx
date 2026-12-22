import { TriangleAlert } from 'lucide-react'
import { Field, Segmented } from '../../ui/kit'
import { TAKE_SIZES } from '../recording'
import { formatEntry, RECORDING } from './formats'
import type { RecordingOnWindow } from './hooks'
import { FULL_HD_HOLDS, SIZE_NAMES, useRecordingEntry } from './recordingEntry'

export interface RecordingPanelProps {
  recording: RecordingOnWindow
  /** What went wrong with the last attempt, shown until something changes. */
  error: string | null
}

/**
 * The right-hand side of the Export window on "The recording": the drawing the take is of, the film as it will
 * be made, said before it is made, and its size. Red is for what stops the button: the last attempt that
 * failed, or why the kind in hand cannot be made.
 */
export function RecordingPanel({ recording, error }: RecordingPanelProps) {
  const { choice, drawing, said, rests } = recording
  const problem = error ?? rests
  return (
    <div className="xd__options" role="group" aria-label={`${formatEntry(choice.kind, RECORDING).name} options`}>
      {problem && (
        <p className="xd__error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden />
          <span>{problem}</span>
        </p>
      )}
      <div className="xd__about">
        <span className="xd__about-title">{drawing}</span>
        {said && (
          <span className="xd__about-summary" data-summary>
            {said}
          </span>
        )}
      </div>
      <div className="xd__fields">
        <Field label="Size" hint={choice.size === 'fullHd' ? FULL_HD_HOLDS : undefined}>
          <Segmented aria-label="Size" value={choice.size} onChange={useRecordingEntry.getState().setSize} options={TAKE_SIZES.map((size) => ({ value: size, label: SIZE_NAMES[size] }))} />
        </Field>
      </div>
    </div>
  )
}
