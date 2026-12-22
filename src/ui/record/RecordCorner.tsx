import { useEffect, useRef, useState } from 'react'
import { takeRefused } from '../../export/recording'
import { timeSaid } from '../../record/take'
import { discardTake, playTake, saveTake, startTake, stopTake, takeTime, useTake } from '../../record/takeSession'
import type { TakePhase } from '../../record/takeSession'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Tooltip } from '../kit'
import { useColumnTop } from '../stageRoom/topRightColumn'
import { CANCEL, DISCARD, PLAY, PLAYS_ON_ITS_DRAWING, RECORD, RECORD_CORNER, SAVE, SAVES_ON_ITS_DRAWING, savingSaid, STOP, TAKE_FULL } from './recordWords'
import './recordCorner.css'

/**
 * The corner of Record: one button at the top right of the stage, the first of the column that stands there
 * (../stageRoom/topRightColumn.ts): under the room of the view cube in 3D, and never moved by what comes
 * under it. It reads Record; while a take is recorded, Stop and the time that runs; after Stop, Play, with Save
 * and Discard beside it; while the take plays, Stop and the time again; while the take is saved as a film, Cancel
 * and how far the film is. It is in the page for as long as the tab Record is on, and the take ends with it.
 */

/** What the one button does in each phase, and what it reads. */
const MAIN: Record<TakePhase, { says: string; timed: boolean }> = {
  idle: { says: RECORD, timed: false },
  recording: { says: STOP, timed: true },
  taken: { says: PLAY, timed: false },
  playing: { says: STOP, timed: true },
  saving: { says: CANCEL, timed: false },
}

/** The time of the take as it is said, read four times a second while it runs. */
function useTimeSaid(runs: boolean): string {
  const [, look] = useState(0)
  useEffect(() => {
    if (!runs) return
    const timer = setInterval(() => look((count) => count + 1), 250)
    return () => clearInterval(timer)
  }, [runs])
  return timeSaid(takeTime())
}

export default function RecordCorner() {
  const away = useUI((s) => s.presenting || !s.showUI)
  // The take is of this corner: it ends when the tab is left.
  useEffect(() => discardTake, [])
  return away ? null : <Corner />
}

function Corner() {
  const phase = useTake((s) => s.phase)
  const take = useTake((s) => s.take)
  const saved = useTake((s) => s.saved)
  const onItsDrawing = useDoc((s) => s.doc.id) === take?.drawing.id
  const corner = useRef<HTMLDivElement>(null)
  const top = useColumnTop('record', corner)
  const { says, timed } = MAIN[phase]
  const time = useTimeSaid(timed)

  const own = (event: Event): boolean => event.target instanceof Node && corner.current?.contains(event.target) === true
  const press = { idle: startTake, recording: stopTake, taken: () => playTake(own), playing: stopTake, saving: stopTake }[phase]
  const cannotPlay = phase === 'taken' && !onItsDrawing
  const cannotSave = !onItsDrawing ? SAVES_ON_ITS_DRAWING : take ? takeRefused(take.length) : null
  /** Save: the film is made, and the keyboard stays in the corner, on the button that stops it. */
  const save = (): void => {
    corner.current?.querySelector<HTMLElement>('.record-corner__main')?.focus()
    void saveTake()
  }
  return (
    <div ref={corner} className="record-corner" role="group" aria-label={RECORD_CORNER} data-phase={phase} style={top === undefined ? undefined : { top }}>
      <Tooltip content={cannotPlay ? PLAYS_ON_ITS_DRAWING : undefined} side="left">
        <Button size="sm" className="record-corner__main" disabled={cannotPlay} onClick={press}>
          {phase === 'idle' && <span className="record-corner__dot" aria-hidden="true" />}
          {says}
          {timed && <span className="record-corner__time">{time}</span>}
        </Button>
      </Tooltip>
      {phase === 'taken' && take?.full && <span className="record-corner__said">{TAKE_FULL}</span>}
      {phase === 'saving' && <span className="record-corner__said record-corner__time">{savingSaid(saved)}</span>}
      {phase === 'taken' && (
        <Tooltip content={cannotSave ?? undefined} side="left">
          <Button size="sm" disabled={cannotSave !== null} onClick={save}>
            {SAVE}
          </Button>
        </Tooltip>
      )}
      {(phase === 'taken' || phase === 'playing') && (
        <Button size="sm" variant="ghost" onClick={discardTake}>
          {DISCARD}
        </Button>
      )}
    </div>
  )
}
