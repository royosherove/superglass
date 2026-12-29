import { TriangleAlert } from 'lucide-react'
import { Field, Segmented, Switch } from '../../ui/kit'
import { videoHolds } from '../../ui/record/recordWords'
import { TAKE_SIZES } from '../recording'
import { formatEntry, RECORDING } from './formats'
import type { RecordingOnWindow } from './hooks'
import { FULL_HD_HOLDS, HOVER_SHOWS, HOVER_TICK, POINTER_SHOWS, POINTER_TICK, SIZE_NAMES, useGridTick, useHoverTick, useLabelsTick, useLabelsTickSays, usePointerTick, useRecordingEntry, useToolsTickSays } from './recordingEntry'

export interface RecordingPanelProps {
  recording: RecordingOnWindow
  /** What went wrong with the last attempt, shown until something changes. */
  error: string | null
}

/**
 * The right-hand side of the Export window on "The recording": the drawing the take is of, the film as it will
 * be made, said before it is made, its size and, for a take in which a shape or a connector was under the pointer
 * or a loop lit up, the tick Hover; under it, for a take that holds where the pointer went, the tick
 * Pointer; under that, for a take whose drawing showed its grid, that holds a selected shape or connector, a
 * shape that was under the pointer or a picked loop, or that stood in the 3D view, the one tick
 * of the tools of the canvas, named for what a film of this take can show: Grid, Handles, Handles and grid, or
 * for a take in the 3D view that holds nothing else View cube, or View cube and layer where the film draws the
 * frame of the layer that was in hand (the handles are also those of a picked loop);
 * and last, for a take in which a phase held the stage or a command was chosen, the tick of the labels, named
 * for what they say: Phase name, Commands, or Phase name and commands. Under the last field a muted line
 * says what the video holds and why a tick is missing. Red is for what stops the button: the last attempt that
 * failed, or why the kind in hand cannot be made.
 */
export function RecordingPanel({ recording, error }: RecordingPanelProps) {
  const { choice, drawing, said, rests } = recording
  const problem = error ?? rests
  const hover = useHoverTick()
  const pointer = usePointerTick()
  const grid = useGridTick()
  const tools = useToolsTickSays()
  const labels = useLabelsTick()
  const words = useLabelsTickSays()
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
        {hover !== null && (
          <Field label={HOVER_TICK} hint={HOVER_SHOWS}>
            <Switch checked={hover} onChange={useRecordingEntry.getState().setHover} />
          </Field>
        )}
        {pointer !== null && (
          <Field label={POINTER_TICK} hint={POINTER_SHOWS}>
            <Switch checked={pointer} onChange={useRecordingEntry.getState().setPointer} />
          </Field>
        )}
        {grid !== null && tools && (
          <Field label={tools.word} hint={tools.hint}>
            <Switch checked={grid} onChange={useRecordingEntry.getState().setCanvasTools} />
          </Field>
        )}
        {labels !== null && words && (
          <Field label={words.word} hint={words.hint}>
            <Switch checked={labels} onChange={useRecordingEntry.getState().setLabels} />
          </Field>
        )}
      </div>
      <p className="xd__video-holds">{videoHolds({ hover: hover !== null, pointer: pointer !== null, tools: grid !== null && tools !== null, labels: labels !== null && words !== null })}</p>
    </div>
  )
}
