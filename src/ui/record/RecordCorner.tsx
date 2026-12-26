import { useCallback, useEffect, useRef, useState } from 'react'
import { takeRefused } from '../../export/recording'
import { timeSaid } from '../../record/take'
import { openOnRecording } from '../../export/dialog/recordingEntry'
import { closeTake, discardTake, playTake, startTake, stopTake, takeTime, useTake } from '../../record/takeSession'
import { recordingsAsked, recordingsLeft } from '../../record/takesListed'
import type { TakePhase } from '../../record/takeSession'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ariaKeyShortcut, Button, Tooltip } from '../kit'
import { useColumnTop } from '../stageRoom/topRightColumn'
import { LookMarks } from './LookMarks'
import { CANCEL, CLOSE, DISCARD, LOOK_KEYS, LOOK_TIPS, PLAY, PLAYS_ON_ITS_DRAWING, RECORD, RECORD_CORNER, SAVE, SAVES_ON_ITS_DRAWING, STOP, TAKE_FULL } from './recordWords'
import { MAIN_BUTTON, ReviewBar } from './ReviewBar'
import { TakeList } from './TakeList'
import './recordCorner.css'

/**
 * The corner of Record: one button at the top right of the stage, the first of the column that stands there
 * (../stageRoom/topRightColumn.ts): under the room of the view cube in 3D, and never moved by what comes
 * under it. It reads Record; while a take is recorded, Stop and the time that runs; after Stop, Play, with Save…
 * and Discard beside it, and Close where the take is kept; while the take plays, Stop and the time again, and
 * after it the bar of the look: Pause or Play and a track that is pulled (./ReviewBar.tsx), and over the stage
 * the recorded pointer and the labels where their ticks of the Export window are on (./LookMarks.tsx). Save…
 * opens the Export window on the take, where its film is chosen and made; while the film is made the corner
 * reads Cancel, and the window says how far the film is. Discard forgets the kept take too; Close lets the take
 * go and it stays kept. The list of the kept recordings hangs from the corner while it is open (./TakeList.tsx);
 * a take that came back from it has no Discard, since the list forgets it.
 * The corner is in the page for as long as the tab Record is on, and the take leaves the hand with it.
 */

/** What the one button does in each phase, and what it reads. */
const MAIN: Record<TakePhase, { says: string; timed: boolean }> = {
  idle: { says: RECORD, timed: false },
  recording: { says: STOP, timed: true },
  taken: { says: PLAY, timed: false },
  playing: { says: STOP, timed: true },
  saving: { says: CANCEL, timed: false },
}

/** How often the time is read, in milliseconds: four times a second, and ten while a take is looked at, where a track follows it. */
const READ_EVERY = { recorded: 250, looked: 100 }

/** The time of the take in milliseconds: read every `every` of them while it runs, and anew when the function handed back is called. */
function useTakeTime(runs: boolean, every: number): [number, () => void] {
  const [, look] = useState(0)
  const read = useCallback(() => look((count) => count + 1), [])
  useEffect(() => {
    if (!runs) return
    const timer = setInterval(read, every)
    return () => clearInterval(timer)
  }, [runs, every, read])
  return [takeTime(), read]
}

export default function RecordCorner() {
  const away = useUI((s) => s.presenting || !s.showUI)
  // The take and the list of the kept ones are of this corner: they leave with the tab.
  useEffect(() => {
    recordingsAsked()
    return () => {
      closeTake()
      recordingsLeft()
    }
  }, [])
  return away ? null : <Corner />
}

function Corner() {
  const phase = useTake((s) => s.phase)
  const take = useTake((s) => s.take)
  const kept = useTake((s) => s.kept)
  const listed = useTake((s) => s.listed)
  const onItsDrawing = useDoc((s) => s.doc.id) === take?.drawing.id
  const corner = useRef<HTMLDivElement>(null)
  const top = useColumnTop('record', corner)
  const { says, timed } = MAIN[phase]
  const looked = phase === 'playing'
  // A look that stands or goes on is read at once; while it stands its time stands, and a pull reads it anew.
  const stands = useTake((s) => s.stands)
  const [ms, readTime] = useTakeTime(timed && !stands, looked ? READ_EVERY.looked : READ_EVERY.recorded)

  const own = (event: Event): boolean => event.target instanceof Node && corner.current?.contains(event.target) === true
  const press = { idle: startTake, recording: stopTake, taken: () => playTake(own), playing: stopTake, saving: stopTake }[phase]
  const cannotPlay = phase === 'taken' && !onItsDrawing
  const cannotSave = !onItsDrawing ? SAVES_ON_ITS_DRAWING : take ? takeRefused(take.length) : null
  return (
    <>
      {looked && take && <LookMarks take={take} />}
      <div ref={corner} className="record-corner" role="group" aria-label={RECORD_CORNER} data-phase={phase} style={top === undefined ? undefined : { top }}>
        <Tooltip content={cannotPlay ? PLAYS_ON_ITS_DRAWING : looked ? LOOK_TIPS.stop : undefined} shortcut={looked ? LOOK_KEYS.stop : undefined} side="left">
          <Button size="sm" className={MAIN_BUTTON} disabled={cannotPlay} aria-keyshortcuts={looked ? ariaKeyShortcut(LOOK_KEYS.stop) : undefined} onClick={press}>
            {phase === 'idle' && <span className="record-corner__dot" aria-hidden="true" />}
            {says}
            {timed && <span className="record-corner__time">{timeSaid(ms)}</span>}
          </Button>
        </Tooltip>
        {looked && take && <ReviewBar ms={ms} length={take.length} corner={corner} onPulled={readTime} />}
        {phase === 'taken' && take?.full && <span className="record-corner__said">{TAKE_FULL}</span>}
        {phase === 'taken' && (
          <Tooltip content={cannotSave ?? undefined} side="left">
            <Button size="sm" disabled={cannotSave !== null} onClick={openOnRecording}>
              {SAVE}
            </Button>
          </Tooltip>
        )}
        {(phase === 'taken' || phase === 'playing') && !listed && (
          <Button size="sm" variant="ghost" onClick={discardTake}>
            {DISCARD}
          </Button>
        )}
        {phase === 'taken' && kept !== null && (
          <Button size="sm" variant="ghost" onClick={closeTake}>
            {CLOSE}
          </Button>
        )}
        <TakeList spares={own} />
      </div>
    </>
  )
}
